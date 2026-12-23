"use client";

import { useRouter } from "next/navigation";
import { startTransition, useEffect } from "react";
import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/client";

/** Shown by the error.tsx files instead of Next.js's bare English error page. */
export function ErrorView({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { t } = useI18n();
  const router = useRouter();
  useEffect(() => console.error(error), [error]);
  // refresh() loads the page's data again; reset() alone would only draw the same error.
  const retry = () => startTransition(() => { router.refresh(); reset(); });
  return (
    <div role="alert" className="mx-auto flex max-w-md flex-col items-center gap-4 px-6 py-20 text-center" data-testid="page-error">
      <span className="icon-tile size-14"><TriangleAlert aria-hidden className="size-7" /></span>
      <h1 className="text-2xl font-bold text-white">{t.errorPage.title}</h1>
      <p className="text-slate-400">{t.errorPage.body}</p>
      <Button type="button" onClick={retry}>{t.errorPage.retry}</Button>
      {error.digest ? <p className="text-xs text-slate-600">{error.digest}</p> : null}
    </div>
  );
}
