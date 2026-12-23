import type { Metadata } from "next";
import { getOverview, getShops, getSubscriptions, getWallet } from "@/lib/console/data";
import { PLAN_NAMES, planLine, taka } from "@/lib/console/plan";
import { OpenButton } from "../../open-button";

export const metadata: Metadata = { title: "বিলিং" };

export default async function BillingPage() {
  const [{ mine }, shops, wallet] = await Promise.all([getOverview(), getShops(), getWallet()]);
  // Only an owner pays for a shop, so only an owner sees its plan here.
  const owned = shops.filter((shop) => shop.role === "owner");
  const plans = await getSubscriptions(owned.map((shop) => shop.id));
  const hasWallet = wallet !== null && mine.includes("reachflow");

  return (
    <>
      <h1 className="text-3xl font-bold">বিলিং</h1>
      {owned.length > 0 && (
        <section aria-labelledby="shops" className="panel mt-8 p-6">
          <h2 id="shops" className="text-lg font-semibold">BazarOS</h2>
          <p className="mt-1 text-sm text-slate-400">প্রতিটি দোকানের প্ল্যান আলাদা।</p>
          <ul className="mt-4 divide-y divide-white/5">
            {owned.map((shop) => {
              const plan = plans.get(shop.id);
              const line = planLine(plan);
              return (
                <li key={shop.id} className="flex flex-wrap items-center justify-between gap-2 py-4">
                  <span className="font-semibold text-white">{shop.name}</span>
                  <span className="text-right text-sm">
                    <span className="block text-slate-200">{plan ? (PLAN_NAMES[plan.plan] ?? plan.plan) : "—"}</span>
                    <span className={line.warn ? "text-amber-300" : "text-slate-400"}>{line.text}</span>
                  </span>
                </li>
              );
            })}
          </ul>
          <div className="mt-4 sm:max-w-xs">
            <OpenButton app="bazaros" to="billing" className="btn btn-primary">প্ল্যান বদলান বা বিল দিন</OpenButton>
          </div>
          {owned.length > 1 && <p className="mt-3 text-sm text-slate-400">BazarOS-এ সবশেষ যে দোকানটি খুলেছিলেন, সেটির বিলিং খুলবে। অন্য দোকানের জন্য সেখানে দোকান বদলে নিন।</p>}
        </section>
      )}
      {hasWallet && (
        <section aria-labelledby="wallet" className="panel mt-6 p-6">
          <h2 id="wallet" className="text-lg font-semibold">ReachFlow ওয়ালেট</h2>
          <p className="mt-3 font-display text-3xl font-bold text-white">{taka(wallet)}</p>
          <p className="mt-1 text-sm text-slate-400">এই ব্যালেন্স শুধু আপনার নিজের, টিমের সাথে ভাগ হয় না।</p>
          <div className="mt-4 sm:max-w-xs">
            <OpenButton app="reachflow" className="btn btn-ghost">ReachFlow ওপেন করুন</OpenButton>
          </div>
        </section>
      )}
      {owned.length === 0 && !hasWallet && <p className="panel mt-8 p-6 text-slate-400">আপনার নামে কোনো বিল নেই।</p>}
    </>
  );
}
