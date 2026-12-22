"use client";

import { useState } from "react";
import { HandCoins, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Field, FormDialog } from "@/features/shared/form-dialog";
import { useI18n } from "@/i18n/client";
import { poishaToInput, toPoisha } from "@/lib/money";
import { recordPaymentAction, setSubscriptionAction } from "./actions";
import type { Plan, SubStatus } from "./types";

const PAID_PLANS = ["starter", "growth", "pro"] as const;
type PaidPlan = (typeof PAID_PLANS)[number];
type Period = "monthly" | "yearly";
export type Prices = Partial<Record<Plan, { monthly: number; yearly: number }>>;

/** Money received by hand. The amount starts at the list price and can be changed (a discount). */
export function RecordPaymentButton({ businessId, businessName, currentPlan, prices }: { businessId: string; businessName: string; currentPlan: Plan; prices: Prices }) {
  const { t } = useI18n();
  const initial: PaidPlan = currentPlan === "free" ? "starter" : currentPlan;
  const [clientRef, setClientRef] = useState(() => crypto.randomUUID());
  const [plan, setPlan] = useState<PaidPlan>(initial);
  const [period, setPeriod] = useState<Period>("monthly");
  const listPrice = (p: PaidPlan, per: Period) => {
    const price = prices[p]?.[per];
    return price === undefined ? "" : poishaToInput(toPoisha(String(price)));
  };
  const [amount, setAmount] = useState(() => listPrice(initial, "monthly"));
  const reset = () => {
    setClientRef(crypto.randomUUID());
    setPlan(initial);
    setPeriod("monthly");
    setAmount(listPrice(initial, "monthly"));
  };
  return (
    <FormDialog
      title={`${t.admin.record}: ${businessName}`}
      description={t.admin.recordHelp}
      submitLabel={t.admin.recordSubmit}
      action={recordPaymentAction}
      onSuccess={reset}
      testId="record-payment-dialog"
      trigger={(open) => (
        <Button type="button" onClick={() => { reset(); open(); }}>
          <HandCoins aria-hidden />
          {t.admin.record}
        </Button>
      )}
    >
      <input type="hidden" name="business_id" value={businessId} />
      <input type="hidden" name="client_ref" value={clientRef} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t.billing.plan} htmlFor="rp-plan">
          <Select id="rp-plan" name="plan" value={plan} onChange={(e) => { const p = e.target.value as PaidPlan; setPlan(p); setAmount(listPrice(p, period)); }}>
            {PAID_PLANS.map((p) => <option key={p} value={p}>{t.plans[p].name}</option>)}
          </Select>
        </Field>
        <Field label={t.billing.period} htmlFor="rp-period">
          <Select id="rp-period" name="period" value={period} onChange={(e) => { const p = e.target.value as Period; setPeriod(p); setAmount(listPrice(plan, p)); }}>
            <option value="monthly">{t.billing.monthly}</option>
            <option value="yearly">{t.billing.yearly}</option>
          </Select>
        </Field>
      </div>
      <Field label={`${t.admin.amount} ৳`} htmlFor="rp-amount">
        <Input id="rp-amount" name="amount" required inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className="font-display text-lg" />
      </Field>
      <Field label={t.admin.reference} htmlFor="rp-ref" hint={t.admin.referenceHint}>
        <Input id="rp-ref" name="reference" required maxLength={100} autoComplete="off" />
      </Field>
    </FormDialog>
  );
}

/** Extend a trial, give free time, switch plan or cancel. endsOn: YYYY-MM-DD in Dhaka. */
export function ChangePlanButton({ businessId, businessName, plan, status, endsOn, today }: { businessId: string; businessName: string; plan: Plan; status: SubStatus | null; endsOn: string | null; today: string }) {
  const { t } = useI18n();
  const initialStatus = status === "active" || status === "canceled" ? status : "trialing";
  const [chosen, setChosen] = useState<string>(initialStatus);
  const [chosenPlan, setChosenPlan] = useState<string>(plan);
  const needsDate = chosen !== "canceled" && !(chosen === "active" && chosenPlan === "free");
  return (
    <FormDialog
      title={`${t.admin.change}: ${businessName}`}
      description={t.admin.changeHelp}
      submitLabel={t.admin.changeSubmit}
      action={setSubscriptionAction}
      testId="change-plan-dialog"
      trigger={(open) => (
        <Button type="button" variant="outline" onClick={() => { setChosen(initialStatus); setChosenPlan(plan); open(); }}>
          <SlidersHorizontal aria-hidden />
          {t.admin.change}
        </Button>
      )}
    >
      <input type="hidden" name="business_id" value={businessId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t.billing.plan} htmlFor="cp-plan">
          <Select id="cp-plan" name="plan" value={chosenPlan} onChange={(e) => setChosenPlan(e.target.value)}>
            {(["free", ...PAID_PLANS] as const).map((p) => <option key={p} value={p}>{t.plans[p].name}</option>)}
          </Select>
        </Field>
        <Field label={t.admin.status} htmlFor="cp-status">
          <Select id="cp-status" name="status" value={chosen} onChange={(e) => setChosen(e.target.value)}>
            {(["trialing", "active", "canceled"] as const).map((s) => <option key={s} value={s}>{t.billing.status[s]}</option>)}
          </Select>
        </Field>
      </div>
      <Field label={t.admin.until} htmlFor="cp-until" hint={t.admin.untilHint} optional={!needsDate}>
        <Input id="cp-until" name="until" type="date" min={needsDate ? today : undefined} defaultValue={endsOn ?? ""} required={needsDate} disabled={chosen === "canceled"} className="[color-scheme:dark]" />
      </Field>
      <Field label={t.ui.reason} htmlFor="cp-reason" hint={t.admin.reasonHint}>
        <Input id="cp-reason" name="reason" required maxLength={300} autoComplete="off" />
      </Field>
    </FormDialog>
  );
}
