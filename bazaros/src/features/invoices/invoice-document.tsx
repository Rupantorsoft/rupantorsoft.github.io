import type { Lang } from "@/i18n/config";
import { formatBDT, formatQty, toBanglaDigits, toMilli, toPoisha } from "@/lib/money";
import { cn } from "@/lib/utils";

/** Serializable invoice data (server → client for the print copy). */
export interface InvoiceDoc {
  invoiceNo: string;
  status: "issued" | "void" | "draft";
  paymentStatus: string;
  issueDate: string; // YYYY-MM-DD
  dueDate: string | null;
  business: { name: string; nameBn: string | null; address: string | null; phone: string | null; email: string | null; logoUrl: string | null };
  customer: { name: string; company: string | null; phone: string | null; address: string | null };
  lines: { description: string; quantity: number; unitPrice: number; amount: number }[];
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  paid: number;
  balance: number;
  payments: { date: string; amount: number; method: string }[];
  notes: string | null;
  terms: string | null;
}

/** Bilingual label: "মোট / Total" (B2B invoices are read by both kinds of accountant). */
const L = (bn: string, en: string) => `${bn} / ${en}`;

const LABELS = {
  invoice: L("ইনভয়েস", "Invoice"),
  no: L("নং", "No."),
  date: L("তারিখ", "Date"),
  due: L("পরিশোধের শেষ তারিখ", "Due date"),
  billTo: L("প্রাপক", "Bill to"),
  sl: "#",
  description: L("বিবরণ", "Description"),
  qty: L("পরিমাণ", "Qty"),
  rate: L("দর", "Rate"),
  amount: L("টাকা", "Amount"),
  subtotal: L("উপমোট", "Subtotal"),
  discount: L("ছাড়", "Discount"),
  vat: L("ভ্যাট", "VAT"),
  total: L("মোট", "Total"),
  paid: L("পরিশোধিত", "Paid"),
  balance: L("বাকি", "Balance due"),
  payments: L("পেমেন্টের ইতিহাস", "Payment history"),
  notes: L("নোট", "Notes"),
  terms: L("শর্ত", "Terms"),
  void: L("বাতিল", "VOID"),
  thanks: "ধন্যবাদ · Thank you for your business",
};

/**
 * A4 / A5 invoice: black on white, prints the same as it looks. Amounts and dates follow the shop's language;
 * labels are bilingual.
 */
export function InvoiceDocument({ doc, lang, paper = "A4", className }: { doc: InvoiceDoc; lang: Lang; paper?: "A4" | "A5"; className?: string }) {
  const money = (n: number) => formatBDT(toPoisha(n), { lang });
  const num = (s: string) => (lang === "bn" ? toBanglaDigits(s) : s);
  const date = (iso: string) =>
    new Intl.DateTimeFormat(lang === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso.slice(0, 10)}T00:00:00Z`));
  const businessName = lang === "bn" && doc.business.nameBn ? doc.business.nameBn : doc.business.name;

  return (
    <article
      lang={lang}
      className={cn(
        "invoice-doc relative bg-white font-sans text-black",
        paper === "A4" ? "text-[13px]" : "text-[11px]",
        "p-[8%] leading-relaxed",
        className,
      )}
      data-testid="invoice-document"
    >
      {doc.status === "void" ? (
        <div aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="-rotate-12 rounded-lg border-4 border-red-600 px-6 py-2 text-5xl font-black text-red-600 opacity-30">{LABELS.void}</span>
        </div>
      ) : null}

      <header className="flex items-start justify-between gap-6 border-b-2 border-black pb-4">
        <div className="flex items-center gap-3">
          {doc.business.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- the shop's own logo URL
            <img src={doc.business.logoUrl} alt="" className="h-14 w-14 object-contain" />
          ) : (
            <span className="grid h-14 w-14 place-items-center rounded-lg bg-black text-2xl font-bold text-white">{businessName.slice(0, 1)}</span>
          )}
          <div>
            <p className="text-[1.6em] font-bold leading-tight">{businessName}</p>
            {doc.business.address ? <p>{doc.business.address}</p> : null}
            <p>{[doc.business.phone && num(doc.business.phone), doc.business.email].filter(Boolean).join(" · ")}</p>
          </div>
        </div>
        <div className="text-right">
          <p className="text-[1.8em] font-black uppercase tracking-wide">{LABELS.invoice}</p>
          <p><span className="font-semibold">{LABELS.no}:</span> {doc.invoiceNo}</p>
          <p><span className="font-semibold">{LABELS.date}:</span> {date(doc.issueDate)}</p>
          {doc.dueDate ? <p><span className="font-semibold">{LABELS.due}:</span> {date(doc.dueDate)}</p> : null}
        </div>
      </header>

      <section className="mt-4">
        <p className="text-[0.85em] font-semibold uppercase tracking-wide">{LABELS.billTo}</p>
        <p className="text-[1.15em] font-bold">{doc.customer.name}</p>
        {doc.customer.company && doc.customer.company !== doc.customer.name ? <p>{doc.customer.company}</p> : null}
        {doc.customer.address ? <p>{doc.customer.address}</p> : null}
        {doc.customer.phone ? <p>{num(doc.customer.phone)}</p> : null}
      </section>

      <table className="mt-5 w-full border-collapse">
        <thead>
          <tr className="border-y-2 border-black text-left">
            <th className="py-2 pr-2">{LABELS.sl}</th>
            <th className="py-2 pr-2">{LABELS.description}</th>
            <th className="py-2 pr-2 text-right">{LABELS.qty}</th>
            <th className="py-2 pr-2 text-right">{LABELS.rate}</th>
            <th className="py-2 text-right">{LABELS.amount}</th>
          </tr>
        </thead>
        <tbody>
          {doc.lines.map((l, i) => (
            <tr key={i} className="border-b border-black/30 align-top">
              <td className="py-2 pr-2">{num(String(i + 1))}</td>
              <td className="py-2 pr-2">{l.description}</td>
              <td className="py-2 pr-2 text-right tabular-nums">{formatQty(toMilli(l.quantity), lang)}</td>
              <td className="py-2 pr-2 text-right tabular-nums">{money(l.unitPrice)}</td>
              <td className="py-2 text-right tabular-nums">{money(l.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <section className="mt-4 flex justify-end">
        <dl className="w-full max-w-[22em]">
          <Row label={LABELS.subtotal} value={money(doc.subtotal)} />
          {doc.discount > 0 ? <Row label={LABELS.discount} value={`-${money(doc.discount)}`} /> : null}
          {doc.tax > 0 ? <Row label={LABELS.vat} value={money(doc.tax)} /> : null}
          <Row label={LABELS.total} value={money(doc.total)} strong />
          <Row label={LABELS.paid} value={money(doc.paid)} />
          <Row label={LABELS.balance} value={money(doc.balance)} strong testId="invoice-balance" />
        </dl>
      </section>

      {doc.payments.length ? (
        <section className="mt-5">
          <p className="font-semibold">{LABELS.payments}</p>
          <ul className="mt-1">
            {doc.payments.map((p, i) => (
              <li key={i} className="flex justify-between border-b border-black/20 py-1">
                <span>{date(p.date)} · {p.method}</span>
                <span className="tabular-nums">{money(p.amount)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {doc.notes || doc.terms ? (
        <section className="mt-5 grid gap-3 sm:grid-cols-2">
          {doc.notes ? (
            <div>
              <p className="font-semibold">{LABELS.notes}</p>
              <p className="whitespace-pre-line">{doc.notes}</p>
            </div>
          ) : null}
          {doc.terms ? (
            <div>
              <p className="font-semibold">{LABELS.terms}</p>
              <p className="whitespace-pre-line">{doc.terms}</p>
            </div>
          ) : null}
        </section>
      ) : null}

      <footer className="mt-8 border-t border-black/40 pt-3 text-center text-[0.9em]">
        <p className="font-semibold">{LABELS.thanks}</p>
        <p className="mt-1 text-[0.85em]">BazarOS by Rupantorsoft</p>
      </footer>
    </article>
  );
}

function Row({ label, value, strong = false, testId }: { label: string; value: string; strong?: boolean; testId?: string }) {
  return (
    <div className={cn("flex justify-between gap-4 py-1", strong && "border-t-2 border-black text-[1.15em] font-bold")}>
      <dt>{label}</dt>
      <dd className="tabular-nums" data-testid={testId}>{value}</dd>
    </div>
  );
}
