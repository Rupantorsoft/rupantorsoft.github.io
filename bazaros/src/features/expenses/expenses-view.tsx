"use client";

import { useState } from "react";
import { Ban, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { ExportMenu } from "@/features/shared/export-menu";
import { Field, FormDialog } from "@/features/shared/form-dialog";
import type { AccountOption } from "@/features/shared/money-dialog";
import { EmptyRow, Table, Td, Th } from "@/features/shared/page-header";
import { useI18n } from "@/i18n/client";
import { formatBDT, toBanglaDigits, toPoisha } from "@/lib/money";
import { cn } from "@/lib/utils";
import { recordExpenseAction, voidExpenseAction } from "./actions";

export interface ExpenseRow {
  id: string;
  no: string;
  date: string;
  category: string;
  account: string;
  description: string | null;
  amount: number;
  voided: boolean;
}

export function AddExpenseButton({ categories, accounts, today }: { categories: { id: string; name: string }[]; accounts: AccountOption[]; today: string }) {
  const { t, lang } = useI18n();
  const [category, setCategory] = useState(categories[0]?.id ?? "__new");
  const [clientRef, setClientRef] = useState(() => crypto.randomUUID());
  const defaultAccount = accounts.find((a) => a.type === "cash_drawer" && a.isDefault) ?? accounts[0];
  return (
    <FormDialog
      title={t.expenses.add}
      description={t.expenses.backdatedNote}
      submitLabel={t.ui.save}
      action={recordExpenseAction}
      onSuccess={() => setClientRef(crypto.randomUUID())}
      testId="add-expense-dialog"
      trigger={(open) => (
        <Button type="button" onClick={open}>
          <Plus aria-hidden />
          {t.expenses.add}
        </Button>
      )}
    >
      <input type="hidden" name="client_ref" value={clientRef} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t.expenses.category} htmlFor="ex-cat">
          <Select id="ex-cat" name="category_id" value={category} onChange={(e) => setCategory(e.target.value)}>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
            <option value="__new">{t.expenses.newCategory}</option>
          </Select>
        </Field>
        {category === "__new" ? (
          <Field label={t.expenses.newCategoryName} htmlFor="ex-newcat">
            <Input id="ex-newcat" name="new_category" required maxLength={80} />
          </Field>
        ) : null}
        <Field label={`${t.expenses.amount} ৳`} htmlFor="ex-amount">
          <Input id="ex-amount" name="amount" required inputMode="decimal" className="font-display text-lg" />
        </Field>
        <Field label={t.expenses.account} htmlFor="ex-account">
          <Select id="ex-account" name="account_id" defaultValue={defaultAccount?.id}>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>{lang === "bn" && a.nameBn ? a.nameBn : a.name}</option>
            ))}
          </Select>
        </Field>
        <Field label={t.expenses.date} htmlFor="ex-date">
          <Input id="ex-date" name="expense_date" type="date" defaultValue={today} max={today} required />
        </Field>
        <Field label={t.expenses.description} htmlFor="ex-desc" optional>
          <Input id="ex-desc" name="description" maxLength={300} />
        </Field>
      </div>
    </FormDialog>
  );
}

export function ExpensesTable({ rows, canVoid, month }: { rows: ExpenseRow[]; canVoid: boolean; month: string }) {
  const { t, lang } = useI18n();
  const money = (n: number) => formatBDT(toPoisha(n), { lang });
  const d = (s: string) => (lang === "bn" ? toBanglaDigits(s) : s);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex justify-end">
        <ExportMenu
          filename={`expenses-${month}`}
          headers={["#", t.expenses.date, t.expenses.category, t.expenses.account, t.expenses.description, t.expenses.amount, t.ui.status]}
          rows={rows.map((r) => [r.no, r.date, r.category, r.account, r.description, r.amount, r.voided ? t.expenses.voided : ""])}
        />
      </div>
      <Table>
        <thead>
          <tr>
            <Th>{t.expenses.date}</Th>
            <Th>{t.expenses.category}</Th>
            <Th>{t.expenses.account}</Th>
            <Th align="right">{t.expenses.amount}</Th>
            {canVoid ? <Th align="right">{t.ui.actions}</Th> : null}
          </tr>
        </thead>
        <tbody data-testid="expense-rows">
          {rows.length === 0 ? (
            <EmptyRow colSpan={canVoid ? 5 : 4}>{t.expenses.noExpenses}</EmptyRow>
          ) : (
            rows.map((r) => (
              <tr key={r.id} className={cn("hover:bg-white/[0.02]", r.voided && "opacity-50")}>
                <Td className="whitespace-nowrap text-slate-400">{d(r.date)}</Td>
                <Td>
                  <span className="font-semibold text-white">{r.category}</span>
                  {r.voided ? <Badge variant="secondary" className="ml-2">{t.expenses.voided}</Badge> : null}
                  {r.description ? <span className="block text-xs text-slate-500">{r.description}</span> : null}
                </Td>
                <Td className="text-slate-300">{r.account}</Td>
                <Td align="right" className={cn("font-semibold", r.voided ? "text-slate-500 line-through" : "text-rose-200")}>{money(r.amount)}</Td>
                {canVoid ? (
                  <Td align="right">
                    {!r.voided ? (
                      <FormDialog
                        title={t.expenses.voidTitle}
                        description={`${r.category} · ${money(r.amount)}`}
                        submitLabel={t.expenses.void}
                        action={voidExpenseAction}
                        trigger={(open) => (
                          <Button type="button" size="sm" variant="ghost" onClick={open} aria-label={`${t.expenses.void}: ${r.no}`}>
                            <Ban aria-hidden />
                          </Button>
                        )}
                      >
                        <input type="hidden" name="expense_id" value={r.id} />
                        <Field label={t.ui.reason} htmlFor={`ev-${r.id}`}>
                          <Input id={`ev-${r.id}`} name="reason" required maxLength={200} autoFocus />
                        </Field>
                      </FormDialog>
                    ) : null}
                  </Td>
                ) : null}
              </tr>
            ))
          )}
        </tbody>
      </Table>
    </div>
  );
}
