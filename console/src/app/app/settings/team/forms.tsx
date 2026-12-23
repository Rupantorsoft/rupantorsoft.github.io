"use client";

import { useActionState, useState } from "react";
import { ASSIGNABLE_ROLES, SHOP_ROLES, type ShopRole } from "@/lib/console/roles";
import { addMemberAction, memberAction, type TeamState } from "./actions";

function RoleSelect({ value, label }: { value?: ShopRole; label: string }) {
  return (
    <select name="role" defaultValue={value ?? "cashier"} aria-label={label} className="select">
      {ASSIGNABLE_ROLES.map((role) => (
        <option key={role} value={role}>
          {SHOP_ROLES[role]}
        </option>
      ))}
    </select>
  );
}

function Result({ state }: { state: TeamState }) {
  if (state.error) return <p role="alert" className="notice-error">{state.error}</p>;
  if (state.done) return <p role="status" className="text-sm text-emerald-300">{state.done}</p>;
  return null;
}

export function AddMember({ shops }: { shops: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState<TeamState, FormData>(addMemberAction, {});
  return (
    <form action={action} className="mt-4 flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="field">
          ইমেইল
          <input name="email" type="email" required placeholder="name@example.com" autoComplete="off" />
        </label>
        <label className="field">
          দোকান
          <select name="shop_id" className="select">
            {shops.map((shop) => (
              <option key={shop.id} value={shop.id}>
                {shop.name}
              </option>
            ))}
          </select>
        </label>
        <div className="field">
          <span aria-hidden>রোল</span>
          <RoleSelect label="রোল" />
        </div>
      </div>
      <Result state={state} />
      <button type="submit" disabled={pending} className="btn btn-primary sm:max-w-xs">
        সদস্য যোগ করুন
      </button>
    </form>
  );
}

/** Role and removal for one person in one shop. Removing asks once more. */
export function MemberForm({ shopId, memberId, role, who }: { shopId: string; memberId: string; role: ShopRole; who: string }) {
  const [state, action, pending] = useActionState<TeamState, FormData>(memberAction, {});
  const [confirming, setConfirming] = useState(false);
  return (
    <form action={action} className="flex flex-col gap-2 sm:items-end">
      <input type="hidden" name="shop_id" value={shopId} />
      <input type="hidden" name="member_id" value={memberId} />
      {confirming ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-slate-300">এই দোকান থেকে বাদ দেবেন?</span>
          <button type="submit" name="do" value="remove" disabled={pending} className="btn-small text-rose-300">হ্যাঁ, বাদ দিন</button>
          <button type="button" onClick={() => setConfirming(false)} className="btn-small">না</button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <RoleSelect key={role} value={role} label={`${who}-এর রোল`} />
          <button type="submit" name="do" value="role" disabled={pending} className="btn-small">রোল বদলান</button>
          <button type="button" onClick={() => setConfirming(true)} className="btn-small text-rose-300" aria-label={`${who}-কে বাদ দিন`}>বাদ দিন</button>
        </div>
      )}
      <Result state={state} />
    </form>
  );
}
