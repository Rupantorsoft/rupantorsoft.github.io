import Link from "next/link";
import { isSuperAdmin } from "@/lib/admin/access";
import { getAccess, getAdminOverview } from "@/lib/admin/data";
import { APPS } from "@/lib/auth/claims";
import { APP_INFO } from "@/lib/console/apps";
import { count, PLAN_NAMES } from "@/lib/console/plan";

export default async function AdminHome() {
  const access = await getAccess();
  // The layout has the message for someone without any access.
  if (Object.keys(access).length === 0) return null;
  if (!isSuperAdmin(access)) {
    return (
      <>
        <h1 className="text-3xl font-bold">আপনার অ্যাডমিন টুল</h1>
        <p className="mt-2 text-slate-400">আপনাকে যেগুলোর দায়িত্ব দেওয়া হয়েছে, মেনুতে শুধু সেগুলো আছে। আরও লাগলে সুপার অ্যাডমিনকে বলুন।</p>
      </>
    );
  }

  const data = await getAdminOverview();
  const tiles = [
    { label: "অর্গানাইজেশন", value: data.organizations, href: "/admin/organizations" },
    { label: "ইউজার", value: data.users, href: "/admin/users" },
    { label: "গত ৩০ দিনে নতুন ইউজার", value: data.new_users, href: "/admin/users" },
    { label: "টিমের সদস্য", value: data.staff, href: "/admin/users?staff=1" },
  ];
  return (
    <>
      <h1 className="text-3xl font-bold">ওভারভিউ</h1>
      {data.sync_error && (
        <p role="alert" className="notice-error mt-6">
          প্রোডাক্ট থেকে নতুন তথ্য আনা যায়নি, তাই নিচের হিসাব পুরোনো হতে পারে: {data.sync_error}
        </p>
      )}
      <ul className="mt-8 grid grid-cols-2 gap-4 xl:grid-cols-4">
        {tiles.map(({ label, value, href }) => (
          <li key={label}>
            <Link href={href} className="panel flex h-full flex-col justify-between gap-3 p-5 transition hover:border-brand-400/50">
              <span className="text-sm text-slate-400">{label}</span>
              <span className="text-3xl font-bold text-white">{count(value)}</span>
            </Link>
          </li>
        ))}
      </ul>
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <Counts title="কোন সফটওয়্যার কতটি অর্গানাইজেশনে" rows={APPS.map((app) => [APP_INFO[app].name, data.apps[app] ?? 0])} />
        <Counts title="কোন প্ল্যানে কতটি অর্গানাইজেশন" rows={Object.entries(PLAN_NAMES).map(([plan, name]) => [name, data.plans[plan] ?? 0])} />
      </div>
    </>
  );
}

function Counts({ title, rows }: { title: string; rows: [string, number][] }) {
  return (
    <section className="panel p-6">
      <h2 className="font-semibold">{title}</h2>
      <dl className="mt-3 divide-y divide-white/5">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between py-2.5">
            <dt>{label}</dt>
            <dd className="font-semibold text-white">{count(value)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
