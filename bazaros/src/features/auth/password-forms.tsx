"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Loader2, MailCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/format";
import { forgotPasswordAction, resetPasswordAction, type AuthFormState } from "./actions";
import type { AuthErrorKey } from "./errors";

function AuthError({ error }: { error?: AuthErrorKey }) {
  const { t } = useI18n();
  return error ? (
    <p role="alert" className="rounded-xl bg-rose-400/10 px-4 py-3 text-sm text-rose-200 ring-1 ring-inset ring-rose-400/25">{t.auth.errors[error]}</p>
  ) : null;
}

export function ForgotPasswordForm() {
  const { t } = useI18n();
  const [state, formAction, pending] = useActionState<AuthFormState, FormData>(forgotPasswordAction, {});
  if (state.checkEmail) {
    return (
      <div role="status" className="flex flex-col items-center gap-3 py-4 text-center">
        <span className="icon-tile size-14 rounded-2xl"><MailCheck aria-hidden className="size-7" /></span>
        <h2 className="text-xl font-bold text-white">{t.auth.checkEmailTitle}</h2>
        <p className="text-sm text-slate-400">{fill(t.auth.forgotSentBody, { email: state.email ?? "" })}</p>
      </div>
    );
  }
  return (
    <>
      <h2 className="text-2xl font-bold text-white">{t.auth.forgotTitle}</h2>
      <p className="mb-6 mt-1 text-slate-400">{t.auth.forgotBody}</p>
      <form action={formAction} className="flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <Label htmlFor="email">{t.common.email}</Label>
          <Input id="email" name="email" type="email" autoComplete="email" inputMode="email" required defaultValue={state.email} placeholder={t.auth.emailPlaceholder} />
        </div>
        <AuthError error={state.error} />
        <Button type="submit" size="lg" disabled={pending} className="w-full">
          {pending ? <Loader2 aria-hidden className="animate-spin" /> : null}
          {t.auth.forgotButton}
        </Button>
        <Link className="text-center text-sm font-semibold text-brand-300 hover:underline" href="/login">{t.auth.backToLogin}</Link>
      </form>
    </>
  );
}

export function ResetPasswordForm({ email }: { email: string }) {
  const { t } = useI18n();
  const [state, formAction, pending] = useActionState<AuthFormState, FormData>(resetPasswordAction, {});
  return (
    <form action={formAction} className="flex flex-col gap-5">
      {/* Tells password managers which login the new password belongs to. */}
      <input type="email" name="email" autoComplete="username" value={email} readOnly hidden />
      <div className="flex flex-col gap-2">
        <Label htmlFor="password">{t.auth.newPassword}</Label>
        <Input id="password" name="password" type="password" required minLength={8} autoComplete="new-password" aria-describedby="password-hint" />
        <p id="password-hint" className="text-xs text-slate-500">{t.auth.passwordHint}</p>
      </div>
      <AuthError error={state.error} />
      <Button type="submit" size="lg" disabled={pending} className="w-full">
        {pending ? <Loader2 aria-hidden className="animate-spin" /> : null}
        {t.auth.resetButton}
      </Button>
    </form>
  );
}
