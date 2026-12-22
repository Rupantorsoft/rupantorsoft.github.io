import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BazarosMark, RupantorsoftLogo } from "@/components/brand";
import { SITE_LINKS } from "@/components/site-links";
import { LanguageToggle } from "@/components/language-toggle";
import { OnboardingForm } from "@/features/onboarding/onboarding-form";
import { acceptInvites } from "@/features/team/accept";
import { getI18n } from "@/i18n/server";
import { getUser } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.onboarding.title, robots: { index: false } };
}

export default async function OnboardingPage() {
  const [{ t }, user] = await Promise.all([getI18n(), getUser()]);
  if (!user) redirect("/login?next=/onboarding");
  // Staff who were added to a shop go straight to it instead of making one of their own.
  if ((await acceptInvites()) > 0) redirect("/app");

  return (
    <div className="relative min-h-dvh overflow-hidden">
      <div aria-hidden className="bg-grid pointer-events-none absolute inset-0 opacity-50" />
      <div aria-hidden className="bg-glow pointer-events-none absolute -top-48 left-1/2 h-[420px] w-[640px] -translate-x-1/2 opacity-40" />
      <header className="relative border-b border-white/5">
        <div className="container-page flex items-center justify-between gap-3 py-4">
          <div className="flex items-center gap-4">
            <a href={SITE_LINKS.home} aria-label="Rupantorsoft" className="hidden sm:block"><RupantorsoftLogo size={36} /></a>
            <span aria-hidden className="hidden h-7 w-px bg-white/10 sm:block" />
            <Link href="/" aria-label="BazarOS"><BazarosMark /></Link>
          </div>
          <LanguageToggle />
        </div>
      </header>
      <main className="relative mx-auto max-w-3xl px-5 pb-20 pt-12">
        <h1 className="text-3xl font-bold tracking-tight text-white md:text-4xl">{t.onboarding.title}</h1>
        <p className="mb-10 mt-2 text-lg text-slate-400">{t.onboarding.body}</p>
        <div className="auth-card">
          <OnboardingForm />
        </div>
      </main>
    </div>
  );
}
