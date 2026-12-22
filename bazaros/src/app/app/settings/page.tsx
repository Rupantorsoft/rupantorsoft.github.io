import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { LanguageToggle } from "@/components/language-toggle";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TeamSection, TeamSkeleton } from "@/features/team/team-section";
import { ModeSwitch } from "@/features/workspace/mode-switch";
import { fill } from "@/i18n/format";
import { getI18n } from "@/i18n/server";
import { requireSection } from "@/features/workspace/guard";
import { canViewTeam } from "@/lib/permissions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.app.sections.settings, robots: { index: false } };
}

export default async function SettingsPage() {
  const [{ t }, { user, workspace }] = await Promise.all([getI18n(), requireSection("settings")]);
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <h1 className="text-2xl font-bold tracking-tight text-white">{t.app.sections.settings}</h1>

      <Card>
        <CardHeader>
          <CardTitle>{t.app.settings.businessTitle}</CardTitle>
          <CardDescription>
            {workspace.name}
            {workspace.nameBn ? <span lang="bn"> · {workspace.nameBn}</span> : null}
          </CardDescription>
        </CardHeader>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            {t.app.settings.modeTitle}
            <Badge>{t.app.mode[workspace.businessType]}</Badge>
          </CardTitle>
          <CardDescription>{t.app.settings.modeBody}</CardDescription>
        </CardHeader>
        <CardContent>
          <ModeSwitch businessId={workspace.businessId} current={workspace.businessType} canEdit={workspace.role === "owner"} />
        </CardContent>
      </Card>

      {workspace.role === "owner" ? (
        <Link href="/app/settings/billing" className="group" data-testid="billing-link">
          <Card className="transition group-hover:border-brand-400/40">
            <CardHeader className="flex-row items-center justify-between gap-4">
              <div>
                <CardTitle>{t.billing.title}</CardTitle>
                <CardDescription>{t.billing.settingsBlurb}</CardDescription>
              </div>
              <ChevronRight aria-hidden className="size-5 text-slate-500 group-hover:text-brand-300" />
            </CardHeader>
          </Card>
        </Link>
      ) : null}

      {canViewTeam(workspace.role) ? (
        <Suspense fallback={<TeamSkeleton label={t.team.loading} />}>
          <TeamSection workspace={workspace} />
        </Suspense>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>{t.app.settings.languageTitle}</CardTitle>
        </CardHeader>
        <CardContent>
          <LanguageToggle className="border border-white/15" />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t.app.settings.accountTitle}</CardTitle>
          <CardDescription>{fill(t.app.settings.signedInAs, { email: user.email ?? "" })}</CardDescription>
        </CardHeader>
      </Card>
    </div>
  );
}
