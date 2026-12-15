import "server-only";

import { type BkashConfig, fetchWithTimeout } from "./config";

/**
 * bKash Tokenized Checkout (v1.2.0-beta): grant token → create payment → customer pays at bkashURL →
 * bKash redirects the browser to our callback → we EXECUTE the payment server-side (and fall back to
 * QUERY if execute fails). Only what execute/query return is trusted; the callback's query string is not.
 */

export interface BkashCreated {
  paymentID: string;
  bkashURL: string;
}

export interface BkashTransaction {
  paymentID: string;
  trxID: string | null;
  transactionStatus: string; // "Completed" | "Initiated" | "Cancelled" | "Failed" | …
  amount: string | null;
  currency: string | null;
  merchantInvoiceNumber: string | null;
  statusCode: string | null;
  statusMessage: string | null;
}

let tokenCache: { key: string; token: string; expiresAt: number } | null = null;

async function call(cfg: BkashConfig, path: string, body: unknown, headers: Record<string, string>) {
  const res = await fetchWithTimeout(`${cfg.baseUrl}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json", ...headers },
    body: JSON.stringify(body),
  });
  const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!res.ok || !json) throw new Error(`bKash ${path} failed: HTTP ${res.status}`);
  return json;
}

const s = (v: unknown) => (typeof v === "string" && v !== "" ? v : typeof v === "number" ? String(v) : null);

export async function grantToken(cfg: BkashConfig): Promise<string> {
  const key = `${cfg.baseUrl}|${cfg.appKey}`;
  if (tokenCache && tokenCache.key === key && tokenCache.expiresAt > Date.now() + 60_000) return tokenCache.token;
  const json = await call(cfg, "/tokenized/checkout/token/grant",
    { app_key: cfg.appKey, app_secret: cfg.appSecret },
    { username: cfg.username, password: cfg.password });
  const token = s(json.id_token);
  if (!token) throw new Error(`bKash token grant failed: ${s(json.statusMessage) ?? s(json.errorMessage) ?? "no token"}`);
  const ttl = Number(json.expires_in ?? 3600);
  tokenCache = { key, token, expiresAt: Date.now() + (Number.isFinite(ttl) ? ttl : 3600) * 1000 };
  return token;
}

async function authed(cfg: BkashConfig, path: string, body: unknown) {
  const token = await grantToken(cfg);
  return call(cfg, path, body, { Authorization: token, "X-App-Key": cfg.appKey });
}

export async function createPayment(
  cfg: BkashConfig,
  p: { amount: string; invoice: string; payerReference: string; callbackURL: string },
): Promise<BkashCreated> {
  const json = await authed(cfg, "/tokenized/checkout/create", {
    mode: "0011",
    payerReference: p.payerReference,
    callbackURL: p.callbackURL,
    amount: p.amount,
    currency: "BDT",
    intent: "sale",
    merchantInvoiceNumber: p.invoice,
  });
  const paymentID = s(json.paymentID);
  const bkashURL = s(json.bkashURL);
  if (s(json.statusCode) !== "0000" || !paymentID || !bkashURL) {
    throw new Error(`bKash create failed: ${s(json.statusMessage) ?? s(json.errorMessage) ?? "unknown"}`);
  }
  return { paymentID, bkashURL };
}

function toTransaction(json: Record<string, unknown>, paymentID: string): BkashTransaction {
  return {
    paymentID: s(json.paymentID) ?? paymentID,
    trxID: s(json.trxID),
    transactionStatus: s(json.transactionStatus) ?? "Unknown",
    amount: s(json.amount),
    currency: s(json.currency),
    merchantInvoiceNumber: s(json.merchantInvoiceNumber),
    statusCode: s(json.statusCode),
    statusMessage: s(json.statusMessage) ?? s(json.errorMessage),
  };
}

export async function executePayment(cfg: BkashConfig, paymentID: string): Promise<BkashTransaction> {
  return toTransaction(await authed(cfg, "/tokenized/checkout/execute", { paymentID }), paymentID);
}

export async function queryPayment(cfg: BkashConfig, paymentID: string): Promise<BkashTransaction> {
  return toTransaction(await authed(cfg, "/tokenized/checkout/payment/status", { paymentID }), paymentID);
}

export function isCompleted(t: BkashTransaction): boolean {
  return t.transactionStatus === "Completed" && !!t.trxID;
}

/** Test hook: forget the cached token. */
export function resetBkashTokenCache() {
  tokenCache = null;
}
