import { NextResponse, type NextRequest } from "next/server";
import { sslcConfig } from "@/lib/billing/config";
import { settleSslcommerz, type BillingOutcome } from "@/lib/billing/settle";
import { sslcSignatureValid } from "@/lib/billing/sslc-sign";
import { publicAppUrl } from "@/lib/config";

export const dynamic = "force-dynamic";

/**
 * POST /saas/bazaros/api/webhooks/sslcommerz/return?result=success|fail|cancel: the customer's browser
 * coming back from SSLCommerz (a cross-site form POST, so no session cookie is needed or used).
 * Settles exactly like the IPN (idempotent), so the owner sees the result even if the IPN is late.
 */
export async function POST(request: NextRequest) {
  const result = request.nextUrl.searchParams.get("result");
  const hint = result === "success" || result === "fail" || result === "cancel" ? result : undefined;
  const cfg = sslcConfig();
  let outcome: BillingOutcome = hint === "cancel" ? "canceled" : hint === "fail" ? "failed" : "error";
  if (cfg) {
    const form = await request.formData();
    const fields = Object.fromEntries([...form.entries()].map(([k, v]) => [k, String(v)]));
    try {
      outcome = await settleSslcommerz(fields, { signatureValid: sslcSignatureValid(fields, cfg.storePassword), hint });
    } catch (e) {
      console.error("[billing] SSLCommerz return", (e as Error).message);
    }
  }
  return NextResponse.redirect(publicAppUrl(`/app/settings/billing?billing=${outcome}`, request.nextUrl.origin), { status: 303 });
}
