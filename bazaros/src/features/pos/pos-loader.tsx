"use client";

import dynamic from "next/dynamic";
import { Loader2 } from "lucide-react";
import type { PosContext } from "./types";

// The POS lives on IndexedDB (Dexie), which only exists in the browser: render it client-side only.
const PosScreen = dynamic(() => import("./pos-screen").then((m) => m.PosScreen), {
  ssr: false,
  loading: () => (
    <div className="flex items-center gap-2 text-slate-400">
      <Loader2 aria-hidden className="size-4 animate-spin" />
    </div>
  ),
});

export function PosLoader({ ctx }: { ctx: PosContext }) {
  return <PosScreen ctx={ctx} />;
}
