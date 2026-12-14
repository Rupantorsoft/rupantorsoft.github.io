"use client";

import { createContext, useContext } from "react";
import type { Lang } from "./config";
import type { Dictionary } from "./dictionaries/en";

const I18nContext = createContext<{ lang: Lang; t: Dictionary } | null>(null);

/** Set once in the root layout from the server-resolved language. */
export function I18nProvider({ lang, t, children }: { lang: Lang; t: Dictionary; children: React.ReactNode }) {
  return <I18nContext.Provider value={{ lang, t }}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const value = useContext(I18nContext);
  if (!value) throw new Error("useI18n must be used inside <I18nProvider>");
  return value;
}
