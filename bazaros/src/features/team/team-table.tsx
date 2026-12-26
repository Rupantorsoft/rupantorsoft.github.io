"use client";

import { SquarePen, Trash2 } from "lucide-react";
import { unstable_rethrow } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { Table, Td, Th } from "@/features/shared/page-header";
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

const CELL = "px-3 py-4 sm:px-5";
const ICON = "rounded-full p-2 text-slate-400 transition hover:bg-white/10 hover:text-white";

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
      <Table>
        <thead className="bg-white/[0.03]">
          <tr>
            <Th className="px-3 sm:px-5">{t.team.user}</Th>
            <Th className="px-3 sm:px-5">
              <span className="inline-flex items-center gap-1.5">{t.team.role}<RoleHelp mode={mode} /></span>
            </Th>
            <Th align="right" className="px-3 sm:px-5">{t.team.actions}</Th>
          </tr>
        </thead>
        <tbody data-testid="team-rows">
          {members.map((m) => (
            <tr key={m.id}>
              <Td className={CELL}>
                <span className="break-all text-brand-300">{m.email}</span>
                {m.isSelf ? <span className="ml-2 whitespace-nowrap text-xs text-slate-400">({t.team.you})</span> : null}
                {m.pending ? (
                  <Badge variant="warning" title={t.team.pendingHint} className="ml-2">{t.team.pending}</Badge>
                ) : null}
              </Td>
              <Td className={`${CELL} whitespace-nowrap text-slate-200`}>{teamRoleLabel(t, m.role)}</Td>
              <Td align="right" className={`${CELL} whitespace-nowrap text-slate-400`}>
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
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
      {canEdit && members.length === 1 ? <p className="mt-4 text-sm text-slate-400">{t.team.onlyYou}</p> : null}
      {canEdit ? (
        <div className="mt-6 flex justify-end">
          <AddMemberDialog
            businessId={businessId}
            mode={mode}
            wrap={(action) => withToast(action, (form) => fill(t.team.added, { email: String(form.get("email")).trim().toLowerCase() }))}
            trigger={(open) => (
              <Button type="button" onClick={open}>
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
