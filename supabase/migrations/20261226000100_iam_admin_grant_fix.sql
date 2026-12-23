-- 20261226000000_iam_admin.sql granted its functions by name, and Post Pilot already had an
-- admin_overview(timestamptz) meant for its server only. Signed-in people could call that one too since then.
-- They saw no one else's data, because it runs with the caller's own rights. This takes the permission back.
-- To undo: grant execute on function public.admin_overview(timestamptz) to authenticated;
do $$
begin
  if to_regprocedure('public.admin_overview(timestamptz)') is not null then
    revoke all on function public.admin_overview(timestamptz) from public, anon, authenticated;
  end if;
end $$;
