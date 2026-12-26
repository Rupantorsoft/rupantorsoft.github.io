"use client";

import { useMemo, useState } from "react";
import { BellRing, Calculator, Minus, NotebookTabs, Plus, ShoppingCart, Trash2, Wallet } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useI18n } from "@/i18n/client";
import { formatBDT, formatQty, lineTotal, sumPoisha, toMilli, toPoisha, type Milli, type Poisha } from "@/lib/money";
import { cn } from "@/lib/utils";

// Sample data for the preview only; nothing here touches the backend.
const PRODUCTS = [
  { id: "rice", en: "Miniket rice", bn: "মিনিকেট চাল", unit: { en: "kg", bn: "কেজি" }, price: toPoisha("75"), step: toMilli("1") },
  { id: "oil", en: "Soybean oil 1L", bn: "সয়াবিন তেল ১ লি.", unit: { en: "pc", bn: "টি" }, price: toPoisha("175"), step: toMilli("1") },
  { id: "dal", en: "Masoor dal", bn: "মসুর ডাল", unit: { en: "kg", bn: "কেজি" }, price: toPoisha("120"), step: toMilli("0.5") },
  { id: "soap", en: "Bath soap", bn: "গোসলের সাবান", unit: { en: "pc", bn: "টি" }, price: toPoisha("55"), step: toMilli("1") },
  { id: "tee", en: "Cotton T-shirt (L)", bn: "সুতি টি-শার্ট (L)", unit: { en: "pc", bn: "টি" }, price: toPoisha("450"), step: toMilli("1") },
  { id: "egg", en: "Eggs (dozen)", bn: "ডিম (ডজন)", unit: { en: "dz", bn: "ডজন" }, price: toPoisha("150"), step: toMilli("1") },
] as const;
type ProductId = (typeof PRODUCTS)[number]["id"];

const DUES = [
  { en: "Jamal Uddin", bn: "জামাল উদ্দিন", due: toPoisha("1470"), last: { en: "3 days ago", bn: "৩ দিন আগে" } },
  { en: "Shirin Akter", bn: "শিরিন আক্তার", due: toPoisha("860"), last: { en: "Yesterday", bn: "গতকাল" } },
  { en: "Rafiq Store", bn: "রফিক স্টোর", due: toPoisha("5250"), last: { en: "2 weeks ago", bn: "২ সপ্তাহ আগে" } },
  { en: "Nasima Begum", bn: "নাসিমা বেগম", due: toPoisha("320"), last: { en: "Today", bn: "আজ" } },
];

const WEEK = [
  { en: "Sat", bn: "শনি", in: 18400, out: 6200 },
  { en: "Sun", bn: "রবি", in: 22100, out: 9800 },
  { en: "Mon", bn: "সোম", in: 15700, out: 4100 },
  { en: "Tue", bn: "মঙ্গল", in: 19900, out: 12500 },
  { en: "Wed", bn: "বুধ", in: 24300, out: 7300 },
  { en: "Thu", bn: "বৃহঃ", in: 28800, out: 8900 },
  { en: "Fri", bn: "শুক্র", in: 31200, out: 10400 },
].map((d) => ({ ...d, in: toPoisha(d.in), out: toPoisha(d.out) }));

export function FeaturePreview() {
  const { t } = useI18n();
  return (
    <Tabs defaultValue="pos" className="w-full">
      <TabsList className="flex w-full">
        <TabsTrigger value="pos"><ShoppingCart aria-hidden className="size-4" />{t.landing.previewTabs.pos}</TabsTrigger>
        <TabsTrigger value="dues"><NotebookTabs aria-hidden className="size-4" />{t.landing.previewTabs.dues}</TabsTrigger>
        <TabsTrigger value="cashflow"><Wallet aria-hidden className="size-4" />{t.landing.previewTabs.cashflow}</TabsTrigger>
        <TabsTrigger value="closing"><Calculator aria-hidden className="size-4" />{t.landing.previewTabs.closing}</TabsTrigger>
      </TabsList>
      <div className="mt-4 rounded-2xl border border-white/[0.07] bg-ink-950/50 p-4 sm:p-6">
        <TabsContent value="pos" className="mt-0"><PosPreview /></TabsContent>
        <TabsContent value="dues" className="mt-0"><DuesPreview /></TabsContent>
        <TabsContent value="cashflow" className="mt-0"><CashflowPreview /></TabsContent>
        <TabsContent value="closing" className="mt-0"><ClosingPreview /></TabsContent>
      </div>
    </Tabs>
  );
}

function PosPreview() {
  const { t, lang } = useI18n();
  const [cart, setCart] = useState<Partial<Record<ProductId, Milli>>>({ rice: toMilli("2.5"), oil: toMilli("1") });
  const [cash, setCash] = useState<Poisha>(toPoisha("200"));
  const [bkash, setBkash] = useState<Poisha>(toPoisha("150"));

  const lines = PRODUCTS.flatMap((p) => {
    const qty = cart[p.id];
    return qty ? [{ ...p, qty, total: lineTotal(p.price, qty) }] : [];
  });
  const total = sumPoisha(lines.map((l) => l.total));
  // Keep the split valid when the bill shrinks: cash ≤ total, bKash ≤ remainder, due = rest.
  const cashPaid = Math.min(cash, total) as Poisha;
  const bkashPaid = Math.min(bkash, total - cashPaid) as Poisha;
  const due = (total - cashPaid - bkashPaid) as Poisha;
  const money = (p: Poisha) => formatBDT(p, { lang });

  const change = (id: ProductId, step: Milli, dir: 1 | -1) =>
    setCart((c) => {
      const nextQty = (c[id] ?? 0) + dir * step;
      const copy = { ...c };
      if (nextQty <= 0) delete copy[id];
      else copy[id] = nextQty as Milli;
      return copy;
    });

  return (
    <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
      <div>
        <h3 className="mb-3 text-sm font-semibold text-slate-400">{t.landing.pos.products}</h3>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {PRODUCTS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => change(p.id, p.step, 1)}
              className="flex flex-col items-start gap-1 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-left transition hover:border-brand-400/50 hover:bg-white/[0.06]"
            >
              <span className="text-sm font-semibold leading-tight text-white">{p[lang]}</span>
              <span className="text-xs text-slate-400">
                {money(p.price)}/{p.unit[lang]}
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-white/[0.07] bg-ink-900/80 p-4" aria-live="polite">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white">{t.landing.pos.cart}</h3>
          {lines.length ? (
            <button type="button" onClick={() => setCart({})} className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white">
              <Trash2 aria-hidden className="size-3.5" />{t.landing.pos.clear}
            </button>
          ) : null}
        </div>
        {lines.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-400">{t.landing.pos.empty}</p>
        ) : (
          <ul className="flex flex-col gap-2 text-sm">
            {lines.map((l) => (
              <li key={l.id} className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate">{l[lang]}</span>
                <button type="button" aria-label="−" onClick={() => change(l.id, l.step, -1)} className="rounded-md border border-white/15 p-0.5 text-slate-300 hover:border-brand-400/60 hover:text-white"><Minus className="size-3" /></button>
                <span className="w-16 whitespace-nowrap text-center tabular-nums">{formatQty(l.qty, lang)} {l.unit[lang]}</span>
                <button type="button" aria-label="+" onClick={() => change(l.id, l.step, 1)} className="rounded-md border border-white/15 p-0.5 text-slate-300 hover:border-brand-400/60 hover:text-white"><Plus className="size-3" /></button>
                <span className="w-24 text-right tabular-nums">{money(l.total)}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="flex justify-between border-t border-white/10 pt-3 text-base font-semibold text-white">
          <span>{t.landing.pos.total}</span>
          <span className="tabular-nums" data-testid="preview-total">{money(total)}</span>
        </div>

        <fieldset className="flex flex-col gap-2 text-sm" disabled={total === 0}>
          <legend className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-400">{t.landing.pos.payments}</legend>
          <SplitSlider label={t.landing.pos.cash} value={cashPaid} max={total} onChange={setCash} display={money(cashPaid)} />
          <SplitSlider label={t.landing.pos.bkash} value={bkashPaid} max={(total - cashPaid) as Poisha} onChange={setBkash} display={money(bkashPaid)} />
          <div className="flex justify-between rounded-lg bg-amber-400/10 px-2.5 py-1.5 text-amber-200 ring-1 ring-inset ring-amber-400/25">
            <span>{t.landing.pos.due}</span>
            <span className="font-medium tabular-nums" data-testid="preview-due">{money(due)}</span>
          </div>
        </fieldset>
        <p className="text-xs text-slate-400">{t.landing.pos.note}</p>
      </div>
    </div>
  );
}

function SplitSlider({ label, value, max, onChange, display }: { label: string; value: Poisha; max: Poisha; onChange: (v: Poisha) => void; display: string }) {
  return (
    <label className="grid grid-cols-[4.5rem_1fr_6rem] items-center gap-2">
      <span>{label}</span>
      <input
        type="range"
        min={0}
        max={max}
        step={1000}
        value={value}
        onChange={(e) => onChange(Number(e.target.value) as Poisha)}
        className="accent-brand-400"
      />
      <span className="text-right tabular-nums">{display}</span>
    </label>
  );
}

function DuesPreview() {
  const { t, lang } = useI18n();
  const total = useMemo(() => sumPoisha(DUES.map((d) => d.due)), []);
  return (
    <div className="flex flex-col gap-4">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-wider text-slate-400">
            <tr>
              <th className="py-2 font-medium">{t.landing.dues.customer}</th>
              <th className="py-2 font-medium">{t.landing.dues.lastPaid}</th>
              <th className="py-2 text-right font-medium">{t.landing.dues.due}</th>
              <th className="py-2" />
            </tr>
          </thead>
          <tbody>
            {DUES.map((d) => (
              <tr key={d.en} className="border-t border-white/5">
                <td className="py-2.5 font-semibold text-white">{d[lang]}</td>
                <td className="py-2.5 text-slate-400">{d.last[lang]}</td>
                <td className="py-2.5 text-right tabular-nums text-amber-200">{formatBDT(d.due, { lang })}</td>
                <td className="py-2.5 text-right">
                  <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-slate-300">
                    <BellRing aria-hidden className="size-3" />{t.landing.dues.remind}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex justify-between rounded-xl bg-white/[0.04] px-4 py-3 font-semibold text-white ring-1 ring-inset ring-white/10">
        <span>{t.landing.dues.total}</span>
        <span className="tabular-nums">{formatBDT(total, { lang })}</span>
      </div>
    </div>
  );
}

function CashflowPreview() {
  const { t, lang } = useI18n();
  const max = Math.max(...WEEK.map((d) => d.in));
  const totalIn = sumPoisha(WEEK.map((d) => d.in));
  const totalOut = sumPoisha(WEEK.map((d) => d.out));
  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-3 gap-3 text-center">
        <Stat label={t.landing.cashflow.in} value={formatBDT(totalIn, { lang, decimals: "auto" })} tone="text-brand-300" />
        <Stat label={t.landing.cashflow.out} value={formatBDT(totalOut, { lang, decimals: "auto" })} tone="text-violet-300" />
        <Stat label={t.landing.cashflow.net} value={formatBDT((totalIn - totalOut) as Poisha, { lang, decimals: "auto" })} tone="text-white" />
      </div>
      <div>
        <p className="mb-2 text-xs text-slate-400">{t.landing.cashflow.week}</p>
        <div className="flex h-40 items-end gap-2 sm:gap-4" role="img" aria-label={t.landing.cashflow.week}>
          {WEEK.map((d) => (
            <div key={d.en} className="flex flex-1 flex-col items-center gap-1">
              <div className="flex h-32 w-full items-end justify-center gap-1">
                <div className="w-1/2 max-w-5 rounded-t bg-gradient-to-t from-brand-500 to-brand-300" style={{ height: `${(d.in / max) * 100}%` }} title={formatBDT(d.in, { lang })} />
                <div className="w-1/2 max-w-5 rounded-t bg-gradient-to-t from-violet-600 to-violet-400" style={{ height: `${(d.out / max) * 100}%` }} title={formatBDT(d.out, { lang })} />
              </div>
              <span className="text-xs text-slate-400">{d[lang]}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function ClosingPreview() {
  const { t, lang } = useI18n();
  const opening = toPoisha("5000");
  const sales = toPoisha("12450");
  const collections = toPoisha("1800");
  const expenses = toPoisha("650");
  const expected = (opening + sales + collections - expenses) as Poisha;
  const counted = (expected - toPoisha("50")) as Poisha;
  const rows: [string, Poisha, string?][] = [
    [t.landing.closing.opening, opening],
    [t.landing.closing.sales, sales, "+"],
    [t.landing.closing.collections, collections, "+"],
    [t.landing.closing.expenses, expenses, "−"],
  ];
  return (
    <div className="mx-auto flex max-w-md flex-col gap-2 text-sm">
      {rows.map(([label, value, sign]) => (
        <div key={label} className="flex justify-between">
          <span className="text-slate-400">{sign ? `${sign} ` : ""}{label}</span>
          <span className="tabular-nums">{formatBDT(value, { lang })}</span>
        </div>
      ))}
      <div className="flex justify-between border-t border-white/10 pt-2 font-semibold text-white">
        <span>{t.landing.closing.expected}</span>
        <span className="tabular-nums">{formatBDT(expected, { lang })}</span>
      </div>
      <div className="flex justify-between">
        <span>{t.landing.closing.counted}</span>
        <span className="tabular-nums">{formatBDT(counted, { lang })}</span>
      </div>
      <div className="flex justify-between rounded-lg bg-rose-400/10 px-3 py-2 font-semibold text-rose-200 ring-1 ring-inset ring-rose-400/25">
        <span>{t.landing.closing.variance}</span>
        <span className="tabular-nums">{formatBDT((expected - counted) as Poisha, { lang })}</span>
      </div>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone: string }) {
  return (
    <div className="rounded-xl bg-white/[0.04] p-3 ring-1 ring-inset ring-white/10">
      <p className="text-xs text-slate-400">{label}</p>
      <p className={cn("mt-1 text-base font-semibold tabular-nums sm:text-lg", tone)}>{value}</p>
    </div>
  );
}
