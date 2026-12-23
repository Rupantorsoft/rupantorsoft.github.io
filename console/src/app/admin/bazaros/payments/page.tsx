import type { Metadata } from "next";
import { PAYMENT_NAMES } from "@/lib/admin/names";
import { readChoice, readList, type SearchParams } from "@/lib/admin/params";
import { getPayments } from "@/lib/admin/products";
import { Filters, Pager } from "../../list";
import { ProductHeader } from "../../product-header";
import { PaymentList } from "../payment-list";
import { BAZAROS } from "../tabs";

export const metadata: Metadata = { title: "BazarOS পেমেন্ট" };

const PATH = "/admin/bazaros/payments";

export default async function PaymentsPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const { offset } = readList(params);
  const status = readChoice(params.status, PAYMENT_NAMES);
  const { total, rows } = await getPayments(status, offset);
  return (
    <>
      <ProductHeader {...BAZAROS} current={PATH} />
      <Filters path={PATH} name="status" label="পেমেন্টের অবস্থা" options={PAYMENT_NAMES} current={status} />
      {rows.length > 0 && <div className="panel mt-6 px-5"><PaymentList rows={rows} /></div>}
      <Pager path={PATH} params={{ status }} offset={offset} total={total} />
    </>
  );
}
