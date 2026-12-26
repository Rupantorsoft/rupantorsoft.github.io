"use client";

import { Loader2, MailCheck } from "lucide-react";
import Link from "next/link";
import { useActionState, useEffect } from "react";
import { forgotAction, googleAction, loginAction, resetAction, signupAction, type FormState } from "./actions";
import { ERRORS, type ErrorKey } from "./errors";

const FORMS = {
  login: { action: loginAction, button: "লগইন" },
  signup: { action: signupAction, button: "অ্যাকাউন্ট খুলুন" },
  forgot: { action: forgotAction, button: "রিসেট লিংক পাঠান" },
  reset: { action: resetAction, button: "পাসওয়ার্ড বদলান" },
} as const;

export type Mode = keyof typeof FORMS;

export function AuthForm({ mode, next, error }: { mode: Mode; next?: string; error?: ErrorKey }) {
  const [state, action, pending] = useActionState<FormState, FormData>(FORMS[mode].action, { error });
  const busy = pending || Boolean(state.go);

  useEffect(() => {
    if (state.go) location.replace(state.go);
  }, [state.go]);

  // Whoever gets here is signed out: BazarOS must not open the last person's counter from its offline copy.
  // Sales waiting to sync are kept elsewhere and stay.
  useEffect(() => {
    if (mode !== "login") return;
    navigator.serviceWorker
      ?.getRegistration("/saas/bazaros/")
      .then((registration) => registration?.active?.postMessage({ type: "clear-pages" }))
      .catch(() => {});
  }, [mode]);

  if (state.sent) {
    return (
      <div role="status" className="flex flex-col items-center gap-3 py-4 text-center">
        <span className="icon-tile size-14 rounded-2xl">
          <MailCheck aria-hidden className="size-7" />
        </span>
        <h2 className="text-xl font-bold">ইমেইল দেখুন</h2>
        <p className="text-sm text-slate-400">
          <span className="text-slate-200">{state.email}</span> ঠিকানায় অ্যাকাউন্ট {mode === "signup" ? "খোলা গেলে" : "থাকলে"} একটি লিংক পৌঁছাবে। লিংকটি এই ব্রাউজারেই খুলুন।
        </p>
      </div>
    );
  }

  return (
    <>
      <form action={action} className="flex flex-col gap-5">
        {next && <input type="hidden" name="next" value={next} />}
        {mode === "signup" && (
          <label className="field">
            আপনার নাম
            <input name="full_name" autoComplete="name" required maxLength={80} defaultValue={state.name} />
          </label>
        )}
        {mode !== "reset" && (
          <label className="field">
            ইমেইল
            <input name="email" type="email" autoComplete="email" required defaultValue={state.email} placeholder="you@example.com" />
          </label>
        )}
        {mode !== "forgot" && (
          <label className="field">
            {mode === "reset" ? "নতুন পাসওয়ার্ড" : "পাসওয়ার্ড"}
            <input
              name="password"
              type="password"
              required
              minLength={mode === "login" ? undefined : 8}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              aria-describedby={mode === "login" ? undefined : "password-hint"}
            />
          </label>
        )}
        {(mode === "signup" || mode === "reset") && (
          <p id="password-hint" className="-mt-3 text-xs text-slate-400">
            অন্তত ৮ অক্ষর
          </p>
        )}
        {mode === "login" && (
          <Link href="/auth/forgot" className="-mt-2 self-end text-sm text-brand-300 hover:underline">
            পাসওয়ার্ড ভুলে গেছেন?
          </Link>
        )}
        {state.error && (
          <p role="alert" className="rounded-xl bg-rose-400/10 px-4 py-3 text-sm text-rose-200 ring-1 ring-inset ring-rose-400/25">
            {ERRORS[state.error]}
          </p>
        )}
        <button type="submit" disabled={busy} className="btn btn-primary">
          {busy && <Loader2 aria-hidden className="size-4 animate-spin" />}
          {FORMS[mode].button}
        </button>
      </form>

      {(mode === "login" || mode === "signup") && (
        <form action={googleAction} className="mt-5">
          {next && <input type="hidden" name="next" value={next} />}
          <p className="mb-5 flex items-center gap-3 text-xs text-slate-400 before:h-px before:flex-1 before:bg-white/10 after:h-px after:flex-1 after:bg-white/10">
            অথবা
          </p>
          <button type="submit" className="btn btn-ghost">
            <GoogleIcon />
            Google দিয়ে চালিয়ে যান
          </button>
        </form>
      )}
    </>
  );
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" aria-hidden>
      <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.5 5.5 0 0 1-2.4 3.6v3h3.9c2.2-2.1 3.5-5.2 3.5-8.8z" />
      <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24z" />
      <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6h-4a12 12 0 0 0 0 10.8l4-3.1z" />
      <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9z" />
    </svg>
  );
}
