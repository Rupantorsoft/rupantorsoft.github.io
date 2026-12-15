"use client";

import { Ban } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ExportMenu } from "@/features/shared/export-menu";
import { Field, FormDialog } from "@/features/shared/form-dialog";
import { EmptyRow, Table, Td, Th } from "@/features/shared/page-header";
import { useI18n } from "@/i18n/client";
import { formatTime } from "@/i18n/date";
import { formatBDT, toPoisha } from "@/lib/money";
import { cn } from "@/lib/utils";
import { voidSaleAction } from "./bills-actions";

export interface BillRow {
  id: string;
  receiptNo: string;
  soldAt: string;
  customer: string | null;
  total: number;
  voided: boolean;
  voidReason: string | null;
  payments: { method: "cash" | "bkash" | "nagad" | "bank" | "due"; amount: number }[];
}

export function BillsTable({ rows, canVoid, date }: { rows: BillRow[]; canVoid: boolean; date: string }) {
  const { t, lang } = useI18n();
  const money = (v: number) => formatBDT(toPoisha(String(v)), { lang });
  const pays = (r: BillRow) => r.payments.map((p) => `${t.pos.methods[p.method]} ${money(p.amount)}`).join(" · ");
  return (
    <>
      <div className="mb-3 flex justify-end">
        <ExportMenu
          filename={`bills-${date}`}
          headers={[t.bills.time, t.bills.receipt, t.bills.customer, t.bills.payments, t.ui.total, t.ui.status]}
          rows={rows.map((r) => [formatTime(r.soldAt, lang), r.receiptNo, r.customer ?? "", pays(r), r.total, r.voided ? t.bills.voided : t.bills.completed])}
        />
      </div>
      <Table>
        <thead>
          <tr>
            <Th>{t.bills.time}</Th>
            <Th>{t.bills.receipt}</Th>
            <Th>{t.bills.customer}</Th>
            <Th>{t.bills.payments}</Th>
            <Th align="right">{t.ui.total}</Th>
            <Th>{t.ui.status}</Th>
            {canVoid ? <Th><span className="sr-only">{t.ui.actions}</span></Th> : null}
          </tr>
        </thead>
        <tbody data-testid="bill-rows">
          {rows.length === 0 ? (
            <EmptyRow colSpan={canVoid ? 7 : 6}>{t.bills.empty}</EmptyRow>
          ) : (
            rows.map((r) => (
              <tr key={r.id} data-receipt={r.receiptNo} data-status={r.voided ? "voided" : "completed"} className={cn(r.voided && "opacity-60")}>
                <Td className="whitespace-nowrap text-slate-400">{formatTime(r.soldAt, lang)}</Td>
                <Td className="whitespace-nowrap font-mono text-xs text-slate-200">{r.receiptNo}</Td>
                <Td className="whitespace-nowrap">{r.customer ?? <span className="text-slate-500">{t.pos.walkIn}</span>}</Td>
                <Td className="text-slate-300">
                  {r.payments.map((p, i) => (
                    <span key={i} className="block whitespace-nowrap">{t.pos.methods[p.method]} {money(p.amount)}</span>
                  ))}
                </Td>
                <Td align="right" className={cn("font-semibold text-white", r.voided && "line-through")}>{money(r.total)}</Td>
                <Td>
                  {r.voided ? (
                    <Badge variant="danger" title={r.voidReason ?? undefined}>{t.bills.voided}</Badge>
                  ) : (
                    <Badge variant="success">{t.bills.completed}</Badge>
                  )}
                </Td>
                {canVoid ? (
                  <Td align="right">
                    {r.voided ? null : (
                      <FormDialog
                        title={t.bills.voidTitle}
                        description={`${r.receiptNo} · ${money(r.total)} · ${t.bills.voidNote}`}
                        submitLabel={t.bills.void}
                        action={voidSaleAction}
                        trigger={(open) => (
                          <Button type="button" size="sm" variant="ghost" onClick={open} aria-label={`${t.bills.void}: ${r.receiptNo}`}>
                            <Ban aria-hidden />
                          </Button>
                        )}
                      >
                        <input type="hidden" name="sale_id" value={r.id} />
                        <Field label={t.ui.reason} htmlFor={`sv-${r.id}`}>
                          <Input id={`sv-${r.id}`} name="reason" required maxLength={200} autoFocus />
                        </Field>
                      </FormDialog>
                    )}
                  </Td>
                ) : null}
              </tr>
            ))
          )}
        </tbody>
      </Table>
    </>
  );
}
