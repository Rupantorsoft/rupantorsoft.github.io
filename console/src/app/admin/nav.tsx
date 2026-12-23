"use client";

import { Building2, Gauge, Globe, KeyRound, ScrollText, Users } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CMS_URL, isSuperAdmin, productPanels, type Access } from "@/lib/admin/access";
import { APP_INFO } from "@/lib/console/apps";
import { AppIcon } from "../app/app-icon";

// The CMS shows the same list in its own sidebar: assets/js/cms/app.js.
const MODULES = [
  { href: "/admin", label: "ওভারভিউ", Icon: Gauge },
  { href: "/admin/organizations", label: "অর্গানাইজেশন", Icon: Building2 },
  { href: "/admin/users", label: "ইউজার ও রোল", Icon: Users },
  { href: "/admin/entitlements", label: "সফটওয়্যার অ্যাক্সেস", Icon: KeyRound },
  { href: "/admin/audit", label: "অডিট লগ", Icon: ScrollText },
];

const ITEM = "flex shrink-0 items-center gap-3 whitespace-nowrap rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-400 transition hover:text-white aria-[current=page]:bg-white/[0.07] aria-[current=page]:text-white";

export function AdminNav({ access }: { access: Access }) {
  const path = usePathname();
  const current = (href: string) => (path === href || (href !== "/admin" && path.startsWith(`${href}/`)) ? "page" : undefined);
  return (
    <nav aria-label="অ্যাডমিন" className="-mx-1 flex gap-1 overflow-x-auto px-1 lg:w-56 lg:shrink-0 lg:flex-col lg:overflow-visible">
      {(isSuperAdmin(access) ? MODULES : MODULES.slice(0, 1)).map(({ href, label, Icon }) => (
        <Link key={href} href={href} aria-current={current(href)} className={ITEM}>
          <Icon aria-hidden className="size-4.5" />
          {label}
        </Link>
      ))}
      {productPanels(access).map((app) => (
        <Link key={app} href={`/admin/${app}`} aria-current={current(`/admin/${app}`)} className={ITEM}>
          <AppIcon app={app} className="size-4.5" />
          {APP_INFO[app].name}
        </Link>
      ))}
      {access.cms && (
        <a href={CMS_URL} className={ITEM}>
          <Globe aria-hidden className="size-4.5" />
          ওয়েবসাইট CMS
        </a>
      )}
    </nav>
  );
}
