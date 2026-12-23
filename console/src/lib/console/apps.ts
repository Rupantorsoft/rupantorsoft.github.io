import { APPS, type AppSlug } from "@/lib/auth/claims";

export const APP_INFO: Record<AppSlug, { name: string; about: string; login: string }> = {
  bazaros: { name: "BazarOS", about: "দোকানের POS, স্টক, বাকি খাতা ও ক্যাশ", login: "/saas/bazaros/login" },
  postpilot: { name: "Post Pilot", about: "Facebook পেজ অটো-পাইলট (AI)", login: "/saas/postpilot/login/" },
  reachflow: { name: "ReachFlow", about: "সোশ্যাল মিডিয়া গ্রোথ: লাইক, ফলোয়ার, ভিউ", login: "/saas/reachflow/login/" },
};

export function isApp(value: unknown): value is AppSlug {
  return (APPS as readonly unknown[]).includes(value);
}

/** The organization's apps, and the ones it could add. An app that was turned off for it is in neither. */
export function splitApps(mine: unknown, off: unknown): { mine: AppSlug[]; more: AppSlug[] } {
  const has = (list: unknown, app: AppSlug) => Array.isArray(list) && list.includes(app);
  return {
    mine: APPS.filter((app) => has(mine, app)),
    more: APPS.filter((app) => !has(mine, app) && !has(off, app)),
  };
}
