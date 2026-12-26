import "server-only";

import type { Json } from "@/lib/database.types";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { executePayment, isCompleted, queryPayment, type BkashTransaction } from "./bkash";
import { bkashConfig, rupantorpayConfig, sslcConfig } from "./config";
import { verifyPayment } from "./rupantorpay";
import { belongsTo } from "./rupantorpay-parse";
import { sameAmount } from "./sslc-sign";
import { isValidPayment, validate } from "./sslcommerz";

/** What the owner is told after returning from the gateway (?billing=…). */
export type BillingOutcome = "success" | "failed" | "canceled" | "error" | "review";

interface PaymentRow {
  id: string;
  amount: number;
  currency: string;
  status: "pending" | "paid" | "failed" | "canceled";
  provider: "bkash" | "sslcommerz" | "rupantorpay" | "manual";
  failure_reason: string | null;
}

async function findPayment(by: { id: string } | { bkashPaymentId: string }): Promise<PaymentRow | null> {
  const admin = getSupabaseAdminClient();
  let q = admin.from("subscription_payments").select("id, amount, currency, status, provider, failure_reason");
  q = "id" in by ? q.eq("id", by.id) : q.eq("provider", "bkash").eq("provider_payment_id", by.bkashPaymentId);
  const { data, error } = await q.maybeSingle();
  if (error) throw new Error(`payment lookup failed: ${error.message}`);
  return data as PaymentRow | null;
}

async function complete(paymentId: string, trxId: string, amount: string, currency: string, payload: Json): Promise<BillingOutcome> {
  const { data, error } = await getSupabaseAdminClient().rpc("complete_subscription_payment", {
    p_payment_id: paymentId,
    p_provider_trx_id: trxId,
    // The gateway's amount string goes to NUMERIC unchanged (never through a JS float); the RPC compares exactly.
    p_amount: (/^\d+(\.\d+)?$/.test(amount) ? amount : "0") as unknown as number,
    p_currency: currency,
    p_payload: payload,
  });
  if (error) {
    console.error("[billing] complete_subscription_payment", paymentId, error.message);
    return error.message.includes("payment_not_pending") ? "failed" : "error";
  }
  return (data as { status?: string } | null)?.status === "paid" ? "success" : "failed";
}

async function fail(paymentId: string, reason: string, canceled: boolean, payload: Json | null = null) {
  const { error } = await getSupabaseAdminClient().rpc("fail_subscription_payment", {
    p_payment_id: paymentId,
    p_reason: reason,
    p_payload: payload ?? undefined,
    p_canceled: canceled,
  });
  if (error) console.error("[billing] fail_subscription_payment", paymentId, error.message);
}

function bkashPayload(t: BkashTransaction): Json {
  return {
    paymentID: t.paymentID, trxID: t.trxID, transactionStatus: t.transactionStatus,
    amount: t.amount, currency: t.currency, merchantInvoiceNumber: t.merchantInvoiceNumber, statusCode: t.statusCode,
  };
}

/**
 * bKash callback (?paymentID&status). The status in the URL is only a hint: success → EXECUTE, and if
 * that fails or is ambiguous, QUERY. Failure/cancel → QUERY too, so a forged "cancel" link can never
 * cancel a payment bKash actually completed.
 */
export async function settleBkash(paymentID: string, hint: string | null): Promise<BillingOutcome> {
  const cfg = bkashConfig();
  if (!cfg) return "error";
  const row = await findPayment({ bkashPaymentId: paymentID });
  if (!row) return "error";
  if (row.status === "paid") return "success";
  if (row.status !== "pending") return row.status === "canceled" ? "canceled" : "failed";

  let t: BkashTransaction | null = null;
  if (hint === "success") {
    try {
      t = await executePayment(cfg, paymentID);
    } catch (e) {
      console.error("[billing] bKash execute", paymentID, (e as Error).message);
    }
  }
  if (!t || !isCompleted(t)) {
    try {
      t = await queryPayment(cfg, paymentID);
    } catch (e) {
      console.error("[billing] bKash query", paymentID, (e as Error).message);
      return "error"; // stays pending; a later callback or the owner retrying settles it
    }
  }

  if (isCompleted(t)) {
    if (t.merchantInvoiceNumber && t.merchantInvoiceNumber !== row.id) return "error";
    return complete(row.id, t.trxID!, t.amount ?? "0", t.currency ?? "BDT", bkashPayload(t));
  }
  const canceled = hint === "cancel" || t.transactionStatus === "Cancelled";
  if (t.transactionStatus === "Initiated" && hint === "success") return "error"; // not final yet
  await fail(row.id, `bkash:${t.transactionStatus}:${t.statusMessage ?? hint ?? ""}`, canceled, bkashPayload(t));
  return canceled ? "canceled" : "failed";
}

/**
 * SSLCommerz IPN or browser return. A VALID status is re-checked with the validation API (tran_id,
 * amount and currency must match our row). Failures must carry a valid verify_sign to be recorded.
 */
export async function settleSslcommerz(
  fields: Record<string, string>,
  opts: { signatureValid: boolean; hint?: "success" | "fail" | "cancel" },
): Promise<BillingOutcome> {
  const cfg = sslcConfig();
  if (!cfg) return "error";
  const tranId = fields.tran_id;
  if (!tranId || !/^[0-9a-f-]{36}$/i.test(tranId)) return "error";
  const row = await findPayment({ id: tranId });
  if (!row || row.provider !== "sslcommerz") return "error";
  if (row.status === "paid") return "success";
  const status = (fields.status ?? "").toUpperCase();
  const reportsPaid = (status === "VALID" || status === "VALIDATED") && Boolean(fields.val_id);
  // "canceled" can mean the owner started a second checkout and then paid on the first page. The money was taken,
  // so check it; the RPC decides whether this payment may still be completed (migration 013).
  if (row.status === "failed" || (row.status === "canceled" && !reportsPaid)) return row.status;

  if (reportsPaid) {
    let v;
    try {
      v = await validate(cfg, fields.val_id!);
    } catch (e) {
      console.error("[billing] SSLCommerz validation", tranId, (e as Error).message);
      return "error";
    }
    if (!isValidPayment(v) || v.tranId !== row.id) return "error";
    if (!sameAmount(v.amount, row.amount.toFixed(2)) || v.currency !== row.currency) {
      // Let the RPC record the mismatch (and audit it) with what the gateway really reported.
      return complete(row.id, v.bankTranId ?? v.valId ?? fields.val_id!, v.amount ?? "0", v.currency ?? "", { status: v.status, tran_id: v.tranId, amount: v.amount, currency: v.currency });
    }
    return complete(row.id, v.bankTranId ?? v.valId ?? fields.val_id!, v.amount!, v.currency!, {
      status: v.status, tran_id: v.tranId, val_id: v.valId, bank_tran_id: v.bankTranId, amount: v.amount, currency: v.currency,
      card_type: typeof v.raw.card_type === "string" ? v.raw.card_type : null,
    });
  }

  const canceled = status === "CANCELLED" || opts.hint === "cancel";
  if (status === "FAILED" || status === "CANCELLED" || status === "EXPIRED" || status === "UNATTEMPTED") {
    if (!opts.signatureValid) return canceled ? "canceled" : "failed"; // unsigned: tell the browser, change nothing
    await fail(row.id, `sslcommerz:${status}`, canceled, { status, tran_id: tranId });
    return canceled ? "canceled" : "failed";
  }
  return opts.hint === "cancel" ? "canceled" : opts.hint === "fail" ? "failed" : "error";
}

/** Keeps the gateway's id on a pending payment. The first id stays; it proves nothing until verify-payment confirms it. */
async function rememberTransaction(row: PaymentRow, transactionId: string) {
  if (row.status !== "pending") return;
  const { error } = await getSupabaseAdminClient().rpc("attach_subscription_payment_ref", { p_payment_id: row.id, p_provider_payment_id: transactionId });
  if (error) console.error("[billing] attach RupantorPay id", row.id, error.message);
}

/**
 * RupantorPay webhook, browser return, or the owner's "check again". Those only tell us a transaction id: what
 * counts is verify-payment, which must say COMPLETED for this very checkout. Nothing else changes the row (the
 * calls are unsigned, and the payment page may still be open after a cancel or an error), so it stays pending.
 */
export async function settleRupantorpay(paymentId: string, transactionId: string | null, hint?: "success" | "cancel"): Promise<BillingOutcome> {
  const cfg = rupantorpayConfig();
  if (!cfg || !/^[0-9a-f-]{36}$/i.test(paymentId)) return "error";
  const row = await findPayment({ id: paymentId });
  if (!row || row.provider !== "rupantorpay") return "error";
  if (row.status === "paid") return "success";
  // The money was taken but the amount was wrong: the owner should contact us, not hear "you weren't charged".
  if (row.status === "failed") return row.failure_reason === "amount_mismatch" ? "review" : "failed";
  if (!transactionId) return hint === "cancel" ? "canceled" : "error";

  let p;
  try {
    p = await verifyPayment(cfg, transactionId);
  } catch (e) {
    console.error("[billing] RupantorPay verify", paymentId, (e as Error).message);
    await rememberTransaction(row, transactionId); // or a payment that was really made could never be checked again
    return "error";
  }
  if (!belongsTo(p, transactionId, row.id)) {
    console.error("[billing] RupantorPay payment does not belong to this checkout", paymentId, p.status);
    return hint === "cancel" ? "canceled" : "error";
  }
  if (p.status === "COMPLETED") {
    if (!p.amount || !p.currency) return "error";
    // A wrong amount is refused, recorded and audited by the RPC.
    const outcome = await complete(row.id, transactionId, p.amount, p.currency, {
      transaction_id: transactionId, trx_id: p.trxId, status: p.status, amount: p.amount, currency: p.currency, payment_method: p.method,
    });
    return outcome === "failed" ? "review" : outcome;
  }
  // Remember the id so that the owner can check again later.
  await rememberTransaction(row, transactionId);
  if (hint === "cancel") return "canceled";
  return p.status === "ERROR" ? "failed" : "error";
}
