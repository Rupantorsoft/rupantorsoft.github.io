import { SITE_LINKS } from "@/components/site-links";
import { SocialIcon } from "@/components/social-icons";
import type { Dictionary } from "@/i18n/dictionaries/en";
import { toBanglaDigits } from "@/lib/money";
import type { Lang } from "@/i18n/config";

/** The rupantorsoft.com footer (same layout and links as the static site). */
export function SiteFooter({ t, lang }: { t: Dictionary; lang: Lang }) {
  const year = String(new Date().getFullYear());
  return (
    <footer className="border-t border-white/5 py-12">
      <div className="container-page flex flex-col items-center justify-between gap-6 md:flex-row">
        <a href={SITE_LINKS.home} className="font-display text-xl font-bold text-white">
          Rupantor<span className="text-brand-400">soft</span>
        </a>

        <ul className="flex items-center gap-3" aria-label={t.footer.social}>
          {(["facebook", "linkedin", "github"] as const).map((name) => (
            <li key={name}>
              <a href={SITE_LINKS[name]} target="_blank" rel="noopener noreferrer" aria-label={name[0]!.toUpperCase() + name.slice(1)} className="social-link">
                <SocialIcon name={name} className="size-5" />
              </a>
            </li>
          ))}
        </ul>

        <div className="flex flex-col items-center gap-2 md:items-end">
          <ul className="flex flex-wrap justify-center gap-x-5 gap-y-1 text-sm text-slate-400">
            <li><a href={SITE_LINKS.saas} className="nav-link">{t.nav.software}</a></li>
            <li><a href={SITE_LINKS.games} className="nav-link">{t.nav.games}</a></li>
            <li><a href={SITE_LINKS.privacy} className="nav-link">{t.footer.privacy}</a></li>
            <li><a href={SITE_LINKS.dataDeletion} className="nav-link">{t.footer.dataDeletion}</a></li>
          </ul>
          <p className="text-sm text-slate-400">
            &copy; {lang === "bn" ? toBanglaDigits(year) : year} {t.footer.rights}
          </p>
        </div>
      </div>
    </footer>
  );
}
