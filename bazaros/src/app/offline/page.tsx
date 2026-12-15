import type { Metadata } from "next";
import { WifiOff } from "lucide-react";
import { BazarosMark } from "@/components/brand";
import { buttonVariants } from "@/components/ui/button";
import { RetryButton } from "@/features/pwa/retry-button";
import { getI18n } from "@/i18n/server";
import { withBasePath } from "@/lib/config";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.pwa.offlineTitle, robots: { index: false } };
}

/** Shown by the service worker when a page isn't available offline. Precached at install. */
export default async function OfflinePage() {
  const { t } = await getI18n();
  return (
    <main className="relative flex min-h-dvh flex-col items-center justify-center gap-6 overflow-hidden px-6 text-center">
      <div className="bg-grid absolute inset-0 -z-10 opacity-40" aria-hidden />
      <BazarosMark />
      <span className="icon-tile size-14">
        <WifiOff aria-hidden className="size-7" />
      </span>
      <div className="max-w-md">
        <h1 className="text-2xl font-bold text-white">{t.pwa.offlineTitle}</h1>
        <p className="mt-2 text-slate-400">{t.pwa.offlineBody}</p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-3">
        {/* A full page load (not <Link>), so the service worker can serve the cached POS. */}
        <a href={withBasePath("/app/pos")} className={buttonVariants()} data-testid="offline-open-pos">{t.pwa.openPos}</a>
        <RetryButton label={t.pwa.retry} />
      </div>
    </main>
  );
}
