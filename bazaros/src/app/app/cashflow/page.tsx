import type { Metadata } from "next";
import { CodTable, LedgerTable, ManualEntryButton, TransferButton, type CodRow, type LedgerRow } from "@/features/cashflow/cashflow-actions";
import { FlowChart, type FlowPoint } from "@/features/cashflow/flow-chart";
import { LiveRefresh } from "@/features/shared/live-refresh";
import { PageHeader, StatCard } from "@/features/shared/page-header";
import { getI18n } from "@/i18n/server";
import { fetchAll, rowsOf } from "@/lib/fetch-all";
import { formatBDT, sumPoisha, toPoisha, type Poisha } from "@/lib/money";
import { canAccount, canManage } from "@/lib/permissions";
import { businessToday, getAccounts } from "@/lib/queries";
import { requireSection } from "@/features/workspace/guard";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.app.sections.cashflow, robots: { index: false } };
}

/** "Cash Drawer · Cash", but just "bKash" when the name already says it. */
function accountCardLabel(name: string, typeLabel: string): string {
  return name.toLowerCase().includes(typeLabel.toLowerCase()) ? name : `${name} · ${typeLabel}`;
}

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export default async function CashflowPage() {
  const [{ t, lang }, { workspace }] = await Promise.all([getI18n(), requireSection("cashflow")]);
  const supabase = await getSupabaseServerClient();
  const biz = workspace.businessId;
  const today = businessToday();
  const from = addDays(today, -29);
  const monthStart = `${today.slice(0, 7)}-01`;

  const [balances, flows, pl, ledger, cod, recipients, accounts] = await Promise.all([
    supabase.from("v_account_balances").select("account_id, name, name_bn, account_type, balance, is_active").eq("business_id", biz).order("account_type"),
    supabase.from("v_daily_cash_flow").select("flow_date, inflow, outflow").eq("business_id", biz).gte("flow_date", from),
    supabase
      .from("v_profit_and_loss")
      .select("total_revenue, cogs, gross_profit, operating_expenses, inventory_losses, courier_fees, net_profit")
      .eq("business_id", biz)
      .gte("period_date", monthStart),
    supabase.from("cash_ledger").select("id, occurred_at, entry_type, account_id, amount, memo").eq("business_id", biz).order("occurred_at", { ascending: false }).order("id", { ascending: false }).limit(60),
    workspace.businessType === "retail"
      ? fetchAll((from, to) => supabase.from("v_cod_receivables").select("cod_shipment_id, receipt_no, courier_name, tracking_code, delivery_zone, status, cod_amount").eq("business_id", biz).order("business_date", { ascending: false }).order("cod_shipment_id").range(from, to))
      : [],
    // The recipients of the same open deliveries (the view doesn't return them).
    workspace.businessType === "retail"
      ? fetchAll((from, to) => supabase.from("cod_shipments").select("id, recipient_name, recipient_phone").eq("business_id", biz).in("status", ["pending", "dispatched", "delivered"]).order("id").range(from, to))
      : [],
    getAccounts(biz),
  ]);

  // 30 days, oldest first, every day present (a day with no money movement is a real zero).
  const byDay = new Map<string, { inflow: Poisha; outflow: Poisha }>();
  for (const f of rowsOf(flows)) {
    if (!f.flow_date) continue;
    const cur = byDay.get(f.flow_date) ?? { inflow: 0 as Poisha, outflow: 0 as Poisha };
    byDay.set(f.flow_date, { inflow: (cur.inflow + toPoisha(f.inflow ?? 0)) as Poisha, outflow: (cur.outflow + toPoisha(f.outflow ?? 0)) as Poisha });
  }
  const series: FlowPoint[] = Array.from({ length: 30 }, (_, i) => {
    const date = addDays(from, i);
    const v = byDay.get(date);
    return { date, inflow: (v?.inflow ?? 0) / 100, outflow: (v?.outflow ?? 0) / 100 };
  });

  const months = rowsOf(pl);
  const sum = (k: "total_revenue" | "cogs" | "gross_profit" | "operating_expenses" | "inventory_losses" | "courier_fees" | "net_profit") =>
    sumPoisha(months.map((r) => toPoisha(r[k] ?? 0)));
  const money = (p: Poisha) => formatBDT(p, { lang, decimals: "auto" });
  const accName = new Map(accounts.map((a) => [a.id, lang === "bn" && a.nameBn ? a.nameBn : a.name]));
  const ledgerRows: LedgerRow[] = rowsOf(ledger).map((l) => ({ id: l.id, occurredAt: l.occurred_at, type: l.entry_type, account: accName.get(l.account_id) ?? "", amount: l.amount, memo: l.memo }));

  const rec = new Map(recipients.map((r) => [r.id, r]));
  const codRows: CodRow[] = cod.map((c) => ({
    id: c.cod_shipment_id,
    receiptNo: c.receipt_no,
    courier: c.courier_name,
    tracking: c.tracking_code,
    zone: c.delivery_zone,
    status: c.status,
    amount: c.cod_amount,
    recipient: rec.get(c.cod_shipment_id)?.recipient_name ?? null,
    phone: rec.get(c.cod_shipment_id)?.recipient_phone ?? null,
  }));
  const activeBalances = rowsOf(balances).filter((b) => b.is_active);
  const totalBalance = sumPoisha(activeBalances.map((b) => toPoisha(b.balance ?? 0)));

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title={t.app.sections.cashflow}
        description={<LiveRefresh businessId={biz} />}
        actions={
          <>
            {canAccount(workspace.role) ? <TransferButton accounts={accounts} /> : null}
            {canManage(workspace.role) ? <ManualEntryButton accounts={accounts} /> : null}
          </>
        }
      />

      <h2 className="sr-only">{t.cashflow.balances}</h2>
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="balances">
        {activeBalances.map((b) => (
          <StatCard
            key={b.account_id}
            label={accountCardLabel(lang === "bn" && b.name_bn ? b.name_bn : b.name ?? "", t.labels.accountTypes[b.account_type])}
            value={formatBDT(toPoisha(b.balance ?? 0), { lang })}
            tone={(b.balance ?? 0) < 0 ? "bad" : "default"}
            testId={`balance-${b.account_type}`}
          />
        ))}
        <StatCard label={t.ui.total} value={formatBDT(totalBalance, { lang })} tone="brand" testId="balance-total" />
      </div>

      <div className="mb-8 grid gap-6 lg:grid-cols-[1fr_20rem]">
        <FlowChart data={series} />
        <div className="panel">
          <h2 className="mb-4 font-semibold text-white">{t.cashflow.monthPl}</h2>
          <dl className="flex flex-col gap-2 text-sm">
            {[
              [t.cashflow.revenue, sum("total_revenue")],
              [t.cashflow.cogs, -sum("cogs")],
              [t.cashflow.grossProfit, sum("gross_profit")],
              [t.cashflow.opExpenses, -sum("operating_expenses")],
              [t.cashflow.losses, -(sum("inventory_losses") + sum("courier_fees"))],
            ].map(([label, value]) => (
              <div key={label as string} className="flex justify-between">
                <dt className="text-slate-400">{label}</dt>
                <dd className="tabular-nums text-slate-200">{money(value as Poisha)}</dd>
              </div>
            ))}
            <div className="mt-2 flex justify-between border-t border-white/10 pt-3 text-base font-semibold">
              <dt className="text-white">{t.cashflow.netProfit}</dt>
              <dd className={sum("net_profit") >= 0 ? "tabular-nums text-emerald-300" : "tabular-nums text-rose-300"} data-testid="net-profit">{money(sum("net_profit"))}</dd>
            </div>
          </dl>
        </div>
      </div>

      {workspace.businessType === "retail" ? (
        <section className="mb-8">
          <h2 className="mb-3 text-lg font-semibold text-white">{t.cod.title}</h2>
          <CodTable rows={codRows} accounts={accounts} canSettle={canAccount(workspace.role)} />
        </section>
      ) : null}

      <LedgerTable rows={ledgerRows} />
    </div>
  );
}
