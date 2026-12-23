"use server";

import { revalidatePath } from "next/cache";
import type { Dictionary } from "@/i18n/dictionaries/en";
import { fill } from "@/i18n/format";
import { getI18n } from "@/i18n/server";
import { formString, type ActionState } from "@/lib/action-state";
import { parseAmountInput, toDecimalString } from "@/lib/money";
import { canManage } from "@/lib/permissions";
import { rpcErrorMessage } from "@/lib/rpc-error";
import { requireSection } from "@/features/workspace/guard";
import { getSupabaseServerClient } from "@/lib/supabase/server";

function cleanPhone(raw: string): string {
  return raw.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d))).replace(/[\s-]/g, "");
}

type Client = Awaited<ReturnType<typeof getSupabaseServerClient>>;
type ContactType = "customer" | "supplier";

/** Phone and credit limit as the database wants them, or the message to show. */
function parseContact(t: Dictionary, form: FormData): { error: string } | { phone: string | null; creditLimit: number | null } {
  const phone = cleanPhone(formString(form, "phone"));
  if (phone && !/^\+?[0-9]{6,15}$/.test(phone)) return { error: t.onboarding.errors.phone };
  const limitText = formString(form, "credit_limit");
  const limit = limitText ? parseAmountInput(limitText) : null;
  if (limitText && limit === null) return { error: rpcErrorMessage(t, { message: "invalid_input: credit limit" }) };
  return { phone: phone || null, creditLimit: limit === null ? null : (toDecimalString(limit) as unknown as number) };
}

/** A phone number belongs to one customer (or supplier) of a shop. Say who has it: they may be among the removed ones. */
async function saveError(
  supabase: Client,
  t: Dictionary,
  error: { message: string; code?: string },
  contact: { businessId: string; type: ContactType; phone: string | null },
): Promise<string> {
  if (error.code !== "23505" || !contact.phone) return rpcErrorMessage(t, error);
  const { data } = await supabase
    .from("contacts")
    .select("name, is_active")
    .eq("business_id", contact.businessId)
    .eq("contact_type", contact.type)
    .eq("phone", contact.phone)
    .maybeSingle();
  if (!data) return rpcErrorMessage(t, { message: `invalid_input: ${contact.phone} already exists` });
  return fill(data.is_active ? t.contacts.phoneTaken : t.contacts.phoneTakenRemoved, { name: data.name });
}

export async function createContactAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const [{ t }, { workspace }] = await Promise.all([getI18n(), requireSection("contacts")]);
  const parsed = parseContact(t, form);
  if ("error" in parsed) return parsed;
  const type: ContactType = formString(form, "contact_type") === "supplier" ? "supplier" : "customer";

  const supabase = await getSupabaseServerClient();
  const { data, error } = await supabase
    .from("contacts")
    .insert({
      business_id: workspace.businessId,
      contact_type: type,
      name: formString(form, "name"),
      name_bn: formString(form, "name_bn") || null,
      phone: parsed.phone,
      email: formString(form, "email") || null,
      address: formString(form, "address") || null,
      company: formString(form, "company") || null,
      credit_limit: parsed.creditLimit,
    })
    .select("id")
    .single();
  if (error) return { error: await saveError(supabase, t, error, { businessId: workspace.businessId, type, phone: parsed.phone }) };
  revalidatePath("/app/contacts");
  return { ok: true, at: Date.now(), id: data.id };
}

export async function updateContactAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const [{ t }, { workspace }] = await Promise.all([getI18n(), requireSection("contacts")]);
  if (!canManage(workspace.role)) return { error: t.errors.not_authorized };
  const parsed = parseContact(t, form);
  if ("error" in parsed) return parsed;
  const type: ContactType = formString(form, "contact_type") === "supplier" ? "supplier" : "customer";

  const supabase = await getSupabaseServerClient();
  const { data, error } = await supabase
    .from("contacts")
    .update({
      name: formString(form, "name"),
      name_bn: formString(form, "name_bn") || null,
      phone: parsed.phone,
      address: formString(form, "address") || null,
      company: formString(form, "company") || null,
      // The form has only one of these two, by type: leave the other as it is.
      ...(type === "customer" ? { credit_limit: parsed.creditLimit } : { email: formString(form, "email") || null }),
    })
    .eq("id", formString(form, "contact_id"))
    .eq("business_id", workspace.businessId)
    .eq("contact_type", type)
    .select("id");
  if (error) return { error: await saveError(supabase, t, error, { businessId: workspace.businessId, type, phone: parsed.phone }) };
  if (!data.length) return { error: t.errors.not_authorized };
  revalidatePath("/app/contacts", "layout");
  revalidatePath("/app/invoices", "layout");
  return { ok: true, at: Date.now() };
}

/**
 * Removing a contact only switches it off (`is_active`): bills, invoices and the ledger refer to it, so the row must
 * stay. It leaves the list and its total, the POS and the pickers, and can be restored with its বাকি খাতা.
 */
async function setContactActive(form: FormData, active: boolean): Promise<ActionState> {
  const [{ t }, { workspace }] = await Promise.all([getI18n(), requireSection("contacts")]);
  if (!canManage(workspace.role)) return { error: t.errors.not_authorized };
  const supabase = await getSupabaseServerClient();
  const { data, error } = await supabase
    .from("contacts")
    .update({ is_active: active })
    .eq("id", formString(form, "contact_id"))
    .eq("business_id", workspace.businessId)
    .select("id");
  if (error) return { error: rpcErrorMessage(t, error) };
  if (!data.length) return { error: t.errors.not_authorized };
  revalidatePath("/app/contacts", "layout");
  return { ok: true, at: Date.now() };
}

export async function removeContactAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return setContactActive(form, false);
}

export async function restoreContactAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return setContactActive(form, true);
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
