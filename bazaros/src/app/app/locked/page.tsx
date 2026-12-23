import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LockKeyhole } from "lucide-react";
import { SITE_LINKS } from "@/components/site-links";
import { buttonVariants } from "@/components/ui/button";
import { formatDate } from "@/i18n/date";
import { fill } from "@/i18n/format";
import { getI18n } from "@/i18n/server";
import { withBasePath } from "@/lib/config";
import { requireWorkspace } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.planLock.title, robots: { index: false } };
}

/** Where every workspace page sends a shop whose plan has ended (requireSection). Billing stays open to the owner. */
export default async function LockedPage() {
  const [{ t, lang }, { workspace, planNotice }] = await Promise.all([getI18n(), requireWorkspace()]);
  if (!planNotice?.locked) redirect("/app");
  const l = t.planLock;
  const noPlan = planNotice.reason === "no_plan";
  const appOff = planNotice.reason === "app_off"; // a new plan would not open it
  const isOwner = workspace.role === "owner" && !appOff;
  const [helpBefore, helpAfter] = l.help.split("{link}");

  return (
    <section className="glass-card mx-auto mt-6 flex max-w-xl flex-col items-center gap-4 p-8 text-center" data-testid="plan-locked" data-reason={planNotice.reason}>
      <span aria-hidden className="flex size-14 items-center justify-center rounded-2xl bg-amber-400/10 text-amber-200 ring-1 ring-inset ring-amber-400/30">
        <LockKeyhole className="size-7" />
      </span>
      <h1 className="text-2xl font-bold tracking-tight text-white">{noPlan ? l.noPlanTitle : l.title}</h1>
      <p className="text-slate-300">
        {fill(l.reason[planNotice.reason], { date: formatDate(planNotice.endedAt, lang) })} {appOff ? l.appOffNext : !isOwner ? l.staffNext : noPlan ? l.noPlanNext : l.ownerNext}
      </p>
      {noPlan || appOff ? null : <p className="text-sm text-slate-400">{l.safe}</p>}
      <div className="mt-2 flex flex-wrap justify-center gap-3">
        {isOwner ? <Link href="/app/settings/billing" className={buttonVariants({ size: "lg" })}>{noPlan ? l.choosePlan : l.renew}</Link> : null}
        {/* Not a <Link>: a full page load, so the app bar comes back with the shop. */}
        <a href={withBasePath("/app")} className={buttonVariants({ size: "lg", variant: "outline" })}>{l.recheck}</a>
      </div>
      {workspace.businessType === "retail" && !noPlan && !appOff ? <p className="text-sm text-slate-400">{l.unsent}</p> : null}
      <p className="text-sm text-slate-400">
        {helpBefore}
        <a href={SITE_LINKS.facebook} target="_blank" rel="noreferrer" className="text-brand-300 underline underline-offset-4 hover:text-brand-200">{l.contact}</a>
        {helpAfter}
      </p>
    </section>
  );
}
