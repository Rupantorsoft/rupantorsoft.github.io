"use client";

import { useActionState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/i18n/client";
import { initialActionState } from "@/lib/action-state";
import { renameBusinessAction } from "./actions";

/** Settings → Business name. For owners; the database refuses anyone else. */
export function BusinessNameForm({ businessId, name, nameBn }: { businessId: string; name: string; nameBn: string | null }) {
  const { t } = useI18n();
  const [state, formAction, pending] = useActionState(renameBusinessAction, initialActionState);
  return (
    // onReset: React resets a form after its action, also after an error; keep what the user typed.
    <form action={formAction} onReset={(e) => e.preventDefault()} className="flex flex-col gap-4" data-testid="business-name-form">
      <input type="hidden" name="business_id" value={businessId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor="business-name">{t.onboarding.businessName}</Label>
          <Input id="business-name" name="name" required maxLength={120} defaultValue={name} />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="business-name-bn">
            {t.onboarding.businessNameBn} <span className="font-normal text-slate-400">({t.common.optional})</span>
          </Label>
          <Input id="business-name-bn" name="name_bn" lang="bn" maxLength={120} defaultValue={nameBn ?? ""} />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? <Loader2 aria-hidden className="animate-spin" /> : null}
          {pending ? t.ui.saving : t.app.settings.nameSave}
        </Button>
        {state.ok && !pending ? <p role="status" className="text-sm text-emerald-300">{t.app.settings.nameSaved}</p> : null}
        {state.error && !pending ? <p role="alert" className="text-sm text-rose-300">{state.error}</p> : null}
      </div>
    </form>
  );
}
