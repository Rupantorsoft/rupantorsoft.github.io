"use server";

import { revalidatePath } from "next/cache";
import { getI18n } from "@/i18n/server";
import { formString, type ActionState } from "@/lib/action-state";
import { parseAmountInput, toDecimalString } from "@/lib/money";
import { rpcErrorMessage } from "@/lib/rpc-error";
import { requireSection } from "@/features/workspace/guard";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export async function recordExpenseAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const [{ t }, { workspace }] = await Promise.all([getI18n(), requireSection("expenses")]);
  const amount = parseAmountInput(formString(form, "amount"));
  if (amount === null || amount <= 0) return { error: rpcErrorMessage(t, { message: "invalid_input: amount" }) };
  const supabase = await getSupabaseServerClient();

  let categoryId = formString(form, "category_id");
  if (categoryId === "__new") {
    const name = formString(form, "new_category");
    if (!name) return { error: rpcErrorMessage(t, { message: "invalid_input: category" }) };
    const { data, error } = await supabase
      .from("expense_categories")
      .upsert({ business_id: workspace.businessId, name }, { onConflict: "business_id,name" })
      .select("id")
      .single();
    if (error) return { error: rpcErrorMessage(t, error) };
    categoryId = data.id;
  }

  const { error } = await supabase.rpc("record_expense", {
    p_business_id: workspace.businessId,
    p_category_id: categoryId,
    p_account_id: formString(form, "account_id"),
    p_amount: toDecimalString(amount) as unknown as number,
    p_expense_date: formString(form, "expense_date") || undefined,
    p_description: formString(form, "description") || undefined,
    p_client_ref: formString(form, "client_ref") || undefined,
  });
  if (error) return { error: rpcErrorMessage(t, error) };
  revalidatePath("/app/expenses");
  return { ok: true, at: Date.now() };
}

export async function voidExpenseAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const [{ t }] = await Promise.all([getI18n(), requireSection("expenses")]);
  const supabase = await getSupabaseServerClient();
  const { error } = await supabase.rpc("void_expense", { p_expense_id: formString(form, "expense_id"), p_reason: formString(form, "reason") });
  if (error) return { error: rpcErrorMessage(t, error) };
  revalidatePath("/app/expenses");
  return { ok: true, at: Date.now() };
}
