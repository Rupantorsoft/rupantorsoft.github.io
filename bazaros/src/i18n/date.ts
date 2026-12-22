import type { Lang } from "./config";

/** "১৫ ডিসেম্বর ২০২৬, ১০:৩০ PM" / "15 Dec 2026, 10:30 am", in the business's timezone. */
export function formatDateTime(iso: string | number | Date, lang: Lang, timeZone = "Asia/Dhaka"): string {
  return new Intl.DateTimeFormat(lang === "bn" ? "bn-BD" : "en-GB", {
    timeZone,
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(iso));
}

export function formatTime(iso: string | number | Date, lang: Lang, timeZone = "Asia/Dhaka"): string {
  return new Intl.DateTimeFormat(lang === "bn" ? "bn-BD" : "en-GB", { timeZone, hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(iso));
}

/** "১৫ ডিসেম্বর ২০২৬" / "15 Dec 2026". */
export function formatDate(iso: string | number | Date, lang: Lang, timeZone = "Asia/Dhaka"): string {
  return new Intl.DateTimeFormat(lang === "bn" ? "bn-BD" : "en-GB", { timeZone, day: "numeric", month: "short", year: "numeric" }).format(new Date(iso));
}
