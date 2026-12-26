import Link from "next/link";
import { Suspense } from "react";
import { ArrowLeft, Calculator, LockKeyhole, NotebookTabs, ShieldCheck, ShoppingCart, Wallet } from "lucide-react";
import { BazarosMark, RupantorsoftLogo } from "@/components/brand";
import { LanguageToggle } from "@/components/language-toggle";
import { SITE_LINKS } from "@/components/site-links";
import { AuthTabs } from "@/features/auth/auth-tabs";
import { getI18n } from "@/i18n/server";

const TILE_ICONS = [ShoppingCart, NotebookTabs, Wallet, Calculator] as const;

// Same split layout as the ReachFlow / Post Pilot login on rupantorsoft.com.
export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const { t } = await getI18n();
  const [privacyPre, afterPrivacy = ""] = t.auth.legal.split("{privacy}");
  const [between, after] = afterPrivacy.split("{deletion}");

  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden">
      <div aria-hidden className="bg-grid pointer-events-none absolute inset-0 opacity-60" />
      <div aria-hidden className="bg-glow pointer-events-none absolute -left-40 top-20 h-[420px] w-[420px] opacity-50" />
      <div aria-hidden className="bg-glow pointer-events-none absolute -right-40 bottom-0 h-[360px] w-[360px] opacity-30" />

      <header className="relative border-b border-white/5">
        <div className="container-page flex items-center justify-between gap-3 py-4">
          <div className="flex items-center gap-4">
            <a href={SITE_LINKS.home} aria-label="Rupantorsoft" className="hidden sm:block"><RupantorsoftLogo size={36} /></a>
            <span aria-hidden className="hidden h-7 w-px bg-white/10 sm:block" />
            <Link href="/" aria-label="BazarOS"><BazarosMark /></Link>
          </div>
          <div className="flex items-center gap-2">
            <LanguageToggle />
            <Link href="/" aria-label={t.nav.backToBazaros} className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-4 py-2 text-sm font-medium text-slate-200 transition hover:border-brand-400/50 hover:text-white">
              <ArrowLeft aria-hidden className="size-4" />
              <span className="hidden sm:inline">{t.nav.backToBazaros}</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="container-page relative grid flex-1 items-center gap-12 py-10 lg:grid-cols-[1.1fr_1fr] lg:py-16">
        <section className="hidden lg:block">
          <span className="inline-flex items-center rounded-full border border-white/10 bg-white/[0.04] py-1.5 pl-1.5 pr-4"><BazarosMark /></span>
          <h1 className="mt-6 text-4xl font-bold leading-tight tracking-tight text-white xl:text-5xl xl:leading-tight">
            {t.auth.sideTitle}<br />
            <span className="text-gradient">{t.auth.sideTitleAccent}</span>
          </h1>
          <p className="mt-5 max-w-lg text-lg leading-relaxed text-slate-400">{t.auth.sideBody}</p>
          <ul className="mt-10 grid max-w-xl grid-cols-2 gap-3">
            {t.auth.sideTiles.map((tile, i) => {
              const Icon = TILE_ICONS[i] ?? ShoppingCart;
              return (
                <li key={tile.title} className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-4">
                  <span className="icon-tile mb-3 size-9 rounded-lg"><Icon aria-hidden className="size-4" /></span>
                  <p className="font-semibold text-white">{tile.title}</p>
                  <p className="mt-0.5 text-sm text-slate-400">{tile.body}</p>
                </li>
              );
            })}
          </ul>
          <ul className="mt-6 flex gap-6 text-sm text-slate-400">
            <li className="inline-flex items-center gap-1.5"><LockKeyhole aria-hidden className="size-4 text-emerald-400" />{t.auth.sideTrust[0]}</li>
            <li className="inline-flex items-center gap-1.5"><ShieldCheck aria-hidden className="size-4 text-emerald-400" />{t.auth.sideTrust[1]}</li>
          </ul>
        </section>

        <div className="mx-auto w-full max-w-md">
          <div className="auth-card">
            <Suspense fallback={<div className="auth-seg mb-7 h-11" />}>
              <AuthTabs />
            </Suspense>
            {children}
            <p className="mt-7 border-t border-white/5 pt-5 text-center text-xs leading-relaxed text-slate-400">
              {privacyPre}
              <a href={SITE_LINKS.privacy} className="underline underline-offset-2 hover:text-slate-300">{t.footer.privacy}</a>
              {between}
              <a href={SITE_LINKS.dataDeletion} className="underline underline-offset-2 hover:text-slate-300">{t.footer.dataDeletion}</a>
              {after}
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
