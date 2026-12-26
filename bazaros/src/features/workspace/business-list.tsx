import "server-only";

import Link from "next/link";
import { Plus, Store } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getI18n } from "@/i18n/server";
import type { Workspace } from "@/lib/session";
import { switchWorkspaceAction } from "./actions";

/** Settings → Your businesses: every business this login belongs to, switching, and adding one. */
export async function BusinessList({ workspaces, activeId, canAdd }: { workspaces: Workspace[]; activeId: string; canAdd: boolean }) {
  const { t, lang } = await getI18n();
  return (
    <Card data-testid="business-list">
      <CardHeader>
        <CardTitle>{t.app.settings.businessesTitle}</CardTitle>
        <CardDescription>{t.app.settings.businessesBody}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <ul className="divide-y divide-white/5 rounded-2xl border border-white/[0.07]">
          {workspaces.map((w) => {
            const name = lang === "bn" && w.nameBn ? w.nameBn : w.name;
            return (
              <li key={w.businessId} className="flex items-center gap-3 px-4 py-3">
                <Store aria-hidden className="size-4 shrink-0 text-slate-400" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-white">{name}</p>
                  <p className="text-xs text-slate-400">{t.app.mode[w.businessType]} · {t.app.role[w.role]}</p>
                </div>
                {w.businessId === activeId ? (
                  <Badge variant="success">{t.app.settings.businessOpenNow}</Badge>
                ) : (
                  <form action={switchWorkspaceAction}>
                    <input type="hidden" name="business_id" value={w.businessId} />
                    <Button type="submit" variant="outline" size="sm" aria-label={`${t.app.settings.businessOpen}: ${name}`}>{t.app.settings.businessOpen}</Button>
                  </form>
                )}
              </li>
            );
          })}
        </ul>
        {canAdd ? (
          <Link href="/onboarding" className={buttonVariants({ variant: "outline", className: "w-fit" })}>
            <Plus aria-hidden />
            {t.app.addBusiness}
          </Link>
        ) : null}
      </CardContent>
    </Card>
  );
}
