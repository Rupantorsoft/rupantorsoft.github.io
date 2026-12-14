import "server-only";

import { cookies } from "next/headers";
import { LANG_COOKIE, resolveLang, type Lang } from "./config";
import en, { type Dictionary } from "./dictionaries/en";
import bn from "./dictionaries/bn";

const dictionaries: Record<Lang, Dictionary> = { en, bn };

/** The visitor's language: their saved choice, otherwise Bangla. */
export async function getLang(): Promise<Lang> {
  return resolveLang((await cookies()).get(LANG_COOKIE)?.value);
}

export function getDictionary(lang: Lang): Dictionary {
  return dictionaries[lang];
}

export async function getI18n(): Promise<{ lang: Lang; t: Dictionary }> {
  const lang = await getLang();
  return { lang, t: getDictionary(lang) };
}
