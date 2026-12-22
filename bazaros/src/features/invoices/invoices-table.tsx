"use client";

import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { ExportMenu } from "@/features/shared/export-menu";
import { EmptyRow, Table, Td, Th } from "@/features/shared/page-header";
import { useI18n } from "@/i18n/client";
import { formatBDT, toBanglaDigits, toPoisha } from "@/lib/money";

export interface InvoiceRow {
  id: string;
  invoiceNo: string;
  customer: string;
  issueDate: string;
  dueDate: string | null;
  total: number;
  paid: number;
  balance: number;
  status: string;
}

const STATUS_VARIANT: Record<string, "success" | "warning" | "danger" | "secondary" | "default"> = {
  paid: "success",
  partially_paid: "default",
  unpaid: "warning",
  overdue: "danger",
  void: "secondary",
};

/** counterBillsHref: set when a shop with a counter has no invoices, to point it to its counter bills. */
export function InvoicesTable({ rows, counterBillsHref }: { rows: InvoiceRow[]; counterBillsHref?: string }) {
  const { t, lang } = useI18n();
  const money = (n: number) => formatBDT(toPoisha(n), { lang });
  const d = (s: string | null) => (s ? (lang === "bn" ? toBanglaDigits(s) : s) : "—");
  const label = (s: string) => (s in t.invoices.statuses ? t.invoices.statuses[s as keyof typeof t.invoices.statuses] : s);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex justify-end">
        <ExportMenu
          filename="invoices"
          headers={[t.invoices.invoiceNo, t.invoices.customer, t.invoices.issueDate, t.invoices.dueDate, t.invoices.total, t.invoices.paid, t.invoices.balance, t.ui.status]}
          rows={rows.map((r) => [r.invoiceNo, r.customer, r.issueDate, r.dueDate, r.total, r.paid, r.balance, label(r.status)])}
        />
      </div>
      <Table>
        <thead>
          <tr>
            <Th>{t.invoices.invoiceNo}</Th>
            <Th>{t.invoices.customer}</Th>
            <Th>{t.invoices.issueDate}</Th>
            <Th align="right">{t.invoices.total}</Th>
            <Th align="right">{t.invoices.balance}</Th>
            <Th>{t.ui.status}</Th>
          </tr>
        </thead>
        <tbody data-testid="invoice-rows">
          {rows.length === 0 ? (
            <EmptyRow colSpan={6}>
              {t.invoices.noInvoices}
              {counterBillsHref ? (
                <span className="mt-2 block">
                  {t.invoices.counterHint}{" "}
                  <Link href={counterBillsHref} className="font-semibold text-brand-300 hover:underline">{t.invoices.counterBills}</Link>
                </span>
              ) : null}
            </EmptyRow>
          ) : (
            rows.map((r) => (
              <tr key={r.id} className="hover:bg-white/[0.02]">
                <Td><Link href={`/app/invoices/${r.id}`} className="font-semibold text-brand-300 hover:underline">{r.invoiceNo}</Link></Td>
                <Td className="text-white">{r.customer}</Td>
                <Td className="text-slate-400">{d(r.issueDate)}</Td>
                <Td align="right" className="text-white">{money(r.total)}</Td>
                <Td align="right" className={r.balance > 0 && r.status !== "void" ? "font-semibold text-amber-200" : "text-slate-400"}>{money(r.balance)}</Td>
                <Td><Badge variant={STATUS_VARIANT[r.status] ?? "secondary"}>{label(r.status)}</Badge></Td>
              </tr>
            ))
          )}
        </tbody>
      </Table>
    </div>
  );
}
