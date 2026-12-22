"use server";

import { revalidatePath } from "next/cache";
import { getI18n } from "@/i18n/server";
import { formString, type ActionState } from "@/lib/action-state";
import { canManageTeam } from "@/lib/permissions";
import { rpcErrorMessage } from "@/lib/rpc-error";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { requireSection } from "@/features/workspace/guard";
import { isAssignableRole, normalizeEmail } from "./roles";

/**
 * The signed-in user's active shop, if they may manage its team. The form's business_id is never trusted to
 * pick a shop: it only catches a page left open while another tab switched shops. The RPCs check it all again.
 */
async function teamContext(form: FormData) {
  const [{ t }, { workspace }] = await Promise.all([getI18n(), requireSection("settings")]);
  const error = !canManageTeam(workspace.role)
    ? t.errors.not_authorized
    : formString(form, "business_id") !== workspace.businessId
      ? t.team.shopChanged
      : null;
  return { t, businessId: workspace.businessId, error };
}

function saved(): ActionState {
  revalidatePath("/app/settings");
  return { ok: true, at: Date.now() };
}

export async function addMemberAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const { t, businessId, error: denied } = await teamContext(form);
  if (denied) return { error: denied };
  const email = normalizeEmail(formString(form, "email"));
  if (!email) return { error: t.team.invalidEmail };
  const role = formString(form, "role");
  if (!isAssignableRole(role)) return { error: t.team.chooseRole };

  const supabase = await getSupabaseServerClient();
  const { error } = await supabase.rpc("bazaros_invite_member", { p_business_id: businessId, p_email: email, p_role: role });
  return error ? { error: rpcErrorMessage(t, error) } : saved();
}

export async function setMemberRoleAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const { t, businessId, error: denied } = await teamContext(form);
  if (denied) return { error: denied };
  const role = formString(form, "role");
  if (!isAssignableRole(role)) return { error: t.team.chooseRole };

  const supabase = await getSupabaseServerClient();
  const { error } = await supabase.rpc("bazaros_set_member_role", {
    p_business_id: businessId, p_id: formString(form, "member_id"), p_role: role,
  });
  return error ? { error: rpcErrorMessage(t, error) } : saved();
}

export async function removeMemberAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const { t, businessId, error: denied } = await teamContext(form);
  if (denied) return { error: denied };

  const supabase = await getSupabaseServerClient();
  const { error } = await supabase.rpc("bazaros_remove_member", { p_business_id: businessId, p_id: formString(form, "member_id") });
  return error ? { error: rpcErrorMessage(t, error) } : saved();
}
