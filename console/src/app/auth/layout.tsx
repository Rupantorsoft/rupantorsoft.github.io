import Image from "next/image";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden">
      <div aria-hidden className="bg-grid pointer-events-none absolute inset-0 opacity-60" />
      <div aria-hidden className="bg-glow pointer-events-none absolute -left-40 top-20 size-[420px] opacity-50" />
      <div aria-hidden className="bg-glow pointer-events-none absolute -right-40 bottom-0 size-[360px] opacity-30" />
      <header className="relative border-b border-white/5">
        <div className="mx-auto max-w-6xl px-5 py-4">
          <a href="https://rupantorsoft.com/" className="inline-flex items-center gap-2.5" aria-label="Rupantorsoft হোম">
            <Image src="/auth/logo.webp" alt="" width={36} height={36} unoptimized />
            <span className="font-display text-lg font-bold tracking-tight text-white">
              Rupantor<span className="text-brand-400">soft</span>
            </span>
          </a>
        </div>
      </header>
      <main className="relative mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-5 py-10">{children}</main>
    </div>
  );
}
