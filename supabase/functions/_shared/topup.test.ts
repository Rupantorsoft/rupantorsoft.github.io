import { type CheckoutRequest, findTransactionId, type Gateway, type GatewayPayment, parsePayment, rupantorpay } from './rupantorpay.ts';
import { recheckTopups, settleTopup, startTopup, type TopupRow, type TopupStatus, type TopupStore } from './topup.ts';
import assert from 'node:assert/strict';

const USER = { id: 'u1', email: 'one@example.com' };
const FN = 'https://x.supabase.co/functions/v1/reachflow-topup';

class FakeStore implements TopupStore {
  rows = new Map<string, TopupRow & { user: string; amount: number }>();
  credited: string[] = [];
  countRecentPending(user: string) {
    return Promise.resolve([...this.rows.values()].filter((r) => r.user === user && r.status === 'pending').length);
  }
  create(user: string, amount: number) {
    const id = `t${this.rows.size + 1}`;
    this.rows.set(id, { id, user, amount, status: 'pending', transaction_id: null });
    return Promise.resolve(id);
  }
  get(id: string) {
    return Promise.resolve(this.rows.get(id) ?? null);
  }
  setTransactionId(id: string, tx: string | null) {
    this.rows.get(id)!.transaction_id = tx;
    return Promise.resolve();
  }
  complete(id: string, tx: string, amount: string): Promise<TopupStatus> {
    const row = this.rows.get(id)!;
    row.status = Number(amount) === row.amount ? 'paid' : 'review';
    row.transaction_id = tx;
    if (row.status === 'paid') this.credited.push(id);
    return Promise.resolve(row.status);
  }
  listPending(user: string) {
    return Promise.resolve([...this.rows.values()].filter((r) => r.user === user && r.status === 'pending' && r.transaction_id));
  }
}

class FakeGateway implements Gateway {
  requests: CheckoutRequest[] = [];
  payments: Record<string, Partial<GatewayPayment>> = {};
  createCheckout(r: CheckoutRequest) {
    this.requests.push(r);
    return Promise.resolve('https://pay.example/x');
  }
  down = false;
  verify(tx: string) {
    if (this.down) return Promise.reject(new Error('HTTP 502'));
    const base: GatewayPayment = { status: 'UNKNOWN', transactionId: null, trxId: null, amount: null, currency: null, method: null, product: null, paymentId: null };
    return Promise.resolve({ ...base, ...this.payments[tx] });
  }
}

const done = (paymentId: string, amount = '500.00'): Partial<GatewayPayment> => ({ status: 'COMPLETED', amount, currency: 'BDT', product: 'reachflow', paymentId });

async function started() {
  const d = { store: new FakeStore(), gateway: new FakeGateway() };
  await startTopup(d, USER, 500, FN);
  return d;
}

Deno.test('start: sends our own id and price, and refuses odd amounts', async () => {
  const d = await started();
  assert.equal(d.gateway.requests[0].amount, '500.00');
  assert.equal(d.gateway.requests[0].successUrl, `${FN}/return/t1/success`);
  for (const bad of [99, 50_001, 500.5, '500', NaN, null]) await assert.rejects(startTopup(d, USER, bad, FN), /between 100/);
  for (let i = 0; i < 9; i++) await startTopup(d, USER, 100, FN);
  await assert.rejects(startTopup(d, USER, 100, FN), /Too many/);
});

Deno.test('settle: credits a confirmed payment once', async () => {
  const d = await started();
  d.gateway.payments.TX1 = done('t1');
  assert.equal(await settleTopup(d, 't1', 'TX1'), 'paid');
  assert.equal(await settleTopup(d, 't1', 'TX1'), 'paid');
  assert.deepEqual(d.store.credited, ['t1']);
});

Deno.test('settle: never credits an unconfirmed, borrowed or incomplete payment', async () => {
  const d = await started();
  d.gateway.payments = {
    PEND: { ...done('t1'), status: 'PENDING' },
    OTHER: done('t2'),
    SHOP: { ...done('t1'), product: 'bazaros' },
    NOREF: { ...done('t1'), paymentId: null },
    MIXED: { ...done('t1'), transactionId: 'ELSE' },
    NOAMT: { ...done('t1'), amount: null },
    NOCUR: { ...done('t1'), currency: null },
  };
  for (const tx of [null, 'GHOST', ...Object.keys(d.gateway.payments)]) assert.equal(await settleTopup(d, 't1', tx), 'pending', String(tx));
  assert.deepEqual(d.store.credited, []);
  assert.equal(await settleTopup(d, 'nope', 'PEND'), null);
});

Deno.test('settle: a wrong amount goes to review', async () => {
  const d = await started();
  d.gateway.payments.TX1 = done('t1', '5');
  assert.equal(await settleTopup(d, 't1', 'TX1'), 'review');
  assert.deepEqual(d.store.credited, []);
});

Deno.test('recheck: a payment confirmed later is credited', async () => {
  const d = await started();
  d.gateway.payments.TX1 = { ...done('t1'), status: 'PENDING' };
  await settleTopup(d, 't1', 'TX1');
  assert.deepEqual(await recheckTopups(d, 'u1'), { paid: 0, waiting: 1 });
  d.gateway.payments.TX1 = done('t1');
  assert.deepEqual(await recheckTopups(d, 'u1'), { paid: 1, waiting: 0 });
  assert.deepEqual(await recheckTopups(d, 'u1'), { paid: 0, waiting: 0 });
});

Deno.test('recheck: a payment made while the gateway could not be asked is still credited', async () => {
  const d = await started();
  d.gateway.payments.TX1 = done('t1');
  d.gateway.down = true;
  await assert.rejects(settleTopup(d, 't1', 'TX1'), /502/);
  assert.deepEqual(await recheckTopups(d, 'u1'), { paid: 0, waiting: 1 });
  d.gateway.down = false;
  assert.deepEqual(await recheckTopups(d, 'u1'), { paid: 1, waiting: 0 });
  assert.deepEqual(d.store.credited, ['t1']);
});

Deno.test('recheck: another payment\'s id kept during an outage is dropped, not credited', async () => {
  const d = await started();
  d.gateway.payments.OTHER = done('t2');
  d.gateway.down = true;
  await assert.rejects(settleTopup(d, 't1', 'OTHER'), /502/);
  d.gateway.down = false;
  await recheckTopups(d, 'u1');
  assert.equal(d.store.rows.get('t1')!.transaction_id, null);
  assert.deepEqual(d.store.credited, []);
});

Deno.test('client: headers, both metadata spellings, error answers', async () => {
  const real = globalThis.fetch;
  const calls: { url: string; init: RequestInit }[] = [];
  let answer: unknown = { status: true, payment_url: 'https://pay.example/1' };
  globalThis.fetch = (url, init) => {
    calls.push({ url: String(url), init: init! });
    return Promise.resolve(Response.json(answer));
  };
  try {
    const g = rupantorpay('https://gw.example', 'k', 'rupantorsoft.com');
    const req = { paymentId: 't1', amount: '500.00', name: 'n', email: 'e', successUrl: 's', cancelUrl: 'c', webhookUrl: 'w' };
    assert.equal(await g.createCheckout(req), 'https://pay.example/1');
    assert.equal(calls[0].url, 'https://gw.example/api/payment/checkout');
    assert.equal((calls[0].init.headers as Record<string, string>)['X-API-KEY'], 'k');
    const body = JSON.parse(String(calls[0].init.body));
    assert.deepEqual(body.metadata, { product: 'reachflow', payment_id: 't1' });
    assert.deepEqual(body.meta_data, body.metadata);
    answer = { status: false, message: 'Invalid API key' };
    await assert.rejects(g.createCheckout(req), /Invalid API key/);
    assert.equal((await g.verify('TX1')).status, 'UNKNOWN');
  } finally {
    globalThis.fetch = real;
  }
});

Deno.test('parse: metadata as text, transaction id spellings', () => {
  assert.equal(parsePayment({ metadata: '{"product":"reachflow","payment_id":"t1"}' }).paymentId, 't1');
  assert.equal(parsePayment({ meta_data: { payment_id: 't1' } }).paymentId, 't1');
  assert.equal(findTransactionId({ transactionId: 'RP12' }), 'RP12');
  assert.equal(findTransactionId({ transaction_id: 'bad id!' }, { transactionId: 'RP12' }), 'RP12');
  assert.equal(findTransactionId({}), null);
});
