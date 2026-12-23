import type { Metadata } from "next";
import { getOverview, getShops, getShopTeam, requireSession } from "@/lib/console/data";
import { POSTPILOT_ROLES, SHOP_ROLES } from "@/lib/console/roles";
import { mergeTeam } from "@/lib/console/team";
import { AddMember, MemberForm } from "./forms";

export const metadata: Metadata = { title: "টিম" };

export default async function TeamPage() {
  const [session, { people }, shops] = await Promise.all([requireSession(), getOverview(), getShops()]);
  // As in BazarOS: owners and managers may see a shop's team, only owners may change it.
  const visible = shops.filter((shop) => shop.role === "owner" || shop.role === "manager");
  const teams = await Promise.all(
    visible.map(async (shop) => ({ id: shop.id, name: shop.name, canEdit: shop.role === "owner", members: await getShopTeam(shop.id) })),
  );
  const team = mergeTeam(teams, people, session.email);
  const owned = visible.filter((shop) => shop.role === "owner");

  return (
    <>
      <h1 className="text-3xl font-bold">টিম</h1>
      <p className="mt-2 text-slate-400">কে কোন সফটওয়্যারে ঢুকতে পারেন, আর কোন রোলে।</p>

      {owned.length > 0 && (
        <section aria-labelledby="add" className="panel mt-8 p-6">
          <h2 id="add" className="text-lg font-semibold">BazarOS-এ সদস্য যোগ করুন</h2>
          <p className="mt-1 text-sm text-slate-400">তিনি শুধু বেছে নেওয়া দোকানে ঢুকতে পারবেন। কোনো ইমেইল পাঠানো হয় না: তাঁকে এই ইমেইল দিয়ে সাইন আপ বা লগইন করতে বলুন।</p>
          <AddMember shops={owned} />
        </section>
      )}

      {team.length === 0 ? (
        <p className="panel mt-6 p-6 text-slate-400">আপনার রোলে টিমের তালিকা দেখা যায় না।</p>
      ) : (
        <ul className="panel mt-6 divide-y divide-white/5" aria-label="টিমের সদস্য">
          {team.map((person) => (
            <li key={person.email} className="flex flex-col gap-4 p-6">
              <div className="min-w-0">
                <p className="font-semibold text-white">
                  {person.name ?? person.email}
                  {person.isSelf && <span className="ml-2 text-sm font-normal text-brand-300">আপনি</span>}
                </p>
                {person.name && <p className="break-all text-sm text-slate-400">{person.email}</p>}
              </div>
              {person.shops.map(({ shopId, shopName, canEdit, member }) => (
                <div key={shopId} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-sm">
                    <span className="text-slate-400">BazarOS · </span>
                    {shopName}: <span className="text-white">{SHOP_ROLES[member.role]}</span>
                    {member.pending && <span className="ml-2 text-amber-300">এখনো যোগ দেননি</span>}
                  </p>
                  {canEdit && <MemberForm shopId={shopId} memberId={member.id} role={member.role} who={person.email} />}
                </div>
              ))}
              {person.postpilot && (
                <p className="text-sm">
                  <span className="text-slate-400">Post Pilot · </span>
                  <span className="text-white">{POSTPILOT_ROLES[person.postpilot] ?? person.postpilot}</span>
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
