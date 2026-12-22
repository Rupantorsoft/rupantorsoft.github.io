import type { Database } from "@/lib/database.types";

type Enums = Database["public"]["Enums"];
export type Plan = Enums["subscription_plan"];
export type SubStatus = Enums["subscription_status"];
export type PaymentStatus = Enums["subscription_payment_status"];

/** Filters on /admin/businesses. "ending" = a trial or plan that ends within 7 days. */
export const STATE_FILTERS = ["trialing", "active", "ending", "expired", "canceled"] as const;
export type StateFilter = (typeof STATE_FILTERS)[number];
export const PAYMENT_FILTERS = ["paid", "pending", "failed", "canceled"] as const satisfies readonly PaymentStatus[];

export const isStateFilter = (v: string | undefined): v is StateFilter => (STATE_FILTERS as readonly string[]).includes(v ?? "");
export const isPaymentFilter = (v: string | undefined): v is PaymentStatus => (PAYMENT_FILTERS as readonly string[]).includes(v ?? "");

/** What bazaros_admin_overview() returns. */
export interface AdminOverview {
  businesses: number;
  new_this_month: number;
  trialing: number;
  active: number;
  expired: number;
  ending_soon: number;
  revenue_this_month: number;
  revenue_total: number;
  payments_this_month: number;
}

/** What bazaros_admin_business() returns. */
export interface AdminBusiness {
  id: string;
  name: string;
  name_bn: string | null;
  business_type: Enums["business_type"];
  phone: string | null;
  address: string | null;
  created_at: string;
  owner_email: string | null;
  plan: Plan;
  status: SubStatus | null;
  state: SubStatus;
  ends_at: string | null;
  last_activity_at: string | null;
  members: { email: string; name: string | null; role: Enums["member_role"]; is_active: boolean }[];
  usage: { sales: number; invoices: number; products: number; contacts: number };
  payments: {
    id: string;
    created_at: string;
    plan: Plan;
    period: Enums["billing_period"];
    provider: Enums["billing_provider"];
    amount: number;
    status: PaymentStatus;
    provider_trx_id: string | null;
  }[];
  changes: {
    id: number;
    created_at: string;
    action: string;
    old_data: Record<string, unknown> | null;
    new_data: Record<string, unknown> | null;
    reason: string | null;
    actor_email: string | null;
  }[];
}
