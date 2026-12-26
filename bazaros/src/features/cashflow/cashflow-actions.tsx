"use client";

import { useState } from "react";
import { ArrowLeftRight, CircleDollarSign, PackageCheck, Truck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { ExportMenu } from "@/features/shared/export-menu";
import { Field, FormDialog } from "@/features/shared/form-dialog";
import type { AccountOption } from "@/features/shared/money-dialog";
import { EmptyRow, Table, Td, Th } from "@/features/shared/page-header";
import { useI18n } from "@/i18n/client";
import { localizeMemo } from "@/lib/ledger-memo";
import { formatDateTime } from "@/i18n/date";
import { sheetDateTime } from "@/lib/dates";
import { formatBDT, poishaToInput, toBanglaDigits, toPoisha } from "@/lib/money";
import { cn } from "@/lib/utils";
import { codStatusAction, manualEntryAction, settleCodAction, transferAction } from "./actions";

const accountLabel = (a: AccountOption, lang: "en" | "bn") => (lang === "bn" && a.nameBn ? a.nameBn : a.name);

export function TransferButton({ accounts }: { accounts: AccountOption[] }) {
  const { t, lang } = useI18n();
  const [ref, setRef] = useState(() => crypto.randomUUID());
  return (
    <FormDialog
      title={t.cashflow.transferTitle}
      submitLabel={t.cashflow.transfer}
      action={transferAction}
      onSuccess={() => setRef(crypto.randomUUID())}
      trigger={(open) => (
        <Button type="button" variant="outline" onClick={open}>
          <ArrowLeftRight aria-hidden />
          {t.cashflow.transfer}
        </Button>
      )}
    >
      <input type="hidden" name="client_ref" value={ref} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t.cashflow.from} htmlFor="tr-from">
          <Select id="tr-from" name="from_account_id" defaultValue={accounts[0]?.id}>
            {accounts.map((a) => <option key={a.id} value={a.id}>{accountLabel(a, lang)}</option>)}
          </Select>
        </Field>
        <Field label={t.cashflow.to} htmlFor="tr-to">
          <Select id="tr-to" name="to_account_id" defaultValue={accounts[1]?.id}>
            {accounts.map((a) => <option key={a.id} value={a.id}>{accountLabel(a, lang)}</option>)}
          </Select>
        </Field>
        <Field label={`${t.ui.amount} ৳`} htmlFor="tr-amount">
          <Input id="tr-amount" name="amount" required inputMode="decimal" />
        </Field>
        <Field label={t.cashflow.memo} htmlFor="tr-memo" optional>
          <Input id="tr-memo" name="memo" maxLength={200} />
        </Field>
      </div>
    </FormDialog>
  );
}

export function ManualEntryButton({ accounts }: { accounts: AccountOption[] }) {
  const { t, lang } = useI18n();
  const [ref, setRef] = useState(() => crypto.randomUUID());
  return (
    <FormDialog
      title={t.cashflow.manualTitle}
      submitLabel={t.ui.save}
      action={manualEntryAction}
      onSuccess={() => setRef(crypto.randomUUID())}
      trigger={(open) => (
        <Button type="button" variant="outline" onClick={open}>
          <CircleDollarSign aria-hidden />
          {t.cashflow.manual}
        </Button>
      )}
    >
      <input type="hidden" name="client_ref" value={ref} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t.cashflow.entryType} htmlFor="me-type">
          <Select id="me-type" name="entry_type" defaultValue="opening_balance">
            {(["opening_balance", "owner_capital", "owner_drawing", "adjustment"] as const).map((k) => (
              <option key={k} value={k}>{t.labels.entryTypes[k]}</option>
            ))}
          </Select>
        </Field>
        <Field label={t.ui.account} htmlFor="me-account">
          <Select id="me-account" name="account_id" defaultValue={accounts[0]?.id}>
            {accounts.map((a) => <option key={a.id} value={a.id}>{accountLabel(a, lang)}</option>)}
          </Select>
        </Field>
        <Field label={`${t.ui.amount} ৳`} htmlFor="me-amount">
          <Input id="me-amount" name="amount" required inputMode="decimal" />
        </Field>
        <Field label={t.cashflow.memo} htmlFor="me-memo">
          <Input id="me-memo" name="memo" required maxLength={200} />
        </Field>
      </div>
    </FormDialog>
  );
}

export interface LedgerRow {
  id: number;
  occurredAt: string;
  type: keyof ReturnType<typeof useI18n>["t"]["labels"]["entryTypes"];
  account: string;
  amount: number;
  memo: string | null;
}

export function LedgerTable({ rows }: { rows: LedgerRow[] }) {
  const { t, lang } = useI18n();
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-white">{t.cashflow.ledger}</h2>
        <ExportMenu
          filename="cash-ledger"
          headers={[t.ui.date, t.cashflow.entryType, t.ui.account, t.cashflow.memo, t.ui.amount]}
          rows={rows.map((r) => [sheetDateTime(r.occurredAt), t.labels.entryTypes[r.type], r.account, localizeMemo(r.memo, t), r.amount])}
        />
      </div>
      <Table>
        <thead>
          <tr>
            <Th>{t.ui.date}</Th>
            <Th>{t.cashflow.entryType}</Th>
            <Th>{t.ui.account}</Th>
            <Th align="right">{t.ui.amount}</Th>
          </tr>
        </thead>
        <tbody data-testid="ledger-rows">
          {rows.length === 0 ? (
            <EmptyRow colSpan={4}>{t.cashflow.noEntries}</EmptyRow>
          ) : (
            rows.map((r) => (
              <tr key={r.id}>
                <Td className="whitespace-nowrap text-slate-400">{formatDateTime(r.occurredAt, lang)}</Td>
                <Td>
                  <span className="text-white">{t.labels.entryTypes[r.type]}</span>
                  {(() => {
                    const memo = localizeMemo(r.memo, t);
                    // Skip a note that only repeats the entry type ("Due collection" under "Due collected").
                    return memo && memo !== t.labels.entryTypes[r.type] && memo !== t.ledgerMemo.dueCollection ? (
                      <span className="block text-xs text-slate-400">{memo}</span>
                    ) : null;
                  })()}
                </Td>
                <Td className="text-slate-300">{r.account}</Td>
                <Td align="right" className={cn("font-semibold", r.amount >= 0 ? "text-emerald-300" : "text-rose-300")}>
                  {r.amount >= 0 ? "+" : "−"}
                  {formatBDT(toPoisha(Math.abs(r.amount)), { lang })}
                </Td>
              </tr>
            ))
          )}
        </tbody>
      </Table>
    </div>
  );
}

export interface CodRow {
  id: string;
  receiptNo: string;
  courier: string;
  tracking: string | null;
  zone: "inside_dhaka" | "outside_dhaka";
  status: "pending" | "dispatched" | "delivered" | "returned" | "settled";
  amount: number;
  recipient: string | null;
  phone: string | null;
}

export function CodTable({ rows, accounts, canSettle }: { rows: CodRow[]; accounts: AccountOption[]; canSettle: boolean }) {
  const { t, lang } = useI18n();
  const money = (n: number) => formatBDT(toPoisha(n), { lang });
  const next: Record<CodRow["status"], CodRow["status"] | null> = { pending: "dispatched", dispatched: "delivered", delivered: null, returned: null, settled: null };
  return (
    <Table>
      <thead>
        <tr>
          <Th>{t.pos.receipt.no}</Th>
          <Th>{t.cod.courier}</Th>
          <Th>{t.cod.recipient}</Th>
          <Th>{t.cod.status}</Th>
          <Th align="right">{t.cod.amount}</Th>
          <Th align="right">{t.ui.actions}</Th>
        </tr>
      </thead>
      <tbody data-testid="cod-rows">
        {rows.length === 0 ? (
          <EmptyRow colSpan={6}>{t.cod.none}</EmptyRow>
        ) : (
          rows.map((r) => {
            const nextStatus = next[r.status];
            return (
              <tr key={r.id}>
                <Td className="font-semibold text-white">{r.receiptNo}</Td>
                <Td>
                  {r.courier}
                  <span className="block text-xs text-slate-400">{t.cod.zones[r.zone]}{r.tracking ? ` · ${r.tracking}` : ""}</span>
                </Td>
                <Td className="text-slate-300">
                  {r.recipient}
                  {r.phone ? <span className="block text-xs text-slate-400">{lang === "bn" ? toBanglaDigits(r.phone) : r.phone}</span> : null}
                </Td>
                <Td><Badge variant={r.status === "delivered" ? "success" : r.status === "returned" ? "danger" : "warning"}>{t.cod.statuses[r.status]}</Badge></Td>
                <Td align="right" className="font-semibold text-amber-200">{money(r.amount)}</Td>
                <Td align="right">
                  <div className="flex justify-end gap-1">
                    {nextStatus ? (
                      <FormDialog
                        title={t.cod.statuses[nextStatus]}
                        description={`${r.receiptNo} · ${r.courier}`}
                        submitLabel={t.ui.save}
                        action={codStatusAction}
                        trigger={(open) => (
                          <Button type="button" size="sm" variant="outline" onClick={open} aria-label={`${t.cod.statuses[nextStatus]}: ${r.receiptNo}`}>
                            <Truck aria-hidden />
                            <span className="hidden lg:inline">{t.cod.statuses[nextStatus]}</span>
                          </Button>
                        )}
                      >
                        <input type="hidden" name="cod_shipment_id" value={r.id} />
                        <input type="hidden" name="status" value={nextStatus} />
                        <Field label={t.cod.tracking} htmlFor={`trk-${r.id}`} optional>
                          <Input id={`trk-${r.id}`} name="tracking_code" defaultValue={r.tracking ?? ""} />
                        </Field>
                      </FormDialog>
                    ) : null}
                    {canSettle && r.status === "delivered" ? (
                      <FormDialog
                        title={t.cod.settleTitle}
                        description={`${r.receiptNo} · ${money(r.amount)}`}
                        submitLabel={t.cod.settle}
                        action={settleCodAction}
                        trigger={(open) => (
                          <Button type="button" size="sm" onClick={open} aria-label={`${t.cod.settle}: ${r.receiptNo}`}>
                            <PackageCheck aria-hidden />
                            {t.cod.settle}
                          </Button>
                        )}
                      >
                        <input type="hidden" name="cod_shipment_id" value={r.id} />
                        <div className="grid gap-4 sm:grid-cols-2">
                          <Field label={`${t.cod.received} ৳`} htmlFor={`rcv-${r.id}`}>
                            <Input id={`rcv-${r.id}`} name="amount" required inputMode="decimal" defaultValue={poishaToInput(toPoisha(r.amount))} />
                          </Field>
                          <Field label={`${t.cod.fee} ৳`} htmlFor={`fee-${r.id}`}>
                            <Input id={`fee-${r.id}`} name="fee" inputMode="decimal" defaultValue="0" />
                          </Field>
                          <Field label={t.ui.account} htmlFor={`acc-${r.id}`}>
                            <Select id={`acc-${r.id}`} name="account_id" defaultValue={accounts.find((a) => a.type === "bkash")?.id ?? accounts[0]?.id}>
                              {accounts.map((a) => <option key={a.id} value={a.id}>{accountLabel(a, lang)}</option>)}
                            </Select>
                          </Field>
                        </div>
                      </FormDialog>
                    ) : null}
                  </div>
                </Td>
              </tr>
            );
          })
        )}
      </tbody>
    </Table>
  );
}
