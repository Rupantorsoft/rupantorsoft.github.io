import { toPoisha, type Poisha } from "@/lib/money";

export const PLAN_KEYS = ["free", "starter", "growth", "pro"] as const;
export type PlanKey = (typeof PLAN_KEYS)[number];

/**
 * Monthly list prices in BDT. Yearly = 10 × monthly (2 months free).
 * Keys match the subscription_plan enum in the database. PRICES TO BE CONFIRMED BY RUPANTORSOFT.
 */
export const MONTHLY_PRICE: Record<PlanKey, Poisha> = {
  free: toPoisha("0"),
  starter: toPoisha("499"),
  growth: toPoisha("999"),
  pro: toPoisha("1999"),
};

export const POPULAR_PLAN: PlanKey = "growth";

export function planPrice(plan: PlanKey, billing: "monthly" | "yearly"): Poisha {
  return (billing === "monthly" ? MONTHLY_PRICE[plan] : MONTHLY_PRICE[plan] * 10) as Poisha;
}
