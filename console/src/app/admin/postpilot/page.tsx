import type { Metadata } from "next";
import { ACCOUNT_FILTERS } from "@/lib/admin/names";
import { readChoice, readList, type SearchParams } from "@/lib/admin/params";
import { getPostpilot, type PostpilotAccount } from "@/lib/admin/products";
import { count, moment } from "@/lib/console/plan";
import { ActionForm } from "../action-form";
import { Filters, Pager, SearchForm, Stats } from "../list";
import { suspendAction, tokenLimitAction } from "../product-actions";
import { ProductHeader } from "../product-header";

export const metadata: Metadata = { title: "Post Pilot" };

const PATH = "/admin/postpilot";

export default async function PostpilotPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const { q, offset } = readList(params);
  const filter = readChoice(params.filter, ACCOUNT_FILTERS);
  const data = await getPostpilot(q, filter, offset);
  const header = <ProductHeader app="postpilot" about="অ্যাকাউন্ট, AI টোকেনের সীমা আর স্থগিত করা। Facebook পেজের সংযোগ পরীক্ষা বা ডিসকানেক্ট করতে আগের অ্যাডমিনে যান।" />;
  if (!data) {
    return (
      <>
        {header}
        <p role="alert" className="notice-error mt-6">এই পেজের ডাটাবেস ফাইল এখনো চালানো হয়নি। ততদিন আগের অ্যাডমিন ব্যবহার করুন।</p>
      </>
    );
  }
  return (
    <>
      {header}
      <Stats
        items={[
          { label: "অ্যাকাউন্ট", value: count(data.accounts), note: `স্থগিত ${count(data.suspended)}টি` },
          { label: "Facebook পেজ", value: count(data.pages), note: data.broken_pages > 0 ? `${count(data.broken_pages)}টিতে সমস্যা` : "সব সংযোগ ঠিক আছে", warn: data.broken_pages > 0 },
          { label: "এ মাসের AI টোকেন", value: count(data.tokens) },
        ]}
      />
      <Filters path={PATH} name="filter" label="অ্যাকাউন্টের অবস্থা" options={ACCOUNT_FILTERS} current={filter} keep={{ q }} />
      <SearchForm q={q} label="নাম বা ইমেইল" keep={{ filter }} />
      {data.rows.length > 0 && (
        <ul className="panel mt-6 divide-y divide-white/5" aria-label="অ্যাকাউন্ট">
          {data.rows.map((account) => <Account key={account.id} account={account} />)}
        </ul>
      )}
      <Pager path={PATH} params={{ q, filter }} offset={offset} total={data.total} />
    </>
  );
}

function Account({ account }: { account: PostpilotAccount }) {
  const who = account.name ?? account.email ?? account.id;
  const limit = account.token_limit === null ? "ডিফল্ট সীমা" : account.token_limit === 0 ? "AI বন্ধ" : `সীমা ${count(account.token_limit)}`;
  return (
    <li className="p-5">
      <div className="flex flex-col gap-1 sm:flex-row sm:justify-between sm:gap-6">
        <div className="min-w-0">
          <p className="break-all font-semibold text-white">
            {who}
            {account.is_admin && <span className="ml-2 text-sm font-normal text-brand-300">অ্যাডমিন</span>}
            {account.suspended && <span className="ml-2 text-sm font-normal text-rose-300">স্থগিত</span>}
          </p>
          {account.name && <p className="break-all text-sm text-slate-400">{account.email}</p>}
          <p className="text-sm text-slate-400">
            {account.pages === 0 ? "কোনো পেজ নেই" : `${count(account.pages)}টি পেজ`}
            {account.broken > 0 && <span className="text-amber-300"> · {count(account.broken)}টি আবার কানেক্ট করতে হবে</span>}
          </p>
        </div>
        <p className="shrink-0 text-sm text-slate-400 sm:text-right">
          <span className="text-slate-200">এ মাসে {count(account.tokens)} টোকেন · {limit}</span>
          <br />
          {account.last_sign_in_at ? `শেষ লগইন ${moment(account.last_sign_in_at)}` : "কখনো লগইন করেননি"}
        </p>
      </div>
      <details className="mt-3">
        <summary aria-label={`${who}: বদলান`} className="cursor-pointer text-sm font-semibold text-slate-300 hover:text-white">বদলান</summary>
        <div className="mt-4 flex flex-col gap-6">
          <ActionForm action={tokenLimitAction} submit="সীমা সেভ করুন" buttonClass="btn-small text-brand-300" className="flex max-w-sm flex-col gap-3">
            <input type="hidden" name="id" value={account.id} />
            <label className="field">
              মাসে কত AI টোকেন
              <input name="limit" type="number" min="0" max="100000000" step="1" defaultValue={account.token_limit ?? ""} placeholder="ডিফল্ট" />
            </label>
            <p className="text-sm text-slate-400">খালি রাখলে Post Pilot-এর ডিফল্ট সীমা, ০ দিলে AI বন্ধ।</p>
          </ActionForm>
          {!account.is_admin && (
            <ActionForm
              action={suspendAction}
              submit={account.suspended ? "আবার চালু করুন" : "স্থগিত করুন"}
              confirm={account.suspended ? undefined : "স্থগিত করবেন? তিনি Post Pilot-এ ঢুকতে পারবেন না। অন্য সফটওয়্যার চলবে।"}
              buttonClass={`btn-small ${account.suspended ? "text-brand-300" : "text-rose-300"}`}
              className="flex flex-col gap-3"
            >
              <input type="hidden" name="id" value={account.id} />
              <input type="hidden" name="on" value={String(!account.suspended)} />
            </ActionForm>
          )}
        </div>
      </details>
    </li>
  );
}
