import Link from "next/link";
import { requirePlatformAdmin } from "@/features/admin/guard";
import { BusinessTable } from "@/features/admin/tables";
import type { AdminOverview } from "@/features/admin/types";
import { PageHeader, StatCard } from "@/features/shared/page-header";
import { fill, localDigits } from "@/i18n/format";
import { getI18n } from "@/i18n/server";
import { formatBDT, toPoisha } from "@/lib/money";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export default async function AdminOverviewPage() {
  const [{ t, lang }] = await Promise.all([getI18n(), requirePlatformAdmin()]);
  const supabase = await getSupabaseServerClient();
  const [overview, ending, latest] = await Promise.all([
    supabase.rpc("bazaros_admin_overview"),
    supabase.rpc("bazaros_admin_businesses", { p_state: "ending", p_limit: 10 }),
    supabase.rpc("bazaros_admin_businesses", { p_limit: 5 }),
  ]);
  const error = overview.error ?? ending.error ?? latest.error;
  if (error) throw new Error(error.message);
  const o = overview.data as unknown as AdminOverview;
  const n = (v: number) => localDigits(v, lang);
  const money = (v: number) => formatBDT(toPoisha(String(v)), { lang });
  const seeAll = "text-sm text-brand-300 hover:text-brand-200";

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={t.admin.title} description={t.admin.overviewIntro} className="mb-0" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard label={t.admin.stats.businesses} value={n(o.businesses)} hint={fill(t.admin.stats.newThisMonth, { count: n(o.new_this_month) })} testId="stat-businesses" />
        <StatCard label={t.admin.stats.active} value={n(o.active)} tone="good" />
        <StatCard label={t.admin.stats.trialing} value={n(o.trialing)} tone="brand" hint={fill(t.admin.stats.endingSoon, { count: n(o.ending_soon) })} />
        <StatCard label={t.admin.stats.expired} value={n(o.expired)} tone={o.expired > 0 ? "bad" : "default"} />
        <StatCard label={t.admin.stats.revenueMonth} value={money(o.revenue_this_month)} hint={fill(t.admin.stats.paymentsMonth, { count: n(o.payments_this_month) })} testId="stat-revenue-month" />
        <StatCard label={t.admin.stats.revenueTotal} value={money(o.revenue_total)} />
      </div>
      <section aria-labelledby="ending">
        <div className="mb-3 flex items-baseline justify-between gap-4">
          <h2 id="ending" className="text-lg font-semibold text-white">{t.admin.endingTitle}</h2>
          <Link href="/admin/businesses?state=ending" className={seeAll}>{t.admin.seeAll}</Link>
        </div>
        <BusinessTable rows={ending.data ?? []} t={t} lang={lang} empty={t.admin.endingEmpty} />
      </section>
      <section aria-labelledby="latest">
        <div className="mb-3 flex items-baseline justify-between gap-4">
          <h2 id="latest" className="text-lg font-semibold text-white">{t.admin.latestTitle}</h2>
          <Link href="/admin/businesses" className={seeAll}>{t.admin.seeAll}</Link>
        </div>
        <BusinessTable rows={latest.data ?? []} t={t} lang={lang} empty={t.admin.noBusinesses} />
      </section>
    </div>
  );
}
