"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Banknote, CircleCheck, Loader2, Plus, Trash2, Truck, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/i18n/client";
import { formatBDT, parseAmountInput, poishaToInput, type Poisha } from "@/lib/money";
import { cn } from "@/lib/utils";
import { availableMethods, checkoutProblem, followTotal, summarize, total } from "./cart";
import type { Cart, CodInfo, Customer, Payment, PaymentMethod, PosAccount } from "./types";

interface Row {
  key: number;
  method: PaymentMethod;
  amount: string;
  reference: string;
}

/**
 * Split payment: any mix of cash, bKash, Nagad, bank and due (বাকি) that adds up exactly to the bill.
 * The same checks as create_pos_sale run here first, so a sale that the server would reject can't be completed.
 */
export function PaymentDialog({
  open,
  onOpenChange,
  cart,
  accounts,
  customer,
  onChooseCustomer,
  onComplete,
  onCodChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  cart: Cart;
  accounts: readonly PosAccount[];
  customer: Customer | null;
  onChooseCustomer: () => void;
  onComplete: (payments: Payment[], tendered: Poisha | null) => Promise<void>;
  /** Omit to hide home delivery. */
  onCodChange?: (cod: CodInfo | null) => void;
}) {
  const { t, lang } = useI18n();
  const money = (p: Poisha) => formatBDT(p, { lang });
  const methods = useMemo(() => availableMethods(accounts), [accounts]);
  const billTotal = total(cart);
  const [rows, setRows] = useState<Row[]>([]);
  const [tenderedText, setTenderedText] = useState("");
  const [saving, setSaving] = useState(false);
  const nextKey = useRef(1);
  const completeRef = useRef<HTMLButtonElement>(null);

  // Every time the dialog opens: one line for the whole bill, cash or (home delivery) due from the courier.
  useEffect(() => {
    if (open) {
      setRows([{ key: nextKey.current++, method: cart.cod ? "due" : (methods[0] ?? "cash"), amount: poishaToInput(billTotal), reference: "" }]);
      setTenderedText("");
      setSaving(false);
    }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps -- reset only on open

  // The total changed under the entered payments (delivery charge typed, a discount committed late).
  const lastTotal = useRef(billTotal);
  useEffect(() => {
    const from = lastTotal.current;
    lastTotal.current = billTotal;
    if (from === billTotal) return;
    setRows((rs) => {
      const before = rs.map((r) => ({ method: r.method, amount: parseAmountInput(r.amount) ?? (0 as Poisha) }));
      const after = followTotal(before, from, billTotal);
      return rs.map((r, i) => (after[i] === before[i]!.amount ? r : { ...r, amount: poishaToInput(after[i]!) }));
    });
  }, [billTotal]);

  const payments: Payment[] = rows.map((r) => ({
    method: r.method,
    amount: parseAmountInput(r.amount) ?? (0 as Poisha),
    ...(r.reference.trim() ? { reference: r.reference.trim() } : {}),
  }));
  const tendered = tenderedText.trim() ? parseAmountInput(tenderedText) : null;
  const summary = summarize(cart, payments, tendered);
  const problem = checkoutProblem(cart, payments, tendered, accounts);
  // A due (বাকি) balances the bill, but that money has not been received.
  const fullyPaid = summary.remaining === 0 && summary.due === 0;
  const hasCash = rows.some((r) => r.method === "cash");

  const update = (key: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const addRow = () => {
    const used = new Set(rows.map((r) => r.method));
    const method = methods.find((m) => !used.has(m)) ?? "cash";
    setRows((rs) => [...rs, { key: nextKey.current++, method, amount: summary.remaining > 0 ? poishaToInput(summary.remaining) : "", reference: "" }]);
  };
  const fillRemaining = (key: number) => {
    const row = rows.find((r) => r.key === key);
    if (!row) return;
    const current = parseAmountInput(row.amount) ?? 0;
    update(key, { amount: poishaToInput(Math.max(0, current + summary.remaining) as Poisha) });
  };

  // Quick cash notes: exact, then the next round 100 / 500 / 1000 above the cash part.
  const quickNotes = useMemo(() => {
    const c = summary.cash;
    if (c <= 0) return [];
    const up = (step: number) => (Math.ceil(c / step) * step) as Poisha;
    return [...new Set([c, up(10_000), up(50_000), up(100_000)])].slice(0, 4) as Poisha[];
  }, [summary.cash]);

  async function submit() {
    if (problem || saving) return;
    setSaving(true);
    try {
      await onComplete(payments.filter((p) => p.amount > 0), hasCash ? tendered : null);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !saving && onOpenChange(o)}>
      <DialogContent className="max-w-xl" onOpenAutoFocus={(e) => { e.preventDefault(); completeRef.current?.focus({ preventScroll: true }); }}>
        <DialogTitle>{t.pos.payment.title}</DialogTitle>
        <DialogDescription className="sr-only">{t.pos.total}</DialogDescription>

        <form className="mt-5 flex flex-col gap-5" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <div className="flex items-end justify-between rounded-2xl bg-brand-400/10 px-5 py-4 ring-1 ring-inset ring-brand-400/30">
            <span className="text-sm font-semibold text-brand-200">{t.pos.total}</span>
            <span className="font-display text-3xl font-bold text-white tabular-nums" data-testid="pay-total">{money(billTotal)}</span>
          </div>

          {onCodChange ? (
            <CodSection
              cod={cart.cod ?? null}
              onChange={(cod) => {
                onCodChange(cod);
                // A split the cashier already entered stays; its amounts follow the total (effect above).
                if (rows.length !== 1) return;
                // Turning COD on: by default the courier collects the whole bill (as a due).
                const newTotal = (billTotal - (cart.cod?.charge ?? 0) + (cod?.charge ?? 0)) as Poisha;
                if (cod && !cart.cod) setRows([{ key: nextKey.current++, method: "due", amount: poishaToInput(newTotal), reference: "" }]);
                else if (!cod && cart.cod) setRows([{ key: nextKey.current++, method: methods[0] ?? "cash", amount: poishaToInput(newTotal), reference: "" }]);
              }}
            />
          ) : null}

          <ul className="flex flex-col gap-3">
            {rows.map((row) => (
              <li key={row.key} className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-3">
                <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t.pos.payment.title}>
                  {methods.map((m) => (
                    <button
                      key={m}
                      type="button"
                      role="radio"
                      aria-checked={row.method === m}
                      onClick={() => update(row.key, { method: m })}
                      className={cn(
                        "rounded-full border px-3 py-1.5 text-sm font-semibold transition",
                        row.method === m
                          ? m === "due"
                            ? "border-amber-400 bg-amber-400/15 text-amber-100"
                            : "border-brand-400 bg-brand-400/15 text-white"
                          : "border-white/10 bg-white/5 text-slate-300 hover:border-brand-400/50",
                      )}
                    >
                      {t.pos.methods[m]}
                    </button>
                  ))}
                </div>
                <div className="mt-3 flex items-center gap-2">
                  <Input
                    aria-label={`${t.pos.methods[row.method]} ৳`}
                    inputMode="decimal"
                    value={row.amount}
                    onChange={(e) => update(row.key, { amount: e.target.value })}
                    onFocus={(e) => e.target.select()}
                    className="font-display text-lg tabular-nums"
                    data-testid={`pay-amount-${row.method}`}
                  />
                  {summary.remaining !== 0 ? (
                    <Button type="button" variant="ghost" size="sm" onClick={() => fillRemaining(row.key)}>{t.pos.payment.fillRemaining}</Button>
                  ) : null}
                  {rows.length > 1 ? (
                    <Button type="button" variant="ghost" size="icon" aria-label={t.pos.remove} onClick={() => setRows((rs) => rs.filter((r) => r.key !== row.key))}>
                      <Trash2 aria-hidden />
                    </Button>
                  ) : null}
                </div>
                {["bkash", "nagad", "bank"].includes(row.method) ? (
                  <Input
                    className="mt-2 h-10 text-sm"
                    placeholder={t.pos.payment.reference}
                    aria-label={t.pos.payment.reference}
                    value={row.reference}
                    onChange={(e) => update(row.key, { reference: e.target.value })}
                  />
                ) : null}
                {row.method === "due" && !cart.cod ? (
                  <button type="button" onClick={onChooseCustomer} className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-amber-200 hover:underline">
                    <UserRound aria-hidden className="size-4" />
                    {customer ? (lang === "bn" && customer.nameBn ? customer.nameBn : customer.name) : t.pos.chooseCustomer}
                  </button>
                ) : null}
              </li>
            ))}
          </ul>

          {rows.length < methods.length ? (
            <Button type="button" variant="outline" size="sm" className="w-fit" onClick={addRow}>
              <Plus aria-hidden />
              {t.pos.payment.add}
            </Button>
          ) : null}

          {hasCash ? (
            <div className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-3">
              <label className="flex flex-col gap-2 text-sm font-semibold text-slate-200">
                <span className="inline-flex items-center gap-2"><Banknote aria-hidden className="size-4 text-brand-300" />{t.pos.payment.tendered}</span>
                <Input inputMode="decimal" value={tenderedText} onChange={(e) => setTenderedText(e.target.value)} className="font-display text-lg tabular-nums" data-testid="pay-tendered" />
              </label>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {quickNotes.map((n, i) => (
                  <button key={n} type="button" onClick={() => setTenderedText(poishaToInput(n))} className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-sm text-slate-200 hover:border-brand-400/50">
                    {i === 0 ? t.pos.payment.exact : formatBDT(n, { lang, decimals: "auto" })}
                  </button>
                ))}
              </div>
              {summary.change !== null && summary.change > 0 ? (
                <p className="mt-3 flex justify-between text-lg font-bold text-emerald-300">
                  <span>{t.pos.payment.change}</span>
                  <span className="tabular-nums" data-testid="pay-change">{money(summary.change)}</span>
                </p>
              ) : null}
            </div>
          ) : null}

          <div
            role="status"
            data-testid="pay-status"
            className={cn(
              "flex items-center justify-between rounded-xl px-4 py-3 text-sm font-semibold ring-1 ring-inset",
              fullyPaid ? "bg-emerald-400/10 text-emerald-200 ring-emerald-400/25" : "bg-amber-400/10 text-amber-100 ring-amber-400/25",
            )}
          >
            <span className="inline-flex items-center gap-2">
              {fullyPaid ? <CircleCheck aria-hidden className="size-4" /> : null}
              {fullyPaid ? t.pos.payment.balanced : summary.remaining === 0 ? (cart.cod ? t.pos.payment.courierCollects : t.pos.payment.dueLeft) : summary.remaining > 0 ? t.pos.payment.remaining : t.pos.payment.overpaid}
            </span>
            {fullyPaid ? null : <span className="tabular-nums">{money(Math.abs(summary.remaining || summary.due) as Poisha)}</span>}
          </div>
          {problem && problem !== "unbalanced" ? (
            <p role="alert" className="text-sm text-rose-300">{t.pos.payment.problems[problem]}</p>
          ) : null}

          <Button ref={completeRef} type="submit" size="lg" disabled={Boolean(problem) || saving} className="w-full">
            {saving ? <Loader2 aria-hidden className="animate-spin" /> : <CircleCheck aria-hidden />}
            {saving ? t.pos.payment.saving : t.pos.payment.complete}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const COURIERS = ["Pathao", "Steadfast", "RedX", "Sundarban", "Paperfly", "eCourier"];

/** Home delivery (cash on delivery): area + charge, courier and recipient. */
function CodSection({
  cod,
  onChange,
}: {
  cod: CodInfo | null;
  onChange: (cod: CodInfo | null) => void;
}) {
  const { t } = useI18n();
  const set = (patch: Partial<CodInfo>) => cod && onChange({ ...cod, ...patch });
  return (
    <div className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-3">
      <label className="flex items-center gap-3 text-sm font-semibold text-slate-200">
        <input
          type="checkbox"
          checked={Boolean(cod)}
          onChange={(e) =>
            onChange(e.target.checked ? { zone: "inside_dhaka", charge: null, courier: "", recipientName: "", recipientPhone: "", recipientAddress: "" } : null)
          }
          className="size-4 accent-brand-400"
          data-testid="cod-toggle"
        />
        <Truck aria-hidden className="size-4 text-brand-300" />
        {t.cod.toggle}
      </label>
      {cod ? (
        <div className="mt-3 flex flex-col gap-3">
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t.cod.zone}>
            {(["inside_dhaka", "outside_dhaka"] as const).map((z) => (
              <button
                key={z}
                type="button"
                role="radio"
                aria-checked={cod.zone === z}
                onClick={() => set({ zone: z })}
                className={cn(
                  "rounded-full border px-3 py-1.5 text-sm font-semibold transition",
                  cod.zone === z ? "border-brand-400 bg-brand-400/15 text-white" : "border-white/10 bg-white/5 text-slate-300 hover:border-brand-400/50",
                )}
              >
                {t.cod.zones[z]}
              </button>
            ))}
          </div>
          <DeliveryCharge charge={cod.charge} onChange={(charge) => set({ charge })} />
          <div className="grid gap-2 sm:grid-cols-2">
            <Input aria-label={t.cod.courier} placeholder={t.cod.courier} list="bazaros-couriers" value={cod.courier} onChange={(e) => set({ courier: e.target.value })} className="h-10" />
            <datalist id="bazaros-couriers">{COURIERS.map((c) => <option key={c} value={c} />)}</datalist>
            <Input aria-label={t.cod.recipient} placeholder={t.cod.recipient} value={cod.recipientName} onChange={(e) => set({ recipientName: e.target.value })} className="h-10" />
            <Input aria-label={t.cod.phone} placeholder={t.cod.phone} inputMode="tel" value={cod.recipientPhone} onChange={(e) => set({ recipientPhone: e.target.value })} className="h-10" />
            <Input aria-label={t.cod.address} placeholder={t.cod.address} value={cod.recipientAddress} onChange={(e) => set({ recipientAddress: e.target.value })} className="h-10" />
          </div>
          <p className="text-xs text-slate-400">{t.cod.note}</p>
        </div>
      ) : null}
    </div>
  );
}

/** The charge differs per order, so the seller types it, or marks the delivery as free (0). */
function DeliveryCharge({ charge, onChange }: { charge: Poisha | null; onChange: (charge: Poisha | null) => void }) {
  const { t } = useI18n();
  const [text, setText] = useState(charge === null ? "" : poishaToInput(charge));
  const inputRef = useRef<HTMLInputElement>(null);
  const free = charge === 0;
  return (
    <div className="flex items-center gap-2">
      <Input
        ref={inputRef}
        aria-label={`${t.cod.charge} ৳`}
        placeholder={`${t.cod.charge} ৳`}
        inputMode="decimal"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          onChange(parseAmountInput(e.target.value));
        }}
        onFocus={(e) => e.target.select()}
        className="h-10"
        data-testid="cod-charge"
      />
      <button
        type="button"
        aria-pressed={free}
        onClick={() => {
          setText(free ? "" : "0");
          onChange(free ? null : (0 as Poisha));
          if (free) inputRef.current?.focus();
        }}
        className={cn(
          "shrink-0 rounded-full border px-3 py-1.5 text-sm font-semibold transition",
          free ? "border-emerald-400 bg-emerald-400/15 text-emerald-100" : "border-white/10 bg-white/5 text-slate-300 hover:border-emerald-400/50",
        )}
        data-testid="cod-free"
      >
        {t.cod.freeDelivery}
      </button>
    </div>
  );
}
