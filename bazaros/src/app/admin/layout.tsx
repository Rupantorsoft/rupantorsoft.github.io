import type { Metadata } from "next";
import Link from "next/link";
import { LogOut } from "lucide-react";
import { BazarosMark } from "@/components/brand";
import { LanguageToggle } from "@/components/language-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AdminNav } from "@/features/admin/admin-nav";
import { requirePlatformAdmin } from "@/features/admin/guard";
import { signOutAction } from "@/features/auth/actions";
import { getI18n } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.admin.title, robots: { index: false, follow: false } };
}

/** Platform admin panel: Rupantorsoft's own view of BazarOS customers. Not part of any shop's workspace. */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const [{ t }, user] = await Promise.all([getI18n(), requirePlatformAdmin()]);
  return (
    <div className="relative flex min-h-dvh flex-col">
      <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="bg-glow absolute -top-40 left-1/3 h-96 w-[36rem] opacity-40" />
        <div className="bg-grid absolute inset-0 opacity-40" />
      </div>
      <header className="sticky top-0 z-40 border-b border-white/[0.06] bg-ink-950/80 backdrop-blur-xl">
        <div className="mx-auto grid max-w-7xl grid-cols-[1fr_auto] items-center gap-x-3 px-4 sm:px-6 md:grid-cols-[1fr_auto_1fr] lg:px-8">
          <Link href="/admin" className="flex h-16 min-w-0 items-center gap-2.5" aria-label={t.admin.title}>
            <BazarosMark />
            <Badge variant="warning">{t.admin.badge}</Badge>
          </Link>
          <AdminNav />
          <div className="flex items-center justify-end gap-1 md:col-start-3 md:row-start-1">
            <span className="hidden max-w-48 truncate text-xs text-slate-500 lg:inline">{user.email}</span>
            <LanguageToggle compact />
            <form action={signOutAction}>
              <Button type="submit" variant="ghost" size="icon" aria-label={t.common.logout} title={t.common.logout}>
                <LogOut aria-hidden />
              </Button>
            </form>
          </div>
        </div>
      </header>
      <main id="main" className="mx-auto w-full min-w-0 max-w-7xl flex-1 px-4 py-6 sm:px-6 md:py-8 lg:px-8">{children}</main>
    </div>
  );
}
