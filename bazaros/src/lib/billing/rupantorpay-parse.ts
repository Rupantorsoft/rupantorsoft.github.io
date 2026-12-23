/**
 * Reading what RupantorPay sends. Pure functions, so they are unit tested without a server.
 * Its documentation is thin and disagrees with itself (metadata / meta_data, transactionId / transaction_id),
 * so every spelling is accepted here. Anything missing reads as null, and settle.ts refuses it.
 */

export interface RupantorpayPayment {
  /** COMPLETED | PENDING | ERROR, or UNKNOWN when the answer has no usable status. */
  status: string;
  transactionId: string | null;
  /** The wallet's own id (bKash TrxID, …). */
  trxId: string | null;
  amount: string | null;
  currency: string | null;
  method: string | null;
  /** Our own references, sent when the checkout was created. */
  product: string | null;
  paymentId: string | null;
}

const s = (v: unknown) => (typeof v === "string" && v.trim() !== "" ? v.trim() : typeof v === "number" ? String(v) : null);

const asObject = (v: unknown): Record<string, unknown> | null => {
  if (typeof v === "string") {
    try {
      v = JSON.parse(v);
    } catch {
      return null;
    }
  }
  return typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
};

export function parsePayment(json: Record<string, unknown>): RupantorpayPayment {
  const meta = asObject(json.metadata) ?? asObject(json.meta_data) ?? {};
  return {
    status: s(json.status)?.toUpperCase() ?? "UNKNOWN",
    transactionId: s(json.transaction_id),
    trxId: s(json.trx_id),
    amount: s(json.amount)?.replace(/,/g, "") ?? null,
    currency: s(json.currency)?.toUpperCase() ?? null,
    method: s(json.payment_method),
    product: s(meta.product),
    paymentId: s(meta.payment_id),
  };
}

const ID_KEYS = ["transactionId", "transaction_id", "transactionID", "transactionid"];

/** The RupantorPay transaction id in a redirect's query string or a webhook body, when it has a sane shape. */
export function findTransactionId(...sources: Record<string, unknown>[]): string | null {
  for (const source of sources) {
    for (const key of ID_KEYS) {
      const id = s(source[key]);
      if (id && /^[A-Za-z0-9_-]{4,100}$/.test(id)) return id;
    }
  }
  return null;
}

/** Is this verified payment the one we created for `paymentId`? Another product's or shop's payment is not. */
export function belongsTo(p: RupantorpayPayment, transactionId: string, paymentId: string): boolean {
  return p.product === "bazaros" && p.paymentId === paymentId && (p.transactionId === null || p.transactionId === transactionId);
}
