-- =============================================================================
-- BazarOS · Business name and several businesses per login (migration 012): who can rename, the audit log row, that one
-- owner's businesses stay separate, and that only the first one gets a free trial. Runs in one transaction and ROLLS BACK.
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/verify_business_rename.sql
-- =============================================================================
\set ON_ERROR_STOP 1
\o /dev/null
set client_min_messages = notice;
begin;

\ir helpers.sql

insert into auth.users (id, email, aud, role, email_confirmed_at, raw_user_meta_data) values
  ('f0000000-0000-4000-8000-0000000000b1', 'p12-owner@test.local',   'authenticated', 'authenticated', now(), '{}'),
  ('f0000000-0000-4000-8000-0000000000b2', 'p12-manager@test.local', 'authenticated', 'authenticated', now(), '{}'),
  ('f0000000-0000-4000-8000-0000000000b3', 'p12-other@test.local',   'authenticated', 'authenticated', now(), '{}');
select bz_test.put('owner', 'f0000000-0000-4000-8000-0000000000b1');
select bz_test.put('manager', 'f0000000-0000-4000-8000-0000000000b2');
select bz_test.put('other', 'f0000000-0000-4000-8000-0000000000b3');

select bz_test.login(bz_test.id('owner'));
select bz_test.put('biz', (public.create_business_workspace('P12 Shop', 'retail') ->> 'business_id')::uuid);
select bz_test.put('biz2', (public.create_business_workspace('P12 Agency', 'service') ->> 'business_id')::uuid);
select bz_test.as_admin();
select bz_test.add_member(bz_test.id('biz'), bz_test.id('manager'), 'manager');

create function bz_test.rename(p_biz uuid, p_name text, p_name_bn text) returns bigint language plpgsql as $$
declare n bigint;
begin
  update public.businesses set name = p_name, name_bn = p_name_bn where id = p_biz;
  get diagnostics n = row_count;
  return n;
end $$;
create function bz_test.renames(p_biz uuid) returns bigint language sql security definer as $$
  select count(*) from public.audit_logs where business_id = p_biz and action = 'business.renamed' $$;
grant execute on all functions in schema bz_test to authenticated, anon;

-- 1. Renaming
select bz_test.login(bz_test.id('manager'));
select bz_test.eq(bz_test.rename(bz_test.id('biz'), 'Hacked', null), 0, 'a manager cannot rename the business');
select bz_test.login(bz_test.id('other'));
select bz_test.eq(bz_test.rename(bz_test.id('biz'), 'Hacked', null), 0, 'a stranger cannot rename it');
select bz_test.login(bz_test.id('owner'));
select bz_test.eq(bz_test.rename(bz_test.id('biz'), 'P12 New Name', 'নতুন নাম'), 1, 'the owner can');
select bz_test.eq(bz_test.rename(bz_test.id('biz'), 'P12 New Name', 'নতুন নাম'), 1, 'saving the same name again works');
select bz_test.throws(format('select bz_test.rename(%L, ''   '', null)', bz_test.id('biz')), 'check constraint', 'a blank name is refused');
select bz_test.eq(bz_test.renames(bz_test.id('biz')), 1, 'only the real change is audited');
select bz_test.ok((select actor_id = bz_test.id('owner') and old_data ->> 'name' = 'P12 Shop' and new_data ->> 'name' = 'P12 New Name'
    and new_data ->> 'name_bn' = 'নতুন নাম' from public.audit_logs where business_id = bz_test.id('biz') and action = 'business.renamed'),
  'the audit row has who, the old name and the new name');

-- 2. Two businesses, one owner
select bz_test.ok((select name = 'P12 Agency' from public.businesses where id = bz_test.id('biz2')), 'the other business keeps its name');
select bz_test.eq(bz_test.renames(bz_test.id('biz2')), 0, 'and has no rename in its log');
select bz_test.login(bz_test.id('manager'));
select bz_test.eq((select count(*) from public.businesses where id in (bz_test.id('biz'), bz_test.id('biz2'))), 1,
  'staff of one business cannot see the owner''s other one');


-- 3. One free trial per owner. The plan lock's switch is off here.
select bz_test.as_admin();
create function bz_test.state(p_biz uuid) returns text language sql security definer as $$
  select coalesce((select l.reason from app_private.plan_lock c, app_private.plan_lock_at(p_biz, c.enabled_at) l where l.locks_at <= now()), 'open') $$;
grant execute on all functions in schema bz_test to authenticated, anon;
update app_private.plan_lock set enabled_at = null;
select bz_test.ok(bz_test.state(bz_test.id('biz')) = 'open', 'the first business is open');
select bz_test.ok((select status = 'trialing' and trial_ends_at > now() + interval '13 days' from public.subscriptions where business_id = bz_test.id('biz')), 'on its trial');
select bz_test.ok(bz_test.state(bz_test.id('biz2')) = 'no_plan', 'the second is locked, also with the plan lock off');
select bz_test.ok((select trial_ends_at is null from public.subscriptions where business_id = bz_test.id('biz2')), 'and has no trial');
select bz_test.login(bz_test.id('manager'));
select bz_test.ok((public.create_business_workspace('P12 Staff Own', 'retail') ->> 'trial')::boolean, 'staff of a shop still get a trial for their own first one');
select bz_test.login(bz_test.id('owner'));
select bz_test.ok((select locked and reason = 'no_plan' from public.bazaros_plan_access() where business_id = bz_test.id('biz2')), 'the app is told');
select bz_test.ok(not exists (select 1 from public.bazaros_plan_access() where business_id = bz_test.id('biz')), 'and nothing about the first');
select bz_test.throws(format('select public.set_business_type(%L, ''retail'')', bz_test.id('biz2')), 'plan_ended', 'RPC writes are refused');
select bz_test.throws(format('insert into public.contacts (business_id, contact_type, name) values (%L, ''customer'', ''X'')', bz_test.id('biz2')), 'plan_ended', 'table writes are refused');
select bz_test.put('pay', (public.start_subscription_payment(bz_test.id('biz2'), 'starter', 'monthly', 'bkash') ->> 'payment_id')::uuid);
select bz_test.as_admin();
select public.complete_subscription_payment(bz_test.id('pay'), 'P12TRX', (select amount from public.subscription_payments where id = bz_test.id('pay')));
select bz_test.ok(bz_test.state(bz_test.id('biz2')) = 'open', 'paying opens it at once');
update public.subscriptions set current_period_end = now() - interval '30 days' where business_id = bz_test.id('biz2');
select bz_test.ok(bz_test.state(bz_test.id('biz2')) = 'open', 'a plan that ends later follows the plan lock switch (off)');
update app_private.plan_lock set enabled_at = now() - interval '30 days';
select bz_test.ok(bz_test.state(bz_test.id('biz2')) = 'plan_ended', 'and locks when that is on');

select bz_test.as_admin();
rollback;
