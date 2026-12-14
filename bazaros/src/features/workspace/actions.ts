"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { BASE_PATH } from "@/lib/base-path";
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
