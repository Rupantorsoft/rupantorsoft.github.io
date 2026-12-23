import { NextResponse, type NextRequest } from "next/server";
import { findTransactionId } from "@/lib/billing/rupantorpay-parse";
import { settleRupantorpay } from "@/lib/billing/settle";

export const dynamic = "force-dynamic";

/**
 * /saas/bazaros/api/webhooks/rupantorpay/notify/<payment>: RupantorPay's server-to-server notification. Its format
 * is not documented and it is not signed, so only the transaction id is read, from JSON, a form or the query string.
 */
async function notify(request: NextRequest, { params }: { params: Promise<{ payment: string }> }) {
  const { payment } = await params;
  const query = Object.fromEntries(request.nextUrl.searchParams);
  const raw = request.method === "POST" ? (await request.text()).slice(0, 20_000) : "";
  let body: Record<string, unknown> = {};
  try {
    const json: unknown = JSON.parse(raw);
    if (typeof json === "object" && json !== null) body = json as Record<string, unknown>;
  } catch {
    body = Object.fromEntries(new URLSearchParams(raw));
  }
  const transactionId = findTransactionId(body, query);
  if (!transactionId) {
    console.error("[billing] RupantorPay notification without a transaction id; fields:", Object.keys(body).slice(0, 20).join(","));
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  try {
    const outcome = await settleRupantorpay(payment, transactionId);
    return NextResponse.json({ ok: outcome !== "error", outcome }, { status: outcome === "error" ? 500 : 200 });
  } catch (e) {
    console.error("[billing] RupantorPay notification", (e as Error).message);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}

export { notify as GET, notify as POST };
