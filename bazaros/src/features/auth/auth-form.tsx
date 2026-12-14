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
        <MailCheck aria-hidden className="size-10 text-primary" />
        <h2 className="text-lg font-semibold">{t.auth.checkEmailTitle}</h2>
        <p className="text-sm text-muted-foreground">{fill(t.auth.checkEmailBody, { email: state.email ?? "" })}</p>
      </div>
    );
  }

  const nextQuery = next ? `?next=${encodeURIComponent(next)}` : "";
  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate={false}>
      {next ? <input type="hidden" name="next" value={next} /> : null}
      {mode === "signup" ? (
        <div className="flex flex-col gap-2">
          <Label htmlFor="full_name">{t.auth.fullName}</Label>
          <Input id="full_name" name="full_name" autoComplete="name" required maxLength={80} />
        </div>
      ) : null}
      <div className="flex flex-col gap-2">
        <Label htmlFor="email">{t.common.email}</Label>
        <Input id="email" name="email" type="email" autoComplete="email" inputMode="email" required defaultValue={state.email} />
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
          <p id="password-hint" className="text-xs text-muted-foreground">{t.auth.passwordHint}</p>
        ) : null}
      </div>

      {state.error ? (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">
          {t.auth.errors[state.error]}
        </p>
      ) : null}

      <Button type="submit" size="lg" disabled={pending}>
        {pending ? <Loader2 aria-hidden className="animate-spin" /> : null}
        {mode === "login" ? t.auth.loginButton : t.auth.signupButton}
      </Button>

      <p className="text-center text-sm text-muted-foreground">
        {mode === "login" ? t.auth.noAccount : t.auth.haveAccount}{" "}
        <Link className="font-medium text-primary hover:underline" href={`/${mode === "login" ? "signup" : "login"}${nextQuery}`}>
          {mode === "login" ? t.common.signup : t.common.login}
        </Link>
      </p>
    </form>
  );
}
