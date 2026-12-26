import Link from "next/link";
import { Plus } from "lucide-react";
import { LanguageToggle } from "@/components/language-toggle";
import { buttonVariants } from "@/components/ui/button";
import { InstallButton } from "@/features/pwa/install-button";
import { ServiceWorkerRegistrar } from "@/features/pwa/service-worker";
import { AccountMenu } from "@/features/workspace/account-menu";
import { OtherTabGuard } from "@/features/workspace/other-tab-guard";
import { AppNav } from "@/features/workspace/app-nav";
import { PlanNoticeBar } from "@/features/workspace/plan-notice";
import { canOpenSection, navSectionsFor, primaryAction } from "@/features/workspace/sections";
import { getI18n } from "@/i18n/server";
import { withBasePath } from "@/lib/config";
import { isPlatformAdmin, requireWorkspace } from "@/lib/session";
import { cn } from "@/lib/utils";

/**
 * Workspace shell = the Rupantorsoft app bar used by ReachFlow and Post Pilot: Rupantorsoft logo | product chip
 * on the left, a segmented pill menu in the middle (a row under the bar below xl), and the main action plus the
 * avatar account menu on the right. Fixed glow + grid backdrop, content up to max-w-7xl.
 */
export default async function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  const [{ t, lang }, { user, workspace, workspaces, planNotice }, platformAdmin] = await Promise.all([getI18n(), requireWorkspace(), isPlatformAdmin()]);
  const label = (w: { name: string; nameBn: string | null }) => (lang === "bn" && w.nameBn ? w.nameBn : w.name);
  const mode = workspace.businessType;
  const role = workspace.role;
  // A locked shop keeps only the locked page, billing, switching business and logging out.
  const locked = planNotice?.locked ?? false;
  const action = locked ? null : primaryAction(mode, role);

  return (
    <div className="relative flex min-h-dvh flex-col">
      <ServiceWorkerRegistrar />
      <OtherTabGuard key={workspace.businessId} businessId={workspace.businessId} name={label(workspace)} />
      <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="bg-glow absolute -top-40 left-1/3 h-96 w-[36rem] opacity-40" />
        <div className="bg-grid absolute inset-0 opacity-40" />
      </div>

      <header className="sticky top-0 z-40 border-b border-white/[0.06] bg-ink-950/80 backdrop-blur-xl">
        {/* xl: the side columns never get narrower than their content, so the menu can't cover the product chip;
            if space runs out, the menu scrolls instead. */}
        <div className="mx-auto grid max-w-7xl grid-cols-[1fr_auto] items-center gap-x-3 px-4 sm:px-6 lg:px-8 xl:grid-cols-[minmax(max-content,1fr)_minmax(0,auto)_minmax(max-content,1fr)]">
          <div className="flex h-16 min-w-0 items-center gap-2 sm:gap-3">
            <a href="https://rupantorsoft.com" className="flex shrink-0 items-center gap-3" aria-label="Rupantorsoft">
              {/* eslint-disable-next-line @next/next/no-img-element -- tiny static logo, same file as the main site */}
              <img src={withBasePath("/brand/logo-96.webp")} alt="" width={40} height={40} className="size-9" />
              <span className="hidden font-display text-lg font-bold tracking-tight text-white md:inline">
                Rupantor<span className="text-brand-300">soft</span>
              </span>
            </a>
            <span aria-hidden className="h-6 w-px shrink-0 bg-white/10" />
            <Link href="/app" className="flex min-w-0 items-center gap-2 rounded-xl px-1 py-1.5 sm:px-2 transition hover:bg-white/[0.05]">
              <span aria-hidden className="hidden size-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-brand-300 to-violet-500 text-ink-950 min-[380px]:inline-flex">
                <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth={2.25} strokeLinecap="round" strokeLinejoin="round">
                  <path d="M15 21v-5a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v5" />
                  <path d="M17.774 10.31a1.12 1.12 0 0 0-1.549 0 2.5 2.5 0 0 1-3.451 0 1.12 1.12 0 0 0-1.548 0 2.5 2.5 0 0 1-3.452 0 1.12 1.12 0 0 0-1.549 0 2.5 2.5 0 0 1-3.77-3.248l2.889-4.184A2 2 0 0 1 7 2h10a2 2 0 0 1 1.653.873l2.895 4.192a2.5 2.5 0 0 1-3.774 3.244" />
                  <path d="M4 10.95V19a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8.05" />
                </svg>
              </span>
              <span className="flex min-w-0 flex-col leading-tight">
                <span className="truncate font-display text-sm font-bold text-white">BazarOS</span>
                <span className="truncate text-[11px] text-slate-400 xl:max-w-24" data-testid="workspace-name">{label(workspace)}</span>
              </span>
            </Link>
          </div>

          {locked ? null : <AppNav sections={navSectionsFor(mode, role)} />}

          <div className="flex h-16 items-center justify-end gap-1 sm:gap-2.5 xl:col-start-3 xl:row-start-1">
            <InstallButton />
            <LanguageToggle compact />
            {action ? (
              <Link href={action.href} className={cn(buttonVariants({ size: "sm" }), "rounded-full px-3.5")} aria-label={t.app[action.key]}>
                <Plus aria-hidden />
                <span className="hidden sm:inline">{t.app[action.key]}</span>
              </Link>
            ) : null}
            <AccountMenu
              key={workspace.businessId} // switching business closes the menu
              email={user.email ?? ""}
              workspace={{ businessId: workspace.businessId, name: label(workspace) }}
              modeLabel={t.app.mode[mode]}
              roleLabel={t.app.role[role]}
              others={workspaces.filter((w) => w.businessId !== workspace.businessId).map((w) => ({ businessId: w.businessId, name: label(w) }))}
              links={{
                settings: !locked && canOpenSection("settings", mode, role),
                billing: role === "owner",
                audit: !locked && canOpenSection("audit", mode, role),
                admin: platformAdmin,
                addBusiness: !locked && role === "owner",
              }}
            />
          </div>
        </div>
      </header>

      {planNotice && !locked ? <PlanNoticeBar notice={planNotice} isOwner={role === "owner"} t={t} lang={lang} /> : null}

      {/* min-w-0: a wide table must scroll inside its own box, never widen the page */}
      <main id="main" className="mx-auto w-full min-w-0 max-w-7xl flex-1 px-4 py-6 sm:px-6 md:py-8 lg:px-8">{children}</main>
      <footer className="mx-auto w-full max-w-7xl px-4 pb-6 text-right sm:px-6 lg:px-8">
        <a href="https://rupantorsoft.com/saas" className="inline-flex items-center gap-1.5 rounded-full border border-white/5 px-3 py-1 text-xs text-slate-400 transition hover:border-brand-400/40 hover:text-brand-300">
          {t.app.footerBadge}
        </a>
      </footer>
    </div>
  );
}
