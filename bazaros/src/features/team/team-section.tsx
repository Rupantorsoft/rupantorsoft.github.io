import "server-only";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getI18n } from "@/i18n/server";
import { canManageTeam } from "@/lib/permissions";
import type { Workspace } from "@/lib/session";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { TeamTable } from "./team-table";

/** Settings → Team. Render it for roles that may see the team (canViewTeam); the RPC refuses the others. */
export async function TeamSection({ workspace }: { workspace: Workspace }) {
  const [{ t }, supabase] = await Promise.all([getI18n(), getSupabaseServerClient()]);
  const { data, error } = await supabase.rpc("bazaros_team", { p_business_id: workspace.businessId });
  if (error) console.error("bazaros_team failed", error.code, error.message);

  return (
    <Card data-testid="team-section">
      <CardHeader className="px-4 sm:px-6">
        <CardTitle>{t.team.title}</CardTitle>
      </CardHeader>
      <CardContent className="px-4 sm:px-6">
        {error ? (
          <p role="alert" className="text-sm text-rose-200">{t.team.loadFailed}</p>
        ) : (
          <TeamTable
            businessId={workspace.businessId}
            mode={workspace.businessType}
            canEdit={canManageTeam(workspace.role)}
            members={data.map((m) => ({ id: m.id, email: m.email, role: m.role, pending: m.pending, isSelf: m.is_self }))}
          />
        )}
      </CardContent>
    </Card>
  );
}

export function TeamSkeleton({ label }: { label: string }) {
  return (
    <Card role="status" data-testid="team-loading">
      <span className="sr-only">{label}</span>
      <CardContent aria-hidden className="animate-pulse pt-6">
        <div className="mb-6 h-6 w-20 rounded bg-white/[0.08]" />
        <div className="overflow-hidden rounded-2xl border border-white/[0.07]">
          <div className="h-11 bg-white/[0.03]" />
          {[0, 1].map((i) => (
            <div key={i} className="flex justify-between border-t border-white/5 px-5 py-6">
              <div className="h-3 w-44 rounded bg-white/[0.06]" />
              <div className="h-3 w-16 rounded bg-white/[0.06]" />
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
