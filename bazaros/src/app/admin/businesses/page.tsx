import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requirePlatformAdmin } from "@/features/admin/guard";
import { adminHref, PAGE_SIZE, pageNumber } from "@/features/admin/paging";
import { BusinessTable, Pager } from "@/features/admin/tables";
import { isStateFilter, STATE_FILTERS } from "@/features/admin/types";
import { PageHeader } from "@/features/shared/page-header";
import { SegmentedLinks } from "@/features/shared/segmented-links";
import { fill, localDigits } from "@/i18n/format";
import { getI18n } from "@/i18n/server";
import { withBasePath } from "@/lib/config";
import { getSupabaseServerClient } from "@/lib/supabase/server";

const PATH = "/admin/businesses";

export default async function AdminBusinessesPage({ searchParams }: { searchParams: Promise<{ q?: string; state?: string; page?: string }> }) {
  const [{ t, lang }, , params] = await Promise.all([getI18n(), requirePlatformAdmin(), searchParams]);
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  const state = isStateFilter(params.state) ? params.state : null;
  const page = pageNumber(params.page);
  const supabase = await getSupabaseServerClient();
  const { data, error } = await supabase.rpc("bazaros_admin_businesses", {
    p_search: q || undefined,
    p_state: state ?? undefined,
    p_limit: PAGE_SIZE,
    p_offset: (page - 1) * PAGE_SIZE,
  });
  if (error) throw new Error(error.message);
  const total = data[0]?.total_count ?? 0;

  return (
    <div>
      <PageHeader
        title={t.admin.nav.businesses}
        description={t.admin.businessesIntro}
        actions={
          // A plain GET form: the search is in the URL, so it can be bookmarked.
          <form action={withBasePath(PATH)} className="flex w-full gap-2 sm:w-96" role="search">
            {state ? <input type="hidden" name="state" value={state} /> : null}
            <Input name="q" type="search" defaultValue={q} placeholder={t.admin.searchPlaceholder} aria-label={t.admin.searchPlaceholder} maxLength={100} className="h-10" />
            <Button type="submit" variant="secondary">
              <Search aria-hidden />
              {t.admin.searchButton}
            </Button>
          </form>
        }
      />
      <SegmentedLinks
        label={t.admin.filterState}
        items={[
          { href: adminHref(PATH, { q }), label: t.ui.all, current: state === null },
          ...STATE_FILTERS.map((s) => ({
            href: adminHref(PATH, { q, state: s }),
            label: s === "ending" ? t.admin.ending : t.billing.status[s],
            current: state === s,
            testId: `admin-filter-${s}`,
          })),
        ]}
      />
      <p className="mb-3 text-sm text-slate-400" role="status">{fill(t.admin.results, { count: localDigits(total, lang) })}</p>
      <BusinessTable rows={data} t={t} lang={lang} empty={t.admin.noBusinesses} />
      <Pager page={page} total={total} href={(p) => adminHref(PATH, { q, state, page: p })} t={t} lang={lang} />
    </div>
  );
}
