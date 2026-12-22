-- =============================================================================
-- BazarOS · 008 · Platform admin: Rupantorsoft manages BazarOS customers and subscriptions
-- =============================================================================
-- This is the SaaS operator's side, not a tenant role. Access is a row in
-- app_private.platform_admins, which no API role can read or write: add people from the SQL
-- editor only (see DEPLOY.md §6).
--
-- Every function below is SECURITY DEFINER with search_path = '' and starts with
-- app_private.require_platform_admin(). Admins act as themselves (auth.uid()); the
-- service-role key is not involved.
--
-- Tenant privacy: admins see who a customer is, their plan, and HOW MANY bills, invoices,
-- products and contacts they have. Never the amounts, customers or ledgers inside a shop.
--
-- Names are prefixed bazaros_admin_ because the production database is shared with
-- Post Pilot and ReachFlow.
-- =============================================================================

create table app_private.platform_admins (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  note       text,
  created_at timestamptz not null default now()
);
alter table app_private.platform_admins enable row level security;   -- no policies: deny all
revoke all on table app_private.platform_admins from public, anon, authenticated;

create or replace function public.bazaros_is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from app_private.platform_admins a where a.user_id = (select auth.uid()));
$$;

create or replace function app_private.require_platform_admin()
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not exists (select 1 from app_private.platform_admins a where a.user_id = v_uid) then
    raise exception 'not_authorized: platform admins only' using errcode = '42501';
  end if;
  return v_uid;
end $$;

-- -----------------------------------------------------------------------------
-- Payments received by hand (bKash to the Rupantorsoft number, cash, bank)
-- -----------------------------------------------------------------------------
-- 'manual' was already in billing_provider; only the table refused it. Owners still can't start one:
-- start_subscription_payment() accepts bkash and sslcommerz only.
alter table public.subscription_payments drop constraint if exists subscription_payments_provider_check;

-- One row per business with its real state. The stored status stays 'trialing' / 'active' after the
-- end date passes (nothing flips it), so the state is worked out from the dates.
create or replace function app_private.platform_businesses()
returns table (
  id uuid, name text, name_bn text, business_type public.business_type, phone text, created_at timestamptz,
  owner_email text, plan public.subscription_plan, status public.subscription_status,
  state text, ends_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select b.id, b.name, b.name_bn, b.business_type, b.phone, b.created_at,
         o.email, coalesce(s.plan, 'free'), s.status,
         case
           when s.status is null then 'canceled'
           when s.status = 'trialing' and s.trial_ends_at < now() then 'expired'
           when s.status = 'active' and s.current_period_end < now() then 'expired'
           else s.status::text
         end,
         case when s.status = 'trialing' then s.trial_ends_at else s.current_period_end end
  from public.businesses b
  left join public.subscriptions s on s.business_id = b.id
  left join lateral (
    select u.email::text as email
    from public.business_members m join auth.users u on u.id = m.user_id
    where m.business_id = b.id and m.role = 'owner' and m.is_active
    order by m.created_at, m.id limit 1
  ) o on true;
$$;

-- -----------------------------------------------------------------------------
-- Reads
-- -----------------------------------------------------------------------------
create or replace function public.bazaros_admin_overview()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_month timestamptz := date_trunc('month', now() at time zone 'Asia/Dhaka') at time zone 'Asia/Dhaka';
  v_out jsonb;
begin
  perform app_private.require_platform_admin();
  select jsonb_build_object(
    'businesses', count(*),
    'new_this_month', count(*) filter (where b.created_at >= v_month),
    'trialing', count(*) filter (where b.state = 'trialing'),
    'active', count(*) filter (where b.state = 'active'),
    'expired', count(*) filter (where b.state = 'expired'),
    'ending_soon', count(*) filter (where b.state in ('trialing', 'active') and b.ends_at < now() + interval '7 days'))
  into v_out from app_private.platform_businesses() b;

  return v_out || (
    select jsonb_build_object(
      'revenue_this_month', coalesce(sum(p.amount) filter (where p.paid_at >= v_month), 0),
      'revenue_total', coalesce(sum(p.amount), 0),
      'payments_this_month', count(*) filter (where p.paid_at >= v_month))
    from public.subscription_payments p where p.status = 'paid');
end $$;

-- p_state: trialing | active | expired | past_due | canceled | ending (ends within 7 days, soonest first)
create or replace function public.bazaros_admin_businesses(
  p_search text default null,
  p_state text default null,
  p_limit int default 25,
  p_offset int default 0)
returns table (
  id uuid, name text, name_bn text, business_type public.business_type, phone text, created_at timestamptz,
  owner_email text, plan public.subscription_plan, state text, ends_at timestamptz, total_count bigint)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_q text := lower(nullif(trim(p_search), ''));
begin
  perform app_private.require_platform_admin();
  return query
    select b.id, b.name, b.name_bn, b.business_type, b.phone, b.created_at, b.owner_email, b.plan, b.state, b.ends_at,
           count(*) over ()
    from app_private.platform_businesses() b
    where (v_q is null
           or position(v_q in lower(b.name)) > 0
           or position(v_q in lower(coalesce(b.name_bn, ''))) > 0
           or position(v_q in lower(coalesce(b.owner_email, ''))) > 0
           or position(v_q in coalesce(b.phone, '')) > 0)
      and (p_state is null
           or b.state = p_state
           or (p_state = 'ending' and b.state in ('trialing', 'active') and b.ends_at < now() + interval '7 days'))
    order by case when p_state = 'ending' then b.ends_at end, b.created_at desc, b.id
    limit least(greatest(coalesce(p_limit, 25), 1), 100) offset greatest(coalesce(p_offset, 0), 0);
end $$;

create or replace function public.bazaros_admin_business(p_business_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_out jsonb;
begin
  perform app_private.require_platform_admin();
  select to_jsonb(b) into v_out from app_private.platform_businesses() b where b.id = p_business_id;
  if v_out is null then
    raise exception 'not_found: business' using errcode = 'P0002';
  end if;
  return v_out || jsonb_build_object(
    'address', (select b.address from public.businesses b where b.id = p_business_id),
    'members', (
      select coalesce(jsonb_agg(jsonb_build_object('email', u.email, 'name', m.display_name, 'role', m.role,
                                                   'is_active', m.is_active) order by m.created_at, m.id), '[]')
      from public.business_members m join auth.users u on u.id = m.user_id
      where m.business_id = p_business_id),
    'usage', jsonb_build_object(
      'sales',    (select count(*) from public.sales x where x.business_id = p_business_id),
      'invoices', (select count(*) from public.invoices x where x.business_id = p_business_id),
      'products', (select count(*) from public.products x where x.business_id = p_business_id),
      'contacts', (select count(*) from public.contacts x where x.business_id = p_business_id)),
    'last_activity_at', (select max(l.created_at) from public.cash_ledger l where l.business_id = p_business_id),
    'payments', (
      select coalesce(jsonb_agg(to_jsonb(p) order by p.created_at desc), '[]') from (
        select sp.id, sp.created_at, sp.plan, sp.period, sp.provider, sp.amount, sp.status, sp.provider_trx_id,
               sp.period_end
        from public.subscription_payments sp where sp.business_id = p_business_id
        order by sp.created_at desc limit 50) p),
    'changes', (
      select coalesce(jsonb_agg(to_jsonb(c) order by c.id desc), '[]') from (
        select a.id, a.created_at, a.action, a.old_data, a.new_data, a.reason, u.email as actor_email
        from public.audit_logs a left join auth.users u on u.id = a.actor_id
        where a.business_id = p_business_id and a.action like 'subscription.%'
        order by a.id desc limit 50) c));
end $$;

create or replace function public.bazaros_admin_payments(
  p_status public.subscription_payment_status default null,
  p_limit int default 25,
  p_offset int default 0)
returns table (
  id uuid, created_at timestamptz, business_id uuid, business_name text, plan public.subscription_plan,
  period public.billing_period, provider public.billing_provider, amount numeric,
  status public.subscription_payment_status, provider_trx_id text, failure_reason text, total_count bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app_private.require_platform_admin();
  return query
    select p.id, p.created_at, p.business_id, b.name, p.plan, p.period, p.provider, p.amount, p.status,
           p.provider_trx_id, p.failure_reason, count(*) over ()
    from public.subscription_payments p join public.businesses b on b.id = p.business_id
    where p_status is null or p.status = p_status
    order by p.created_at desc, p.id
    limit least(greatest(coalesce(p_limit, 25), 1), 100) offset greatest(coalesce(p_offset, 0), 0);
end $$;

-- -----------------------------------------------------------------------------
-- Writes (both audited in the business's own audit log)
-- -----------------------------------------------------------------------------

-- Money received outside the gateways. Goes through complete_subscription_payment(), so the period
-- rules and the audit entry are the same as for a gateway payment. p_client_ref becomes the payment id,
-- so submitting the same form twice records one payment.
create or replace function public.bazaros_admin_record_payment(
  p_business_id uuid,
  p_plan public.subscription_plan,
  p_period public.billing_period,
  p_amount numeric,
  p_reference text,
  p_client_ref uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := app_private.require_platform_admin();
  v_ref text := trim(p_reference);
  v_old public.subscription_payments;
begin
  if p_plan is null or p_plan = 'free' then
    raise exception 'invalid_input: plan' using errcode = '22023';
  end if;
  if p_period is null or p_client_ref is null then
    raise exception 'invalid_input: period and client_ref are required' using errcode = '22023';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2) then
    raise exception 'invalid_input: amount' using errcode = '22023';
  end if;
  if coalesce(v_ref, '') = '' or length(v_ref) > 100 then
    raise exception 'invalid_input: reference' using errcode = '22023';
  end if;
  -- Serialises payments for one business, so two submits can't race each other.
  perform 1 from public.businesses b where b.id = p_business_id for update;
  if not found then
    raise exception 'not_found: business' using errcode = 'P0002';
  end if;

  select * into v_old from public.subscription_payments p where p.id = p_client_ref;
  if found then
    if v_old.business_id <> p_business_id or v_old.provider <> 'manual' then
      raise exception 'invalid_input: client_ref' using errcode = '22023';
    end if;
    return jsonb_build_object('payment_id', v_old.id, 'status', v_old.status, 'replay', true,
                              'plan', v_old.plan, 'period_end', v_old.period_end);
  end if;
  -- The same TrxID must not pay twice, whether it was typed here or came from a gateway.
  if exists (select 1 from public.subscription_payments p where lower(p.provider_trx_id) = lower(v_ref)) then
    raise exception 'invalid_input: this reference is already used by another payment' using errcode = '22023';
  end if;

  insert into public.subscription_payments (id, business_id, plan, period, provider, amount, initiated_by)
  values (p_client_ref, p_business_id, p_plan, p_period, 'manual', p_amount, v_uid);
  return public.complete_subscription_payment(p_client_ref, v_ref, p_amount);
end $$;

-- Change plan, extend a trial, give free time or cancel, without a payment. p_until is the last day
-- included (Dhaka time). A reason is required and the shop owner can read it in their audit log.
create or replace function public.bazaros_admin_set_subscription(
  p_business_id uuid,
  p_plan public.subscription_plan,
  p_status public.subscription_status,
  p_until date,
  p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := app_private.require_platform_admin();
  v_old public.subscriptions;
  v_new public.subscriptions;
  v_end timestamptz := ((p_until + 1)::timestamp at time zone 'Asia/Dhaka') - interval '1 second';
begin
  if p_plan is null or p_status is null or p_status not in ('trialing', 'active', 'canceled') then
    raise exception 'invalid_input: plan or status' using errcode = '22023';
  end if;
  if coalesce(trim(p_reason), '') = '' or length(p_reason) > 300 then
    raise exception 'invalid_input: reason' using errcode = '22023';
  end if;
  -- Only an active free plan may run without an end date.
  if p_status <> 'canceled' and v_end is null and not (p_status = 'active' and p_plan = 'free') then
    raise exception 'invalid_input: end date' using errcode = '22023';
  end if;
  if p_status <> 'canceled' and v_end < now() then
    raise exception 'invalid_input: the end date has passed' using errcode = '22023';
  end if;
  perform 1 from public.businesses b where b.id = p_business_id for update;
  if not found then
    raise exception 'not_found: business' using errcode = 'P0002';
  end if;

  select * into v_old from public.subscriptions s where s.business_id = p_business_id for update;
  insert into public.subscriptions as s (business_id, plan, status, trial_ends_at, current_period_start,
                                         current_period_end, canceled_at)
  values (p_business_id, p_plan, p_status,
          case when p_status = 'trialing' then v_end end,
          case when p_status = 'active' then now() end,
          case when p_status = 'active' then v_end end,
          case when p_status = 'canceled' then now() end)
  on conflict (business_id) do update set
    plan = excluded.plan,
    status = excluded.status,
    trial_ends_at = case when p_status = 'trialing' then v_end else s.trial_ends_at end,
    current_period_start = case when p_status = 'active' then coalesce(s.current_period_start, now()) else s.current_period_start end,
    current_period_end = case when p_status = 'active' then v_end else s.current_period_end end,
    canceled_at = case when p_status = 'canceled' then coalesce(s.canceled_at, now()) end
  returning * into v_new;

  perform app_private.audit(p_business_id, v_uid, 'subscription.admin_changed', 'subscription', v_new.id::text,
    case when v_old.id is null then null else jsonb_build_object('plan', v_old.plan, 'status', v_old.status,
      'ends_at', case when v_old.status = 'trialing' then v_old.trial_ends_at else v_old.current_period_end end) end,
    jsonb_build_object('plan', v_new.plan, 'status', v_new.status,
      'ends_at', case when v_new.status = 'trialing' then v_new.trial_ends_at else v_new.current_period_end end),
    trim(p_reason));
end $$;

-- -----------------------------------------------------------------------------
-- Function privileges
-- -----------------------------------------------------------------------------
revoke all on function app_private.require_platform_admin(), app_private.platform_businesses()
  from public, anon, authenticated;
revoke all on function
  public.bazaros_is_admin(),
  public.bazaros_admin_overview(),
  public.bazaros_admin_businesses(text, text, int, int),
  public.bazaros_admin_business(uuid),
  public.bazaros_admin_payments(public.subscription_payment_status, int, int),
  public.bazaros_admin_record_payment(uuid, public.subscription_plan, public.billing_period, numeric, text, uuid),
  public.bazaros_admin_set_subscription(uuid, public.subscription_plan, public.subscription_status, date, text)
from public, anon;
grant execute on function
  public.bazaros_is_admin(),
  public.bazaros_admin_overview(),
  public.bazaros_admin_businesses(text, text, int, int),
  public.bazaros_admin_business(uuid),
  public.bazaros_admin_payments(public.subscription_payment_status, int, int),
  public.bazaros_admin_record_payment(uuid, public.subscription_plan, public.billing_period, numeric, text, uuid),
  public.bazaros_admin_set_subscription(uuid, public.subscription_plan, public.subscription_status, date, text)
to authenticated;
