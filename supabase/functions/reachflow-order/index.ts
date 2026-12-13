/**
 * POST /functions/v1/reachflow-order
 * Body: PlaceOrderRequest. Auth: the customer's Supabase access token.
 *
 * Debits the wallet, sends the order to fulfilment and returns the order.
 * If fulfilment fails the order is marked Failed and refunded in full.
 */

import { errorResponse, handler, json, readJson } from '../_shared/http.ts';
import { placeOrder, toPublicOrder } from '../_shared/orders.ts';
import { safollowFromEnv } from '../_shared/safollow.ts';
import { SupabaseStore } from '../_shared/store.ts';
import { requireUser, serviceClient } from '../_shared/supabase.ts';
import type { PlaceOrderRequest, PlaceOrderResponse } from '../_shared/types.ts';

Deno.serve(handler('reachflow-order', async (req) => {
  const user = await requireUser(req);
  const body = await readJson<PlaceOrderRequest>(req);
  const result = await placeOrder({ store: new SupabaseStore(serviceClient()), provider: safollowFromEnv() }, user.id, body);

  if (!result.ok) {
    return errorResponse(
      req,
      'fulfilment_failed',
      'We could not start this order, so the full amount is back in your wallet. Please try again in a few minutes.',
    );
  }
  const response: PlaceOrderResponse = { order: toPublicOrder(result.order), balance_bdt: result.balance };
  return json(req, response, 201);
}));
