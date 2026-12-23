import type { Metadata } from "next";
import { ContactsView, type ContactRow } from "@/features/contacts/contacts-view";
import { PageHeader, StatCard } from "@/features/shared/page-header";
import { SegmentedLinks } from "@/features/shared/segmented-links";
import { getI18n } from "@/i18n/server";
import { fetchAll } from "@/lib/fetch-all";
import { formatBDT, sumPoisha, toPoisha } from "@/lib/money";
import { requireSection } from "@/features/workspace/guard";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.app.sections.contacts, robots: { index: false } };
}

export default async function ContactsPage({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  const [{ t, lang }, { workspace }, params] = await Promise.all([getI18n(), requireSection("contacts"), searchParams]);
  const type = params.type === "supplier" ? "supplier" : "customer";
  const supabase = await getSupabaseServerClient();
  const biz = workspace.businessId;

  let rows: ContactRow[];
  if (type === "customer") {
    const [dues, contacts] = await Promise.all([fetchAll((from, to) => supabase
      .from("v_contact_dues")
      .select("contact_id, name, name_bn, phone, outstanding")
      .eq("business_id", biz)
      .order("outstanding", { ascending: false })
      .order("name")
      .order("contact_id")
      .range(from, to)),
      fetchAll((from, to) => supabase.from("contacts").select("id, company").eq("business_id", biz).eq("contact_type", "customer").order("id").range(from, to)),
    ]);
    const company = new Map(contacts.map((c) => [c.id, c.company]));
    rows = dues.map((r) => ({ id: r.contact_id, name: r.name, nameBn: r.name_bn, phone: r.phone, company: company.get(r.contact_id) ?? null, amount: r.outstanding ?? 0 }));
  } else {
    const [contacts, payments] = await Promise.all([
      fetchAll((from, to) => supabase.from("contacts").select("id, name, name_bn, phone, company").eq("business_id", biz).eq("contact_type", "supplier").order("name").order("id").range(from, to)),
      fetchAll((from, to) => supabase.from("cash_ledger").select("contact_id, amount").eq("business_id", biz).eq("entry_type", "supplier_payment").order("id").range(from, to)),
    ]);
    const paid = new Map<string, number>();
    for (const p of payments) if (p.contact_id) paid.set(p.contact_id, (paid.get(p.contact_id) ?? 0) + toPoisha(-p.amount));
    rows = contacts.map((c) => ({ id: c.id, name: c.name, nameBn: c.name_bn, phone: c.phone, company: c.company, amount: (paid.get(c.id) ?? 0) / 100 }));
  }
  const receivable = sumPoisha(rows.filter((r) => r.amount > 0).map((r) => toPoisha(r.amount)));

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title={t.app.sections.contacts} />
      <SegmentedLinks
        label={t.app.sections.contacts}
        items={[
          { href: "/app/contacts", label: t.contacts.customers, current: type === "customer", testId: "tab-customers" },
          { href: "/app/contacts?type=supplier", label: t.contacts.suppliers, current: type === "supplier", testId: "tab-suppliers" },
        ]}
      />
      {type === "customer" ? (
        <div className="mb-6 grid gap-4 sm:grid-cols-3">
          <StatCard label={t.contacts.totalDue} value={formatBDT(receivable, { lang })} tone={receivable > 0 ? "warn" : "good"} testId="total-receivable" />
        </div>
      ) : null}
      <ContactsView type={type} rows={rows} />
    </div>
  );
}
