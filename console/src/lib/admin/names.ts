/** What the products call things, for their pages in /admin. */

export const STATE_NAMES: Record<string, string> = { trialing: "ফ্রি ট্রায়াল", active: "চালু", past_due: "বিল বাকি", canceled: "বাতিল", expired: "মেয়াদ শেষ" };
export const STATE_FILTERS = { trialing: "ফ্রি ট্রায়াল", active: "চালু", ending: "শিগগির শেষ", expired: "মেয়াদ শেষ", canceled: "বাতিল" } as const;
export const PAYMENT_NAMES = { paid: "পরিশোধিত", pending: "অপেক্ষায়", failed: "ব্যর্থ", canceled: "বাতিল" } as const;
export const PERIOD_NAMES: Record<string, string> = { monthly: "মাসিক", yearly: "বার্ষিক" };
export const PROVIDER_NAMES: Record<string, string> = { bkash: "বিকাশ", sslcommerz: "SSLCommerz", rupantorpay: "RupantorPay", manual: "হাতে লেখা" };
export const PAID_PLANS = ["starter", "growth", "pro"] as const;

export const PLATFORM_NAMES = { facebook: "Facebook", instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube", x: "X", telegram: "Telegram" } as const;
export const SERVICE_FILTERS = { active: "চালু", inactive: "বন্ধ", paused: "মার্জিনে বন্ধ" } as const;

export const ACCOUNT_FILTERS = { broken: "সংযোগে সমস্যা", suspended: "স্থগিত" } as const;
