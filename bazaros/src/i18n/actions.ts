"use server";

import { cookies } from "next/headers";
import { BASE_PATH } from "@/lib/base-path";
import { isLang, LANG_COOKIE } from "./config";

export async function setLanguage(lang: string): Promise<void> {
  if (!isLang(lang)) return;
  (await cookies()).set(LANG_COOKIE, lang, {
    path: BASE_PATH,
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });
}
