import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

export const metadata: Metadata = { title: "পেজটি পাওয়া যায়নি" };

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-5 py-10 text-center">
      <Image src="/auth/logo.webp" alt="" width={56} height={56} unoptimized />
      <p className="mt-6 font-display text-sm font-bold text-slate-400">404</p>
      <h1 className="mt-1 text-2xl font-bold text-white">পেজটি পাওয়া যায়নি</h1>
      <p className="mt-3 text-slate-400">ঠিকানাটি ভুল, অথবা পেজটি সরিয়ে ফেলা হয়েছে।</p>
      <Link href="/app" className="btn btn-primary mt-8 sm:w-auto">কনসোলে যান</Link>
      <a href="https://rupantorsoft.com/" className="mt-4 text-sm text-brand-300 hover:underline">Rupantorsoft হোম</a>
    </main>
  );
}
