"use client";

import { ChevronsUpDown, LayoutGrid } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import type { AppSlug } from "@/lib/auth/claims";
import { APP_INFO } from "@/lib/console/apps";
import { AppIcon } from "./app-icon";
import { OpenButton } from "./open-button";

const LINKS = [
  { href: "/app", label: "সফটওয়্যার" },
  { href: "/app/settings/team", label: "টিম" },
  { href: "/app/settings/billing", label: "বিলিং" },
];

/** "Admin" is only a link: /admin checks who may open it. */
export function MainNav({ staff }: { staff: boolean }) {
  const path = usePathname();
  const links = staff ? [...LINKS, { href: "/admin", label: "অ্যাডমিন" }] : LINKS;
  return (
    <nav aria-label="কনসোল" className="-mx-1 flex gap-1 overflow-x-auto px-1">
      {links.map(({ href, label }) => (
        <Link key={href} href={href} aria-current={path === href ? "page" : undefined} className="nav-link">
          {label}
        </Link>
      ))}
    </nav>
  );
}

/** Lists only the apps the person's organization uses. */
export function AppSwitcher({ apps, org }: { apps: AppSlug[]; org: string | null }) {
  const menu = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const close = (event: Event) => {
      const details = menu.current;
      if (!details?.open) return;
      if (event instanceof KeyboardEvent) {
        if (event.key !== "Escape") return;
        details.querySelector("summary")?.focus();
      } else if (details.contains(event.target as Node)) return;
      details.open = false;
    };
    document.addEventListener("click", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("click", close);
      document.removeEventListener("keydown", close);
    };
  }, []);

  return (
    <details ref={menu} className="relative">
      <summary aria-label="সফটওয়্যার বদলান" className="flex cursor-pointer list-none items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-sm font-semibold text-white hover:border-brand-400/50 [&::-webkit-details-marker]:hidden">
        <LayoutGrid aria-hidden className="size-4 text-brand-300" />
        <span className="max-w-28 truncate sm:max-w-48">{org ?? "সফটওয়্যার"}</span>
        <ChevronsUpDown aria-hidden className="size-4 text-slate-500" />
      </summary>
      <div className="absolute left-0 top-full z-20 mt-2 w-72 rounded-2xl border border-white/10 bg-ink-900 p-2 shadow-2xl shadow-black/60">
        {apps.length === 0 && <p className="px-3 py-2 text-sm text-slate-400">এখনো কোনো সফটওয়্যার চালু নেই।</p>}
        {apps.map((app) => (
          <OpenButton key={app} app={app} className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-left font-semibold text-white hover:bg-white/[0.06] disabled:cursor-wait">
            <span className="icon-tile size-9">
              <AppIcon app={app} className="size-4.5" />
            </span>
            {APP_INFO[app].name}
          </OpenButton>
        ))}
        <Link href="/app" className="mt-1 block rounded-xl border-t border-white/5 px-3 py-2.5 text-sm text-slate-400 hover:text-white" onClick={() => menu.current && (menu.current.open = false)}>
          সব সফটওয়্যার দেখুন
        </Link>
      </div>
    </details>
  );
}
