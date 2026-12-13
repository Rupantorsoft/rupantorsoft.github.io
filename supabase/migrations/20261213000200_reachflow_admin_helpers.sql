-- =====================================================================
-- ReachFlow: admin helpers (service_role only)
-- =====================================================================

-- Looks up a user ID by email for manual wallet top-ups from the admin page.
create or replace function public.reachflow_find_user_id(p_email text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select u.id from auth.users u where lower(u.email) = lower(trim(p_email)) limit 1;
$$;

revoke all on function public.reachflow_find_user_id(text) from public, anon, authenticated;
grant execute on function public.reachflow_find_user_id(text) to service_role;
