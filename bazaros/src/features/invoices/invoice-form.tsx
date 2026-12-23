"use client";

import Link from "next/link";
import { useActionState, useMemo, useState } from "react";
import { Loader2, Plus, Trash2, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, Textarea } from "@/components/ui/select";
import { Field } from "@/features/shared/form-dialog";
import { useI18n } from "@/i18n/client";
import { initialActionState } from "@/lib/action-state";
import { formatBDT, lineTotal, parseAmountInput, parseQtyInput, sumPoisha, type Poisha } from "@/lib/money";
import { createInvoiceAction } from "./actions";

interface Line {
  key: number;
  description: string;
  quantity: string;
  unit_price: string;
  variant_id: string;
}

export interface ProductOption {
  variantId: string;
  label: string;
  price: string;
}

export function InvoiceForm({
  customers,
  products,
  today,
  defaultCustomer,
}: {
  customers: { id: string; name: string }[];
  products: ProductOption[];
  today: string;
  defaultCustomer?: string;
}) {
  const { t, lang } = useI18n();
  const [state, formAction, pending] = useActionState(createInvoiceAction, initialActionState);
  const [lines, setLines] = useState<Line[]>([{ key: 1, description: "", quantity: "1", unit_price: "", variant_id: "" }]);
  const [discount, setDiscount] = useState("");
  const [vat, setVat] = useState("");
  const [issueDate, setIssueDate] = useState(today);
  const [clientRef] = useState(() => crypto.randomUUID());
  const update = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const amounts = lines.map((l) => {
    const q = parseQtyInput(l.quantity || "0");
    const p = parseAmountInput(l.unit_price || "0");
    return q === null || p === null ? (0 as Poisha) : lineTotal(p, q);
  });
  const subtotal = sumPoisha(amounts);
  const disc = parseAmountInput(discount || "0") ?? (0 as Poisha);
  const tax = parseAmountInput(vat || "0") ?? (0 as Poisha);
  const total = (subtotal - disc + tax) as Poisha;
  const money = (p: Poisha) => formatBDT(p, { lang });
  const productById = useMemo(() => new Map(products.map((p) => [p.variantId, p])), [products]);

  return (
    <form
      action={formAction}
      // React resets a form after its action, also after an error. Keep the customer, dates and notes.
      onReset={(e) => e.preventDefault()}
      className="flex flex-col gap-6"
    >
      <input type="hidden" name="client_ref" value={clientRef} />
      <input type="hidden" name="lines" value={JSON.stringify(lines.map((l) => ({ description: l.description, quantity: l.quantity, unit_price: l.unit_price, variant_id: l.variant_id || null })))} />

      <div className="panel grid gap-4 sm:grid-cols-3">
        <Field label={t.invoices.customer} htmlFor="inv-customer">
          <div className="flex gap-2">
            <Select id="inv-customer" name="contact_id" required defaultValue={defaultCustomer ?? ""}>
              <option value="" disabled>{t.invoices.chooseCustomer}</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </Select>
            <Button asChild variant="outline" size="icon" aria-label={t.contacts.add}>
              <Link href="/app/contacts"><UserPlus aria-hidden /></Link>
            </Button>
          </div>
        </Field>
        <Field label={t.invoices.issueDate} htmlFor="inv-issue">
          <Input id="inv-issue" name="issue_date" type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} required />
        </Field>
        <Field label={t.invoices.dueDate} htmlFor="inv-due" optional>
          <Input id="inv-due" name="due_date" type="date" min={issueDate} />
        </Field>
      </div>

      <fieldset className="panel flex flex-col gap-3">
        <legend className="sr-only">{t.invoices.items}</legend>
        <p className="font-semibold text-white">{t.invoices.items}</p>
        {lines.map((l, i) => (
          <div key={l.key} className="grid gap-2 sm:grid-cols-[1fr_6rem_8rem_8rem_auto]">
            <div className="flex flex-col gap-2">
              {products.length ? (
                <Select
                  aria-label={t.invoices.pickProduct}
                  value={l.variant_id}
                  className="h-10 text-sm"
                  onChange={(e) => {
                    const p = productById.get(e.target.value);
                    update(l.key, { variant_id: e.target.value, ...(p ? { description: p.label, unit_price: p.price } : {}) });
                  }}
                >
                  <option value="">{t.invoices.pickProduct} ({t.ui.optional})</option>
                  {products.map((p) => (
                    <option key={p.variantId} value={p.variantId}>{p.label}</option>
                  ))}
                </Select>
              ) : null}
              <Input aria-label={`${t.invoices.description} ${i + 1}`} placeholder={t.invoices.description} value={l.description} onChange={(e) => update(l.key, { description: e.target.value })} className="h-10" />
            </div>
            <Input aria-label={`${t.invoices.qty} ${i + 1}`} placeholder={t.invoices.qty} inputMode="decimal" value={l.quantity} onChange={(e) => update(l.key, { quantity: e.target.value })} className="h-10 self-end" />
            <Input aria-label={`${t.invoices.unitPrice} ${i + 1}`} placeholder={`${t.invoices.unitPrice} ৳`} inputMode="decimal" value={l.unit_price} onChange={(e) => update(l.key, { unit_price: e.target.value })} className="h-10 self-end" />
            <p className="self-end pb-2 text-right font-semibold text-white tabular-nums">{money(amounts[i] ?? (0 as Poisha))}</p>
            <Button type="button" variant="ghost" size="icon" className="self-end" aria-label={t.pos.remove} disabled={lines.length === 1} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}>
              <Trash2 aria-hidden />
            </Button>
          </div>
        ))}
        <Button type="button" variant="outline" size="sm" className="w-fit" onClick={() => setLines((ls) => [...ls, { key: Math.max(...ls.map((x) => x.key)) + 1, description: "", quantity: "1", unit_price: "", variant_id: "" }])}>
          <Plus aria-hidden />
          {t.invoices.addLine}
        </Button>
      </fieldset>

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="panel grid gap-4">
          <Field label={t.invoices.notes} htmlFor="inv-notes" optional>
            <Textarea id="inv-notes" name="notes" maxLength={1000} />
          </Field>
          <Field label={t.invoices.terms} htmlFor="inv-terms" optional>
            <Textarea id="inv-terms" name="terms" maxLength={1000} />
          </Field>
        </div>
        <div className="panel flex flex-col gap-3">
          <div className="flex justify-between text-slate-400"><span>{t.invoices.subtotal}</span><span className="tabular-nums">{money(subtotal)}</span></div>
          <label className="flex items-center justify-between gap-3 text-slate-400">
            <span>{t.invoices.discount}</span>
            <Input name="discount" inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value)} className="h-9 w-32 text-right" aria-label={t.invoices.discount} />
          </label>
          <label className="flex items-center justify-between gap-3 text-slate-400">
            <span>{t.invoices.vat}</span>
            <Input name="vat" inputMode="decimal" value={vat} onChange={(e) => setVat(e.target.value)} className="h-9 w-32 text-right" aria-label={t.invoices.vat} />
          </label>
          <div className="flex items-end justify-between border-t border-white/10 pt-3">
            <span className="font-semibold text-white">{t.invoices.total}</span>
            <span className="font-display text-2xl font-bold text-white tabular-nums" data-testid="invoice-form-total">{money(total)}</span>
          </div>
          {state.error ? <p role="alert" className="rounded-xl bg-rose-400/10 px-4 py-3 text-sm text-rose-200 ring-1 ring-inset ring-rose-400/25">{state.error}</p> : null}
          <Button type="submit" size="lg" disabled={pending}>
            {pending ? <Loader2 aria-hidden className="animate-spin" /> : null}
            {t.invoices.create}
          </Button>
        </div>
      </div>
    </form>
  );
}
