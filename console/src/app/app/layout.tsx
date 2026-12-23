import { LogOut } from "lucide-react";
import Image from "next/image";
import { getOverview, requireSession } from "@/lib/console/data";
import { AppSwitcher, MainNav } from "./nav";

export default async function ConsoleLayout({ children }: { children: React.ReactNode }) {
  const [session, { org, mine }] = await Promise.all([requireSession(), getOverview()]);
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="relative z-10 border-b border-white/5 bg-ink-950">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3 sm:px-6">
          <AppSwitcher apps={mine} org={org?.name ?? null} />
          <a href="https://rupantorsoft.com/" aria-label="Rupantorsoft হোম" className="hidden items-center gap-2 sm:inline-flex">
            <Image src="/auth/logo.webp" alt="" width={28} height={28} unoptimized />
          </a>
          <div className="order-last w-full sm:order-none sm:w-auto sm:flex-1">
            <MainNav staff={session.globalRole !== "user"} />
          </div>
          <form action="/auth/logout" method="post" className="ml-auto flex min-w-0 items-center gap-3">
            <span className="hidden truncate text-sm text-slate-400 md:block">{session.email}</span>
            <button type="submit" className="flex cursor-pointer items-center gap-2 rounded-full border border-white/10 px-4 py-2 text-sm font-semibold text-slate-200 hover:border-brand-400/50 hover:text-white">
              <LogOut aria-hidden className="size-4" />
              লগআউট
            </button>
          </form>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 sm:py-12">{children}</main>
    </div>
  );
}
