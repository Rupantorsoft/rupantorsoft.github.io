"use client";

import { useActionState } from "react";
import type { AppSlug } from "@/lib/auth/claims";
import { APP_INFO } from "@/lib/console/apps";
import { entitlementAction, staffAction, type ToggleState } from "./actions";

const KINDS = {
  entitlement: { action: entitlementAction, on: "চালু করুন", off: "বন্ধ করুন" },
  staff: { action: staffAction, on: "অ্যাডমিন করুন", off: "অ্যাডমিন থেকে সরান" },
} as const;

/** One product for one organization or person, with its state and the button that changes it. */
export function Toggle({ kind, id, who, app, active, status }: { kind: keyof typeof KINDS; id: string; who: string; app: AppSlug; active: boolean; status: string }) {
  const { action, on, off } = KINDS[kind];
  const [state, submit, pending] = useActionState<ToggleState, FormData>(action, {});
  const { name } = APP_INFO[app];
  const label = active ? off : on;
  return (
    <form action={submit} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="app" value={app} />
      <input type="hidden" name="on" value={String(!active)} />
      <span className="text-sm">
        <span className="font-semibold text-white">{name}</span>
        <span className="text-slate-400"> · {status}</span>
      </span>
      <button type="submit" disabled={pending} aria-label={`${who}: ${name} ${label}`} className={`btn-small ${active ? "text-rose-300" : "text-brand-300"}`}>
        {label}
      </button>
      {state.error && <p role="alert" className="notice-error w-full">{state.error}</p>}
    </form>
  );
}

/** Whether an organization has an app. One it never started can be kept off in advance. */
export function EntitlementToggle({ org, app, active }: { org: { id: string; name: string }; app: AppSlug; active: boolean | undefined }) {
  return <Toggle kind="entitlement" id={org.id} who={org.name} app={app} active={active !== false} status={active === undefined ? "শুরু করেনি" : active ? "চালু" : "বন্ধ"} />;
}
