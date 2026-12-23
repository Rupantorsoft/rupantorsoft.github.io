"use client";

import { PLATFORM_NAMES } from "@/lib/admin/names";
import type { ReachflowService } from "@/lib/admin/products";
import { ActionForm } from "../../action-form";
import { updateServiceAction } from "../../product-actions";

const TEXTS = ["display_name", "platform", "category_label", "sell_rate_bdt", "sort_order"] as const;
const SWITCHES = [["is_active", "চালু"], ["supports_dripfeed", "Natural Flow"], ["supports_refill", "রিফিল"]] as const;

export function ServiceForm({ service }: { service: ReachflowService }) {
  /** Only what changed: ReachFlow takes any is_active as a decision that overrides an automatic pause. */
  async function save(form: FormData) {
    const patch: Record<string, string | boolean> = {};
    for (const name of TEXTS) {
      const value = String(form.get(name) ?? "").trim();
      if (value !== String(service[name])) patch[name] = value;
    }
    for (const [name] of SWITCHES) if (form.has(name) !== service[name]) patch[name] = form.has(name);
    return Object.keys(patch).length === 0 ? { error: "কিছু বদলানো হয়নি।" } : updateServiceAction(service.id, patch);
  }
  return (
    <ActionForm action={save} submit="সেভ করুন" className="mt-4 flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="field sm:col-span-2">
          নাম
          <input name="display_name" required maxLength={120} defaultValue={service.display_name} />
        </label>
        <label className="field">
          প্ল্যাটফর্ম
          <select name="platform" defaultValue={service.platform} className="select">
            {Object.entries(PLATFORM_NAMES).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
          </select>
        </label>
        <label className="field">
          ক্যাটাগরি
          <input name="category_label" required maxLength={60} defaultValue={service.category_label} />
        </label>
        <label className="field">
          প্রতি ১,০০০-এর দাম (৳)
          <input name="sell_rate_bdt" type="number" min="0.01" step="0.01" required defaultValue={service.sell_rate_bdt} />
        </label>
        <label className="field">
          তালিকায় ক্রম
          <input name="sort_order" type="number" min="0" max="100000" step="1" required defaultValue={service.sort_order} />
        </label>
      </div>
      <div className="flex flex-wrap gap-x-6 gap-y-3">
        {SWITCHES.map(([name, label]) => (
          <label key={name} className="flex cursor-pointer items-center gap-2 text-sm text-slate-200">
            <input name={name} type="checkbox" defaultChecked={service[name]} className="size-5 accent-brand-400" />
            {label}
          </label>
        ))}
      </div>
    </ActionForm>
  );
}
