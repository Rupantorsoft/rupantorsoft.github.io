import Link from "next/link";
import { HOME, safeNext } from "@/lib/auth/safe-next";
import { ERRORS, type ErrorKey } from "./errors";
import { AuthForm, type Mode } from "./form";

export type PageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** One login card: the login / signup switch, a heading and the form. */
export async function AuthCard({ mode, title, body, searchParams }: { mode: Mode; title: string; body: string } & PageProps) {
  const params = await searchParams;
  const target = safeNext(typeof params.next === "string" ? params.next : null);
  const next = target === HOME ? undefined : target;
  const query = next ? `?next=${encodeURIComponent(next)}` : "";
  const error = typeof params.error === "string" && Object.hasOwn(ERRORS, params.error) ? (params.error as ErrorKey) : undefined;
  return (
    <div className="auth-card">
      {mode === "login" || mode === "signup" ? (
        <nav className="auth-seg mb-7" aria-label="লগইন অথবা নতুন অ্যাকাউন্ট">
          <Link href={`/auth/login${query}`} className="auth-seg-item" aria-current={mode === "login" ? "page" : undefined}>
            লগইন
          </Link>
          <Link href={`/auth/signup${query}`} className="auth-seg-item" aria-current={mode === "signup" ? "page" : undefined}>
            নতুন অ্যাকাউন্ট
          </Link>
        </nav>
      ) : (
        <Link href="/auth/login" className="mb-5 inline-block text-sm text-brand-300 hover:underline">
          লগইনে ফিরুন
        </Link>
      )}
      <h1 className="text-2xl font-bold">{title}</h1>
      <p className="mb-6 mt-1 text-slate-400">{body}</p>
      <AuthForm key={mode} mode={mode} next={next} error={error} />
      <p className="mt-7 border-t border-white/5 pt-5 text-center text-xs leading-relaxed text-slate-500">
        চালিয়ে গেলে আপনি আমাদের{" "}
        <a href="https://rupantorsoft.com/privacy/" className="underline underline-offset-2 hover:text-slate-300">
          প্রাইভেসি পলিসি
        </a>{" "}
        মেনে নিচ্ছেন।
      </p>
    </div>
  );
}
