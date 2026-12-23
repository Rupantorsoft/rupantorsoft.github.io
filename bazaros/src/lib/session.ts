import "server-only";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { isSupabaseConfigured } from "@/lib/config";
import type { Database } from "@/lib/database.types";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export type BusinessType = Database["public"]["Enums"]["business_type"];
export type MemberRole = Database["public"]["Enums"]["member_role"];

export interface SessionUser {
  id: string;
  email: string | null;
}

export interface Workspace {
  businessId: string;
  name: string;
  nameBn: string | null;
  businessType: BusinessType;
  role: MemberRole;
  defaultLocale: string;
}

/** A shop whose plan has ended or ends soon (plan lock, migration 009). */
export interface PlanNotice {
  locked: boolean;
  reason: "trial_ended" | "plan_ended" | "canceled" | "no_plan" | "app_off"; // no_plan: a second business that was never paid for (migration 012). app_off: turned off in /admin
  endedAt: string;
  locksAt: string;
}

/** Remembers which business the user last opened (a user can belong to several). */
export const ACTIVE_BUSINESS_COOKIE = "bazaros-biz";

/** The verified user (JWT claims checked by Supabase), or null. Cached per request. */
export const getUser = cache(async (): Promise<SessionUser | null> => {
  if (!isSupabaseConfigured()) return null;
  const supabase = await getSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return null;
  return { id: claims.sub, email: typeof claims.email === "string" ? claims.email : null };
});

/** Is this user a Rupantorsoft platform admin (the /admin panel)? False on any error: the panel stays closed. */
export const isPlatformAdmin = cache(async (): Promise<boolean> => {
  const supabase = await getSupabaseServerClient();
  const { data, error } = await supabase.rpc("bazaros_is_admin");
  return !error && data === true;
});

/**
 * The user's businesses that are locked or about to be, by business id. Empty on any error (also before
 * migration 009 is applied): the database refuses a locked shop's writes itself, so a hiccup here must not
 * lock out a shop that has paid.
 */
const getPlanNotices = cache(async (): Promise<Map<string, PlanNotice>> => {
  const supabase = await getSupabaseServerClient();
  const { data, error } = await supabase.rpc("bazaros_plan_access");
  if (error && error.code !== "PGRST202") console.error("bazaros_plan_access failed", error.code, error.message);
  return new Map(
    (data ?? []).map((r) => [
      r.business_id,
      { locked: r.locked, reason: r.reason as PlanNotice["reason"], endedAt: r.ended_at, locksAt: r.locks_at },
    ]),
  );
});

/** Businesses the user is an active member of. RLS already limits rows to the user's own. */
export const getWorkspaces = cache(async (userId: string): Promise<Workspace[]> => {
  const supabase = await getSupabaseServerClient();
  const { data, error } = await supabase
    .from("business_members")
    .select("role, business:businesses(id, name, name_bn, business_type, default_locale)")
    .eq("user_id", userId)
    .eq("is_active", true)
    .order("created_at", { ascending: true });
  if (error) throw new Error(`Could not load workspaces: ${error.message}`);
  return (data ?? []).flatMap((row) =>
    row.business
      ? [
          {
            businessId: row.business.id,
            name: row.business.name,
            nameBn: row.business.name_bn,
            businessType: row.business.business_type,
            role: row.role,
            defaultLocale: row.business.default_locale,
          },
        ]
      : [],
  );
});

/** Like requireWorkspace() but returns null instead of redirecting: for Route Handlers, where
 *  next/navigation redirect() would drop the base path. */
export async function currentWorkspace(): Promise<{ user: SessionUser; workspace: Workspace } | null> {
  const user = await getUser();
  if (!user) return null;
  const workspaces = await getWorkspaces(user.id);
  const wanted = (await cookies()).get(ACTIVE_BUSINESS_COOKIE)?.value;
  const workspace = workspaces.find((w) => w.businessId === wanted) ?? workspaces[0];
  return workspace ? { user, workspace } : null;
}

/**
 * For pages under /app: the signed-in user, their active workspace and its plan notice, if any.
 * Redirects to /login (no session) or /onboarding (no business yet). It does NOT stop a locked shop:
 * requireSection() does.
 */
export async function requireWorkspace(): Promise<{
  user: SessionUser;
  workspace: Workspace;
  workspaces: Workspace[];
  planNotice: PlanNotice | null;
}> {
  const user = await getUser();
  if (!user) redirect("/login");
  const [workspaces, planNotices] = await Promise.all([getWorkspaces(user.id), getPlanNotices()]);
  if (workspaces.length === 0) redirect("/onboarding");
  const wanted = (await cookies()).get(ACTIVE_BUSINESS_COOKIE)?.value;
  const workspace = workspaces.find((w) => w.businessId === wanted) ?? workspaces[0]!;
  return { user, workspace, workspaces, planNotice: planNotices.get(workspace.businessId) ?? null };
}
