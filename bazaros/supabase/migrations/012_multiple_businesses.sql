-- =============================================================================
-- BazarOS · 012 · Several businesses per login: one free trial per owner, and audited business names
-- =============================================================================
-- 1. Only an owner's first business gets the 14-day trial. Each one after that starts with no plan and is locked until
--    a plan is paid (or set in the admin panel), also while the plan lock of 009 is off: that switch is about plans that
--    END, and these never had one. Businesses that already exist are not changed.
-- 2. Renaming a business is written to its audit log.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. No trial for the second business
-- -----------------------------------------------------------------------------
-- "Never had a plan" = status 'expired' with no trial date and no paid period. Nothing else writes that state; paying or
-- an admin change sets a status and dates, which unlocks the shop at once.
-- Same as in 003 except for v_trial.
create or replace function public.create_business_workspace(
  p_name text,
  p_business_type public.business_type,
  p_name_bn text default null,
  p_phone text default null,
  p_default_locale text default 'bn')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_biz uuid;
  v_branch uuid;
  v_trial boolean;
begin
  if v_uid is null then
    raise exception 'not_authenticated: sign in first' using errcode = '42501';
  end if;
  if p_business_type is null then
    raise exception 'invalid_input: business_type is required' using errcode = '22023';
  end if;

  -- One free trial per owner. The lock stops two sign-ups at the same moment from both getting it.
  perform pg_advisory_xact_lock(hashtextextended('bazaros_new_business:' || v_uid::text, 0));
  v_trial := not exists (select 1 from public.businesses b where b.created_by = v_uid)
         and not exists (select 1 from public.business_members m where m.user_id = v_uid and m.role = 'owner');

  insert into public.businesses (name, name_bn, business_type, phone, default_locale, created_by)
  values (trim(p_name), p_name_bn, p_business_type, p_phone, coalesce(p_default_locale, 'bn'), v_uid)
  returning id into v_biz;

  insert into public.business_members (business_id, user_id, role) values (v_biz, v_uid, 'owner');

  insert into public.branches (business_id, name, name_bn, code, is_default)
  values (v_biz, 'Main Branch', 'প্রধান শাখা', 'MAIN', true)
  returning id into v_branch;

  if p_business_type = 'retail' then
    insert into public.accounts (business_id, branch_id, name, name_bn, account_type, is_default) values
      (v_biz, v_branch, 'Cash Drawer', 'ক্যাশ ড্রয়ার', 'cash_drawer', true),
      (v_biz, null,     'bKash',       'বিকাশ',        'bkash',       true),
      (v_biz, null,     'Nagad',       'নগদ',          'nagad',       true);
  else
    insert into public.accounts (business_id, branch_id, name, name_bn, account_type, is_default) values
      (v_biz, v_branch, 'Office Cash', 'অফিস ক্যাশ',  'cash_drawer', true),
      (v_biz, null,     'Bank',        'ব্যাংক',       'bank',        true),
      (v_biz, null,     'bKash',       'বিকাশ',        'bkash',       true);
  end if;

  insert into public.expense_categories (business_id, name, name_bn) values
    (v_biz, 'Rent',                 'ভাড়া'),
    (v_biz, 'Salaries',             'বেতন'),
    (v_biz, 'Utilities',            'বিদ্যুৎ, গ্যাস ও পানি'),
    (v_biz, 'Internet & Mobile',    'ইন্টারনেট ও মোবাইল'),
    (v_biz, 'Transport',            'যাতায়াত'),
    (v_biz, 'Marketing',            'মার্কেটিং'),
    (v_biz, 'Courier & Delivery',   'কুরিয়ার ও ডেলিভারি'),
    (v_biz, 'Office Supplies',      'অফিস সামগ্রী'),
    (v_biz, 'Snacks & Entertainment','নাস্তা ও আপ্যায়ন'),
    (v_biz, 'Miscellaneous',        'বিবিধ');

  insert into public.subscriptions (business_id, plan, status, trial_ends_at)
  values (v_biz, 'starter',
          case when v_trial then 'trialing' else 'expired' end::public.subscription_status,
          case when v_trial then now() + interval '14 days' end);

  perform app_private.audit(v_biz, v_uid, 'business.created', 'business', v_biz::text, null,
    jsonb_build_object('name', p_name, 'business_type', p_business_type));

  return jsonb_build_object('business_id', v_biz, 'branch_id', v_branch, 'trial', v_trial);
end $$;

-- Same as in 009, plus no_plan, which doesn't depend on p_from (when the lock was turned on) and has no grace days.
create or replace function app_private.plan_lock_at(p_business_id uuid, p_from timestamptz)
returns table (reason text, ended_at timestamptz, locks_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select e.reason, e.ended_at,
         case when e.reason = 'no_plan' then e.ended_at
              when e.reason = 'canceled' then greatest(e.ended_at, p_from)
              when e.reason = 'trial_ended' and not c.lock_trials then null
              else greatest(e.ended_at, p_from) + make_interval(days => c.grace_days) end
  from app_private.plan_lock c
  cross join lateral (
    select case when n.no_plan then 'no_plan'
                when s.status = 'trialing' then 'trial_ended'
                when s.status in ('active', 'past_due') then 'plan_ended'
                else 'canceled' end as reason,
           case when n.no_plan then b.created_at
                when s.status = 'trialing' then s.trial_ends_at
                when s.status in ('active', 'past_due') then s.current_period_end
                else coalesce(s.canceled_at, s.updated_at, b.created_at) end as ended_at
    from public.businesses b
    left join public.subscriptions s on s.business_id = b.id
    cross join lateral (
      select coalesce(s.status = 'expired' and s.trial_ends_at is null and s.current_period_end is null, false) as no_plan
    ) n
    where b.id = p_business_id
  ) e
  where (p_from is not null or e.reason = 'no_plan') and e.ended_at is not null;
$$;

-- -----------------------------------------------------------------------------
-- 2. Business name changes in the audit log
-- -----------------------------------------------------------------------------
-- Owners could already update businesses.name / name_bn (grant + owner-only policy in 002); Settings now has a form for it.
-- A trigger, not an RPC: it covers every way the name can change.
create or replace function app_private.audit_business_rename()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform app_private.audit(new.id, auth.uid(), 'business.renamed', 'business', new.id::text,
    jsonb_build_object('name', old.name, 'name_bn', old.name_bn),
    jsonb_build_object('name', new.name, 'name_bn', new.name_bn));
  return null;
end $$;
revoke all on function app_private.audit_business_rename() from public, anon, authenticated;

create trigger businesses_audit_rename after update of name, name_bn on public.businesses
  for each row when (old.name is distinct from new.name or old.name_bn is distinct from new.name_bn)
  execute function app_private.audit_business_rename();
