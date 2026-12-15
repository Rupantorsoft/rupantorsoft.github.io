import "server-only";

import { fetchWithTimeout, type SslcConfig } from "./config";

/**
 * SSLCommerz hosted checkout: init session → customer pays on GatewayPageURL → SSLCommerz POSTs the
 * IPN (server) and the browser return (success/fail/cancel URLs). A payment is only trusted after the
 * validation API confirms val_id → status VALID/VALIDATED with our tran_id, amount and currency.
 */

export interface SslcSession {
  sessionkey: string;
  gatewayUrl: string;
}

export interface SslcValidation {
  status: string; // VALID | VALIDATED | INVALID_TRANSACTION | …
  tranId: string | null;
  valId: string | null;
  bankTranId: string | null;
  amount: string | null; // in the order currency (currency_amount)
  currency: string | null; // currency_type
  raw: Record<string, unknown>;
}

const s = (v: unknown) => (typeof v === "string" && v !== "" ? v : typeof v === "number" ? String(v) : null);

export async function initSession(
  cfg: SslcConfig,
  p: {
    tranId: string;
    amount: string;
    productName: string;
    successUrl: string;
    failUrl: string;
    cancelUrl: string;
    ipnUrl: string;
    customer: { name: string; email: string; phone: string; address: string };
  },
): Promise<SslcSession> {
  const body = new URLSearchParams({
    store_id: cfg.storeId,
    store_passwd: cfg.storePassword,
    total_amount: p.amount,
    currency: "BDT",
    tran_id: p.tranId,
    success_url: p.successUrl,
    fail_url: p.failUrl,
    cancel_url: p.cancelUrl,
    ipn_url: p.ipnUrl,
    product_name: p.productName,
    product_category: "SaaS subscription",
    product_profile: "non-physical-goods",
    shipping_method: "NO",
    num_of_item: "1",
    cus_name: p.customer.name,
    cus_email: p.customer.email,
    cus_phone: p.customer.phone,
    cus_add1: p.customer.address,
    cus_city: "Dhaka",
    cus_country: "Bangladesh",
    value_a: p.tranId,
  });
  const res = await fetchWithTimeout(`${cfg.baseUrl}/gwprocess/v4/api.php`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body,
  });
  const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  const sessionkey = s(json?.sessionkey);
  const gatewayUrl = s(json?.GatewayPageURL);
  if (!res.ok || s(json?.status) !== "SUCCESS" || !sessionkey || !gatewayUrl) {
    throw new Error(`SSLCommerz init failed: ${s(json?.failedreason) ?? `HTTP ${res.status}`}`);
  }
  return { sessionkey, gatewayUrl };
}

export async function validate(cfg: SslcConfig, valId: string): Promise<SslcValidation> {
  const q = new URLSearchParams({ val_id: valId, store_id: cfg.storeId, store_passwd: cfg.storePassword, format: "json", v: "1" });
  const res = await fetchWithTimeout(`${cfg.baseUrl}/validator/api/validationserverAPI.php?${q}`, {
    method: "GET",
    headers: { Accept: "application/json" },
  });
  const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!res.ok || !json) throw new Error(`SSLCommerz validation failed: HTTP ${res.status}`);
  return {
    status: s(json.status) ?? "UNKNOWN",
    tranId: s(json.tran_id),
    valId: s(json.val_id) ?? valId,
    bankTranId: s(json.bank_tran_id),
    amount: s(json.currency_amount) ?? s(json.amount),
    currency: s(json.currency_type) ?? s(json.currency),
    raw: json,
  };
}

export function isValidPayment(v: SslcValidation): boolean {
  return v.status === "VALID" || v.status === "VALIDATED";
}
