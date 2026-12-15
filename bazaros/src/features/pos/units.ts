import type { Lang } from "@/i18n/config";

// products.unit values (CHECK constraint in 001_init_schema.sql) → short labels for screens and receipts.
const UNITS: Record<string, { en: string; bn: string }> = {
  pcs: { en: "pc", bn: "টি" },
  kg: { en: "kg", bn: "কেজি" },
  g: { en: "g", bn: "গ্রাম" },
  litre: { en: "L", bn: "লি." },
  ml: { en: "ml", bn: "মি.লি." },
  dozen: { en: "dz", bn: "ডজন" },
  box: { en: "box", bn: "বক্স" },
  pack: { en: "pack", bn: "প্যাক" },
  metre: { en: "m", bn: "মিটার" },
  hour: { en: "hr", bn: "ঘণ্টা" },
  service: { en: "svc", bn: "সেবা" },
};

export function unitLabel(unit: string, lang: Lang): string {
  return UNITS[unit]?.[lang] ?? unit;
}
