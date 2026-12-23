import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { STATE_NAMES } from "@/lib/admin/names";
import { isUuid } from "@/lib/admin/params";
import { getBusiness, getPrices, type Business } from "@/lib/admin/products";
import { count, day, moment, PLAN_NAMES, taka } from "@/lib/console/plan";
import { SHOP_ROLES, type ShopRole } from "@/lib/console/roles";
import { PaymentList } from "../payment-list";
import { ChangePlan, RecordPayment } from "./forms";

export const metadata: Metadata = { title: "দোকান" };

const dhakaDay = (at: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(at);

/** What a logged change came down to, such as "Growth · চালু · ৩ জানুয়ারি, ২০২৭". */
function describe({ action, new_data }: Business["changes"][number]): string {
  const text = (key: string) => (typeof new_data?.[key] === "string" ? (new_data[key] as string) : null);
  const [plan, status, end, amount] = [text("plan"), text("status"), text("ends_at") ?? text("period_end"), new_data?.amount];
  const paid = action === "subscription.paid";
  return [
    paid ? `পেমেন্ট${amount ? ` ${taka(Number(amount))}` : ""}` : action === "subscription.admin_changed" ? null : action,
    plan && (PLAN_NAMES[plan] ?? plan),
    !paid && status && (STATE_NAMES[status] ?? status),
    end && `${day(end)} পর্যন্ত`,
  ].filter(Boolean).join(" · ");
}

export default async function BusinessPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [shop, prices] = isUuid(id) ? await Promise.all([getBusiness(id), getPrices()]) : [null, {}];
  if (!shop) notFound();
  const facts: [string, string][] = [
    ["প্ল্যান", `${PLAN_NAMES[shop.plan] ?? shop.plan} · ${STATE_NAMES[shop.state] ?? shop.state}`],
    ["শেষ দিন", shop.ends_at ? day(shop.ends_at) : "নেই"],
    ["মালিক", shop.owner_email ?? "—"],
    ["ফোন", shop.phone ?? "—"],
    ["ঠিকানা", shop.address ?? "—"],
  ];
  const usage: [string, number][] = [["বিল", shop.usage.sales], ["ইনভয়েস", shop.usage.invoices], ["পণ্য", shop.usage.products], ["কাস্টমার ও সাপ্লায়ার", shop.usage.contacts]];
  return (
    <>
      <Link href="/admin/bazaros" className="text-sm text-slate-400 hover:text-white">← সব দোকান</Link>
      <h1 className="mt-3 text-3xl font-bold">{shop.name}</h1>
      <p className="mt-2 text-slate-400">{day(shop.created_at)} থেকে</p>
      <div className="mt-8 grid items-start gap-4 xl:grid-cols-2">
        <section aria-labelledby="plan" className="panel p-6">
          <h2 id="plan" className="text-lg font-semibold">প্ল্যান ও যোগাযোগ</h2>
          <dl className="mt-2 divide-y divide-white/5">
            {facts.map(([label, value]) => (
              <div key={label} className="flex justify-between gap-4 py-2.5">
                <dt className="text-slate-400">{label}</dt>
                <dd className="min-w-0 break-words text-right text-white">{value}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section aria-labelledby="usage" className="panel p-6">
          <h2 id="usage" className="text-lg font-semibold">ব্যবহার</h2>
          <dl className="mt-2 divide-y divide-white/5">
            {usage.map(([label, value]) => (
              <div key={label} className="flex justify-between gap-4 py-2.5">
                <dt className="text-slate-400">{label}</dt>
                <dd className="text-white">{count(value)}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-2 text-sm text-slate-400">{shop.last_activity_at ? `শেষ টাকার এন্ট্রি ${moment(shop.last_activity_at)}` : "এখনো কোনো টাকার এন্ট্রি নেই।"}</p>
        </section>
        <section aria-labelledby="record" className="panel p-6">
          <h2 id="record" className="text-lg font-semibold">পেমেন্ট লিখুন</h2>
          <p className="mt-1 text-sm text-slate-400">বিকাশ, ক্যাশ বা ব্যাংকে আপনি নিজে যে টাকা পেয়েছেন।</p>
          <RecordPayment shop={shop.id} plan={shop.plan} prices={prices} />
        </section>
        <section aria-labelledby="change" className="panel p-6">
          <h2 id="change" className="text-lg font-semibold">প্ল্যান বদলান</h2>
          <p className="mt-1 text-sm text-slate-400">পেমেন্ট ছাড়াই ট্রায়াল বাড়ান, ফ্রি সময় দিন বা বাতিল করুন।</p>
          {/* A new key after each change, so the form starts from what is true now. */}
          <ChangePlan key={`${shop.plan} ${shop.status} ${shop.ends_at}`} shop={shop.id} plan={shop.plan} status={shop.status} endsOn={shop.ends_at ? dhakaDay(new Date(shop.ends_at)) : null} today={dhakaDay(new Date())} />
        </section>
        <section aria-labelledby="payments" className="panel p-6">
          <h2 id="payments" className="text-lg font-semibold">পেমেন্ট</h2>
          {shop.payments.length === 0 ? <p className="mt-2 text-sm text-slate-400">এখনো কোনো পেমেন্ট নেই।</p> : <PaymentList rows={shop.payments} />}
        </section>
        <section aria-labelledby="changes" className="panel p-6">
          <h2 id="changes" className="text-lg font-semibold">প্ল্যানের ইতিহাস</h2>
          {shop.changes.length === 0 && <p className="mt-2 text-sm text-slate-400">এখনো কোনো বদল নেই।</p>}
          <ol className="divide-y divide-white/5" aria-label="প্ল্যানের ইতিহাস">
            {shop.changes.map((change) => (
              <li key={change.id} className="py-4 text-sm">
                <p className="text-white">{describe(change)}</p>
                {change.reason && <p className="text-slate-300">{change.reason}</p>}
                <p className="break-all text-slate-400">{moment(change.created_at)} · {change.actor_email ?? "সিস্টেম"}</p>
              </li>
            ))}
          </ol>
        </section>
      </div>
      <section aria-labelledby="team" className="panel mt-4 p-6">
        <h2 id="team" className="text-lg font-semibold">টিম</h2>
        <ul className="mt-2 divide-y divide-white/5">
          {shop.members.map((member) => (
            <li key={member.email} className="flex justify-between gap-4 py-3">
              <span className="min-w-0">
                <span className="block break-all text-white">{member.name ?? member.email}</span>
                {member.name && <span className="block break-all text-sm text-slate-400">{member.email}</span>}
              </span>
              <span className="text-sm text-slate-300">{member.is_active ? (SHOP_ROLES[member.role as ShopRole] ?? member.role) : "বন্ধ"}</span>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
