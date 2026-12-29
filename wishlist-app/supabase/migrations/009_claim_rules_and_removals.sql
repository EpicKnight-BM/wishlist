-- ============================================================
-- Migration 009: Claim limits, managed children's claims, and
-- removing items without losing the giver's claim
-- Run this in: Supabase Dashboard → SQL Editor → New Query
-- Deploy together with the matching app changes: the old app
-- deletes items directly, which this migration no longer allows.
--
--   1. The database refuses a claim when nothing is left, and only
--      accepts claims on items the caller can actually see.
--   2. A manager sees and makes claims on their managed profile's
--      list. The gift isn't for them, so there's nothing to hide.
--   3. Removing an item keeps it, marked removed_at, for anyone who
--      had claimed it. Everyone else stops seeing it.
--   4. The owner can only learn whether an item was *bought* (the
--      hint in the remove dialog), never whether it was claimed.
--
-- Functions that answer questions about claims take no user id and
-- always use auth.uid(). Anything in the public schema can be called
-- directly through the API, so a user id parameter would let an owner
-- ask "did Bob claim this?".
-- ============================================================

begin;

alter table public.items add column removed_at timestamptz;

-- ============================================================
-- Helpers
-- ============================================================

create or replace function public.i_claimed_item(p_item_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.claims
    where item_id = p_item_id and claimed_by_user_id = auth.uid()
  );
$$;

-- Everyone the list is shared with, plus a managed profile's
-- manager, but never the person the list belongs to. Once an item
-- is removed, only the people who claimed it still see its claims.
create or replace function public.can_see_claims(p_item_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.items i
    where i.id = p_item_id
      and i.wishlist_id is not null
      and not public.user_owns_wishlist(i.wishlist_id, auth.uid())
      and (
        public.wishlist_in_user_group(i.wishlist_id, auth.uid())
        or public.can_manage_wishlist(i.wishlist_id, auth.uid())
      )
      and (i.removed_at is null or public.i_claimed_item(i.id))
  );
$$;

-- ============================================================
-- Policies
-- ============================================================

drop policy if exists "items_select" on public.items;
create policy "items_select" on public.items for select to authenticated using (
  (
    (
      removed_at is null
      and (
        (wishlist_id is null and added_by_user_id = auth.uid())
        or public.can_manage_wishlist(wishlist_id, auth.uid())
        or public.wishlist_in_user_group(wishlist_id, auth.uid())
      )
    )
    or (wishlist_id is not null and public.i_claimed_item(id))
  )
  and (
    is_secret_gift = false
    or wishlist_id is null
    or not public.user_owns_wishlist(wishlist_id, auth.uid())
  )
);

drop policy if exists "items_update" on public.items;
create policy "items_update" on public.items for update to authenticated
using (added_by_user_id = auth.uid() and removed_at is null)
with check (
  added_by_user_id = auth.uid()
  and (
    wishlist_id is null
    or public.can_manage_wishlist(wishlist_id, auth.uid())
    or public.wishlist_in_user_group(wishlist_id, auth.uid())
  )
);

drop policy if exists "claims_select" on public.claims;
create policy "claims_select" on public.claims for select to authenticated using (
  claimed_by_user_id = auth.uid() or public.can_see_claims(item_id)
);

drop policy if exists "claims_insert" on public.claims;
create policy "claims_insert" on public.claims for insert to authenticated with check (
  claimed_by_user_id = auth.uid() and public.can_see_claims(item_id)
);

-- Same as 008, using can_see_claims
create or replace function public.can_see_user(p_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select
    exists (
      select 1 from public.group_members mine
      join public.group_members theirs on theirs.group_id = mine.group_id
      where mine.user_id = auth.uid() and theirs.user_id = p_user_id
    )
    or exists (
      select 1 from public.wishlists w
      where w.user_id = p_user_id
        and public.wishlist_in_user_group(w.id, auth.uid())
    )
    or exists (
      select 1 from public.claims c
      where c.claimed_by_user_id = p_user_id
        and public.can_see_claims(c.item_id)
    );
$$;

-- These took a user id, or told the owner what was claimed.
drop function if exists public.item_claimed_by(uuid, uuid);
drop function if exists public.item_visible_via_group(uuid, uuid);
drop function if exists public.item_owned_or_managed_by(uuid, uuid);
drop function if exists public.item_has_claims(uuid);

-- ============================================================
-- Columns that can be written through the API
-- ============================================================

-- Removing goes through remove_item(). A direct delete would take
-- the giver's claim with it.
drop policy if exists "items_delete" on public.items;
revoke insert, update, delete on public.items from anon, authenticated;
grant insert (wishlist_id, added_by_user_id, is_secret_gift, name, description, price, url,
              image_url, get_by_date, get_by_label, quantity, category)
  on public.items to authenticated;
grant update (wishlist_id, name, description, price, url, image_url,
              get_by_date, get_by_label, quantity, category, updated_at)
  on public.items to authenticated;

revoke update on public.claims from anon, authenticated;
grant update (quantity_claimed, notes, is_purchased, updated_at)
  on public.claims to authenticated;

-- ============================================================
-- Never claim more than the item's quantity
-- ============================================================

create or replace function public.enforce_claim_limit()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_quantity integer;
  v_removed_at timestamptz;
  v_taken integer;
begin
  -- Triggers run before the insert policy, so check access first.
  -- Otherwise an owner trying to claim their own item could tell
  -- from the error whether it was already taken.
  if tg_op = 'INSERT' and auth.uid() is not null
     and not public.can_see_claims(new.item_id) then
    raise exception 'You can''t claim this item' using errcode = '42501';
  end if;

  -- Lock the item so two claims at the same moment take turns.
  select quantity, removed_at into v_quantity, v_removed_at
  from public.items where id = new.item_id for update;

  if tg_op = 'INSERT' and (v_quantity is null or v_removed_at is not null) then
    raise exception 'ITEM_REMOVED';
  end if;

  select coalesce(sum(quantity_claimed), 0) into v_taken
  from public.claims where item_id = new.item_id and id <> new.id;

  if v_taken + new.quantity_claimed > v_quantity then
    raise exception 'ITEM_TAKEN';
  end if;

  return new;
end;
$$;

create trigger claims_enforce_limit
  before insert or update of quantity_claimed on public.claims
  for each row execute procedure public.enforce_claim_limit();

-- ============================================================
-- Removing items
-- ============================================================

-- The hint in the remove dialog: has someone else already bought
-- this? Only answers the person who added the item.
create or replace function public.item_is_bought(p_item_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.claims c
    join public.items i on i.id = c.item_id
    where i.id = p_item_id
      and i.added_by_user_id = auth.uid()
      and c.is_purchased
      and c.claimed_by_user_id <> auth.uid()
  );
$$;

-- Returns nothing either way, so the caller can't tell whether the
-- item was deleted or kept for a giver.
create or replace function public.remove_item(p_item_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform 1 from public.items
  where id = p_item_id and added_by_user_id = auth.uid() and removed_at is null
  for update;

  if not found then
    raise exception 'You can''t remove this item' using errcode = '42501';
  end if;

  delete from public.claims where item_id = p_item_id and claimed_by_user_id = auth.uid();

  if exists (select 1 from public.claims where item_id = p_item_id) then
    update public.items set removed_at = now(), updated_at = now() where id = p_item_id;
  else
    delete from public.items where id = p_item_id;
  end if;
end;
$$;

-- A removed item is only kept for its givers. Clean it up once the
-- last one lets go.
create or replace function public.delete_removed_item_without_claims()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from public.items i
  where i.id = old.item_id
    and i.removed_at is not null
    and not exists (select 1 from public.claims c where c.item_id = i.id);
  return old;
end;
$$;

create trigger claims_clean_up_removed_item
  after delete on public.claims
  for each row execute procedure public.delete_removed_item_without_claims();

revoke execute on function
  public.i_claimed_item(uuid), public.can_see_claims(uuid), public.can_see_user(uuid),
  public.item_is_bought(uuid), public.remove_item(uuid)
  from public, anon;
grant execute on function
  public.i_claimed_item(uuid), public.can_see_claims(uuid), public.can_see_user(uuid),
  public.item_is_bought(uuid), public.remove_item(uuid)
  to authenticated;

commit;
