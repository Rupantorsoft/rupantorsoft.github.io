import { requirePlatformAdmin } from "@/features/admin/guard";
import { adminHref, PAGE_SIZE, pageNumber } from "@/features/admin/paging";
import { Pager, PaymentTable } from "@/features/admin/tables";
import { isPaymentFilter, PAYMENT_FILTERS } from "@/features/admin/types";
import { PageHeader } from "@/features/shared/page-header";
import { SegmentedLinks } from "@/features/shared/segmented-links";
import { getI18n } from "@/i18n/server";
import { getSupabaseServerClient } from "@/lib/supabase/server";

const PATH = "/admin/payments";

export default async function AdminPaymentsPage({ searchParams }: { searchParams: Promise<{ status?: string; page?: string }> }) {
  const [{ t, lang }, , params] = await Promise.all([getI18n(), requirePlatformAdmin(), searchParams]);
  const status = isPaymentFilter(params.status) ? params.status : null;
  const page = pageNumber(params.page);
  const supabase = await getSupabaseServerClient();
  const { data, error } = await supabase.rpc("bazaros_admin_payments", {
    p_status: status ?? undefined,
    p_limit: PAGE_SIZE,
    p_offset: (page - 1) * PAGE_SIZE,
  });
  if (error) throw new Error(error.message);

  return (
    <div>
      <PageHeader title={t.admin.nav.payments} description={t.admin.paymentsIntro} />
      <SegmentedLinks
        label={t.admin.filterPayments}
        items={[
          { href: PATH, label: t.ui.all, current: status === null },
          ...PAYMENT_FILTERS.map((s) => ({ href: adminHref(PATH, { status: s }), label: t.billing.paymentStatus[s], current: status === s })),
        ]}
      />
      <PaymentTable rows={data} t={t} lang={lang} showBusiness />
      <Pager page={page} total={data[0]?.total_count ?? 0} href={(p) => adminHref(PATH, { status, page: p })} t={t} lang={lang} />
    </div>
  );
}
