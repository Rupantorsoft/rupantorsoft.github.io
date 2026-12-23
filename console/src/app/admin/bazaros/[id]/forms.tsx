"use client";

import { useRef, useState } from "react";
import { PAID_PLANS, PERIOD_NAMES, STATE_NAMES } from "@/lib/admin/names";
import type { Prices } from "@/lib/admin/products";
import { PLAN_NAMES } from "@/lib/console/plan";
import { ActionForm } from "../../action-form";
import { recordPaymentAction, setSubscriptionAction } from "../../product-actions";

const GRID = "grid gap-4 sm:grid-cols-2";
const FORM = "mt-4 flex flex-col gap-4";

/** Money received by hand. The amount starts at the list price and can be changed, for a discount. */
export function RecordPayment({ shop, plan: current, prices }: { shop: string; plan: string; prices: Prices }) {
  const initial = current === "free" ? "starter" : current;
  const [plan, setPlan] = useState(initial);
  const [period, setPeriod] = useState<"monthly" | "yearly">("monthly");
  const listPrice = prices[plan]?.[period];
  const [typed, setTyped] = useState<string | null>(null);
  // The same id until the payment is saved, so that trying again can't record it twice.
  const ref = useRef<string>(null);

  async function record(form: FormData) {
    form.set("client_ref", (ref.current ??= crypto.randomUUID()));
    const result = await recordPaymentAction(form);
    if (result.done) {
      ref.current = null;
      // What `clear` does to the form, also here: the two have to agree.
      setPlan(initial);
      setPeriod("monthly");
      setTyped(null);
    }
    return result;
  }

  return (
    <ActionForm action={record} submit="পেমেন্ট সেভ করুন" clear className={FORM}>
      <input type="hidden" name="shop_id" value={shop} />
      <div className={GRID}>
        <label className="field">
          প্ল্যান
          <select name="plan" value={plan} onChange={(e) => { setPlan(e.target.value); setTyped(null); }} className="select">
            {PAID_PLANS.map((p) => <option key={p} value={p}>{PLAN_NAMES[p]}</option>)}
          </select>
        </label>
        <label className="field">
          মেয়াদ
          <select name="period" value={period} onChange={(e) => { setPeriod(e.target.value as typeof period); setTyped(null); }} className="select">
            {Object.entries(PERIOD_NAMES).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
          </select>
        </label>
        <label className="field">
          কত টাকা পেয়েছেন (৳)
          <input name="amount" type="number" min="0.01" step="0.01" required value={typed ?? listPrice ?? ""} onChange={(e) => setTyped(e.target.value)} />
        </label>
        <label className="field">
          TrxID বা রসিদ নম্বর
          <input name="reference" required maxLength={100} autoComplete="off" />
        </label>
      </div>
      <p className="text-sm text-slate-400">প্ল্যান সাথে সাথে চালু হয়। আগেভাগে দিলে বর্তমান মেয়াদের পরে সময় যোগ হয়।</p>
    </ActionForm>
  );
}

/** Extend a trial, give free time, switch the plan or cancel, without a payment. Dates are days in Dhaka. */
export function ChangePlan({ shop, plan, status, endsOn, today }: { shop: string; plan: string; status: string | null; endsOn: string | null; today: string }) {
  const [chosen, setChosen] = useState(status === "active" || status === "canceled" ? status : "trialing");
  const [chosenPlan, setChosenPlan] = useState(plan);
  const needsDate = chosen !== "canceled" && !(chosen === "active" && chosenPlan === "free");
  return (
    <ActionForm action={setSubscriptionAction} submit="বদল সেভ করুন" confirm={chosen === "canceled" ? "প্ল্যান বাতিল করবেন? দোকান সাথে সাথে লক হতে পারে।" : undefined} className={FORM}>
      <input type="hidden" name="shop_id" value={shop} />
      <div className={GRID}>
        <label className="field">
          প্ল্যান
          <select name="plan" value={chosenPlan} onChange={(e) => setChosenPlan(e.target.value)} className="select">
            {["free", ...PAID_PLANS].map((p) => <option key={p} value={p}>{PLAN_NAMES[p]}</option>)}
          </select>
        </label>
        <label className="field">
          অবস্থা
          <select name="status" value={chosen} onChange={(e) => setChosen(e.target.value)} className="select">
            {["trialing", "active", "canceled"].map((s) => <option key={s} value={s}>{STATE_NAMES[s]}</option>)}
          </select>
        </label>
        <label className="field">
          শেষ দিন
          <input name="until" type="date" min={needsDate ? today : undefined} defaultValue={endsOn ?? ""} required={needsDate} disabled={chosen === "canceled"} className="[color-scheme:dark] disabled:opacity-50" />
        </label>
        <label className="field">
          কারণ
          <input name="reason" required maxLength={300} autoComplete="off" />
        </label>
      </div>
      <p className="text-sm text-slate-400">দোকানের মালিক কারণটি তাঁর অডিট লগে দেখতে পাবেন।</p>
    </ActionForm>
  );
}
