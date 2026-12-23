import "server-only";

import { redirect } from "next/navigation";
import { cache } from "react";
import type { AppSlug } from "@/lib/auth/claims";
import { getSupabase } from "@/lib/auth/session";
import { getAccess, type Page } from "./data";
import { PAGE_SIZE } from "./params";

/**
 * The product tools in /admin. Each product checks its own admin list again on every call,
 * so requirePanel only decides what to show.
 */
export async function requirePanel(app: AppSlug): Promise<void> {
  if (!(await getAccess())[app]) redirect("/admin");
}

async function query<T>(app: AppSlug, fn: string, args: Record<string, unknown> = {}) {
  await requirePanel(app);
  const supabase = await getSupabase();
  const { data, error } = await supabase.rpc(fn, args);
  return { data: data as T, error };
}

async function load<T>(app: AppSlug, fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await query<T>(app, fn, args);
  if (error) throw new Error(`${fn} failed: ${error.code} ${error.message}`);
  return data;
}

/** These functions return the total with every row. */
function toPage<T extends { total_count: number }>(rows: T[]): Page<T> {
  return { total: Number(rows[0]?.total_count ?? 0), rows };
}

/* BazarOS: bazaros/supabase/migrations/008_platform_admin.sql */

export interface BazarosOverview {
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

export interface BusinessRow {
  id: string;
  name: string;
  phone: string | null;
  owner_email: string | null;
  plan: string;
  /** The real state today, worked out from the dates. */
  state: string;
  ends_at: string | null;
  total_count: number;
}

export interface Payment {
  id: string;
  created_at: string;
  business_id?: string;
  business_name?: string;
  plan: string;
  period: string;
  provider: string;
  amount: number;
  status: string;
  provider_trx_id: string | null;
}

export interface Business extends Omit<BusinessRow, "total_count"> {
  status: string | null;
  address: string | null;
  created_at: string;
  last_activity_at: string | null;
  members: { email: string; name: string | null; role: string; is_active: boolean }[];
  usage: { sales: number; invoices: number; products: number; contacts: number };
  payments: Payment[];
  changes: { id: number; created_at: string; action: string; new_data: Record<string, unknown> | null; reason: string | null; actor_email: string | null }[];
}

/** List prices in taka, by plan. */
export type Prices = Partial<Record<string, { monthly: number; yearly: number }>>;

export const getBazarosOverview = () => load<BazarosOverview>("bazaros", "bazaros_admin_overview");

export const getBusinesses = async (q: string, state: string | null, offset: number) =>
  toPage(await load<BusinessRow[]>("bazaros", "bazaros_admin_businesses", { p_search: q, p_state: state, p_limit: PAGE_SIZE, p_offset: offset }));

export const getPayments = async (status: string | null, offset: number) =>
  toPage(await load<(Payment & { total_count: number })[]>("bazaros", "bazaros_admin_payments", { p_status: status, p_limit: PAGE_SIZE, p_offset: offset }));

export async function getBusiness(id: string): Promise<Business | null> {
  const { data, error } = await query<Business>("bazaros", "bazaros_admin_business", { p_business_id: id });
  if (error?.message.startsWith("not_found")) return null;
  if (error) throw new Error(`bazaros_admin_business failed: ${error.code} ${error.message}`);
  return data;
}

export async function getPrices(): Promise<Prices> {
  const rows = await load<{ plan: string; monthly_price: number; yearly_price: number }[]>("bazaros", "get_billing_plans");
  return Object.fromEntries(rows.map((row) => [row.plan, { monthly: Number(row.monthly_price), yearly: Number(row.yearly_price) }]));
}

/* ReachFlow: supabase/functions/reachflow-admin and _shared/types.ts */

export interface ReachflowSettings {
  usd_to_bdt: number;
  markup_pct: number;
  min_margin_pct: number;
  margin_policy: "reprice" | "pause";
  low_balance_usd: number;
}

export interface ReachflowService {
  id: string;
  provider_service_id: number;
  provider_name: string | null;
  display_name: string;
  platform: string;
  category_label: string;
  service_type: string;
  provider_rate_usd: number;
  sell_rate_bdt: number;
  min_qty: number;
  max_qty: number;
  supports_dripfeed: boolean;
  supports_refill: boolean;
  is_active: boolean;
  paused_for_margin: boolean;
  sort_order: number;
  margin_pct: number;
}

export interface ReachflowOverview {
  settings: ReachflowSettings;
  services: ReachflowService[];
  /** Null when the delivery provider can't be reached. */
  balance: { balance_usd: number; threshold_usd: number; low_balance: boolean } | null;
}

export interface ReachflowUser {
  id: string;
  email: string | null;
  full_name: string | null;
  is_admin: boolean;
  balance_bdt: number;
  order_count: number;
  spent_bdt: number;
  total_count: number;
}

/** Null when ReachFlow's Edge Function doesn't answer, so that the rest of the page still shows. */
export const getReachflow = cache(async (): Promise<ReachflowOverview | null> => {
  await requirePanel("reachflow");
  const supabase = await getSupabase();
  const { data, error } = await supabase.functions.invoke("reachflow-admin", { body: { action: "overview" } });
  if (error) console.error("reachflow-admin overview failed", error.message);
  return error ? null : (data as ReachflowOverview);
});

export const getReachflowUsers = async (q: string, offset: number) =>
  toPage(await load<ReachflowUser[]>("reachflow", "reachflow_admin_users", { p_search: q, p_limit: PAGE_SIZE, p_offset: offset }));

/* Post Pilot: supabase/migrations/20261227000000_postpilot_admin_tools.sql */

export interface PostpilotAccount {
  id: string;
  email: string | null;
  name: string | null;
  last_sign_in_at: string | null;
  /** This month's AI tokens. A null limit is Post Pilot's default. */
  tokens: number;
  token_limit: number | null;
  pages: number;
  broken: number;
  suspended: boolean;
  is_admin: boolean;
}

export interface PostpilotAccounts extends Page<PostpilotAccount> {
  accounts: number;
  suspended: number;
  pages: number;
  broken_pages: number;
  tokens: number;
}

/** Null until the migration is run. */
export async function getPostpilot(q: string, filter: string | null, offset: number): Promise<PostpilotAccounts | null> {
  const { data, error } = await query<PostpilotAccounts>("postpilot", "postpilot_admin_accounts", { p_search: q, p_filter: filter, p_offset: offset });
  if (error?.code === "PGRST202") return null;
  if (error) throw new Error(`postpilot_admin_accounts failed: ${error.code} ${error.message}`);
  return data;
}
