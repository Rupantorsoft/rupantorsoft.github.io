import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { requirePlatformAdmin } from "@/features/admin/guard";
import { dhakaDay } from "@/features/admin/paging";
import { ChangePlanButton, RecordPaymentButton, type Prices } from "@/features/admin/subscription-actions";
import { PaymentTable, StateBadge } from "@/features/admin/tables";
import type { AdminBusiness } from "@/features/admin/types";
import { auditDetail, auditLabel } from "@/features/audit/describe";
import { EmptyRow, PageHeader, Table, Td, Th } from "@/features/shared/page-header";
import { formatDate, formatDateTime } from "@/i18n/date";
import { fill, localDigits } from "@/i18n/format";
import { getI18n } from "@/i18n/server";
import { getSupabaseServerClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export default async function AdminBusinessPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ t, lang }, , { id }] = await Promise.all([getI18n(), requirePlatformAdmin(), params]);
  if (!UUID.test(id)) notFound();
  const supabase = await getSupabaseServerClient();
  const [detail, plans] = await Promise.all([supabase.rpc("bazaros_admin_business", { p_business_id: id }), supabase.rpc("get_billing_plans")]);
  if (detail.error?.message.startsWith("not_found")) notFound();
  if (detail.error) throw new Error(detail.error.message);
  const b = detail.data as unknown as AdminBusiness;
  const prices: Prices = Object.fromEntries((plans.data ?? []).map((p) => [p.plan, { monthly: p.monthly_price, yearly: p.yearly_price }]));
  const name = lang === "bn" && b.name_bn ? b.name_bn : b.name;
  const facts: [string, string][] = [
    [t.admin.owner, b.owner_email ?? "—"],
    [t.admin.phone, b.phone ?? "—"],
    [t.admin.address, b.address ?? "—"],
    [t.admin.joined, formatDate(b.created_at, lang)],
  ];

  return (
    <div className="flex flex-col gap-8">
      <div>
        <Link href="/admin/businesses" className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-white">
          <ArrowLeft aria-hidden className="size-4" />
          {t.admin.nav.businesses}
        </Link>
        <PageHeader
          title={name}
          description={t.app.mode[b.business_type]}
          className="mt-2 mb-0"
          actions={
            <>
              <ChangePlanButton businessId={b.id} businessName={name} plan={b.plan} status={b.status} endsOn={b.ends_at ? dhakaDay(b.ends_at) : null} today={dhakaDay(new Date())} />
              <RecordPaymentButton businessId={b.id} businessName={name} currentPlan={b.plan} prices={prices} />
            </>
          }
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="glass-card p-5" aria-label={t.billing.current}>
          <p className="text-sm text-slate-400">{t.billing.current}</p>
          <p className="mt-1 flex flex-wrap items-center gap-3 font-display text-2xl font-bold text-white">
            <span data-testid="admin-plan">{t.plans[b.plan].name}</span>
            <StateBadge state={b.state} t={t} />
          </p>
          <p className="mt-2 text-sm text-slate-400" data-testid="admin-ends">
            {b.ends_at ? `${t.admin.endsAt}: ${formatDate(b.ends_at, lang)}` : t.admin.noEnd}
          </p>
          <dl className="mt-4 flex flex-col gap-2 border-t border-white/5 pt-4 text-sm">
            {facts.map(([label, value]) => (
              <div key={label} className="flex justify-between gap-4">
                <dt className="text-slate-400">{label}</dt>
                <dd className="min-w-0 break-words text-right text-slate-200">{value}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="glass-card p-5" aria-label={t.admin.usageTitle}>
          <p className="text-sm text-slate-400">{t.admin.usageTitle}</p>
          <dl className="mt-3 grid grid-cols-2 gap-4">
            {(["sales", "invoices", "products", "contacts"] as const).map((key) => (
              <div key={key} className="flex flex-col-reverse">
                <dt className="text-xs text-slate-400">{t.admin.usage[key]}</dt>
                <dd className="font-display text-xl font-bold tabular-nums text-white">{localDigits(b.usage[key], lang)}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-sm text-slate-400">
            {b.last_activity_at ? fill(t.admin.lastActivity, { date: formatDateTime(b.last_activity_at, lang) }) : t.admin.neverActive}
          </p>
          <p className="mt-2 text-xs text-slate-400">{t.admin.usagePrivacy}</p>
        </section>

        <section className="glass-card p-5" aria-label={t.admin.membersTitle}>
          <p className="text-sm text-slate-400">{t.admin.membersTitle}</p>
          <ul className="mt-3 flex flex-col gap-3 text-sm">
            {b.members.map((m) => (
              <li key={m.email} className="flex items-center justify-between gap-3">
                <span className="min-w-0">
                  <span className="block truncate text-slate-200">{m.name ?? m.email}</span>
                  {m.name ? <span className="block truncate text-xs text-slate-400">{m.email}</span> : null}
                </span>
                <Badge variant="secondary">{m.is_active ? t.app.role[m.role] : t.admin.inactive}</Badge>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section aria-labelledby="payments">
        <h2 id="payments" className="mb-3 text-lg font-semibold text-white">{t.billing.history}</h2>
        <PaymentTable rows={b.payments as Parameters<typeof PaymentTable>[0]["rows"]} t={t} lang={lang} />
      </section>

      <section aria-labelledby="changes">
        <h2 id="changes" className="mb-3 text-lg font-semibold text-white">{t.admin.changesTitle}</h2>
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
          <tbody data-testid="admin-change-rows">
            {b.changes.length === 0 ? (
              <EmptyRow colSpan={5}>{t.admin.noChanges}</EmptyRow>
            ) : (
              b.changes.map((c) => (
                <tr key={c.id}>
                  <Td className="whitespace-nowrap text-slate-400">{formatDateTime(c.created_at, lang)}</Td>
                  <Td className="text-slate-200">{auditLabel(c.action, t)}</Td>
                  <Td className="text-slate-400">{c.actor_email ?? t.audit.system}</Td>
                  <Td className="text-slate-300">{auditDetail(c.action, c.old_data, c.new_data, t, lang) || "—"}</Td>
                  <Td className="text-slate-400">{c.reason ?? "—"}</Td>
                </tr>
              ))
            )}
          </tbody>
        </Table>
      </section>
    </div>
  );
}
