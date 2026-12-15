"use client";

import { Languages } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { setLanguage } from "@/i18n/actions";
import { useI18n } from "@/i18n/client";

/** compact: icon only on small screens (the workspace header), label from sm up. */
export function LanguageToggle({ className, compact = false }: { className?: string; compact?: boolean }) {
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
      {compact ? <span className="hidden sm:inline">{t.common.switchTo}</span> : t.common.switchTo}
    </Button>
  );
}
