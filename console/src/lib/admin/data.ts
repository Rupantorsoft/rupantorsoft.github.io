import "server-only";

import { redirect } from "next/navigation";
import { cache } from "react";
import type { AppSlug } from "@/lib/auth/claims";
import { getSession, getSupabase } from "@/lib/auth/session";
import type { Subscription } from "@/lib/console/plan";
import { isSuperAdmin, type Access } from "./access";
import type { LogSource } from "./params";

/**
 * The panels the person has now, from the database and not from the login token, which can be an hour old.
 * Every admin_* function checks again by itself, so these checks only decide what to show.
 */
export const getAccess = cache(async (): Promise<Access> => {
  if (!(await getSession())) redirect("/auth/login?next=/admin");
  const supabase = await getSupabase();
  const { data, error } = await supabase.rpc("admin_me");
  if (error) console.error("admin_me failed", error.code, error.message);
  return error ? {} : (data as Access);
});

export async function requireSuperAdmin(): Promise<void> {
  if (!isSuperAdmin(await getAccess())) redirect("/admin");
}

/** True for anyone the CMS lets in, such as a client. An invited person joins here, on the first visit. */
export async function isCmsMember(): Promise<boolean> {
  const supabase = await getSupabase();
  const { data, error } = await supabase.rpc("cms_me");
  if (error) console.error("cms_me failed", error.code, error.message);
  return !error && Boolean(data.member);
}

async function query<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  await requireSuperAdmin();
  const supabase = await getSupabase();
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(`${fn} failed: ${error.code} ${error.message}`);
  return data as T;
}

/** An app is missing when the organization never started it. */
export type Apps = Partial<Record<AppSlug, boolean>>;

export interface Page<T> {
  total: number;
  rows: T[];
}

export interface AdminOverview {
  users: number;
  new_users: number;
  organizations: number;
  staff: number;
  apps: Partial<Record<AppSlug, number>>;
  plans: Record<string, number>;
  sync_error: string | null;
}

export interface OrgRow {
  id: string;
  name: string;
  plan: string;
  owner_email: string | null;
  created_at: string;
  members: number;
  apps: Apps;
}

export interface OrgDetail {
  id: string;
  name: string;
  plan: string;
  created_at: string;
  apps: Apps;
  shops: (Partial<Subscription> & { id: string; name: string })[];
  people: { id: string; email: string | null; name: string | null; org_role: string; apps: Partial<Record<AppSlug, string>> }[];
}

export interface UserRow {
  id: string;
  email: string | null;
  name: string | null;
  created_at: string;
  last_sign_in_at: string | null;
  staff: Access;
  orgs: { id: string; name: string; role: string }[];
}

export interface LogRow {
  key: string;
  at: string;
  source: LogSource;
  action: string;
  actor: string | null;
  target_type: string | null;
  target: string | null;
}

export const getAdminOverview = () => query<AdminOverview>("admin_overview");
export const getOrganizations = (q: string, offset: number) => query<Page<OrgRow>>("admin_organizations", { p_search: q, p_offset: offset });
export const getOrganization = (id: string) => query<OrgDetail | null>("admin_organization", { p_id: id });
export const getUsers = (q: string, offset: number, staff: boolean) => query<Page<UserRow>>("admin_users", { p_search: q, p_offset: offset, p_staff: staff });
export const getAudit = (before: string | null, source: LogSource | null) => query<LogRow[]>("admin_audit", { p_before: before, p_source: source });
