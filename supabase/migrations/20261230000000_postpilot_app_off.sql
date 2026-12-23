-- =====================================================================
-- Post Pilot follows "off" in /admin/entitlements
--
-- Every Post Pilot policy asks is_workspace_member() or has_workspace_role().
-- They now also refuse a workspace whose organization has Post Pilot turned
-- off, the way they refuse a suspended person. Nothing is deleted, and turning
-- it on again gives everything back at once. As with a suspension, posts that
-- were already scheduled still go out.
--
-- It replaces those two functions, changes no rows, and closes no workspace
-- unless Post Pilot is off for its organization. Their permissions stay. To
-- undo, run the two "create or replace function" statements for them in Post
-- Pilot's own 20261223000001_shared_account_safety.sql again.
-- =====================================================================

begin;

create or replace function public.is_workspace_member(ws uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = ws and m.user_id = (select auth.uid())
  ) and not exists (select 1 from public.postpilot_suspensions s where s.user_id = (select auth.uid()))
    and not exists (
      select 1 from public.workspaces w
      join iam.app_entitlements e on e.org_id = w.org_id and e.app_slug = 'postpilot' and not e.is_active
      where w.id = ws);
$$;

create or replace function public.has_workspace_role(ws uuid, roles public.workspace_role[])
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = ws and m.user_id = (select auth.uid()) and m.role = any (roles)
  ) and not exists (select 1 from public.postpilot_suspensions s where s.user_id = (select auth.uid()))
    and not exists (
      select 1 from public.workspaces w
      join iam.app_entitlements e on e.org_id = w.org_id and e.app_slug = 'postpilot' and not e.is_active
      where w.id = ws);
$$;

commit;
