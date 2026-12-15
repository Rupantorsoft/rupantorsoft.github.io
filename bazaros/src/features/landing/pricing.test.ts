import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { toPoisha } from "@/lib/money";
import { MONTHLY_PRICE, PLAN_KEYS, planPrice } from "./pricing";

// Checkout charges what app_private.billing_plans says (migration 007). The landing page must show the same.
describe("landing prices match the database price list", () => {
  const sql = readFileSync(path.join(import.meta.dirname, "../../../supabase/migrations/007_phase5_guards_billing.sql"), "utf8");
  const rows = new Map(
    [...sql.matchAll(/\('(free|starter|growth|pro)',\s*([\d.]+),\s*([\d.]+)\)/g)].map((m) => [m[1], { monthly: m[2]!, yearly: m[3]! }]),
  );
  it.each(PLAN_KEYS)("%s", (plan) => {
    const row = rows.get(plan);
    expect(row).toBeDefined();
    expect(MONTHLY_PRICE[plan]).toBe(toPoisha(row!.monthly));
    expect(planPrice(plan, "yearly")).toBe(toPoisha(row!.yearly));
  });
});
