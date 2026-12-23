import type { Metadata } from "next";
import Link from "next/link";
import { getAudit } from "@/lib/admin/data";
import { LOG_SOURCES, PAGE_SIZE, readAudit, type LogSource, type SearchParams } from "@/lib/admin/params";
import { moment } from "@/lib/console/plan";

export const metadata: Metadata = { title: "অডিট লগ" };

const link = (source: LogSource | null, before?: string) => {
  const query = new URLSearchParams({ ...(source && { source }), ...(before && { before }) }).toString();
  return query ? `/admin/audit?${query}` : "/admin/audit";
};

export default async function AuditPage({ searchParams }: { searchParams: SearchParams }) {
  const { source, before } = readAudit(await searchParams);
  const rows = await getAudit(before, source);
  const oldest = rows.at(-1);
  return (
    <>
      <h1 className="text-3xl font-bold">অডিট লগ</h1>
      <p className="mt-2 text-slate-400">কে, কখন, কী বদলেছেন। ReachFlow-এর নিজের কোনো লগ নেই।</p>
      <nav aria-label="কোন লগ" className="-mx-1 mt-6 flex gap-1 overflow-x-auto px-1">
        <Link href={link(null)} aria-current={source ? undefined : "page"} className="nav-link">সব</Link>
        {(Object.keys(LOG_SOURCES) as LogSource[]).map((key) => (
          <Link key={key} href={link(key)} aria-current={source === key ? "page" : undefined} className="nav-link">{LOG_SOURCES[key]}</Link>
        ))}
      </nav>
      {rows.length === 0 ? (
        <p className="panel mt-6 p-6 text-slate-400">এখানে আর কিছু নেই।</p>
      ) : (
        <ol className="panel mt-6 divide-y divide-white/5" aria-label="অডিট লগ">
          {rows.map((row) => (
            <li key={row.key} className="flex flex-col gap-1 p-5 sm:flex-row sm:justify-between sm:gap-6">
              <div className="min-w-0">
                <p className="font-semibold text-white">
                  <code className="font-sans">{row.action}</code>
                  {row.target && <span className="font-normal text-slate-300"> · {row.target}</span>}
                </p>
                <p className="break-all text-sm text-slate-400">{row.actor ?? "সিস্টেম"}</p>
              </div>
              <p className="shrink-0 text-sm text-slate-400 sm:text-right">
                <time dateTime={row.at}>{moment(row.at)}</time>
                <br />
                {LOG_SOURCES[row.source]}
              </p>
            </li>
          ))}
        </ol>
      )}
      {oldest && rows.length >= PAGE_SIZE && <Link href={link(source, oldest.at)} className="btn-small mt-4 inline-block text-white">আরও পুরোনো</Link>}
    </>
  );
}
