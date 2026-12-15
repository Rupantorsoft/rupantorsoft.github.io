import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";
import { BillsTable, type BillRow } from "@/features/pos/bills-view";
import { PageHeader, StatCard } from "@/features/shared/page-header";
import { requireSection } from "@/features/workspace/guard";
import { getI18n } from "@/i18n/server";
import { localDigits } from "@/i18n/format";
import { formatBDT, sumPoisha, toPoisha } from "@/lib/money";
import { canManage } from "@/lib/permissions";
import { businessToday } from "@/lib/queries";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.bills.title, robots: { index: false } };
}

function shiftDay(day: string, delta: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

/** The day's POS bills (synced to the server), with void for owners and managers. */
export default async function BillsPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const [{ t, lang }, { workspace }, params] = await Promise.all([getI18n(), requireSection("pos"), searchParams]);
  const today = businessToday();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(params.date ?? "") && params.date! <= today ? params.date! : today;
  const supabase = await getSupabaseServerClient();
  const { data, error } = await supabase
    .from("sales")
    .select("id, receipt_no, sold_at, total, status, void_reason, contact:contacts(name, name_bn), sale_payments(method, amount)")
    .eq("business_id", workspace.businessId)
    .eq("business_date", date)
    .order("sold_at", { ascending: false })
    .limit(500);
  if (error) throw new Error(error.message);

  const rows: BillRow[] = (data ?? []).map((s) => ({
    id: s.id,
    receiptNo: s.receipt_no,
    soldAt: s.sold_at,
    customer: s.contact ? (lang === "bn" && s.contact.name_bn ? s.contact.name_bn : s.contact.name) : null,
    total: s.total,
    voided: s.status === "voided",
    voidReason: s.void_reason,
    payments: s.sale_payments,
  }));
  const live = rows.filter((r) => !r.voided);
  const total = sumPoisha(live.map((r) => toPoisha(String(r.total))));
  const dayLabel = new Intl.DateTimeFormat(lang === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
  const navBtn = "rounded-full border border-white/10 p-2 text-slate-300 hover:border-brand-400/50 hover:text-white";

  return (
    <div className="mx-auto max-w-6xl">
      <Link href="/app/pos" className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-white">
        <ArrowLeft aria-hidden className="size-4" />
        {t.app.sections.pos}
      </Link>
      <PageHeader title={t.bills.title} description={t.bills.intro} className="mt-2" />
      <div className="mb-6 flex items-center gap-2">
        <Link href={`/app/pos/bills?date=${shiftDay(date, -1)}`} aria-label={t.bills.prevDay} className={navBtn}>
          <ChevronLeft aria-hidden className="size-4" />
        </Link>
        <span className="min-w-40 text-center font-semibold text-white" data-testid="bills-date">{dayLabel}</span>
        {date < today ? (
          <Link href={`/app/pos/bills?date=${shiftDay(date, 1)}`} aria-label={t.bills.nextDay} className={navBtn}>
            <ChevronRight aria-hidden className="size-4" />
          </Link>
        ) : null}
      </div>
      <div className="mb-6 grid gap-4 sm:grid-cols-2">
        <StatCard label={t.bills.count} value={localDigits(live.length, lang)} />
        <StatCard label={t.bills.dayTotal} value={formatBDT(total, { lang })} tone="brand" />
      </div>
      <BillsTable rows={rows} canVoid={canManage(workspace.role)} date={date} />
    </div>
  );
}
