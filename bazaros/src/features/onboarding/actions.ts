"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { BASE_PATH } from "@/lib/base-path";
import { ACTIVE_BUSINESS_COOKIE, getUser } from "@/lib/session";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export interface OnboardingState {
  error?: "name" | "phone" | "failed";
  values?: { name: string; nameBn: string; phone: string; type: string; locale: string };
}

export async function createWorkspaceAction(_prev: OnboardingState, form: FormData): Promise<OnboardingState> {
  const user = await getUser();
  if (!user) redirect("/login?next=/onboarding");

  const get = (k: string) => (typeof form.get(k) === "string" ? String(form.get(k)).trim() : "");
  const values = {
    name: get("name"),
    nameBn: get("name_bn"),
    phone: get("phone").replace(/[\s-]/g, ""),
    type: get("business_type"),
    locale: get("default_locale"),
  };
  const businessType = values.type === "service" ? "service" : "retail";
  const locale = values.locale === "en" ? "en" : "bn";

  if (values.name.length < 1 || values.name.length > 120 || values.nameBn.length > 120) return { error: "name", values };
  if (values.phone && !/^\+?[0-9]{6,15}$/.test(values.phone)) return { error: "phone", values };

  // One transaction in Postgres: business, owner membership, main branch, default accounts,
  // expense categories and the subscription: a trial for the first business, no plan yet for the others.
  const supabase = await getSupabaseServerClient();
  const { data, error } = await supabase.rpc("create_business_workspace", {
    p_name: values.name,
    p_business_type: businessType,
    p_name_bn: values.nameBn || undefined,
    p_phone: values.phone || undefined,
    p_default_locale: locale,
  });
  const created = data as { business_id?: string; trial?: boolean } | null;
  const businessId = created?.business_id;
  if (error || !businessId) {
    console.error("create_business_workspace failed", error?.code, error?.message);
    return { error: "failed", values };
  }

  (await cookies()).set(ACTIVE_BUSINESS_COOKIE, businessId, {
    path: BASE_PATH,
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
  });
  redirect(created?.trial === false ? "/app/settings/billing" : "/app");
}
