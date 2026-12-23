import type { Metadata } from "next";
import { readList, type SearchParams } from "@/lib/admin/params";
import { getReachflow, getReachflowUsers, type ReachflowSettings } from "@/lib/admin/products";
import { count, taka } from "@/lib/console/plan";
import { ActionForm } from "../action-form";
import { Pager, SearchForm, Stats } from "../list";
import { creditWalletAction, pricingAction, repriceAction, syncCatalogAction, syncOrdersAction } from "../product-actions";
import { ProductHeader } from "../product-header";
import { NO_ANSWER, REACHFLOW, usd } from "./tabs";

export const metadata: Metadata = { title: "ReachFlow" };

const SMALL = "btn-small text-brand-300";

export default async function ReachflowPage({ searchParams }: { searchParams: SearchParams }) {
  const { q, offset } = readList(await searchParams);
  const [data, users] = await Promise.all([getReachflow(), getReachflowUsers(q, offset)]);
  return (
    <>
      <ProductHeader {...REACHFLOW} current="/admin/reachflow" />
      {data ? <Shop {...data} /> : <p role="alert" className="notice-error mt-6">{NO_ANSWER}</p>}
      <section aria-labelledby="credit" className="panel mt-4 p-6">
        <h2 id="credit" className="text-lg font-semibold">ওয়ালেটে টাকা যোগ করুন</h2>
        <p className="mt-1 text-sm text-slate-400">কাস্টমার আপনাকে সরাসরি টাকা দিলে। এখান থেকে টাকা ফেরত নেওয়া যায় না, তাই ইমেইল ও পরিমাণ মিলিয়ে নিন।</p>
        <ActionForm action={creditWalletAction} submit="টাকা যোগ করুন" confirm="ইমেইল ও পরিমাণ ঠিক আছে?" clear className="mt-4 flex flex-col gap-4">
          <div className="grid gap-4 md:grid-cols-3">
            <label className="field">
              কাস্টমারের ইমেইল
              <input name="email" type="email" required autoComplete="off" />
            </label>
            <label className="field">
              পরিমাণ (৳)
              <input name="amount" type="number" min="1" max="1000000" step="0.01" required />
            </label>
            <label className="field">
              নোট (যেমন বিকাশ TrxID)
              <input name="note" maxLength={200} autoComplete="off" />
            </label>
          </div>
        </ActionForm>
      </section>
      <section aria-labelledby="customers" className="mt-10">
        <h2 id="customers" className="text-xl font-semibold">কাস্টমার</h2>
        <SearchForm q={q} label="নাম বা ইমেইল" />
        {users.rows.length > 0 && (
          <ul className="panel mt-6 divide-y divide-white/5" aria-label="কাস্টমার">
            {users.rows.map((user) => (
              <li key={user.id} className="flex flex-col gap-1 p-5 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
                <span className="min-w-0">
                  <span className="block break-all font-semibold text-white">
                    {user.full_name?.trim() || user.email || user.id}
                    {user.is_admin && <span className="ml-2 text-sm font-normal text-brand-300">অ্যাডমিন</span>}
                  </span>
                  {user.full_name?.trim() && <span className="block break-all text-sm text-slate-400">{user.email}</span>}
                </span>
                <span className="text-sm sm:text-right">
                  <span className="block text-slate-200">ব্যালেন্স {taka(Number(user.balance_bdt))}</span>
                  <span className="block text-slate-400">{count(Number(user.order_count))}টি অর্ডার, খরচ {taka(Number(user.spent_bdt))}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
        <Pager path="/admin/reachflow" params={{ q }} offset={offset} total={users.total} />
      </section>
    </>
  );
}

function Shop({ settings, services, balance }: NonNullable<Awaited<ReturnType<typeof getReachflow>>>) {
  const active = services.filter((s) => s.is_active).length;
  const paused = services.filter((s) => s.paused_for_margin).length;
  return (
    <>
      {balance?.low_balance && (
        <p role="alert" className="notice-error mt-6">
          ডেলিভারি ব্যালেন্স মাত্র {usd(balance.balance_usd)}। শেষ হয়ে গেলে নতুন অর্ডার ব্যর্থ হবে আর টাকা ফেরত যাবে। ডেলিভারি অ্যাকাউন্টে টপ-আপ করুন।
        </p>
      )}
      <Stats
        items={[
          { label: "ডেলিভারি ব্যালেন্স", value: balance ? usd(balance.balance_usd) : "পাওয়া যায়নি", note: `${usd(settings.low_balance_usd)}-এর নিচে নামলে সতর্কতা`, warn: !balance || balance.low_balance },
          { label: "চালু সার্ভিস", value: count(active), note: `মোট ${count(services.length)}টি` },
          { label: "মার্জিনের কারণে বন্ধ", value: count(paused), warn: paused > 0 },
        ]}
      />
      <div className="mt-6 flex flex-col gap-3">
        <ActionForm action={syncCatalogAction} submit="ডেলিভারি সিস্টেম থেকে ক্যাটালগ আনুন" buttonClass={SMALL} className="flex flex-col gap-2" />
        <ActionForm action={syncOrdersAction} submit="এখনই অর্ডারের অবস্থা মেলান" buttonClass={SMALL} className="flex flex-col gap-2" />
      </div>
      <section aria-labelledby="pricing" className="panel mt-6 p-6">
        <h2 id="pricing" className="text-lg font-semibold">দামের নিয়ম</h2>
        <p className="mt-1 text-sm text-slate-400">মার্কআপ আর ন্যূনতম মার্জিন পাইকারি খরচের ওপর হিসাব হয়।</p>
        <Pricing settings={settings} />
        <ActionForm action={repriceAction} submit="সব দাম নতুন করে হিসাব" confirm="হাতে বসানো দামও বদলে যাবে। সব সার্ভিসের দাম বদলাবেন?" buttonClass={SMALL} className="mt-4 flex flex-col gap-2 border-t border-white/5 pt-4" />
      </section>
    </>
  );
}

function Pricing({ settings }: { settings: ReachflowSettings }) {
  const numbers = [
    { name: "usd_to_bdt", label: "১ ডলার = কত টাকা", min: 1, max: 1000 },
    { name: "markup_pct", label: "মার্কআপ %", min: 0, max: 1000 },
    { name: "min_margin_pct", label: "ন্যূনতম মার্জিন %", min: 0, max: 1000 },
    { name: "low_balance_usd", label: "কত ডলারের নিচে সতর্কতা", min: 0, max: 1000000 },
  ] as const;
  return (
    <ActionForm action={pricingAction} submit="নিয়ম সেভ করুন" className="mt-4 flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {numbers.map(({ name, label, min, max }) => (
          <label key={name} className="field">
            {label}
            <input name={name} type="number" min={min} max={max} step="any" required defaultValue={settings[name]} />
          </label>
        ))}
        <label className="field">
          মার্জিন কম হয়ে গেলে
          <select name="margin_policy" defaultValue={settings.margin_policy} className="select">
            <option value="reprice">দাম নতুন করে বসবে</option>
            <option value="pause">সার্ভিস বন্ধ হবে</option>
          </select>
        </label>
      </div>
    </ActionForm>
  );
}
