import Link from "next/link";
import { ArrowLeft, ArrowRight, BriefcaseBusiness, CheckCircle2, ShoppingCart } from "lucide-react";
import { BrandMark } from "@/components/brand";
import { LanguageToggle } from "@/components/language-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FeaturePreview } from "@/features/landing/feature-preview";
import { PricingSection } from "@/features/landing/pricing-section";
import { getI18n } from "@/i18n/server";
import { getUser } from "@/lib/session";

export default async function LandingPage() {
  const [{ t }, user] = await Promise.all([getI18n(), getUser()]);

  return (
    <div className="flex min-h-dvh flex-col">
      <div className="border-b bg-muted/40 px-4 py-1.5 text-center text-xs sm:px-6 sm:text-left">
        <a href="https://rupantorsoft.com/saas" className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground">
          <ArrowLeft aria-hidden className="size-3" />
          {t.common.backToSaas}
        </a>
      </div>

      <header className="sticky top-0 z-20 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-2 px-4 py-3 sm:px-6">
          <Link href="/" aria-label="BazarOS" className="mr-auto">
            <BrandMark />
          </Link>
          <LanguageToggle />
          {user ? (
            <Button asChild size="sm">
              <Link href="/app">{t.app.workspace} <ArrowRight aria-hidden /></Link>
            </Button>
          ) : (
            <>
              <Button asChild size="sm" variant="ghost" className="hidden sm:inline-flex">
                <Link href="/login">{t.common.login}</Link>
              </Button>
              <Button asChild size="sm">
                <Link href="/signup">{t.common.signup}</Link>
              </Button>
            </>
          )}
        </div>
      </header>

      <main className="flex-1">
        {/* Hero */}
        <section className="mx-auto grid max-w-6xl gap-10 px-4 pb-16 pt-14 sm:px-6 lg:pt-20">
          <div className="flex max-w-3xl flex-col gap-6">
            <Badge variant="secondary" className="w-fit">{t.landing.badge}</Badge>
            <h1 className="text-4xl font-semibold leading-tight tracking-tight sm:text-5xl lg:text-6xl">{t.landing.heroTitle}</h1>
            <p className="max-w-2xl text-lg text-muted-foreground">{t.landing.heroBody}</p>
            <div className="flex flex-wrap gap-3">
              <Button asChild size="lg">
                <Link href="/signup">{t.landing.heroPrimary} <ArrowRight aria-hidden /></Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <a href="#preview">{t.landing.heroSecondary}</a>
              </Button>
            </div>
            <ul className="flex flex-col gap-2 pt-2 text-sm text-muted-foreground sm:flex-row sm:flex-wrap sm:gap-x-6">
              {t.landing.trust.map((item) => (
                <li key={item} className="flex items-center gap-2">
                  <CheckCircle2 aria-hidden className="size-4 text-primary" />
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Workspace modes */}
        <section className="border-y bg-muted/30">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">{t.landing.modesTitle}</h2>
            <p className="mt-2 text-muted-foreground">{t.landing.modesBody}</p>
            <div className="mt-8 grid gap-4 md:grid-cols-2">
              {[
                { icon: ShoppingCart, title: t.landing.retailTitle, body: t.landing.retailBody },
                { icon: BriefcaseBusiness, title: t.landing.serviceTitle, body: t.landing.serviceBody },
              ].map(({ icon: Icon, title, body }) => (
                <div key={title} className="rounded-2xl border bg-card p-6">
                  <span className="grid size-10 place-items-center rounded-lg bg-secondary text-primary">
                    <Icon aria-hidden className="size-5" />
                  </span>
                  <h3 className="mt-4 text-lg font-semibold">{title}</h3>
                  <p className="mt-2 text-muted-foreground">{body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Interactive preview */}
        <section id="preview" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-16 sm:px-6">
          <div className="mb-8 text-center">
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">{t.landing.previewTitle}</h2>
            <p className="mt-2 text-muted-foreground">{t.landing.previewBody}</p>
          </div>
          <FeaturePreview />
        </section>

        {/* Pricing */}
        <section id="pricing" className="border-t bg-muted/30">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
            <div className="mb-8 text-center">
              <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">{t.landing.pricingTitle}</h2>
              <p className="mt-2 text-muted-foreground">{t.landing.pricingBody}</p>
            </div>
            <PricingSection />
          </div>
        </section>

        {/* FAQ */}
        <section className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
          <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">{t.landing.faqTitle}</h2>
          <div className="mt-6 divide-y rounded-2xl border bg-card">
            {t.landing.faq.map(({ q, a }) => (
              <details key={q} className="group p-5">
                <summary className="cursor-pointer list-none font-medium marker:hidden">
                  <span className="flex items-center justify-between gap-4">
                    {q}
                    <span aria-hidden className="text-muted-foreground transition-transform group-open:rotate-45">+</span>
                  </span>
                </summary>
                <p className="mt-3 text-muted-foreground">{a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* CTA */}
        <section className="px-4 pb-20 sm:px-6">
          <div className="mx-auto flex max-w-6xl flex-col items-center gap-4 rounded-3xl bg-primary px-6 py-12 text-center text-primary-foreground">
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">{t.landing.ctaTitle}</h2>
            <p className="opacity-90">{t.landing.ctaBody}</p>
            <Button asChild size="lg" variant="secondary">
              <Link href="/signup">{t.common.signup} <ArrowRight aria-hidden /></Link>
            </Button>
          </div>
        </section>
      </main>

      <footer className="border-t">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-6 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <BrandMark />
          <p>
            {t.landing.footer}{" "}
            <a href="https://rupantorsoft.com/saas" className="underline-offset-4 hover:underline">rupantorsoft.com/saas</a>
          </p>
        </div>
      </footer>
    </div>
  );
}
