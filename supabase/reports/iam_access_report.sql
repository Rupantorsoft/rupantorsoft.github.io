-- =====================================================================
-- Who has access today? Read-only: it changes nothing.
--
-- Run in the Supabase SQL editor BEFORE 20261224000000_iam_schema.sql and look
-- over the result. It lists every admin, every customer and anything unusual.
-- The result holds email addresses, so do not post it publicly.
-- =====================================================================
with shop_owner as (
  select b.id, b.name, o.user_id
  from public.businesses b
  left join lateral (
    select m.user_id from public.business_members m
    where m.business_id = b.id and m.role = 'owner' and m.is_active
    order by m.user_id is not distinct from b.created_by desc, m.created_at, m.id limit 1
  ) o on true
), used_workspace as (
  select w.id, w.name, w.owner_id
  from public.workspaces w
  where exists (select 1 from public.social_accounts s where s.workspace_id = w.id)
     or exists (select 1 from public.posts p where p.workspace_id = w.id)
     or exists (select 1 from public.ai_usage_events e where e.workspace_id = w.id)
     or exists (select 1 from public.workspace_members m where m.workspace_id = w.id and m.user_id <> w.owner_id)
), wallet as (
  select user_id from public.reachflow_wallet_transactions
  union select user_id from public.reachflow_orders
), customer as (
  select user_id from shop_owner where user_id is not null
  union select owner_id from used_workspace
  union select user_id from wallet
), report (section, user_id, email, detail) as (
  select '1 becomes super_admin', m.user_id, m.email, 'CMS super admin'
  from cms.members m where m.role = 'super_admin' and m.status = 'active' and m.user_id is not null
  union all
  select '2 becomes staff', m.user_id, m.email, 'CMS ' || m.role
  from cms.members m where m.role in ('editor', 'author') and m.status = 'active' and m.user_id is not null
  union all select '2 becomes staff', a.user_id, null, 'BazarOS admin'    from app_private.platform_admins a
  union all select '2 becomes staff', a.user_id, null, 'ReachFlow admin'  from public.reachflow_admins a
  union all select '2 becomes staff', a.user_id, null, 'Post Pilot admin' from public.platform_admins a
  union all
  select '3 check: CMS access not in use yet', m.user_id, m.email, m.role || ', ' || m.status
  from cms.members m where m.role <> 'client' and (m.user_id is null or m.status <> 'active')
  union all
  select '3 check: shop without an active owner (stops the migration if it has staff)', null, null, s.name || ' ' || s.id
  from shop_owner s where s.user_id is null
  union all
  select '3 check: co-owner, becomes an ordinary organization member', m.user_id, null, 'shop ' || s.name
  from shop_owner s join public.business_members m on m.business_id = s.id
  where m.role = 'owner' and m.is_active and m.user_id <> s.user_id
  union all
  select '3 check: co-owner, becomes an ordinary organization member', m.user_id, null, 'workspace ' || w.name
  from used_workspace w join public.workspace_members m on m.workspace_id = w.id
  where m.role = 'owner' and m.user_id <> w.owner_id
  union all
  select '3 check: blocked from every product', u.id, null, 'until ' || (to_jsonb(u) ->> 'banned_until')
  from auth.users u where (to_jsonb(u) ->> 'banned_until')::timestamptz > now()
  union all
  select '4 becomes an organization', c.user_id, null,
         concat_ws(', ',
           (select count(*) || ' shop(s): ' || string_agg(s.name, ' / ') from shop_owner s where s.user_id = c.user_id having count(*) > 0),
           (select count(*) || ' Post Pilot workspace(s)' from used_workspace w where w.owner_id = c.user_id having count(*) > 0),
           (select 'ReachFlow wallet' from wallet x where x.user_id = c.user_id))
  from customer c
  union all
  select '5 totals', null, null, (select count(*) from auth.users) || ' accounts, ' || (select count(*) from customer) || ' organizations'
)
select r.section, coalesce(r.email, u.email::text) as email, r.detail
from report r left join auth.users u on u.id = r.user_id
order by r.section, email, r.detail;
