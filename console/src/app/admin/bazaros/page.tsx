import type { Metadata } from "next";
import Link from "next/link";
import { STATE_FILTERS, STATE_NAMES } from "@/lib/admin/names";
import { readChoice, readList, type SearchParams } from "@/lib/admin/params";
import { getBazarosOverview, getBusinesses } from "@/lib/admin/products";
import { count, day, PLAN_NAMES, taka } from "@/lib/console/plan";
import { Filters, Pager, SearchForm, Stats } from "../list";
import { ProductHeader } from "../product-header";
import { BAZAROS } from "./tabs";

export const metadata: Metadata = { title: "BazarOS" };

export default async function BazarosPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const { q, offset } = readList(params);
  const state = readChoice(params.state, STATE_FILTERS);
  const [stats, { total, rows }] = await Promise.all([getBazarosOverview(), getBusinesses(q, state, offset)]);
  return (
    <>
      <ProductHeader {...BAZAROS} current="/admin/bazaros" />
      <Stats
        items={[
          { label: "মোট দোকান", value: count(stats.businesses), note: `এ মাসে নতুন ${count(stats.new_this_month)}টি` },
          { label: "চালু প্ল্যান", value: count(stats.active), note: `ফ্রি ট্রায়ালে ${count(stats.trialing)}টি` },
          { label: "মেয়াদ শেষ", value: count(stats.expired), note: `৭ দিনের মধ্যে শেষ হবে ${count(stats.ending_soon)}টি`, warn: stats.ending_soon > 0 },
          { label: "এ মাসে এসেছে", value: taka(stats.revenue_this_month), note: `এ পর্যন্ত ${taka(stats.revenue_total)}` },
        ]}
      />
      <Filters path="/admin/bazaros" name="state" label="প্ল্যানের অবস্থা" options={STATE_FILTERS} current={state} keep={{ q }} />
      <SearchForm q={q} label="নাম, মালিকের ইমেইল বা ফোন" keep={{ state }} />
      {rows.length > 0 && (
        <ul className="panel mt-6 divide-y divide-white/5" aria-label="দোকান">
          {rows.map((shop) => (
            <li key={shop.id}>
              <Link href={`/admin/bazaros/${shop.id}`} className="flex flex-col gap-1 p-5 hover:bg-white/[0.03] sm:flex-row sm:items-center sm:justify-between sm:gap-6">
                <span className="min-w-0">
                  <span className="block font-semibold text-white">{shop.name}</span>
                  <span className="block break-all text-sm text-slate-400">{[shop.owner_email, shop.phone].filter(Boolean).join(" · ")}</span>
                </span>
                <span className="text-sm sm:text-right">
                  <span className="block text-slate-200">{PLAN_NAMES[shop.plan] ?? shop.plan} · {STATE_NAMES[shop.state] ?? shop.state}</span>
                  <span className="block text-slate-400">{shop.ends_at ? `শেষ দিন ${day(shop.ends_at)}` : "শেষ তারিখ নেই"}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Pager path="/admin/bazaros" params={{ q, state }} offset={offset} total={total} />
    </>
  );
}
