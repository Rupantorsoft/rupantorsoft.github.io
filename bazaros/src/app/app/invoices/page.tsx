import type { Metadata } from "next";
import Link from "next/link";
import { FilePlus2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InvoicesTable, type InvoiceRow } from "@/features/invoices/invoices-table";
import { DayBills } from "@/features/pos/day-bills";
import { PageHeader, StatCard } from "@/features/shared/page-header";
import { SegmentedLinks } from "@/features/shared/segmented-links";
import { getI18n } from "@/i18n/server";
import { formatBDT, sumPoisha, toPoisha } from "@/lib/money";
import { canAccount } from "@/lib/permissions";
import { requireSection } from "@/features/workspace/guard";
import { SECTIONS } from "@/features/workspace/sections";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.app.sections.invoices, robots: { index: false } };
}

const FILTERS = ["all", "unpaid", "overdue", "paid", "void"] as const;

export default async function InvoicesPage({ searchParams }: { searchParams: Promise<{ status?: string; view?: string; date?: string }> }) {
  const [{ t, lang }, { workspace }, params] = await Promise.all([getI18n(), requireSection("invoices"), searchParams]);
  // Counter (POS) sales are bills, not invoices: shops with a counter see them in their own tab.
  const hasCounter = SECTIONS.pos.modes.includes(workspace.businessType);
  const supabase = await getSupabaseServerClient();
  const biz = workspace.businessId;
  let counterView = hasCounter && params.view === "counter";
  if (hasCounter && !params.view && !params.status) {
    // A shop that has never made an invoice lands on its counter bills instead of an empty list.
    const first = await supabase.from("invoices").select("id").eq("business_id", biz).limit(1);
    if (first.error) throw new Error(first.error.message);
    counterView = first.data.length === 0;
  }
  const invoicesHref = hasCounter ? "/app/invoices?view=invoices" : "/app/invoices";
  const header = (
    <>
      <PageHeader
        title={t.app.sections.invoices}
        actions={
          canAccount(workspace.role) ? (
            <Button asChild>
              <Link href="/app/invoices/new"><FilePlus2 aria-hidden />{t.invoices.new}</Link>
            </Button>
          ) : null
        }
      />
      {hasCounter ? (
        <SegmentedLinks
          label={t.app.sections.invoices}
          items={[
            { href: invoicesHref, label: t.app.sections.invoices, current: !counterView },
            { href: "/app/invoices?view=counter", label: t.invoices.counterBills, current: counterView, testId: "counter-bills-tab" },
          ]}
        />
      ) : null}
    </>
  );
  if (counterView) {
    return (
      <div className="mx-auto max-w-6xl">
        {header}
        <p className="mb-6 text-slate-400">{t.bills.intro}</p>
        <DayBills workspace={workspace} requestedDate={params.date} dayHref={(date) => `/app/invoices?view=counter&date=${date}`} />
      </div>
    );
  }

  const filter = (FILTERS as readonly string[]).includes(params.status ?? "") ? (params.status as (typeof FILTERS)[number]) : "all";
  const [invoices, contacts] = await Promise.all([
    supabase
      .from("v_invoice_balances")
      .select("invoice_id, invoice_no, contact_id, issue_date, due_date, total, amount_paid, balance_due, payment_status")
      .eq("business_id", biz)
      .order("issue_date", { ascending: false })
      .order("invoice_no", { ascending: false })
      .limit(2000),
    supabase.from("contacts").select("id, name, name_bn").eq("business_id", biz).eq("contact_type", "customer"),
  ]);
  if (invoices.error) throw new Error(invoices.error.message);
  const names = new Map((contacts.data ?? []).map((c) => [c.id, lang === "bn" && c.name_bn ? c.name_bn : c.name]));
  const all: InvoiceRow[] = (invoices.data ?? []).map((i) => ({
    id: i.invoice_id,
    invoiceNo: i.invoice_no,
    customer: names.get(i.contact_id) ?? "",
    issueDate: i.issue_date,
    dueDate: i.due_date,
    total: i.total,
    paid: i.amount_paid ?? 0,
    balance: i.balance_due ?? 0,
    status: i.payment_status ?? "unpaid",
  }));
  const rows = all.filter((r) =>
    filter === "all" ? true : filter === "unpaid" ? ["unpaid", "partially_paid", "overdue"].includes(r.status) : r.status === filter,
  );
  const open = all.filter((r) => r.status !== "void");
  const receivable = sumPoisha(open.map((r) => toPoisha(r.balance)));
  const overdue = sumPoisha(open.filter((r) => r.status === "overdue").map((r) => toPoisha(r.balance)));
  const label = { all: t.ui.all, unpaid: t.invoices.statuses.unpaid, overdue: t.invoices.statuses.overdue, paid: t.invoices.statuses.paid, void: t.invoices.statuses.void };

  return (
    <div className="mx-auto max-w-6xl">
      {header}
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard label={t.contacts.totalDue} value={formatBDT(receivable, { lang })} tone={receivable > 0 ? "warn" : "good"} />
        <StatCard label={t.invoices.statuses.overdue} value={formatBDT(overdue, { lang })} tone={overdue > 0 ? "bad" : "good"} />
      </div>
      <SegmentedLinks
        label={t.ui.status}
        items={FILTERS.map((f) => ({ href: f === "all" ? invoicesHref : `/app/invoices?status=${f}`, label: label[f], current: filter === f }))}
      />
      <InvoicesTable rows={rows} counterBillsHref={hasCounter && all.length === 0 ? "/app/invoices?view=counter" : undefined} />
    </div>
  );
}
