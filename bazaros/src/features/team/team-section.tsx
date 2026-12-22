import "server-only";

import { getI18n } from "@/i18n/server";
import { canManageTeam } from "@/lib/permissions";
import type { Workspace } from "@/lib/session";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { TeamTable } from "./team-table";

const PANEL = "rounded-md bg-white p-4 text-slate-700 shadow-lg sm:p-6";

/** Settings → Team. Render it for roles that may see the team (canViewTeam); the RPC refuses the others. */
export async function TeamSection({ workspace }: { workspace: Workspace }) {
  const [{ t }, supabase] = await Promise.all([getI18n(), getSupabaseServerClient()]);
  const { data, error } = await supabase.rpc("bazaros_team", { p_business_id: workspace.businessId });
  if (error) console.error("bazaros_team failed", error.code, error.message);

  return (
    <section aria-labelledby="team-title" className={PANEL} data-testid="team-section">
      <h2 id="team-title" className="mb-6 mt-2 text-xl font-medium text-slate-700">{t.team.title}</h2>
      {error ? (
        <p role="alert" className="border border-slate-200 bg-slate-50 px-4 py-6 text-sm text-slate-600">{t.team.loadFailed}</p>
      ) : (
        <TeamTable
          businessId={workspace.businessId}
          mode={workspace.businessType}
          canEdit={canManageTeam(workspace.role)}
          members={data.map((m) => ({ id: m.id, email: m.email, role: m.role, pending: m.pending, isSelf: m.is_self }))}
        />
      )}
    </section>
  );
}

export function TeamSkeleton({ label }: { label: string }) {
  return (
    <div className={PANEL} role="status" data-testid="team-loading">
      <span className="sr-only">{label}</span>
      <div aria-hidden className="animate-pulse">
        <div className="mb-6 mt-2 h-6 w-20 rounded bg-slate-200" />
        <div className="border border-slate-200">
          <div className="h-11 bg-slate-100" />
          {[0, 1].map((i) => (
            <div key={i} className="flex justify-between border-t border-slate-200 px-5 py-6">
              <div className="h-3 w-44 rounded bg-slate-200" />
              <div className="h-3 w-16 rounded bg-slate-200" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
