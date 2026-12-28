-- ============================================================
-- Migration 008: Stop exposing user names and emails
-- Run this in: Supabase Dashboard → SQL Editor → New Query
--
-- users_select was "using (true)" and anon held full table grants,
-- so anyone with the public anon key could read every user's name
-- and email without signing in.
--
-- After this migration:
--   - signed-out visitors can't read users at all
--   - signed-in users only see people they have a reason to see
--   - nobody can read or write the email column through the API;
--     the app gets your own email from auth, not from this table
--
-- Note: select("*") on users now fails for signed-in users. List
-- the columns you need instead (the app already does).
-- ============================================================

begin;

-- 1. Who can the caller see, beyond themselves and the profiles
--    they manage? SECURITY DEFINER so it can check these tables
--    without triggering their own RLS (see 003_fix_rls_recursion).
create or replace function public.can_see_user(p_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select
    -- people who share a group with me
    exists (
      select 1 from public.group_members mine
      join public.group_members theirs on theirs.group_id = mine.group_id
      where mine.user_id = auth.uid() and theirs.user_id = p_user_id
    )
    -- owners of wishlists shared with me, e.g. a managed profile
    -- that isn't itself a member of the group
    or exists (
      select 1 from public.wishlists w
      where w.user_id = p_user_id
        and public.wishlist_in_user_group(w.id, auth.uid())
    )
    -- people whose claims I can see, including someone who has
    -- since left the group
    or exists (
      select 1 from public.claims c
      where c.claimed_by_user_id = p_user_id
        and public.item_visible_via_group(c.item_id, auth.uid())
    );
$$;

revoke execute on function public.can_see_user(uuid) from public, anon;
grant execute on function public.can_see_user(uuid) to authenticated;

-- 2. Rows
drop policy if exists "users_select" on public.users;
create policy "users_select" on public.users for select to authenticated using (
  id = auth.uid()
  or managed_by_user_id = auth.uid()
  or public.can_see_user(id)
);

-- 3. Columns: everything except email
revoke all on public.users from anon;
revoke select, insert, update on public.users from authenticated;
grant select (id, name, profile_image, managed_by_user_id, created_at, updated_at)
  on public.users to authenticated;
grant insert (name, profile_image, managed_by_user_id) on public.users to authenticated;
grant update (name, profile_image, updated_at) on public.users to authenticated;

commit;
