"use server";

import { revalidatePath } from "next/cache";
import { requireSection } from "@/features/workspace/guard";
import { getI18n } from "@/i18n/server";
import { formString, type ActionState } from "@/lib/action-state";
import { rpcErrorMessage } from "@/lib/rpc-error";
import { getSupabaseServerClient } from "@/lib/supabase/server";

/** Void a completed POS bill (owner/manager; void_pos_sale checks the role, needs a reason, and is idempotent). */
export async function voidSaleAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const [{ t }] = await Promise.all([getI18n(), requireSection("pos")]);
  const reason = formString(form, "reason");
  if (!reason) return { error: rpcErrorMessage(t, { message: "invalid_input: reason" }) };
  const supabase = await getSupabaseServerClient();
  const { error } = await supabase.rpc("void_pos_sale", { p_sale_id: formString(form, "sale_id"), p_reason: reason });
  if (error) return { error: rpcErrorMessage(t, error) };
  revalidatePath("/app/pos/bills");
  revalidatePath("/app/invoices");
  return { ok: true, at: Date.now() };
}
