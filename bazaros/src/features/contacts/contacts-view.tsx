"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Search, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ExportMenu } from "@/features/shared/export-menu";
import { Field, FormDialog } from "@/features/shared/form-dialog";
import { EmptyRow, Table, Td, Th } from "@/features/shared/page-header";
import { useI18n } from "@/i18n/client";
import { formatBDT, toBanglaDigits, toPoisha } from "@/lib/money";
import { cn } from "@/lib/utils";
import { createContactAction } from "./actions";

export interface ContactRow {
  id: string;
  name: string;
  nameBn: string | null;
  phone: string | null;
  company: string | null;
  /** Customers: what they owe; suppliers: what we paid them. */
  amount: number;
}

export function ContactsView({ type, rows }: { type: "customer" | "supplier"; rows: ContactRow[] }) {
  const { t, lang } = useI18n();
  const [query, setQuery] = useState("");
  const [dueOnly, setDueOnly] = useState(false);
  const name = (r: ContactRow) => (lang === "bn" && r.nameBn ? r.nameBn : r.name);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)));
    return rows.filter((r) => (!dueOnly || r.amount > 0) && `${r.name} ${r.nameBn ?? ""} ${r.phone ?? ""} ${r.company ?? ""}`.toLowerCase().includes(q));
  }, [rows, query, dueOnly]);
  const amountLabel = type === "customer" ? t.contacts.outstanding : t.contacts.payments;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[14rem] flex-1">
          <Search aria-hidden className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-slate-500" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t.ui.search} aria-label={t.ui.search} className="h-11 pl-11" />
        </div>
        {type === "customer" ? (
          <label className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-4 py-2.5 text-sm text-slate-200">
            <input type="checkbox" checked={dueOnly} onChange={(e) => setDueOnly(e.target.checked)} className="size-4 accent-brand-400" />
            {t.contacts.dueOnly}
          </label>
        ) : null}
        <ExportMenu
          filename={type === "customer" ? "customers" : "suppliers"}
          headers={[t.contacts.name, t.contacts.phone, t.contacts.company, amountLabel]}
          rows={shown.map((r) => [name(r), r.phone, r.company, r.amount])}
        />
        <FormDialog
          title={t.contacts.add}
          submitLabel={t.ui.save}
          action={createContactAction}
          trigger={(open) => (
            <Button type="button" onClick={open}>
              <UserPlus aria-hidden />
              {t.contacts.add}
            </Button>
          )}
        >
          <input type="hidden" name="contact_type" value={type} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t.contacts.name} htmlFor="c-name">
              <Input id="c-name" name="name" required maxLength={120} autoFocus />
            </Field>
            <Field label={t.contacts.nameBn} htmlFor="c-name-bn" optional>
              <Input id="c-name-bn" name="name_bn" lang="bn" maxLength={120} />
            </Field>
            <Field label={t.contacts.phone} htmlFor="c-phone" optional>
              <Input id="c-phone" name="phone" inputMode="tel" placeholder="01XXXXXXXXX" />
            </Field>
            <Field label={t.contacts.company} htmlFor="c-company" optional>
              <Input id="c-company" name="company" maxLength={120} />
            </Field>
            <Field label={t.contacts.address} htmlFor="c-address" optional>
              <Input id="c-address" name="address" maxLength={300} />
            </Field>
            {type === "customer" ? (
              <Field label={`${t.contacts.creditLimit} ৳`} htmlFor="c-limit" optional>
                <Input id="c-limit" name="credit_limit" inputMode="decimal" />
              </Field>
            ) : (
              <Field label={t.contacts.email} htmlFor="c-email" optional>
                <Input id="c-email" name="email" type="email" />
              </Field>
            )}
          </div>
        </FormDialog>
      </div>

      <Table>
        <thead>
          <tr>
            <Th>{t.contacts.name}</Th>
            <Th>{t.contacts.phone}</Th>
            <Th align="right">{amountLabel}</Th>
          </tr>
        </thead>
        <tbody data-testid="contact-rows">
          {shown.length === 0 ? (
            <EmptyRow colSpan={3}>{t.contacts.noContacts}</EmptyRow>
          ) : (
            shown.map((r) => (
              <tr key={r.id} className="hover:bg-white/[0.02]">
                <Td>
                  <Link href={`/app/contacts/${r.id}`} className="font-semibold text-white hover:text-brand-300 hover:underline">
                    {name(r)}
                  </Link>
                  {r.company && r.company !== r.name ? <span className="block text-xs text-slate-500">{r.company}</span> : null}
                </Td>
                <Td className="text-slate-400">{r.phone ? (lang === "bn" ? toBanglaDigits(r.phone) : r.phone) : "—"}</Td>
                <Td align="right" className={cn("font-semibold", type === "customer" && r.amount > 0 ? "text-amber-200" : "text-slate-300")}>
                  {formatBDT(toPoisha(r.amount), { lang })}
                </Td>
              </tr>
            ))
          )}
        </tbody>
      </Table>
    </div>
  );
}
