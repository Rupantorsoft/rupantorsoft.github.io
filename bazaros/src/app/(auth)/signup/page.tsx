import type { Metadata } from "next";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AuthForm } from "@/features/auth/auth-form";
import { getI18n } from "@/i18n/server";
import { safeNext } from "@/lib/safe-next";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.auth.signupTitle };
}

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const [{ t }, params] = await Promise.all([getI18n(), searchParams]);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t.auth.signupTitle}</CardTitle>
        <CardDescription>{t.auth.signupBody}</CardDescription>
      </CardHeader>
      <CardContent>
        <AuthForm mode="signup" next={params.next ? safeNext(params.next) : undefined} />
      </CardContent>
    </Card>
  );
}
