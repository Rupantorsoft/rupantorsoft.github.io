"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { AppSlug } from "@/lib/auth/claims";
import { APP_INFO } from "@/lib/console/apps";

/** Signs the person in to a product and goes there. */
export function OpenButton({ app, to, className, label, children }: { app: AppSlug; to?: "billing" | "admin"; className: string; label?: string; children: React.ReactNode }) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");

  // The Back button can bring this page back with its button still busy.
  useEffect(() => {
    const reset = (event: PageTransitionEvent) => event.persisted && setState("idle");
    addEventListener("pageshow", reset);
    return () => removeEventListener("pageshow", reset);
  }, []);

  async function open() {
    setState("busy");
    try {
      const response = await fetch(`/app/open/${app}${to ? `?to=${to}` : ""}`, { method: "POST" });
      if (response.status === 401) return router.push("/auth/login");
      if (!response.ok) throw new Error(`open ${app}: ${response.status}`);
      const { url, reachflow } = await response.json();
      // ReachFlow is a static site on this origin that keeps its session here (assets/js/reachflow/core.js).
      if (reachflow) localStorage.setItem("reachflow-auth", JSON.stringify(reachflow));
      location.assign(url);
    } catch (error) {
      console.error(error);
      setState("failed");
    }
  }

  return (
    <>
      <button type="button" onClick={open} disabled={state === "busy"} aria-busy={state === "busy"} aria-label={label} className={className}>
        {state === "busy" && <Loader2 aria-hidden className="size-4 shrink-0 animate-spin" />}
        {children}
      </button>
      {state === "failed" && (
        <p role="alert" className="notice-error mt-3">
          এখন খোলা যায়নি। আবার চেষ্টা করুন, অথবা{" "}
          <a href={APP_INFO[app].login} className="font-semibold underline underline-offset-2">
            সরাসরি লগইন করুন
          </a>
          ।
        </p>
      )}
    </>
  );
}
