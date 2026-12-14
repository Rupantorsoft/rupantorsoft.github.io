import type { Metadata } from "next";
import { LanguageToggle } from "@/components/language-toggle";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ModeSwitch } from "@/features/workspace/mode-switch";
import { fill } from "@/i18n/format";
import { getI18n } from "@/i18n/server";
import { requireWorkspace } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.app.sections.settings, robots: { index: false } };
}

export default async function SettingsPage() {
  const [{ t }, { user, workspace }] = await Promise.all([getI18n(), requireWorkspace()]);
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
