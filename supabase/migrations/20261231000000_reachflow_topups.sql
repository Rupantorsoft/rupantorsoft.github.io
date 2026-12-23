-- =====================================================================
-- ReachFlow: wallet top-ups paid online through RupantorPay
--
-- One row per checkout. The `reachflow-topup` Edge Function creates it, and
-- completes it only after RupantorPay itself confirmed the payment. Changes no
-- existing rows. To undo: drop function public.reachflow_complete_topup, then
-- drop table public.reachflow_topups.
-- =====================================================================

create table public.reachflow_topups (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users (id) on delete cascade,
  amount_bdt      numeric(12, 2) not null check (amount_bdt > 0),
  -- review: money was paid, but the amount or currency is not what we asked for.
  status          text not null default 'pending' check (status in ('pending', 'paid', 'review')),
  -- RupantorPay's id. Known only once the customer comes back or the webhook arrives.
  transaction_id  text unique,
  -- What RupantorPay answered when we verified it.
  payload         jsonb,
  paid_at         timestamptz,
  created_at      timestamptz not null default now()
);

create index reachflow_topups_user_idx on public.reachflow_topups (user_id, created_at desc);

alter table public.reachflow_topups enable row level security;
revoke all on public.reachflow_topups from public, anon, authenticated;
grant all on public.reachflow_topups to service_role;
grant select (id, amount_bdt, status, created_at) on public.reachflow_topups to authenticated;
create policy "read own top-ups" on public.reachflow_topups
  for select to authenticated using (user_id = (select auth.uid()));

-- Called only with what RupantorPay's verify endpoint reported as COMPLETED.
-- Returns the top-up's status; a repeated call changes nothing.
create or replace function public.reachflow_complete_topup(
  p_topup_id       uuid,
  p_transaction_id text,
  p_amount         numeric,
  p_currency       text,
  p_payload        jsonb default '{}'::jsonb
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_topup public.reachflow_topups%rowtype;
begin
  if coalesce(trim(p_transaction_id), '') = '' then
    raise exception 'reference_required' using errcode = '22023';
  end if;

  select * into v_topup from public.reachflow_topups where id = p_topup_id for update;
  if not found then
    raise exception 'topup_not_found' using errcode = 'P0002';
  end if;
  if v_topup.status <> 'pending' then
    return v_topup.status;
  end if;

  if p_amount is distinct from v_topup.amount_bdt or p_currency is distinct from 'BDT' then
    update public.reachflow_topups
       set status = 'review', transaction_id = p_transaction_id, payload = p_payload
     where id = p_topup_id;
    return 'review';
  end if;

  -- The unique transaction_id stops one payment from paying for two top-ups.
  update public.reachflow_topups
     set status = 'paid', transaction_id = p_transaction_id, payload = p_payload, paid_at = now()
   where id = p_topup_id;
  perform public.reachflow_credit_wallet(
    v_topup.user_id, v_topup.amount_bdt, 'topup', p_topup_id, 'Online top-up',
    jsonb_build_object('method', 'rupantorpay', 'transaction_id', p_transaction_id));
  return 'paid';
end;
$$;

revoke all on function public.reachflow_complete_topup(uuid, text, numeric, text, jsonb) from public, anon, authenticated;
grant execute on function public.reachflow_complete_topup(uuid, text, numeric, text, jsonb) to service_role;
