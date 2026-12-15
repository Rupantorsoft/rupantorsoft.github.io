import type { Lang } from "@/lib/money";

export type { Lang };
export const LANGS = ["en", "bn"] as const satisfies readonly Lang[];
/** BazarOS is Bangla-first, like the rest of rupantorsoft.com. English is an opt-in toggle. */
export const DEFAULT_LANG: Lang = "bn";
/** Scoped to the base path like every BazarOS cookie. */
export const LANG_COOKIE = "bazaros-lang";

export function isLang(value: unknown): value is Lang {
  return value === "en" || value === "bn";
}

/** The saved choice, otherwise Bangla (whatever the browser's language). */
export function resolveLang(cookieValue: string | undefined): Lang {
  return isLang(cookieValue) ? cookieValue : DEFAULT_LANG;
}
