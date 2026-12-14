import Link from "next/link";
import { LogOut } from "lucide-react";
import { BrandMark } from "@/components/brand";
import { LanguageToggle } from "@/components/language-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { signOutAction } from "@/features/auth/actions";
import { switchWorkspaceAction } from "@/features/workspace/actions";
import { sectionsFor } from "@/features/workspace/sections";
import { SidebarNav } from "@/features/workspace/sidebar-nav";
import { getI18n } from "@/i18n/server";
import { requireWorkspace } from "@/lib/session";

export default async function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  const [{ t, lang }, { workspace, workspaces }] = await Promise.all([getI18n(), requireWorkspace()]);
  const name = lang === "bn" && workspace.nameBn ? workspace.nameBn : workspace.name;

  return (
    <div className="flex min-h-dvh flex-col bg-muted/30">
      <header className="sticky top-0 z-10 flex items-center gap-3 border-b bg-background/95 px-4 py-2.5 backdrop-blur">
        <Link href="/app" aria-label="BazarOS">
          <BrandMark compact />
        </Link>
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {workspaces.length > 1 ? (
            <form action={switchWorkspaceAction} className="min-w-0">
              <select name="business_id" defaultValue={workspace.businessId} aria-label={t.app.workspace}
                className="h-8 max-w-48 truncate rounded-md border border-input bg-background px-2 text-sm">
                {workspaces.map((w) => (
                  <option key={w.businessId} value={w.businessId}>{lang === "bn" && w.nameBn ? w.nameBn : w.name}</option>
                ))}
              </select>
              <Button type="submit" size="sm" variant="ghost">{t.common.continue}</Button>
            </form>
          ) : (
            <span className="truncate text-sm font-medium" data-testid="workspace-name">{name}</span>
          )}
          <Badge variant="secondary" className="hidden sm:inline-flex" data-testid="workspace-mode">
            {t.app.mode[workspace.businessType]}
          </Badge>
          <span className="hidden text-xs text-muted-foreground md:inline">{t.app.role[workspace.role]}</span>
        </div>
        <LanguageToggle />
        <form action={signOutAction}>
          <Button type="submit" variant="ghost" size="sm" aria-label={t.common.logout}>
            <LogOut aria-hidden />
            <span className="hidden sm:inline">{t.common.logout}</span>
          </Button>
        </form>
      </header>

      <div className="flex flex-1 flex-col md:flex-row">
        <aside className="border-b bg-background p-2 md:w-60 md:border-b-0 md:border-r md:p-3">
          <SidebarNav sections={sectionsFor(workspace.businessType)} />
        </aside>
        <div className="flex flex-1 flex-col">
          <main className="flex-1 p-4 md:p-8">{children}</main>
          <footer className="px-4 pb-4 text-right md:px-8">
            <a href="https://rupantorsoft.com/saas" className="text-xs text-muted-foreground/70 hover:text-muted-foreground">
              {t.app.footerBadge}
            </a>
          </footer>
        </div>
      </div>
    </div>
  );
}
