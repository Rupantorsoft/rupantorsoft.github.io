import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getAccess, getOrganization } from "@/lib/admin/data";
import { isUuid } from "@/lib/admin/params";
import { APPS } from "@/lib/auth/claims";
import { APP_INFO } from "@/lib/console/apps";
import { day, PLAN_NAMES, planLine, type Subscription } from "@/lib/console/plan";
import { ORG_ROLES, POSTPILOT_ROLES, SHOP_ROLES } from "@/lib/console/roles";
import { EntitlementToggle } from "../../toggle";

export const metadata: Metadata = { title: "অর্গানাইজেশন" };

const ROLE_NAMES: Record<string, string> = { ...SHOP_ROLES, ...POSTPILOT_ROLES };

export default async function OrganizationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [org, access] = await Promise.all([isUuid(id) ? getOrganization(id) : null, getAccess()]);
  if (!org) notFound();
  return (
    <>
      <Link href="/admin/organizations" className="text-sm text-slate-400 hover:text-white">← সব অর্গানাইজেশন</Link>
      <h1 className="mt-3 text-3xl font-bold">{org.name}</h1>
      <p className="mt-2 text-slate-400">{day(org.created_at)} থেকে</p>
      <div className="mt-8 grid items-start gap-4 xl:grid-cols-2">
        <section aria-labelledby="apps" className="panel p-6">
          <h2 id="apps" className="text-lg font-semibold">সফটওয়্যার</h2>
          <div className="mt-2 divide-y divide-white/5">
            {APPS.map((app) => <EntitlementToggle key={app} org={org} app={app} active={org.apps[app]} />)}
          </div>
        </section>
        <section aria-labelledby="shops" className="panel p-6">
          <h2 id="shops" className="text-lg font-semibold">দোকান ও প্ল্যান</h2>
          {org.shops.length === 0 && <p className="mt-2 text-sm text-slate-400">BazarOS-এ কোনো দোকান নেই।</p>}
          <ul className="mt-2 divide-y divide-white/5">
            {org.shops.map((shop) => {
              const line = planLine(shop.plan ? (shop as Subscription) : undefined);
              return (
                <li key={shop.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  {access.bazaros ? (
                    <Link href={`/admin/bazaros/${shop.id}`} className="font-semibold text-white hover:underline">{shop.name}</Link>
                  ) : (
                    <span className="font-semibold text-white">{shop.name}</span>
                  )}
                  <span className="text-right text-sm">
                    <span className="block text-slate-200">{shop.plan ? (PLAN_NAMES[shop.plan] ?? shop.plan) : "—"}</span>
                    <span className={line.warn ? "text-amber-300" : "text-slate-400"}>{line.text}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
      <section aria-labelledby="people" className="panel mt-4 p-6">
        <h2 id="people" className="text-lg font-semibold">সদস্য</h2>
        <ul className="mt-2 divide-y divide-white/5">
          {org.people.map((person) => (
            <li key={person.id} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
              <span className="min-w-0">
                <span className="block font-semibold text-white">{person.name ?? person.email}</span>
                {person.name && <span className="block break-all text-sm text-slate-400">{person.email}</span>}
              </span>
              <span className="text-sm sm:text-right">
                <span className="block text-slate-200">{ORG_ROLES[person.org_role] ?? person.org_role}</span>
                <span className="block text-slate-400">
                  {APPS.flatMap((app) => { const role = person.apps[app]; return role ? [`${APP_INFO[app].name}: ${ROLE_NAMES[role] ?? role}`] : []; }).join(" · ")}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
