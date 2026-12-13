import { assert, assertEquals, assertRejects } from 'jsr:@std/assert@1';
import { mapProviderStatus, SAFollowClient, SAFollowError } from './safollow.ts';

interface Captured {
  url: string;
  method: string;
  contentType: string | null;
  params: URLSearchParams;
}

/** fetch stub that records the request and answers with `reply`. */
function mockFetch(reply: (params: URLSearchParams) => Response | Promise<Response>) {
  const calls: Captured[] = [];
  const fetchFn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const params = new URLSearchParams(String(init?.body ?? ''));
    calls.push({
      url: String(input),
      method: init?.method ?? 'GET',
      contentType: new Headers(init?.headers).get('Content-Type'),
      params,
    });
    return await reply(params);
  }) as typeof fetch;
  return { calls, fetchFn };
}

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const silent = { error: () => {} };

function client(reply: (params: URLSearchParams) => Response | Promise<Response>, extra: { timeoutMs?: number } = {}) {
  const { calls, fetchFn } = mockFetch(reply);
  return { calls, api: new SAFollowClient({ apiKey: 'test-key', fetch: fetchFn, logger: silent, ...extra }) };
}

/* ---------- transport ---------- */

Deno.test('sends POST form-encoded requests with key and action', async () => {
  const { calls, api } = client(() => jsonResponse({ balance: '1.5', currency: 'USD' }));
  await api.balance();
  assertEquals(calls.length, 1);
  assertEquals(calls[0].url, 'https://safollow.com/api/v2');
  assertEquals(calls[0].method, 'POST');
  assertEquals(calls[0].contentType, 'application/x-www-form-urlencoded');
  assertEquals(calls[0].params.get('key'), 'test-key');
  assertEquals(calls[0].params.get('action'), 'balance');
});

Deno.test('requires an API key', () => {
  let threw = false;
  try {
    new SAFollowClient({ apiKey: '' });
  } catch {
    threw = true;
  }
  assert(threw);
});

/* ---------- 1. services ---------- */

Deno.test('services: normalises string numbers and skips malformed rows', async () => {
  const { calls, api } = client(() =>
    jsonResponse([
      { service: 1, name: 'IG Likes', type: 'Default', category: 'Instagram Likes', rate: '0.90', min: '50', max: '10000' },
      { service: '2', name: 'FB Comments', type: 'Custom Comments', category: 'Facebook', rate: 8, min: 10, max: 500, refill: true },
      { service: 3, name: 'broken', rate: 'n/a', min: 1, max: 2 },
      'junk',
    ])
  );
  const services = await api.services();
  assertEquals(calls[0].params.get('action'), 'services');
  assertEquals(services.length, 2);
  assertEquals(services[0], {
    service: 1,
    name: 'IG Likes',
    type: 'Default',
    category: 'Instagram Likes',
    rate: 0.9,
    min: 50,
    max: 10000,
    refill: undefined,
    dripfeed: undefined,
  });
  assertEquals(services[1].service, 2);
  assertEquals(services[1].refill, true);
});

Deno.test('services: non-array payload is a parse error', async () => {
  const { api } = client(() => jsonResponse({ foo: 'bar' }));
  const error = await assertRejects(() => api.services(), SAFollowError);
  assertEquals(error.kind, 'parse');
});

/* ---------- 2. add ---------- */

Deno.test('add: sends url (not link) and order_refference (double f)', async () => {
  const { calls, api } = client(() => jsonResponse({ order: 23501 }));
  const result = await api.add({
    service: 1,
    url: 'https://instagram.com/p/abc',
    quantity: 500,
    orderReference: '6c3e673d-5e40-4601-aebe-975d61bd6f92',
  });
  assertEquals(result, { order: 23501 });
  const p = calls[0].params;
  assertEquals(p.get('action'), 'add');
  assertEquals(p.get('service'), '1');
  assertEquals(p.get('url'), 'https://instagram.com/p/abc');
  assertEquals(p.get('link'), null);
  assertEquals(p.get('quantity'), '500');
  assertEquals(p.get('order_refference'), '6c3e673d-5e40-4601-aebe-975d61bd6f92');
  assertEquals(p.get('order_reference'), null);
  assertEquals(p.has('runs'), false);
  assertEquals(p.has('interval'), false);
  assertEquals(p.has('comments'), false);
});

Deno.test('add: sends drip-feed runs and interval', async () => {
  const { calls, api } = client(() => jsonResponse({ order: '77' }));
  const result = await api.add({ service: 5, url: 'https://tiktok.com/@a/video/1', quantity: 200, runs: 5, interval: 60 });
  assertEquals(result.order, 77);
  assertEquals(calls[0].params.get('runs'), '5');
  assertEquals(calls[0].params.get('interval'), '60');
});

Deno.test('add: comments are newline-encoded', async () => {
  const { calls, api } = client(() => jsonResponse({ order: 1 }));
  await api.add({ service: 9, url: 'https://facebook.com/p/1', quantity: 3, comments: ['Great!', '  Love it ', '', 'Wow'] });
  assertEquals(calls[0].params.get('comments'), 'Great!\nLove it\nWow');

  await api.add({ service: 9, url: 'https://facebook.com/p/1', quantity: 2, comments: 'One\r\nTwo' });
  assertEquals(calls[1].params.get('comments'), 'One\nTwo');
  // Form encoding turns the newline into %0A on the wire.
  assert(calls[1].params.toString().includes('comments=One%0ATwo'));
});

Deno.test('add: { error } response throws a provider error with the raw payload', async () => {
  const { api } = client(() => jsonResponse({ error: 'Not enough funds on balance' }));
  const error = await assertRejects(() => api.add({ service: 1, url: 'https://x.com/a', quantity: 10 }), SAFollowError);
  assertEquals(error.kind, 'provider');
  assertEquals(error.action, 'add');
  assertEquals(error.message, 'Not enough funds on balance');
  assertEquals(error.raw, { error: 'Not enough funds on balance' });
  assertEquals(error.ambiguous, false);
});

Deno.test('add: response without an order ID is a parse error', async () => {
  const { api } = client(() => jsonResponse({ status: 'ok' }));
  const error = await assertRejects(() => api.add({ service: 1, url: 'https://x.com/a', quantity: 10 }), SAFollowError);
  assertEquals(error.kind, 'parse');
});

Deno.test('add: rejects bad arguments before calling the provider', async () => {
  const { calls, api } = client(() => jsonResponse({ order: 1 }));
  await assertRejects(() => api.add({ service: 1, url: 'https://x.com/a', quantity: 0 }), SAFollowError);
  await assertRejects(() => api.add({ service: 1, url: '', quantity: 10 }), SAFollowError);
  await assertRejects(() => api.add({ service: 1, url: 'https://x.com/a', quantity: 10, runs: 3 }), SAFollowError);
  assertEquals(calls.length, 0);
});

/* ---------- 3. status (single) ---------- */

Deno.test('status: single order', async () => {
  const { calls, api } = client(() =>
    jsonResponse({ charge: '0.27819', start_count: '3572', status: 'Partial', remains: '157', currency: 'USD' })
  );
  const status = await api.status(23501);
  assertEquals(calls[0].params.get('action'), 'status');
  assertEquals(calls[0].params.get('order'), '23501');
  assertEquals(status, { charge: 0.27819, start_count: 3572, status: 'Partial', remains: 157, currency: 'USD' });
});

Deno.test('status: { error } for an unknown order', async () => {
  const { api } = client(() => jsonResponse({ error: 'Incorrect order ID' }));
  const error = await assertRejects(() => api.status(1), SAFollowError);
  assertEquals(error.kind, 'provider');
});

/* ---------- 4. status (batch) ---------- */

Deno.test('statusBatch: comma-separated orders and per-order errors', async () => {
  const { calls, api } = client(() =>
    jsonResponse({
      '1': { charge: '0.27819', start_count: '3572', status: 'Partial', remains: '157', currency: 'USD' },
      '10': { error: 'Incorrect order ID' },
      '100': { charge: '1.44219', start_count: '234', status: 'In progress', remains: '10', currency: 'USD' },
    })
  );
  const result = await api.statusBatch([1, 10, 100]);
  assertEquals(calls[0].params.get('orders'), '1,10,100');
  assertEquals(calls[0].params.get('order'), null);
  assertEquals(result['10'], { error: 'Incorrect order ID' });
  assertEquals((result['100'] as { status: string }).status, 'In progress');
  assertEquals((result['1'] as { remains: number }).remains, 157);
});

Deno.test('statusBatch: refuses more than 100 IDs and skips empty lists', async () => {
  const { calls, api } = client(() => jsonResponse({}));
  const ids = Array.from({ length: 101 }, (_, i) => i + 1);
  const error = await assertRejects(() => api.statusBatch(ids), SAFollowError);
  assertEquals(error.kind, 'invalid_request');
  assertEquals(await api.statusBatch([]), {});
  assertEquals(calls.length, 0);
});

/* ---------- 5. refill ---------- */

Deno.test('refill: returns the refill ID', async () => {
  const { calls, api } = client(() => jsonResponse({ refill: '1' }));
  assertEquals(await api.refill(23501), { refill: 1 });
  assertEquals(calls[0].params.get('action'), 'refill');
  assertEquals(calls[0].params.get('order'), '23501');
});

Deno.test('refill: provider refusal', async () => {
  const { api } = client(() => jsonResponse({ error: 'Refill is not available for this order' }));
  const error = await assertRejects(() => api.refill(5), SAFollowError);
  assertEquals(error.kind, 'provider');
});

/* ---------- 6. refill_status ---------- */

Deno.test('refillStatus: returns status', async () => {
  const { calls, api } = client(() => jsonResponse({ status: 'Completed' }));
  assertEquals(await api.refillStatus(1), { status: 'Completed' });
  assertEquals(calls[0].params.get('action'), 'refill_status');
  assertEquals(calls[0].params.get('refill'), '1');
});

Deno.test('refillStatus: unexpected payload', async () => {
  const { api } = client(() => jsonResponse({}));
  const error = await assertRejects(() => api.refillStatus(1), SAFollowError);
  assertEquals(error.kind, 'parse');
});

/* ---------- 7. balance ---------- */

Deno.test('balance: parses balance and currency', async () => {
  const { api } = client(() => jsonResponse({ balance: '100.84292', currency: 'USD' }));
  assertEquals(await api.balance(), { balance: 100.84292, currency: 'USD' });
});

Deno.test('balance: invalid key error', async () => {
  const { api } = client(() => jsonResponse({ error: 'Invalid API key' }));
  const error = await assertRejects(() => api.balance(), SAFollowError);
  assertEquals(error.message, 'Invalid API key');
});

/* ---------- transport errors ---------- */

Deno.test('HTTP 500 is an http error with the raw body', async () => {
  const { api } = client(() => new Response('<html>Bad gateway</html>', { status: 502 }));
  const error = await assertRejects(() => api.balance(), SAFollowError);
  assertEquals(error.kind, 'http');
  assertEquals(error.httpStatus, 502);
  assertEquals(error.raw, '<html>Bad gateway</html>');
});

Deno.test('non-JSON 200 body is a parse error', async () => {
  const { api } = client(() => new Response('maintenance', { status: 200 }));
  const error = await assertRejects(() => api.services(), SAFollowError);
  assertEquals(error.kind, 'parse');
});

Deno.test('network failure is a network error (ambiguous)', async () => {
  const { api } = client(() => {
    throw new TypeError('connection reset');
  });
  const error = await assertRejects(() => api.add({ service: 1, url: 'https://x.com/a', quantity: 10 }), SAFollowError);
  assertEquals(error.kind, 'network');
  assertEquals(error.ambiguous, true);
});

Deno.test('timeout aborts the request (ambiguous)', async () => {
  const hanging = ((_input: RequestInfo | URL, init?: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
    })) as typeof fetch;
  const api = new SAFollowClient({ apiKey: 'k', fetch: hanging, timeoutMs: 20, logger: silent });
  const error = await assertRejects(() => api.add({ service: 1, url: 'https://x.com/a', quantity: 10 }), SAFollowError);
  assertEquals(error.kind, 'timeout');
  assertEquals(error.ambiguous, true);
});

Deno.test('logs raw provider error payloads server-side', async () => {
  const logged: unknown[] = [];
  const { fetchFn } = mockFetch(() => jsonResponse({ error: 'Link duplicate' }));
  const api = new SAFollowClient({ apiKey: 'k', fetch: fetchFn, logger: { error: (_m, d) => logged.push(d) } });
  await assertRejects(() => api.add({ service: 1, url: 'https://x.com/a', quantity: 10 }));
  assertEquals(logged, [{ action: 'add', raw: { error: 'Link duplicate' } }]);
});

/* ---------- status mapping ---------- */

Deno.test('mapProviderStatus', () => {
  assertEquals(mapProviderStatus('Pending'), 'Pending');
  assertEquals(mapProviderStatus('In progress'), 'In progress');
  assertEquals(mapProviderStatus('in_progress'), 'In progress');
  assertEquals(mapProviderStatus('Processing'), 'Processing');
  assertEquals(mapProviderStatus('Partial'), 'Partial');
  assertEquals(mapProviderStatus('Completed'), 'Completed');
  assertEquals(mapProviderStatus('Cancelled'), 'Canceled');
  assertEquals(mapProviderStatus('Canceled'), 'Canceled');
  assertEquals(mapProviderStatus('???'), null);
});
