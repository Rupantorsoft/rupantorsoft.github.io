import type { Metadata } from "next";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AuthForm } from "@/features/auth/auth-form";
import { getI18n } from "@/i18n/server";
import { safeNext } from "@/lib/safe-next";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.auth.loginTitle, robots: { index: false } };
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const [{ t }, params] = await Promise.all([getI18n(), searchParams]);
  const next = params.next ? safeNext(params.next) : undefined;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t.auth.loginTitle}</CardTitle>
        <CardDescription>{t.auth.loginBody}</CardDescription>
      </CardHeader>
      <CardContent>
        <AuthForm mode="login" next={next} initialError={params.error === "callback" ? "callback" : undefined} />
      </CardContent>
    </Card>
  );
}
