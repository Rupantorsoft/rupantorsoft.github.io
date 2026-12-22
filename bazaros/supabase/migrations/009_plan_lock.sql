-- =============================================================================
-- BazarOS · 009 · Plan lock: a shop without a running trial or plan is locked until it renews
-- =============================================================================
-- OFF after this migration. Nothing changes for any shop until app_private.plan_lock.enabled_at is
-- set (DEPLOY.md §7, which also shows how to see first which shops it would lock).
--
-- What "locked" means:
--   * Every write is refused with 'plan_ended: ...': the RPCs through app_private.require_role(), and
--     direct table writes through a trigger. The app also shows only the locked page and billing.
--   * Nothing is deleted, and reading stays allowed here, so renewing brings everything back at once.
--   * The owner can still pay (start_subscription_payment), and edit the business profile and team.
--
-- The state is worked out from the dates on every call, so there is no job to run: recording a payment,
-- extending or canceling in the admin panel locks or unlocks the shop immediately.
--
-- When a shop is locked:
--   canceled / expired status, or no subscription row   at once
--   trial or paid plan past its end date                grace_days after that date
--   never earlier than enabled_at (+ grace_days), so shops whose plan ended long ago get a warning too
--   active plan with no end date (Free, set by an admin) never
-- =============================================================================

create table app_private.plan_lock (
  id          boolean primary key default true check (id),          -- one row
  enabled_at  timestamptz,                                          -- null = the lock is off
  grace_days  int not null default 3 check (grace_days between 0 and 60),
  lock_trials boolean not null default true                         -- false = an ended trial never locks
);
insert into app_private.plan_lock default values;
alter table app_private.plan_lock enable row level security;        -- no policies: deny all
revoke all on table app_private.plan_lock from public, anon, authenticated;

-- When the shop's plan ended (or will end), why, and when it locks if the lock is on from p_from.
-- No row / null locks_at = never.
create or replace function app_private.plan_lock_at(p_business_id uuid, p_from timestamptz)
returns table (reason text, ended_at timestamptz, locks_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select e.reason, e.ended_at,
         case when e.reason = 'canceled' then greatest(e.ended_at, p_from)
              when e.reason = 'trial_ended' and not c.lock_trials then null
              else greatest(e.ended_at, p_from) + make_interval(days => c.grace_days) end
  from app_private.plan_lock c
  cross join lateral (
    select case when s.status = 'trialing' then 'trial_ended'
                when s.status in ('active', 'past_due') then 'plan_ended'
                else 'canceled' end as reason,
           case when s.status = 'trialing' then s.trial_ends_at
                when s.status in ('active', 'past_due') then s.current_period_end
                else coalesce(s.canceled_at, s.updated_at, b.created_at) end as ended_at
    from public.businesses b left join public.subscriptions s on s.business_id = b.id
    where b.id = p_business_id
  ) e
  where p_from is not null and e.ended_at is not null;
$$;

create or replace function app_private.is_plan_locked(p_business_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from app_private.plan_lock c, app_private.plan_lock_at(p_business_id, c.enabled_at) l
    where l.locks_at <= now());
$$;

-- For the SQL editor, before turning the lock on: every shop that would be locked within p_days.
create or replace function app_private.plan_lock_preview(p_days int default 30)
returns table (business_id uuid, name text, owner_email text, reason text, ended_at timestamptz, locks_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select b.id, b.name, b.owner_email, l.reason, l.ended_at, l.locks_at
  from app_private.platform_businesses() b,
       app_private.plan_lock c,
       app_private.plan_lock_at(b.id, coalesce(c.enabled_at, now())) l
  where l.locks_at <= now() + make_interval(days => p_days)
  order by l.locks_at, b.name;
$$;

-- -----------------------------------------------------------------------------
-- What the app asks: the caller's own shops that are locked, or will be within 7 days (the notice)
-- -----------------------------------------------------------------------------
create or replace function public.bazaros_plan_access()
returns table (business_id uuid, locked boolean, reason text, ended_at timestamptz, locks_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select m.business_id, l.locks_at <= now(), l.reason, l.ended_at, l.locks_at
  from public.business_members m,
       app_private.plan_lock c,
       app_private.plan_lock_at(m.business_id, c.enabled_at) l
  where m.user_id = (select auth.uid()) and m.is_active and l.locks_at <= now() + interval '7 days';
$$;

-- -----------------------------------------------------------------------------
-- Enforcement 1: the write RPCs. They all start with require_role().
-- -----------------------------------------------------------------------------
-- The membership + role check on its own (the body require_role() had until now).
create or replace function app_private.require_member_role(p_business_id uuid, p_roles public.member_role[])
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_authenticated: sign in first' using errcode = '42501';
  end if;
  if p_business_id is null or not exists (
    select 1 from public.business_members m
    where m.business_id = p_business_id and m.user_id = v_uid and m.is_active and m.role = any (p_roles)
  ) then
    raise exception 'not_authorized: your role cannot do this in this business' using errcode = '42501';
  end if;
  return v_uid;
end $$;

create or replace function app_private.require_role(p_business_id uuid, p_roles public.member_role[])
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := app_private.require_member_role(p_business_id, p_roles);
begin
  if app_private.is_plan_locked(p_business_id) then
    raise exception 'plan_ended: renew the plan to continue' using errcode = 'P0001';
  end if;
  return v_uid;
end $$;

-- Paying must work while locked. Same as in 007 except for require_member_role().
create or replace function public.start_subscription_payment(
  p_business_id uuid,
  p_plan public.subscription_plan,
  p_period public.billing_period,
  p_provider public.billing_provider)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid    uuid := app_private.require_member_role(p_business_id, '{owner}');
  v_amount numeric(14,2);
  v_id     uuid;
begin
  if p_provider not in ('bkash', 'sslcommerz') then
    raise exception 'invalid_provider' using errcode = '22023';
  end if;
  select case p_period when 'monthly' then bp.monthly_price else bp.yearly_price end
    into v_amount
    from app_private.billing_plans bp where bp.plan = p_plan and bp.is_public;
  if v_amount is null or v_amount <= 0 then
    raise exception 'invalid_plan' using errcode = '22023';
  end if;

  -- One open checkout per business: older pending ones are abandoned.
  update public.subscription_payments
     set status = 'canceled', failure_reason = 'superseded'
   where business_id = p_business_id and status = 'pending';

  insert into public.subscription_payments (business_id, plan, period, provider, amount, initiated_by)
  values (p_business_id, p_plan, p_period, p_provider, v_amount, v_uid)
  returning id into v_id;

  return jsonb_build_object('payment_id', v_id, 'amount', v_amount, 'currency', 'BDT',
                            'plan', p_plan, 'period', p_period, 'provider', p_provider);
end $$;

-- -----------------------------------------------------------------------------
-- Enforcement 2: tables the browser may write to directly (master data, COD progress)
-- -----------------------------------------------------------------------------
-- False for businesses the caller isn't in, so it says nothing about other people's shops.
create or replace function public.bazaros_is_locked(p_business_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_business_member(p_business_id) and app_private.is_plan_locked(p_business_id);
$$;

-- A trigger, not a policy: the error then says plan_ended, so the POS keeps the row and sends it after the
-- renewal instead of giving up on it. SECURITY INVOKER on purpose: current_user is 'authenticated' only for
-- direct API writes; the RPCs (checked above), webhooks and migrations run as other roles.
create or replace function app_private.forbid_write_when_locked()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user = 'authenticated'
     and public.bazaros_is_locked(case when tg_op = 'DELETE' then old.business_id else new.business_id end) then
    raise exception 'plan_ended: renew the plan to continue' using errcode = 'P0001';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

do $$
declare t text;
begin
  foreach t in array array[
    'branches', 'accounts', 'categories', 'products', 'product_variants', 'contacts', 'expense_categories',
    'cod_shipments'
  ] loop
    execute format(
      'create trigger %1$s_plan_lock before insert or update or delete on public.%1$I
         for each row execute function app_private.forbid_write_when_locked()', t);
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- Function privileges
-- -----------------------------------------------------------------------------
revoke all on function
  app_private.plan_lock_at(uuid, timestamptz),
  app_private.is_plan_locked(uuid),
  app_private.plan_lock_preview(int),
  app_private.require_member_role(uuid, public.member_role[]),
  app_private.require_role(uuid, public.member_role[]),
  app_private.forbid_write_when_locked()
from public, anon, authenticated;
revoke all on function public.bazaros_plan_access(), public.bazaros_is_locked(uuid) from public, anon;
grant execute on function public.bazaros_plan_access(), public.bazaros_is_locked(uuid) to authenticated;
