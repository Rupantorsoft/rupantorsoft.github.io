import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { AUDIT_GROUPS, auditDetail, auditLabel, isAuditGroup, isPlatformAction } from "@/features/audit/describe";
import { ExportMenu } from "@/features/shared/export-menu";
import { EmptyRow, PageHeader, Table, Td, Th } from "@/features/shared/page-header";
import { SegmentedLinks } from "@/features/shared/segmented-links";
import { requireSection } from "@/features/workspace/guard";
import { formatDateTime } from "@/i18n/date";
import { fill, localDigits } from "@/i18n/format";
import { getI18n } from "@/i18n/server";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.app.sections.audit, robots: { index: false } };
}

const PAGE_SIZE = 50;
/** Actions that deserve a second look get an amber badge. */
const FLAGGED = /voided|variance|mismatch|override|backdated|damage|adjustment/;

type JsonObj = Record<string, unknown> | null;
const obj = (v: unknown): JsonObj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

/** Append-only audit log (owners, managers, accountants: RLS enforces the same). */
export default async function AuditPage({ searchParams }: { searchParams: Promise<{ group?: string; page?: string }> }) {
  const [{ t, lang }, { workspace }, params] = await Promise.all([getI18n(), requireSection("audit"), searchParams]);
  const group = isAuditGroup(params.group) ? params.group : null;
  const page = Math.max(1, Math.min(1000, Number.parseInt(params.page ?? "1", 10) || 1));
  const supabase = await getSupabaseServerClient();
  const biz = workspace.businessId;

  let query = supabase
    .from("audit_logs")
    .select("id, created_at, actor_id, action, old_data, new_data, reason", { count: "exact" })
    .eq("business_id", biz)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (group) query = query.like("action", `${group}.%`);
  const [logs, members] = await Promise.all([
    query,
    supabase.from("business_members").select("user_id, display_name, role").eq("business_id", biz),
  ]);
  if (logs.error) throw new Error(logs.error.message);

  const who = new Map((members.data ?? []).map((m) => [m.user_id, m.display_name ?? t.app.role[m.role]]));
  const rows = (logs.data ?? []).map((r) => ({
    id: r.id,
    at: formatDateTime(r.created_at, lang),
    action: r.action,
    label: auditLabel(r.action, t),
    actor: isPlatformAction(r.action, obj(r.new_data)) ? t.audit.platformAdmin : r.actor_id ? (who.get(r.actor_id) ?? t.audit.formerMember) : t.audit.system,
    detail: auditDetail(r.action, obj(r.old_data), obj(r.new_data), t, lang),
    reason: r.reason ?? "",
  }));
  const total = logs.count ?? rows.length;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const href = (g: string | null, p = 1) => {
    const q = new URLSearchParams();
    if (g) q.set("group", g);
    if (p > 1) q.set("page", String(p));
    const s = q.toString();
    return `/app/audit${s ? `?${s}` : ""}`;
  };

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title={t.app.sections.audit}
        description={t.audit.intro}
        actions={
          <ExportMenu
            filename="bazaros-audit-log"
            headers={[t.audit.when, t.audit.action, t.audit.who, t.audit.details, t.ui.reason]}
            rows={rows.map((r) => [r.at, r.label, r.actor, r.detail, r.reason])}
          />
        }
      />
      <div className="overflow-x-auto">
        <SegmentedLinks
          label={t.audit.filter}
          items={[
            { href: href(null), label: t.ui.all, current: group === null, testId: "audit-filter-all" },
            ...AUDIT_GROUPS.map((g) => ({ href: href(g), label: t.audit.groups[g], current: group === g, testId: `audit-filter-${g}` })),
          ]}
        />
      </div>
      <Table>
        <thead>
          <tr>
            <Th>{t.audit.when}</Th>
            <Th>{t.audit.action}</Th>
            <Th>{t.audit.who}</Th>
            <Th>{t.audit.details}</Th>
            <Th>{t.ui.reason}</Th>
          </tr>
        </thead>
        <tbody data-testid="audit-rows">
          {rows.length === 0 ? (
            <EmptyRow colSpan={5}>{t.audit.empty}</EmptyRow>
          ) : (
            rows.map((r) => (
              <tr key={r.id} data-action={r.action}>
                <Td className="whitespace-nowrap text-slate-400">{r.at}</Td>
                <Td>
                  <Badge variant={FLAGGED.test(r.action) ? "warning" : "secondary"}>{r.label}</Badge>
                </Td>
                <Td className="whitespace-nowrap text-slate-200">{r.actor}</Td>
                <Td className="text-slate-300">{r.detail || "—"}</Td>
                <Td className="text-slate-400">{r.reason || "—"}</Td>
              </tr>
            ))
          )}
        </tbody>
      </Table>
      <div className="mt-4 flex items-center justify-between gap-4 text-sm text-slate-400">
        <p className="inline-flex items-center gap-2">
          <ShieldCheck aria-hidden className="size-4 text-brand-300" />
          {t.audit.appendOnly}
        </p>
        {pages > 1 ? (
          <div className="flex items-center gap-2">
            {page > 1 ? (
              <Link href={href(group, page - 1)} aria-label={t.audit.newer} className="rounded-full border border-white/10 p-2 hover:border-brand-400/50 hover:text-white">
                <ChevronLeft aria-hidden className="size-4" />
              </Link>
            ) : null}
            <span>{fill(t.audit.pageOf, { page: localDigits(page, lang), pages: localDigits(pages, lang) })}</span>
            {page < pages ? (
              <Link href={href(group, page + 1)} aria-label={t.audit.older} className="rounded-full border border-white/10 p-2 hover:border-brand-400/50 hover:text-white">
                <ChevronRight aria-hidden className="size-4" />
              </Link>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
