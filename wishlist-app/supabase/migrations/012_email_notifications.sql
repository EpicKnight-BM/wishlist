-- ============================================================
-- Migration 012: Email notifications
-- Run this in: Supabase Dashboard → SQL Editor → New Query
--
-- The database decides what to send, to whom and when. The website
-- writes the emails and sends them (app/api/emails/send), called
-- once a minute while there's something to send.
--
-- SWITCHED OFF until the site is online. Nothing is queued before
-- that. To switch on:
--   update public.email_settings
--   set enabled = true, site_url = 'https://…', secret = '…';
-- with the same secret as EMAIL_SENDER_SECRET on the website.
--
--   To givers, an hour after the owner's last change (3 hours at
--   most): an item was removed or changed, or the owner has it now.
--   At once: they lost access to a group or list.
--   At 9:00 Budapest time: 7 days before an occasion with something
--   left to buy.
--
--   To owners, at 9:00: the day after the occasion, and 7 days before
--   the list closes. These only ever look at the owner's own ticks,
--   never at claims, so they can't give anything away.
-- ============================================================

begin;

-- ============================================================
-- Tables. None of them can be reached through the API, apart from
-- your own preferences.
-- ============================================================

create table public.email_settings (
  only_row  boolean primary key default true check (only_row),
  enabled   boolean not null default false,
  site_url  text,
  secret    text,
  check (not enabled or coalesce(site_url like 'http%' and length(secret) >= 20, false))
);
insert into public.email_settings default values;

create table public.email_preferences (
  user_id    uuid primary key references public.users(id) on delete cascade,
  changes    boolean not null default true,
  reminders  boolean not null default true,
  -- For the unsubscribe link, which has to work without signing in
  token      uuid not null default gen_random_uuid() unique
);

create table public.email_outbox (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.users(id) on delete cascade,
  topic        text not null check (topic in ('changes', 'reminders')),
  kind         text not null,
  data         jsonb not null,
  created_at   timestamptz not null default now(),
  attempts     integer not null default 0,
  next_try_at  timestamptz not null default now(),
  sent_at      timestamptz
);
create index on public.email_outbox (next_try_at) where sent_at is null;

-- Claims whose item the owner touched, waiting out the hour
create table public.pending_gift_updates (
  claim_id         uuid primary key references public.claims(id) on delete cascade,
  first_change_at  timestamptz not null default now(),
  last_change_at   timestamptz not null default now()
);

-- Reminders already queued, so each goes out once per date.
-- Deliberately without foreign keys: linking users and wishlists
-- here would make "wishlists with their users(...)" ambiguous for
-- the API, and every wishlist page would fail. clean_up_emails()
-- removes old rows.
create table public.sent_reminders (
  user_id        uuid not null,
  wishlist_id    uuid not null,
  kind           text not null,
  occasion_date  date not null,
  primary key (user_id, wishlist_id, kind, occasion_date)
);

-- What the giver's last update email said about the item
alter table public.claims add column emailed_state jsonb;

alter table public.email_settings       enable row level security;
alter table public.email_preferences    enable row level security;
alter table public.email_outbox         enable row level security;
alter table public.pending_gift_updates enable row level security;
alter table public.sent_reminders       enable row level security;
revoke all on public.email_settings, public.email_preferences, public.email_outbox,
  public.pending_gift_updates, public.sent_reminders from anon, authenticated;

grant select (user_id, changes, reminders) on public.email_preferences to authenticated;
create policy "email_preferences_select" on public.email_preferences
  for select to authenticated using (user_id = auth.uid());

create or replace function public.set_email_preferences(p_changes boolean, p_reminders boolean)
returns void language sql security definer set search_path = public as $$
  insert into public.email_preferences (user_id, changes, reminders)
  values (auth.uid(), p_changes, p_reminders)
  on conflict (user_id) do update set changes = excluded.changes, reminders = excluded.reminders;
$$;

-- Website only (service role): the token is the permission
create or replace function public.unsubscribe_from_emails(p_token uuid, p_topic text)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  update public.email_preferences
  set changes   = changes   and p_topic <> 'changes',
      reminders = reminders and p_topic <> 'reminders'
  where token = p_token and p_topic in ('changes', 'reminders');
  return found;
end;
$$;

create or replace function public.emails_enabled()
returns boolean language sql stable security definer set search_path = public as $$
  select enabled from public.email_settings;
$$;

create or replace function public.today_in_budapest()
returns date language sql stable set search_path = public as $$
  select (now() at time zone 'Europe/Budapest')::date;
$$;

-- ============================================================
-- Losing access to a group or list: at once
-- ============================================================

-- Why the gift was freed, for the note in My Gifts
alter table public.gift_notices add column reason text;
alter table public.gift_notices add column place text;

-- One email per reason, however many lists or gifts it affects
create or replace function public.queue_access_email(
  p_user_id uuid, p_reason text, p_place text, p_freed jsonb, p_kept jsonb
)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.emails_enabled()
     or not exists (select 1 from public.users where id = p_user_id and email is not null) then
    return;
  end if;

  -- now() is the same throughout a transaction, so this only finds
  -- what the same action already queued
  update public.email_outbox
  set data = data || jsonb_build_object('freed', data->'freed' || p_freed, 'kept', data->'kept' || p_kept)
  where user_id = p_user_id and kind = 'access_lost' and created_at = now()
    and data->>'reason' = p_reason and data->>'place' = p_place;

  if not found then
    insert into public.email_outbox (user_id, topic, kind, data)
    values (p_user_id, 'changes', 'access_lost', jsonb_build_object(
      'reason', p_reason, 'place', p_place, 'freed', p_freed, 'kept', p_kept
    ));
  end if;
end;
$$;

drop trigger on_group_member_removed_free_claims on public.group_members;
drop trigger on_wishlist_unshared_free_claims on public.wishlist_groups;
drop function public.free_claims_after_leaving();
drop function public.free_claims_after_unsharing();
drop function public.free_claims_without_access(uuid);

-- Frees p_user_id's unbought claims on whichever of these lists they
-- can no longer see, and tells them why, unless they did it themselves.
-- Reasons: removed_from_group, group_deleted, list_unshared
create or replace function public.free_claims_without_access(
  p_user_id uuid, p_wishlist_ids uuid[], p_reason text, p_place text
)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_claim record;
  v_gift jsonb;
  v_freed jsonb := '[]';
  v_kept jsonb := '[]';
  v_tell boolean := p_user_id is distinct from auth.uid();
begin
  for v_claim in
    select c.id, c.is_purchased, i.name as item_name, u.name as person_name, i.received_at
    from public.claims c
    join public.items i on i.id = c.item_id
    join public.users u on u.id = i.for_user_id
    where c.claimed_by_user_id = p_user_id
      and i.wishlist_id = any(p_wishlist_ids)
      and i.removed_at is null
      and not public.wishlist_in_user_group(i.wishlist_id, p_user_id)
      and not public.can_manage_wishlist(i.wishlist_id, p_user_id)
    order by i.name
  loop
    v_gift := jsonb_build_object('item', v_claim.item_name, 'person', v_claim.person_name);

    if v_claim.is_purchased then
      if v_claim.received_at is null then v_kept := v_kept || v_gift; end if;
      continue;
    end if;

    delete from public.claims where id = v_claim.id;
    if v_claim.received_at is null then
      v_freed := v_freed || v_gift;
      if v_tell then
        insert into public.gift_notices (user_id, item_name, person_name, reason, place)
        values (p_user_id, v_claim.item_name, v_claim.person_name, p_reason, p_place);
      end if;
    end if;
  end loop;

  -- An unshared list is only worth an email if they had a gift on it
  if v_tell and (p_reason <> 'list_unshared' or v_freed <> '[]' or v_kept <> '[]') then
    perform public.queue_access_email(p_user_id, p_reason, p_place, v_freed, v_kept);
  end if;
end;
$$;

-- delete_group() notes the name here, because the group is already
-- gone by the time its members and lists are cleaned up
create or replace function public.group_being_deleted()
returns text language sql stable set search_path = public as $$
  select nullif(current_setting('app.group_being_deleted', true), '');
$$;

create or replace function public.free_claims_after_leaving()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.users where id = old.user_id) then
    perform public.free_claims_without_access(
      old.user_id,
      array(select wishlist_id from public.wishlist_groups where group_id = old.group_id),
      case when public.group_being_deleted() is null then 'removed_from_group' else 'group_deleted' end,
      coalesce(public.group_being_deleted(), (select name from public.groups where id = old.group_id), 'a group')
    );
  end if;
  return old;
end;
$$;

create trigger on_group_member_removed_free_claims
  after delete on public.group_members
  for each row execute procedure public.free_claims_after_leaving();

create or replace function public.free_claims_after_unsharing()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- Only people in that group: anyone else had already lost access.
  -- If the group is gone altogether, there's no telling, so everyone.
  perform public.free_claims_without_access(
    g.user_id,
    array[old.wishlist_id],
    case when public.group_being_deleted() is null then 'list_unshared' else 'group_deleted' end,
    coalesce(
      public.group_being_deleted(),
      (select u.name || '''s list "' || w.title || '"' from public.wishlists w join public.users u on u.id = w.user_id
       where w.id = old.wishlist_id),
      'a wishlist'
    )
  )
  from (
    select distinct c.claimed_by_user_id as user_id
    from public.claims c
    join public.items i on i.id = c.item_id
    where i.wishlist_id = old.wishlist_id
      and (
        exists (
          select 1 from public.group_members gm
          where gm.user_id = c.claimed_by_user_id and gm.group_id = old.group_id
        )
        or not exists (select 1 from public.groups where id = old.group_id)
      )
  ) g;
  return old;
end;
$$;

create trigger on_wishlist_unshared_free_claims
  after delete on public.wishlist_groups
  for each row execute procedure public.free_claims_after_unsharing();

create or replace function public.delete_group(p_group_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_name text;
begin
  select name into v_name from public.groups where id = p_group_id and created_by = auth.uid();
  if v_name is null then
    raise exception 'Only the group creator can delete this group';
  end if;

  perform set_config('app.group_being_deleted', v_name, true);
  -- Lists first, while it's still known who was in the group
  delete from public.wishlist_groups where group_id = p_group_id;
  delete from public.groups where id = p_group_id;
  perform set_config('app.group_being_deleted', '', true);
end;
$$;

-- ============================================================
-- The owner changed something: wait an hour, then look at what's
-- actually different. Changing something back sends nothing.
-- ============================================================

create or replace function public.note_item_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.emails_enabled() then
    insert into public.pending_gift_updates (claim_id)
    select c.id from public.claims c
    where c.item_id = new.id and c.claimed_by_user_id is distinct from auth.uid()
    on conflict (claim_id) do update set last_change_at = now();
  end if;
  return new;
end;
$$;

-- Not the price: a new price alone isn't worth an email
create trigger items_note_change
  after update on public.items
  for each row
  when (
    (old.name, old.description, old.url, old.quantity, old.removed_at, old.received_at)
    is distinct from
    (new.name, new.description, new.url, new.quantity, new.removed_at, new.received_at)
  )
  execute procedure public.note_item_change();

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

    v_state := (public.item_snapshot(v_row.item) - 'price') || jsonb_build_object(
      'removed', (v_row.item).removed_at is not null,
      'received', (v_row.item).received_at is not null
    );
    v_before := coalesce(
      v_row.emailed_state, (v_row.seen_item - 'price') || '{"removed": false, "received": false}'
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
    elsif (v_row.seen_item - 'price') is distinct from (public.item_snapshot(v_row.item) - 'price') then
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

-- ============================================================
-- Reminders. Runs every hour, does its work from 9:00 on, so a
-- missed run is caught up the same day.
-- ============================================================

create or replace function public.queue_reminders()
returns void language plpgsql security definer set search_path = public as $$
declare
  v_today date := public.today_in_budapest();
begin
  if not public.emails_enabled()
     or extract(hour from now() at time zone 'Europe/Budapest') not between 9 and 20 then
    return;
  end if;

  -- Givers: something left to buy, 7 days to go
  with due as (
    insert into public.sent_reminders (user_id, wishlist_id, kind, occasion_date)
    select distinct c.claimed_by_user_id, w.id, 'to_buy', w.occasion_date
    from public.wishlists w
    join public.items i on i.wishlist_id = w.id and i.removed_at is null and i.received_at is null
    join public.claims c on c.item_id = i.id and not c.is_purchased
    join public.users u on u.id = c.claimed_by_user_id and u.email is not null
    where w.deleted_at is null and w.occasion_date = v_today + 7
    on conflict do nothing
    returning user_id, wishlist_id
  )
  insert into public.email_outbox (user_id, topic, kind, data)
  select due.user_id, 'reminders', 'to_buy', jsonb_build_object('gifts', jsonb_agg(
    jsonb_build_object('item', i.name, 'person', p.name, 'date', w.occasion_date) order by p.name, i.name
  ))
  from due
  join public.wishlists w on w.id = due.wishlist_id
  join public.users p on p.id = w.user_id
  join public.items i on i.wishlist_id = w.id and i.removed_at is null and i.received_at is null
  join public.claims c on c.item_id = i.id and c.claimed_by_user_id = due.user_id and not c.is_purchased
  group by due.user_id;

  -- Owners, or whoever manages them. Only looks at what they ticked
  -- off themselves.
  with due as (
    insert into public.sent_reminders (user_id, wishlist_id, kind, occasion_date)
    select coalesce(o.managed_by_user_id, o.id), w.id,
      case when w.occasion_date = v_today - 1 then 'what_did_you_get' else 'closing_soon' end,
      w.occasion_date
    from public.wishlists w
    join public.users o on o.id = w.user_id
    where w.deleted_at is null
      and (w.occasion_date = v_today - 1 or public.closing_date(w.occasion_date) = v_today + 7)
      and exists (
        select 1 from public.items i
        where i.wishlist_id = w.id and not i.is_secret_gift and i.removed_at is null and i.received_at is null
      )
    on conflict do nothing
    returning user_id, wishlist_id, kind
  )
  insert into public.email_outbox (user_id, topic, kind, data)
  select due.user_id, 'reminders', due.kind, jsonb_build_object(
    'wishlist_id', w.id, 'title', w.title, 'closes_on', public.closing_date(w.occasion_date),
    -- Set for a child's list
    'person', case when o.id <> due.user_id then o.name end
  )
  from due
  join public.wishlists w on w.id = due.wishlist_id
  join public.users o on o.id = w.user_id
  join public.users r on r.id = due.user_id and r.email is not null;
end;
$$;

-- ============================================================
-- Handing emails to the website (service role only)
-- ============================================================

-- Each email is handed out again after a while unless it's marked as
-- sent, up to 5 times. The website passes the id to Resend, which
-- drops repeats.
create or replace function public.take_due_emails(p_limit integer default 20)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_emails jsonb;
begin
  if not public.emails_enabled() then
    return '[]';
  end if;

  perform public.queue_gift_updates();

  insert into public.email_preferences (user_id)
  select distinct user_id from public.email_outbox where sent_at is null
  on conflict do nothing;

  delete from public.email_outbox o using public.email_preferences p
  where p.user_id = o.user_id and o.sent_at is null
    and not case o.topic when 'changes' then p.changes else p.reminders end;

  with due as (
    select id from public.email_outbox
    where sent_at is null and next_try_at <= now() and attempts < 5
      and created_at > now() - interval '1 day'
    order by created_at
    limit greatest(p_limit, 0)
    for update skip locked
  ), taken as (
    update public.email_outbox o
    set attempts = o.attempts + 1, next_try_at = now() + (o.attempts + 1) * interval '5 minutes'
    from due where o.id = due.id
    returning o.*
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', t.id, 'to', u.email, 'topic', t.topic, 'kind', t.kind, 'data', t.data, 'unsubscribe_token', p.token
  ) order by t.created_at), '[]')
  into v_emails
  from taken t
  join public.users u on u.id = t.user_id
  join public.email_preferences p on p.user_id = t.user_id;

  return v_emails;
end;
$$;

create or replace function public.mark_email_sent(p_id uuid)
returns void language sql security definer set search_path = public as $$
  update public.email_outbox set sent_at = now() where id = p_id;
$$;

-- Wakes the website up, only when there's something to do
create or replace function public.wake_email_sender()
returns void language plpgsql security definer set search_path = public as $$
declare
  v_settings public.email_settings;
begin
  select * into v_settings from public.email_settings;
  if not v_settings.enabled then return; end if;

  if exists (
    select 1 from public.email_outbox
    where sent_at is null and next_try_at <= now() and attempts < 5 and created_at > now() - interval '1 day'
  ) or exists (
    select 1 from public.pending_gift_updates
    where last_change_at <= now() - interval '1 hour' or first_change_at <= now() - interval '3 hours'
  ) then
    perform net.http_post(
      url := rtrim(v_settings.site_url, '/') || '/api/emails/send',
      headers := jsonb_build_object(
        'Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_settings.secret
      ),
      timeout_milliseconds := 55000
    );
  end if;
end;
$$;

create or replace function public.clean_up_emails()
returns void language sql security definer set search_path = public as $$
  delete from public.email_outbox where created_at < now() - interval '7 days';
  delete from public.sent_reminders where occasion_date < current_date - 60;
$$;

revoke execute on function
  public.queue_access_email(uuid, text, text, jsonb, jsonb),
  public.free_claims_without_access(uuid, uuid[], text, text),
  public.emails_enabled(), public.queue_gift_updates(), public.queue_reminders(),
  public.take_due_emails(integer), public.mark_email_sent(uuid), public.wake_email_sender(),
  public.clean_up_emails(), public.unsubscribe_from_emails(uuid, text),
  public.set_email_preferences(boolean, boolean)
  from public, anon, authenticated;
grant execute on function public.set_email_preferences(boolean, boolean) to authenticated;
grant execute on function
  public.take_due_emails(integer), public.mark_email_sent(uuid), public.unsubscribe_from_emails(uuid, text)
  to service_role;

commit;

-- ============================================================
-- Scheduled jobs. Separate from the transaction above, and safe to
-- rerun. They do nothing while emails are switched off.
-- ============================================================

create extension if not exists pg_net with schema extensions;

select cron.schedule('send-emails', '* * * * *', $$select public.wake_email_sender()$$);
select cron.schedule('queue-email-reminders', '0 * * * *', $$select public.queue_reminders()$$);
select cron.schedule('clean-up-emails', '30 2 * * *', $$select public.clean_up_emails()$$);
-- A job every minute fills the log quickly
select cron.schedule('trim-cron-log', '45 2 * * *',
  $$delete from cron.job_run_details where end_time < now() - interval '7 days'$$);
