import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { APPS, type AppSlug } from "@/lib/auth/claims";
import { getSession } from "@/lib/auth/session";

export const metadata: Metadata = { title: "আপনার অ্যাকাউন্ট" };

const APP_NAMES: Record<AppSlug, string> = { bazaros: "BazarOS", postpilot: "Post Pilot", reachflow: "ReachFlow" };

/** Who is signed in. The customer console at /app takes over from this page in the next stage. */
export default async function AccountPage() {
  const session = await getSession();
  if (!session) redirect("/auth/login");
  const apps = APPS.filter((app) => session.apps[app]);
  return (
    <div className="auth-card">
      <h1 className="text-2xl font-bold">আপনি লগইন করা আছেন</h1>
      <p className="mt-1 break-all text-slate-400">{session.email}</p>
      {session.globalRole !== "user" && (
        <p className="mt-4 text-sm text-brand-300">{session.globalRole === "super_admin" ? "সুপার অ্যাডমিন" : "Rupantorsoft স্টাফ"}</p>
      )}
      {apps.length > 0 && (
        <ul className="mt-5 divide-y divide-white/5 rounded-2xl border border-white/[0.07]">
          {apps.map((app) => (
            <li key={app} className="flex justify-between px-4 py-3">
              <span className="text-white">{APP_NAMES[app]}</span>
              <span className="text-sm text-slate-400">{session.apps[app]}</span>
            </li>
          ))}
        </ul>
      )}
      <a href="https://rupantorsoft.com/dashboard/" className="btn btn-primary mt-6">
        সফটওয়্যার খুলুন
      </a>
      <form action="/auth/logout" method="post" className="mt-3">
        <button type="submit" className="btn btn-ghost">
          লগআউট
        </button>
      </form>
    </div>
  );
}
