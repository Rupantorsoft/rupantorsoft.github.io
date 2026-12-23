"use server";

import { redirect } from "next/navigation";
import { HOME, isOurs, safeNext } from "@/lib/auth/safe-next";
import { getSupabase } from "@/lib/auth/session";
import { callbackUrl } from "@/lib/config";
import { errorKey, type ErrorKey } from "./errors";

export interface FormState {
  error?: ErrorKey;
  /** Echoed back so the form keeps the values after an error. */
  email?: string;
  name?: string;
  /** An email is on its way. */
  sent?: boolean;
  /** Signed in: the browser loads this address itself. */
  go?: string;
}

/** After redirect() to a page another app serves, Next.js would show our own 404 page instead. */
function enter(next: string): FormState {
  if (isOurs(next)) redirect(next);
  return { go: next };
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
const password = (form: FormData) => String(form.get("password") ?? "");

export async function loginAction(_prev: FormState, form: FormData): Promise<FormState> {
  const email = text(form, "email").toLowerCase();
  if (!EMAIL.test(email) || !password(form)) return { error: "invalid_input", email };
  const supabase = await getSupabase();
  const { error } = await supabase.auth.signInWithPassword({ email, password: password(form) });
  if (error) return { error: errorKey(error), email };
  return enter(safeNext(text(form, "next")));
}

export async function signupAction(_prev: FormState, form: FormData): Promise<FormState> {
  const email = text(form, "email").toLowerCase();
  const name = text(form, "full_name").slice(0, 80);
  if (!EMAIL.test(email) || !name) return { error: "invalid_input", email, name };
  if (password(form).length < 8) return { error: "weak_password", email, name };
  const next = safeNext(text(form, "next"));
  const supabase = await getSupabase();
  const { data, error } = await supabase.auth.signUp({
    email,
    password: password(form),
    options: { emailRedirectTo: callbackUrl(next), data: { full_name: name } },
  });
  if (error) return { error: errorKey(error), email, name };
  // Supabase answers the same way for an email that already has an account, so this reveals nothing.
  if (!data.session) return { sent: true, email };
  return enter(next);
}

/** Emails a reset link. The answer is the same whether or not the email has an account. */
export async function forgotAction(_prev: FormState, form: FormData): Promise<FormState> {
  const email = text(form, "email").toLowerCase();
  if (!EMAIL.test(email)) return { error: "invalid_input", email };
  const supabase = await getSupabase();
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: callbackUrl("/auth/reset") });
  if (error) return { error: errorKey(error), email };
  return { sent: true, email };
}

/** Sets the new password. The emailed link has already signed the person in. */
export async function resetAction(_prev: FormState, form: FormData): Promise<FormState> {
  if (password(form).length < 8) return { error: "weak_password" };
  const supabase = await getSupabase();
  const { error } = await supabase.auth.updateUser({ password: password(form) });
  if (error) return { error: errorKey(error) };
  // Whoever knew the old password is logged out everywhere else.
  await supabase.auth.signOut({ scope: "others" });
  redirect(HOME);
}

export async function googleAction(form: FormData): Promise<void> {
  const supabase = await getSupabase();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: callbackUrl(safeNext(text(form, "next"))) },
  });
  if (error || !data.url) redirect("/auth/login?error=unknown");
  redirect(data.url);
}
