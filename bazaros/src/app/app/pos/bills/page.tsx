import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { DayBills } from "@/features/pos/day-bills";
import { PageHeader } from "@/features/shared/page-header";
import { requireSection } from "@/features/workspace/guard";
import { getI18n } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.bills.title, robots: { index: false } };
}

/** The day's POS bills (synced to the server), with void for owners and managers. */
export default async function BillsPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const [{ t }, { workspace }, params] = await Promise.all([getI18n(), requireSection("pos"), searchParams]);

  return (
    <div className="mx-auto max-w-6xl">
      <Link href="/app/pos" className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-white">
        <ArrowLeft aria-hidden className="size-4" />
        {t.app.sections.pos}
      </Link>
      <PageHeader title={t.bills.title} description={t.bills.intro} className="mt-2" />
      <DayBills workspace={workspace} requestedDate={params.date} dayHref={(date) => `/app/pos/bills?date=${date}`} />
    </div>
  );
}
