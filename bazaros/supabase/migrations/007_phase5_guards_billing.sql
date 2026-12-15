-- =============================================================================
-- BazarOS · 007 · Phase 5: role-restricted reads + SaaS subscription billing
-- =============================================================================
-- 1. Cashiers no longer read expenses, or money movements outside the cash drawer.
--    (Owners, managers and accountants keep full read access.)
-- 2. app_private.billing_plans + get_billing_plans() (global price list, the single source of truth for checkout amounts)
-- 3. subscription_payments + RPCs:
--      start_subscription_payment      owner, from the browser/session: creates a pending payment
--                                      with the price taken from billing_plans (never from the client)
--      attach_subscription_payment_ref service_role: stores the gateway's payment/session id
--      complete_subscription_payment   service_role: idempotent; re-checks amount + currency, activates
--                                      or extends the subscription, writes the audit log
--      fail_subscription_payment       service_role: marks a pending payment failed/canceled
-- Same conventions as 003: SECURITY DEFINER, search_path = ''.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Tighter reads for cashiers
-- -----------------------------------------------------------------------------
drop policy if exists expenses_select on public.expenses;
create policy expenses_select on public.expenses
  for select to authenticated
  using (public.has_business_role(business_id, '{owner,manager,accountant}'));

drop policy if exists cash_ledger_select on public.cash_ledger;
create policy cash_ledger_select on public.cash_ledger
  for select to authenticated
  using (
    public.has_business_role(business_id, '{owner,manager,accountant}')
    or (
      public.has_business_role(business_id, '{cashier}')
      and exists (
        select 1 from public.accounts a
        where a.id = cash_ledger.account_id
          and a.business_id = cash_ledger.business_id
          and a.account_type = 'cash_drawer'
      )
    )
  );

-- -----------------------------------------------------------------------------
-- 2. Price list (not tenant data: one row per plan, readable by every signed-in user)
-- -----------------------------------------------------------------------------
create type public.billing_period as enum ('monthly', 'yearly');
create type public.subscription_payment_status as enum ('pending', 'paid', 'failed', 'canceled');

-- Global reference data, so it lives in app_private (every table in public is tenant-scoped).
-- Clients read it through public.get_billing_plans().
create table app_private.billing_plans (
  plan          public.subscription_plan primary key,
  monthly_price numeric(14,2) not null check (monthly_price >= 0),
  yearly_price  numeric(14,2) not null check (yearly_price >= 0),
  is_public     boolean not null default true,
  updated_at    timestamptz not null default now()
);

-- Keep in step with src/features/landing/pricing.ts (a unit test and verify_phase5.sql check both).
insert into app_private.billing_plans (plan, monthly_price, yearly_price) values
  ('free',       0,     0),
  ('starter',  499,  4990),
  ('growth',   999,  9990),
  ('pro',     1999, 19990);

create or replace function public.get_billing_plans()
returns table (plan public.subscription_plan, monthly_price numeric, yearly_price numeric)
language sql stable security definer set search_path = '' as $$
  select bp.plan, bp.monthly_price, bp.yearly_price
  from app_private.billing_plans bp where bp.is_public order by bp.monthly_price;
$$;
revoke all on function public.get_billing_plans() from public;
grant execute on function public.get_billing_plans() to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 3. Subscription payments
-- -----------------------------------------------------------------------------
create table public.subscription_payments (
  id                  uuid primary key default gen_random_uuid(),  -- our transaction id at the gateway
  business_id         uuid not null references public.businesses(id) on delete cascade,
  plan                public.subscription_plan not null check (plan <> 'free'),
  period              public.billing_period not null,
  provider            public.billing_provider not null check (provider <> 'manual'),
  amount              numeric(14,2) not null check (amount > 0),
  currency            text not null default 'BDT' check (currency = 'BDT'),
  status              public.subscription_payment_status not null default 'pending',
  provider_payment_id text,          -- bKash paymentID / SSLCommerz sessionkey
  provider_trx_id     text,          -- bKash trxID / SSLCommerz bank_tran_id (set once paid)
  initiated_by        uuid,
  failure_reason      text,
  provider_payload    jsonb,         -- last verified gateway response (no secrets)
  period_start        timestamptz,
  period_end          timestamptz,
  paid_at             timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (provider, provider_payment_id),
  unique (provider, provider_trx_id)
);
create index subscription_payments_business on public.subscription_payments (business_id, created_at desc);
create trigger subscription_payments_touch before update on public.subscription_payments
  for each row execute function app_private.touch_updated_at();

alter table public.subscription_payments enable row level security;
revoke all on table public.subscription_payments from anon, authenticated;
grant all on table public.subscription_payments to service_role;
grant select on public.subscription_payments to authenticated;
create policy subscription_payments_select on public.subscription_payments
  for select to authenticated using (public.has_business_role(business_id, '{owner}'));
-- No client write policies: rows are created by start_subscription_payment() and settled by the
-- service-role webhook handlers.

-- Owner starts a checkout. The amount always comes from billing_plans.
create or replace function public.start_subscription_payment(
  p_business_id uuid,
  p_plan public.subscription_plan,
  p_period public.billing_period,
  p_provider public.billing_provider)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid    uuid := app_private.require_role(p_business_id, '{owner}');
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

create or replace function public.attach_subscription_payment_ref(p_payment_id uuid, p_provider_payment_id text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(trim(p_provider_payment_id), '') = '' then
    raise exception 'invalid_reference' using errcode = '22023';
  end if;
  update public.subscription_payments
     set provider_payment_id = p_provider_payment_id
   where id = p_payment_id and status = 'pending'
     and (provider_payment_id is null or provider_payment_id = p_provider_payment_id);
  if not found then
    raise exception 'payment_not_pending' using errcode = 'P0001';
  end if;
end $$;

-- Called only after the server has verified the payment with the gateway itself.
create or replace function public.complete_subscription_payment(
  p_payment_id uuid,
  p_provider_trx_id text,
  p_amount numeric,
  p_currency text default 'BDT',
  p_payload jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_p     public.subscription_payments;
  v_sub   public.subscriptions;
  v_start timestamptz;
  v_end   timestamptz;
begin
  select * into v_p from public.subscription_payments where id = p_payment_id for update;
  if not found then
    raise exception 'payment_not_found' using errcode = 'P0002';
  end if;

  -- Replays (gateway retries, IPN + browser return both arriving) return the same result.
  if v_p.status = 'paid' then
    if v_p.provider_trx_id is distinct from p_provider_trx_id then
      raise exception 'payment_already_completed' using errcode = 'P0001';
    end if;
    return jsonb_build_object('payment_id', v_p.id, 'status', 'paid', 'replay', true,
                              'plan', v_p.plan, 'period_end', v_p.period_end);
  end if;
  if v_p.status <> 'pending' then
    raise exception 'payment_not_pending' using errcode = 'P0001';
  end if;
  if coalesce(trim(p_provider_trx_id), '') = '' then
    raise exception 'invalid_reference' using errcode = '22023';
  end if;
  if p_currency is distinct from v_p.currency or round(p_amount, 2) is distinct from v_p.amount then
    update public.subscription_payments
       set status = 'failed', failure_reason = 'amount_mismatch', provider_payload = p_payload
     where id = v_p.id;
    perform app_private.audit(v_p.business_id, null, 'subscription.amount_mismatch', 'subscription_payment',
      v_p.id::text, jsonb_build_object('expected', v_p.amount, 'currency', v_p.currency),
      jsonb_build_object('received', p_amount, 'currency', p_currency), null);
    return jsonb_build_object('payment_id', v_p.id, 'status', 'failed', 'reason', 'amount_mismatch');
  end if;

  select * into v_sub from public.subscriptions where business_id = v_p.business_id for update;

  -- Renewing the same plan early extends from the current end; anything else starts now.
  v_start := case
    when v_sub.status = 'active' and v_sub.plan = v_p.plan and v_sub.current_period_end > now()
      then v_sub.current_period_end
    else now() end;
  v_end := v_start + case v_p.period when 'monthly' then interval '1 month' else interval '1 year' end;

  update public.subscription_payments
     set status = 'paid', provider_trx_id = p_provider_trx_id, provider_payload = p_payload,
         paid_at = now(), period_start = v_start, period_end = v_end, failure_reason = null
   where id = v_p.id;

  insert into public.subscriptions as s (business_id, plan, status, provider, provider_payment_ref, amount,
                                         current_period_start, current_period_end, canceled_at)
  values (v_p.business_id, v_p.plan, 'active', v_p.provider, p_provider_trx_id, v_p.amount, v_start, v_end, null)
  on conflict (business_id) do update
     set plan = excluded.plan, status = 'active', provider = excluded.provider,
         provider_payment_ref = excluded.provider_payment_ref, amount = excluded.amount,
         current_period_start = excluded.current_period_start,
         current_period_end = excluded.current_period_end, canceled_at = null;

  perform app_private.audit(v_p.business_id, v_p.initiated_by, 'subscription.paid', 'subscription_payment',
    v_p.id::text,
    case when v_sub.business_id is null then null
         else jsonb_build_object('plan', v_sub.plan, 'status', v_sub.status, 'period_end', v_sub.current_period_end) end,
    jsonb_build_object('plan', v_p.plan, 'period', v_p.period, 'amount', v_p.amount, 'provider', v_p.provider,
                       'trx_id', p_provider_trx_id, 'period_end', v_end),
    null);

  return jsonb_build_object('payment_id', v_p.id, 'status', 'paid', 'replay', false,
                            'plan', v_p.plan, 'period_end', v_end);
end $$;

create or replace function public.fail_subscription_payment(
  p_payment_id uuid, p_reason text, p_payload jsonb default null, p_canceled boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_p public.subscription_payments;
begin
  select * into v_p from public.subscription_payments where id = p_payment_id for update;
  if not found then
    raise exception 'payment_not_found' using errcode = 'P0002';
  end if;
  if v_p.status <> 'pending' then   -- never downgrade a paid payment; repeated failures are no-ops
    return jsonb_build_object('payment_id', v_p.id, 'status', v_p.status, 'changed', false);
  end if;
  update public.subscription_payments
     set status = case when p_canceled then 'canceled'::public.subscription_payment_status else 'failed' end,
         failure_reason = left(coalesce(p_reason, 'failed'), 200), provider_payload = p_payload
   where id = v_p.id;
  return jsonb_build_object('payment_id', v_p.id,
                            'status', case when p_canceled then 'canceled' else 'failed' end, 'changed', true);
end $$;

revoke all on function public.start_subscription_payment(uuid, public.subscription_plan, public.billing_period, public.billing_provider) from public, anon;
grant execute on function public.start_subscription_payment(uuid, public.subscription_plan, public.billing_period, public.billing_provider) to authenticated;

revoke all on function public.attach_subscription_payment_ref(uuid, text) from public, anon, authenticated;
revoke all on function public.complete_subscription_payment(uuid, text, numeric, text, jsonb) from public, anon, authenticated;
revoke all on function public.fail_subscription_payment(uuid, text, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.attach_subscription_payment_ref(uuid, text) to service_role;
grant execute on function public.complete_subscription_payment(uuid, text, numeric, text, jsonb) to service_role;
grant execute on function public.fail_subscription_payment(uuid, text, jsonb, boolean) to service_role;
