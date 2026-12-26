"use server";

import { redirect } from "next/navigation";
import { authCallbackUrl } from "@/lib/config";
import { safeNext } from "@/lib/safe-next";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { authErrorKey, type AuthErrorKey } from "./errors";

export interface AuthFormState {
  error?: AuthErrorKey;
  /** Echoed back so the form keeps the value after an error. */
  email?: string;
  /** Sign-up needs email confirmation (production setting). */
  checkEmail?: boolean;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function field(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value.trim() : "";
}

export async function loginAction(_prev: AuthFormState, form: FormData): Promise<AuthFormState> {
  const email = field(form, "email").toLowerCase();
  const password = String(form.get("password") ?? "");
  if (!EMAIL.test(email) || !password) return { error: "invalid_input", email };

  const supabase = await getSupabaseServerClient({ own: true });
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: authErrorKey(error.code), email };

  redirect(safeNext(field(form, "next")));
}

export async function signupAction(_prev: AuthFormState, form: FormData): Promise<AuthFormState> {
  const email = field(form, "email").toLowerCase();
  const password = String(form.get("password") ?? "");
  const fullName = field(form, "full_name");
  if (!EMAIL.test(email) || !fullName) return { error: "invalid_input", email };
  if (password.length < 8) return { error: "weak_password", email };

  const supabase = await getSupabaseServerClient({ own: true });
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: authCallbackUrl("/onboarding"), data: { full_name: fullName } },
  });
  if (error) return { error: authErrorKey(error.code), email };

  // With email confirmation on (production), there is no session yet: ask the user to check their inbox.
  // (Supabase answers the same way for an already-registered email, so this never reveals who has an account.)
  if (!data.session) return { checkEmail: true, email };
  redirect("/onboarding");
}

/** Emails a reset link. The answer is the same whether or not the email has an account. */
export async function forgotPasswordAction(_prev: AuthFormState, form: FormData): Promise<AuthFormState> {
  const email = field(form, "email").toLowerCase();
  if (!EMAIL.test(email)) return { error: "invalid_input", email };
  const supabase = await getSupabaseServerClient({ own: true });
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: authCallbackUrl("/reset-password") });
  if (error) return { error: authErrorKey(error.code), email };
  return { checkEmail: true, email };
}

/** Sets the new password. The emailed link has already signed the user in (/auth/callback). */
export async function resetPasswordAction(_prev: AuthFormState, form: FormData): Promise<AuthFormState> {
  const password = String(form.get("password") ?? "");
  if (password.length < 8) return { error: "weak_password" };
  const supabase = await getSupabaseServerClient({ own: true });
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { error: error.name === "AuthSessionMissingError" ? "callback" : authErrorKey(error.code) };
  redirect("/app");
}

export async function signOutAction(): Promise<void> {
  const supabase = await getSupabaseServerClient();
  // This device only. The default ("global") would log the owner out of every counter and phone, and out of the
  // other Rupantorsoft apps, which share the same logins.
  await supabase.auth.signOut({ scope: "local" });
  // With the shared login, src/proxy.ts sends this on to /auth/login.
  redirect("/login");
}
