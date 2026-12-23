"use server";

import { revalidatePath } from "next/cache";
import { getSupabase } from "@/lib/auth/session";
import { isAssignable } from "@/lib/console/roles";

export interface TeamState {
  error?: string;
  done?: string;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim();

/** The BazarOS functions raise "<code>: <detail>". */
const ERRORS: Record<string, string> = {
  not_authorized: "আপনার রোলে এটা করা যায় না।",
  plan_ended: "দোকানের প্ল্যানের মেয়াদ শেষ। চালাতে হলে নবায়ন করুন।",
  already_member: "এই ইমেইল আগেই টিমে আছে।",
  protected_member: "দোকানের মালিককে বদলানো বা বাদ দেওয়া যায় না।",
  not_found: "তিনি আর এই টিমে নেই। পেজটি রিলোড করুন।",
  invalid_input: "সঠিক ইমেইল ও রোল দিন।",
};

/**
 * Runs one of BazarOS's own team functions as the signed-in person. They check that the caller owns the shop,
 * keep owners protected and write the shop's audit log, so nothing here has to be trusted.
 */
async function run(fn: string, args: Record<string, string>, done: string): Promise<TeamState> {
  const supabase = await getSupabase();
  const { error } = await supabase.rpc(fn, args);
  if (error) {
    const known = ERRORS[/^([a-z_]+):/.exec(error.message)?.[1] ?? ""] ?? (error.code === "42501" ? ERRORS.not_authorized : undefined);
    if (!known) console.error(`${fn} failed`, error.code, error.message);
    return { error: known ?? "কাজটি হয়নি। আবার চেষ্টা করুন।" };
  }
  revalidatePath("/app/settings/team");
  return { done };
}

export async function addMemberAction(_prev: TeamState, form: FormData): Promise<TeamState> {
  const email = text(form, "email").toLowerCase();
  const [shop, role] = [text(form, "shop_id"), text(form, "role")];
  if (!EMAIL.test(email) || !UUID.test(shop) || !isAssignable(role)) return { error: ERRORS.invalid_input };
  return run("bazaros_invite_member", { p_business_id: shop, p_email: email, p_role: role },
    `${email} যোগ করা হয়েছে। এই ইমেইলে লগইন করলেই তিনি টিমে ঢুকবেন।`);
}

export async function memberAction(_prev: TeamState, form: FormData): Promise<TeamState> {
  const [shop, member, role] = [text(form, "shop_id"), text(form, "member_id"), text(form, "role")];
  if (!UUID.test(shop) || !UUID.test(member)) return { error: ERRORS.not_found };
  if (form.get("do") === "remove") return run("bazaros_remove_member", { p_business_id: shop, p_id: member }, "বাদ দেওয়া হয়েছে।");
  if (!isAssignable(role)) return { error: ERRORS.invalid_input };
  return run("bazaros_set_member_role", { p_business_id: shop, p_id: member, p_role: role }, "রোল বদলানো হয়েছে।");
}
