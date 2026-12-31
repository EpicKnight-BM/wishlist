-- ============================================================
-- Migration 014: Favourites, the general wishlist, "I gave it"
-- Run this in: Supabase Dashboard → SQL Editor → New Query
--
--   1. Everyone gets a general wishlist: no date, can't be deleted,
--      shared with every group they join. That includes people and
--      children who are already here, for the groups they're in now.
--      It starts empty.
--   2. "Always happy with" and "Please don't": short lists about a
--      person, for everyone who shares a group with them.
--   3. "I'll get this" on a favourite puts a copy on one of the
--      person's lists, as a secret gift claimed by the giver. The
--      favourite itself never changes.
--   4. "I gave it" clears a secret gift. The owner can't see those,
--      so on a list without a date nothing else would.
--      Copies of favourites also go by themselves, 90 days after
--      they were bought (or claimed, if they never were).
-- ============================================================

begin;

-- An account that had shared a list couldn't be deleted. Now that
-- everyone shares one, that would be every account.
alter table public.wishlist_groups
  alter column added_by drop not null,
  drop constraint wishlist_groups_added_by_fkey,
  add constraint wishlist_groups_added_by_fkey
    foreign key (added_by) references public.users(id) on delete set null;

-- ============================================================
-- The general wishlist
-- ============================================================

alter table public.wishlists
  add column is_general boolean not null default false,
  add constraint wishlists_general_stays check (
    not is_general or (occasion_date is null and deleted_at is null)
  );
create unique index wishlists_one_general_each on public.wishlists (user_id) where is_general;

create or replace function public.create_general_wishlist()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.wishlists (user_id, title, is_general)
  values (new.id, 'General wishlist', true)
  on conflict do nothing;
  return new;
end;
$$;

create trigger on_user_created_general_wishlist
  after insert on public.users
  for each row execute procedure public.create_general_wishlist();

-- Taking it out of a group later is up to them, and it stays out
-- unless they leave and join again.
create or replace function public.share_general_wishlist()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.wishlist_groups (wishlist_id, group_id, added_by)
  select id, new.group_id, new.user_id from public.wishlists
  where user_id = new.user_id and is_general
  on conflict (wishlist_id, group_id) do nothing;
  return new;
end;
$$;

create trigger on_group_member_added_share_general
  after insert on public.group_members
  for each row execute procedure public.share_general_wishlist();

insert into public.wishlists (user_id, title, is_general)
select id, 'General wishlist', true from public.users;

insert into public.wishlist_groups (wishlist_id, group_id, added_by)
select w.id, gm.group_id, gm.user_id
from public.wishlists w join public.group_members gm on gm.user_id = w.user_id
where w.is_general;

-- Same as in 011, except that it refuses the general wishlist
create or replace function public.delete_wishlist(p_wishlist_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_list public.wishlists;
begin
  select * into v_list from public.wishlists where id = p_wishlist_id for update;

  if not public.can_manage_wishlist(p_wishlist_id, auth.uid()) then
    raise exception 'You can''t delete this wishlist' using errcode = '42501';
  end if;

  if v_list.is_general then
    raise exception 'GENERAL_WISHLIST';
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
-- Always happy with / Please don't
-- ============================================================

create table public.gift_preferences (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.users(id) on delete cascade,
  kind        text not null check (kind in ('favourite', 'avoid')),
  name        text not null check (char_length(trim(name)) between 1 and 100),
  created_at  timestamptz not null default now()
);
create index gift_preferences_user on public.gift_preferences (user_id);

create or replace function public.shares_group_with(p_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.group_members mine
    join public.group_members theirs on theirs.group_id = mine.group_id
    where mine.user_id = auth.uid() and theirs.user_id = p_user_id
  );
$$;

alter table public.gift_preferences enable row level security;
revoke all on public.gift_preferences from anon, authenticated;
grant select, delete, insert (user_id, kind, name) on public.gift_preferences to authenticated;

create policy "gift_preferences_select" on public.gift_preferences for select to authenticated
  using (public.can_act_as(user_id, auth.uid()) or public.shares_group_with(user_id));
create policy "gift_preferences_insert" on public.gift_preferences for insert to authenticated
  with check (public.can_act_as(user_id, auth.uid()));
create policy "gift_preferences_delete" on public.gift_preferences for delete to authenticated
  using (public.can_act_as(user_id, auth.uid()));

-- ============================================================
-- Getting a favourite
-- ============================================================

-- Not a foreign key on purpose: the copy lives on when its owner
-- deletes the favourite, and still has to be cleaned up like one.
-- Can't be written through the API.
alter table public.items add column from_favourite_id uuid;
create index items_from_favourite on public.items (from_favourite_id) where from_favourite_id is not null;

alter table public.claims add column purchased_at timestamptz;

create or replace function public.note_when_purchased()
returns trigger language plpgsql set search_path = public as $$
begin
  if not new.is_purchased then
    new.purchased_at := null;
  elsif tg_op = 'INSERT' or not old.is_purchased then
    new.purchased_at := now();
  end if;
  return new;
end;
$$;

create trigger claims_note_when_purchased
  before insert or update of is_purchased on public.claims
  for each row execute procedure public.note_when_purchased();

create or replace function public.claim_favourite(p_favourite_id uuid, p_wishlist_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_favourite public.gift_preferences;
  v_item_id uuid;
begin
  -- The same people who may add a secret gift to the list by hand
  if public.user_owns_wishlist(p_wishlist_id, auth.uid())
     or not coalesce(
       public.wishlist_in_user_group(p_wishlist_id, auth.uid())
       or public.can_manage_wishlist(p_wishlist_id, auth.uid()), false
     ) then
    raise exception 'You can''t add to this wishlist' using errcode = '42501';
  end if;

  select f.* into v_favourite
  from public.gift_preferences f
  join public.wishlists w on w.id = p_wishlist_id and w.user_id = f.user_id
  where f.id = p_favourite_id and f.kind = 'favourite';
  if v_favourite.id is null then
    raise exception 'FAVOURITE_GONE';
  end if;

  insert into public.items (wishlist_id, added_by_user_id, is_secret_gift, name, from_favourite_id)
  values (p_wishlist_id, auth.uid(), true, trim(v_favourite.name), v_favourite.id)
  returning id into v_item_id;

  insert into public.claims (item_id, claimed_by_user_id) values (v_item_id, auth.uid());
end;
$$;

-- Same as in 009, and a copy of a favourite goes too when its giver
-- changes their mind: the favourite is still there to pick again.
create or replace function public.delete_removed_item_without_claims()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from public.items i
  where i.id = old.item_id
    and (i.removed_at is not null or i.from_favourite_id is not null)
    and not exists (select 1 from public.claims c where c.item_id = i.id);
  return old;
end;
$$;

-- ============================================================
-- "I gave it"
-- ============================================================

-- Takes your part of a secret gift off the list. What others are
-- giving stays, without telling them the quantity changed.
create or replace function public.give_secret_gift(p_claim_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_item public.items;
  v_given integer;
  v_others integer;
  v_left integer;
begin
  select i.* into v_item
  from public.items i join public.claims c on c.item_id = i.id
  where c.id = p_claim_id and c.claimed_by_user_id = auth.uid() and i.is_secret_gift
  for update of i;
  if v_item.id is null then
    raise exception 'You can''t change this gift' using errcode = '42501';
  end if;

  delete from public.claims where id = p_claim_id returning quantity_claimed into v_given;
  select coalesce(sum(quantity_claimed), 0) into v_others from public.claims where item_id = v_item.id;
  v_left := greatest(v_item.quantity - v_given, v_others);

  if v_left = 0 then
    delete from public.items where id = v_item.id;
  else
    update public.items set quantity = v_left, updated_at = now() where id = v_item.id;
    update public.claims
    set seen_item = jsonb_set(seen_item, '{quantity}', to_jsonb(v_left))
    where item_id = v_item.id and seen_item is not null;
  end if;
end;
$$;

-- ============================================================
-- The nightly job, same as in 011 plus the last part
-- ============================================================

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

  -- Copies of a favourite on a list without a date, which would
  -- otherwise stay taken forever
  delete from public.items i using public.wishlists w
  where w.id = i.wishlist_id and w.occasion_date is null and i.from_favourite_id is not null
    and not exists (
      select 1 from public.claims c
      where c.item_id = i.id and coalesce(c.purchased_at, c.claimed_at) > now() - interval '90 days'
    );
end;
$$;

revoke execute on function
  public.create_general_wishlist(), public.share_general_wishlist(), public.note_when_purchased(),
  public.close_and_clean_up_wishlists(), public.delete_removed_item_without_claims()
  from public, anon, authenticated;
revoke execute on function
  public.delete_wishlist(uuid), public.shares_group_with(uuid),
  public.claim_favourite(uuid, uuid), public.give_secret_gift(uuid)
  from public, anon;
grant execute on function
  public.delete_wishlist(uuid), public.shares_group_with(uuid),
  public.claim_favourite(uuid, uuid), public.give_secret_gift(uuid)
  to authenticated;

commit;
