"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useI18n } from "@/i18n/client";

/** The login / sign-up segmented switch from the Rupantorsoft auth card. Keeps ?next= across the switch. */
export function AuthTabs() {
  const { t } = useI18n();
  const pathname = usePathname();
  const next = useSearchParams().get("next");
  const q = next ? `?next=${encodeURIComponent(next)}` : "";
  return (
    <nav className="auth-seg mb-7" aria-label={`${t.auth.loginTab} / ${t.auth.signupTab}`}>
      <Link href={`/login${q}`} className="auth-seg-item" aria-current={pathname === "/login" ? "page" : undefined}>
        {t.auth.loginTab}
      </Link>
      <Link href={`/signup${q}`} className="auth-seg-item" aria-current={pathname === "/signup" ? "page" : undefined}>
        {t.auth.signupTab}
      </Link>
    </nav>
  );
}
