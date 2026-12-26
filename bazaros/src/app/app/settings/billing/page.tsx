import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, CheckCircle2, CircleAlert, CreditCard, Smartphone } from "lucide-react";
import { SITE_LINKS } from "@/components/site-links";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyRow, PageHeader, Table, Td, Th } from "@/features/shared/page-header";
import { requireSection } from "@/features/workspace/guard";
import { formatDateTime } from "@/i18n/date";
import { fill } from "@/i18n/format";
import { getI18n } from "@/i18n/server";
import { configuredProviders } from "@/lib/billing/config";
import { withBasePath } from "@/lib/config";
import { formatBDT, toPoisha } from "@/lib/money";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.billing.title, robots: { index: false } };
}

const OUTCOMES = ["success", "failed", "canceled", "error", "review", "not_configured", "owner_only"] as const;
type Outcome = (typeof OUTCOMES)[number];
const PAYABLE = ["starter", "growth", "pro"] as const;

/** Plan & billing (owner only). Payment goes through POST /api/billing/checkout → RupantorPay / bKash / SSLCommerz. */
export default async function BillingPage({ searchParams }: { searchParams: Promise<{ billing?: string }> }) {
  const [{ t, lang }, { workspace, planNotice }, params] = await Promise.all([getI18n(), requireSection("settings", { allowLocked: true }), searchParams]);
  if (workspace.role !== "owner") redirect("/app/settings");
  const outcome = (OUTCOMES as readonly string[]).includes(params.billing ?? "") ? (params.billing as Outcome) : null;
  const supabase = await getSupabaseServerClient();
  const biz = workspace.businessId;

  const [sub, plans, payments] = await Promise.all([
    supabase.from("subscriptions").select("plan, status, provider, trial_ends_at, current_period_end").eq("business_id", biz).maybeSingle(),
    supabase.rpc("get_billing_plans"),
    supabase
      .from("subscription_payments")
      .select("id, created_at, plan, period, provider, amount, status, provider_payment_id, provider_trx_id, period_end")
      .eq("business_id", biz)
      .order("created_at", { ascending: false })
      .limit(20),
  ]);
  const providers = configuredProviders();
  const price = new Map((plans.data ?? []).map((p) => [p.plan, p]));
  const s = sub.data;
  const until = s?.status === "trialing" ? s.trial_ends_at : s?.current_period_end;
  const expired = (s?.status === "active" || s?.status === "trialing") && until && new Date(until) < new Date();
  const noPlan = planNotice?.reason === "no_plan";
  const [helpBefore, helpAfter] = t.planLock.help.split("{link}");
  const money = (v: number | string) => formatBDT(toPoisha(String(v)), { lang });

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <div>
        <Link href="/app/settings" className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-white">
          <ArrowLeft aria-hidden className="size-4" />
          {t.app.sections.settings}
        </Link>
        <PageHeader title={t.billing.title} description={t.billing.intro} className="mt-2 mb-0" />
      </div>

      {outcome ? (
        <div
          role="status"
          data-testid="billing-outcome"
          data-outcome={outcome}
          className={cn(
            "flex items-start gap-3 rounded-2xl border p-4 text-sm",
            outcome === "success" ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-200" : "border-amber-400/30 bg-amber-400/10 text-amber-100",
          )}
        >
          {outcome === "success" ? <CheckCircle2 aria-hidden className="mt-0.5 size-5 shrink-0" /> : <CircleAlert aria-hidden className="mt-0.5 size-5 shrink-0" />}
          <p>{t.billing.outcome[outcome]}</p>
        </div>
      ) : null}

      <section className="glass-card p-6" aria-labelledby="current-plan">
        <p className="text-sm text-slate-400" id="current-plan">{t.billing.current}</p>
        <div className="mt-1 flex flex-wrap items-center gap-3">
          <p className="font-display text-2xl font-bold text-white" data-testid="current-plan">{noPlan ? t.billing.noPlan : s ? t.plans[s.plan].name : t.plans.free.name}</p>
          {s && !noPlan ? (
            <Badge variant={expired ? "danger" : s.status === "active" ? "success" : s.status === "trialing" ? "default" : "warning"} data-testid="plan-status">
              {expired ? t.billing.status.expired : t.billing.status[s.status]}
            </Badge>
          ) : null}
        </div>
        {noPlan ? (
          <p className="mt-2 text-sm text-slate-400" data-testid="billing-no-plan">
            {t.planLock.reason.no_plan} {t.planLock.noPlanNext} {helpBefore}
            <a href={SITE_LINKS.facebook} target="_blank" rel="noreferrer" className="text-brand-300 underline underline-offset-4 hover:text-brand-200">{t.planLock.contact}</a>
            {helpAfter}
          </p>
        ) : null}
        {until ? (
          <p className="mt-2 text-sm text-slate-400">
            {fill(s?.status === "trialing" ? t.billing.trialUntil : t.billing.paidUntil, { date: formatDateTime(until, lang) })}
          </p>
        ) : null}
      </section>

      <section aria-labelledby="choose-plan">
        <h2 id="choose-plan" className="mb-3 text-lg font-semibold text-white">{t.billing.choose}</h2>
        {providers.length === 0 ? (
          <p className="mb-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-sm text-slate-400" data-testid="billing-not-configured">
            {t.billing.notConfigured}
          </p>
        ) : null}
        {/* A plain form POST: the browser follows the 303 to the payment gateway. */}
        <form method="post" action={withBasePath("/api/billing/checkout")} className="flex flex-col gap-5">
          <fieldset className="grid gap-3 sm:grid-cols-3">
            <legend className="sr-only">{t.billing.plan}</legend>
            {PAYABLE.map((plan, i) => {
              const p = price.get(plan);
              return (
                <label key={plan} className="glass-card flex cursor-pointer flex-col gap-1 p-4 ring-brand-400/60 has-[:checked]:ring-2">
                  <span className="flex items-center justify-between">
                    <span className="font-semibold text-white">{t.plans[plan].name}</span>
                    <input type="radio" name="plan" value={plan} defaultChecked={s?.plan === plan || (!PAYABLE.includes(s?.plan as never) && i === 1)} className="accent-brand-400" data-testid={`plan-${plan}`} />
                  </span>
                  <span className="text-sm text-slate-400">{t.plans[plan].blurb}</span>
                  {p ? (
                    <span className="mt-2 text-sm text-slate-300">
                      <span className="font-display text-lg font-bold text-white">{money(p.monthly_price)}</span> {t.billing.perMonth}
                      <br />
                      {fill(t.billing.yearlyPrice, { amount: money(p.yearly_price) })}
                    </span>
                  ) : null}
                </label>
              );
            })}
          </fieldset>

          <div className="flex flex-wrap gap-6">
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-sm text-slate-400">{t.billing.period}</legend>
              <label className="flex items-center gap-2 text-white">
                <input type="radio" name="period" value="monthly" defaultChecked className="accent-brand-400" /> {t.billing.monthly}
              </label>
              <label className="flex items-center gap-2 text-white">
                <input type="radio" name="period" value="yearly" className="accent-brand-400" data-testid="period-yearly" /> {t.billing.yearly}
              </label>
            </fieldset>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-sm text-slate-400">{t.billing.payWith}</legend>
              {providers.includes("rupantorpay") ? (
                <label className="flex items-center gap-2 text-white">
                  <input type="radio" name="provider" value="rupantorpay" defaultChecked={providers[0] === "rupantorpay"} className="accent-brand-400" data-testid="provider-rupantorpay" />
                  <Smartphone aria-hidden className="size-4 text-emerald-300" /> {t.billing.rupantorpay}
                </label>
              ) : null}
              <label className={cn("flex items-center gap-2 text-white", !providers.includes("bkash") && "opacity-40")}>
                <input type="radio" name="provider" value="bkash" defaultChecked={providers[0] === "bkash"} disabled={!providers.includes("bkash")} className="accent-brand-400" data-testid="provider-bkash" />
                <Smartphone aria-hidden className="size-4 text-pink-300" /> bKash
              </label>
              <label className={cn("flex items-center gap-2 text-white", !providers.includes("sslcommerz") && "opacity-40")}>
                <input type="radio" name="provider" value="sslcommerz" defaultChecked={providers[0] === "sslcommerz"} disabled={!providers.includes("sslcommerz")} className="accent-brand-400" data-testid="provider-sslcommerz" />
                <CreditCard aria-hidden className="size-4 text-brand-300" /> {t.billing.sslcommerz}
              </label>
            </fieldset>
          </div>
          <div>
            <Button type="submit" size="lg" disabled={providers.length === 0} data-testid="pay-button">{t.billing.pay}</Button>
            <p className="mt-2 text-xs text-slate-400">{t.billing.payNote}</p>
          </div>
        </form>
      </section>

      <section aria-labelledby="history">
        <h2 id="history" className="mb-3 text-lg font-semibold text-white">{t.billing.history}</h2>
        <Table>
          <thead>
            <tr>
              <Th>{t.ui.date}</Th>
              <Th>{t.billing.plan}</Th>
              <Th>{t.billing.payWith}</Th>
              <Th align="right">{t.ui.amount}</Th>
              <Th>{t.ui.status}</Th>
              <Th>{t.billing.trx}</Th>
            </tr>
          </thead>
          <tbody data-testid="payment-rows">
            {(payments.data ?? []).length === 0 ? (
              <EmptyRow colSpan={6}>{t.billing.noPayments}</EmptyRow>
            ) : (
              (payments.data ?? []).map((p) => (
                <tr key={p.id} data-status={p.status}>
                  <Td className="whitespace-nowrap text-slate-400">{formatDateTime(p.created_at, lang)}</Td>
                  <Td>{t.plans[p.plan].name} · {p.period === "monthly" ? t.billing.monthly : t.billing.yearly}</Td>
                  <Td>{p.provider === "bkash" ? "bKash" : t.billing[p.provider]}</Td>
                  <Td align="right">{money(p.amount)}</Td>
                  <Td>
                    <Badge variant={p.status === "paid" ? "success" : p.status === "pending" ? "default" : "warning"}>{t.billing.paymentStatus[p.status]}</Badge>
                    {p.status === "pending" && p.provider === "rupantorpay" && p.provider_payment_id ? (
                      <form method="post" action={withBasePath("/api/billing/recheck")} className="mt-1">
                        <input type="hidden" name="payment" value={p.id} />
                        <button type="submit" className="text-xs text-brand-300 underline underline-offset-4 hover:text-brand-200" data-testid="recheck-payment">{t.billing.recheck}</button>
                      </form>
                    ) : null}
                  </Td>
                  <Td className="font-mono text-xs text-slate-400">{p.provider_trx_id ?? "—"}</Td>
                </tr>
              ))
            )}
          </tbody>
        </Table>
      </section>
    </div>
  );
}
