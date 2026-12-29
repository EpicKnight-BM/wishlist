-- ============================================================
-- Migration 010: Editing, "I got this", items for children, and
-- what happens to claims when someone loses access to a list
-- Run this in: Supabase Dashboard → SQL Editor → New Query
--
--   1. items.for_user_id: who an item is for, not just who added it.
--      Gives a managed profile its own loose items.
--   2. claims.seen_item: the item as the giver last saw it, so the
--      app can show exactly what the owner changed since.
--   3. items.received_at: the owner has it now, from anyone.
--   4. Losing access to a list (leaving, being removed, the list no
--      longer being shared) frees claims that weren't bought yet.
--      Bought ones stay. This replaces the rule from migration 004,
--      where every claim was kept. Leaving goes through
--      leave_group(), where the giver can also free bought gifts.
--   5. my_gifts(): everything the caller is giving, including gifts
--      on lists they can't open any more.
--
-- As in 009, functions that say anything about claims only ever
-- answer for auth.uid().
-- ============================================================

begin;

-- ============================================================
-- Columns
-- ============================================================

alter table public.items add column received_at timestamptz;
alter table public.items add column for_user_id uuid references public.users(id) on delete cascade;

update public.items i
set for_user_id = coalesce(
  (select w.user_id from public.wishlists w where w.id = i.wishlist_id),
  i.added_by_user_id
);

alter table public.items alter column for_user_id set not null;
create index on public.items (for_user_id);

-- On a wishlist, an item is always for that list's owner.
create or replace function public.set_item_recipient()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.wishlist_id is not null then
    select w.user_id into new.for_user_id from public.wishlists w where w.id = new.wishlist_id;
  end if;
  new.for_user_id := coalesce(new.for_user_id, new.added_by_user_id);
  return new;
end;
$$;

create trigger items_set_recipient
  before insert or update of wishlist_id on public.items
  for each row execute procedure public.set_item_recipient();

create or replace function public.item_snapshot(p_item public.items)
returns jsonb language sql immutable set search_path = public as $$
  select jsonb_build_object(
    'name', p_item.name, 'description', p_item.description, 'price', p_item.price,
    'url', p_item.url, 'quantity', p_item.quantity
  );
$$;

alter table public.claims add column seen_item jsonb;
update public.claims c set seen_item = public.item_snapshot(i) from public.items i where i.id = c.item_id;

-- Notes for a giver whose claim was freed without them doing anything
create table public.gift_notices (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.users(id) on delete cascade,
  item_name    text not null,
  person_name  text not null,
  created_at   timestamptz not null default now()
);
create index on public.gift_notices (user_id);
alter table public.gift_notices enable row level security;
revoke all on public.gift_notices from anon, authenticated;
grant select, delete on public.gift_notices to authenticated;
create policy "gift_notices_select" on public.gift_notices for select to authenticated using (user_id = auth.uid());
create policy "gift_notices_delete" on public.gift_notices for delete to authenticated using (user_id = auth.uid());

-- ============================================================
-- Items: who can see, add and edit
-- ============================================================

-- Regular items belong to the person they're for (or whoever manages
-- them). Secret gifts belong to the giver who added them.
create or replace function public.can_edit_item(p_item_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.items i
    where i.id = p_item_id
      and i.removed_at is null
      and case when i.is_secret_gift
        then i.added_by_user_id = auth.uid()
        else public.can_act_as(i.for_user_id, auth.uid())
      end
  );
$$;

drop policy if exists "items_select" on public.items;
create policy "items_select" on public.items for select to authenticated using (
  (
    (
      removed_at is null
      and (
        (wishlist_id is null and not is_secret_gift and public.can_act_as(for_user_id, auth.uid()))
        or public.can_manage_wishlist(wishlist_id, auth.uid())
        or public.wishlist_in_user_group(wishlist_id, auth.uid())
      )
    )
    or (wishlist_id is not null and public.i_claimed_item(id))
  )
  and (is_secret_gift = false or not public.user_owns_wishlist(wishlist_id, auth.uid()))
);

drop policy if exists "items_insert" on public.items;
create policy "items_insert" on public.items for insert to authenticated with check (
  added_by_user_id = auth.uid()
  and case
    when is_secret_gift then
      wishlist_id is not null
      and not public.user_owns_wishlist(wishlist_id, auth.uid())
      and (public.wishlist_in_user_group(wishlist_id, auth.uid()) or public.can_manage_wishlist(wishlist_id, auth.uid()))
    when wishlist_id is null then public.can_act_as(for_user_id, auth.uid())
    else public.can_manage_wishlist(wishlist_id, auth.uid())
  end
);

drop policy if exists "items_update" on public.items;
create policy "items_update" on public.items for update to authenticated
using (
  removed_at is null
  and case when is_secret_gift
    then added_by_user_id = auth.uid()
    else public.can_act_as(for_user_id, auth.uid())
  end
)
with check (
  case
    when is_secret_gift then
      wishlist_id is not null and not public.user_owns_wishlist(wishlist_id, auth.uid())
      and (public.wishlist_in_user_group(wishlist_id, auth.uid()) or public.can_manage_wishlist(wishlist_id, auth.uid()))
    when wishlist_id is null then public.can_act_as(for_user_id, auth.uid())
    else public.can_manage_wishlist(wishlist_id, auth.uid())
  end
);

grant insert (for_user_id) on public.items to authenticated;

revoke insert on public.claims from anon, authenticated;
grant insert (item_id, claimed_by_user_id, quantity_claimed, notes, is_purchased)
  on public.claims to authenticated;

-- ============================================================
-- Wishlists: editable fields, and no dates in the past
-- ============================================================

revoke update on public.wishlists from anon, authenticated;
grant update (title, description, occasion_date, updated_at) on public.wishlists to authenticated;

create or replace function public.check_occasion_date()
returns trigger language plpgsql set search_path = public as $$
begin
  -- One day of slack: it can still be "today" for someone west of the server.
  -- Only checked when the date changes, so an old list can still be renamed.
  if new.occasion_date < current_date - 1
     and (tg_op = 'INSERT' or new.occasion_date is distinct from old.occasion_date) then
    raise exception 'DATE_IN_PAST';
  end if;
  return new;
end;
$$;

create trigger wishlists_check_occasion_date
  before insert or update of occasion_date on public.wishlists
  for each row execute procedure public.check_occasion_date();

-- ============================================================
-- Claims: also refuse received items, and remember what was claimed
-- ============================================================

create or replace function public.enforce_claim_limit()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_item public.items;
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
  select * into v_item from public.items where id = new.item_id for update;

  if tg_op = 'INSERT' then
    if v_item.id is null or v_item.removed_at is not null then
      raise exception 'ITEM_REMOVED';
    end if;
    if v_item.received_at is not null then
      raise exception 'ITEM_RECEIVED';
    end if;
    new.seen_item := public.item_snapshot(v_item);
  end if;

  select coalesce(sum(quantity_claimed), 0) into v_taken
  from public.claims where item_id = new.item_id and id <> new.id;

  if v_taken + new.quantity_claimed > v_item.quantity then
    raise exception 'ITEM_TAKEN';
  end if;

  return new;
end;
$$;

-- The giver has read the "changed since you claimed it" note.
create or replace function public.acknowledge_item_changes(p_claim_id uuid)
returns void language sql security definer set search_path = public as $$
  update public.claims c
  set seen_item = public.item_snapshot(i)
  from public.items i
  where c.id = p_claim_id and c.claimed_by_user_id = auth.uid() and i.id = c.item_id;
$$;

-- ============================================================
-- The owner's side: hint, remove, received
-- ============================================================

-- Have others bought more than p_more_than of this? With the default
-- of 0: has anyone else bought it at all? Only answers people who can
-- edit the item, and never says anything about unbought claims.
drop function if exists public.item_is_bought(uuid);
create or replace function public.item_is_bought(p_item_id uuid, p_more_than integer default 0)
returns boolean language sql stable security definer set search_path = public as $$
  select public.can_edit_item(p_item_id) and coalesce((
    select sum(c.quantity_claimed) from public.claims c
    where c.item_id = p_item_id and c.is_purchased and c.claimed_by_user_id <> auth.uid()
  ), 0) > greatest(p_more_than, 0);
$$;

create or replace function public.remove_item(p_item_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform 1 from public.items where id = p_item_id for update;

  if not public.can_edit_item(p_item_id) then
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

create or replace function public.set_item_received(p_item_id uuid, p_received boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.can_edit_item(p_item_id)
     or exists (select 1 from public.items where id = p_item_id and is_secret_gift) then
    raise exception 'You can''t change this item' using errcode = '42501';
  end if;

  update public.items
  set received_at = case when p_received then coalesce(received_at, now()) end, updated_at = now()
  where id = p_item_id;
end;
$$;

-- ============================================================
-- Losing access to a list
-- ============================================================

-- Not callable through the API: it takes a user id.
create or replace function public.free_claims_without_access(p_user_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_claim record;
begin
  for v_claim in
    select c.id, i.name as item_name, u.name as person_name
    from public.claims c
    join public.items i on i.id = c.item_id
    join public.users u on u.id = i.for_user_id
    where c.claimed_by_user_id = p_user_id
      and not c.is_purchased
      and i.wishlist_id is not null
      and not public.wishlist_in_user_group(i.wishlist_id, p_user_id)
      and not public.can_manage_wishlist(i.wishlist_id, p_user_id)
  loop
    delete from public.claims where id = v_claim.id;
    -- Whoever caused this themselves was already asked
    if p_user_id is distinct from auth.uid() then
      insert into public.gift_notices (user_id, item_name, person_name)
      values (p_user_id, v_claim.item_name, v_claim.person_name);
    end if;
  end loop;
end;
$$;

revoke execute on function public.free_claims_without_access(uuid) from public, anon, authenticated;

create or replace function public.free_claims_after_leaving()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.free_claims_without_access(old.user_id)
  where exists (select 1 from public.users where id = old.user_id);
  return old;
end;
$$;

create trigger on_group_member_removed_free_claims
  after delete on public.group_members
  for each row execute procedure public.free_claims_after_leaving();

create or replace function public.free_claims_after_unsharing()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.free_claims_without_access(g.user_id)
  from (
    select distinct c.claimed_by_user_id as user_id
    from public.claims c join public.items i on i.id = c.item_id
    where i.wishlist_id = old.wishlist_id
  ) g;
  return old;
end;
$$;

create trigger on_wishlist_unshared_free_claims
  after delete on public.wishlist_groups
  for each row execute procedure public.free_claims_after_unsharing();

-- The caller's gifts on lists they'd lose by leaving this group
create or replace function public.gifts_lost_by_leaving(p_group_id uuid)
returns table (claim_id uuid, item_name text, person_name text, is_purchased boolean)
language sql stable security definer set search_path = public as $$
  select c.id, i.name, u.name, c.is_purchased
  from public.claims c
  join public.items i on i.id = c.item_id
  join public.users u on u.id = i.for_user_id
  where c.claimed_by_user_id = auth.uid()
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

-- p_free_claim_ids: bought gifts the caller isn't giving after all
create or replace function public.leave_group(p_group_id uuid, p_free_claim_ids uuid[] default '{}')
returns void language plpgsql security definer set search_path = public as $$
declare
  v_member public.group_members;
begin
  select * into v_member from public.group_members
  where group_id = p_group_id and user_id = auth.uid();

  if v_member.id is null then
    raise exception 'You''re not a member of this group' using errcode = '42501';
  end if;
  if v_member.role = 'admin' and not public.group_has_other_admin(p_group_id, v_member.id) then
    raise exception 'LAST_ADMIN';
  end if;

  delete from public.claims c
  where c.claimed_by_user_id = auth.uid()
    and c.id = any(p_free_claim_ids)
    and c.id in (select l.claim_id from public.gifts_lost_by_leaving(p_group_id) l);

  delete from public.group_members where id = v_member.id;
end;
$$;

-- ============================================================
-- My gifts
-- ============================================================

-- SECURITY DEFINER because a giver keeps a bought gift after losing
-- access to the list, and still needs to see what it is and who
-- it's for.
create or replace function public.my_gifts()
returns table (
  claim_id uuid, item_id uuid, quantity_claimed integer, is_purchased boolean, seen_item jsonb,
  name text, description text, price numeric, url text, quantity integer, is_secret_gift boolean,
  removed_at timestamptz, received_at timestamptz,
  person_id uuid, person_name text, person_image text,
  wishlist_id uuid, wishlist_title text, occasion_date date, can_open_list boolean,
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
    (select sum(o.quantity_claimed) from public.claims o where o.item_id = i.id)
  from public.claims c
  join public.items i on i.id = c.item_id
  join public.users u on u.id = i.for_user_id
  left join public.wishlists w on w.id = i.wishlist_id
  where c.claimed_by_user_id = auth.uid();
$$;

revoke execute on function
  public.can_edit_item(uuid), public.acknowledge_item_changes(uuid), public.item_is_bought(uuid, integer),
  public.set_item_received(uuid, boolean), public.gifts_lost_by_leaving(uuid),
  public.leave_group(uuid, uuid[]), public.my_gifts()
  from public, anon;
grant execute on function
  public.can_edit_item(uuid), public.acknowledge_item_changes(uuid), public.item_is_bought(uuid, integer),
  public.set_item_received(uuid, boolean), public.gifts_lost_by_leaving(uuid),
  public.leave_group(uuid, uuid[]), public.my_gifts()
  to authenticated;

commit;
