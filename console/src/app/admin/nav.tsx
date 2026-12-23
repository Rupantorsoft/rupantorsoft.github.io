"use client";

import { Building2, Gauge, Globe, KeyRound, ScrollText, Users } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CMS_URL, isSuperAdmin, productPanels, type Access } from "@/lib/admin/access";
import { APP_INFO } from "@/lib/console/apps";
import { AppIcon } from "../app/app-icon";
import { OpenButton } from "../app/open-button";

// The CMS shows the same list in its own sidebar: assets/js/cms/app.js.
const MODULES = [
  { href: "/admin", label: "ওভারভিউ", Icon: Gauge },
  { href: "/admin/organizations", label: "অর্গানাইজেশন", Icon: Building2 },
  { href: "/admin/users", label: "ইউজার ও রোল", Icon: Users },
  { href: "/admin/entitlements", label: "সফটওয়্যার অ্যাক্সেস", Icon: KeyRound },
  { href: "/admin/audit", label: "অডিট লগ", Icon: ScrollText },
];

const ITEM = "flex shrink-0 cursor-pointer items-center gap-3 whitespace-nowrap rounded-xl px-4 py-2.5 text-left text-sm font-semibold text-slate-400 transition hover:text-white disabled:cursor-wait aria-[current=page]:bg-white/[0.07] aria-[current=page]:text-white";

export function AdminNav({ access }: { access: Access }) {
  const path = usePathname();
  const panels = productPanels(access);
  return (
    <nav aria-label="অ্যাডমিন" className="-mx-1 flex gap-1 overflow-x-auto px-1 lg:w-56 lg:shrink-0 lg:flex-col lg:overflow-visible">
      {(isSuperAdmin(access) ? MODULES : MODULES.slice(0, 1)).map(({ href, label, Icon }) => {
        const current = path === href || (href !== "/admin" && path.startsWith(`${href}/`));
        return (
          <Link key={href} href={href} aria-current={current ? "page" : undefined} className={ITEM}>
            <Icon aria-hidden className="size-4.5" />
            {label}
          </Link>
        );
      })}
      {access.cms && (
        <a href={CMS_URL} className={ITEM}>
          <Globe aria-hidden className="size-4.5" />
          ওয়েবসাইট CMS
        </a>
      )}
      {panels.length > 0 && <p className="hidden px-4 pb-1 pt-5 text-xs text-slate-500 lg:block">প্রোডাক্টের নিজস্ব অ্যাডমিন</p>}
      {panels.map((app) => (
        <OpenButton key={app} app={app} to="admin" label={`${APP_INFO[app].name} অ্যাডমিন`} className={ITEM}>
          <AppIcon app={app} className="size-4.5" />
          {APP_INFO[app].name}
        </OpenButton>
      ))}
    </nav>
  );
}
