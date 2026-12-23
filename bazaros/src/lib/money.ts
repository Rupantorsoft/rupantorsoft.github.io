/**
 * Money and quantities without floating-point arithmetic.
 *
 * Postgres stores money as NUMERIC(14,2) and quantities as NUMERIC(14,3). In TypeScript we carry them
 * as INTEGERS: poisha (1/100 taka) and milli-units. NUMERIC(14,2) tops out below 10^14 poisha, which is
 * well inside Number.MAX_SAFE_INTEGER (~9 × 10^15), so integer maths on plain numbers is exact.
 *
 * Supabase/PostgREST returns NUMERIC as JSON numbers. For values of ≤ 15 significant digits, JavaScript's
 * shortest round-trip String(n) gives back exactly the decimal Postgres sent, so we convert at the
 * boundary by parsing that decimal text, never by multiplying a float.
 * When sending amounts to RPCs, send the decimal STRING from toDecimalString() (Postgres casts it exactly).
 */

declare const poishaBrand: unique symbol;
declare const milliBrand: unique symbol;
/** Integer number of poisha (৳1 = 100 poisha). */
export type Poisha = number & { readonly [poishaBrand]: true };
/** Integer number of thousandths of a unit (1 kg = 1000). */
export type Milli = number & { readonly [milliBrand]: true };

export type Lang = "en" | "bn";

const DECIMAL = /^(-)?(\d+)(?:\.(\d+))?$/;

/** Parses a decimal (string or JSON number) into an integer scaled by 10^scale. Exact; rejects extra precision. */
export function parseScaled(value: string | number, scale: number, label = "value"): number {
  const text = typeof value === "number" ? numberToPlainString(value, label) : value.trim();
  const m = DECIMAL.exec(text);
  if (!m) throw new RangeError(`Invalid ${label}: "${value}"`);
  const [, sign, int = "", frac = ""] = m;
  if (frac.length > scale && /[1-9]/.test(frac.slice(scale))) {
    throw new RangeError(`Invalid ${label}: "${value}" has more than ${scale} decimal places`);
  }
  const digits = (int + frac.slice(0, scale).padEnd(scale, "0")).replace(/^0+(?=\d)/, "");
  const n = Number(digits);
  if (!Number.isSafeInteger(n)) throw new RangeError(`Invalid ${label}: "${value}" is out of range`);
  return sign && n !== 0 ? -n : n;
}

function numberToPlainString(n: number, label: string): string {
  if (!Number.isFinite(n)) throw new RangeError(`Invalid ${label}: ${n}`);
  const s = String(n);
  if (/e/i.test(s)) throw new RangeError(`Invalid ${label}: ${n} is out of range`);
  return s;
}

/** Integer scaled by 10^scale → plain decimal text with exactly `scale` places ("-12.50"). */
export function scaledToDecimal(value: number, scale: number): string {
  if (!Number.isSafeInteger(value)) throw new RangeError(`Not an integer amount: ${value}`);
  const neg = value < 0;
  const abs = String(Math.abs(value)).padStart(scale + 1, "0");
  const int = abs.slice(0, abs.length - scale);
  const frac = abs.slice(abs.length - scale);
  return `${neg ? "-" : ""}${int}${scale > 0 ? `.${frac}` : ""}`;
}

export const toPoisha = (v: string | number): Poisha => parseScaled(v, 2, "amount") as Poisha;
export const toMilli = (v: string | number): Milli => parseScaled(v, 3, "quantity") as Milli;
/** For RPC payloads: "1234.50". */
export const toDecimalString = (p: Poisha): string => scaledToDecimal(p, 2);
export const milliToDecimalString = (q: Milli): string => scaledToDecimal(q, 3);

export const sumPoisha = (values: readonly Poisha[]): Poisha =>
  values.reduce<number>((a, b) => a + b, 0) as Poisha;

/** price × quantity, rounded half away from zero to the poisha, exactly as Postgres round(numeric, 2) does. */
export function lineTotal(unitPrice: Poisha, qty: Milli): Poisha {
  const product = unitPrice * qty; // poisha·milli, may exceed 2^53 for huge lines → use BigInt
  if (Number.isSafeInteger(product)) {
    const rem = product % 1000; // same sign as product
    const q = (product - rem) / 1000; // exact: product - rem is a multiple of 1000
    return (q + (Math.abs(rem) >= 500 ? Math.sign(product) : 0)) as Poisha;
  }
  const p = BigInt(unitPrice) * BigInt(qty);
  const abs = p < 0n ? -p : p;
  const rounded = (abs + 500n) / 1000n;
  return Number(p < 0n ? -rounded : rounded) as Poisha;
}

const BN_DIGITS = ["০", "১", "২", "৩", "৪", "৫", "৬", "৭", "৮", "৯"] as const;

/** "12,345" → "১২,৩৪৫" */
export function toBanglaDigits(text: string): string {
  return text.replace(/[0-9]/g, (d) => BN_DIGITS[Number(d)] ?? d);
}

/** South-Asian (lakh/crore) grouping: 12345678 → "1,23,45,678". */
export function groupLakh(intDigits: string): string {
  if (intDigits.length <= 3) return intDigits;
  const last3 = intDigits.slice(-3);
  const rest = intDigits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${rest},${last3}`;
}

export interface FormatOptions {
  lang?: Lang;
  /** Show "৳" (default true). */
  symbol?: boolean;
  /** "always" keeps .00; "auto" hides it for whole taka (default "always"). */
  decimals?: "always" | "auto";
}

/** "০১৭১১" → "01711". People type and scan both kinds of digits; compare and store ASCII. */
export function asciiDigits(text: string): string {
  return text.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)));
}

/** formatBDT(toPoisha("123456.5")) → "৳1,23,456.50"; with lang "bn" → "৳১,২৩,৪৫৬.৫০". */
export function formatBDT(amount: Poisha, opts: FormatOptions = {}): string {
  const { lang = "en", symbol = true, decimals = "always" } = opts;
  const [intPart = "0", frac = "00"] = scaledToDecimal(Math.abs(amount), 2).split(".");
  const showFrac = decimals === "always" || frac !== "00";
  let text = `${groupLakh(intPart)}${showFrac ? `.${frac}` : ""}`;
  if (lang === "bn") text = toBanglaDigits(text);
  return `${amount < 0 ? "-" : ""}${symbol ? "৳" : ""}${text}`;
}

/** formatQty(toMilli("2.5")) → "2.5"; trailing zeros dropped. */
export function formatQty(q: Milli, lang: Lang = "en"): string {
  const text = scaledToDecimal(q, 3).replace(/\.?0+$/, "");
  return lang === "bn" ? toBanglaDigits(text) : text;
}

/**
 * What a cashier types into an amount box → poisha, or null if it isn't a valid amount.
 * Accepts Bangla digits, thousands separators and an optional ৳: "১,২০০.৫০", "৳ 1200.5", "1200".
 */
export function parseAmountInput(text: string): Poisha | null {
  const ascii = text
    .replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)))
    .replace(/[৳,\s]/g, "");
  if (!/^\d+(\.\d{0,2})?$/.test(ascii)) return null;
  try {
    return toPoisha(ascii.endsWith(".") ? ascii.slice(0, -1) : ascii);
  } catch {
    return null;
  }
}

/** Same for quantities (up to 3 decimals). */
export function parseQtyInput(text: string): Milli | null {
  const ascii = text.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d))).replace(/[,\s]/g, "");
  if (!/^\d+(\.\d{0,3})?$/.test(ascii)) return null;
  try {
    return toMilli(ascii.endsWith(".") ? ascii.slice(0, -1) : ascii);
  } catch {
    return null;
  }
}

/** Plain editable text for an amount: 12345 poisha → "123.45", 12300 → "123". */
export function poishaToInput(p: Poisha): string {
  return scaledToDecimal(p, 2).replace(/\.00$/, "");
}
