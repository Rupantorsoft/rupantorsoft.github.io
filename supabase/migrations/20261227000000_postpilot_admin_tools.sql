-- =====================================================================
-- Post Pilot in the internal admin (/admin/postpilot)
--
-- Post Pilot's own admin reads and writes these tables with the service key.
-- The console has no such key, so it calls these functions as the signed-in
-- admin. Each one checks Post Pilot's own admin list (public.platform_admins)
-- and writes to the log that Post Pilot's admin shows (public.audit_log).
--
-- Post Pilot's tables come from its own repository. Work that needs Facebook,
-- such as checking a Page's connection, stays in Post Pilot.
--
-- Additive. To undo:
--   drop function public.postpilot_admin_accounts(text, text, integer),
--     public.postpilot_admin_set_token_limit(uuid, integer),
--     public.postpilot_admin_set_suspended(uuid, boolean), iam.require_postpilot_admin();
-- =====================================================================

begin;

create function iam.require_postpilot_admin()
returns uuid language plpgsql stable set search_path = '' as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null or not exists (select 1 from public.platform_admins a where a.user_id = v_user) then
    raise exception 'not_authorized: Post Pilot admins only' using errcode = '42501';
  end if;
  return v_user;
end $$;

-- 50 accounts, newest first, and totals over all of them. p_filter: broken (a Page must be reconnected) | suspended.
-- Token use is this month's, in Bangladesh time, as Post Pilot counts it. A null limit means Post Pilot's default.
create function public.postpilot_admin_accounts(p_search text default '', p_filter text default null, p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_like  text := iam.search_pattern(p_search);
  v_month timestamptz := date_trunc('month', now() at time zone 'Asia/Dhaka') at time zone 'Asia/Dhaka';
begin
  perform iam.require_postpilot_admin();
  return (
    with pages as (
      select w.owner_id, count(*) as pages, count(*) filter (where s.token_status <> 'active') as broken
      from public.social_accounts s join public.workspaces w on w.id = s.workspace_id group by w.owner_id
    ), accounts as (
      select u.id, u.email::text as email, u.created_at, u.last_sign_in_at,
             coalesce(nullif(p.full_name, ''), u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name') as name,
             p.ai_monthly_token_limit as token_limit, coalesce(g.pages, 0) as pages, coalesce(g.broken, 0) as broken,
             exists (select 1 from public.postpilot_suspensions x where x.user_id = u.id) as suspended,
             exists (select 1 from public.platform_admins a where a.user_id = u.id) as is_admin
      from auth.users u join public.profiles p on p.id = u.id left join pages g on g.owner_id = u.id
    ), found as (
      select * from accounts a
      where (lower(coalesce(a.name, '')) like v_like or lower(coalesce(a.email, '')) like v_like)
        and (p_filter is null or (p_filter = 'broken' and a.broken > 0) or (p_filter = 'suspended' and a.suspended))
    )
    select jsonb_build_object(
      'accounts', (select count(*) from accounts),
      'suspended', (select count(*) from accounts where suspended),
      'pages', (select count(*) from public.social_accounts),
      'broken_pages', (select count(*) from public.social_accounts where token_status <> 'active'),
      'tokens', (select coalesce(sum(e.total_tokens), 0) from public.ai_usage_events e where e.created_at >= v_month),
      'total', (select count(*) from found),
      'rows', coalesce(jsonb_agg(to_jsonb(f) || jsonb_build_object(
        'tokens', (select coalesce(sum(e.total_tokens), 0) from public.ai_usage_events e where e.user_id = f.id and e.created_at >= v_month)
      ) order by f.created_at desc, f.id), '[]'::jsonb))
    from (select * from found order by created_at desc, id limit 50 offset greatest(p_offset, 0)) f);
end $$;

-- The monthly AI token limit of one account. null = back to Post Pilot's default, 0 = no AI.
create function public.postpilot_admin_set_token_limit(p_user uuid, p_limit integer)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := iam.require_postpilot_admin();
begin
  if p_limit < 0 or p_limit > 100000000 then
    raise exception 'invalid_input: limit';
  end if;
  update public.profiles set ai_monthly_token_limit = p_limit where id = p_user;
  if not found then
    raise exception 'not_found: account';
  end if;
  insert into public.audit_log (actor_id, action, target_id, details)
  values (v_actor, 'admin.token_limit', p_user::text, jsonb_build_object('limit', p_limit));
end $$;

-- Only Post Pilot closes for a suspended person. Admins can't be suspended, so nobody can lock the team out.
create function public.postpilot_admin_set_suspended(p_user uuid, p_on boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := iam.require_postpilot_admin();
begin
  if p_on is null or not exists (select 1 from public.profiles where id = p_user) then
    raise exception 'not_found: account';
  end if;
  if p_on and exists (select 1 from public.platform_admins where user_id = p_user) then
    raise exception 'admin_protected: take the admin role away first';
  end if;
  if p_on then
    insert into public.postpilot_suspensions (user_id, created_by) values (p_user, v_actor) on conflict do nothing;
  else
    delete from public.postpilot_suspensions where user_id = p_user;
  end if;
  if found then
    insert into public.audit_log (actor_id, action, target_id)
    values (v_actor, case when p_on then 'admin.suspend' else 'admin.restore' end, p_user::text);
  end if;
end $$;

revoke all on function iam.require_postpilot_admin() from public;
revoke all on function public.postpilot_admin_accounts(text, text, integer), public.postpilot_admin_set_token_limit(uuid, integer),
  public.postpilot_admin_set_suspended(uuid, boolean) from public, anon;
grant execute on function public.postpilot_admin_accounts(text, text, integer), public.postpilot_admin_set_token_limit(uuid, integer),
  public.postpilot_admin_set_suspended(uuid, boolean) to authenticated;

notify pgrst, 'reload schema';
commit;
