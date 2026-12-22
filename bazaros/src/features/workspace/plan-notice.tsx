import Link from "next/link";
import { Clock } from "lucide-react";
import type { Lang } from "@/i18n/config";
import { formatDate, formatDateTime } from "@/i18n/date";
import type { Dictionary } from "@/i18n/dictionaries/en";
import { fill } from "@/i18n/format";
import type { PlanNotice } from "@/lib/session";

/** Under the app bar in the days before a shop is locked, so nobody is surprised at the counter. */
export function PlanNoticeBar({ notice, isOwner, t, lang }: { notice: PlanNotice; isOwner: boolean; t: Dictionary; lang: Lang }) {
  const ended = new Date(notice.endedAt) <= new Date();
  const l = t.planLock;
  const first = ended ? l.reason[notice.reason] : notice.reason === "trial_ended" ? l.noticeTrial : l.noticePlan;
  return (
    <div role="status" data-testid="plan-notice" className="border-b border-amber-400/25 bg-amber-400/10 text-sm text-amber-100 print:hidden">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 sm:px-6 lg:px-8">
        <Clock aria-hidden className="size-4 shrink-0" />
        <p className="min-w-0 flex-1">
          {fill(first, { date: formatDate(notice.endedAt, lang) })} {fill(l.noticeLocks, { date: formatDateTime(notice.locksAt, lang) })}
        </p>
        {isOwner ? (
          <Link href="/app/settings/billing" className="font-semibold text-white underline underline-offset-4 hover:text-amber-100">{l.renew}</Link>
        ) : null}
      </div>
    </div>
  );
}
