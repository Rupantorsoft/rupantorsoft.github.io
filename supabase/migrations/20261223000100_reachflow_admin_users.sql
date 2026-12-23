-- =====================================================================
-- ReachFlow: user list for the admin page
--
-- Lists every account in this Supabase project (Rupantorsoft products share
-- one login) with its ReachFlow wallet and orders. The browser calls this
-- directly, so the function itself refuses anyone who is not in
-- reachflow_admins. Safe to run more than once.
-- =====================================================================

create or replace function public.reachflow_admin_users(
  p_search text    default null,
  p_limit  integer default 50,
  p_offset integer default 0
)
returns table (
  id              uuid,
  email           text,
  full_name       text,
  created_at      timestamptz,
  last_sign_in_at timestamptz,
  is_admin        boolean,
  balance_bdt     numeric,
  order_count     bigint,
  spent_bdt       numeric,
  total_count     bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_search text := lower(trim(coalesce(p_search, '')));
begin
  if not public.reachflow_is_admin() then
    raise exception 'Admins only.' using errcode = '42501';
  end if;

  return query
  with matched as (
    select u.id,
           coalesce(nullif(u.email, ''), u.phone)::text as email,
           coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name') as full_name,
           u.created_at,
           u.last_sign_in_at
      from auth.users u
     where u.deleted_at is null
  ), page as (
    select m.*, count(*) over () as total_count
      from matched m
     where v_search = ''
        or strpos(lower(coalesce(m.email, '')), v_search) > 0
        or strpos(lower(coalesce(m.full_name, '')), v_search) > 0
     order by m.created_at desc nulls last, m.id
     limit least(greatest(coalesce(p_limit, 50), 1), 200)
    offset greatest(coalesce(p_offset, 0), 0)
  )
  select p.id, p.email, p.full_name, p.created_at, p.last_sign_in_at,
         exists (select 1 from public.reachflow_admins a where a.user_id = p.id),
         coalesce(w.balance_bdt, 0),
         o.order_count,
         o.spent_bdt,
         p.total_count
    from page p
    left join public.reachflow_wallets w on w.user_id = p.id
    cross join lateral (
      select count(*) as order_count,
             coalesce(sum(r.sell_total_bdt - r.refunded_bdt), 0) as spent_bdt
        from public.reachflow_orders r
       where r.user_id = p.id
    ) o
   order by p.created_at desc nulls last, p.id;
end;
$$;

revoke all on function public.reachflow_admin_users(text, integer, integer) from public, anon;
grant execute on function public.reachflow_admin_users(text, integer, integer) to authenticated;

-- Make the new function visible to the API right away.
notify pgrst, 'reload schema';
