import type { Lang } from "@/lib/money";

export type { Lang };
export const LANGS = ["en", "bn"] as const satisfies readonly Lang[];
export const DEFAULT_LANG: Lang = "bn";
/** Scoped to the base path like every BazarOS cookie. */
export const LANG_COOKIE = "bazaros-lang";

export function isLang(value: unknown): value is Lang {
  return value === "en" || value === "bn";
}

/** Cookie first, then the browser's Accept-Language (bn* → Bangla, otherwise English), then Bangla. */
export function resolveLang(cookieValue: string | undefined, acceptLanguage: string | null): Lang {
  if (isLang(cookieValue)) return cookieValue;
  if (acceptLanguage) {
    const first = acceptLanguage.split(",")[0]?.trim().toLowerCase() ?? "";
    if (first.startsWith("bn")) return "bn";
    if (first) return "en";
  }
  return DEFAULT_LANG;
}
