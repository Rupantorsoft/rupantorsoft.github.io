-- =============================================================================
-- BazarOS 014: pay for a plan through RupantorPay
-- =============================================================================
-- Run before RUPANTORPAY_API_KEY is saved in Vercel. Changes no rows. Payments are completed by
-- complete_subscription_payment() (013), like the other gateways'.

alter type public.billing_provider add value if not exists 'rupantorpay';

-- Same as in 009 except for the provider list. (The new value is only used when the function runs, so adding it in
-- the same transaction is fine.)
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
  if p_provider not in ('bkash', 'sslcommerz', 'rupantorpay') then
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
