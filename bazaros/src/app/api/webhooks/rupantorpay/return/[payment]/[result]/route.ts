import { NextResponse, type NextRequest } from "next/server";
import { findTransactionId } from "@/lib/billing/rupantorpay-parse";
import { settleRupantorpay, type BillingOutcome } from "@/lib/billing/settle";
import { publicAppUrl } from "@/lib/config";

export const dynamic = "force-dynamic";

/**
 * GET /saas/bazaros/api/webhooks/rupantorpay/return/<payment>/success|cancel?transactionId=…: the customer's
 * browser coming back from RupantorPay. The query string only names the transaction; settleRupantorpay() verifies it.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ payment: string; result: string }> }) {
  const { payment, result } = await params;
  const hint = result === "cancel" ? "cancel" : "success";
  let outcome: BillingOutcome = "error";
  try {
    outcome = await settleRupantorpay(payment, findTransactionId(Object.fromEntries(request.nextUrl.searchParams)), hint);
  } catch (e) {
    console.error("[billing] RupantorPay return", (e as Error).message);
  }
  return NextResponse.redirect(publicAppUrl(`/app/settings/billing?billing=${outcome}`, request.nextUrl.origin), { status: 303 });
}
