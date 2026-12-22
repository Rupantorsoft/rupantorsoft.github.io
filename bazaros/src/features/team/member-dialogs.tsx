"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Field, FormDialog } from "@/features/shared/form-dialog";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/format";
import type { ActionState } from "@/lib/action-state";
import type { BusinessType } from "@/lib/session";
import { cn } from "@/lib/utils";
import { addMemberAction, removeMemberAction, setMemberRoleAction } from "./actions";
import { ASSIGNABLE_ROLES, isAssignableRole, roleScreens, teamRoleLabel, type AssignableRole } from "./roles";
import type { TeamMember } from "./team-table";

export type TeamAction = (prev: ActionState, form: FormData) => Promise<ActionState>;

interface DialogProps {
  businessId: string;
  /** Adds the toast and connection-error handling around the Server Action. */
  wrap: (action: TeamAction) => TeamAction;
  trigger: (open: () => void) => React.ReactNode;
}

export function AddMemberDialog({ businessId, mode, wrap, trigger }: DialogProps & { mode: BusinessType }) {
  const { t } = useI18n();
  return (
    <FormDialog trigger={trigger} title={t.team.add} description={t.team.addBody} action={wrap(addMemberAction)} submitLabel={t.team.add} testId="team-add-dialog">
      <input type="hidden" name="business_id" value={businessId} />
      <EmailField />
      <RoleField mode={mode} />
    </FormDialog>
  );
}

export function EditRoleDialog({ businessId, mode, member, wrap, trigger }: DialogProps & { mode: BusinessType; member: TeamMember }) {
  const { t } = useI18n();
  return (
    <FormDialog trigger={trigger} title={t.team.edit} action={wrap(setMemberRoleAction)} submitLabel={t.ui.save} testId="team-edit-dialog">
      <input type="hidden" name="business_id" value={businessId} />
      <input type="hidden" name="member_id" value={member.id} />
      <Field label={t.team.email} htmlFor="team-edit-email">
        <Input id="team-edit-email" value={member.email} readOnly className="text-slate-400" />
      </Field>
      <RoleField mode={mode} initial={isAssignableRole(member.role) ? member.role : undefined} />
    </FormDialog>
  );
}

export function RemoveMemberDialog({ businessId, member, wrap, trigger }: DialogProps & { member: TeamMember }) {
  const { t } = useI18n();
  return (
    <FormDialog
      trigger={trigger}
      title={t.team.removeTitle}
      description={fill(member.pending ? t.team.removePendingBody : t.team.removeBody, { email: member.email })}
      action={wrap(removeMemberAction)}
      submitLabel={t.team.remove}
      destructive
      testId="team-remove-dialog"
    >
      <input type="hidden" name="business_id" value={businessId} />
      <input type="hidden" name="member_id" value={member.id} />
      {member.pending ? null : <p className="text-sm text-amber-200">{t.team.removeSync}</p>}
    </FormDialog>
  );
}

// Text, not type="email" / required: the browser's own messages ignore the app's language. The action answers instead.
function EmailField() {
  const { t } = useI18n();
  const [email, setEmail] = useState(""); // controlled, so it survives an error
  return (
    <Field label={t.team.email} htmlFor="team-email" hint={t.team.noEmailSent}>
      <Input id="team-email" name="email" inputMode="email" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={254}
        aria-required placeholder={t.team.emailPlaceholder} value={email} onChange={(e) => setEmail(e.target.value)} />
    </Field>
  );
}

function RoleField({ mode, initial = "manager" }: { mode: BusinessType; initial?: AssignableRole }) {
  const { t } = useI18n();
  const [role, setRole] = useState<AssignableRole>(initial);
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-semibold text-slate-200">{t.team.role}</legend>
      <div className="flex flex-col gap-2">
        {ASSIGNABLE_ROLES.map((r) => (
          <label
            key={r}
            className={cn(
              "relative cursor-pointer rounded-xl border px-4 py-3 transition has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand-400",
              role === r ? "border-brand-400 bg-brand-400/10" : "border-white/10 bg-white/[0.03] hover:border-brand-400/40",
            )}
          >
            <input type="radio" name="role" value={r} checked={role === r} onChange={() => setRole(r)} aria-label={teamRoleLabel(t, r)}
              aria-describedby={`team-role-${r}`} className="sr-only" />
            <span className="font-semibold text-white">{teamRoleLabel(t, r)}</span>
            <span id={`team-role-${r}`} className="mt-0.5 block text-xs leading-relaxed text-slate-400">
              {t.team.notes[r]} {roleScreens(t, mode, r)}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
