"use client";

import { useActionState, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useI18n } from "@/i18n/client";
import { initialActionState, type ActionState } from "@/lib/action-state";

/**
 * A button that opens a dialog with a form bound to a Server Action. Closes itself on success
 * (the action revalidates the page). Errors from the RPC are shown in the user's language.
 */
export function FormDialog({
  trigger,
  title,
  description,
  action,
  submitLabel,
  children,
  wide = false,
  destructive = false,
  onSuccess,
  testId,
}: {
  trigger: (open: () => void) => React.ReactNode;
  title: string;
  description?: string;
  action: (prev: ActionState, form: FormData) => Promise<ActionState>;
  submitLabel: string;
  children: React.ReactNode;
  wide?: boolean;
  /** Red submit button, for removing things. */
  destructive?: boolean;
  onSuccess?: (state: ActionState) => void;
  testId?: string;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState(action, initialActionState);
  const [handled, setHandled] = useState<number | undefined>(undefined);
  // Close once per successful submit (adjust-state-in-render pattern, no effect needed for the state part).
  if (state.ok && state.at !== handled) {
    setHandled(state.at);
    setOpen(false);
  }
  useEffect(() => {
    if (state.ok && state.at) onSuccess?.(state);
  }, [state.at]); // eslint-disable-line react-hooks/exhaustive-deps -- fire once per success

  return (
    <>
      {trigger(() => setOpen(true))}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className={wide ? "max-w-3xl" : undefined} data-testid={testId}>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className={description ? undefined : "sr-only"}>{description ?? title}</DialogDescription>
          {/* key: a fresh form (cleared fields) every time the dialog opens */}
          {/* onReset: React resets a form after its action, also after an error. That would silently put a changed
              select or radio back to its first value, so keep what the user chose. */}
          <form key={String(open) + (handled ?? "")} action={formAction} onReset={(e) => e.preventDefault()} className="mt-5 flex flex-col gap-4">
            {children}
            {state.error && !state.ok ? (
              <p role="alert" className="rounded-xl bg-rose-400/10 px-4 py-3 text-sm text-rose-200 ring-1 ring-inset ring-rose-400/25">{state.error}</p>
            ) : null}
            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="ghost" onClick={() => setOpen(false)}>{t.ui.cancel}</Button>
              <Button type="submit" variant={destructive ? "destructive" : "default"} disabled={pending}>
                {pending ? <Loader2 aria-hidden className="animate-spin" /> : null}
                {pending ? t.ui.saving : submitLabel}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function Field({ label, htmlFor, hint, children, optional }: { label: string; htmlFor: string; hint?: string; children: React.ReactNode; optional?: boolean }) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={htmlFor} className="text-sm font-semibold text-slate-200">
        {label} {optional ? <span className="font-normal text-slate-500">({t.ui.optional})</span> : null}
      </label>
      {children}
      {hint ? <p className="text-xs text-slate-500">{hint}</p> : null}
    </div>
  );
}
