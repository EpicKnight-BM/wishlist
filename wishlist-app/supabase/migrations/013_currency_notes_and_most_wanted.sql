-- ============================================================
-- Migration 013: Currency, claim notes, most wanted
-- Run this in: Supabase Dashboard → SQL Editor → New Query
--
--   1. Each item has its own currency. Items from before this keep
--      showing dollars, because that's what the app showed so far.
--   2. The owner can star the items they want most. Like a price,
--      this never sends anyone an email.
--   3. A giver can leave a short note on their claim. The column has
--      been there from the start; it now has a maximum length, and
--      My Gifts returns it. The same people see it as see the claim,
--      so never the owner.
-- ============================================================

begin;

alter table public.items
  add column currency text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  add column most_wanted boolean not null default false;

grant insert (currency, most_wanted), update (currency, most_wanted) on public.items to authenticated;

alter table public.claims
  add constraint claims_notes_length check (char_length(notes) <= 200);

-- Snapshots taken before this have no currency. The app reads those
-- as dollars, same as above.
create or replace function public.item_snapshot(p_item public.items)
returns jsonb language sql immutable set search_path = public as $$
  select jsonb_build_object(
    'name', p_item.name, 'description', p_item.description, 'price', p_item.price,
    'currency', p_item.currency, 'url', p_item.url, 'quantity', p_item.quantity
  );
$$;

-- Same as in 012, except that the currency is left out of the
-- comparison along with the price: changing only those sends nothing.
create or replace function public.queue_gift_updates()
returns void language plpgsql security definer set search_path = public as $$
declare
  v_row record;
  v_state jsonb;
  v_before jsonb;
  v_update jsonb;
begin
  create temporary table if not exists due_updates (user_id uuid, person text, update jsonb) on commit drop;
  truncate due_updates;

  for v_row in
    with waiting as (
      select p.claim_id, c.claimed_by_user_id, i.for_user_id,
        -- One clock per giver and person, so tidying a whole list is one email
        max(p.last_change_at) over w as last_change_at,
        min(p.first_change_at) over w as first_change_at
      from public.pending_gift_updates p
      join public.claims c on c.id = p.claim_id
      join public.items i on i.id = c.item_id
      window w as (partition by c.claimed_by_user_id, i.for_user_id)
    )
    select c.id as claim_id, c.claimed_by_user_id, c.is_purchased, c.seen_item, c.emailed_state,
      i as item, u.name as person, w.deleted_at as list_deleted_at, w.occasion_date
    from waiting
    join public.claims c on c.id = waiting.claim_id
    join public.items i on i.id = c.item_id
    join public.users u on u.id = i.for_user_id
    left join public.wishlists w on w.id = i.wishlist_id
    where waiting.last_change_at <= now() - interval '1 hour'
       or waiting.first_change_at <= now() - interval '3 hours'
  loop
    delete from public.pending_gift_updates where claim_id = v_row.claim_id;

    v_state := (public.item_snapshot(v_row.item) - '{price,currency}'::text[]) || jsonb_build_object(
      'removed', (v_row.item).removed_at is not null,
      'received', (v_row.item).received_at is not null
    );
    v_before := coalesce(
      v_row.emailed_state, (v_row.seen_item - '{price,currency}'::text[]) || '{"removed": false, "received": false}'
    );
    continue when v_state = v_before;

    v_update := null;
    if (v_row.item).received_at is not null then
      -- Once the occasion has come, ticking it off is just tidying up
      if not v_row.is_purchased
         and (v_row.occasion_date is null or v_row.occasion_date > public.today_in_budapest()) then
        v_update := jsonb_build_object('type', 'received');
      end if;
    elsif (v_row.item).removed_at is not null then
      v_update := jsonb_build_object(
        'type', 'removed',
        'list_deleted', v_row.list_deleted_at is not null,
        'back_on_list', v_row.list_deleted_at is null and exists (
          select 1 from public.items again
          where again.wishlist_id = (v_row.item).wishlist_id
            and again.removed_at is null and not again.is_secret_gift
            and lower(trim(again.name)) = lower(trim((v_row.item).name))
        )
      );
    elsif (v_row.seen_item - '{price,currency}'::text[]) is distinct from (public.item_snapshot(v_row.item) - '{price,currency}'::text[]) then
      v_update := jsonb_build_object(
        'type', 'changed', 'seen', v_row.seen_item, 'now', public.item_snapshot(v_row.item)
      );
    end if;

    update public.claims set emailed_state = v_state where id = v_row.claim_id;

    if v_update is not null then
      insert into due_updates values (
        v_row.claimed_by_user_id, v_row.person,
        v_update || jsonb_build_object(
          'item', (v_row.item).name, 'person', v_row.person, 'bought', v_row.is_purchased
        )
      );
    end if;
  end loop;

  insert into public.email_outbox (user_id, topic, kind, data)
  select d.user_id, 'changes', 'gift_updates',
    jsonb_build_object('updates', jsonb_agg(d.update order by d.person, d.update->>'item'))
  from due_updates d
  join public.users u on u.id = d.user_id and u.email is not null
  group by d.user_id;
end;
$$;

-- Same as in 011, plus the currency and your own note
drop function public.my_gifts();
create function public.my_gifts()
returns table (
  claim_id uuid, item_id uuid, quantity_claimed integer, is_purchased boolean, seen_item jsonb,
  name text, description text, price numeric, currency text, url text, quantity integer, is_secret_gift boolean,
  removed_at timestamptz, received_at timestamptz,
  person_id uuid, person_name text, person_image text,
  wishlist_id uuid, wishlist_title text, occasion_date date, can_open_list boolean,
  list_deleted_at timestamptz, list_closed_at timestamptz,
  total_claimed bigint, notes text
)
language sql stable security definer set search_path = public as $$
  select
    c.id, i.id, c.quantity_claimed, c.is_purchased, c.seen_item,
    i.name, i.description, i.price, i.currency, i.url, i.quantity, i.is_secret_gift,
    i.removed_at, i.received_at,
    u.id, u.name, u.profile_image,
    w.id, w.title, w.occasion_date,
    coalesce(
      public.wishlist_in_user_group(w.id, auth.uid()) or public.can_manage_wishlist(w.id, auth.uid()),
      false
    ),
    w.deleted_at, i.list_closed_at,
    (select sum(o.quantity_claimed) from public.claims o where o.item_id = i.id),
    c.notes
  from public.claims c
  join public.items i on i.id = c.item_id
  join public.users u on u.id = i.for_user_id
  left join public.wishlists w on w.id = i.wishlist_id
  where c.claimed_by_user_id = auth.uid();
$$;

revoke execute on function public.my_gifts() from public, anon;
grant execute on function public.my_gifts() to authenticated;

commit;
