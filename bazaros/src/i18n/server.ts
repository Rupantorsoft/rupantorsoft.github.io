import "server-only";

import { cookies, headers } from "next/headers";
import { LANG_COOKIE, resolveLang, type Lang } from "./config";
import en, { type Dictionary } from "./dictionaries/en";
import bn from "./dictionaries/bn";

const dictionaries: Record<Lang, Dictionary> = { en, bn };

/** The visitor's language: cookie, then Accept-Language, then Bangla. */
export async function getLang(): Promise<Lang> {
  const [cookieStore, headerList] = await Promise.all([cookies(), headers()]);
  return resolveLang(cookieStore.get(LANG_COOKIE)?.value, headerList.get("accept-language"));
}

export function getDictionary(lang: Lang): Dictionary {
  return dictionaries[lang];
}

export async function getI18n(): Promise<{ lang: Lang; t: Dictionary }> {
  const lang = await getLang();
  return { lang, t: getDictionary(lang) };
}
