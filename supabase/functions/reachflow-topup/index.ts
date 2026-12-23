/**
 * /functions/v1/reachflow-topup: pay for wallet balance through RupantorPay.
 *
 *   POST /                              the customer's browser, with their Supabase access token. Body:
 *                                         { action: 'start', amount_bdt }  -> { url } of the payment page
 *                                         { action: 'check' }              -> { available, paid, waiting }
 *   GET  /return/<id>/success|cancel    RupantorPay sends the customer back here; answers with a redirect to the wallet
 *   POST /notify/<id>                   RupantorPay's webhook
 *
 * The last two are unsigned, so they only name a transaction. settleTopup()
 * asks RupantorPay about it before any balance is added.
 */

import { HttpError, handler, json, readJson } from '../_shared/http.ts';
import { findTransactionId, rupantorpayFromEnv } from '../_shared/rupantorpay.ts';
import { requireUser, serviceClient } from '../_shared/supabase.ts';
import { recheckTopups, settleTopup, startTopup, SupabaseTopupStore, type TopupDeps } from '../_shared/topup.ts';

const SITE = 'https://rupantorsoft.com';
const UUID = '([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})';
const RETURN_PATH = new RegExp(`/return/${UUID}/(success|cancel)/?$`, 'i');
const NOTIFY_PATH = new RegExp(`/notify/${UUID}/?$`, 'i');

function deps(): TopupDeps | null {
  const gateway = rupantorpayFromEnv(new URL(SITE).host);
  return gateway && { gateway, store: new SupabaseTopupStore(serviceClient()) };
}

async function customerReturn(url: URL, id: string, result: string): Promise<Response> {
  let outcome: string = result === 'cancel' ? 'canceled' : 'pending';
  try {
    const d = deps();
    const status = d && await settleTopup(d, id, findTransactionId(Object.fromEntries(url.searchParams)));
    if (status === 'paid' || status === 'review') outcome = status;
  } catch (error) {
    console.error('[reachflow-topup] return failed', id, error);
  }
  return new Response(null, { status: 303, headers: { Location: `${SITE}/saas/reachflow/wallet/?topup=${outcome}`, 'Cache-Control': 'no-store' } });
}

async function notify(req: Request, url: URL, id: string): Promise<Response> {
  // The format is not documented, so accept JSON, a form or the query string.
  const raw = req.method === 'POST' ? (await req.text()).slice(0, 20_000) : '';
  let body: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed === 'object' && parsed !== null) body = parsed as Record<string, unknown>;
  } catch {
    body = Object.fromEntries(new URLSearchParams(raw));
  }
  const transactionId = findTransactionId(body, Object.fromEntries(url.searchParams));
  if (!transactionId) {
    console.error('[reachflow-topup] webhook without a transaction id; fields:', Object.keys(body).slice(0, 20).join(','));
    return Response.json({ ok: false }, { status: 400 });
  }
  try {
    const d = deps();
    const status = d && await settleTopup(d, id, transactionId);
    // Anything but a final answer is an error status, so that RupantorPay may try again.
    return Response.json({ ok: status === 'paid' || status === 'review' }, { status: status === 'paid' || status === 'review' ? 200 : 503 });
  } catch (error) {
    console.error('[reachflow-topup] webhook failed', id, error);
    return Response.json({ ok: false }, { status: 500 });
  }
}

const customer = handler('reachflow-topup', async (req) => {
  const user = await requireUser(req);
  const body = await readJson<{ action: string; amount_bdt: number }>(req);
  const d = deps();
  if (body.action === 'check') {
    return json(req, d ? { available: true, ...await recheckTopups(d, user.id) } : { available: false, paid: 0, waiting: 0 });
  }
  if (body.action !== 'start') throw new HttpError('bad_request', 'Unknown action.');
  if (!d) throw new HttpError('service_unavailable', 'Online payment is not available right now.');
  const functionUrl = `${Deno.env.get('SUPABASE_URL')}/functions/v1/reachflow-topup`;
  return json(req, { url: await startTopup(d, user, body.amount_bdt, functionUrl) }, 201);
});

Deno.serve((req) => {
  const url = new URL(req.url);
  const back = req.method === 'GET' && url.pathname.match(RETURN_PATH);
  if (back) return customerReturn(url, back[1], back[2]);
  const hook = (req.method === 'POST' || req.method === 'GET') && url.pathname.match(NOTIFY_PATH);
  if (hook) return notify(req, url, hook[1]);
  return customer(req);
});
