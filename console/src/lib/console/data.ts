import "server-only";

import { redirect } from "next/navigation";
import { cache } from "react";
import type { AppSlug, Session } from "@/lib/auth/claims";
import { getSession, getSupabase } from "@/lib/auth/session";
import { splitApps } from "./apps";
import type { Subscription } from "./plan";
import type { ShopRole } from "./roles";
import type { OrgPerson, ShopMember } from "./team";

export async function requireSession(): Promise<Session> {
  return (await getSession()) ?? redirect("/auth/login?next=/app");
}

export interface Overview {
  org: { name: string; role: string } | null;
  mine: AppSlug[];
  more: AppSlug[];
  people: OrgPerson[];
}

/** The caller's organization and apps. If the database can't say, what the login token says. */
export const getOverview = cache(async (): Promise<Overview> => {
  const session = await requireSession();
  const supabase = await getSupabase();
  // Someone invited to a shop joins it here too, so that BazarOS shows up without opening it first.
  const invites = await supabase.rpc("bazaros_accept_invites");
  if (invites.error) console.error("bazaros_accept_invites failed", invites.error.code, invites.error.message);
  const { data, error } = await supabase.rpc("console_overview");
  if (error) {
    console.error("console_overview failed", error.code, error.message);
    return { org: null, ...splitApps(Object.keys(session.apps), []), people: [] };
  }
  return { org: data.org, ...splitApps(data.apps, data.apps_off), people: data.people };
});

export interface Shop {
  id: string;
  name: string;
  role: ShopRole;
}

/** The BazarOS shops the person works in, oldest first. */
export const getShops = cache(async (): Promise<Shop[]> => {
  const session = await requireSession();
  const supabase = await getSupabase();
  const { data, error } = await supabase
    .from("business_members")
    .select("role, business:businesses(id, name)")
    .eq("user_id", session.userId)
    .eq("is_active", true)
    .order("created_at");
  if (error) throw new Error(`Could not load the shops: ${error.message}`);
  const rows = data as unknown as { role: ShopRole; business: { id: string; name: string } | null }[];
  return rows.flatMap(({ role, business }) => (business ? [{ ...business, role }] : []));
});

export async function getSubscriptions(shopIds: string[]): Promise<Map<string, Subscription>> {
  if (shopIds.length === 0) return new Map();
  const supabase = await getSupabase();
  const { data, error } = await supabase
    .from("subscriptions")
    .select("business_id, plan, status, trial_ends_at, current_period_end")
    .in("business_id", shopIds);
  if (error) throw new Error(`Could not load the plans: ${error.message}`);
  return new Map((data as (Subscription & { business_id: string })[]).map((row) => [row.business_id, row]));
}

/** ReachFlow wallet balance in taka, or null without a wallet. It belongs to the person, not the organization. */
export async function getWallet(): Promise<number | null> {
  const session = await requireSession();
  const supabase = await getSupabase();
  const { data, error } = await supabase.from("reachflow_wallets").select("balance_bdt").eq("user_id", session.userId).maybeSingle();
  if (error) throw new Error(`Could not load the wallet: ${error.message}`);
  return data ? Number(data.balance_bdt) : null;
}

export async function getShopTeam(shopId: string): Promise<ShopMember[]> {
  const supabase = await getSupabase();
  const { data, error } = await supabase.rpc("bazaros_team", { p_business_id: shopId });
  if (error) throw new Error(`Could not load the team: ${error.message}`);
  return data as ShopMember[];
}
