import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { AddExpenseButton, ExpensesTable, type ExpenseRow } from "@/features/expenses/expenses-view";
import { PageHeader, StatCard } from "@/features/shared/page-header";
import { getI18n } from "@/i18n/server";
import { isIsoMonth } from "@/lib/dates";
import { fetchAll, rowsOf } from "@/lib/fetch-all";
import { formatBDT, sumPoisha, toPoisha, type Poisha } from "@/lib/money";
import { canAccount, canManage } from "@/lib/permissions";
import { businessToday, getAccounts } from "@/lib/queries";
import { requireSection } from "@/features/workspace/guard";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.app.sections.expenses, robots: { index: false } };
}

function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export default async function ExpensesPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const [{ t, lang }, { workspace }, params] = await Promise.all([getI18n(), requireSection("expenses"), searchParams]);
  const today = businessToday();
  const month = isIsoMonth(params.month) ? params.month : today.slice(0, 7);
  const start = `${month}-01`;
  const end = `${shiftMonth(month, 1)}-01`;
  const supabase = await getSupabaseServerClient();
  const biz = workspace.businessId;

  const [expenses, categories, accounts] = await Promise.all([
    fetchAll((from, to) => supabase
      .from("expenses")
      .select("id, expense_no, expense_date, category_id, account_id, description, amount, status")
      .eq("business_id", biz)
      .gte("expense_date", start)
      .lt("expense_date", end)
      .order("expense_date", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, to)),
    supabase.from("expense_categories").select("id, name, name_bn").eq("business_id", biz).eq("is_active", true).order("name"),
    getAccounts(biz),
  ]);
  const activeCategories = rowsOf(categories);
  const catName = new Map(activeCategories.map((c) => [c.id, lang === "bn" && c.name_bn ? c.name_bn : c.name]));
  const accName = new Map(accounts.map((a) => [a.id, lang === "bn" && a.nameBn ? a.nameBn : a.name]));
  const rows: ExpenseRow[] = expenses.map((e) => ({
    id: e.id,
    no: e.expense_no,
    date: e.expense_date,
    category: catName.get(e.category_id) ?? "",
    account: accName.get(e.account_id) ?? "",
    description: e.description,
    amount: e.amount,
    voided: e.status === "voided",
  }));
  const live = rows.filter((r) => !r.voided);
  const total = sumPoisha(live.map((r) => toPoisha(r.amount)));
  const byCategory = new Map<string, Poisha>();
  for (const r of live) byCategory.set(r.category, ((byCategory.get(r.category) ?? 0) + toPoisha(r.amount)) as Poisha);
  const breakdown = [...byCategory.entries()].sort((a, b) => b[1] - a[1]);
  const monthLabel = new Intl.DateTimeFormat(lang === "bn" ? "bn-BD" : "en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${start}T00:00:00Z`));

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title={t.app.sections.expenses}
        actions={
          canAccount(workspace.role) ? (
            <AddExpenseButton
              categories={activeCategories.map((c) => ({ id: c.id, name: lang === "bn" && c.name_bn ? c.name_bn : c.name }))}
              accounts={accounts}
              today={today}
            />
          ) : null
        }
      />
      <div className="mb-6 flex items-center gap-2">
        <Link href={`/app/expenses?month=${shiftMonth(month, -1)}`} aria-label="←" className="rounded-full border border-white/10 p-2 text-slate-300 hover:border-brand-400/50 hover:text-white">
          <ChevronLeft aria-hidden className="size-4" />
        </Link>
        <span className="min-w-40 text-center font-semibold text-white" data-testid="expense-month">{monthLabel}</span>
        <Link href={`/app/expenses?month=${shiftMonth(month, 1)}`} aria-label="→" className="rounded-full border border-white/10 p-2 text-slate-300 hover:border-brand-400/50 hover:text-white">
          <ChevronRight aria-hidden className="size-4" />
        </Link>
      </div>
      <div className="mb-6 grid grid-cols-1 gap-4 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <StatCard label={t.expenses.total} value={formatBDT(total, { lang })} tone="bad" testId="expense-total" />
        <div className="glass-card p-5">
          <p className="mb-3 text-sm text-slate-400">{t.expenses.byCategory}</p>
          {breakdown.length === 0 ? (
            <p className="text-sm text-slate-400">{t.expenses.noExpenses}</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {breakdown.map(([name, amount]) => (
                <li key={name} className="grid grid-cols-[8rem_1fr_7rem] items-center gap-3 text-sm">
                  <span className="truncate text-slate-200">{name}</span>
                  <span className="h-2 overflow-hidden rounded-full bg-white/10">
                    <span className="block h-full rounded-full bg-gradient-to-r from-brand-400 to-violet-400" style={{ width: `${Math.max(4, (amount / total) * 100)}%` }} />
                  </span>
                  <span className="text-right tabular-nums text-white">{formatBDT(amount, { lang, decimals: "auto" })}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <ExpensesTable rows={rows} canVoid={canManage(workspace.role)} month={month} />
    </div>
  );
}
