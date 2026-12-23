export interface Subscription {
  plan: string;
  status: string;
  trial_ends_at: string | null;
  current_period_end: string | null;
}

export const PLAN_NAMES: Record<string, string> = { free: "Free", starter: "Starter", growth: "Growth", pro: "Pro" };

const date = new Intl.DateTimeFormat("bn-BD", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Dhaka" });
const money = new Intl.NumberFormat("bn-BD", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const number = new Intl.NumberFormat("bn-BD");
const dateTime = new Intl.DateTimeFormat("bn-BD", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" });
export const count = (value: number) => number.format(value);
export const day = (iso: string) => date.format(new Date(iso));
export const moment = (iso: string) => dateTime.format(new Date(iso));
export const taka = (amount: number) => `৳${money.format(amount)}`;

/** One line about a shop's plan. Only informs: BazarOS decides itself when a shop is locked. */
export function planLine(sub: Subscription | undefined, now = new Date()): { text: string; warn: boolean } {
  if (!sub) return { text: "এখনো প্ল্যান নেই", warn: true };
  const end = sub.status === "trialing" ? sub.trial_ends_at : sub.current_period_end;
  if (sub.status === "past_due") return { text: "বিল বাকি", warn: true };
  if (sub.status === "canceled") return { text: "প্ল্যান বাতিল করা হয়েছে", warn: true };
  if (sub.status === "expired") return { text: "মেয়াদ শেষ", warn: true };
  if (!end) return { text: sub.status === "trialing" ? "ফ্রি ট্রায়াল" : "চালু", warn: false };
  const until = date.format(new Date(end));
  if (new Date(end) < now) return { text: `মেয়াদ শেষ হয়েছে ${until}`, warn: true };
  return { text: sub.status === "trialing" ? `ফ্রি ট্রায়াল ${until} পর্যন্ত` : `${until} পর্যন্ত পরিশোধিত`, warn: false };
}
