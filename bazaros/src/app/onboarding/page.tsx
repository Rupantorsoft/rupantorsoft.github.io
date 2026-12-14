import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BrandMark } from "@/components/brand";
import { LanguageToggle } from "@/components/language-toggle";
import { OnboardingForm } from "@/features/onboarding/onboarding-form";
import { getI18n } from "@/i18n/server";
import { getUser } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.onboarding.title, robots: { index: false } };
}

export default async function OnboardingPage() {
  const [{ t }, user] = await Promise.all([getI18n(), getUser()]);
  if (!user) redirect("/login?next=/onboarding");

  return (
    <div className="min-h-dvh bg-muted/40">
      <header className="flex items-center justify-between px-6 py-4">
        <Link href="/app" aria-label="BazarOS">
          <BrandMark />
        </Link>
        <LanguageToggle />
      </header>
      <main className="mx-auto max-w-2xl px-4 pb-16 pt-4">
        <h1 className="text-2xl font-semibold tracking-tight">{t.onboarding.title}</h1>
        <p className="mb-8 mt-1 text-muted-foreground">{t.onboarding.body}</p>
        <OnboardingForm />
      </main>
    </div>
  );
}
