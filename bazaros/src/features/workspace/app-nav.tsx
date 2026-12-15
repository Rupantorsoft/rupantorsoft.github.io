"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Boxes, Calculator, ContactRound, NotebookPen, ReceiptText, ShoppingCart, Wallet, type LucideIcon,
} from "lucide-react";
import { useI18n } from "@/i18n/client";
import { cn } from "@/lib/utils";
import type { SectionKey } from "./sections";

const ICONS: Partial<Record<SectionKey, LucideIcon>> = {
  pos: ShoppingCart,
  inventory: Boxes,
  invoices: ReceiptText,
  contacts: ContactRound,
  expenses: NotebookPen,
  cashflow: Wallet,
  closing: Calculator,
};

/**
 * The segmented pill menu of the Rupantorsoft app bar (same as ReachFlow / Post Pilot): centred in the bar
 * on wide screens, a scrollable row under the bar on phones and tablets. One element, placed by the grid.
 */
export function AppNav({ sections }: { sections: SectionKey[] }) {
  const { t } = useI18n();
  const pathname = usePathname(); // excludes the base path
  return (
    <nav aria-label={t.app.workspace} className="col-span-full row-start-2 -mx-1 pb-2 xl:col-span-1 xl:col-start-2 xl:row-start-1 xl:mx-0 xl:pb-0">
      <ul className="flex items-center gap-0.5 overflow-x-auto rounded-xl border border-white/[0.07] bg-white/[0.03] p-0.5 xl:rounded-full xl:p-1 [scrollbar-width:none]">
        {sections.map((key) => {
          const Icon = ICONS[key];
          const href = `/app/${key}`;
          const active = pathname === href || pathname.startsWith(`${href}/`);
          return (
            <li key={key} className="shrink-0">
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-2 whitespace-nowrap rounded-[10px] px-3 py-1.5 text-[13px] transition xl:rounded-full xl:px-3.5 xl:text-sm",
                  active
                    ? "bg-ink-900 font-semibold text-white shadow-sm ring-1 ring-white/10"
                    : "text-slate-400 hover:bg-white/[0.05] hover:text-white",
                )}
              >
                {Icon ? <Icon aria-hidden className={cn("hidden size-4 2xl:block", active ? "text-brand-300" : "text-slate-500")} /> : null}
                <span>{t.app.nav[key as keyof typeof t.app.nav]}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
