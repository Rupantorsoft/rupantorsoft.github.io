import Link from "next/link";
import type { AppSlug } from "@/lib/auth/claims";
import { APP_INFO } from "@/lib/console/apps";
import { OpenButton } from "../app/open-button";

/** Title and tabs of a product's pages. Its own old admin stays one click away until stage 7 of the migration. */
export function ProductHeader({ app, about, tabs = [], current }: { app: AppSlug; about: string; tabs?: readonly { href: string; label: string }[]; current?: string }) {
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">{APP_INFO[app].name}</h1>
          <p className="mt-2 max-w-2xl text-slate-400">{about}</p>
        </div>
        <div>
          <OpenButton app={app} to="admin" className="btn-small flex items-center gap-2 text-slate-200">আগের অ্যাডমিন</OpenButton>
        </div>
      </div>
      {tabs.length > 0 && (
        <nav aria-label={APP_INFO[app].name} className="-mx-1 mt-6 flex gap-1 overflow-x-auto border-b border-white/5 px-1 pb-3">
          {tabs.map(({ href, label }) => (
            <Link key={href} href={href} aria-current={href === current ? "page" : undefined} className="nav-link">{label}</Link>
          ))}
        </nav>
      )}
    </>
  );
}
