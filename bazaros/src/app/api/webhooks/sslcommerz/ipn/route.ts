import { NextResponse, type NextRequest } from "next/server";
import { sslcConfig } from "@/lib/billing/config";
import { settleSslcommerz } from "@/lib/billing/settle";
import { sslcSignatureValid } from "@/lib/billing/sslc-sign";

export const dynamic = "force-dynamic";

/**
 * POST /saas/bazaros/api/webhooks/sslcommerz/ipn: SSLCommerz's server-to-server notification.
 * VALID payments are re-checked with the validation API; failures must be correctly signed.
 * Always answers 200 once handled so SSLCommerz stops retrying; 500 lets it retry a transient error.
 */
export async function POST(request: NextRequest) {
  const cfg = sslcConfig();
  if (!cfg) return NextResponse.json({ ok: false, error: "not_configured" }, { status: 503 });
  const form = await request.formData();
  const fields = Object.fromEntries([...form.entries()].map(([k, v]) => [k, String(v)]));
  try {
    const outcome = await settleSslcommerz(fields, { signatureValid: sslcSignatureValid(fields, cfg.storePassword) });
    return NextResponse.json({ ok: outcome !== "error", outcome }, { status: outcome === "error" ? 500 : 200 });
  } catch (e) {
    console.error("[billing] SSLCommerz IPN", (e as Error).message);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
