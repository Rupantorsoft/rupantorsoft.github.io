/**
 * POST /functions/v1/reachflow-sync-status
 *
 * Scheduled every 5 minutes by pg_cron (see the reachflow_cron migration),
 * authenticated with the `x-reachflow-cron-secret` header. Admins can also
 * call it with their access token to force a sync.
 *
 * Polls active orders in batches of 100, updates their progress and refunds
 * canceled / partial orders (idempotently).
 */

import { HttpError, handler, json } from '../_shared/http.ts';
import { syncStatuses } from '../_shared/orders.ts';
import { safollowFromEnv } from '../_shared/safollow.ts';
import { SupabaseStore } from '../_shared/store.ts';
import { requireAdmin, safeEqual, serviceClient } from '../_shared/supabase.ts';

Deno.serve(handler('reachflow-sync-status', async (req) => {
  const secret = Deno.env.get('REACHFLOW_CRON_SECRET') ?? '';
  const given = req.headers.get('x-reachflow-cron-secret') ?? '';
  if (!(secret && given && safeEqual(given, secret))) {
    if (!req.headers.get('Authorization')) throw new HttpError('unauthorized', 'Missing credentials.');
    await requireAdmin(req);
  }

  const summary = await syncStatuses({ store: new SupabaseStore(serviceClient()), provider: safollowFromEnv() });
  console.log('[reachflow-sync] done', summary);
  return json(req, summary);
}));
