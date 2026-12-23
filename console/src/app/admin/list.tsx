import Link from "next/link";
import { PAGE_SIZE } from "@/lib/admin/params";
import { count } from "@/lib/console/plan";

export function SearchForm({ q, label }: { q: string; label: string }) {
  return (
    <form role="search" className="mt-6 flex max-w-xl items-end gap-3">
      <label className="field flex-1">
        {label}
        <input name="q" type="search" defaultValue={q} maxLength={100} />
      </label>
      <button type="submit" className="btn btn-ghost w-auto">খুঁজুন</button>
    </form>
  );
}

/** Which rows are on screen, and links to the ones before and after. */
export function Pager({ path, params, offset, total }: { path: string; params: Record<string, string>; offset: number; total: number }) {
  const link = (to: number) => `${path}?${new URLSearchParams({ ...params, offset: String(to) })}`;
  if (total === 0) return <p className="panel mt-6 p-6 text-slate-400">কিছু পাওয়া যায়নি।</p>;
  return (
    <nav aria-label="পেজ" className="mt-4 flex items-center gap-4 text-sm text-slate-400">
      <span>
        মোট {count(total)}টির মধ্যে {count(Math.min(offset + 1, total))}–{count(Math.min(offset + PAGE_SIZE, total))}
      </span>
      {offset > 0 && <Link href={link(Math.max(offset - PAGE_SIZE, 0))} className="btn-small text-white">আগের</Link>}
      {offset + PAGE_SIZE < total && <Link href={link(offset + PAGE_SIZE)} className="btn-small text-white">পরের</Link>}
    </nav>
  );
}
