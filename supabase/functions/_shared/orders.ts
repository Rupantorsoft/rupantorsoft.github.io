/**
 * ReachFlow order lifecycle: place, sync status (with auto refunds), refill.
 * Dependencies are injected so every path can be unit tested.
 */

import { HttpError } from './http.ts';
import { partialRefundBdt } from './pricing.ts';
import { mapProviderStatus, SAFOLLOW_BATCH_LIMIT, type SAFollowClient, SAFollowError } from './safollow.ts';
import { InsufficientFundsError, isRefillOpen, type OrderPatch, type ReachflowStore } from './store.ts';
import type { OrderRow, PlaceOrderRequest, PublicOrder } from './types.ts';
import { validateOrder } from './validation.ts';

type Provider = Pick<SAFollowClient, 'add' | 'statusBatch' | 'refill' | 'refillStatus'>;

export interface Deps {
  store: ReachflowStore;
  provider: Provider;
  now?: () => Date;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function toPublicOrder(o: OrderRow): PublicOrder {
  return {
    id: o.id,
    service_id: o.service_id,
    target_url: o.target_url,
    quantity: o.quantity,
    total_quantity: o.total_quantity,
    comments_payload: o.comments_payload,
    drip_runs: o.drip_runs,
    drip_interval_mins: o.drip_interval_mins,
    sell_total_bdt: Number(o.sell_total_bdt),
    refunded_bdt: Number(o.refunded_bdt),
    start_count: o.start_count,
    remains: o.remains,
    status: o.status,
    refill_status: o.refill_status,
    refill_requested_at: o.refill_requested_at,
    created_at: o.created_at,
    updated_at: o.updated_at,
  };
}

function errorText(error: unknown): string {
  if (error instanceof SAFollowError) return `${error.kind}: ${error.message}`.slice(0, 1000);
  return String(error instanceof Error ? error.message : error).slice(0, 1000);
}

/* ------------------------------------------------------------------ */
/* Place order                                                         */
/* ------------------------------------------------------------------ */

export interface PlaceOrderResult {
  ok: boolean;
  order: OrderRow;
  balance: number;
}

/**
 * 1. validate  2. create Pending order + debit wallet (one transaction)
 * 3. send to provider with our UUID as order_refference
 * 4a. success: store provider order ID
 * 4b. provider error / network / timeout: refund in full and mark Failed
 */
export async function placeOrder(deps: Deps, userId: string, body: Partial<PlaceOrderRequest>): Promise<PlaceOrderResult> {
  const { store, provider } = deps;

  if (typeof body.service_id !== 'string' || !UUID.test(body.service_id)) {
    throw new HttpError('bad_request', 'Choose a service.');
  }
  const service = await store.getService(body.service_id);
  if (!service || !service.is_active) throw new HttpError('service_unavailable', 'This service is not available right now.');

  const v = validateOrder(body, service);
  // The page sends the total it showed; never charge more than that.
  if (typeof body.expected_total_bdt === 'number' && v.totalBdt > body.expected_total_bdt + 0.005) {
    throw new HttpError('price_changed', 'The price of this service has changed. Check the new total and order again.');
  }

  let orderId: string;
  try {
    orderId = await store.createOrder({
      userId,
      serviceId: service.id,
      targetUrl: v.targetUrl,
      quantity: v.quantity,
      totalQuantity: v.totalQuantity,
      comments: v.comments,
      runs: v.runs,
      interval: v.interval,
      totalBdt: v.totalBdt,
    });
  } catch (error) {
    if (error instanceof InsufficientFundsError) {
      throw new HttpError('insufficient_funds', 'Your wallet balance is too low for this order. Top up and try again.');
    }
    throw error;
  }

  let providerOrderId: number;
  try {
    ({ order: providerOrderId } = await provider.add({
      service: service.provider_service_id,
      url: v.targetUrl,
      quantity: v.quantity,
      comments: v.comments ?? undefined,
      orderReference: orderId,
      runs: v.runs ?? undefined,
      interval: v.interval ?? undefined,
    }));
  } catch (error) {
    console.error('[reachflow-order] fulfilment failed', { orderId, error: errorText(error), raw: (error as SAFollowError)?.raw });
    // Refund first: if it fails, the order stays Pending without a provider ID
    // and the sync job's orphan cleanup retries the refund.
    await store.refundOrder(orderId, v.totalBdt, 'order_refund', 'Order could not be started; refunded in full');
    await store.updateOrder(orderId, { status: 'Failed', provider_error: errorText(error) });
    const order = await store.getOrder(orderId);
    return { ok: false, order: order!, balance: await store.getBalance(userId) };
  }

  // The provider has the order now: never refund from here on, even if saving the ID fails.
  try {
    await saveProviderOrderId(store, orderId, providerOrderId);
  } catch (error) {
    console.error('[reachflow-order] could not save provider order ID', { orderId, providerOrderId, error: errorText(error) });
    // `provider_error` keeps the orphan cleanup from refunding an order that is being delivered.
    await store.updateOrder(orderId, { provider_error: `unsaved provider order ID: ${providerOrderId}` }).catch(() => {});
  }

  const order = await store.getOrder(orderId);
  return { ok: true, order: order!, balance: await store.getBalance(userId) };
}

async function saveProviderOrderId(store: ReachflowStore, orderId: string, providerOrderId: number): Promise<void> {
  for (let attempt = 1;; attempt++) {
    try {
      return await store.updateOrder(orderId, { provider_order_id: providerOrderId });
    } catch (error) {
      if (attempt === 3) throw error;
      await new Promise((resolve) => setTimeout(resolve, 200 * attempt));
    }
  }
}

/* ------------------------------------------------------------------ */
/* Status sync                                                         */
/* ------------------------------------------------------------------ */

export interface SyncSummary {
  checked: number;
  updated: number;
  refunds: number;
  refunded_bdt: number;
  orphans_failed: number;
  refills_checked: number;
  errors: number;
}

export interface SyncOptions {
  /** Max active orders per run (processed in batches of 100). */
  maxOrders?: number;
  /** Pending orders with no provider ID older than this are failed + refunded. */
  orphanAfterMins?: number;
  maxRefills?: number;
}

export async function syncStatuses(deps: Deps, options: SyncOptions = {}): Promise<SyncSummary> {
  const { store, provider } = deps;
  const now = deps.now ?? (() => new Date());
  const summary: SyncSummary = { checked: 0, updated: 0, refunds: 0, refunded_bdt: 0, orphans_failed: 0, refills_checked: 0, errors: 0 };

  const orders = await store.listActiveOrders(options.maxOrders ?? 1000);
  for (let i = 0; i < orders.length; i += SAFOLLOW_BATCH_LIMIT) {
    const chunk = orders.slice(i, i + SAFOLLOW_BATCH_LIMIT);
    let statuses;
    try {
      statuses = await provider.statusBatch(chunk.map((o) => Number(o.provider_order_id)));
    } catch (error) {
      console.error('[reachflow-sync] batch status failed', { error: errorText(error), raw: (error as SAFollowError)?.raw });
      summary.errors += chunk.length;
      continue;
    }

    for (const order of chunk) {
      summary.checked++;
      const entry = statuses[String(order.provider_order_id)];
      const syncedAt = now().toISOString();
      if (!entry || 'error' in entry) {
        if (entry) console.error('[reachflow-sync] provider rejected order', { orderId: order.id, raw: entry });
        summary.errors++;
        await store.updateOrder(order.id, { last_synced_at: syncedAt }).catch(() => {});
        continue;
      }

      try {
        const remains = entry.remains === null ? order.remains : Math.max(0, Math.trunc(entry.remains));
        let status = mapProviderStatus(entry.status) ?? order.status;
        if (status === 'Partial' && entry.remains === null) {
          // Partial is final, so closing the order now would skip the refund. Wait for the count.
          console.error('[reachflow-sync] partial order without remains', { orderId: order.id });
          summary.errors++;
          status = order.status;
        }

        // Refund first: if the status update below fails, the next run retries
        // and the refund RPC is idempotent.
        if (status === 'Canceled') {
          const amount = await store.refundOrder(order.id, Number(order.sell_total_bdt), 'order_refund', 'Order canceled; refunded in full');
          if (amount > 0) {
            summary.refunds++;
            summary.refunded_bdt += amount;
          }
        } else if (status === 'Partial' && remains !== null && remains > 0) {
          const amount = await store.refundOrder(
            order.id,
            partialRefundBdt(remains, order.total_quantity, Number(order.sell_total_bdt)),
            'partial_refund',
            `Partially delivered; refunded ${remains.toLocaleString('en-US')} undelivered`,
          );
          if (amount > 0) {
            summary.refunds++;
            summary.refunded_bdt += amount;
          }
        }

        const patch: OrderPatch = {
          status,
          remains,
          start_count: entry.start_count === null ? order.start_count : Math.trunc(entry.start_count),
          provider_charge_usd: entry.charge ?? order.provider_charge_usd,
          last_synced_at: syncedAt,
        };
        await store.updateOrder(order.id, patch);
        if (status !== order.status || remains !== order.remains) summary.updated++;
      } catch (error) {
        console.error('[reachflow-sync] order update failed', { orderId: order.id, error: errorText(error) });
        summary.errors++;
      }
    }
  }

  // Orders whose provider call never finished (e.g. the function was killed
  // between the debit and the provider call): fail and refund them.
  const cutoff = new Date(now().getTime() - (options.orphanAfterMins ?? 15) * 60_000);
  for (const order of await store.listOrphanedOrders(cutoff, 100)) {
    try {
      await store.refundOrder(order.id, Number(order.sell_total_bdt), 'order_refund', 'Order could not be started; refunded in full');
      await store.updateOrder(order.id, { status: 'Failed', provider_error: 'orphaned: no provider order ID' });
      summary.orphans_failed++;
    } catch (error) {
      console.error('[reachflow-sync] orphan cleanup failed', { orderId: order.id, error: errorText(error) });
      summary.errors++;
    }
  }

  for (const order of await store.listOpenRefills(options.maxRefills ?? 50)) {
    try {
      const { status } = await provider.refillStatus(Number(order.refill_id));
      summary.refills_checked++;
      if (status !== order.refill_status) await store.updateOrder(order.id, { refill_status: status });
    } catch (error) {
      console.error('[reachflow-sync] refill status failed', { orderId: order.id, error: errorText(error) });
      summary.errors++;
    }
  }

  summary.refunded_bdt = Math.round(summary.refunded_bdt * 100) / 100;
  return summary;
}

/* ------------------------------------------------------------------ */
/* Refill                                                              */
/* ------------------------------------------------------------------ */

async function ownedOrder(store: ReachflowStore, userId: string, orderId: unknown): Promise<OrderRow> {
  if (typeof orderId !== 'string' || !UUID.test(orderId)) throw new HttpError('bad_request', 'Choose an order.');
  const order = await store.getOrder(orderId);
  // Same answer for "not yours" and "does not exist".
  if (!order || order.user_id !== userId) throw new HttpError('not_found', 'Order not found.');
  return order;
}

export async function requestRefill(deps: Deps, userId: string, orderId: unknown): Promise<OrderRow> {
  const { store, provider } = deps;
  const now = deps.now ?? (() => new Date());
  const order = await ownedOrder(store, userId, orderId);
  const service = await store.getService(order.service_id);
  if (!service?.supports_refill) throw new HttpError('refill_not_supported', 'This service does not include refills.');
  if (order.status !== 'Completed' || !order.provider_order_id) {
    throw new HttpError('refill_not_eligible', 'Refills are available once an order is completed.');
  }
  if (order.refill_id && isRefillOpen(order.refill_status)) {
    throw new HttpError('refill_not_eligible', 'A refill for this order is already in progress.');
  }
  if (order.refill_requested_at && now().getTime() - new Date(order.refill_requested_at).getTime() < 24 * 3600_000) {
    throw new HttpError('refill_not_eligible', 'You can request one refill per order every 24 hours.');
  }

  let refill: number;
  try {
    ({ refill } = await provider.refill(Number(order.provider_order_id)));
  } catch (error) {
    console.error('[reachflow-refill] refill failed', { orderId: order.id, error: errorText(error), raw: (error as SAFollowError)?.raw });
    if (error instanceof SAFollowError && error.kind === 'provider') {
      throw new HttpError('refill_not_eligible', 'This order is not eligible for a refill yet.');
    }
    throw new HttpError('fulfilment_failed', 'We could not request a refill right now. Please try again later.');
  }

  await store.updateOrder(order.id, { refill_id: refill, refill_status: 'Pending', refill_requested_at: now().toISOString() });
  return (await store.getOrder(order.id))!;
}

export async function checkRefill(deps: Deps, userId: string, orderId: unknown): Promise<OrderRow> {
  const { store, provider } = deps;
  const order = await ownedOrder(store, userId, orderId);
  if (!order.refill_id) throw new HttpError('refill_not_eligible', 'No refill has been requested for this order.');
  try {
    const { status } = await provider.refillStatus(Number(order.refill_id));
    if (status !== order.refill_status) await store.updateOrder(order.id, { refill_status: status });
  } catch (error) {
    console.error('[reachflow-refill] refill status failed', { orderId: order.id, error: errorText(error) });
    throw new HttpError('fulfilment_failed', 'Could not check the refill right now.');
  }
  return (await store.getOrder(order.id))!;
}
