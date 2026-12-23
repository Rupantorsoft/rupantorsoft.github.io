import { ArrowLeft, LogOut } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CMS_URL, isSuperAdmin, productPanels } from "@/lib/admin/access";
import { getAccess, isCmsMember } from "@/lib/admin/data";
import { getSession } from "@/lib/auth/session";
import { AdminNav } from "./nav";

export const metadata: Metadata = { title: { default: "অ্যাডমিন", template: "%s | Rupantorsoft অ্যাডমিন" } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const [session, access] = await Promise.all([getSession(), getAccess()]);
  const allowed = isSuperAdmin(access) || productPanels(access).length > 0;
  // An editor, author or client has only the CMS, so skip a menu with one entry.
  if (!allowed && (await isCmsMember())) redirect(CMS_URL);
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-white/5 bg-ink-950">
        <div className="mx-auto flex max-w-7xl items-center gap-4 px-4 py-3 sm:px-6">
          <Link href="/admin" className="flex items-center gap-2.5 font-display font-bold text-white">
            <Image src="/auth/logo.webp" alt="" width={28} height={28} unoptimized />
            অ্যাডমিন
          </Link>
          <Link href="/app" className="ml-auto flex items-center gap-2 text-sm font-semibold text-slate-300 hover:text-white">
            <ArrowLeft aria-hidden className="size-4" />
            কনসোল
          </Link>
          <form action="/auth/logout" method="post" className="flex min-w-0 items-center gap-3">
            <span className="hidden truncate text-sm text-slate-400 md:block">{session?.email}</span>
            <button type="submit" className="btn-small flex items-center gap-2 text-slate-200">
              <LogOut aria-hidden className="size-4" />
              লগআউট
            </button>
          </form>
        </div>
      </header>
      {allowed ? (
        <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 lg:flex-row lg:gap-10 lg:py-10">
          <AdminNav access={access} />
          <main className="min-w-0 flex-1">{children}</main>
        </div>
      ) : (
        <main className="mx-auto w-full max-w-lg flex-1 px-4 py-16 text-center">
          <h1 className="text-2xl font-bold">এই পেজ শুধু Rupantorsoft টিমের জন্য</h1>
          <p className="mt-3 text-slate-400">{session?.email} দিয়ে অ্যাডমিনে ঢোকা যায় না।</p>
          <Link href="/app" className="btn btn-primary mt-8 sm:w-auto">কনসোলে যান</Link>
        </main>
      )}
    </div>
  );
}
