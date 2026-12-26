import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { InvoiceActions } from "@/features/invoices/invoice-actions";
import { InvoiceDocument, type InvoiceDoc } from "@/features/invoices/invoice-document";
import { PageHeader } from "@/features/shared/page-header";
import { getI18n } from "@/i18n/server";
import { canAccount, canManage } from "@/lib/permissions";
import { rowsOf } from "@/lib/fetch-all";
import { getAccounts } from "@/lib/queries";
import { requireSection } from "@/features/workspace/guard";
import { getSupabaseServerClient } from "@/lib/supabase/server";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.invoices.invoice, robots: { index: false } };
}

export default async function InvoicePage({ params }: Props) {
  const [{ id }, { t }, { workspace }] = await Promise.all([params, getI18n(), requireSection("invoices")]);
  const supabase = await getSupabaseServerClient();
  const biz = workspace.businessId;
  const { data: inv, error } = await supabase
    .from("invoices")
    .select("id, invoice_no, status, issue_date, due_date, subtotal, discount_total, tax_total, total, notes, terms, contact_id")
    .eq("id", id)
    .eq("business_id", biz)
    .maybeSingle();
  if (error && error.code !== "22P02") throw new Error(error.message); // 22P02: the address has no valid id
  if (!inv) notFound();

  const [balance, items, contact, business, payments, accounts] = await Promise.all([
    supabase.from("v_invoice_balances").select("amount_paid, balance_due, payment_status").eq("invoice_id", id).single(),
    supabase.from("invoice_items").select("line_no, description, quantity, unit_price, line_total").eq("invoice_id", id).order("line_no"),
    supabase.from("contacts").select("name, name_bn, company, phone, address").eq("id", inv.contact_id).single(),
    supabase.from("businesses").select("name, name_bn, address, phone, email, logo_url, default_locale").eq("id", biz).single(),
    supabase.from("cash_ledger").select("occurred_at, entry_date, amount, account_id").eq("invoice_id", id).eq("entry_type", "due_collection").order("occurred_at"),
    getAccounts(biz),
  ]);
  const failed = balance.error ?? contact.error ?? business.error;
  if (failed) throw new Error(failed.message);
  const docLang = business.data?.default_locale === "en" ? "en" : "bn";
  // Payment history is part of the printed invoice, so it uses the invoice's language.
  const accountName = new Map(accounts.map((a) => [a.id, docLang === "bn" ? a.nameBn ?? a.name : a.name]));
  const customerName = docLang === "bn" && contact.data?.name_bn ? contact.data.name_bn : contact.data?.name ?? "";

  const doc: InvoiceDoc = {
    invoiceNo: inv.invoice_no,
    status: inv.status,
    paymentStatus: balance.data?.payment_status ?? "unpaid",
    issueDate: inv.issue_date,
    dueDate: inv.due_date,
    business: {
      name: business.data?.name ?? "",
      nameBn: business.data?.name_bn ?? null,
      address: business.data?.address ?? null,
      phone: business.data?.phone ?? null,
      email: business.data?.email ?? null,
      logoUrl: business.data?.logo_url ?? null,
    },
    customer: { name: customerName, company: contact.data?.company ?? null, phone: contact.data?.phone ?? null, address: contact.data?.address ?? null },
    lines: rowsOf(items).map((l) => ({ description: l.description, quantity: l.quantity, unitPrice: l.unit_price, amount: l.line_total })),
    subtotal: inv.subtotal,
    discount: inv.discount_total,
    tax: inv.tax_total,
    total: inv.total,
    paid: balance.data?.amount_paid ?? 0,
    balance: balance.data?.balance_due ?? inv.total,
    payments: rowsOf(payments).map((p) => ({ date: p.entry_date, amount: p.amount, method: accountName.get(p.account_id) ?? "" })),
    notes: inv.notes,
    terms: inv.terms,
  };
  const status = doc.status === "void" ? "void" : doc.paymentStatus;
  const statusLabel = status in t.invoices.statuses ? t.invoices.statuses[status as keyof typeof t.invoices.statuses] : status;

  return (
    <div className="mx-auto max-w-5xl">
      <Link href="/app/invoices" className="mb-4 inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-white">
        <ArrowLeft aria-hidden className="size-4" />
        {t.invoices.back}
      </Link>
      <PageHeader
        title={`${t.invoices.invoice} ${inv.invoice_no}`}
        description={<Badge variant={status === "paid" ? "success" : status === "void" ? "secondary" : status === "overdue" ? "danger" : "warning"} data-testid="invoice-status">{statusLabel}</Badge>}
        actions={
          <InvoiceActions
            invoiceId={inv.id}
            contactId={inv.contact_id}
            doc={doc}
            docLang={docLang}
            accounts={accounts}
            canPay={canAccount(workspace.role) || workspace.role === "cashier"}
            canVoid={canManage(workspace.role)}
          />
        }
      />
      <div className="overflow-hidden rounded-2xl shadow-[0_30px_60px_-30px_rgba(0,0,0,0.9)] ring-1 ring-white/10">
        <InvoiceDocument doc={doc} lang={docLang} />
      </div>
    </div>
  );
}
