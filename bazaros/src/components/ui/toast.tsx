"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { CircleAlert, CircleCheck } from "lucide-react";
import { cn } from "@/lib/utils";

type Tone = "success" | "error";

/** One short message at the bottom of the screen that goes away by itself. Render `toast` anywhere. */
export function useToast(duration = 6000) {
  const [current, setCurrent] = useState<{ text: string; tone: Tone; id: number } | null>(null);

  useEffect(() => {
    if (!current) return;
    const timer = setTimeout(() => setCurrent(null), duration);
    return () => clearTimeout(timer);
  }, [current, duration]);

  const Icon = current?.tone === "error" ? CircleAlert : CircleCheck;
  // In <body>, above dialogs (z-50): inside a blurred card "fixed" would mean the card, not the screen.
  const toast = current
    ? createPortal(
        <div className="pointer-events-none fixed inset-x-0 bottom-6 z-[60] flex justify-center px-4">
          <p
            key={current.id}
            role={current.tone === "error" ? "alert" : "status"}
            data-testid="toast"
            className={cn(
              "flex max-w-md items-center gap-3 rounded-xl bg-ink-800 px-4 py-3 text-sm text-white shadow-2xl ring-1 ring-inset animate-in fade-in-0 slide-in-from-bottom-2",
              current.tone === "error" ? "ring-rose-400/50" : "ring-emerald-400/50",
            )}
          >
            <Icon aria-hidden className={cn("size-5 shrink-0", current.tone === "error" ? "text-rose-300" : "text-emerald-300")} />
            <span className="min-w-0 break-words">{current.text}</span>
          </p>
        </div>,
        document.body,
      )
    : null;

  return { toast, showToast: (text: string, tone: Tone = "success") => setCurrent({ text, tone, id: Date.now() }) };
}
