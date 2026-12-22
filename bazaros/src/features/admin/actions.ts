"use server";

import { revalidatePath } from "next/cache";
import { getI18n } from "@/i18n/server";
import { formString, type ActionState } from "@/lib/action-state";
import { parseAmountInput, toDecimalString } from "@/lib/money";
import { rpcErrorMessage } from "@/lib/rpc-error";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { requirePlatformAdmin } from "./guard";
import type { Plan, SubStatus } from "./types";

// Both run as the signed-in admin; the database checks platform_admins, the values and the business.

export async function recordPaymentAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const [{ t }] = await Promise.all([getI18n(), requirePlatformAdmin()]);
  const amount = parseAmountInput(formString(form, "amount"));
  if (amount === null || amount <= 0) return { error: rpcErrorMessage(t, { message: "invalid_input: amount" }) };
  const supabase = await getSupabaseServerClient();
  const { error } = await supabase.rpc("bazaros_admin_record_payment", {
    p_business_id: formString(form, "business_id"),
    p_plan: formString(form, "plan") as Plan,
    p_period: formString(form, "period") as "monthly" | "yearly",
    p_amount: toDecimalString(amount) as unknown as number,
    p_reference: formString(form, "reference"),
    p_client_ref: formString(form, "client_ref"),
  });
  if (error) return { error: rpcErrorMessage(t, error) };
  revalidatePath("/admin", "layout");
  return { ok: true, at: Date.now() };
}

export async function setSubscriptionAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const [{ t }] = await Promise.all([getI18n(), requirePlatformAdmin()]);
  const until = formString(form, "until");
  if (until && !/^\d{4}-\d{2}-\d{2}$/.test(until)) return { error: t.admin.invalidDate };
  const supabase = await getSupabaseServerClient();
  const { error } = await supabase.rpc("bazaros_admin_set_subscription", {
    p_business_id: formString(form, "business_id"),
    p_plan: formString(form, "plan") as Plan,
    p_status: formString(form, "status") as SubStatus,
    // null = no end date; the generated type doesn't know SQL arguments can be null
    p_until: (until || null) as unknown as string,
    p_reason: formString(form, "reason"),
  });
  if (error) return { error: rpcErrorMessage(t, error) };
  revalidatePath("/admin", "layout");
  return { ok: true, at: Date.now() };
}
