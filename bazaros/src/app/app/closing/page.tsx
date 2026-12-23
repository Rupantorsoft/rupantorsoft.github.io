import type { Metadata } from "next";
import { CloseResult, CloseShiftForm, OpenShiftForm, type DrawerInfo, type OpenSession } from "@/features/closing/closing-panel";
import { LiveRefresh } from "@/features/shared/live-refresh";
import { EmptyRow, PageHeader, StatCard, Table, Td, Th } from "@/features/shared/page-header";
import { formatDateTime } from "@/i18n/date";
import { getI18n } from "@/i18n/server";
import { rowsOf } from "@/lib/fetch-all";
import { formatBDT, sumPoisha, toPoisha } from "@/lib/money";
import { businessToday } from "@/lib/queries";
import { requireSection } from "@/features/workspace/guard";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.app.sections.closing, robots: { index: false } };
}

export default async function ClosingPage({ searchParams }: { searchParams: Promise<{ closed?: string }> }) {
  const [{ t, lang }, { workspace }, params] = await Promise.all([getI18n(), requireSection("closing"), searchParams]);
  const supabase = await getSupabaseServerClient();
  const biz = workspace.businessId;
  const today = businessToday();

  const [drawerRows, sessionRows, salesRows, memberRows] = await Promise.all([
    supabase.from("v_account_balances").select("account_id, name, name_bn, balance").eq("business_id", biz).eq("account_type", "cash_drawer").eq("is_active", true),
    supabase
      .from("v_register_sessions")
      .select("id, account_id, status, opened_at, opened_by, opening_float, expected_cash_live, closed_at, expected_cash, counted_cash, variance")
      .eq("business_id", biz)
      .order("opened_at", { ascending: false })
      .limit(15),
    supabase.from("v_sales_by_method").select("method, amount, sale_count").eq("business_id", biz).eq("business_date", today),
    supabase.from("business_members").select("user_id, display_name, role").eq("business_id", biz),
  ]);
  const drawers = rowsOf(drawerRows);
  const sessions = rowsOf(sessionRows);
  const todaySales = rowsOf(salesRows);
  const members = rowsOf(memberRows);
  // Who opened the shift: their display name, else their role ("Owner", "Cashier").
  const memberName = new Map(members.map((m) => [m.user_id, m.display_name ?? t.app.role[m.role]]));
  const drawerInfo: DrawerInfo[] = drawers.map((d) => ({ accountId: d.account_id!, name: lang === "bn" && d.name_bn ? d.name_bn : d.name!, balance: d.balance ?? 0 }));
  const open = sessions.find((s) => s.status === "open");
  const openSession: OpenSession | null = open
    ? {
        id: open.id!,
        accountId: open.account_id!,
        openedAt: open.opened_at!,
        openedBy: memberName.get(open.opened_by!) ?? "—",
        openingFloat: open.opening_float ?? 0,
        expectedLive: open.expected_cash_live ?? 0,
      }
    : null;
  const history = sessions.filter((s) => s.status === "closed");
  const justClosed = params.closed ? history.find((s) => s.id === params.closed) : undefined;
  const salesTotal = sumPoisha(todaySales.map((s) => toPoisha(s.amount ?? 0)));
  const money = (n: number) => formatBDT(toPoisha(n), { lang });

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title={t.app.sections.closing} description={<LiveRefresh businessId={biz} tables={["cash_ledger", "register_sessions"]} />} />

      <section className="mb-8">
        <h2 className="mb-3 text-lg font-semibold text-white">{t.closing.todaySales}</h2>
        <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
          <StatCard label={t.ui.total} value={formatBDT(salesTotal, { lang, decimals: "auto" })} tone="brand" testId="today-sales" />
          {todaySales.map((s) => (
            <StatCard key={s.method!} label={t.pos.methods[s.method!]} value={formatBDT(toPoisha(s.amount ?? 0), { lang, decimals: "auto" })} tone={s.method === "due" ? "warn" : "default"} />
          ))}
        </div>
        {todaySales.length === 0 ? <p className="mt-2 text-sm text-slate-500">{t.closing.noSales}</p> : null}
      </section>

      <section className="mb-8">
        {justClosed ? <CloseResult expected={justClosed.expected_cash ?? 0} counted={justClosed.counted_cash ?? 0} variance={justClosed.variance ?? 0} /> : null}
        {drawerInfo.length === 0 ? (
          <p className="text-slate-400">{t.closing.noDrawer}</p>
        ) : openSession ? (
          <CloseShiftForm session={openSession} businessId={biz} />
        ) : (
          <OpenShiftForm drawers={drawerInfo} />
        )}
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold text-white">{t.closing.history}</h2>
        <Table>
          <thead>
            <tr>
              <Th>{t.closing.opening}</Th>
              <Th>{t.closing.closedAt}</Th>
              <Th align="right">{t.closing.expected}</Th>
              <Th align="right">{t.closing.counted}</Th>
              <Th align="right">{t.closing.variance}</Th>
            </tr>
          </thead>
          <tbody>
            {history.length === 0 ? (
              <EmptyRow colSpan={5}>{t.closing.noSessions}</EmptyRow>
            ) : (
              history.map((s) => (
                <tr key={s.id}>
                  <Td className="text-slate-400">{s.opened_at ? formatDateTime(s.opened_at, lang) : ""}</Td>
                  <Td className="text-slate-400">{s.closed_at ? formatDateTime(s.closed_at, lang) : ""}</Td>
                  <Td align="right">{money(s.expected_cash ?? 0)}</Td>
                  <Td align="right">{money(s.counted_cash ?? 0)}</Td>
                  <Td align="right" className={cn("font-semibold", (s.variance ?? 0) === 0 ? "text-emerald-300" : "text-rose-300")}>
                    {(s.variance ?? 0) === 0 ? t.closing.exact : money(s.variance ?? 0)}
                  </Td>
                </tr>
              ))
            )}
          </tbody>
        </Table>
      </section>
    </div>
  );
}
