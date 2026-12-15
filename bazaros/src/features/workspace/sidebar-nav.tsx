"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Boxes, Calculator, ContactRound, NotebookPen, ReceiptText, Settings, ShieldCheck, ShoppingCart, Wallet, type LucideIcon,
} from "lucide-react";
import { useI18n } from "@/i18n/client";
import { cn } from "@/lib/utils";
import type { SectionKey } from "./sections";

const ICONS: Record<SectionKey, LucideIcon> = {
  pos: ShoppingCart,
  inventory: Boxes,
  invoices: ReceiptText,
  contacts: ContactRound,
  expenses: NotebookPen,
  cashflow: Wallet,
  closing: Calculator,
  audit: ShieldCheck,
  settings: Settings,
};

export function SidebarNav({ sections }: { sections: SectionKey[] }) {
  const { t } = useI18n();
  const pathname = usePathname(); // excludes the base path
  return (
    <nav aria-label={t.app.workspace} className="flex gap-1 overflow-x-auto md:flex-col">
      {sections.map((key) => {
        const Icon = ICONS[key];
        const href = `/app/${key}`;
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={key}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex shrink-0 items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold",
              // No transition on the active item: Tailwind v4 would fade its gradient in on every navigation.
              active
                ? "bg-gradient-to-r from-brand-400/25 to-brand-400/5 text-white ring-1 ring-inset ring-brand-400/50 shadow-[0_10px_30px_-12px_rgba(34,205,240,0.45)]"
                : "text-slate-400 transition-colors hover:bg-white/5 hover:text-white",
            )}
          >
            <Icon aria-hidden className={cn("size-4", active && "text-brand-300")} />
            {t.app.sections[key]}
          </Link>
        );
      })}
    </nav>
  );
}
