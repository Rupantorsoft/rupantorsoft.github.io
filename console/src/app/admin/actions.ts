"use server";

import { revalidatePath } from "next/cache";
import { isUuid } from "@/lib/admin/params";
import { getSupabase } from "@/lib/auth/session";
import { isApp } from "@/lib/console/apps";

export interface ToggleState {
  error?: string;
}

/** Runs an admin_* function as the signed-in person. It checks for a super admin and writes the audit log. */
async function run(fn: string, args: Record<string, unknown>): Promise<ToggleState> {
  const supabase = await getSupabase();
  const { error } = await supabase.rpc(fn, args);
  if (error) {
    console.error(`${fn} failed`, error.code, error.message);
    return { error: error.code === "42501" ? "এটা শুধু সুপার অ্যাডমিন করতে পারেন।" : "কাজটি হয়নি। আবার চেষ্টা করুন।" };
  }
  revalidatePath("/admin", "layout");
  return {};
}

const read = (form: FormData) => ({ id: String(form.get("id")), app: String(form.get("app")), on: form.get("on") === "true" });

export async function entitlementAction(_prev: ToggleState, form: FormData): Promise<ToggleState> {
  const { id, app, on } = read(form);
  if (!isUuid(id) || !isApp(app)) return { error: "কাজটি হয়নি। পেজটি রিলোড করুন।" };
  return run("admin_set_entitlement", { p_org: id, p_app: app, p_active: on });
}

export async function staffAction(_prev: ToggleState, form: FormData): Promise<ToggleState> {
  const { id, app, on } = read(form);
  if (!isUuid(id) || !isApp(app)) return { error: "কাজটি হয়নি। পেজটি রিলোড করুন।" };
  return run("admin_set_staff", { p_user: id, p_module: app, p_on: on });
}
