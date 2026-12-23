-- =====================================================================
-- An app that is off for a customer also closes in the product
--
-- /admin/entitlements turns an app off for an organization. ReachFlow asks
-- public.app_closed('reachflow') and shows a notice in place of its pages, and
-- a trigger refuses new orders whatever the page does. Wallets, running orders
-- and refunds are not touched. BazarOS and Post Pilot will use the same
-- function when they move to the shared login.
--
-- It adds two functions and one trigger, and changes no rows. Nothing closes
-- unless an app is off in /admin/entitlements. To undo:
--   drop trigger reachflow_orders_app_open on public.reachflow_orders;
--   drop function public.reachflow_require_open();
--   drop function public.app_closed(text);
--   drop function iam.app_closed(uuid, text);
-- =====================================================================

begin;

-- Off in the person's own organization (the one the login token names), and not
-- open to them through another one.
create function iam.app_closed(p_user uuid, p_app text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from iam.app_entitlements e
    where e.app_slug = p_app and not e.is_active and e.org_id = (
      select m.org_id from iam.organization_members m
      where m.user_id = p_user
      order by m.org_role = 'owner' desc, m.created_at, m.org_id limit 1)
  ) and not exists (
    select 1 from iam.member_app_roles r
    join iam.app_entitlements e on e.org_id = r.org_id and e.app_slug = r.app_slug and e.is_active
    where r.user_id = p_user and r.app_slug = p_app
  );
$$;
revoke all on function iam.app_closed(uuid, text) from public;

-- The signed-in person's own answer.
create function public.app_closed(p_app text)
returns boolean language sql stable security definer set search_path = '' as $$
  select iam.app_closed(auth.uid(), p_app);
$$;
revoke all on function public.app_closed(text) from public, anon;
grant execute on function public.app_closed(text) to authenticated;

-- Orders are created by the server, so the order's own user is checked.
create function public.reachflow_require_open()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if iam.app_closed(new.user_id, 'reachflow') then
    raise exception 'app_closed: ReachFlow is off for this customer' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function public.reachflow_require_open() from public, anon, authenticated;

create trigger reachflow_orders_app_open before insert on public.reachflow_orders
  for each row execute function public.reachflow_require_open();

commit;
