"use client";

import Link from "next/link";
import { useActionState, useEffect, useMemo, useState } from "react";
import { CircleCheck, Loader2, RefreshCw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Field } from "@/features/shared/form-dialog";
import { useI18n } from "@/i18n/client";
import { formatTime } from "@/i18n/date";
import { fill, localDigits } from "@/i18n/format";
import { initialActionState } from "@/lib/action-state";
import { asciiDigits, formatBDT, parseAmountInput, poishaToInput, toPoisha, type Poisha } from "@/lib/money";
import { cn } from "@/lib/utils";
import { closeShiftAction, openShiftAction } from "./actions";
import { countTotal, DENOMINATIONS } from "./denominations";

export interface DrawerInfo {
  accountId: string;
  name: string;
  balance: number;
}

export interface OpenSession {
  id: string;
  accountId: string;
  openedAt: string;
  openedBy: string;
  openingFloat: number;
  expectedLive: number;
}

/**
 * Bills sold on THIS device but not yet on the server (Dexie outbox), live. `waiting` will sync by itself, so closing
 * waits for it; `failed` needs a person, so it only warns (it must not keep the shop from ever closing).
 */
function useUnsyncedBills(businessId: string): { waiting: number; failed: number } | null {
  const [bills, setBills] = useState<{ waiting: number; failed: number } | null>(null);
  useEffect(() => {
    let cancelled = false;
    let stop = () => {};
    const none = () => !cancelled && setBills({ waiting: 0, failed: 0 }); // no IndexedDB (private mode): nothing queued here
    void Promise.all([import("dexie"), import("@/features/pos/db")]).then(([{ liveQuery }, { getPosDb }]) => {
      if (cancelled) return;
      const db = getPosDb();
      const subscription = liveQuery(async () => {
        const unsent = await db.outbox.where({ businessId }).filter((e) => e.status !== "synced").toArray();
        const failed = unsent.filter((e) => e.status === "failed").length;
        return { waiting: unsent.length - failed, failed };
      }).subscribe({ next: setBills, error: none });
      stop = () => subscription.unsubscribe();
    }).catch(none);
    return () => {
      cancelled = true;
      stop();
    };
  }, [businessId]);
  return bills;
}

/** React resets a form after its action, also after an error. Keep what the user typed. */
const keepValues = (e: React.FormEvent) => e.preventDefault();

export function OpenShiftForm({ drawers }: { drawers: DrawerInfo[] }) {
  const { t, lang } = useI18n();
  const [state, formAction, pending] = useActionState(openShiftAction, initialActionState);
  const [drawerId, setDrawerId] = useState(drawers[0]?.accountId ?? "");
  const drawer = drawers.find((d) => d.accountId === drawerId);
  return (
    <form action={formAction} onReset={keepValues} className="panel flex max-w-xl flex-col gap-4" data-testid="open-shift">
      <h2 className="text-lg font-semibold text-white">{t.closing.openTitle}</h2>
      {drawers.length > 1 ? (
        <Field label={t.closing.drawer} htmlFor="os-drawer">
          <Select id="os-drawer" value={drawerId} onChange={(e) => setDrawerId(e.target.value)}>
            {drawers.map((d) => <option key={d.accountId} value={d.accountId}>{d.name}</option>)}
          </Select>
        </Field>
      ) : null}
      <input type="hidden" name="account_id" value={drawerId} />
      <Field label={`${t.closing.float} ৳`} htmlFor="os-float" hint={drawer ? fill(t.closing.floatHint, { amount: formatBDT(toPoisha(drawer.balance), { lang }) }) : undefined}>
        <Input key={drawerId} id="os-float" name="opening_float" inputMode="decimal" defaultValue={drawer ? poishaToInput(toPoisha(Math.max(0, drawer.balance))) : ""} className="font-display text-lg" />
      </Field>
      {state.error ? <p role="alert" className="text-sm text-rose-300">{state.error}</p> : null}
      <Button type="submit" size="lg" disabled={pending || !drawerId} className="w-fit">
        {pending ? <Loader2 aria-hidden className="animate-spin" /> : null}
        {t.closing.open}
      </Button>
    </form>
  );
}

export function CloseShiftForm({ session, businessId }: { session: OpenSession; businessId: string }) {
  const { t, lang } = useI18n();
  const [state, formAction, pending] = useActionState(closeShiftAction, initialActionState);
  const [counts, setCounts] = useState<Record<number, string>>({});
  const [loose, setLoose] = useState("");
  const unsynced = useUnsyncedBills(businessId);
  const money = (p: Poisha) => formatBDT(p, { lang });

  const counted = useMemo(() => {
    const n: Record<number, number> = {};
    for (const d of DENOMINATIONS) n[d] = Number(asciiDigits(counts[d] ?? "")) || 0;
    return countTotal(n, parseAmountInput(loose || "0") ?? (0 as Poisha));
  }, [counts, loose]);
  const expected = toPoisha(session.expectedLive);
  const diff = (counted - expected) as Poisha;

  return (
    <form action={formAction} onReset={keepValues} className="flex flex-col gap-6" data-testid="close-shift">
      <input type="hidden" name="register_session_id" value={session.id} />
      <input type="hidden" name="counted_cash" value={poishaToInput(counted)} />
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="glass-card p-5">
          <p className="text-sm text-slate-400">{fill(t.closing.openSince, { time: formatTime(session.openedAt, lang) })}</p>
          <p className="mt-1 text-sm text-slate-400">{fill(t.closing.openedBy, { name: session.openedBy })}</p>
          <p className="mt-2 text-sm text-slate-400">{t.closing.opening}: <span className="text-white">{money(toPoisha(session.openingFloat))}</span></p>
        </div>
        <div className="glass-card p-5">
          <p className="text-sm text-slate-400">{t.closing.expected}</p>
          <p className="mt-1 font-display text-2xl font-bold text-white tabular-nums" data-testid="expected-cash">{money(expected)}</p>
        </div>
        <div className="glass-card p-5">
          <p className="text-sm text-slate-400">{t.closing.counted}</p>
          <p className="mt-1 font-display text-2xl font-bold text-brand-300 tabular-nums" data-testid="counted-cash">{money(counted)}</p>
          <p className={cn("mt-1 text-sm font-semibold", diff === 0 ? "text-emerald-300" : "text-amber-200")} data-testid="live-variance">
            {diff === 0 ? t.closing.exact : `${diff > 0 ? t.closing.over : t.closing.short} ${money(Math.abs(diff) as Poisha)}`}
          </p>
        </div>
      </div>

      <fieldset className="panel">
        <legend className="sr-only">{t.closing.countNotes}</legend>
        <p className="mb-4 font-semibold text-white">{t.closing.countNotes}</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {DENOMINATIONS.map((d) => (
            <label key={d} className="flex flex-col gap-1.5 rounded-xl border border-white/[0.07] bg-white/[0.03] p-3">
              <span className="font-display text-sm font-bold text-brand-200">৳{localDigits(d, lang)} ×</span>
              <Input
                inputMode="numeric"
                value={counts[d] ?? ""}
                onChange={(e) => setCounts((c) => ({ ...c, [d]: e.target.value }))}
                aria-label={`৳${d}`}
                className="h-10 text-center"
              />
            </label>
          ))}
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label={`${t.ui.amount} ৳ (${t.ui.optional})`} htmlFor="cs-loose">
            <Input id="cs-loose" inputMode="decimal" value={loose} onChange={(e) => setLoose(e.target.value)} />
          </Field>
          <Field label={t.closing.closeNote} htmlFor="cs-note" optional>
            <Input id="cs-note" name="note" maxLength={300} />
          </Field>
        </div>
      </fieldset>

      {unsynced?.waiting || unsynced?.failed ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl bg-amber-400/10 px-4 py-3 text-sm text-amber-100 ring-1 ring-inset ring-amber-400/25">
          <TriangleAlert aria-hidden className="size-4" />
          <span className="flex-1">
            {unsynced.waiting
              ? fill(t.closing.unsynced, { count: localDigits(unsynced.waiting, lang) })
              : fill(t.closing.syncFailed, { count: localDigits(unsynced.failed, lang) })}
          </span>
          <Button asChild size="sm" variant="outline"><Link href="/app/pos"><RefreshCw aria-hidden />{t.closing.goPos}</Link></Button>
        </div>
      ) : null}
      {state.error ? <p role="alert" className="text-sm text-rose-300">{state.error}</p> : null}
      <Button type="submit" size="lg" className="w-fit" disabled={pending || unsynced === null || unsynced.waiting > 0}>
        {pending ? <Loader2 aria-hidden className="animate-spin" /> : null}
        {t.closing.close}
      </Button>
    </form>
  );
}

/** The outcome of a closed shift (server-rendered from the session row after closing). */
export function CloseResult({ expected, counted, variance }: { expected: number; counted: number; variance: number }) {
  const { t, lang } = useI18n();
  const money = (p: Poisha) => formatBDT(p, { lang });
  const v = toPoisha(variance);
  return (
    <div className="panel mb-6 flex max-w-xl flex-col gap-3" role="status" data-testid="close-result">
      <h2 className="flex items-center gap-2 text-lg font-semibold text-white"><CircleCheck aria-hidden className="size-5 text-emerald-400" />{t.closing.closed}</h2>
      <Row label={t.closing.expected} value={money(toPoisha(expected))} />
      <Row label={t.closing.counted} value={money(toPoisha(counted))} />
      <Row label={t.closing.variance} value={v === 0 ? t.closing.exact : `${v > 0 ? t.closing.over : t.closing.short} ${money(Math.abs(v) as Poisha)}`} tone={v === 0 ? "good" : "bad"} testId="close-variance" />
    </div>
  );
}

function Row({ label, value, tone, testId }: { label: string; value: string; tone?: "good" | "bad"; testId?: string }) {
  return (
    <div className="flex justify-between">
      <span className="text-slate-400">{label}</span>
      <span className={cn("font-semibold tabular-nums", tone === "good" ? "text-emerald-300" : tone === "bad" ? "text-rose-300" : "text-white")} data-testid={testId}>{value}</span>
    </div>
  );
}
