"use client";

import { useActionState, useState } from "react";
import { BriefcaseBusiness, Check, Loader2, ShoppingCart } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/i18n/client";
import { cn } from "@/lib/utils";
import { createWorkspaceAction, type OnboardingState } from "./actions";

export function OnboardingForm() {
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
        <legend className="mb-3 text-sm font-medium">{t.onboarding.mode}</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {modes.map(({ value, icon: Icon, title, body }) => (
            <label
              key={value}
              className={cn(
                "relative flex cursor-pointer flex-col gap-2 rounded-xl border-2 bg-card p-4 transition-colors",
                type === value ? "border-primary ring-2 ring-primary/15" : "border-border hover:border-primary/40",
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
              <span className="flex items-center gap-2 font-medium">
                <Icon aria-hidden className="size-5 text-primary" />
                {title}
              </span>
              <span className="text-sm text-muted-foreground">{body}</span>
              {type === value ? (
                <Check aria-hidden className="absolute right-3 top-3 size-5 rounded-full bg-primary p-0.5 text-primary-foreground" />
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
            {t.onboarding.businessNameBn} <span className="font-normal text-muted-foreground">({t.common.optional})</span>
          </Label>
          <Input id="name_bn" name="name_bn" lang="bn" maxLength={120} placeholder={t.onboarding.businessNameBnPlaceholder}
            defaultValue={state.values?.nameBn} />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="phone">
            {t.onboarding.phone} <span className="font-normal text-muted-foreground">({t.common.optional})</span>
          </Label>
          <Input id="phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="01XXXXXXXXX"
            defaultValue={state.values?.phone} aria-invalid={state.error === "phone"} />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="default_locale">{t.onboarding.defaultLanguage}</Label>
          <select id="default_locale" name="default_locale" defaultValue={state.values?.locale ?? lang}
            className="h-10 rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <option value="bn">বাংলা</option>
            <option value="en">English</option>
          </select>
        </div>
      </div>

      {state.error ? (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">
          {t.onboarding.errors[state.error]}
        </p>
      ) : null}

      <Button type="submit" size="lg" disabled={pending} className="sm:w-fit">
        {pending ? <Loader2 aria-hidden className="animate-spin" /> : null}
        {pending ? t.onboarding.creating : t.onboarding.create}
      </Button>
    </form>
  );
}
