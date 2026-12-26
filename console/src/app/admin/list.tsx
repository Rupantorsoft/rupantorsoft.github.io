import Link from "next/link";
import { PAGE_SIZE } from "@/lib/admin/params";
import { count } from "@/lib/console/plan";

/** The search and filters a page is showing. Empty ones stay out of its links. */
type Shown = Record<string, string | null>;

const set = (shown: Shown) => Object.entries(shown).filter((entry): entry is [string, string] => Boolean(entry[1]));

function link(path: string, shown: Shown): string {
  const query = new URLSearchParams(set(shown)).toString();
  return query ? `${path}?${query}` : path;
}

/** `keep` holds the filters that a new search leaves on. */
export function SearchForm({ q, label, keep = {} }: { q: string; label: string; keep?: Shown }) {
  return (
    <form role="search" className="mt-6 flex max-w-xl items-end gap-3">
      {set(keep).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
      <label className="field min-w-0 flex-1">
        {label}
        <input name="q" type="search" defaultValue={q} maxLength={100} />
      </label>
      <button type="submit" className="btn btn-ghost w-auto">খুঁজুন</button>
    </form>
  );
}

/** Which rows are on screen, and links to the ones before and after. */
export function Pager({ path, params, offset, total }: { path: string; params: Shown; offset: number; total: number }) {
  const to = (row: number) => link(path, { ...params, offset: row > 0 ? String(row) : null });
  if (total === 0) return <p className="panel mt-6 p-6 text-slate-400">কিছু পাওয়া যায়নি।</p>;
  return (
    <nav aria-label="পেজ" className="mt-4 flex items-center gap-4 text-sm text-slate-400">
      <span>
        মোট {count(total)}টির মধ্যে {count(Math.min(offset + 1, total))}–{count(Math.min(offset + PAGE_SIZE, total))}
      </span>
      {offset > 0 && <Link href={to(offset - PAGE_SIZE)} className="btn-small text-white">আগের</Link>}
      {offset + PAGE_SIZE < total && <Link href={to(offset + PAGE_SIZE)} className="btn-small text-white">পরের</Link>}
    </nav>
  );
}

/** "All" and one link per option. `keep` holds what the other filters and the search are set to. */
export function Filters({ path, name, label, options, current, keep = {} }: { path: string; name: string; label: string; options: Record<string, string>; current: string | null; keep?: Shown }) {
  const to = (value: string | null) => link(path, { ...keep, [name]: value });
  return (
    <nav aria-label={label} className="-mx-1 mt-6 flex gap-1 overflow-x-auto px-1">
      <Link href={to(null)} aria-current={current ? undefined : "page"} className="nav-link">সব</Link>
      {Object.entries(options).map(([value, text]) => (
        <Link key={value} href={to(value)} aria-current={current === value ? "page" : undefined} className="nav-link">{text}</Link>
      ))}
    </nav>
  );
}

export function Stats({ items }: { items: { label: string; value: string; note?: string; warn?: boolean }[] }) {
  return (
    <dl className="mt-6 grid grid-cols-2 gap-4 xl:grid-cols-4">
      {items.map(({ label, value, note, warn }) => (
        <div key={label} className="panel p-5">
          <dt className="text-sm text-slate-400">{label}</dt>
          <dd className="mt-2 break-words text-2xl font-bold text-white">{value}</dd>
          {note && <dd className={`mt-1 text-sm ${warn ? "text-amber-300" : "text-slate-400"}`}>{note}</dd>}
        </div>
      ))}
    </dl>
  );
}
