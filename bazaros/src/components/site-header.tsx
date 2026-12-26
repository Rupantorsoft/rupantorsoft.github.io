"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Bot, ChevronDown, Menu, Store, TrendingUp, X, type LucideIcon } from "lucide-react";
import { RupantorsoftLogo } from "@/components/brand";
import { LanguageToggle } from "@/components/language-toggle";
import { SITE_LINKS } from "@/components/site-links";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/client";
import { withBasePath } from "@/lib/config";
import { cn } from "@/lib/utils";

/**
 * The shared rupantorsoft.com navbar (same layout, dropdowns and mobile menu as the static site),
 * with BazarOS's own anchors and auth buttons on the right.
 */
export function SiteHeader({ signedIn }: { signedIn: boolean }) {
  const { t } = useI18n();
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const software: { href: string; icon: LucideIcon; name: string; pill: string; desc: string; current?: boolean }[] = [
    { href: SITE_LINKS.postpilot, icon: Bot, name: "Post Pilot", pill: t.nav.live, desc: t.nav.postpilot },
    { href: SITE_LINKS.reachflow, icon: TrendingUp, name: "ReachFlow", pill: t.nav.new, desc: t.nav.reachflow },
    { href: "/", icon: Store, name: "BazarOS", pill: t.nav.new, desc: t.nav.bazaros, current: true },
  ];
  const anchors = [
    { href: "/#features", label: t.nav.features },
    { href: "/#pricing", label: t.nav.pricing },
    { href: "/#faq", label: t.nav.faq },
  ];

  return (
    <header
      className={cn(
        "fixed inset-x-0 top-0 z-50 transition-colors duration-300",
        scrolled || menuOpen ? "border-b border-white/5 bg-ink-950/85 backdrop-blur-lg" : "bg-transparent",
      )}
    >
      <nav className="container-page flex items-center justify-between py-4" aria-label={t.nav.main}>
        <a href={SITE_LINKS.home} aria-label="Rupantorsoft">
          <RupantorsoftLogo />
        </a>

        <ul className="hidden items-center gap-6 text-sm font-medium lg:flex">
          <li>
            <Dropdown label={t.nav.software} id="nav-software">
              {software.map(({ href, icon: Icon, name, pill, desc, current }) => {
                const body = (
                  <>
                    <span className="icon-tile size-10"><Icon aria-hidden className="size-5" /></span>
                    <span>
                      <span className="flex items-center gap-2 font-display text-base font-bold text-white">
                        {name} <span className="pill-live">{pill}</span>
                      </span>
                      <span className="mt-0.5 block text-sm text-slate-400">{desc}</span>
                    </span>
                  </>
                );
                const cls = cn("flex gap-3 rounded-xl p-3 transition hover:bg-white/5", current && "bg-white/[0.04]");
                return current ? (
                  <Link key={name} href={href} className={cls} aria-current="page">{body}</Link>
                ) : (
                  <a key={name} href={href} className={cls}>{body}</a>
                );
              })}
              <a href={SITE_LINKS.saas} className="mt-1 block rounded-xl border-t border-white/5 px-3 py-2.5 text-sm font-semibold text-brand-300 transition hover:bg-white/5">
                {t.nav.allSoftware}
              </a>
            </Dropdown>
          </li>
          <li>
            <Dropdown label={t.nav.games} id="nav-games">
              <a href={SITE_LINKS.tongErAdda} className="flex gap-3 rounded-xl p-3 transition hover:bg-white/5">
                {/* eslint-disable-next-line @next/next/no-img-element -- static game icon from the main site */}
                <img src={withBasePath("/brand/tong-er-adda-192.webp")} alt="" width={40} height={40} className="size-10 shrink-0 rounded-xl ring-1 ring-amber-400/50" />
                <span>
                  <span className="flex items-center gap-2 font-display text-base font-bold text-white">
                    <span lang="bn">টং-এর আড্ডা</span> <span className="pill-live">{t.nav.freeGame}</span>
                  </span>
                  <span className="mt-0.5 block text-sm text-slate-400">{t.nav.tongErAdda}</span>
                </span>
              </a>
              <a href={SITE_LINKS.games} className="mt-1 block rounded-xl border-t border-white/5 px-3 py-2.5 text-sm font-semibold text-brand-300 transition hover:bg-white/5">
                {t.nav.allGames}
              </a>
            </Dropdown>
          </li>
          {anchors.map((a) => (
            <li key={a.href}>
              <Link href={a.href} className="nav-link">{a.label}</Link>
            </li>
          ))}
          <li><LanguageToggle /></li>
          {signedIn ? (
            <li>
              <Button asChild>
                <Link href="/app">{t.app.openWorkspace} <ArrowRight aria-hidden /></Link>
              </Button>
            </li>
          ) : (
            <>
              <li><Button asChild variant="outline"><Link href="/login">{t.common.login}</Link></Button></li>
              <li><Button asChild><Link href="/signup">{t.common.signup}</Link></Button></li>
            </>
          )}
        </ul>

        <button
          type="button"
          className="rounded-lg p-2 text-white lg:hidden"
          aria-label={menuOpen ? t.nav.closeMenu : t.nav.openMenu}
          aria-expanded={menuOpen}
          aria-controls="mobile-menu"
          onClick={() => setMenuOpen((o) => !o)}
        >
          {menuOpen ? <X aria-hidden className="size-6" /> : <Menu aria-hidden className="size-6" />}
        </button>
      </nav>

      {menuOpen ? (
        <div id="mobile-menu" className="max-h-[calc(100dvh-4.5rem)] overflow-y-auto border-t border-white/10 bg-ink-900/95 backdrop-blur-lg lg:hidden">
          <ul className="container-page flex flex-col gap-1 py-4 text-base" onClick={() => setMenuOpen(false)}>
            <li className="px-3 pb-1 pt-1 text-xs font-semibold uppercase tracking-wider text-slate-400">{t.nav.software}</li>
            {software.map(({ href, icon: Icon, name, pill, desc, current }) => {
              const inner = (
                <>
                  <span className="icon-tile size-9 rounded-lg"><Icon aria-hidden className="size-4" /></span>
                  <span>
                    <span className="flex items-center gap-2 font-semibold text-white">{name} <span className="pill-live">{pill}</span></span>
                    <span className="block text-sm text-slate-400">{desc}</span>
                  </span>
                </>
              );
              return (
                <li key={name}>
                  {current ? (
                    <Link href={href} className="flex items-center gap-3 rounded-lg px-3 py-2 hover:bg-white/5">{inner}</Link>
                  ) : (
                    <a href={href} className="flex items-center gap-3 rounded-lg px-3 py-2 hover:bg-white/5">{inner}</a>
                  )}
                </li>
              );
            })}
            <li><a href={SITE_LINKS.saas} className="block rounded-lg px-3 py-2 text-sm font-semibold text-brand-300 hover:bg-white/5">{t.nav.allSoftware}</a></li>
            <li className="my-2 border-t border-white/10" />
            {anchors.map((a) => (
              <li key={a.href}><Link href={a.href} className="block rounded-lg px-3 py-2 hover:bg-white/5">{a.label}</Link></li>
            ))}
            <li className="px-1 pt-1"><LanguageToggle /></li>
            <li className="grid grid-cols-2 gap-2 pt-2">
              {signedIn ? (
                <Button asChild className="col-span-2" size="lg"><Link href="/app">{t.app.openWorkspace}</Link></Button>
              ) : (
                <>
                  <Button asChild variant="outline" size="lg"><Link href="/login">{t.common.login}</Link></Button>
                  <Button asChild size="lg"><Link href="/signup">{t.common.signup}</Link></Button>
                </>
              )}
            </li>
          </ul>
        </div>
      ) : null}
    </header>
  );
}

/** Hover (on devices with hover) or click to open, Escape or outside click to close: like the main site. */
function Dropdown({ label, id, children }: { label: string; id: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="group/dd relative" onMouseLeave={() => setOpen(false)}>
      <button
        type="button"
        className="nav-link inline-flex items-center gap-1"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        onMouseEnter={() => window.matchMedia("(hover: hover)").matches && setOpen(true)}
      >
        {label}
        <ChevronDown aria-hidden className={cn("size-4 transition-transform", open && "rotate-180")} />
      </button>
      <div
        id={id}
        className={cn(
          "absolute left-1/2 top-full z-50 -translate-x-1/2 pt-3 transition duration-150",
          open ? "visible translate-y-0 opacity-100" : "invisible translate-y-1 opacity-0",
        )}
      >
        <div className="w-80 rounded-2xl border border-white/10 bg-ink-900/95 p-2 text-left shadow-[0_24px_60px_-20px_rgba(0,0,0,0.8)] backdrop-blur-lg">
          {children}
        </div>
      </div>
    </div>
  );
}
