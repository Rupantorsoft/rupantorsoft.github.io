"use client";

import { useActionState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/client";
import type { BusinessType } from "@/lib/session";
import { setBusinessTypeAction, type ModeState } from "./actions";

export function ModeSwitch({ businessId, current, canEdit }: { businessId: string; current: BusinessType; canEdit: boolean }) {
  const { t } = useI18n();
  const [state, formAction, pending] = useActionState<ModeState, FormData>(setBusinessTypeAction, {});
  const target: BusinessType = current === "retail" ? "service" : "retail";
  return (
    <form action={formAction} className="flex flex-col items-start gap-3">
      <input type="hidden" name="business_id" value={businessId} />
      <input type="hidden" name="business_type" value={target} />
      <Button type="submit" variant="outline" disabled={pending || !canEdit}>
        {pending ? <Loader2 aria-hidden className="animate-spin" /> : null}
        {target === "retail" ? t.app.settings.switchToRetail : t.app.settings.switchToService}
      </Button>
      {!canEdit ? <p className="text-sm text-muted-foreground">{t.app.settings.modeOwnerOnly}</p> : null}
      {state.status === "saved" ? <p role="status" className="text-sm text-primary">{t.app.settings.modeSaved}</p> : null}
      {state.status === "owner_only" ? <p role="alert" className="text-sm text-red-700">{t.app.settings.modeOwnerOnly}</p> : null}
      {state.status === "failed" ? <p role="alert" className="text-sm text-red-700">{t.auth.errors.unknown}</p> : null}
    </form>
  );
}
