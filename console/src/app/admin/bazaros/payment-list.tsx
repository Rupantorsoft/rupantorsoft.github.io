import Link from "next/link";
import { PAYMENT_NAMES, PERIOD_NAMES, PROVIDER_NAMES } from "@/lib/admin/names";
import type { Payment } from "@/lib/admin/products";
import { moment, PLAN_NAMES, taka } from "@/lib/console/plan";

export function PaymentList({ rows }: { rows: Payment[] }) {
  return (
    <ul className="divide-y divide-white/5" aria-label="পেমেন্ট">
      {rows.map((payment) => (
        <li key={payment.id} className="flex flex-col gap-1 py-4 sm:flex-row sm:justify-between sm:gap-6">
          <div className="min-w-0">
            <p className="font-semibold text-white">
              {taka(payment.amount)}
              <span className={`ml-2 text-sm font-normal ${payment.status === "paid" ? "text-emerald-300" : "text-amber-300"}`}>
                {PAYMENT_NAMES[payment.status as keyof typeof PAYMENT_NAMES] ?? payment.status}
              </span>
            </p>
            {payment.business_id && <Link href={`/admin/bazaros/${payment.business_id}`} className="text-sm text-slate-200 hover:underline">{payment.business_name}</Link>}
            <p className="break-all text-sm text-slate-400">
              {PROVIDER_NAMES[payment.provider] ?? payment.provider}
              {payment.provider_trx_id && ` · ${payment.provider_trx_id}`}
            </p>
          </div>
          <p className="shrink-0 text-sm text-slate-400 sm:text-right">
            <time dateTime={payment.created_at}>{moment(payment.created_at)}</time>
            <br />
            {PLAN_NAMES[payment.plan] ?? payment.plan}, {PERIOD_NAMES[payment.period] ?? payment.period}
          </p>
        </li>
      ))}
    </ul>
  );
}
