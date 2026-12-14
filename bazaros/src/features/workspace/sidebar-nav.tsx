"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Boxes, Calculator, ContactRound, NotebookPen, ReceiptText, Settings, ShoppingCart, Wallet, type LucideIcon,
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
              "flex shrink-0 items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
              active ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent hover:text-foreground",
            )}
          >
            <Icon aria-hidden className="size-4" />
            {t.app.sections[key]}
          </Link>
        );
      })}
    </nav>
  );
}
