"use client";

import Link from "next/link";
import { useState } from "react";
import { Check } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/client";
import { formatBDT } from "@/lib/money";
import { cn } from "@/lib/utils";
import { PLAN_KEYS, planPrice, POPULAR_PLAN } from "./pricing";

export function PricingSection() {
  const { t, lang } = useI18n();
  const [billing, setBilling] = useState<"monthly" | "yearly">("monthly");

  return (
    <div className="flex flex-col items-center gap-8">
      <div role="radiogroup" aria-label={t.landing.pricingTitle} className="auth-seg w-fit grid-cols-[auto_auto] text-sm">
        {(["monthly", "yearly"] as const).map((b) => (
          <button
            key={b}
            type="button"
            role="radio"
            aria-checked={billing === b}
            onClick={() => setBilling(b)}
            aria-current={billing === b ? "page" : undefined}
            className="auth-seg-item"
          >
            {t.landing[b]}
            {b === "yearly" ? <span className="ml-1.5 text-xs text-brand-300">{t.landing.yearlySave}</span> : null}
          </button>
        ))}
      </div>

      <div className="grid w-full gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {PLAN_KEYS.map((key) => {
          // New shops start on a 14-day trial (create_business_workspace). Free is not something an owner can
          // choose, only an admin can set it, so the first card is the trial.
          const isTrial = key === "free";
          const plan = isTrial ? t.landing.trial : t.plans[key];
          const popular = key === POPULAR_PLAN;
          return (
            <div key={key} className={cn("glass-card relative flex flex-col", popular && "border-brand-400/60 bg-brand-400/[0.06] shadow-[0_30px_60px_-30px_rgba(34,205,240,0.5)]")}>
              {popular ? <Badge className="absolute -top-3 left-6 bg-brand-400 text-ink-950 ring-brand-400">{t.landing.mostPopular}</Badge> : null}
              <h3 className="font-display text-lg font-bold text-white">{plan.name}</h3>
              <p className="mt-1 min-h-10 text-sm text-slate-400">{plan.blurb}</p>
              <p className="mt-4 flex items-baseline gap-1">
                <span className="font-display text-3xl font-bold tracking-tight text-white" data-testid={`price-${key}`}>
                  {isTrial ? t.landing.trial.length : formatBDT(planPrice(key, billing), { lang, decimals: "auto" })}
                </span>
                <span className="text-sm text-slate-400">{isTrial ? t.landing.trial.price : billing === "monthly" ? t.common.perMonth : t.common.perYear}</span>
              </p>
              <ul className="mt-6 flex flex-1 flex-col gap-2.5 text-sm text-slate-300">
                {plan.features.map((f) => (
                  <li key={f} className="flex gap-2">
                    <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-brand-400" />
                    {f}
                  </li>
                ))}
              </ul>
              <Button asChild className="mt-6" variant={popular ? "default" : "outline"}>
                <Link href="/signup">{isTrial ? t.common.signup : t.landing.choosePlan}</Link>
              </Button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
