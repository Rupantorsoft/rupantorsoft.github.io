-- =====================================================================
-- ReachFlow: customers can still read a service they ordered after it is
-- turned off, so the orders page keeps its name and refill button.
--
-- Column grants are unchanged (curated columns only). The subquery runs
-- under the caller's own RLS on reachflow_orders, so it only sees their rows.
-- =====================================================================

drop policy if exists "reachflow_services: read ordered" on public.reachflow_services;
create policy "reachflow_services: read ordered"
  on public.reachflow_services for select to authenticated
  using (exists (select 1 from public.reachflow_orders o where o.service_id = reachflow_services.id));
