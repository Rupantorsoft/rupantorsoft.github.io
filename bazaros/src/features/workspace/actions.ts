"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireSection } from "@/features/workspace/guard";
import { getI18n } from "@/i18n/server";
import { formString, type ActionState } from "@/lib/action-state";
import { BASE_PATH } from "@/lib/base-path";
import { rpcErrorMessage } from "@/lib/rpc-error";
import { ACTIVE_BUSINESS_COOKIE, getUser, getWorkspaces } from "@/lib/session";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export interface ModeState {
  status?: "saved" | "owner_only" | "failed";
}

/** Retail ↔ service. The RPC itself allows owners only and writes an audit log row. */
export async function setBusinessTypeAction(_prev: ModeState, form: FormData): Promise<ModeState> {
  const businessId = String(form.get("business_id") ?? "");
  const type = form.get("business_type") === "service" ? "service" : "retail";
  const supabase = await getSupabaseServerClient();
  const { error } = await supabase.rpc("set_business_type", { p_business_id: businessId, p_business_type: type });
  if (error) return { status: error.message.startsWith("not_authorized") ? "owner_only" : "failed" };
  revalidatePath("/app", "layout");
  return { status: "saved" };
}

/** Changes the business name (owners only; RLS refuses anyone else). A trigger writes the audit log row (migration 012). */
export async function renameBusinessAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const [{ t }, { workspace }] = await Promise.all([getI18n(), requireSection("settings")]);
  if (workspace.role !== "owner") return { error: t.app.settings.nameOwnerOnly };
  if (formString(form, "business_id") !== workspace.businessId) return { error: t.team.shopChanged };
  const name = formString(form, "name");
  const nameBn = formString(form, "name_bn");
  if (name.length < 1 || name.length > 120 || nameBn.length > 120) return { error: t.onboarding.errors.name };

  const supabase = await getSupabaseServerClient();
  const { data, error } = await supabase
    .from("businesses").update({ name, name_bn: nameBn || null }).eq("id", workspace.businessId).select("id");
  if (error) return { error: rpcErrorMessage(t, error) };
  if (data.length === 0) return { error: t.app.settings.nameOwnerOnly }; // RLS hides the row: no longer an owner
  revalidatePath("/app", "layout");
  return { ok: true, at: Date.now() };
}

/** Opens another business the user belongs to. */
export async function switchWorkspaceAction(form: FormData): Promise<void> {
  const user = await getUser();
  if (!user) redirect("/login");
  const businessId = String(form.get("business_id") ?? "");
  const workspaces = await getWorkspaces(user.id);
  if (workspaces.some((w) => w.businessId === businessId)) {
    (await cookies()).set(ACTIVE_BUSINESS_COOKIE, businessId, {
      path: BASE_PATH, maxAge: 60 * 60 * 24 * 365, sameSite: "lax", httpOnly: true,
      secure: process.env.NODE_ENV === "production",
    });
  }
  redirect("/app");
}
