"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useI18n } from "@/i18n/client";
import { cn } from "@/lib/utils";
import type { SectionKey } from "./sections";

/**
 * The segmented pill menu of the Rupantorsoft app bar (same as ReachFlow / Post Pilot): centred in the bar
 * on wide screens, a scrollable row under the bar on phones and tablets. One element, placed by the grid.
 * Text only: the bar stops growing at max-w-7xl, and seven items with icons do not fit beside the logo.
 */
export function AppNav({ sections }: { sections: SectionKey[] }) {
  const { t } = useI18n();
  const pathname = usePathname(); // excludes the base path
  return (
    <nav aria-label={t.app.workspace} className="col-span-full row-start-2 -mx-1 min-w-0 pb-2 xl:col-span-1 xl:col-start-2 xl:row-start-1 xl:mx-0 xl:pb-0">
      <ul className="flex items-center gap-0.5 overflow-x-auto rounded-xl border border-white/[0.07] bg-white/[0.03] p-0.5 xl:rounded-full xl:p-1 [scrollbar-width:none]">
        {sections.map((key) => {
          const href = `/app/${key}`;
          const active = pathname === href || pathname.startsWith(`${href}/`);
          return (
            <li key={key} className="shrink-0">
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "block whitespace-nowrap rounded-[10px] px-3 py-1.5 text-[13px] transition xl:rounded-full xl:px-3.5 xl:text-sm",
                  active
                    ? "bg-ink-900 font-semibold text-white shadow-sm ring-1 ring-white/10"
                    : "text-slate-400 hover:bg-white/[0.05] hover:text-white",
                )}
              >
                {t.app.nav[key as keyof typeof t.app.nav]}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
