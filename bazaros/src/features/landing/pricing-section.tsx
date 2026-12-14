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
      <div role="radiogroup" aria-label={t.landing.pricingTitle} className="inline-flex rounded-full bg-muted p-1 text-sm">
        {(["monthly", "yearly"] as const).map((b) => (
          <button
            key={b}
            type="button"
            role="radio"
            aria-checked={billing === b}
            onClick={() => setBilling(b)}
            className={cn("rounded-full px-4 py-1.5 font-medium transition-colors", billing === b ? "bg-background shadow-sm" : "text-muted-foreground")}
          >
            {t.landing[b]}
            {b === "yearly" ? <span className="ml-1.5 text-xs text-primary">{t.landing.yearlySave}</span> : null}
          </button>
        ))}
      </div>

      <div className="grid w-full gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {PLAN_KEYS.map((key) => {
          const plan = t.plans[key];
          const popular = key === POPULAR_PLAN;
          return (
            <div key={key} className={cn("relative flex flex-col rounded-2xl border bg-card p-6", popular && "border-primary shadow-lg ring-1 ring-primary")}>
              {popular ? <Badge className="absolute -top-3 left-6">{t.landing.mostPopular}</Badge> : null}
              <h3 className="text-lg font-semibold">{plan.name}</h3>
              <p className="mt-1 min-h-10 text-sm text-muted-foreground">{plan.blurb}</p>
              <p className="mt-4 flex items-baseline gap-1">
                <span className="text-3xl font-semibold tracking-tight" data-testid={`price-${key}`}>
                  {formatBDT(planPrice(key, billing), { lang, decimals: "auto" })}
                </span>
                <span className="text-sm text-muted-foreground">{billing === "monthly" ? t.common.perMonth : t.common.perYear}</span>
              </p>
              <ul className="mt-6 flex flex-1 flex-col gap-2 text-sm">
                {plan.features.map((f) => (
                  <li key={f} className="flex gap-2">
                    <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" />
                    {f}
                  </li>
                ))}
              </ul>
              <Button asChild className="mt-6" variant={popular ? "default" : "outline"}>
                <Link href="/signup">{key === "free" ? t.common.signup : t.landing.choosePlan}</Link>
              </Button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
