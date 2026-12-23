import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Phone } from "lucide-react";
import { collectDueAction, supplierPaymentAction } from "@/features/contacts/actions";
import { withRunningBalance } from "@/features/contacts/statement";
import { MoneyDialog } from "@/features/shared/money-dialog";
import { EmptyRow, PageHeader, StatCard, Table, Td, Th } from "@/features/shared/page-header";
import { formatDateTime } from "@/i18n/date";
import { getI18n } from "@/i18n/server";
import { fetchAll, rowsOf } from "@/lib/fetch-all";
import { localizeMemo } from "@/lib/ledger-memo";
import { formatBDT, toBanglaDigits, toPoisha, type Poisha } from "@/lib/money";
import { getAccounts } from "@/lib/queries";
import { requireSection } from "@/features/workspace/guard";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.contacts.statement, robots: { index: false } };
}

export default async function ContactPage({ params }: Props) {
  const [{ id }, { t, lang }, { workspace }] = await Promise.all([params, getI18n(), requireSection("contacts")]);
  const supabase = await getSupabaseServerClient();
  const { data: contact, error } = await supabase
    .from("contacts")
    .select("id, contact_type, name, name_bn, phone, address, company, credit_limit")
    .eq("id", id)
    .eq("business_id", workspace.businessId)
    .maybeSingle();
  if (error && error.code !== "22P02") throw new Error(error.message); // 22P02: the address has no valid id
  if (!contact) notFound();

  const accounts = await getAccounts(workspace.businessId);
  const money = (p: Poisha) => formatBDT(p, { lang });
  const name = lang === "bn" && contact.name_bn ? contact.name_bn : contact.name;
  const phone = contact.phone ? (lang === "bn" ? toBanglaDigits(contact.phone) : contact.phone) : null;
  const back = (
    <Link href={contact.contact_type === "supplier" ? "/app/contacts?type=supplier" : "/app/contacts"} className="mb-4 inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-white">
      <ArrowLeft aria-hidden className="size-4" />
      {t.contacts.back}
    </Link>
  );

  if (contact.contact_type === "supplier") {
    const payments = rowsOf(await supabase
      .from("cash_ledger")
      .select("id, amount, occurred_at, memo, account_id")
      .eq("contact_id", id)
      .eq("entry_type", "supplier_payment")
      .order("occurred_at", { ascending: false })
      .limit(200));
    const accountName = new Map(accounts.map((a) => [a.id, lang === "bn" && a.nameBn ? a.nameBn : a.name]));
    return (
      <div className="mx-auto max-w-4xl">
        {back}
        <PageHeader
          title={name}
          description={[contact.company, phone].filter(Boolean).join(" · ") || undefined}
          actions={
            <MoneyDialog
              title={t.contacts.pay}
              buttonLabel={t.contacts.pay}
              submitLabel={t.contacts.pay}
              action={supplierPaymentAction}
              accounts={accounts}
              hidden={{ contact_id: contact.id }}
            />
          }
        />
        <Table>
          <thead>
            <tr>
              <Th>{t.ui.date}</Th>
              <Th>{t.ui.account}</Th>
              <Th>{t.ui.notes}</Th>
              <Th align="right">{t.ui.amount}</Th>
            </tr>
          </thead>
          <tbody>
            {payments.length === 0 ? (
              <EmptyRow colSpan={4}>{t.ui.noData}</EmptyRow>
            ) : (
              payments.map((p) => (
                <tr key={p.id}>
                  <Td className="text-slate-400">{formatDateTime(p.occurred_at, lang)}</Td>
                  <Td>{accountName.get(p.account_id) ?? "—"}</Td>
                  <Td className="text-slate-400">{localizeMemo(p.memo, t)}</Td>
                  <Td align="right" className="font-semibold text-white">{money(toPoisha(-p.amount))}</Td>
                </tr>
              ))
            )}
          </tbody>
        </Table>
      </div>
    );
  }

  // Customer: the বাকি খাতা with a running balance (oldest first).
  const lines = await fetchAll((from, to) => supabase
    .from("v_customer_statement")
    .select("occurred_at, kind, reference, invoice_id, debit, credit, memo")
    .eq("contact_id", id)
    .order("occurred_at", { ascending: true })
    .order("kind")
    .order("reference")
    .order("debit")
    .order("credit")
    .range(from, to));
  // Same timestamp (e.g. a sale and a payment at the counter): the charge comes before the payment.
  const ordered = lines.sort((x, y) => (x.occurred_at ?? "").localeCompare(y.occurred_at ?? "") || (y.debit ?? 0) - (x.debit ?? 0));
  const { rows: statement, balance: outstanding } = withRunningBalance(ordered);
  const kindLabel = (k: string | null) => (k === "sale" || k === "invoice" || k === "collection" ? t.contacts.kinds[k] : k ?? "");

  return (
    <div className="mx-auto max-w-5xl">
      {back}
      <PageHeader
        title={name}
        description={
          phone ? (
            <span className="inline-flex items-center gap-1.5">
              <Phone aria-hidden className="size-4" />
              {phone}
              {contact.address ? ` · ${contact.address}` : ""}
            </span>
          ) : contact.address ?? undefined
        }
        actions={
          outstanding > 0 ? (
            <MoneyDialog
              title={t.contacts.collect}
              buttonLabel={t.contacts.collect}
              submitLabel={t.contacts.collect}
              action={collectDueAction}
              accounts={accounts}
              hidden={{ contact_id: contact.id }}
              suggested={outstanding}
              testId="collect-due-dialog"
            />
          ) : null
        }
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard label={t.contacts.outstanding} value={money(outstanding)} tone={outstanding > 0 ? "warn" : "good"} testId="contact-outstanding" />
        {contact.credit_limit !== null ? <StatCard label={t.contacts.creditLimit} value={money(toPoisha(contact.credit_limit))} /> : null}
      </div>
      <h2 className="mb-3 text-lg font-semibold text-white">{t.contacts.statement}</h2>
      <Table>
        <thead>
          <tr>
            <Th>{t.ui.date}</Th>
            <Th>{t.contacts.type}</Th>
            <Th align="right">{t.contacts.debit}</Th>
            <Th align="right">{t.contacts.credit}</Th>
            <Th align="right">{t.contacts.balance}</Th>
          </tr>
        </thead>
        <tbody data-testid="statement-rows">
          {statement.length === 0 ? (
            <EmptyRow colSpan={5}>{t.contacts.noEntries}</EmptyRow>
          ) : (
            statement
              .slice()
              .reverse()
              .map((l, i) => (
                <tr key={i}>
                  <Td className="whitespace-nowrap text-slate-400">{l.occurred_at ? formatDateTime(l.occurred_at, lang) : ""}</Td>
                  <Td>
                    <span className="text-white">{kindLabel(l.kind)}</span>
                    {l.reference ? (
                      l.invoice_id && l.kind === "invoice" ? (
                        <Link href={`/app/invoices/${l.invoice_id}`} className="ml-2 text-sm text-brand-300 hover:underline">{l.reference}</Link>
                      ) : (
                        <span className="ml-2 text-sm text-slate-500">{l.reference}</span>
                      )
                    ) : null}
                    {l.memo ? <span className="block text-xs text-slate-500">{localizeMemo(l.memo, t)}</span> : null}
                  </Td>
                  <Td align="right" className="text-amber-200">{l.debit ? money(toPoisha(l.debit)) : ""}</Td>
                  <Td align="right" className="text-emerald-300">{l.credit ? money(toPoisha(l.credit)) : ""}</Td>
                  <Td align="right" className={cn("font-semibold", l.balance > 0 ? "text-white" : "text-emerald-300")}>{money(l.balance)}</Td>
                </tr>
              ))
          )}
        </tbody>
      </Table>
    </div>
  );
}
