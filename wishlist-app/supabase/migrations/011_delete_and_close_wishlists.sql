-- ============================================================
-- Migration 011: Deleting wishlists, and closing occasion lists
-- Run this in: Supabase Dashboard → SQL Editor → New Query
--
--   1. An owner can delete a wishlist. For them it's gone at once.
--      Givers keep what they claimed on it, in My Gifts, until the
--      clean-up below removes it.
--   2. A list with an occasion date closes 30 days after it. Items
--      the owner ticked as received go with the list; the rest move
--      to their loose items. The owner isn't told what was bought:
--      a bought claim stays attached to the item, so the "someone
--      may already have this" hint still works on their next list.
--   3. A nightly job does the closing and cleaning up:
--        list with a date     30 days after the occasion
--        no date              90 days after it was deleted/removed
--        bought, list closed  90 days after the list closed
--
-- Heads-up: lists dated more than 30 days ago close the first time
-- the job runs, the night after this migration.
-- ============================================================

begin;

alter table public.wishlists add column deleted_at timestamptz;
-- Set while an item is loose because its list closed. Cleared once
-- it's put on a new one.
alter table public.items add column list_closed_at timestamptz;

create or replace function public.set_item_recipient()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.wishlist_id is not null then
    select w.user_id into new.for_user_id from public.wishlists w where w.id = new.wishlist_id;
    new.list_closed_at := null;
  end if;
  new.for_user_id := coalesce(new.for_user_id, new.added_by_user_id);
  return new;
end;
$$;

-- ============================================================
-- A deleted list is gone for everyone. Its givers only reach their
-- own gifts, through my_gifts().
-- ============================================================

-- user_owns_wishlist deliberately stays as it is: it's what hides
-- secret gifts and claims from the owner, deleted list or not.

create or replace function public.wishlist_in_user_group(p_wishlist_id uuid, p_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.wishlist_groups wg
    join public.group_members gm on gm.group_id = wg.group_id
    join public.wishlists w on w.id = wg.wishlist_id
    where wg.wishlist_id = p_wishlist_id and gm.user_id = p_user_id and w.deleted_at is null
  );
$$;

create or replace function public.can_manage_wishlist(p_wishlist_id uuid, p_acting_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.wishlists w
    where w.id = p_wishlist_id and w.deleted_at is null and public.can_act_as(w.user_id, p_acting_user_id)
  );
$$;

drop policy if exists "wishlists_select" on public.wishlists;
create policy "wishlists_select" on public.wishlists for select to authenticated using (
  deleted_at is null
  and (public.can_act_as(user_id, auth.uid()) or public.wishlist_in_user_group(id, auth.uid()))
);

drop policy if exists "wishlists_update" on public.wishlists;
create policy "wishlists_update" on public.wishlists for update to authenticated
using (deleted_at is null and public.can_act_as(user_id, auth.uid()));

-- Deleting goes through delete_wishlist(), which looks after givers.
drop policy if exists "wishlists_delete" on public.wishlists;
revoke insert, delete on public.wishlists from anon, authenticated;
grant insert (user_id, title, description, occasion_date) on public.wishlists to authenticated;

-- ============================================================
-- Deleting
-- ============================================================

-- The day an occasion list closes, or null without an occasion
create or replace function public.closing_date(p_occasion_date date)
returns date language sql immutable set search_path = public as $$
  select p_occasion_date + 30;
$$;

-- The hint in the delete dialog. Leaves out secret gifts, so it can't
-- give away that there are any.
create or replace function public.wishlist_has_bought_items(p_wishlist_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.can_manage_wishlist(p_wishlist_id, auth.uid()) and exists (
    select 1 from public.items i
    join public.claims c on c.item_id = i.id
    where i.wishlist_id = p_wishlist_id
      and not i.is_secret_gift
      and i.removed_at is null
      and i.received_at is null
      and c.is_purchased
      and c.claimed_by_user_id <> auth.uid()
  );
$$;

-- Returns nothing either way, so the caller can't tell whether
-- anything was kept for a giver.
create or replace function public.delete_wishlist(p_wishlist_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_list public.wishlists;
begin
  select * into v_list from public.wishlists where id = p_wishlist_id for update;

  if not public.can_manage_wishlist(p_wishlist_id, auth.uid()) then
    raise exception 'You can''t delete this wishlist' using errcode = '42501';
  end if;

  -- Wait for claims being made right now, so none slips through
  perform 1 from public.items where wishlist_id = p_wishlist_id for update;

  -- A manager who claimed something themselves doesn't need it kept
  delete from public.claims c using public.items i
  where i.id = c.item_id and i.wishlist_id = p_wishlist_id and c.claimed_by_user_id = auth.uid();

  delete from public.items i
  where i.wishlist_id = p_wishlist_id
    and (
      public.closing_date(v_list.occasion_date) <= current_date
      or not exists (select 1 from public.claims c where c.item_id = i.id)
    );

  if exists (select 1 from public.items where wishlist_id = p_wishlist_id) then
    update public.items set removed_at = coalesce(removed_at, now()) where wishlist_id = p_wishlist_id;
    update public.wishlists set deleted_at = now(), updated_at = now() where id = p_wishlist_id;
  else
    delete from public.wishlists where id = p_wishlist_id;
  end if;
end;
$$;

-- ============================================================
-- Closing and cleaning up. Run by the nightly job only.
-- ============================================================

create or replace function public.close_wishlist(p_wishlist_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform 1 from public.items where wishlist_id = p_wishlist_id for update;

  delete from public.items
  where wishlist_id = p_wishlist_id
    and (is_secret_gift or received_at is not null or removed_at is not null);

  delete from public.claims c using public.items i
  where i.id = c.item_id and i.wishlist_id = p_wishlist_id and not c.is_purchased;

  update public.items set wishlist_id = null, list_closed_at = now() where wishlist_id = p_wishlist_id;
  delete from public.wishlists where id = p_wishlist_id;
end;
$$;

create or replace function public.close_and_clean_up_wishlists()
returns void language plpgsql security definer set search_path = public as $$
begin
  -- Occasion lists whose time is up
  perform public.close_wishlist(id) from public.wishlists
  where deleted_at is null and public.closing_date(occasion_date) <= current_date;

  -- Items removed from a list without a date, or from no list
  delete from public.items i
  where i.removed_at < now() - interval '90 days'
    and not exists (
      select 1 from public.wishlists w where w.id = i.wishlist_id and w.occasion_date is not null
    );

  -- Items of deleted occasion lists
  delete from public.items i using public.wishlists w
  where w.id = i.wishlist_id and w.deleted_at is not null and public.closing_date(w.occasion_date) <= current_date;

  -- Deleted lists nobody has a gift on any more
  delete from public.wishlists w
  where w.deleted_at is not null and not exists (select 1 from public.items i where i.wishlist_id = w.id);

  -- Late gifts from closed lists
  delete from public.claims c using public.items i
  where i.id = c.item_id and i.wishlist_id is null and i.list_closed_at < now() - interval '90 days';
end;
$$;

revoke execute on function public.close_wishlist(uuid), public.close_and_clean_up_wishlists()
  from public, anon, authenticated;

-- ============================================================
-- Leaving a group: only mention gifts that still matter
-- ============================================================

create or replace function public.gifts_lost_by_leaving(p_group_id uuid)
returns table (claim_id uuid, item_name text, person_name text, is_purchased boolean)
language sql stable security definer set search_path = public as $$
  select c.id, i.name, u.name, c.is_purchased
  from public.claims c
  join public.items i on i.id = c.item_id
  join public.users u on u.id = i.for_user_id
  where c.claimed_by_user_id = auth.uid()
    and i.removed_at is null
    and i.received_at is null
    and exists (
      select 1 from public.wishlist_groups wg
      join public.group_members gm on gm.group_id = wg.group_id and gm.user_id = auth.uid()
      where wg.wishlist_id = i.wishlist_id and wg.group_id = p_group_id
    )
    and not exists (
      select 1 from public.wishlist_groups wg
      join public.group_members gm on gm.group_id = wg.group_id and gm.user_id = auth.uid()
      where wg.wishlist_id = i.wishlist_id and wg.group_id <> p_group_id
    )
    and not public.can_manage_wishlist(i.wishlist_id, auth.uid())
  order by u.name, i.name;
$$;

-- Removed items are skipped: nobody else can claim them, so there's
-- nothing to free. Received ones are dropped without a note.
create or replace function public.free_claims_without_access(p_user_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_claim record;
begin
  for v_claim in
    select c.id, i.name as item_name, u.name as person_name, i.received_at
    from public.claims c
    join public.items i on i.id = c.item_id
    join public.users u on u.id = i.for_user_id
    where c.claimed_by_user_id = p_user_id
      and not c.is_purchased
      and i.wishlist_id is not null
      and i.removed_at is null
      and not public.wishlist_in_user_group(i.wishlist_id, p_user_id)
      and not public.can_manage_wishlist(i.wishlist_id, p_user_id)
  loop
    delete from public.claims where id = v_claim.id;
    -- Whoever caused this themselves was already asked
    if p_user_id is distinct from auth.uid() and v_claim.received_at is null then
      insert into public.gift_notices (user_id, item_name, person_name)
      values (p_user_id, v_claim.item_name, v_claim.person_name);
    end if;
  end loop;
end;
$$;

-- ============================================================
-- My gifts: also say when a list was deleted or closed
-- ============================================================

drop function public.my_gifts();
create function public.my_gifts()
returns table (
  claim_id uuid, item_id uuid, quantity_claimed integer, is_purchased boolean, seen_item jsonb,
  name text, description text, price numeric, url text, quantity integer, is_secret_gift boolean,
  removed_at timestamptz, received_at timestamptz,
  person_id uuid, person_name text, person_image text,
  wishlist_id uuid, wishlist_title text, occasion_date date, can_open_list boolean,
  list_deleted_at timestamptz, list_closed_at timestamptz,
  total_claimed bigint
)
language sql stable security definer set search_path = public as $$
  select
    c.id, i.id, c.quantity_claimed, c.is_purchased, c.seen_item,
    i.name, i.description, i.price, i.url, i.quantity, i.is_secret_gift,
    i.removed_at, i.received_at,
    u.id, u.name, u.profile_image,
    w.id, w.title, w.occasion_date,
    coalesce(
      public.wishlist_in_user_group(w.id, auth.uid()) or public.can_manage_wishlist(w.id, auth.uid()),
      false
    ),
    w.deleted_at, i.list_closed_at,
    (select sum(o.quantity_claimed) from public.claims o where o.item_id = i.id)
  from public.claims c
  join public.items i on i.id = c.item_id
  join public.users u on u.id = i.for_user_id
  left join public.wishlists w on w.id = i.wishlist_id
  where c.claimed_by_user_id = auth.uid();
$$;

revoke execute on function
  public.my_gifts(), public.wishlist_has_bought_items(uuid), public.delete_wishlist(uuid)
  from public, anon;
grant execute on function
  public.my_gifts(), public.wishlist_has_bought_items(uuid), public.delete_wishlist(uuid)
  to authenticated;

commit;

-- ============================================================
-- The nightly job, 02:15 UTC. Separate from the transaction above,
-- so if this part fails everything else still stands. Safe to rerun.
-- ============================================================

create extension if not exists pg_cron with schema pg_catalog;

select cron.schedule(
  'close-and-clean-up-wishlists',
  '15 2 * * *',
  $$select public.close_and_clean_up_wishlists()$$
);
