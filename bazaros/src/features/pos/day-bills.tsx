import "server-only";

import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { StatCard } from "@/features/shared/page-header";
import { localDigits } from "@/i18n/format";
import { getI18n } from "@/i18n/server";
import { isIsoDate } from "@/lib/dates";
import { fetchAll } from "@/lib/fetch-all";
import { formatBDT, sumPoisha, toPoisha } from "@/lib/money";
import { canManage } from "@/lib/permissions";
import { businessToday } from "@/lib/queries";
import type { Workspace } from "@/lib/session";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { BillsTable, type BillRow } from "./bills-view";

function shiftDay(day: string, delta: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

/** One day's synced POS bills with day navigation. Shown on /app/pos/bills and on the invoices page's counter tab. */
export async function DayBills({
  workspace,
  requestedDate,
  dayHref,
}: {
  workspace: Workspace;
  requestedDate: string | undefined;
  dayHref: (date: string) => string;
}) {
  const { t, lang } = await getI18n();
  const today = businessToday();
  const date = isIsoDate(requestedDate) && requestedDate <= today ? requestedDate : today;
  const supabase = await getSupabaseServerClient();
  const sales = await fetchAll((from, to) => supabase
    .from("sales")
    .select("id, receipt_no, sold_at, total, status, void_reason, contact:contacts(name, name_bn), sale_payments(method, amount)")
    .eq("business_id", workspace.businessId)
    .eq("business_date", date)
    .order("sold_at", { ascending: false })
    .order("id")
    .range(from, to));

  const rows: BillRow[] = sales.map((s) => ({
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
    <>
      <div className="mb-6 flex items-center gap-2">
        <Link href={dayHref(shiftDay(date, -1))} aria-label={t.bills.prevDay} className={navBtn}>
          <ChevronLeft aria-hidden className="size-4" />
        </Link>
        <span className="min-w-40 text-center font-semibold text-white" data-testid="bills-date">{dayLabel}</span>
        {date < today ? (
          <Link href={dayHref(shiftDay(date, 1))} aria-label={t.bills.nextDay} className={navBtn}>
            <ChevronRight aria-hidden className="size-4" />
          </Link>
        ) : null}
      </div>
      <div className="mb-6 grid gap-4 sm:grid-cols-2">
        <StatCard label={t.bills.count} value={localDigits(live.length, lang)} />
        <StatCard label={t.bills.dayTotal} value={formatBDT(total, { lang })} tone="brand" />
      </div>
      <BillsTable rows={rows} canVoid={canManage(workspace.role)} date={date} />
    </>
  );
}
