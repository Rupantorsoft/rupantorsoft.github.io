import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ResetPasswordForm } from "@/features/auth/password-forms";
import { getI18n } from "@/i18n/server";
import { getUser } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.auth.resetTitle, robots: { index: false } };
}

/** Where the emailed link ends up, already signed in by /auth/callback. */
export default async function ResetPasswordPage() {
  const [{ t }, user] = await Promise.all([getI18n(), getUser()]);
  if (!user) redirect("/login?error=callback");
  return (
    <>
      <h2 className="text-2xl font-bold text-white">{t.auth.resetTitle}</h2>
      <p className="mb-6 mt-1 text-slate-400">{t.auth.resetBody}</p>
      <ResetPasswordForm email={user.email ?? ""} />
    </>
  );
}
