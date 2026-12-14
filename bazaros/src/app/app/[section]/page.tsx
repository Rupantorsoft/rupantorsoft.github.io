import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Hammer } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { isSectionKey, SECTIONS } from "@/features/workspace/sections";
import { fill, localDigits } from "@/i18n/format";
import { getI18n } from "@/i18n/server";
import { requireWorkspace } from "@/lib/session";

type Props = { params: Promise<{ section: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [{ section }, { t }] = await Promise.all([params, getI18n()]);
  return { title: isSectionKey(section) ? t.app.sections[section] : undefined, robots: { index: false } };
}

/** Placeholder for the module screens built in Phases 3 and 4. */
export default async function SectionPage({ params }: Props) {
  const [{ section }, { t, lang }, { workspace }] = await Promise.all([params, getI18n(), requireWorkspace()]);
  if (!isSectionKey(section) || section === "settings") notFound();
  // Retail-only screens don't exist in service mode.
  if (!SECTIONS[section].modes.includes(workspace.businessType)) redirect("/app");

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-2xl font-bold tracking-tight text-white">{t.app.sections[section]}</h1>
      <Card className="mt-6">
        <CardContent className="flex flex-col items-center gap-3 p-10 text-center">
          <span className="icon-tile size-14 rounded-2xl"><Hammer aria-hidden className="size-7" /></span>
          <p className="font-semibold text-white">{fill(t.app.comingIn, { phase: localDigits(SECTIONS[section].phase, lang) })}</p>
          <p className="max-w-md text-sm text-slate-400">{t.app.comingBody}</p>
        </CardContent>
      </Card>
    </div>
  );
}
