import type { Metadata } from "next";
import { AuthForm } from "@/features/auth/auth-form";
import { ClearOfflinePages } from "@/features/pwa/service-worker";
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
    <>
      <ClearOfflinePages />
      <h2 className="text-2xl font-bold text-white">{t.auth.loginTitle}</h2>
      <p className="mb-6 mt-1 text-slate-400">{t.auth.loginBody}</p>
      <AuthForm mode="login" next={next} initialError={params.error === "callback" ? "callback" : undefined} />
    </>
  );
}
