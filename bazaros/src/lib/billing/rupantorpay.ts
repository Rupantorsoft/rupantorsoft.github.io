import "server-only";

import { fetchWithTimeout, type RupantorpayConfig } from "./config";
import { parsePayment, type RupantorpayPayment } from "./rupantorpay-parse";

/**
 * RupantorPay hosted checkout: create → customer pays at payment_url → the browser returns to our success /
 * cancel URL with a transactionId, and a webhook may arrive too. Neither is signed, so a payment is only
 * trusted after verify-payment confirms it (settle.ts). https://rupantorpay.com/developers/docs
 */

async function call(cfg: RupantorpayConfig, path: string, body: unknown, headers: Record<string, string> = {}) {
  const res = await fetchWithTimeout(`${cfg.baseUrl}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json", "X-API-KEY": cfg.apiKey, ...headers },
    body: JSON.stringify(body),
  });
  const json: unknown = await res.json().catch(() => null);
  if (!res.ok || typeof json !== "object" || json === null) throw new Error(`RupantorPay ${path} failed: HTTP ${res.status}`);
  return json as Record<string, unknown>;
}

export async function createCheckout(
  cfg: RupantorpayConfig,
  p: { paymentId: string; amount: string; name: string; email: string; successUrl: string; cancelUrl: string; webhookUrl: string },
): Promise<string> {
  const metadata = { product: "bazaros", payment_id: p.paymentId };
  const json = await call(cfg, "/api/payment/checkout", {
    fullname: p.name,
    email: p.email,
    amount: p.amount,
    success_url: p.successUrl,
    cancel_url: p.cancelUrl,
    webhook_url: p.webhookUrl,
    // The field table says meta_data, the samples say metadata.
    metadata,
    meta_data: metadata,
  }, { "X-CLIENT": new URL(p.successUrl).host });
  if (typeof json.payment_url !== "string" || !json.payment_url) {
    throw new Error(`RupantorPay checkout failed: ${typeof json.message === "string" ? json.message : "no payment_url"}`);
  }
  return json.payment_url;
}

export async function verifyPayment(cfg: RupantorpayConfig, transactionId: string): Promise<RupantorpayPayment> {
  return parsePayment(await call(cfg, "/api/payment/verify-payment", { transaction_id: transactionId }));
}
