import { NextResponse, type NextRequest } from "next/server";
import { createPayment } from "@/lib/billing/bkash";
import { bkashConfig, rupantorpayConfig, sslcConfig, type Provider } from "@/lib/billing/config";
import { createCheckout } from "@/lib/billing/rupantorpay";
import { initSession } from "@/lib/billing/sslcommerz";
import { publicAppUrl, publicOrigin, siteUrl } from "@/lib/config";
import type { Database } from "@/lib/database.types";
import { currentWorkspace } from "@/lib/session";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSupabaseServerClient } from "@/lib/supabase/server";

type Plan = Database["public"]["Enums"]["subscription_plan"];
type Period = Database["public"]["Enums"]["billing_period"];

const PLANS: readonly Plan[] = ["starter", "growth", "pro"];
const PERIODS: readonly Period[] = ["monthly", "yearly"];
const PROVIDERS: readonly Provider[] = ["bkash", "sslcommerz", "rupantorpay"];

export const dynamic = "force-dynamic";

/**
 * POST /saas/bazaros/api/billing/checkout (form: plan, period, provider). Owner only.
 * The database prices the plan (start_subscription_payment); this handler opens the gateway session
 * and sends the browser there with a 303.
 */
export async function POST(request: NextRequest) {
  const origin = request.nextUrl.origin;
  const back = (outcome: string) =>
    NextResponse.redirect(publicAppUrl(`/app/settings/billing?billing=${outcome}`, origin), { status: 303 });

  // Same-origin form posts only (Route Handlers get no built-in CSRF check, unlike Server Actions).
  const from = request.headers.get("origin");
  if (from !== publicOrigin(origin) && from !== origin) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const ctx = await currentWorkspace();
  if (!ctx) return NextResponse.redirect(publicAppUrl("/login?next=/app/settings/billing", origin), { status: 303 });
  if (ctx.workspace.role !== "owner") return back("owner_only");

  const form = await request.formData();
  const plan = String(form.get("plan") ?? "") as Plan;
  const period = String(form.get("period") ?? "") as Period;
  const provider = String(form.get("provider") ?? "") as Provider;
  if (!PLANS.includes(plan) || !PERIODS.includes(period) || !PROVIDERS.includes(provider)) return back("error");

  const bk = provider === "bkash" ? bkashConfig() : null;
  const ssl = provider === "sslcommerz" ? sslcConfig() : null;
  const rp = provider === "rupantorpay" ? rupantorpayConfig() : null;
  if ((!bk && !ssl && !rp) || !process.env.SUPABASE_SERVICE_ROLE_KEY) return back("not_configured");

  // As the signed-in owner: RLS + the RPC's own role check decide, and the price comes from the database.
  const supabase = await getSupabaseServerClient();
  const { data, error } = await supabase.rpc("start_subscription_payment", {
    p_business_id: ctx.workspace.businessId,
    p_plan: plan,
    p_period: period,
    p_provider: provider,
  });
  if (error || !data) {
    console.error("[billing] start_subscription_payment", error?.message);
    return back(error?.message.includes("not_authorized") ? "owner_only" : "error");
  }
  const { payment_id: paymentId, amount } = data as { payment_id: string; amount: number };
  const amountStr = Number(amount).toFixed(2); // NUMERIC(14,2) from the database: exact at 2 decimals
  const admin = getSupabaseAdminClient();
  const site = siteUrl();

  try {
    let gatewayUrl: string;
    if (bk) {
      const created = await createPayment(bk, {
        amount: amountStr,
        invoice: paymentId,
        payerReference: ctx.workspace.businessId.slice(0, 8),
        callbackURL: `${site}/api/webhooks/bkash/callback`,
      });
      await attach(admin, paymentId, created.paymentID);
      gatewayUrl = created.bkashURL;
    } else if (rp) {
      const { data: biz } = await supabase.from("businesses").select("name, email").eq("id", ctx.workspace.businessId).single();
      // The payment id is in the path: the gateway appends its own query string. Its transaction id only comes back later.
      const hooks = `${site}/api/webhooks/rupantorpay`;
      gatewayUrl = await createCheckout(rp, {
        paymentId,
        amount: amountStr,
        name: biz?.name ?? ctx.workspace.name,
        email: biz?.email ?? ctx.user.email ?? "billing@rupantorsoft.com",
        successUrl: `${hooks}/return/${paymentId}/success`,
        cancelUrl: `${hooks}/return/${paymentId}/cancel`,
        webhookUrl: `${hooks}/notify/${paymentId}`,
      });
    } else {
      const { data: biz } = await supabase.from("businesses").select("name, phone, address, email")
        .eq("id", ctx.workspace.businessId).single();
      const session = await initSession(ssl!, {
        tranId: paymentId,
        amount: amountStr,
        productName: `BazarOS ${plan} (${period})`,
        successUrl: `${site}/api/webhooks/sslcommerz/return?result=success`,
        failUrl: `${site}/api/webhooks/sslcommerz/return?result=fail`,
        cancelUrl: `${site}/api/webhooks/sslcommerz/return?result=cancel`,
        ipnUrl: `${site}/api/webhooks/sslcommerz/ipn`,
        customer: {
          name: biz?.name ?? ctx.workspace.name,
          email: biz?.email ?? ctx.user.email ?? "billing@rupantorsoft.com",
          phone: biz?.phone ?? "01700000000",
          address: biz?.address ?? "Dhaka",
        },
      });
      await attach(admin, paymentId, session.sessionkey);
      gatewayUrl = session.gatewayUrl;
    }
    if (!/^https?:\/\//.test(gatewayUrl)) throw new Error("gateway returned a non-http URL");
    return NextResponse.redirect(gatewayUrl, { status: 303 });
  } catch (e) {
    console.error("[billing] checkout", provider, paymentId, (e as Error).message);
    await admin.rpc("fail_subscription_payment", { p_payment_id: paymentId, p_reason: "gateway_init_failed" });
    return back("error");
  }
}

async function attach(admin: ReturnType<typeof getSupabaseAdminClient>, paymentId: string, ref: string) {
  const { error } = await admin.rpc("attach_subscription_payment_ref", { p_payment_id: paymentId, p_provider_payment_id: ref });
  if (error) throw new Error(`attach ref: ${error.message}`);
}
