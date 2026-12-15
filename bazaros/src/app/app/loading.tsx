/**
 * Shown instantly when moving between workspace pages, while the server fetches the next page's data.
 * (Next.js prefetches up to this boundary, so a click never leaves the old page frozen.)
 */
export default function WorkspaceLoading() {
  return (
    <div className="mx-auto max-w-6xl animate-pulse" aria-busy="true" aria-live="polite" data-testid="page-loading">
      <div className="mb-6 h-9 w-56 rounded-xl bg-white/[0.06]" />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="glass-card h-24 p-5">
            <div className="h-3 w-24 rounded bg-white/[0.06]" />
            <div className="mt-3 h-6 w-32 rounded bg-white/[0.08]" />
          </div>
        ))}
      </div>
      <div className="overflow-hidden rounded-2xl border border-white/[0.07] bg-ink-900/60">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="flex items-center gap-4 border-t border-white/5 px-4 py-4 first:border-t-0">
            <div className="h-3 w-28 rounded bg-white/[0.06]" />
            <div className="h-3 flex-1 rounded bg-white/[0.05]" />
            <div className="h-3 w-20 rounded bg-white/[0.06]" />
          </div>
        ))}
      </div>
    </div>
  );
}
