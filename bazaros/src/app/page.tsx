import Link from "next/link";
import { ArrowRight, BriefcaseBusiness, ChevronRight, CircleCheck, CircleX, Plus, ShoppingCart, Sparkles } from "lucide-react";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { SITE_LINKS } from "@/components/site-links";
import { Button } from "@/components/ui/button";
import { FeaturePreview } from "@/features/landing/feature-preview";
import { PricingSection } from "@/features/landing/pricing-section";
import { getI18n } from "@/i18n/server";
import { toBanglaDigits } from "@/lib/money";
import { getUser } from "@/lib/session";

// Layout follows the Post Pilot product page on rupantorsoft.com: breadcrumb, centred hero with a
// pill eyebrow and gradient headline, the demo in an "app window", before/after, numbered steps,
// pricing, FAQ, a glowing CTA panel, the shared footer and a sticky mobile CTA.
export default async function LandingPage() {
  const [{ t, lang }, user] = await Promise.all([getI18n(), getUser()]);
  const num = (n: number) => {
    const s = String(n).padStart(2, "0");
    return lang === "bn" ? toBanglaDigits(s) : s;
  };

  return (
    <div className="pb-24 lg:pb-0">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-lg focus:bg-brand-400 focus:px-4 focus:py-2 focus:font-semibold focus:text-ink-950">
        {t.common.skipToContent}
      </a>
      <SiteHeader signedIn={Boolean(user)} />

      <main id="main">
        {/* ===== Hero ===== */}
        <section className="relative overflow-hidden pb-20 pt-24 md:pt-28">
          <div aria-hidden className="bg-grid pointer-events-none absolute inset-0" />
          <div aria-hidden className="bg-glow pointer-events-none absolute -top-40 left-1/2 h-[480px] w-[720px] -translate-x-1/2 opacity-60" />

          <div className="container-page relative">
            <nav aria-label={t.nav.breadcrumb} className="mb-10 text-xs text-slate-400">
              <ol className="flex flex-wrap items-center gap-1">
                <li><a href={SITE_LINKS.home} className="nav-link">{t.nav.home}</a></li>
                <li aria-hidden><ChevronRight className="size-3" /></li>
                <li><a href={SITE_LINKS.saas} className="nav-link">{t.nav.software}</a></li>
                <li aria-hidden><ChevronRight className="size-3" /></li>
                <li aria-current="page" className="font-semibold text-slate-200">BazarOS</li>
              </ol>
            </nav>

            <div className="mx-auto max-w-4xl text-center">
              <p className="eyebrow-light mb-6">
                <span aria-hidden>🇧🇩</span>
                {t.landing.eyebrow}
              </p>
              <h1 className="text-4xl font-bold leading-tight tracking-tight text-white md:text-6xl md:leading-[1.15]">
                {t.landing.heroTitle} <span className="text-gradient">{t.landing.heroTitleAccent}</span>
              </h1>
              <p className="mx-auto mt-6 max-w-2xl text-lg leading-relaxed text-slate-400">{t.landing.heroBody}</p>
              <div className="mt-9 flex flex-wrap justify-center gap-3">
                <Button asChild size="lg">
                  <Link href={user ? "/app" : "/signup"}>
                    {user ? t.app.openWorkspace : t.landing.heroPrimary} <ArrowRight aria-hidden />
                  </Link>
                </Button>
                <Button asChild size="lg" variant="outline">
                  <a href="#demo">{t.landing.heroSecondary}</a>
                </Button>
              </div>
              <ul className="mt-5 flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm text-slate-400">
                {t.landing.trust.map((item) => (
                  <li key={item} className="inline-flex items-center gap-1.5">
                    <CircleCheck aria-hidden className="size-4 text-brand-400" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>

            {/* The demo, framed like the Post Pilot Studio window */}
            <div id="demo" className="mx-auto mt-16 max-w-5xl scroll-mt-28">
              <div className="studio-window">
                <div className="mb-4 flex items-center justify-between gap-3 px-1">
                  <span aria-hidden className="flex gap-1.5">
                    <span className="size-3 rounded-full bg-rose-400/80" />
                    <span className="size-3 rounded-full bg-amber-400/80" />
                    <span className="size-3 rounded-full bg-emerald-400/80" />
                  </span>
                  <span className="font-display text-sm font-semibold text-slate-200">{t.landing.windowTitle}</span>
                  <span className="pill-live">{t.landing.windowStatus}</span>
                </div>
                <FeaturePreview />
              </div>
              <p className="mt-4 text-center text-xs text-slate-400">{t.landing.demoNote}</p>
            </div>
          </div>
        </section>

        {/* ===== Before vs after ===== */}
        <section className="section bg-ink-900/40">
          <div className="container-page">
            <div className="section-header">
              <h2 className="section-title">{t.landing.beforeAfterTitle}</h2>
            </div>
            <div className="mx-auto grid max-w-5xl gap-6 md:grid-cols-2">
              <div className="rounded-2xl border border-rose-400/15 bg-rose-400/[0.03] p-7">
                <h3 className="mb-5 flex items-center gap-2 text-lg font-semibold text-rose-200">
                  <span aria-hidden>😩</span> {t.landing.beforeLabel}
                </h3>
                <ul className="space-y-3">
                  {t.landing.before.map((item) => (
                    <li key={item} className="flex gap-3 text-slate-300">
                      <CircleX aria-hidden className="mt-0.5 size-5 shrink-0 text-rose-400" />
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="rounded-2xl border border-brand-400/25 bg-brand-400/[0.04] p-7">
                <h3 className="mb-5 flex items-center gap-2 text-lg font-semibold text-brand-200">
                  <span aria-hidden>🚀</span> {t.landing.afterLabel}
                </h3>
                <ul className="space-y-3">
                  {t.landing.after.map((item) => (
                    <li key={item} className="flex gap-3 text-slate-300">
                      <CircleCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-brand-400" />
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* ===== Workspace modes ===== */}
        <section id="features" className="section scroll-mt-20">
          <div className="container-page">
            <div className="section-header">
              <h2 className="section-title">{t.landing.modesTitle}</h2>
              <p className="mt-4 text-slate-400">{t.landing.modesBody}</p>
            </div>
            <div className="mx-auto grid max-w-5xl gap-6 md:grid-cols-2">
              {[
                { icon: ShoppingCart, title: t.landing.retailTitle, body: t.landing.retailBody },
                { icon: BriefcaseBusiness, title: t.landing.serviceTitle, body: t.landing.serviceBody },
              ].map(({ icon: Icon, title, body }) => (
                <div key={title} className="glass-card glass-card-hover p-7">
                  <span className="icon-tile mb-5 size-12"><Icon aria-hidden className="size-6" /></span>
                  <h3 className="mb-2 text-xl font-semibold text-white">{title}</h3>
                  <p className="leading-relaxed text-slate-400">{body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ===== Steps ===== */}
        <section className="section bg-ink-900/40">
          <div className="container-page">
            <div className="section-header">
              <h2 className="section-title">{t.landing.stepsTitle}</h2>
            </div>
            <ol className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {t.landing.steps.map((step, i) => (
                <li key={step.title} className="glass-card glass-card-hover relative">
                  <span aria-hidden className="absolute right-5 top-4 font-display text-4xl font-bold text-white/10">{num(i + 1)}</span>
                  <span className="icon-tile mb-5 size-10"><Sparkles aria-hidden className="size-5" /></span>
                  <h3 className="mb-2 text-lg font-semibold text-white">{step.title}</h3>
                  <p className="text-sm leading-relaxed text-slate-400">{step.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* ===== Pricing ===== */}
        <section id="pricing" className="section scroll-mt-20">
          <div className="container-page">
            <div className="section-header">
              <h2 className="section-title">{t.landing.pricingTitle}</h2>
              <p className="mt-4 text-slate-400">{t.landing.pricingBody}</p>
            </div>
            <PricingSection />
          </div>
        </section>

        {/* ===== FAQ ===== */}
        <section id="faq" className="section scroll-mt-20 bg-ink-900/40">
          <div className="container-page">
            <div className="section-header">
              <h2 className="section-title">{t.landing.faqTitle}</h2>
            </div>
            <div className="mx-auto max-w-3xl space-y-3">
              {t.landing.faq.map(({ q, a }, i) => (
                <details key={q} data-faq open={i === 0} className="group rounded-2xl border border-white/10 bg-white/[0.03] p-5 transition open:border-brand-400/30">
                  <summary className="flex cursor-pointer items-center justify-between gap-4 font-semibold text-white">
                    {q}
                    <span className="grid size-6 shrink-0 place-items-center rounded-full bg-white/10 text-slate-300 transition-transform group-open:rotate-45">
                      <Plus aria-hidden className="size-3.5" />
                    </span>
                  </summary>
                  <p className="mt-3 leading-relaxed text-slate-400">{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* ===== CTA ===== */}
        <section className="section">
          <div className="container-page">
            <div className="relative overflow-hidden rounded-3xl border border-brand-400/20 bg-gradient-to-br from-ink-800 via-ink-900 to-ink-950 px-6 py-16 text-center">
              <div aria-hidden className="bg-glow pointer-events-none absolute -left-20 -top-24 h-72 w-72 opacity-50" />
              <div aria-hidden className="bg-glow pointer-events-none absolute -bottom-24 -right-20 h-72 w-72 opacity-40" />
              <div className="relative">
                <h2 className="section-title">{t.landing.ctaTitle}</h2>
                <p className="mt-3 text-slate-300">{t.landing.ctaBody}</p>
                <Button asChild size="lg" className="mt-8">
                  <Link href={user ? "/app" : "/signup"}>
                    {user ? t.app.openWorkspace : t.landing.heroPrimary} <ArrowRight aria-hidden />
                  </Link>
                </Button>
                <p className="mt-4 text-sm text-slate-400">{t.landing.ctaNote}</p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter t={t} lang={lang} />

      {/* Sticky mobile CTA (same pattern as the Post Pilot page) */}
      {user ? null : (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-brand-400/20 bg-ink-950/90 px-4 py-3 shadow-[0_-16px_40px_-16px_rgba(0,0,0,0.8)] backdrop-blur-lg lg:hidden">
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-6">
            <div className="hidden sm:block">
              <p className="font-semibold text-white">{t.landing.mobileCtaTitle}</p>
              <p className="text-sm text-slate-400">{t.landing.mobileCtaBody}</p>
            </div>
            <Button asChild size="lg" className="w-full sm:w-auto">
              <Link href="/signup">{t.landing.heroPrimary} <ArrowRight aria-hidden /></Link>
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
