import Link from "next/link";

/** Rupantorsoft .auth-seg style tabs as links (server-rendered, shareable URLs). */
export function SegmentedLinks({ items, label }: { items: { href: string; label: string; current: boolean; testId?: string }[]; label: string }) {
  return (
    <nav aria-label={label} className="auth-seg mb-6 w-fit max-w-full grid-flow-col auto-cols-max grid-cols-none overflow-x-auto">
      {items.map((i) => (
        <Link key={i.href} href={i.href} className="auth-seg-item whitespace-nowrap px-5" aria-current={i.current ? "page" : undefined} data-testid={i.testId}>
          {i.label}
        </Link>
      ))}
    </nav>
  );
}
