import "server-only";

export type Provider = "bkash" | "sslcommerz" | "rupantorpay";

export interface BkashConfig {
  baseUrl: string;
  appKey: string;
  appSecret: string;
  username: string;
  password: string;
}

export interface SslcConfig {
  baseUrl: string;
  storeId: string;
  storePassword: string;
}

export interface RupantorpayConfig {
  baseUrl: string;
  apiKey: string;
}

const env = (name: string) => process.env[name]?.trim() || undefined;

/** bKash Tokenized Checkout settings, or null when not configured. Defaults to the sandbox URL. */
export function bkashConfig(): BkashConfig | null {
  const appKey = env("BKASH_APP_KEY");
  const appSecret = env("BKASH_APP_SECRET");
  const username = env("BKASH_USERNAME");
  const password = env("BKASH_PASSWORD");
  if (!appKey || !appSecret || !username || !password) return null;
  const baseUrl = (env("BKASH_BASE_URL") ?? "https://tokenized.sandbox.bka.sh/v1.2.0-beta").replace(/\/+$/, "");
  return { baseUrl, appKey, appSecret, username, password };
}

/** SSLCommerz settings, or null when not configured. Sandbox unless SSLCOMMERZ_IS_SANDBOX=false. */
export function sslcConfig(): SslcConfig | null {
  const storeId = env("SSLCOMMERZ_STORE_ID");
  const storePassword = env("SSLCOMMERZ_STORE_PASSWORD");
  if (!storeId || !storePassword) return null;
  const sandbox = env("SSLCOMMERZ_IS_SANDBOX") !== "false";
  const baseUrl = (env("SSLCOMMERZ_BASE_URL") ?? (sandbox ? "https://sandbox.sslcommerz.com" : "https://securepay.sslcommerz.com")).replace(/\/+$/, "");
  return { baseUrl, storeId, storePassword };
}

/** RupantorPay settings, or null when not configured. It has no documented sandbox URL. */
export function rupantorpayConfig(): RupantorpayConfig | null {
  const apiKey = env("RUPANTORPAY_API_KEY");
  if (!apiKey) return null;
  return { baseUrl: (env("RUPANTORPAY_BASE_URL") ?? "https://payment.rupantorpay.com").replace(/\/+$/, ""), apiKey };
}

export function configuredProviders(): Provider[] {
  return [
    ...(rupantorpayConfig() ? (["rupantorpay"] as const) : []),
    ...(bkashConfig() ? (["bkash"] as const) : []),
    ...(sslcConfig() ? (["sslcommerz"] as const) : []),
  ];
}

/** Admin + webhooks need the service-role key too. */
export function billingReady(): boolean {
  return Boolean(env("SUPABASE_SERVICE_ROLE_KEY")) && configuredProviders().length > 0;
}

/** fetch with a timeout; gateways must never hang a request. */
export async function fetchWithTimeout(url: string, init: RequestInit, ms = 20_000): Promise<Response> {
  return fetch(url, { ...init, signal: AbortSignal.timeout(ms), cache: "no-store" });
}
