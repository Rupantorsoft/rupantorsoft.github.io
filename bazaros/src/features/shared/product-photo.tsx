"use client";

import { useState } from "react";
import { productPhotoUrl } from "@/lib/product-photos";

/**
 * A product's photo, or `fallback` when it has none or it can't be loaded (offline, or replaced since this device
 * downloaded the catalog). Decorative: the product's name is always next to it.
 */
export function ProductPhoto({ path, className, fallback = null }: { path: string | null | undefined; className?: string; fallback?: React.ReactNode }) {
  const url = productPhotoUrl(path);
  const [failed, setFailed] = useState<string | null>(null);
  if (!url || failed === url) return fallback;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- already resized; comes straight from Supabase Storage
    <img
      // The error can happen before React is listening (server-rendered pages), so check once on mount too.
      ref={(el) => { if (el?.complete && el.naturalWidth === 0 && el.currentSrc) setFailed(url); }}
      src={url}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => setFailed(url)}
      className={className}
      data-testid="product-photo"
    />
  );
}
