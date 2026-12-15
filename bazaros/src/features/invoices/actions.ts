"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getI18n } from "@/i18n/server";
import { formString, type ActionState } from "@/lib/action-state";
import { milliToDecimalString, parseAmountInput, parseQtyInput, toDecimalString } from "@/lib/money";
import { rpcErrorMessage } from "@/lib/rpc-error";
import { requireSection } from "@/features/workspace/guard";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/database.types";

interface LineInput {
  description: string;
  quantity: string;
  unit_price: string;
  variant_id?: string | null;
}

export async function createInvoiceAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const [{ t }, { workspace }] = await Promise.all([getI18n(), requireSection("invoices")]);
  let lines: LineInput[];
  try {
    lines = JSON.parse(formString(form, "lines")) as LineInput[];
  } catch {
    return { error: rpcErrorMessage(t, { message: "invalid_input: lines" }) };
  }
  const items = [];
  for (const l of lines.filter((x) => x.description.trim() || x.unit_price.trim())) {
    const qty = parseQtyInput(l.quantity || "1");
    const price = parseAmountInput(l.unit_price);
    if (!l.description.trim() || qty === null || qty <= 0 || price === null) {
      return { error: rpcErrorMessage(t, { message: `invalid_input: ${l.description || "?"}` }) };
    }
    items.push({
      description: l.description.trim(),
      quantity: milliToDecimalString(qty),
      unit_price: toDecimalString(price),
      ...(l.variant_id ? { variant_id: l.variant_id } : {}),
    });
  }
  if (items.length === 0) return { error: rpcErrorMessage(t, { message: "invalid_input: no lines" }) };
  const discount = parseAmountInput(formString(form, "discount") || "0");
  const vat = parseAmountInput(formString(form, "vat") || "0");
  if (discount === null || vat === null) return { error: rpcErrorMessage(t, { message: "invalid_input: discount / VAT" }) };

  const supabase = await getSupabaseServerClient();
  const { data, error } = await supabase.rpc("create_invoice", {
    p_business_id: workspace.businessId,
    p_contact_id: formString(form, "contact_id"),
    p_items: items as unknown as Json,
    p_issue_date: formString(form, "issue_date") || undefined,
    p_due_date: formString(form, "due_date") || undefined,
    p_discount_total: toDecimalString(discount) as unknown as number,
    p_tax_total: toDecimalString(vat) as unknown as number,
    p_notes: formString(form, "notes") || undefined,
    p_terms: formString(form, "terms") || undefined,
    p_client_ref: formString(form, "client_ref") || undefined,
  });
  if (error) return { error: rpcErrorMessage(t, error) };
  revalidatePath("/app/invoices");
  redirect(`/app/invoices/${(data as { invoice_id: string }).invoice_id}`);
}

export async function voidInvoiceAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const [{ t }] = await Promise.all([getI18n(), requireSection("invoices")]);
  const supabase = await getSupabaseServerClient();
  const { error } = await supabase.rpc("void_invoice", { p_invoice_id: formString(form, "invoice_id"), p_reason: formString(form, "reason") });
  if (error) return { error: rpcErrorMessage(t, error) };
  revalidatePath("/app/invoices", "layout");
  revalidatePath("/app/contacts", "layout");
  return { ok: true, at: Date.now() };
}
