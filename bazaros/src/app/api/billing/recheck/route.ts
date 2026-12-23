import { NextResponse, type NextRequest } from "next/server";
import { settleRupantorpay, type BillingOutcome } from "@/lib/billing/settle";
import { publicAppUrl, publicOrigin } from "@/lib/config";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** POST /saas/bazaros/api/billing/recheck (form: payment): the owner asks again about a RupantorPay payment that is still waiting. */
export async function POST(request: NextRequest) {
  const origin = request.nextUrl.origin;
  const from = request.headers.get("origin");
  if (from !== publicOrigin(origin) && from !== origin) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const id = String((await request.formData()).get("payment") ?? "");
  let outcome: BillingOutcome = "error";
  if (/^[0-9a-f-]{36}$/i.test(id)) {
    // As the signed-in user: RLS shows payments to the shop's owner only.
    const supabase = await getSupabaseServerClient();
    const { data } = await supabase.from("subscription_payments").select("provider_payment_id").eq("id", id).eq("provider", "rupantorpay").maybeSingle();
    if (data?.provider_payment_id) {
      try {
        outcome = await settleRupantorpay(id, data.provider_payment_id);
      } catch (e) {
        console.error("[billing] recheck", id, (e as Error).message);
      }
    }
  }
  return NextResponse.redirect(publicAppUrl(`/app/settings/billing?billing=${outcome}`, origin), { status: 303 });
}
