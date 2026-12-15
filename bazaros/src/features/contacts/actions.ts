"use server";

import { revalidatePath } from "next/cache";
import { getI18n } from "@/i18n/server";
import { formString, type ActionState } from "@/lib/action-state";
import { parseAmountInput, toDecimalString } from "@/lib/money";
import { rpcErrorMessage } from "@/lib/rpc-error";
import { requireSection } from "@/features/workspace/guard";
import { getSupabaseServerClient } from "@/lib/supabase/server";

function cleanPhone(raw: string): string {
  return raw.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d))).replace(/[\s-]/g, "");
}

export async function createContactAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const [{ t }, { workspace }] = await Promise.all([getI18n(), requireSection("contacts")]);
  const phone = cleanPhone(formString(form, "phone"));
  if (phone && !/^\+?[0-9]{6,15}$/.test(phone)) return { error: t.onboarding.errors.phone };
  const limitText = formString(form, "credit_limit");
  const limit = limitText ? parseAmountInput(limitText) : null;
  if (limitText && limit === null) return { error: rpcErrorMessage(t, { message: "invalid_input: credit limit" }) };

  const supabase = await getSupabaseServerClient();
  const { data, error } = await supabase
    .from("contacts")
    .insert({
      business_id: workspace.businessId,
      contact_type: formString(form, "contact_type") === "supplier" ? "supplier" : "customer",
      name: formString(form, "name"),
      name_bn: formString(form, "name_bn") || null,
      phone: phone || null,
      email: formString(form, "email") || null,
      address: formString(form, "address") || null,
      company: formString(form, "company") || null,
      credit_limit: limit === null ? null : (toDecimalString(limit) as unknown as number),
    })
    .select("id")
    .single();
  if (error) {
    return { error: error.code === "23505" ? rpcErrorMessage(t, { message: `invalid_input: ${phone} already exists` }) : rpcErrorMessage(t, error) };
  }
  revalidatePath("/app/contacts");
  return { ok: true, at: Date.now(), id: data.id };
}

/** বাকি আদায়: collect_customer_due (optionally against one invoice). Rejects overpayment in the database. */
export async function collectDueAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const [{ t }, { workspace }] = await Promise.all([getI18n(), requireSection("contacts")]);
  const amount = parseAmountInput(formString(form, "amount"));
  if (amount === null || amount <= 0) return { error: rpcErrorMessage(t, { message: "invalid_input: amount" }) };
  const supabase = await getSupabaseServerClient();
  const { error } = await supabase.rpc("collect_customer_due", {
    p_business_id: workspace.businessId,
    p_contact_id: formString(form, "contact_id"),
    p_amount: toDecimalString(amount) as unknown as number,
    p_account_id: formString(form, "account_id"),
    p_invoice_id: formString(form, "invoice_id") || undefined,
    p_memo: formString(form, "memo") || undefined,
    p_client_ref: formString(form, "client_ref") || undefined,
  });
  if (error) return { error: rpcErrorMessage(t, error) };
  revalidatePath("/app/contacts", "layout");
  revalidatePath("/app/invoices", "layout");
  return { ok: true, at: Date.now() };
}

export async function supplierPaymentAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const [{ t }, { workspace }] = await Promise.all([getI18n(), requireSection("contacts")]);
  const amount = parseAmountInput(formString(form, "amount"));
  if (amount === null || amount <= 0) return { error: rpcErrorMessage(t, { message: "invalid_input: amount" }) };
  const supabase = await getSupabaseServerClient();
  const { error } = await supabase.rpc("record_supplier_payment", {
    p_business_id: workspace.businessId,
    p_contact_id: formString(form, "contact_id"),
    p_account_id: formString(form, "account_id"),
    p_amount: toDecimalString(amount) as unknown as number,
    p_memo: formString(form, "memo") || undefined,
    p_client_ref: formString(form, "client_ref") || undefined,
  });
  if (error) return { error: rpcErrorMessage(t, error) };
  revalidatePath("/app/contacts", "layout");
  return { ok: true, at: Date.now() };
}
