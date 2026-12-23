import type { Metadata } from "next";
import Link from "next/link";
import { getOrganizations } from "@/lib/admin/data";
import { readList, type SearchParams } from "@/lib/admin/params";
import { APPS } from "@/lib/auth/claims";
import { Pager, SearchForm } from "../list";
import { EntitlementToggle } from "../toggle";

export const metadata: Metadata = { title: "সফটওয়্যার অ্যাক্সেস" };

export default async function EntitlementsPage({ searchParams }: { searchParams: SearchParams }) {
  const { q, offset } = readList(await searchParams);
  const { total, rows } = await getOrganizations(q, offset);
  return (
    <>
      <h1 className="text-3xl font-bold">সফটওয়্যার অ্যাক্সেস</h1>
      {/* A product looks at this from the day it uses the shared session (stage 6). Say which do, or "off" would mislead. */}
      <p className="mt-2 max-w-2xl text-slate-400">
        কোন অর্গানাইজেশন কোন সফটওয়্যার পাবে। বন্ধ করলে সেটি কনসোল থেকে সরে যায়। ReachFlow-এ নতুন অর্ডারও বন্ধ হয়, ওয়ালেটের টাকা ঠিক থাকে। BazarOS-এ দোকান লক হয়ে যায়, হিসাব মোছে না। Post Pilot-এর পাতা বন্ধ হয়, পেজ ও পোস্ট থাকে, আর আগে শিডিউল করা পোস্ট প্রকাশ হয়।
      </p>
      <SearchForm q={q} label="নাম বা মালিকের ইমেইল" />
      {rows.length > 0 && (
        <ul className="mt-6 grid gap-4 xl:grid-cols-2" aria-label="অর্গানাইজেশন">
          {rows.map((org) => (
            <li key={org.id} className="panel p-6">
              <Link href={`/admin/organizations/${org.id}`} className="font-semibold text-white hover:underline">{org.name}</Link>
              <p className="break-all text-sm text-slate-400">{org.owner_email}</p>
              <div className="mt-3 divide-y divide-white/5">
                {APPS.map((app) => <EntitlementToggle key={app} org={org} app={app} active={org.apps[app]} />)}
              </div>
            </li>
          ))}
        </ul>
      )}
      <Pager path="/admin/entitlements" params={{ q }} offset={offset} total={total} />
    </>
  );
}
