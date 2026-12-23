/**
 * RupantorPay client (https://rupantorpay.com/developers/docs), server only.
 *
 * Its redirects and webhooks are not signed, so they are only hints: a payment
 * counts after verify() says COMPLETED for our own reference. The documentation
 * disagrees with itself on some names (metadata / meta_data, transactionId /
 * transaction_id), so both spellings are read. BazarOS has its own copy of this
 * in bazaros/src/lib/billing.
 */

export interface GatewayPayment {
  /** COMPLETED | PENDING | ERROR, or UNKNOWN when the answer has no usable status. */
  status: string;
  transactionId: string | null;
  /** The wallet's own id (bKash TrxID, ...). */
  trxId: string | null;
  amount: string | null;
  currency: string | null;
  method: string | null;
  /** Our own references, sent when the checkout was created. */
  product: string | null;
  paymentId: string | null;
}

export interface CheckoutRequest {
  paymentId: string;
  amount: string;
  name: string;
  email: string;
  successUrl: string;
  cancelUrl: string;
  webhookUrl: string;
}

export interface Gateway {
  createCheckout(request: CheckoutRequest): Promise<string>;
  verify(transactionId: string): Promise<GatewayPayment>;
}

const text = (v: unknown) => (typeof v === 'string' && v.trim() !== '' ? v.trim() : typeof v === 'number' ? String(v) : null);

function asObject(value: unknown): Record<string, unknown> | null {
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

export function parsePayment(json: Record<string, unknown>): GatewayPayment {
  const meta = asObject(json.metadata) ?? asObject(json.meta_data) ?? {};
  return {
    status: text(json.status)?.toUpperCase() ?? 'UNKNOWN',
    transactionId: text(json.transaction_id),
    trxId: text(json.trx_id),
    amount: text(json.amount)?.replace(/,/g, '') ?? null,
    currency: text(json.currency)?.toUpperCase() ?? null,
    method: text(json.payment_method),
    product: text(meta.product),
    paymentId: text(meta.payment_id),
  };
}

/** The transaction id in a redirect's query string or a webhook body, when it has a sane shape. */
export function findTransactionId(...sources: Record<string, unknown>[]): string | null {
  for (const source of sources) {
    for (const key of ['transactionId', 'transaction_id', 'transactionID', 'transactionid']) {
      const id = text(source[key]);
      if (id && /^[A-Za-z0-9_-]{4,100}$/.test(id)) return id;
    }
  }
  return null;
}

/** Null when RUPANTORPAY_API_KEY is not set: online top-up is then not offered. */
export function rupantorpayFromEnv(siteHost: string): Gateway | null {
  const apiKey = Deno.env.get('RUPANTORPAY_API_KEY')?.trim();
  if (!apiKey) return null;
  const baseUrl = (Deno.env.get('RUPANTORPAY_BASE_URL')?.trim() || 'https://payment.rupantorpay.com').replace(/\/+$/, '');
  return rupantorpay(baseUrl, apiKey, siteHost);
}

export function rupantorpay(baseUrl: string, apiKey: string, siteHost: string): Gateway {
  async function call(path: string, body: unknown): Promise<Record<string, unknown>> {
    const response = await fetch(`${baseUrl}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-API-KEY': apiKey, 'X-CLIENT': siteHost },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
    const json = asObject(await response.json().catch(() => null));
    if (!response.ok || !json) throw new Error(`RupantorPay ${path} failed: HTTP ${response.status}`);
    return json;
  }

  return {
    async createCheckout(r) {
      const metadata = { product: 'reachflow', payment_id: r.paymentId };
      const json = await call('/api/payment/checkout', {
        fullname: r.name,
        email: r.email,
        amount: r.amount,
        success_url: r.successUrl,
        cancel_url: r.cancelUrl,
        webhook_url: r.webhookUrl,
        metadata,
        meta_data: metadata,
      });
      const url = text(json.payment_url);
      if (!url || !/^https?:\/\//.test(url)) throw new Error(`RupantorPay checkout failed: ${text(json.message) ?? 'no payment_url'}`);
      return url;
    },
    async verify(transactionId) {
      return parsePayment(await call('/api/payment/verify-payment', { transaction_id: transactionId }));
    },
  };
}
