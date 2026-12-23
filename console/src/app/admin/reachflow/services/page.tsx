import type { Metadata } from "next";
import { PLATFORM_NAMES, SERVICE_FILTERS } from "@/lib/admin/names";
import { PAGE_SIZE, readChoice, readList, type SearchParams } from "@/lib/admin/params";
import { getReachflow } from "@/lib/admin/products";
import { filterServices } from "@/lib/admin/services";
import { count, taka } from "@/lib/console/plan";
import { Filters, Pager, SearchForm } from "../../list";
import { ProductHeader } from "../../product-header";
import { NO_ANSWER, REACHFLOW, usd } from "../tabs";
import { ServiceForm } from "./service-form";

export const metadata: Metadata = { title: "ReachFlow সার্ভিস" };

const PATH = "/admin/reachflow/services";

export default async function ServicesPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const { q, offset } = readList(params);
  const platform = readChoice(params.platform, PLATFORM_NAMES);
  const status = readChoice(params.status, SERVICE_FILTERS);
  const data = await getReachflow();
  const found = filterServices(data?.services ?? [], { q, platform, status });
  return (
    <>
      <ProductHeader {...REACHFLOW} current={PATH} />
      {!data ? (
        <p role="alert" className="notice-error mt-6">{NO_ANSWER}</p>
      ) : (
        <>
          <Filters path={PATH} name="platform" label="প্ল্যাটফর্ম" options={PLATFORM_NAMES} current={platform} keep={{ q, status }} />
          <Filters path={PATH} name="status" label="অবস্থা" options={SERVICE_FILTERS} current={status} keep={{ q, platform }} />
          <SearchForm q={q} label="নাম বা ID" keep={{ platform, status }} />
          {found.length > 0 && (
            <ul className="panel mt-6 divide-y divide-white/5" aria-label="সার্ভিস">
              {found.slice(offset, offset + PAGE_SIZE).map((service) => {
                const { min_margin_pct, markup_pct } = data.settings;
                const tone = service.margin_pct < min_margin_pct ? "text-rose-300" : service.margin_pct < markup_pct ? "text-amber-300" : "text-emerald-300";
                return (
                  <li key={service.id} className="p-5">
                    <div className="flex flex-col gap-1 sm:flex-row sm:justify-between sm:gap-6">
                      <div className="min-w-0">
                        <p className="break-words font-semibold text-white">{service.display_name}</p>
                        <p className="break-words text-sm text-slate-400">#{service.provider_service_id} · {service.provider_name}</p>
                        <p className="text-sm text-slate-400">
                          {PLATFORM_NAMES[service.platform as keyof typeof PLATFORM_NAMES] ?? service.platform} · {service.category_label} · {count(service.min_qty)}–{count(service.max_qty)}টি
                        </p>
                      </div>
                      <div className="shrink-0 text-sm sm:text-right">
                        <p className="text-white">{taka(service.sell_rate_bdt)}</p>
                        <p className="text-slate-400">
                          খরচ {usd(service.provider_rate_usd, 4)} · <span className={tone}>মার্জিন {count(Math.round(service.margin_pct))}%</span>
                        </p>
                        <p className={service.is_active ? "text-emerald-300" : "text-slate-400"}>{service.is_active ? "চালু" : service.paused_for_margin ? "মার্জিনের কারণে বন্ধ" : "বন্ধ"}</p>
                      </div>
                    </div>
                    <details className="mt-3">
                      <summary aria-label={`${service.display_name}: বদলান`} className="cursor-pointer text-sm font-semibold text-slate-300 hover:text-white">বদলান</summary>
                      <ServiceForm service={service} />
                    </details>
                  </li>
                );
              })}
            </ul>
          )}
          <Pager path={PATH} params={{ q, platform, status }} offset={offset} total={found.length} />
        </>
      )}
    </>
  );
}
