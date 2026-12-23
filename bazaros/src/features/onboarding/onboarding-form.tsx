"use client";

import { useActionState, useState } from "react";
import { BriefcaseBusiness, Check, Loader2, ShoppingCart } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/i18n/client";
import { cn } from "@/lib/utils";
import { createWorkspaceAction, type OnboardingState } from "./actions";

export function OnboardingForm({ submitLabel }: { submitLabel: string }) {
  const { t, lang } = useI18n();
  const [state, formAction, pending] = useActionState<OnboardingState, FormData>(createWorkspaceAction, {});
  const [type, setType] = useState(state.values?.type === "service" ? "service" : "retail");

  const modes = [
    { value: "retail", icon: ShoppingCart, title: t.landing.retailTitle, body: t.landing.retailBody },
    { value: "service", icon: BriefcaseBusiness, title: t.landing.serviceTitle, body: t.landing.serviceBody },
  ] as const;

  return (
    <form action={formAction} className="flex flex-col gap-6">
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-3 text-sm font-semibold text-slate-200">{t.onboarding.mode}</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {modes.map(({ value, icon: Icon, title, body }) => (
            <label
              key={value}
              className={cn(
                "relative flex cursor-pointer flex-col gap-2 rounded-2xl border p-5 transition",
                type === value
                  ? "border-brand-400 bg-brand-400/10 shadow-[0_20px_40px_-24px_rgba(34,205,240,0.6)]"
                  : "border-white/10 bg-white/[0.03] hover:border-brand-400/40",
              )}
            >
              <input
                type="radio"
                name="business_type"
                value={value}
                checked={type === value}
                onChange={() => setType(value)}
                className="sr-only"
              />
              <span className="flex items-center gap-3 font-semibold text-white">
                <span className="icon-tile size-9 rounded-lg"><Icon aria-hidden className="size-4.5" /></span>
                {title}
              </span>
              <span className="text-sm leading-relaxed text-slate-400">{body}</span>
              {type === value ? (
                <Check aria-hidden className="absolute right-4 top-4 size-5 rounded-full bg-brand-400 p-0.5 text-ink-950" strokeWidth={3} />
              ) : null}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor="name">{t.onboarding.businessName}</Label>
          <Input id="name" name="name" required maxLength={120} placeholder={t.onboarding.businessNamePlaceholder}
            defaultValue={state.values?.name} aria-invalid={state.error === "name"} />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="name_bn">
            {t.onboarding.businessNameBn} <span className="font-normal text-slate-500">({t.common.optional})</span>
          </Label>
          <Input id="name_bn" name="name_bn" lang="bn" maxLength={120} placeholder={t.onboarding.businessNameBnPlaceholder}
            defaultValue={state.values?.nameBn} />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="phone">
            {t.onboarding.phone} <span className="font-normal text-slate-500">({t.common.optional})</span>
          </Label>
          <Input id="phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="01XXXXXXXXX"
            defaultValue={state.values?.phone} aria-invalid={state.error === "phone"} />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="default_locale">{t.onboarding.defaultLanguage}</Label>
          <select id="default_locale" name="default_locale" defaultValue={state.values?.locale ?? lang}
            className="h-12 rounded-xl border border-white/10 bg-ink-900 px-4 text-[15px] text-white focus:border-brand-400 focus:outline-none">
            <option value="bn">বাংলা</option>
            <option value="en">English</option>
          </select>
        </div>
      </div>

      {state.error ? (
        <p role="alert" className="rounded-xl bg-rose-400/10 px-4 py-3 text-sm text-rose-200 ring-1 ring-inset ring-rose-400/25">
          {t.onboarding.errors[state.error]}
        </p>
      ) : null}

      <Button type="submit" size="lg" disabled={pending} className="sm:w-fit">
        {pending ? <Loader2 aria-hidden className="animate-spin" /> : null}
        {pending ? t.onboarding.creating : submitLabel}
      </Button>
    </form>
  );
}
