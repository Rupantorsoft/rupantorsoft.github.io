import { NextResponse, type NextRequest } from "next/server";
import { settleBkash } from "@/lib/billing/settle";
import { publicAppUrl } from "@/lib/config";

export const dynamic = "force-dynamic";

/**
 * GET /saas/bazaros/api/webhooks/bkash/callback?paymentID=…&status=success|failure|cancel
 * bKash sends the customer's browser here after the payment page. Nothing in the query string is
 * trusted: settleBkash() executes/queries the payment with bKash before anything changes.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const paymentID = params.get("paymentID") ?? "";
  const status = params.get("status");
  let outcome = "error";
  if (/^[A-Za-z0-9_-]{4,100}$/.test(paymentID)) {
    try {
      outcome = await settleBkash(paymentID, status);
    } catch (e) {
      console.error("[billing] bKash callback", (e as Error).message);
    }
  }
  return NextResponse.redirect(publicAppUrl(`/app/settings/billing?billing=${outcome}`, request.nextUrl.origin), { status: 303 });
}
