import { assert, assertEquals, assertRejects, assertThrows } from 'jsr:@std/assert@1';
import { detectCategory, detectPlatform, planCatalogSync, repriceAll } from './catalog.ts';
import { HttpError } from './http.ts';
import { checkRefill, placeOrder, requestRefill, syncStatuses } from './orders.ts';
import { applyMarginPolicy, describeSchedule, marginPct, partialRefundBdt, priceOrder, sellRateFor } from './pricing.ts';
import { type ProviderBatchStatus, SAFollowError } from './safollow.ts';
import { InsufficientFundsError, type NewOrder, type OrderPatch, type ReachflowStore } from './store.ts';
import type { OrderRow, ServiceRow, SettingsRow } from './types.ts';
import { validateOrder, validateTargetUrl, ValidationError } from './validation.ts';

const USER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const SERVICE_ID = '33333333-3333-4333-8333-333333333333';

const silenceConsole = () => {
  const original = console.error;
  console.error = () => {};
  return () => (console.error = original);
};

function service(overrides: Partial<ServiceRow> = {}): ServiceRow {
  return {
    id: SERVICE_ID,
    provider_service_id: 101,
    provider_name: 'Instagram Likes [Real]',
    provider_category: 'Instagram Likes',
    provider_type: 'Default',
    display_name: 'Instagram Likes',
    description: null,
    platform: 'instagram',
    category_label: 'Likes',
    service_type: 'Default',
    provider_rate_usd: 0.5,
    sell_rate_bdt: 100,
    min_qty: 10,
    max_qty: 10000,
    supports_dripfeed: true,
    supports_refill: true,
    is_active: true,
    sort_order: 1,
    paused_for_margin: false,
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
    ...overrides,
  };
}

const SETTINGS: SettingsRow = {
  id: true,
  usd_to_bdt: 125,
  markup_pct: 60,
  min_margin_pct: 20,
  margin_policy: 'reprice',
  low_balance_usd: 20,
  updated_at: '2026-12-01T00:00:00Z',
};

/** In-memory store that mirrors the SQL functions' rules. */
class FakeStore implements ReachflowStore {
  services = new Map<string, ServiceRow>();
  orders = new Map<string, OrderRow>();
  balances = new Map<string, number>();
  ledger: { user: string; type: string; amount: number; key: string }[] = [];
  seq = 0;

  constructor() {
    this.services.set(SERVICE_ID, service());
    this.balances.set(USER, 1000);
  }

  getService(id: string) {
    return Promise.resolve(this.services.get(id) ?? null);
  }

  createOrder(o: NewOrder) {
    const balance = this.balances.get(o.userId) ?? 0;
    if (balance < o.totalBdt) return Promise.reject(new InsufficientFundsError());
    const id = `00000000-0000-4000-8000-${String(++this.seq).padStart(12, '0')}`;
    this.balances.set(o.userId, Math.round((balance - o.totalBdt) * 100) / 100);
    this.ledger.push({ user: o.userId, type: 'order_debit', amount: -o.totalBdt, key: `order_debit:${id}` });
    this.orders.set(id, {
      id,
      user_id: o.userId,
      service_id: o.serviceId,
      provider_order_id: null,
      target_url: o.targetUrl,
      quantity: o.quantity,
      total_quantity: o.totalQuantity,
      comments_payload: o.comments,
      drip_runs: o.runs,
      drip_interval_mins: o.interval,
      sell_total_bdt: o.totalBdt,
      refunded_bdt: 0,
      provider_charge_usd: null,
      provider_error: null,
      start_count: null,
      remains: null,
      status: 'Pending',
      refill_id: null,
      refill_status: null,
      refill_requested_at: null,
      last_synced_at: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    return Promise.resolve(id);
  }

  getOrder(id: string) {
    const o = this.orders.get(id);
    return Promise.resolve(o ? { ...o } : null);
  }

  updateOrder(id: string, patch: OrderPatch) {
    const o = this.orders.get(id)!;
    this.orders.set(id, { ...o, ...patch });
    return Promise.resolve();
  }

  refundOrder(id: string, amount: number, type: 'order_refund' | 'partial_refund') {
    const o = this.orders.get(id)!;
    const key = `${type}:${id}`;
    const capped = Math.round(Math.min(amount, o.sell_total_bdt - o.refunded_bdt) * 100) / 100;
    if (capped <= 0 || this.ledger.some((l) => l.key === key)) return Promise.resolve(0);
    this.ledger.push({ user: o.user_id, type, amount: capped, key });
    this.balances.set(o.user_id, Math.round(((this.balances.get(o.user_id) ?? 0) + capped) * 100) / 100);
    o.refunded_bdt = Math.round((o.refunded_bdt + capped) * 100) / 100;
    return Promise.resolve(capped);
  }

  getBalance(userId: string) {
    return Promise.resolve(this.balances.get(userId) ?? 0);
  }

  listActiveOrders(limit: number) {
    return Promise.resolve(
      [...this.orders.values()]
        .filter((o) => ['Pending', 'Processing', 'In progress'].includes(o.status) && o.provider_order_id !== null)
        .slice(0, limit),
    );
  }

  listOrphanedOrders(olderThan: Date, limit: number) {
    return Promise.resolve(
      [...this.orders.values()]
        .filter((o) => o.status === 'Pending' && o.provider_order_id === null && o.provider_error === null && new Date(o.created_at) < olderThan)
        .slice(0, limit),
    );
  }

  listOpenRefills(limit: number) {
    return Promise.resolve(
      [...this.orders.values()].filter((o) => o.refill_id !== null && o.refill_status !== 'Completed').slice(0, limit),
    );
  }

  getSettings() {
    return Promise.resolve(SETTINGS);
  }
}

function fakeProvider(overrides: Partial<Record<'add' | 'statusBatch' | 'refill' | 'refillStatus', unknown>> = {}) {
  const calls: Record<string, unknown[]> = { add: [], statusBatch: [], refill: [], refillStatus: [] };
  let nextOrder = 9000;
  const provider = {
    add: (params: unknown) => {
      calls.add.push(params);
      return overrides.add ? (overrides.add as (p: unknown) => Promise<{ order: number }>)(params) : Promise.resolve({ order: ++nextOrder });
    },
    statusBatch: (orders: number[]) => {
      calls.statusBatch.push(orders);
      return (overrides.statusBatch as (o: number[]) => Promise<ProviderBatchStatus>)(orders);
    },
    refill: (order: number) => {
      calls.refill.push(order);
      return overrides.refill ? (overrides.refill as (o: number) => Promise<{ refill: number }>)(order) : Promise.resolve({ refill: 55 });
    },
    refillStatus: (refill: number) => {
      calls.refillStatus.push(refill);
      return overrides.refillStatus
        ? (overrides.refillStatus as (r: number) => Promise<{ status: string }>)(refill)
        : Promise.resolve({ status: 'Completed' });
    },
  };
  return { provider, calls };
}

/* ------------------------------------------------------------------ */
/* Pricing                                                             */
/* ------------------------------------------------------------------ */

Deno.test('pricing: sell rate, margin, order total, partial refund', () => {
  assertEquals(sellRateFor(0.5, 125, 60), 100);
  assertEquals(marginPct(100, 0.5, 125), 60);
  assertEquals(priceOrder(200, 5, 100), { totalQuantity: 1000, totalBdt: 100 });
  assertEquals(priceOrder(150, 1, 33.33), { totalQuantity: 150, totalBdt: 5 });
  assertEquals(partialRefundBdt(250, 1000, 100), 25);
  assertEquals(partialRefundBdt(0, 1000, 100), 0);
  assertEquals(partialRefundBdt(5000, 1000, 100), 100);
});

Deno.test('pricing: plain-English Natural Flow schedule', () => {
  assertEquals(describeSchedule(200, 5, 60, 'likes'), '200 likes every 60 mins for 5 hours');
  assertEquals(describeSchedule(1000, 3, 10, 'views'), '1,000 views every 10 mins for 30 mins');
  assertEquals(describeSchedule(50, 24, 60, 'followers'), '50 followers every 60 mins for 1 day');
});

Deno.test('margin policy: keep, reprice, pause, resume', () => {
  const base = { provider_rate_usd: 0.5, sell_rate_bdt: 100, is_active: true, paused_for_margin: false };
  // Small rise: margin 100 / (0.6*125=75) = 33% >= 20% floor
  assertEquals(applyMarginPolicy(base, 0.6, SETTINGS).action, 'none');
  // Big rise: cost 0.8*125 = 100 -> margin 0% < 20%
  const repriced = applyMarginPolicy(base, 0.8, SETTINGS);
  assertEquals(repriced.action, 'repriced');
  assertEquals(repriced.sell_rate_bdt, 160);
  assert(repriced.is_active);
  const paused = applyMarginPolicy(base, 0.8, { ...SETTINGS, margin_policy: 'pause' });
  assertEquals(paused, { sell_rate_bdt: 100, is_active: false, paused_for_margin: true, action: 'paused' });
  // Price drops back: a service we paused comes back.
  const resumed = applyMarginPolicy({ ...base, is_active: false, paused_for_margin: true }, 0.5, SETTINGS);
  assertEquals(resumed.action, 'resumed');
  assert(resumed.is_active);
  // A service an admin turned off stays off.
  assertEquals(applyMarginPolicy({ ...base, is_active: false }, 0.5, SETTINGS).is_active, false);
});

/* ------------------------------------------------------------------ */
/* Validation                                                          */
/* ------------------------------------------------------------------ */

Deno.test('validateTargetUrl: platform hosts and normalisation', () => {
  assertEquals(validateTargetUrl('instagram.com/p/abc', 'instagram'), 'https://instagram.com/p/abc');
  assertEquals(validateTargetUrl('https://www.youtube.com/watch?v=1', 'youtube'), 'https://www.youtube.com/watch?v=1');
  assertEquals(validateTargetUrl('https://youtu.be/xyz', 'youtube'), 'https://youtu.be/xyz');
  assertEquals(validateTargetUrl('https://t.me/channel', 'telegram'), 'https://t.me/channel');
  assertThrows(() => validateTargetUrl('https://evil-instagram.com/p', 'instagram'), ValidationError);
  assertThrows(() => validateTargetUrl('https://facebook.com/p', 'instagram'), ValidationError);
  assertThrows(() => validateTargetUrl('javascript:alert(1)', 'x'), ValidationError);
  assertThrows(() => validateTargetUrl('', 'x'), ValidationError);
  assertThrows(() => validateTargetUrl('https://user:pw@x.com/a', 'x'), ValidationError);
});

Deno.test('validateOrder: quantity range and drip-feed rules', () => {
  const s = service();
  const ok = validateOrder({ target_url: 'https://instagram.com/p/1', quantity: 200, runs: 5, interval: 60 }, s);
  assertEquals(ok.totalQuantity, 1000);
  assertEquals(ok.totalBdt, 100);
  assertEquals(ok.runs, 5);

  const code = (fn: () => unknown) => {
    try {
      fn();
    } catch (e) {
      return (e as ValidationError).code;
    }
    return null;
  };
  assertEquals(code(() => validateOrder({ target_url: 'https://instagram.com/p/1', quantity: 5 }, s)), 'quantity_out_of_range');
  assertEquals(code(() => validateOrder({ target_url: 'https://instagram.com/p/1', quantity: 20000 }, s)), 'quantity_out_of_range');
  assertEquals(code(() => validateOrder({ target_url: 'https://instagram.com/p/1', quantity: 100, runs: 3, interval: 4 }, s)), 'invalid_drip_feed');
  assertEquals(code(() => validateOrder({ target_url: 'https://instagram.com/p/1', quantity: 100, runs: 3 }, s)), 'invalid_drip_feed');
  assertEquals(
    code(() => validateOrder({ target_url: 'https://instagram.com/p/1', quantity: 100, runs: 3, interval: 10 }, { ...s, supports_dripfeed: false })),
    'invalid_drip_feed',
  );
  assertEquals(code(() => validateOrder({ target_url: 'https://instagram.com/p/1', quantity: 100 }, { ...s, is_active: false })), 'service_unavailable');
  // runs = 1 means a single delivery
  assertEquals(validateOrder({ target_url: 'https://instagram.com/p/1', quantity: 100, runs: 1 }, s).runs, null);
});

Deno.test('validateOrder: custom comments set the quantity', () => {
  const s = service({ service_type: 'Custom Comments', min_qty: 1, max_qty: 100 });
  const v = validateOrder({ target_url: 'https://instagram.com/p/1', quantity: 999, comments: 'Nice!\r\n\r\nGreat post\n  ' }, s);
  assertEquals(v.quantity, 2);
  assertEquals(v.comments, 'Nice!\nGreat post');
  assertThrows(() => validateOrder({ target_url: 'https://instagram.com/p/1', comments: '  ' }, s), ValidationError);
});

/* ------------------------------------------------------------------ */
/* Place order                                                         */
/* ------------------------------------------------------------------ */

Deno.test('placeOrder: debits, sends our UUID as the reference and stores the provider ID', async () => {
  const store = new FakeStore();
  const { provider, calls } = fakeProvider();
  const result = await placeOrder({ store, provider }, USER, {
    service_id: SERVICE_ID,
    target_url: 'https://instagram.com/p/1',
    quantity: 200,
    runs: 5,
    interval: 60,
  });
  assert(result.ok);
  assertEquals(result.balance, 900);
  assertEquals(result.order.provider_order_id, 9001);
  assertEquals(result.order.status, 'Pending');
  assertEquals(calls.add[0], {
    service: 101,
    url: 'https://instagram.com/p/1',
    quantity: 200,
    comments: undefined,
    orderReference: result.order.id,
    runs: 5,
    interval: 60,
  });
});

Deno.test('placeOrder: insufficient funds creates nothing', async () => {
  const store = new FakeStore();
  store.balances.set(USER, 5);
  const { provider, calls } = fakeProvider();
  const error = await assertRejects(
    () => placeOrder({ store, provider }, USER, { service_id: SERVICE_ID, target_url: 'https://instagram.com/p/1', quantity: 1000 }),
    HttpError,
  );
  assertEquals(error.code, 'insufficient_funds');
  assertEquals(store.orders.size, 0);
  assertEquals(calls.add.length, 0);
});

for (const [label, failure] of [
  ['provider error', new SAFollowError('provider', 'add', 'Not enough funds on balance', { raw: { error: 'x' } })],
  ['timeout', new SAFollowError('timeout', 'add', 'timeout')],
  ['network', new SAFollowError('network', 'add', 'reset')],
] as const) {
  Deno.test(`placeOrder: ${label} marks Failed and refunds in full`, async () => {
    const restore = silenceConsole();
    try {
      const store = new FakeStore();
      const { provider } = fakeProvider({ add: () => Promise.reject(failure) });
      const result = await placeOrder({ store, provider }, USER, {
        service_id: SERVICE_ID,
        target_url: 'https://instagram.com/p/1',
        quantity: 500,
      });
      assertEquals(result.ok, false);
      assertEquals(result.order.status, 'Failed');
      assertEquals(result.order.refunded_bdt, 50);
      assertEquals(result.balance, 1000);
      assertEquals(store.ledger.map((l) => l.type), ['order_debit', 'order_refund']);
    } finally {
      restore();
    }
  });
}

Deno.test('placeOrder: a failed refund is retried by the orphan cleanup', async () => {
  const restore = silenceConsole();
  try {
    const store = new FakeStore();
    const refund = store.refundOrder.bind(store);
    store.refundOrder = () => Promise.reject(new Error('db down'));
    const { provider } = fakeProvider({ add: () => Promise.reject(new SAFollowError('provider', 'add', 'no')) });
    await assertRejects(() => placeOrder({ store, provider }, USER, { service_id: SERVICE_ID, target_url: 'https://instagram.com/p/1', quantity: 500 }));
    assertEquals(store.balances.get(USER), 950);

    store.refundOrder = refund;
    const later = () => new Date(Date.now() + 3600_000);
    assertEquals((await syncStatuses({ store, provider, now: later })).orphans_failed, 1);
    assertEquals(store.balances.get(USER), 1000);
  } finally {
    restore();
  }
});

Deno.test('placeOrder: an order the provider accepted is never refunded as an orphan', async () => {
  const restore = silenceConsole();
  try {
    const store = new FakeStore();
    const update = store.updateOrder.bind(store);
    store.updateOrder = (id, patch) => patch.provider_order_id ? Promise.reject(new Error('db down')) : update(id, patch);
    const { provider } = fakeProvider();
    const result = await placeOrder({ store, provider }, USER, { service_id: SERVICE_ID, target_url: 'https://instagram.com/p/1', quantity: 500 });
    assert(result.ok);
    assertEquals(result.order.provider_error, 'unsaved provider order ID: 9001');
    const later = () => new Date(Date.now() + 3600_000);
    assertEquals((await syncStatuses({ store, provider, now: later })).orphans_failed, 0);
    assertEquals(store.balances.get(USER), 950);
  } finally {
    restore();
  }
});

Deno.test('placeOrder: refuses to charge more than the total the customer saw', async () => {
  const store = new FakeStore();
  const { provider, calls } = fakeProvider();
  const order = (expected_total_bdt: number) =>
    placeOrder({ store, provider }, USER, { service_id: SERVICE_ID, target_url: 'https://instagram.com/p/1', quantity: 500, expected_total_bdt });
  assertEquals((await assertRejects(() => order(40), HttpError)).code, 'price_changed');
  assertEquals(calls.add.length, 0);
  assert((await order(50)).ok);
});

Deno.test('placeOrder: unknown or inactive service', async () => {
  const store = new FakeStore();
  const { provider } = fakeProvider();
  await assertRejects(() => placeOrder({ store, provider }, USER, { service_id: 'nope', target_url: 'x', quantity: 1 }), HttpError);
  store.services.set(SERVICE_ID, service({ is_active: false }));
  const error = await assertRejects(
    () => placeOrder({ store, provider }, USER, { service_id: SERVICE_ID, target_url: 'https://instagram.com/p/1', quantity: 100 }),
    HttpError,
  );
  assertEquals(error.code, 'service_unavailable');
});

/* ------------------------------------------------------------------ */
/* Status sync                                                         */
/* ------------------------------------------------------------------ */

async function storeWithOrders(count: number) {
  const store = new FakeStore();
  store.balances.set(USER, 1_000_000);
  const { provider } = fakeProvider();
  for (let i = 0; i < count; i++) {
    await placeOrder({ store, provider }, USER, { service_id: SERVICE_ID, target_url: 'https://instagram.com/p/1', quantity: 1000 });
  }
  return store;
}

Deno.test('sync: batches of 100, updates progress, refunds canceled and partial once', async () => {
  const store = await storeWithOrders(205);
  const ids = [...store.orders.values()].map((o) => o.provider_order_id!);
  const canceled = ids[0];
  const partial = ids[1];
  const { provider, calls } = fakeProvider({
    statusBatch: (orders: number[]) =>
      Promise.resolve(Object.fromEntries(orders.map((id) => [
        String(id),
        id === canceled
          ? { charge: 0, start_count: 10, status: 'Canceled', remains: 1000, currency: 'USD' }
          : id === partial
          ? { charge: 0.4, start_count: 10, status: 'Partial', remains: 250, currency: 'USD' }
          : { charge: 0.5, start_count: 10, status: 'In progress', remains: 400, currency: 'USD' },
      ]))),
  });

  const summary = await syncStatuses({ store, provider });
  assertEquals(calls.statusBatch.map((b) => (b as number[]).length), [100, 100, 5]);
  assertEquals(summary.checked, 205);
  assertEquals(summary.refunds, 2);
  assertEquals(summary.refunded_bdt, 125); // 100 (canceled) + 25 (250 of 1000 undelivered)

  const byProvider = (id: number) => [...store.orders.values()].find((o) => o.provider_order_id === id)!;
  assertEquals(byProvider(canceled).status, 'Canceled');
  assertEquals(byProvider(canceled).refunded_bdt, 100);
  assertEquals(byProvider(partial).status, 'Partial');
  assertEquals(byProvider(partial).refunded_bdt, 25);
  assertEquals(byProvider(ids[2]).remains, 400);
  assertEquals(byProvider(ids[2]).provider_charge_usd, 0.5);

  // Running the refunds again is a no-op (idempotent).
  assertEquals(await store.refundOrder(byProvider(partial).id, 25, 'partial_refund'), 0);
  assertEquals(await store.refundOrder(byProvider(canceled).id, 100, 'order_refund'), 0);
});

Deno.test('sync: a Partial order without a remaining count stays open until it can be refunded', async () => {
  const restore = silenceConsole();
  try {
    const store = await storeWithOrders(1);
    const id = [...store.orders.keys()][0];
    let remains: number | null = null;
    const { provider } = fakeProvider({
      statusBatch: (orders: number[]) =>
        Promise.resolve({ [String(orders[0])]: { charge: 0.4, start_count: 10, status: 'Partial', remains, currency: 'USD' } }),
    });
    assertEquals((await syncStatuses({ store, provider })).refunds, 0);
    assertEquals(store.orders.get(id)!.status, 'Pending');
    remains = 250;
    assertEquals((await syncStatuses({ store, provider })).refunded_bdt, 25);
    assertEquals(store.orders.get(id)!.status, 'Partial');
  } finally {
    restore();
  }
});

Deno.test('sync: per-order provider errors and a failed batch do not stop the run', async () => {
  const restore = silenceConsole();
  try {
    const store = await storeWithOrders(150);
    let call = 0;
    const { provider } = fakeProvider({
      statusBatch: (orders: number[]) => {
        call++;
        if (call === 1) return Promise.reject(new SAFollowError('timeout', 'status', 'timeout'));
        return Promise.resolve(Object.fromEntries(orders.map((id) => [String(id), { error: 'Incorrect order ID' }])));
      },
    });
    const summary = await syncStatuses({ store, provider });
    assertEquals(summary.errors, 150);
    assertEquals(summary.refunds, 0);
  } finally {
    restore();
  }
});

Deno.test('sync: orphaned Pending orders are failed and refunded', async () => {
  const store = new FakeStore();
  const id = await store.createOrder({
    userId: USER,
    serviceId: SERVICE_ID,
    targetUrl: 'https://instagram.com/p/1',
    quantity: 100,
    totalQuantity: 100,
    comments: null,
    runs: null,
    interval: null,
    totalBdt: 10,
  });
  store.orders.get(id)!.created_at = new Date(Date.now() - 60 * 60_000).toISOString();
  const { provider } = fakeProvider({ statusBatch: () => Promise.resolve({}) });
  const summary = await syncStatuses({ store, provider });
  assertEquals(summary.orphans_failed, 1);
  assertEquals(store.orders.get(id)!.status, 'Failed');
  assertEquals(store.balances.get(USER), 1000);
});

/* ------------------------------------------------------------------ */
/* Refill                                                              */
/* ------------------------------------------------------------------ */

Deno.test('refill: ownership, eligibility, request and status', async () => {
  const store = await storeWithOrders(1);
  const order = [...store.orders.values()][0];
  const { provider, calls } = fakeProvider({ refillStatus: () => Promise.resolve({ status: 'In progress' }) });
  const deps = { store, provider };

  // Not completed yet
  assertEquals((await assertRejects(() => requestRefill(deps, USER, order.id), HttpError)).code, 'refill_not_eligible');
  // Someone else's order looks like it does not exist
  await store.updateOrder(order.id, { status: 'Completed' });
  assertEquals((await assertRejects(() => requestRefill(deps, OTHER, order.id), HttpError)).code, 'not_found');

  const refilled = await requestRefill(deps, USER, order.id);
  assertEquals(refilled.refill_id, 55);
  assertEquals(refilled.refill_status, 'Pending');
  assertEquals(calls.refill, [order.provider_order_id]);

  // Second request while one is open
  assertEquals((await assertRejects(() => requestRefill(deps, USER, order.id), HttpError)).code, 'refill_not_eligible');

  const checked = await checkRefill(deps, USER, order.id);
  assertEquals(checked.refill_status, 'In progress');
});

Deno.test('refill: services without refill are refused', async () => {
  const store = await storeWithOrders(1);
  const order = [...store.orders.values()][0];
  await store.updateOrder(order.id, { status: 'Completed' });
  store.services.set(SERVICE_ID, service({ supports_refill: false }));
  const { provider } = fakeProvider();
  assertEquals((await assertRejects(() => requestRefill({ store, provider }, USER, order.id), HttpError)).code, 'refill_not_supported');
});

/* ------------------------------------------------------------------ */
/* Catalog sync                                                        */
/* ------------------------------------------------------------------ */

Deno.test('catalog: detection helpers', () => {
  assertEquals(detectPlatform({ name: 'Instagram Followers [Real]', category: 'Instagram' }), 'instagram');
  assertEquals(detectPlatform({ name: 'TikTok Views', category: 'TikTok' }), 'tiktok');
  assertEquals(detectPlatform({ name: 'Twitter Retweets', category: 'Twitter' }), 'x');
  assertEquals(detectPlatform({ name: 'Spotify Plays', category: 'Spotify' }), null);
  assertEquals(detectCategory({ name: 'YouTube Subscribers', category: 'YouTube' }), 'Followers');
  assertEquals(detectCategory({ name: 'Facebook Post Reactions', category: 'Facebook' }), 'Likes');
});

Deno.test('catalog: inserts new services inactive, updates cost, protects margin, deactivates missing', () => {
  const existing = [
    service(),
    service({ id: 'gone', provider_service_id: 999, is_active: true }),
  ];
  const plan = planCatalogSync(
    [
      { service: 101, name: 'Instagram Likes [Real]', type: 'Default', category: 'Instagram Likes', rate: 0.8, min: 10, max: 5000 },
      { service: 202, name: 'TikTok Views', type: 'Default', category: 'TikTok', rate: 0.01, min: 100, max: 1e6 },
      { service: 303, name: 'Spotify Plays', type: 'Default', category: 'Spotify', rate: 1, min: 1, max: 10 },
      { service: 404, name: 'Instagram Poll Votes', type: 'Poll', category: 'Instagram', rate: 1, min: 1, max: 10 },
    ],
    existing,
    SETTINGS,
  );
  assertEquals(plan.summary.inserted, 1);
  assertEquals(plan.summary.updated, 1);
  assertEquals(plan.summary.repriced, 1);
  assertEquals(plan.deactivate, ['gone']);

  const updated = plan.upserts.find((u) => u.provider_service_id === 101)!;
  assertEquals(updated.provider_rate_usd, 0.8);
  assertEquals(updated.max_qty, 5000);
  assertEquals(updated.sell_rate_bdt, 160);
  assertEquals(updated.display_name, 'Instagram Likes'); // curated name kept

  const inserted = plan.upserts.find((u) => u.provider_service_id === 202)!;
  assertEquals(inserted.is_active, false);
  assertEquals(inserted.platform, 'tiktok');
  assertEquals(inserted.category_label, 'Views');
  assertEquals(inserted.sell_rate_bdt, 2);
});

Deno.test('catalog: duplicate services and huge limits do not break the upsert', () => {
  const row = { service: 7, name: 'TikTok Views', type: 'Default', category: 'TikTok', rate: 0.01, min: 0, max: 1e10 };
  const plan = planCatalogSync([row, row], [], SETTINGS);
  assertEquals(plan.upserts.length, 1);
  assertEquals([plan.upserts[0].min_qty, plan.upserts[0].max_qty], [1, 2_147_483_647]);
});

Deno.test('catalog: repriceAll returns only the prices that change', () => {
  assertEquals(repriceAll([service(), service({ id: 'b', sell_rate_bdt: 90 })], SETTINGS), [{ id: 'b', sell_rate_bdt: 100 }]);
});
