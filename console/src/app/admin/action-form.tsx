"use client";

import { startTransition, useActionState, useState } from "react";

export interface ActionResult {
  error?: string;
  done?: string;
}

/**
 * A form that says what came of it. What was typed stays when it fails: React would empty a form
 * with a plain `action`. With `confirm`, the button asks once more before it does anything.
 */
export function ActionForm({ action, submit, confirm, clear, className = "", buttonClass = "btn btn-primary sm:w-auto", children }: {
  action: (form: FormData) => Promise<ActionResult>;
  submit: string;
  confirm?: string;
  /** Empty the form when it worked. */
  clear?: boolean;
  className?: string;
  buttonClass?: string;
  children?: React.ReactNode;
}) {
  const [asking, setAsking] = useState(false);
  const [state, dispatch, pending] = useActionState(async (_prev: ActionResult, form: HTMLFormElement): Promise<ActionResult> => {
    try {
      const result = await action(new FormData(form));
      if (result.done && clear) form.reset();
      return result;
    } catch (error) {
      console.error(error);
      return { error: "সংযোগ কেটে গেছে। কাজটি হয়েছে কি না দেখে নিয়ে তবেই আবার চেষ্টা করুন।" };
    }
  }, {});
  return (
    <form
      className={className}
      onSubmit={(event) => {
        event.preventDefault();
        if (confirm && !asking) return setAsking(true);
        setAsking(false);
        const form = event.currentTarget;
        startTransition(() => dispatch(form));
      }}
    >
      {children}
      <div className="flex flex-wrap items-center gap-3">
        {asking ? (
          <>
            <span className="text-sm text-slate-200">{confirm}</span>
            <button type="submit" className="btn-small text-rose-300">হ্যাঁ, করুন</button>
            <button type="button" onClick={() => setAsking(false)} className="btn-small">না</button>
          </>
        ) : (
          <button type="submit" disabled={pending} aria-busy={pending} className={buttonClass}>{submit}</button>
        )}
      </div>
      {state.error && <p role="alert" className="notice-error">{state.error}</p>}
      {state.done && <p role="status" className="text-sm text-emerald-300">{state.done}</p>}
    </form>
  );
}
