-- =============================================================================
-- BazarOS 013: correct dues for cashiers, and checkouts paid after a newer one was started
-- =============================================================================
-- Safe to apply before or after the app is deployed. Changes no rows.

-- -----------------------------------------------------------------------------
-- 1. Cashiers see every due collection
-- -----------------------------------------------------------------------------
-- 007 limited cashiers to cash-drawer rows, to keep the bKash / Nagad / bank balances private. The dues views run
-- with the reader's rights, so a due paid by bKash still looked unpaid to a cashier, who could ask for it again.
-- Cashiers may take a due into any account, so they may see those collections. Everything else outside the drawer
-- (sales, transfers, expenses, opening balances) stays hidden, and with it the balances.
drop policy if exists cash_ledger_select on public.cash_ledger;
create policy cash_ledger_select on public.cash_ledger
  for select to authenticated
  using (
    public.has_business_role(business_id, '{owner,manager,accountant}')
    or (
      public.has_business_role(business_id, '{cashier}')
      and (
        entry_type = 'due_collection'
        or exists (
          select 1 from public.accounts a
          where a.id = cash_ledger.account_id
            and a.business_id = cash_ledger.business_id
            and a.account_type = 'cash_drawer'
        )
      )
    )
  );

-- -----------------------------------------------------------------------------
-- 2. A superseded checkout that was paid anyway
-- -----------------------------------------------------------------------------
-- Starting a second checkout cancels the first ('superseded'), but the first gateway page stays open and can still
-- take the money. The server only calls this function after the gateway confirmed the payment, so honour it.
-- Same as 007 except for the status check.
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
  if v_p.status <> 'pending' and not (v_p.status = 'canceled' and v_p.failure_reason = 'superseded') then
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
