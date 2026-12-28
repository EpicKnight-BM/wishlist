-- ============================================================
-- Migration 007: Close the ways into a group that skip the invite code
-- Run this in: Supabase Dashboard → SQL Editor → New Query
--
-- Before this migration any signed-in user who knew a group's id
-- could become its admin with a direct API request:
--   a) gm_insert let anyone insert their own membership row, with
--      any role.
--   b) gm_update never checked the new group_id, so an admin of
--      any group could move their own membership row into another
--      group and keep the admin role.
--
-- Unaffected: joining by invite code (joinGroup() checks the code
-- on the server with the service role) and creating a group (the
-- handle_new_group trigger adds the creator as admin).
-- ============================================================

begin;

-- 1. No more self-insert, and nobody is ever inserted as admin.
--    Admins are made by promoting an existing member (gm_update).
drop policy if exists "gm_insert" on public.group_members;
create policy "gm_insert" on public.group_members for insert with check (
  role = 'member'
  and (
    -- a manager adding their managed profile to a group they're in
    (
      exists (
        select 1 from public.users u
        where u.id = group_members.user_id and u.managed_by_user_id = auth.uid()
      )
      and public.is_group_member(group_id)
    )
    -- a group admin adding someone
    or exists (
      select 1 from public.group_members gm2
      where gm2.group_id = group_members.group_id
        and gm2.user_id = auth.uid()
        and gm2.role = 'admin'
    )
  )
);

-- 2. On an existing membership only the role can change, never the
--    group or the user it belongs to.
revoke update on public.group_members from anon, authenticated;
grant update (role) on public.group_members to authenticated;

-- 3. Invite codes: same 8-character format, but from a
--    cryptographically secure source instead of random().
create or replace function public.generate_invite_code()
returns text language sql volatile set search_path = public as $$
  select substring(replace(gen_random_uuid()::text, '-', '') from 1 for 8);
$$;

alter table public.groups alter column invite_code set default public.generate_invite_code();

-- 4. When someone is removed by another person, replace the code so
--    the one they know stops working. Leaving voluntarily or
--    removing a managed profile (which can't sign in) keeps it.
create or replace function public.rotate_invite_code_on_removal()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.user_id is distinct from auth.uid()
     and not exists (
       select 1 from public.users
       where id = old.user_id and managed_by_user_id is not null
     )
  then
    update public.groups
    set invite_code = public.generate_invite_code(), updated_at = now()
    where id = old.group_id;
  end if;
  return old;
end;
$$;

drop trigger if exists on_group_member_removed_rotate_code on public.group_members;
create trigger on_group_member_removed_rotate_code
  after delete on public.group_members
  for each row execute procedure public.rotate_invite_code_on_removal();

-- 5. Manual reset, group admins only. Returns the new code.
create or replace function public.reset_invite_code(p_group_id uuid)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_code text;
begin
  if not exists (
    select 1 from public.group_members
    where group_id = p_group_id and user_id = auth.uid() and role = 'admin'
  ) then
    raise exception 'Only a group admin can reset the invite code';
  end if;

  update public.groups
  set invite_code = public.generate_invite_code(), updated_at = now()
  where id = p_group_id
  returning invite_code into v_code;

  return v_code;
end;
$$;

revoke execute on function public.reset_invite_code(uuid) from public, anon;
grant execute on function public.reset_invite_code(uuid) to authenticated;

commit;
