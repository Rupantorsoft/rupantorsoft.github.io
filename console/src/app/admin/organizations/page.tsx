import type { Metadata } from "next";
import Link from "next/link";
import { getOrganizations } from "@/lib/admin/data";
import { readList, type SearchParams } from "@/lib/admin/params";
import { APPS } from "@/lib/auth/claims";
import { APP_INFO } from "@/lib/console/apps";
import { count, day, PLAN_NAMES } from "@/lib/console/plan";
import { Pager, SearchForm } from "../list";

export const metadata: Metadata = { title: "অর্গানাইজেশন" };

export default async function OrganizationsPage({ searchParams }: { searchParams: SearchParams }) {
  const { q, offset } = readList(await searchParams);
  const { total, rows } = await getOrganizations(q, offset);
  return (
    <>
      <h1 className="text-3xl font-bold">অর্গানাইজেশন</h1>
      <SearchForm q={q} label="নাম বা মালিকের ইমেইল" />
      {rows.length > 0 && (
        <ul className="panel mt-6 divide-y divide-white/5" aria-label="অর্গানাইজেশন">
          {rows.map((org) => (
            <li key={org.id}>
              <Link href={`/admin/organizations/${org.id}`} className="flex flex-col gap-1 p-5 hover:bg-white/[0.03] sm:flex-row sm:items-center sm:justify-between sm:gap-6">
                <span className="min-w-0">
                  <span className="block font-semibold text-white">{org.name}</span>
                  <span className="block break-all text-sm text-slate-400">{org.owner_email}</span>
                </span>
                <span className="text-sm sm:text-right">
                  <span className="block text-slate-200">{APPS.filter((app) => org.apps[app]).map((app) => APP_INFO[app].name).join(", ") || "কোনো সফটওয়্যার নেই"}</span>
                  <span className="block text-slate-400">
                    {PLAN_NAMES[org.plan] ?? org.plan} · {count(org.members)} জন · {day(org.created_at)}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Pager path="/admin/organizations" params={{ q }} offset={offset} total={total} />
    </>
  );
}
