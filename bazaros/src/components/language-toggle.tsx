"use client";

import { Languages } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { setLanguage } from "@/i18n/actions";
import { useI18n } from "@/i18n/client";

export function LanguageToggle({ className }: { className?: string }) {
  const { lang, t } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const next = lang === "bn" ? "en" : "bn";

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className={className}
      disabled={pending}
      aria-label={`${t.common.language}: ${t.common.switchTo}`}
      lang={next}
      onClick={() =>
        startTransition(async () => {
          await setLanguage(next);
          router.refresh();
        })
      }
    >
      <Languages aria-hidden />
      {t.common.switchTo}
    </Button>
  );
}
