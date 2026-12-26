import type { Metadata } from "next";
import Link from "next/link";
import { SearchX } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { getI18n } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.errorPage.notFoundTitle, robots: { index: false } };
}

export default async function NotFound() {
  const { t } = await getI18n();
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-4 px-6 py-20 text-center" data-testid="not-found">
      <span className="icon-tile size-14"><SearchX aria-hidden className="size-7" /></span>
      <p className="font-display text-sm font-bold text-slate-400">404</p>
      <h1 className="text-2xl font-bold text-white">{t.errorPage.notFoundTitle}</h1>
      <p className="text-slate-400">{t.errorPage.notFoundBody}</p>
      <Link href="/app" className={buttonVariants()}>{t.errorPage.home}</Link>
    </div>
  );
}
