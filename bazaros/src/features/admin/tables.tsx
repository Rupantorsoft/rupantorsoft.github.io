import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { EmptyRow, Table, Td, Th } from "@/features/shared/page-header";
import type { Lang } from "@/i18n/config";
import { formatDate, formatDateTime } from "@/i18n/date";
import type { Dictionary } from "@/i18n/dictionaries/en";
import { fill, localDigits } from "@/i18n/format";
import type { Database } from "@/lib/database.types";
import { formatBDT, toPoisha } from "@/lib/money";
import { PAGE_SIZE } from "./paging";
import type { PaymentStatus, SubStatus } from "./types";

type Functions = Database["public"]["Functions"];
export type BusinessRow = Functions["bazaros_admin_businesses"]["Returns"][number];
export type PaymentRow = Omit<Functions["bazaros_admin_payments"]["Returns"][number], "business_id" | "business_name" | "total_count" | "failure_reason"> & {
  business_id?: string;
  business_name?: string;
};

export function StateBadge({ state, t }: { state: SubStatus; t: Dictionary }) {
  const variant = state === "active" ? "success" : state === "trialing" ? "default" : state === "expired" ? "danger" : "warning";
  return <Badge variant={variant} data-testid="admin-state" data-state={state}>{t.billing.status[state]}</Badge>;
}

export function PaymentBadge({ status, t }: { status: PaymentStatus; t: Dictionary }) {
  return <Badge variant={status === "paid" ? "success" : status === "pending" ? "default" : "warning"}>{t.billing.paymentStatus[status]}</Badge>;
}

export function BusinessTable({ rows, t, lang, empty }: { rows: BusinessRow[]; t: Dictionary; lang: Lang; empty: string }) {
  return (
    <Table>
      <thead>
        <tr>
          <Th>{t.admin.business}</Th>
          <Th>{t.admin.owner}</Th>
          <Th>{t.billing.plan}</Th>
          <Th>{t.admin.endsAt}</Th>
          <Th>{t.admin.joined}</Th>
        </tr>
      </thead>
      <tbody data-testid="admin-business-rows">
        {rows.length === 0 ? (
          <EmptyRow colSpan={5}>{empty}</EmptyRow>
        ) : (
          rows.map((b) => (
            <tr key={b.id} className="hover:bg-white/[0.02]">
              <Td>
                <Link href={`/admin/businesses/${b.id}`} className="font-semibold text-white hover:text-brand-300">
                  {lang === "bn" && b.name_bn ? b.name_bn : b.name}
                </Link>
                <span className="block text-xs text-slate-400">{t.app.mode[b.business_type]}</span>
              </Td>
              <Td>
                <span className="text-slate-300">{b.owner_email ?? "—"}</span>
                {b.phone ? <span className="block text-xs text-slate-400">{b.phone}</span> : null}
              </Td>
              <Td className="whitespace-nowrap">
                <span className="mr-2 text-slate-200">{t.plans[b.plan].name}</span>
                <StateBadge state={b.state as SubStatus} t={t} />
              </Td>
              <Td className="whitespace-nowrap text-slate-400">{b.ends_at ? formatDate(b.ends_at, lang) : "—"}</Td>
              <Td className="whitespace-nowrap text-slate-400">{formatDate(b.created_at, lang)}</Td>
            </tr>
          ))
        )}
      </tbody>
    </Table>
  );
}

/** showBusiness: off on a business's own page. */
export function PaymentTable({ rows, t, lang, showBusiness = false }: { rows: PaymentRow[]; t: Dictionary; lang: Lang; showBusiness?: boolean }) {
  return (
    <Table>
      <thead>
        <tr>
          <Th>{t.ui.date}</Th>
          {showBusiness ? <Th>{t.admin.business}</Th> : null}
          <Th>{t.billing.plan}</Th>
          <Th align="right">{t.ui.amount}</Th>
          <Th>{t.ui.status}</Th>
          <Th>{t.billing.payWith}</Th>
          <Th>{t.billing.trx}</Th>
        </tr>
      </thead>
      <tbody data-testid="admin-payment-rows">
        {rows.length === 0 ? (
          <EmptyRow colSpan={showBusiness ? 7 : 6}>{t.billing.noPayments}</EmptyRow>
        ) : (
          rows.map((p) => (
            <tr key={p.id}>
              <Td className="whitespace-nowrap text-slate-400">{formatDateTime(p.created_at, lang)}</Td>
              {showBusiness ? (
                <Td>
                  <Link href={`/admin/businesses/${p.business_id}`} className="font-semibold text-white hover:text-brand-300">{p.business_name}</Link>
                </Td>
              ) : null}
              <Td className="whitespace-nowrap">{t.plans[p.plan].name} · {t.billing[p.period]}</Td>
              <Td align="right" className="font-semibold text-white">{formatBDT(toPoisha(String(p.amount)), { lang })}</Td>
              <Td><PaymentBadge status={p.status} t={t} /></Td>
              <Td className="text-slate-300">{p.provider === "bkash" ? "bKash" : t.billing[p.provider]}</Td>
              <Td className="font-mono text-xs text-slate-400">{p.provider_trx_id ?? "—"}</Td>
            </tr>
          ))
        )}
      </tbody>
    </Table>
  );
}

export function Pager({ page, total, href, t, lang }: { page: number; total: number; href: (page: number) => string; t: Dictionary; lang: Lang }) {
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (pages === 1 && page === 1) return null;
  const arrow = "rounded-full border border-white/10 p-2 hover:border-brand-400/50 hover:text-white";
  return (
    <div className="mt-4 flex items-center justify-end gap-2 text-sm text-slate-400">
      {page > 1 ? (
        <Link href={href(page - 1)} aria-label={t.admin.newer} className={arrow}><ChevronLeft aria-hidden className="size-4" /></Link>
      ) : null}
      <span>{fill(t.audit.pageOf, { page: localDigits(page, lang), pages: localDigits(pages, lang) })}</span>
      {page < pages ? (
        <Link href={href(page + 1)} aria-label={t.admin.older} className={arrow}><ChevronRight aria-hidden className="size-4" /></Link>
      ) : null}
    </div>
  );
}
