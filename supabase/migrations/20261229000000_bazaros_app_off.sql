-- =====================================================================
-- BazarOS follows "off" in /admin/entitlements
--
-- A shop whose organization has BazarOS turned off is locked the way a shop
-- without a plan is (bazaros/supabase/migrations/009_plan_lock.sql): it can be
-- read but not changed, and the app shows only the locked page. Nothing is
-- deleted, and turning it on again unlocks it at once. This works also while
-- the plan lock itself is off.
--
-- It replaces two of 009's functions, changes no rows, and locks no shop unless
-- BazarOS is off for its organization. Their permissions stay. To undo, run the
-- two "create or replace function" statements of 009 for them again.
-- =====================================================================

begin;

create or replace function app_private.is_plan_locked(p_business_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from app_private.plan_lock c, app_private.plan_lock_at(p_business_id, c.enabled_at) l
    where l.locks_at <= now()
  ) or exists (
    select 1 from public.businesses b
    join iam.app_entitlements e on e.org_id = b.org_id and e.app_slug = 'bazaros' and not e.is_active
    where b.id = p_business_id);
$$;

create or replace function public.bazaros_plan_access()
returns table (business_id uuid, locked boolean, reason text, ended_at timestamptz, locks_at timestamptz)
language sql stable security definer set search_path = '' as $$
  with mine as (
    select m.business_id,
           exists (select 1 from iam.app_entitlements e
                   where e.org_id = b.org_id and e.app_slug = 'bazaros' and not e.is_active) as app_off
    from public.business_members m join public.businesses b on b.id = m.business_id
    where m.user_id = (select auth.uid()) and m.is_active
  )
  select mine.business_id, true, 'app_off', now(), now() from mine where mine.app_off
  union all
  select mine.business_id, l.locks_at <= now(), l.reason, l.ended_at, l.locks_at
  from mine, app_private.plan_lock c, app_private.plan_lock_at(mine.business_id, c.enabled_at) l
  where not mine.app_off and l.locks_at <= now() + interval '7 days';
$$;

commit;
