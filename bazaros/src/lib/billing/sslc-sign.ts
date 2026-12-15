import { createHash, timingSafeEqual } from "node:crypto";

const md5 = (s: string) => createHash("md5").update(s, "utf8").digest("hex");

/**
 * SSLCommerz IPN / return signature: md5 of "k=v&…" over the fields named in verify_key plus
 * store_passwd = md5(store password), sorted by key. Proves the POST came from SSLCommerz with our
 * store password. (A VALID payment is still re-checked with the validation API before we trust it.)
 */
export function sslcSignatureValid(fields: Record<string, string>, storePassword: string): boolean {
  const sign = fields.verify_sign;
  const keys = fields.verify_key;
  if (!sign || !keys) return false;
  const data: Record<string, string> = {};
  for (const k of keys.split(",")) {
    if (!k) continue;
    data[k] = fields[k] ?? "";
  }
  data.store_passwd = md5(storePassword);
  const str = Object.keys(data)
    .sort()
    .map((k) => `${k}=${data[k]}`)
    .join("&");
  const want = Buffer.from(md5(str), "utf8");
  const got = Buffer.from(sign.toLowerCase(), "utf8");
  return want.length === got.length && timingSafeEqual(want, got);
}

/** Builds verify_sign / verify_key for a field set (used by tests and the local mock gateway). */
export function sslcSign(fields: Record<string, string>, storePassword: string): { verify_sign: string; verify_key: string } {
  const keys = Object.keys(fields).filter((k) => k !== "verify_sign" && k !== "verify_key");
  const data: Record<string, string> = { ...Object.fromEntries(keys.map((k) => [k, fields[k] ?? ""])), store_passwd: md5(storePassword) };
  const str = Object.keys(data).sort().map((k) => `${k}=${data[k]}`).join("&");
  return { verify_sign: md5(str), verify_key: keys.join(",") };
}

/** Exact decimal comparison of two money strings ("999", "999.00", "999.0"), no floats. */
export function sameAmount(a: string | null | undefined, b: string | null | undefined): boolean {
  const norm = (v: string | null | undefined) => {
    if (!v || !/^\d+(\.\d+)?$/.test(v.trim())) return null;
    const [i, f = ""] = v.trim().split(".") as [string, string?];
    if (f.length > 2 && /[1-9]/.test(f.slice(2))) return null; // more than poisha precision
    return `${BigInt(i)}.${(f + "00").slice(0, 2)}`;
  };
  const x = norm(a);
  return x !== null && x === norm(b);
}
