"use client";

import { createPortal } from "react-dom";
import { formatDateTime } from "@/i18n/date";
import en from "@/i18n/dictionaries/en";
import bn from "@/i18n/dictionaries/bn";
import { formatBDT, formatQty, toBanglaDigits, type Poisha } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { ReceiptData } from "./receipt-data";
import { unitLabel } from "./units";

export type PaperWidth = 58 | 80;

/**
 * A thermal receipt as plain HTML: printed by the browser with the page's Bangla font, so Bangla comes
 * out sharp on any printer driver (no ESC/POS text commands). Black on white only: thermal heads can't
 * print grey. The receipt's language is the business's receipt language, not the cashier's UI language.
 */
export function Receipt({ data, paper, className }: { data: ReceiptData; paper: PaperWidth; className?: string }) {
  const dict = data.lang === "bn" ? bn : en;
  const t = dict.pos;
  const cod = dict.cod;
  const lang = data.lang;
  const money = (p: Poisha) => formatBDT(p, { lang });
  const num = (s: string) => (lang === "bn" ? toBanglaDigits(s) : s);

  return (
    <div
      lang={lang}
      data-paper={paper}
      className={cn(
        "receipt bg-white font-sans text-black",
        paper === 58 ? "w-[58mm] px-[3mm] py-[3mm] text-[11.5px]" : "w-[80mm] px-[4mm] py-[4mm] text-[13px]",
        "leading-snug",
        className,
      )}
    >
      <div className="text-center">
        <p className="text-[1.35em] font-bold leading-tight">{data.business.name}</p>
        {data.business.address ? <p>{data.business.address}</p> : null}
        {data.business.phone ? <p>{t.receipt.phone}: {num(data.business.phone)}</p> : null}
      </div>

      <Rule />
      <Row label={t.receipt.no} value={data.receiptNo} />
      <Row label={t.receipt.date} value={formatDateTime(data.soldAt, lang, data.timezone)} />
      <Row label={t.receipt.cashier} value={data.cashier} />
      {data.customer ? (
        <Row label={t.receipt.customer} value={`${data.customer.name}${data.customer.phone ? ` (${num(data.customer.phone)})` : ""}`} />
      ) : null}
      <Rule />

      <ul>
        {data.lines.map((l, i) => (
          <li key={i} className="py-[0.35em]">
            <p className="font-semibold">{l.name}</p>
            <div className="flex justify-between gap-2">
              <span>
                {formatQty(l.qty, lang)} {unitLabel(l.unit, lang)} × {money(l.unitPrice)}
                {l.unitPrice !== l.listPrice ? <span> ({t.receipt.priceChanged})</span> : null}
              </span>
              <span className="tabular-nums">{money(l.amount)}</span>
            </div>
          </li>
        ))}
      </ul>

      <Rule />
      <Row label={t.receipt.subtotal} value={money(data.subtotal)} />
      {data.billDiscount > 0 ? <Row label={t.receipt.discount} value={`-${money(data.billDiscount)}`} /> : null}
      {data.delivery ? <Row label={`${cod.charge} (${cod.zones[data.delivery.zone]})`} value={data.delivery.charge === 0 ? cod.free : money(data.delivery.charge)} /> : null}
      <div className="my-[0.3em] flex justify-between border-y-2 border-black py-[0.3em] text-[1.25em] font-bold">
        <span>{t.receipt.total}</span>
        <span className="tabular-nums">{money(data.total)}</span>
      </div>
      {data.payments.map((p, i) => (
        <Row key={i} label={t.methods[p.method]} value={money(p.amount)} bold={p.method === "due"} />
      ))}
      {data.tendered !== null ? <Row label={t.receipt.tendered} value={money(data.tendered)} /> : null}
      {data.change !== null && data.change > 0 ? <Row label={t.receipt.change} value={money(data.change)} bold /> : null}
      {data.delivery ? <p className="mt-[0.3em] text-center font-semibold">{cod.courier}: {data.delivery.courier}</p> : null}

      <Rule />
      <div className="text-center">
        <p className="font-semibold">{data.business.footer ?? t.receipt.thanks}</p>
        <p className="mt-[0.4em] text-[0.85em]">{t.receipt.poweredBy}</p>
      </div>
    </div>
  );
}

function Row({ label, value, bold = false }: { label: string; value: string; bold?: boolean }) {
  return (
    <div className={cn("flex justify-between gap-3", bold && "font-bold")}>
      <span>{label}</span>
      <span className="text-right tabular-nums">{value}</span>
    </div>
  );
}

function Rule() {
  return <div className="my-[0.4em] border-t border-dashed border-black" />;
}

/**
 * Renders the receipt into a direct child of <body> that is the ONLY thing shown when printing
 * (see @media print in globals.css). Call window.print() after it has rendered.
 */
export function PrintArea({ data, paper }: { data: ReceiptData | null; paper: PaperWidth }) {
  if (typeof document === "undefined" || !data) return null;
  return createPortal(
    <div id="bazaros-print" aria-hidden>
      {/* No page margins. Paper width and roll length come from the printer driver (58mm / 80mm paper);
          the receipt itself is exactly that wide. ("size: 58mm auto" is not valid CSS, so no size here.) */}
      <style>{`@page { margin: 0; }`}</style>
      <Receipt data={data} paper={paper} />
    </div>,
    document.body,
  );
}
