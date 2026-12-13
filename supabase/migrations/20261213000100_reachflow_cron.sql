-- =====================================================================
-- ReachFlow: scheduled status sync (pg_cron + pg_net)
--
-- Calls the `reachflow-sync-status` Edge Function every 5 minutes.
-- The project URL and the cron secret are read from Supabase Vault at run
-- time, so nothing secret is stored in this migration. Before this job can
-- succeed, create both secrets once in the SQL editor:
--
--   select vault.create_secret('https://<project-ref>.supabase.co', 'reachflow_project_url');
--   select vault.create_secret('<same value as REACHFLOW_CRON_SECRET>', 'reachflow_cron_secret');
-- =====================================================================

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Remove an earlier copy so the migration can be re-applied.
select cron.unschedule(jobid) from cron.job where jobname = 'reachflow-sync-status';

select cron.schedule(
  'reachflow-sync-status',
  '*/5 * * * *',
  $job$
  select net.http_post(
    url     := (select decrypted_secret from vault.decrypted_secrets where name = 'reachflow_project_url')
               || '/functions/v1/reachflow-sync-status',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-reachflow-cron-secret',
      (select decrypted_secret from vault.decrypted_secrets where name = 'reachflow_cron_secret')
    ),
    body    := '{}'::jsonb,
    timeout_milliseconds := 55000
  );
  $job$
);
