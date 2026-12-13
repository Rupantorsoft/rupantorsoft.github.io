/**
 * POST /functions/v1/reachflow-refill
 * Body: { order_id, action?: 'request' | 'status' }. Auth: customer token.
 *
 * 'request' asks for a refill on a completed order of a refill-eligible
 * service; 'status' refreshes the refill's progress.
 */

import { handler, json, readJson } from '../_shared/http.ts';
import { checkRefill, requestRefill } from '../_shared/orders.ts';
import { safollowFromEnv } from '../_shared/safollow.ts';
import { SupabaseStore } from '../_shared/store.ts';
import { requireUser, serviceClient } from '../_shared/supabase.ts';
import type { RefillRequest, RefillResponse } from '../_shared/types.ts';

Deno.serve(handler('reachflow-refill', async (req) => {
  const user = await requireUser(req);
  const body = await readJson<RefillRequest>(req);
  const deps = { store: new SupabaseStore(serviceClient()), provider: safollowFromEnv() };
  const order = body.action === 'status'
    ? await checkRefill(deps, user.id, body.order_id)
    : await requestRefill(deps, user.id, body.order_id);

  const response: RefillResponse = {
    order_id: order.id,
    refill_status: order.refill_status,
    refill_requested_at: order.refill_requested_at,
  };
  return json(req, response);
}));
