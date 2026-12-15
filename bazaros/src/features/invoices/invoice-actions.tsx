"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { Ban, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { collectDueAction } from "@/features/contacts/actions";
import { Field, FormDialog } from "@/features/shared/form-dialog";
import { MoneyDialog, type AccountOption } from "@/features/shared/money-dialog";
import { useI18n } from "@/i18n/client";
import type { Lang } from "@/i18n/config";
import { toPoisha } from "@/lib/money";
import { voidInvoiceAction } from "./actions";
import { InvoiceDocument, type InvoiceDoc } from "./invoice-document";

/** Print (A4 / A5), record a payment, void. The print copy goes into the same #bazaros-print area as receipts. */
export function InvoiceActions({
  invoiceId,
  contactId,
  doc,
  docLang,
  accounts,
  canVoid,
  canPay,
}: {
  invoiceId: string;
  contactId: string;
  doc: InvoiceDoc;
  docLang: Lang;
  accounts: AccountOption[];
  canVoid: boolean;
  canPay: boolean;
}) {
  const { t } = useI18n();
  const [paper, setPaper] = useState<"A4" | "A5" | null>(null);

  const print = (size: "A4" | "A5") => {
    setPaper(size);
    requestAnimationFrame(() => requestAnimationFrame(() => window.print()));
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.03] p-1" role="group" aria-label={t.invoices.print}>
        <span className="hidden items-center gap-1.5 px-2 text-sm text-slate-400 sm:inline-flex">
          <Printer aria-hidden className="size-4" />
          {t.invoices.print}
        </span>
        <Button type="button" size="sm" variant="ghost" onClick={() => print("A4")}>A4</Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => print("A5")}>A5</Button>
      </div>
      {canPay && doc.status === "issued" && doc.balance > 0 ? (
        <MoneyDialog
          title={t.invoices.recordPayment}
          buttonLabel={t.invoices.recordPayment}
          submitLabel={t.invoices.recordPayment}
          action={collectDueAction}
          accounts={accounts}
          hidden={{ contact_id: contactId, invoice_id: invoiceId }}
          suggested={toPoisha(doc.balance)}
          testId="invoice-payment-dialog"
        />
      ) : null}
      {canVoid && doc.status === "issued" && doc.paid === 0 ? (
        <FormDialog
          title={t.invoices.void}
          submitLabel={t.invoices.void}
          action={voidInvoiceAction}
          trigger={(open) => (
            <Button type="button" variant="outline" onClick={open}>
              <Ban aria-hidden />
              {t.invoices.void}
            </Button>
          )}
        >
          <input type="hidden" name="invoice_id" value={invoiceId} />
          <Field label={t.ui.reason} htmlFor="void-reason">
            <Input id="void-reason" name="reason" required maxLength={200} autoFocus />
          </Field>
        </FormDialog>
      ) : null}

      {paper && typeof document !== "undefined"
        ? createPortal(
            <div id="bazaros-print" aria-hidden>
              <style>{`@page { size: ${paper}; margin: 0; }`}</style>
              <InvoiceDocument doc={doc} lang={docLang} paper={paper} className="min-h-screen w-full" />
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
