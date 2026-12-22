"use client";

import { SquarePen, Trash2 } from "lucide-react";
import { unstable_rethrow } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/format";
import type { ActionState } from "@/lib/action-state";
import type { BusinessType, MemberRole } from "@/lib/session";
import { AddMemberDialog, EditRoleDialog, RemoveMemberDialog, type TeamAction } from "./member-dialogs";
import { RoleHelp } from "./role-help";
import { teamRoleLabel } from "./roles";

export interface TeamMember {
  id: string;
  email: string;
  role: MemberRole;
  /** Added, but hasn't signed in with this email yet. */
  pending: boolean;
  isSelf: boolean;
}

const TH = "px-3 py-3 text-xs font-bold uppercase tracking-wide text-slate-800 sm:px-5";
const TD = "border-t border-slate-200 px-3 py-5 align-middle sm:px-5";
const ICON = "rounded p-2 text-slate-700 transition hover:bg-slate-100 hover:text-slate-950";

export function TeamTable({ businessId, mode, members, canEdit }: {
  businessId: string;
  mode: BusinessType;
  members: TeamMember[];
  canEdit: boolean;
}) {
  const { t } = useI18n();
  const { toast, showToast } = useToast();

  // The toast is raised here, not in the dialog: a removed member's row (and its dialog) is already gone by then.
  const withToast = (action: TeamAction, success: (form: FormData) => string): TeamAction => async (prev, form) => {
    let state: ActionState;
    try {
      state = await action(prev, form);
    } catch (error) {
      unstable_rethrow(error); // redirects (signed out, shop locked) are thrown too
      state = { error: t.team.failed };
    }
    if (state.ok) showToast(success(form));
    else if (state.error) showToast(state.error, "error");
    return state;
  };

  return (
    <>
      <div className="overflow-x-auto border border-slate-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-slate-50">
            <tr>
              <th scope="col" className={`${TH} text-left`}>{t.team.user}</th>
              <th scope="col" className={`${TH} text-left`}>
                <span className="inline-flex items-center gap-1.5">{t.team.role}<RoleHelp mode={mode} /></span>
              </th>
              <th scope="col" className={`${TH} text-right`}>{t.team.actions}</th>
            </tr>
          </thead>
          <tbody data-testid="team-rows">
            {members.map((m) => (
              <tr key={m.id}>
                <td className={TD}>
                  <span className="break-all text-brand-700">{m.email}</span>
                  {m.isSelf ? <span className="ml-2 whitespace-nowrap text-xs text-slate-500">({t.team.you})</span> : null}
                  {m.pending ? (
                    <span title={t.team.pendingHint} className="ml-2 inline-block whitespace-nowrap rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-900">
                      {t.team.pending}
                    </span>
                  ) : null}
                </td>
                <td className={`${TD} whitespace-nowrap text-slate-800`}>{teamRoleLabel(t, m.role)}</td>
                <td className={`${TD} whitespace-nowrap text-right text-slate-700`}>
                  {canEdit && m.role !== "owner" ? (
                    <span className="-my-2 -mr-2 inline-flex gap-1 align-middle">
                      <EditRoleDialog
                        businessId={businessId}
                        mode={mode}
                        member={m}
                        wrap={(action) => withToast(action, (form) =>
                          fill(t.team.updated, { email: m.email, role: teamRoleLabel(t, String(form.get("role")) as MemberRole) }))}
                        trigger={(open) => (
                          <button type="button" onClick={open} className={ICON} title={t.team.edit} aria-label={fill(t.team.editFor, { email: m.email })}>
                            <SquarePen aria-hidden className="size-5" />
                          </button>
                        )}
                      />
                      <RemoveMemberDialog
                        businessId={businessId}
                        member={m}
                        wrap={(action) => withToast(action, () => fill(t.team.removed, { email: m.email }))}
                        trigger={(open) => (
                          <button type="button" onClick={open} className={ICON} title={t.team.remove} aria-label={fill(t.team.removeFor, { email: m.email })}>
                            <Trash2 aria-hidden className="size-5" />
                          </button>
                        )}
                      />
                    </span>
                  ) : t.team.notEditable}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {canEdit && members.length === 1 ? <p className="mt-4 text-sm text-slate-500">{t.team.onlyYou}</p> : null}
      {canEdit ? (
        <div className="mt-8 flex justify-end">
          <AddMemberDialog
            businessId={businessId}
            mode={mode}
            wrap={(action) => withToast(action, (form) => fill(t.team.added, { email: String(form.get("email")).trim().toLowerCase() }))}
            trigger={(open) => (
              <Button type="button" onClick={open} className="rounded bg-brand-500 text-white shadow-md hover:bg-brand-600 hover:shadow-md">
                {t.team.add}
              </Button>
            )}
          />
        </div>
      ) : null}
      {toast}
    </>
  );
}
