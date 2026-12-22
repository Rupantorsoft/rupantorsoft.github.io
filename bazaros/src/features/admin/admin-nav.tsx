"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useI18n } from "@/i18n/client";
import { cn } from "@/lib/utils";

const ITEMS = [
  { key: "overview", href: "/admin" },
  { key: "businesses", href: "/admin/businesses" },
  { key: "payments", href: "/admin/payments" },
] as const;

/** Same pill menu as the workspace app bar (AppNav). */
export function AdminNav() {
  const { t } = useI18n();
  const pathname = usePathname(); // excludes the base path
  return (
    <nav aria-label={t.admin.navLabel} className="col-span-full row-start-2 pb-2 md:col-span-1 md:col-start-2 md:row-start-1 md:pb-0">
      <ul className="flex w-fit items-center gap-0.5 rounded-xl border border-white/[0.07] bg-white/[0.03] p-0.5 md:rounded-full md:p-1">
        {ITEMS.map(({ key, href }) => {
          const active = pathname === href || (href !== "/admin" && pathname.startsWith(`${href}/`));
          return (
            <li key={key}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "block whitespace-nowrap rounded-[10px] px-3 py-1.5 text-[13px] transition md:rounded-full md:px-3.5 md:text-sm",
                  active ? "bg-ink-900 font-semibold text-white shadow-sm ring-1 ring-white/10" : "text-slate-400 hover:bg-white/[0.05] hover:text-white",
                )}
              >
                {t.admin.nav[key]}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
