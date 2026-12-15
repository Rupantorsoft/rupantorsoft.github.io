import Link from "next/link";
import { LogOut } from "lucide-react";
import { BazarosMark } from "@/components/brand";
import { LanguageToggle } from "@/components/language-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { signOutAction } from "@/features/auth/actions";
import { InstallButton } from "@/features/pwa/install-button";
import { ServiceWorkerRegistrar } from "@/features/pwa/service-worker";
import { switchWorkspaceAction } from "@/features/workspace/actions";
import { sectionsFor } from "@/features/workspace/sections";
import { SidebarNav } from "@/features/workspace/sidebar-nav";
import { getI18n } from "@/i18n/server";
import { requireWorkspace } from "@/lib/session";

export default async function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  const [{ t, lang }, { workspace, workspaces }] = await Promise.all([getI18n(), requireWorkspace()]);
  const name = lang === "bn" && workspace.nameBn ? workspace.nameBn : workspace.name;

  return (
    <div className="flex min-h-dvh flex-col">
      <ServiceWorkerRegistrar />
      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-white/5 bg-ink-950/85 px-4 py-3 backdrop-blur-lg">
        <Link href="/app" aria-label="BazarOS">
          <BazarosMark />
        </Link>
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {workspaces.length > 1 ? (
            <form action={switchWorkspaceAction} className="min-w-0">
              <select name="business_id" defaultValue={workspace.businessId} aria-label={t.app.workspace}
                className="h-9 max-w-48 truncate rounded-full border border-white/10 bg-ink-900 px-3 text-sm text-white">
                {workspaces.map((w) => (
                  <option key={w.businessId} value={w.businessId}>{lang === "bn" && w.nameBn ? w.nameBn : w.name}</option>
                ))}
              </select>
              <Button type="submit" size="sm" variant="ghost">{t.common.continue}</Button>
            </form>
          ) : (
            <span className="truncate border-l border-white/10 pl-3 text-sm font-semibold text-white" data-testid="workspace-name">{name}</span>
          )}
          <Badge variant="secondary" className="hidden sm:inline-flex" data-testid="workspace-mode">
            {t.app.mode[workspace.businessType]}
          </Badge>
          <span className="hidden text-xs text-slate-500 md:inline">{t.app.role[workspace.role]}</span>
        </div>
        <InstallButton />
        <LanguageToggle compact />
        <form action={signOutAction}>
          <Button type="submit" variant="ghost" size="sm" aria-label={t.common.logout}>
            <LogOut aria-hidden />
            <span className="hidden sm:inline">{t.common.logout}</span>
          </Button>
        </form>
      </header>

      <div className="flex flex-1 flex-col md:flex-row">
        <aside className="border-b border-white/5 bg-ink-900/50 p-2 md:w-64 md:border-b-0 md:border-r md:p-4">
          <SidebarNav sections={sectionsFor(workspace.businessType, workspace.role)} />
        </aside>
        {/* min-w-0: a wide table must scroll inside its own box, never widen the page */}
        <div className="flex min-w-0 flex-1 flex-col">
          <main className="min-w-0 flex-1 p-4 md:p-8">{children}</main>
          <footer className="px-4 pb-4 text-right md:px-8">
            <a href="https://rupantorsoft.com/saas" className="inline-flex items-center gap-1.5 rounded-full border border-white/5 px-3 py-1 text-xs text-slate-500 transition hover:border-brand-400/40 hover:text-brand-300">
              {t.app.footerBadge}
            </a>
          </footer>
        </div>
      </div>
    </div>
  );
}
