"use server";

import { revalidatePath } from "next/cache";
import { getI18n } from "@/i18n/server";
import { formString, type ActionState } from "@/lib/action-state";
import { parseAmountInput, toDecimalString } from "@/lib/money";
import { rpcErrorMessage } from "@/lib/rpc-error";
import { requireSection } from "@/features/workspace/guard";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/database.types";

type EntryType = Database["public"]["Enums"]["ledger_entry_type"];
const MANUAL: EntryType[] = ["opening_balance", "owner_capital", "owner_drawing", "adjustment"];
const COD_STATUSES = ["pending", "dispatched", "delivered", "returned"] as const;

export async function transferAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const [{ t }, { workspace }] = await Promise.all([getI18n(), requireSection("cashflow")]);
  const amount = parseAmountInput(formString(form, "amount"));
  if (amount === null || amount <= 0) return { error: rpcErrorMessage(t, { message: "invalid_input: amount" }) };
  const supabase = await getSupabaseServerClient();
  const { error } = await supabase.rpc("transfer_between_accounts", {
    p_business_id: workspace.businessId,
    p_from_account_id: formString(form, "from_account_id"),
    p_to_account_id: formString(form, "to_account_id"),
    p_amount: toDecimalString(amount) as unknown as number,
    p_memo: formString(form, "memo") || undefined,
    p_client_ref: formString(form, "client_ref") || undefined,
  });
  if (error) return { error: rpcErrorMessage(t, error) };
  revalidatePath("/app/cashflow");
  return { ok: true, at: Date.now() };
}

/** Opening balance / owner capital (money in) and owner drawing (money out); always audited by the RPC. */
export async function manualEntryAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const [{ t }, { workspace }] = await Promise.all([getI18n(), requireSection("cashflow")]);
  const type = formString(form, "entry_type") as EntryType;
  const raw = formString(form, "amount");
  const negative = raw.startsWith("-");
  const amount = parseAmountInput(negative ? raw.slice(1) : raw);
  if (!MANUAL.includes(type) || amount === null || amount <= 0) return { error: rpcErrorMessage(t, { message: "invalid_input: amount" }) };
  const signed = type === "owner_drawing" || (type === "adjustment" && negative) ? -amount : amount;
  const supabase = await getSupabaseServerClient();
  const { error } = await supabase.rpc("record_cash_adjustment", {
    p_business_id: workspace.businessId,
    p_account_id: formString(form, "account_id"),
    p_entry_type: type,
    p_amount: toDecimalString(signed as never) as unknown as number,
    p_memo: formString(form, "memo"),
    p_client_ref: formString(form, "client_ref") || undefined,
  });
  if (error) return { error: rpcErrorMessage(t, error) };
  revalidatePath("/app/cashflow");
  return { ok: true, at: Date.now() };
}

/** Delivery progress (dispatched / delivered / returned): a plain update allowed by RLS for members. */
export async function codStatusAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const [{ t }, { workspace }] = await Promise.all([getI18n(), requireSection("cashflow")]);
  const status = formString(form, "status") as (typeof COD_STATUSES)[number];
  if (!COD_STATUSES.includes(status)) return { error: rpcErrorMessage(t, { message: "invalid_input: status" }) };
  const now = new Date().toISOString();
  const supabase = await getSupabaseServerClient();
  const { error } = await supabase
    .from("cod_shipments")
    .update({
      status,
      tracking_code: formString(form, "tracking_code") || null,
      ...(status === "dispatched" ? { dispatched_at: now } : {}),
      ...(status === "delivered" ? { delivered_at: now } : {}),
      ...(status === "returned" ? { returned_at: now } : {}),
    })
    .eq("id", formString(form, "cod_shipment_id"))
    .eq("business_id", workspace.businessId);
  if (error) return { error: rpcErrorMessage(t, error) };
  revalidatePath("/app/cashflow");
  return { ok: true, at: Date.now() };
}

export async function settleCodAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const [{ t }] = await Promise.all([getI18n(), requireSection("cashflow")]);
  const received = parseAmountInput(formString(form, "amount"));
  const fee = parseAmountInput(formString(form, "fee") || "0");
  if (received === null || fee === null) return { error: rpcErrorMessage(t, { message: "invalid_input: amount" }) };
  const supabase = await getSupabaseServerClient();
  const { error } = await supabase.rpc("settle_cod_shipment", {
    p_cod_shipment_id: formString(form, "cod_shipment_id"),
    p_account_id: formString(form, "account_id"),
    p_amount_received: toDecimalString(received) as unknown as number,
    p_courier_fee: toDecimalString(fee) as unknown as number,
  });
  if (error) return { error: rpcErrorMessage(t, error) };
  revalidatePath("/app/cashflow");
  return { ok: true, at: Date.now() };
}
