import type { Metadata } from "next";
import Link from "next/link";
import { CMS_URL } from "@/lib/admin/access";
import { getUsers } from "@/lib/admin/data";
import { readList, type SearchParams } from "@/lib/admin/params";
import { APPS } from "@/lib/auth/claims";
import { day, moment } from "@/lib/console/plan";
import { ORG_ROLES } from "@/lib/console/roles";
import { Pager, SearchForm } from "../list";
import { Toggle } from "../toggle";

export const metadata: Metadata = { title: "ইউজার ও রোল" };

const CMS_ROLES: Record<string, string> = { super_admin: "সুপার অ্যাডমিন", editor: "CMS এডিটর", author: "CMS লেখক" };

export default async function UsersPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const { q, offset } = readList(params);
  const staff = params.staff === "1";
  const { total, rows } = await getUsers(q, offset, staff);
  return (
    <>
      <h1 className="text-3xl font-bold">ইউজার ও রোল</h1>
      <p className="mt-2 max-w-2xl text-slate-400">
        এখানে প্রোডাক্টের অ্যাডমিন ঠিক করা যায়। সুপার অ্যাডমিন আর CMS-এর রোল বদলাতে{" "}
        <a href={`${CMS_URL}#/users`} className="text-brand-300 underline underline-offset-2">CMS-এর ইউজার পেজে</a> যান।
      </p>
      <nav aria-label="কাদের দেখাবে" className="mt-6 flex gap-1">
        <Link href="/admin/users" aria-current={staff ? undefined : "page"} className="nav-link">সবাই</Link>
        <Link href="/admin/users?staff=1" aria-current={staff ? "page" : undefined} className="nav-link">শুধু টিম</Link>
      </nav>
      {!staff && <SearchForm q={q} label="নাম বা ইমেইল" />}
      {rows.length > 0 && (
        <ul className="panel mt-6 divide-y divide-white/5" aria-label="ইউজার">
          {rows.map((user) => {
            const who = user.name ?? user.email ?? user.id;
            const role = user.staff.cms ? (CMS_ROLES[user.staff.cms] ?? user.staff.cms) : null;
            const panels = APPS.filter((app) => user.staff[app]);
            return (
              <li key={user.id} className="p-5">
                <div className="flex flex-col gap-1 sm:flex-row sm:justify-between sm:gap-6">
                  <div className="min-w-0">
                    <p className="font-semibold text-white">
                      {who}
                      {role && <span className="ml-2 text-sm font-normal text-brand-300">{role}</span>}
                    </p>
                    {user.name && <p className="break-all text-sm text-slate-400">{user.email}</p>}
                    <p className="mt-1 text-sm">
                      {user.orgs.map((org, i) => (
                        <span key={org.id}>
                          {i > 0 && ", "}
                          <Link href={`/admin/organizations/${org.id}`} className="text-slate-200 hover:underline">{org.name}</Link> ({ORG_ROLES[org.role] ?? org.role})
                        </span>
                      ))}
                    </p>
                  </div>
                  <p className="shrink-0 text-sm text-slate-400 sm:text-right">
                    {day(user.created_at)} থেকে
                    <br />
                    {user.last_sign_in_at ? `শেষ লগইন ${moment(user.last_sign_in_at)}` : "কখনো লগইন করেননি"}
                  </p>
                </div>
                <details className="mt-3" open={staff}>
                  <summary className="cursor-pointer text-sm font-semibold text-slate-300 hover:text-white">প্রোডাক্ট অ্যাডমিন{panels.length === 0 && ": নেই"}</summary>
                  <div className="mt-1 max-w-xl divide-y divide-white/5">
                    {APPS.map((app) => (
                      <Toggle key={app} kind="staff" id={user.id} who={who} app={app} active={panels.includes(app)} status={panels.includes(app) ? "অ্যাডমিন" : "অ্যাডমিন নন"} />
                    ))}
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      )}
      <Pager path="/admin/users" params={staff ? { staff: "1" } : { q }} offset={offset} total={total} />
    </>
  );
}
