"use server";

import { FunctionsHttpError } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { isUuid } from "@/lib/admin/params";
import { requirePanel } from "@/lib/admin/products";
import type { AppSlug } from "@/lib/auth/claims";
import { getSupabase } from "@/lib/auth/session";
import { count, taka } from "@/lib/console/plan";
import type { ActionResult } from "./action-form";

// Everything runs as the signed-in admin. The products check their own admin list and the values, and
// BazarOS and Post Pilot write their logs, so nothing the browser sends has to be trusted here.

const FAILED = "কাজটি হয়নি। আবার চেষ্টা করুন।";
const NOT_ALLOWED = "আপনার এই অনুমতি আর নেই।";
const RELOAD = "কাজটি হয়নি। পেজটি রিলোড করুন।";
const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim();

/** What the database functions raise, by the start of the message. */
const DB_ERRORS: [string, string][] = [
  ["invalid_input: this reference is already used", "এই TrxID বা রসিদ নম্বর আগেই একটি পেমেন্টে লেখা আছে।"],
  ["invalid_input: the end date has passed", "শেষ দিনটি পার হয়ে গেছে। আজ বা পরের একটি দিন দিন।"],
  ["invalid_input: end date", "শেষ দিন বেছে নিন।"],
  ["invalid_input: amount", "সঠিক টাকার পরিমাণ দিন।"],
  ["invalid_input: limit", "০ থেকে ১০,০০,০০,০০০-এর মধ্যে একটি সংখ্যা দিন।"],
  ["invalid_input", "ফর্মটি ঠিকমতো পূরণ করুন।"],
  ["not_found", "এটি আর নেই। পেজটি রিলোড করুন।"],
  ["admin_protected", "অ্যাডমিনকে স্থগিত করা যায় না। আগে তাঁর অ্যাডমিন রোল সরান।"],
];

async function run(app: AppSlug, fn: string, args: Record<string, unknown>, done: string): Promise<ActionResult> {
  await requirePanel(app);
  const supabase = await getSupabase();
  const { error } = await supabase.rpc(fn, args);
  if (error) {
    const known = DB_ERRORS.find(([start]) => error.message.startsWith(start))?.[1] ?? (error.code === "42501" ? NOT_ALLOWED : undefined);
    if (!known) console.error(`${fn} failed`, error.code, error.message);
    return { error: known ?? FAILED };
  }
  revalidatePath("/admin", "layout");
  return { done };
}

/* BazarOS */

/** client_ref is the payment's id: sending the same form twice records one payment. */
export async function recordPaymentAction(form: FormData): Promise<ActionResult> {
  const [shop, ref, amount] = [text(form, "shop_id"), text(form, "client_ref"), text(form, "amount")];
  if (!isUuid(shop) || !isUuid(ref)) return { error: RELOAD };
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(amount)) return { error: "সঠিক টাকার পরিমাণ দিন।" };
  return run("bazaros", "bazaros_admin_record_payment", {
    p_business_id: shop, p_plan: text(form, "plan"), p_period: text(form, "period"), p_amount: amount, p_reference: text(form, "reference"), p_client_ref: ref,
  }, `${taka(Number(amount))} পেমেন্ট লেখা হয়েছে।`);
}

export async function setSubscriptionAction(form: FormData): Promise<ActionResult> {
  const [shop, until] = [text(form, "shop_id"), text(form, "until")];
  if (!isUuid(shop)) return { error: RELOAD };
  if (until && !/^\d{4}-\d{2}-\d{2}$/.test(until)) return { error: "সঠিক শেষ দিন বেছে নিন।" };
  return run("bazaros", "bazaros_admin_set_subscription", {
    p_business_id: shop, p_plan: text(form, "plan"), p_status: text(form, "status"), p_until: until || null, p_reason: text(form, "reason"),
  }, "প্ল্যান বদলানো হয়েছে।");
}

/* Post Pilot */

export async function tokenLimitAction(form: FormData): Promise<ActionResult> {
  const [id, limit] = [text(form, "id"), text(form, "limit")];
  if (!isUuid(id)) return { error: RELOAD };
  if (!/^\d{0,9}$/.test(limit)) return { error: "০ থেকে ১০,০০,০০,০০০-এর মধ্যে একটি সংখ্যা দিন।" };
  return run("postpilot", "postpilot_admin_set_token_limit", { p_user: id, p_limit: limit ? Number(limit) : null }, "সীমা সেভ হয়েছে।");
}

export async function suspendAction(form: FormData): Promise<ActionResult> {
  const id = text(form, "id");
  const on = form.get("on") === "true";
  if (!isUuid(id)) return { error: RELOAD };
  return run("postpilot", "postpilot_admin_set_suspended", { p_user: id, p_on: on }, on ? "স্থগিত করা হয়েছে।" : "আবার চালু করা হয়েছে।");
}

/* ReachFlow */

const FUNCTION_ERRORS: Record<string, string> = {
  "No account with that email.": "এই ইমেইলে কোনো অ্যাকাউন্ট নেই।",
  "Enter the customer email.": "কাস্টমারের ইমেইল দিন।",
  "Service not found.": "সার্ভিসটি আর নেই। পেজটি রিলোড করুন।",
  "Could not reach the fulfilment provider.": "ডেলিভারি সিস্টেমের সাথে যোগাযোগ করা যায়নি।",
  "Could not fetch the catalog from the fulfilment provider.": "ডেলিভারি সিস্টেম থেকে ক্যাটালগ আনা যায়নি।",
};
const CODE_ERRORS: Record<string, string> = { forbidden: NOT_ALLOWED, unauthorized: "আপনার সেশনের মেয়াদ শেষ। আবার লগইন করুন।", bad_request: "ফর্মটি দেখুন: কোনো একটি মান সীমার বাইরে।" };

/** Calls one of ReachFlow's Edge Functions and puts its answer into words. */
async function call<T>(fn: "reachflow-admin" | "reachflow-sync-status", body: object, done: (answer: T) => string): Promise<ActionResult> {
  await requirePanel("reachflow");
  const supabase = await getSupabase();
  const { data, error } = await supabase.functions.invoke(fn, { body });
  if (error) {
    // Without an answer the change may still have been made. For a top-up, trying again could pay twice.
    if (!(error instanceof FunctionsHttpError)) {
      console.error(`${fn} did not answer`, error.message);
      return { error: "ReachFlow থেকে উত্তর আসেনি। কাজটি হয়েছে কি না দেখে নিয়ে তবেই আবার চেষ্টা করুন।" };
    }
    const failure = (await error.context.json().catch(() => null))?.error;
    console.error(`${fn} failed`, failure?.code, failure?.message);
    return { error: FUNCTION_ERRORS[failure?.message] ?? CODE_ERRORS[failure?.code] ?? FAILED };
  }
  revalidatePath("/admin/reachflow", "layout");
  return { done: done(data as T) };
}

export async function creditWalletAction(form: FormData): Promise<ActionResult> {
  const amount = text(form, "amount");
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(amount)) return { error: "সঠিক টাকার পরিমাণ দিন।" };
  const email = text(form, "email");
  return call<{ credited_bdt: number }>("reachflow-admin", { action: "credit-wallet", email, amount_bdt: Number(amount), note: text(form, "note") },
    (answer) => `${email}-এর ওয়ালেটে ${taka(answer.credited_bdt)} যোগ হয়েছে।`);
}

export async function pricingAction(form: FormData): Promise<ActionResult> {
  const settings = {
    ...Object.fromEntries(["usd_to_bdt", "markup_pct", "min_margin_pct", "low_balance_usd"].map((name) => [name, text(form, name)])),
    margin_policy: text(form, "margin_policy"),
  };
  // An empty box would count as zero.
  if (Object.values(settings).some((value) => !value)) return { error: "সব ঘর পূরণ করুন।" };
  return call("reachflow-admin", { action: "update-settings", settings }, () => "নিয়ম সেভ হয়েছে। চালু দামগুলো বদলাতে “সব দাম নতুন করে হিসাব” চাপুন।");
}

export async function repriceAction(): Promise<ActionResult> {
  return call<{ repriced: number }>("reachflow-admin", { action: "reprice-all" }, (answer) => `${count(answer.repriced)}টি সার্ভিসের দাম বদলেছে।`);
}

export async function syncCatalogAction(): Promise<ActionResult> {
  return call<Record<"fetched" | "inserted" | "updated" | "repriced" | "paused" | "missing_upstream", number>>("reachflow-admin", { action: "sync-services" },
    (s) => `${count(s.fetched)}টি আনা, ${count(s.inserted)}টি নতুন (বন্ধ অবস্থায়), ${count(s.updated)}টি আপডেট, ${count(s.repriced)}টির দাম বদল, ${count(s.paused)}টি বন্ধ, ${count(s.missing_upstream)}টি উৎস থেকে সরানো।`);
}

export async function syncOrdersAction(): Promise<ActionResult> {
  return call<Record<"checked" | "updated" | "refunds" | "refunded_bdt" | "errors", number>>("reachflow-sync-status", {},
    (s) => `${count(s.checked)}টি অর্ডার দেখা হয়েছে: ${count(s.updated)}টি আপডেট, ${count(s.refunds)}টি ফেরত (${taka(s.refunded_bdt)}), ${count(s.errors)}টি এরর।`);
}

export async function updateServiceAction(id: string, patch: Record<string, string | boolean>): Promise<ActionResult> {
  if (!isUuid(id)) return { error: RELOAD };
  return call("reachflow-admin", { action: "update-service", id, patch }, () => "সেভ হয়েছে।");
}
