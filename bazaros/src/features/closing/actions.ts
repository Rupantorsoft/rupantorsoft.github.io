"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getI18n } from "@/i18n/server";
import { formString, type ActionState } from "@/lib/action-state";
import { parseAmountInput, toDecimalString } from "@/lib/money";
import { rpcErrorMessage } from "@/lib/rpc-error";
import { requireSection } from "@/features/workspace/guard";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export async function openShiftAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const [{ t }, { workspace }] = await Promise.all([getI18n(), requireSection("closing")]);
  const float = parseAmountInput(formString(form, "opening_float") || "0");
  if (float === null) return { error: rpcErrorMessage(t, { message: "invalid_input: opening float" }) };
  const supabase = await getSupabaseServerClient();
  const { error } = await supabase.rpc("open_register_session", {
    p_business_id: workspace.businessId,
    p_account_id: formString(form, "account_id"),
    p_opening_float: toDecimalString(float) as unknown as number,
  });
  if (error) return { error: rpcErrorMessage(t, error) };
  revalidatePath("/app/closing");
  return { ok: true, at: Date.now() };
}

export interface CloseResult extends ActionState {
  expected?: number;
  counted?: number;
  variance?: number;
}

export async function closeShiftAction(_prev: CloseResult, form: FormData): Promise<CloseResult> {
  const [{ t }] = await Promise.all([getI18n(), requireSection("closing")]);
  const counted = parseAmountInput(formString(form, "counted_cash"));
  if (counted === null) return { error: rpcErrorMessage(t, { message: "invalid_input: counted cash" }) };
  const supabase = await getSupabaseServerClient();
  const { data, error } = await supabase.rpc("close_register_session", {
    p_register_session_id: formString(form, "register_session_id"),
    p_counted_cash: toDecimalString(counted) as unknown as number,
    p_note: formString(form, "note") || undefined,
  });
  if (error) return { error: rpcErrorMessage(t, error) };
  const r = data as { register_session_id: string };
  revalidatePath("/app/closing");
  // The page then shows the result for this session (and survives a reload).
  redirect(`/app/closing?closed=${r.register_session_id}`);
}
