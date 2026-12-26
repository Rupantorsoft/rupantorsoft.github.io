"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Loader2, MailCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/format";
import { loginAction, signupAction, type AuthFormState } from "./actions";

export function AuthForm({ mode, next, initialError }: { mode: "login" | "signup"; next?: string; initialError?: AuthFormState["error"] }) {
  const { t } = useI18n();
  const [state, formAction, pending] = useActionState<AuthFormState, FormData>(
    mode === "login" ? loginAction : signupAction,
    { error: initialError },
  );

  if (state.checkEmail) {
    return (
      <div role="status" className="flex flex-col items-center gap-3 py-4 text-center">
        <span className="icon-tile size-14 rounded-2xl"><MailCheck aria-hidden className="size-7" /></span>
        <h2 className="text-xl font-bold text-white">{t.auth.checkEmailTitle}</h2>
        <p className="text-sm text-slate-400">{fill(t.auth.checkEmailBody, { email: state.email ?? "" })}</p>
      </div>
    );
  }

  const nextQuery = next ? `?next=${encodeURIComponent(next)}` : "";
  return (
    <form action={formAction} className="flex flex-col gap-5">
      {next ? <input type="hidden" name="next" value={next} /> : null}
      {mode === "signup" ? (
        <div className="flex flex-col gap-2">
          <Label htmlFor="full_name">{t.auth.fullName}</Label>
          <Input id="full_name" name="full_name" autoComplete="name" required maxLength={80} />
        </div>
      ) : null}
      <div className="flex flex-col gap-2">
        <Label htmlFor="email">{t.common.email}</Label>
        <Input id="email" name="email" type="email" autoComplete="email" inputMode="email" required defaultValue={state.email} placeholder={t.auth.emailPlaceholder} />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="password">{t.common.password}</Label>
        <Input
          id="password"
          name="password"
          type="password"
          required
          minLength={mode === "signup" ? 8 : undefined}
          autoComplete={mode === "signup" ? "new-password" : "current-password"}
          aria-describedby={mode === "signup" ? "password-hint" : undefined}
        />
        {mode === "signup" ? (
          <p id="password-hint" className="text-xs text-slate-400">{t.auth.passwordHint}</p>
        ) : (
          <Link href="/forgot-password" className="w-fit text-sm text-brand-300 hover:underline">{t.auth.forgot}</Link>
        )}
      </div>

      {state.error ? (
        <p role="alert" className="rounded-xl bg-rose-400/10 px-4 py-3 text-sm text-rose-200 ring-1 ring-inset ring-rose-400/25">
          {t.auth.errors[state.error]}
        </p>
      ) : null}

      <Button type="submit" size="lg" disabled={pending} className="w-full">
        {pending ? <Loader2 aria-hidden className="animate-spin" /> : null}
        {mode === "login" ? t.auth.loginButton : t.auth.signupButton}
      </Button>

      <p className="text-center text-sm text-slate-400">
        {mode === "login" ? t.auth.noAccount : t.auth.haveAccount}{" "}
        <Link className="font-semibold text-brand-300 hover:underline" href={`/${mode === "login" ? "signup" : "login"}${nextQuery}`}>
          {mode === "login" ? t.auth.signupTab : t.auth.loginTab}
        </Link>
      </p>
    </form>
  );
}
