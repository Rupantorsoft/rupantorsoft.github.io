import type { Metadata } from "next";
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
    <>
      <h2 className="text-2xl font-bold text-white">{t.auth.signupTitle}</h2>
      <p className="mb-6 mt-1 text-slate-400">{t.auth.signupBody}</p>
      <AuthForm mode="signup" next={params.next ? safeNext(params.next) : undefined} />
    </>
  );
}
