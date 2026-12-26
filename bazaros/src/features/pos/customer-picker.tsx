"use client";

import { useMemo, useState } from "react";
import { Phone, UserPlus, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/i18n/client";
import { toBanglaDigits } from "@/lib/money";
import { getPosDb } from "./db";
import { enqueueCustomer, enqueueCustomerRestore } from "./outbox";
import type { Customer } from "./types";

/**
 * Pick a customer for the bill (needed for a due). A new customer is usable at once, even offline:
 * it's saved on the device and queued for the server ahead of the sale that uses it.
 */
export function CustomerPicker({
  open,
  onOpenChange,
  customers,
  businessId,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  customers: readonly Customer[];
  businessId: string;
  onPick: (customer: Customer) => void;
}) {
  const { t, lang } = useI18n();
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);

  const matches = useMemo(() => {
    const words = query.trim().toLowerCase().replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d))).split(/\s+/).filter(Boolean);
    return customers.filter((c) => !c.removed && words.every((w) => c.search.includes(w))).slice(0, 40);
  }, [customers, query]);

  const reset = () => {
    setQuery("");
    setAdding(false);
    setName("");
    setPhone("");
    setError(null);
  };

  async function add() {
    const cleanPhone = phone.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d))).replace(/[\s-]/g, "");
    if (!name.trim()) return setError(t.onboarding.errors.name);
    if (cleanPhone && !/^\+?[0-9]{6,15}$/.test(cleanPhone)) return setError(t.onboarding.errors.phone);
    // The database rejects a second customer with the same phone, so reuse the existing one.
    const existing = cleanPhone ? customers.find((c) => c.phone === cleanPhone) : undefined;
    const customer = existing?.removed
      ? await enqueueCustomerRestore(getPosDb(), existing)
      : existing ?? (await enqueueCustomer(getPosDb(), { businessId, name: name.trim(), phone: cleanPhone || null }));
    onPick(customer);
    reset();
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) reset(); }}>
      <DialogContent>
        <DialogTitle>{adding ? t.pos.newCustomer : t.pos.chooseCustomer}</DialogTitle>
        <DialogDescription className="sr-only">{t.pos.searchCustomer}</DialogDescription>

        {adding ? (
          <form className="mt-5 flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); void add(); }}>
            <div className="flex flex-col gap-2">
              <Label htmlFor="cust-name">{t.pos.customerName}</Label>
              <Input id="cust-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus maxLength={120} />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="cust-phone">{t.pos.customerPhone} <span className="font-normal text-slate-400">({t.common.optional})</span></Label>
              <Input id="cust-phone" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="01XXXXXXXXX" />
            </div>
            {error ? <p role="alert" className="text-sm text-rose-300">{error}</p> : null}
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => setAdding(false)}>{t.pos.chooseCustomer}</Button>
              <Button type="submit" className="flex-1">{t.pos.addCustomer}</Button>
            </div>
          </form>
        ) : (
          <div className="mt-5 flex flex-col gap-3">
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t.pos.searchCustomer} autoFocus aria-label={t.pos.searchCustomer} />
            <ul className="max-h-72 overflow-y-auto rounded-xl border border-white/[0.07]" aria-label={t.pos.customer}>
              {matches.length === 0 ? (
                <li className="p-4 text-center text-sm text-slate-400">{t.pos.noCustomers}</li>
              ) : (
                matches.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => { onPick(c); reset(); onOpenChange(false); }}
                      className="flex w-full items-center gap-3 border-b border-white/5 px-4 py-3 text-left transition last:border-b-0 hover:bg-white/5"
                    >
                      <UserRound aria-hidden className="size-4 text-brand-300" />
                      <span className="flex-1 font-semibold text-white">{lang === "bn" && c.nameBn ? c.nameBn : c.name}</span>
                      {c.phone ? (
                        <span className="inline-flex items-center gap-1 text-sm text-slate-400">
                          <Phone aria-hidden className="size-3.5" />
                          {lang === "bn" ? toBanglaDigits(c.phone) : c.phone}
                        </span>
                      ) : null}
                    </button>
                  </li>
                ))
              )}
            </ul>
            <Button type="button" variant="outline" onClick={() => { setAdding(true); setName(/\d/.test(query) ? "" : query); setPhone(/\d/.test(query) ? query : ""); }}>
              <UserPlus aria-hidden />
              {t.pos.newCustomer}
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
