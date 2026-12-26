"use client";

import Link from "next/link";
import { useActionState, useMemo, useState } from "react";
import { Pencil, RotateCcw, Search, Trash2, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ExportMenu } from "@/features/shared/export-menu";
import { Field, FormDialog } from "@/features/shared/form-dialog";
import { EmptyRow, Table, Td, Th } from "@/features/shared/page-header";
import { useI18n } from "@/i18n/client";
import { fill, localDigits } from "@/i18n/format";
import { initialActionState } from "@/lib/action-state";
import { formatBDT, poishaToInput, toBanglaDigits, toPoisha } from "@/lib/money";
import { cn } from "@/lib/utils";
import { createContactAction, removeContactAction, restoreContactAction, updateContactAction } from "./actions";

export interface ContactRow {
  id: string;
  name: string;
  nameBn: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  company: string | null;
  creditLimit: number | null;
  removed: boolean;
  /** Customers: what they owe; suppliers: what we paid them. */
  amount: number;
}

type ContactType = "customer" | "supplier";

export function ContactsView({ type, rows, canEdit }: { type: ContactType; rows: ContactRow[]; canEdit: boolean }) {
  const { t, lang } = useI18n();
  const [query, setQuery] = useState("");
  const [dueOnly, setDueOnly] = useState(false);
  const [showRemoved, setShowRemoved] = useState(false);
  const removedCount = rows.filter((r) => r.removed).length;
  // Restoring the last removed contact brings the normal list back.
  const removedView = showRemoved && removedCount > 0;
  const name = (r: ContactRow) => (lang === "bn" && r.nameBn ? r.nameBn : r.name);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)));
    return rows.filter((r) => r.removed === removedView && (!dueOnly || r.amount > 0) && `${r.name} ${r.nameBn ?? ""} ${r.phone ?? ""} ${r.company ?? ""}`.toLowerCase().includes(q));
  }, [rows, query, dueOnly, removedView]);
  const amountLabel = type === "customer" ? t.contacts.outstanding : t.contacts.payments;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[14rem] flex-1">
          <Search aria-hidden className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t.ui.search} aria-label={t.ui.search} className="h-11 pl-11" />
        </div>
        {type === "customer" ? (
          <label className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-4 py-2.5 text-sm text-slate-200">
            <input type="checkbox" checked={dueOnly} onChange={(e) => setDueOnly(e.target.checked)} className="size-4 accent-brand-400" />
            {t.contacts.dueOnly}
          </label>
        ) : null}
        {canEdit && removedCount > 0 ? (
          <label className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-4 py-2.5 text-sm text-slate-200">
            <input type="checkbox" checked={removedView} onChange={(e) => setShowRemoved(e.target.checked)} className="size-4 accent-brand-400" />
            {fill(t.contacts.removedContacts, { count: localDigits(removedCount, lang) })}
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
          <ContactFields type={type} />
        </FormDialog>
      </div>

      <Table>
        <thead>
          <tr>
            <Th>{t.contacts.name}</Th>
            <Th>{t.contacts.phone}</Th>
            <Th align="right">{amountLabel}</Th>
            {canEdit ? <Th align="right">{t.ui.actions}</Th> : null}
          </tr>
        </thead>
        <tbody data-testid="contact-rows">
          {shown.length === 0 ? (
            <EmptyRow colSpan={canEdit ? 4 : 3}>{rows.length === removedCount ? t.contacts.noContacts : t.pos.noResults}</EmptyRow>
          ) : (
            shown.map((r) => (
              <tr key={r.id} className="hover:bg-white/[0.02]">
                <Td>
                  <Link href={`/app/contacts/${r.id}`} className="font-semibold text-white hover:text-brand-300 hover:underline">
                    {name(r)}
                  </Link>
                  {r.company && r.company !== r.name ? <span className="block text-xs text-slate-400">{r.company}</span> : null}
                </Td>
                <Td className="text-slate-400">{r.phone ? (lang === "bn" ? toBanglaDigits(r.phone) : r.phone) : "—"}</Td>
                <Td align="right" className={cn("font-semibold", type === "customer" && r.amount > 0 ? "text-amber-200" : "text-slate-300")}>
                  {formatBDT(toPoisha(r.amount), { lang })}
                </Td>
                {canEdit ? (
                  <Td align="right">
                    <div className="flex justify-end gap-1">
                      {r.removed ? (
                        <RestoreButton row={r} label={name(r)} />
                      ) : (
                        <>
                          <EditDialog type={type} row={r} label={name(r)} />
                          <RemoveDialog type={type} row={r} label={name(r)} />
                        </>
                      )}
                    </div>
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

function ContactFields({ type, row }: { type: ContactType; row?: ContactRow }) {
  const { t } = useI18n();
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label={t.contacts.name} htmlFor="c-name">
        <Input id="c-name" name="name" required maxLength={120} autoFocus defaultValue={row?.name} />
      </Field>
      <Field label={t.contacts.nameBn} htmlFor="c-name-bn" optional>
        <Input id="c-name-bn" name="name_bn" lang="bn" maxLength={120} defaultValue={row?.nameBn ?? ""} />
      </Field>
      <Field label={t.contacts.phone} htmlFor="c-phone" optional>
        <Input id="c-phone" name="phone" inputMode="tel" placeholder="01XXXXXXXXX" defaultValue={row?.phone ?? ""} />
      </Field>
      <Field label={t.contacts.company} htmlFor="c-company" optional>
        <Input id="c-company" name="company" maxLength={120} defaultValue={row?.company ?? ""} />
      </Field>
      <Field label={t.contacts.address} htmlFor="c-address" optional>
        <Input id="c-address" name="address" maxLength={300} defaultValue={row?.address ?? ""} />
      </Field>
      {type === "customer" ? (
        <Field label={`${t.contacts.creditLimit} ৳`} htmlFor="c-limit" optional>
          <Input id="c-limit" name="credit_limit" inputMode="decimal" defaultValue={row && row.creditLimit !== null ? poishaToInput(toPoisha(row.creditLimit)) : ""} />
        </Field>
      ) : (
        <Field label={t.contacts.email} htmlFor="c-email" optional>
          <Input id="c-email" name="email" type="email" defaultValue={row?.email ?? ""} />
        </Field>
      )}
    </div>
  );
}

function EditDialog({ type, row, label }: { type: ContactType; row: ContactRow; label: string }) {
  const { t } = useI18n();
  return (
    <FormDialog
      testId="edit-contact-dialog"
      title={t.contacts.edit}
      description={label}
      submitLabel={t.ui.save}
      action={updateContactAction}
      trigger={(open) => (
        <Button type="button" size="icon" variant="ghost" onClick={open} aria-label={`${t.contacts.edit}: ${label}`} title={t.contacts.edit}>
          <Pencil aria-hidden />
        </Button>
      )}
    >
      <input type="hidden" name="contact_id" value={row.id} />
      <input type="hidden" name="contact_type" value={type} />
      <ContactFields type={type} row={row} />
    </FormDialog>
  );
}

function RemoveDialog({ type, row, label }: { type: ContactType; row: ContactRow; label: string }) {
  const { t, lang } = useI18n();
  const hasDue = type === "customer" && row.amount > 0;
  return (
    <FormDialog
      destructive
      testId="remove-contact-dialog"
      title={type === "customer" ? t.contacts.removeCustomerTitle : t.contacts.removeSupplierTitle}
      description={label}
      submitLabel={t.contacts.remove}
      action={removeContactAction}
      trigger={(open) => (
        <Button type="button" size="icon" variant="ghost" onClick={open} aria-label={`${t.contacts.remove}: ${label}`} title={t.contacts.remove} className="hover:text-rose-300">
          <Trash2 aria-hidden />
        </Button>
      )}
    >
      <input type="hidden" name="contact_id" value={row.id} />
      {hasDue ? (
        <p className="rounded-xl bg-amber-400/10 px-4 py-3 text-sm text-amber-100 ring-1 ring-inset ring-amber-400/25">
          {fill(t.contacts.removeHasDue, { amount: formatBDT(toPoisha(row.amount), { lang }) })}
        </p>
      ) : null}
      <p className="text-sm text-slate-300">{type === "customer" ? t.contacts.removeCustomerHelp : t.contacts.removeSupplierHelp}</p>
    </FormDialog>
  );
}

function RestoreButton({ row, label }: { row: ContactRow; label: string }) {
  const { t } = useI18n();
  const [state, action, pending] = useActionState(restoreContactAction, initialActionState);
  return (
    <form action={action} className="flex items-center gap-2">
      <input type="hidden" name="contact_id" value={row.id} />
      {state.error ? <span role="alert" className="text-xs text-rose-200">{state.error}</span> : null}
      <Button type="submit" size="sm" variant="outline" disabled={pending} aria-label={`${t.contacts.restore}: ${label}`}>
        <RotateCcw aria-hidden />
        {t.contacts.restore}
      </Button>
    </form>
  );
}
