"use client";

import { useEffect, useRef, useState } from "react";
import { ImagePlus, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ProductPhoto } from "@/features/shared/product-photo";
import { useI18n } from "@/i18n/client";
import { preparePhoto } from "./prepare-photo";

/**
 * Choose, preview, change or remove a product's photo inside a form. The form gets the resized copy as `photo`
 * (never the original, which would be too big for a Server Action), and `photo_remove=1` to take the saved one off.
 */
export function PhotoField({ id, current = null, hint }: { id: string; current?: string | null; hint?: string }) {
  const { t } = useI18n();
  const picker = useRef<HTMLInputElement>(null);
  const carrier = useRef<HTMLInputElement>(null);
  const latest = useRef(0);
  const [preview, setPreview] = useState<string | null>(null);
  const [removed, setRemoved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  function carry(file: File | null) {
    const files = new DataTransfer();
    if (file) files.items.add(file);
    if (carrier.current) carrier.current.files = files.files;
    setPreview(file ? URL.createObjectURL(file) : null);
  }

  async function choose(file: File | undefined) {
    if (!file) return;
    const turn = ++latest.current;
    setBusy(true);
    setError(false);
    // The browser refuses to submit until this is cleared, so a quick Save can't leave the photo behind.
    picker.current?.setCustomValidity(t.inventory.photoPreparing);
    let ready: File | null = null;
    try {
      ready = await preparePhoto(file);
    } catch {
      // Not a picture, or a kind this browser can't open (e.g. HEIC in Chrome).
    }
    if (turn !== latest.current) return; // another photo was chosen meanwhile
    picker.current?.setCustomValidity("");
    setBusy(false);
    if (ready) {
      carry(ready);
      setRemoved(false);
    } else {
      setError(true);
    }
  }

  const saved = current && !removed ? current : null;
  const hasPhoto = Boolean(preview || saved);
  const placeholder = <ImagePlus aria-hidden className="size-7 text-slate-400" />;

  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-semibold text-slate-200">
        {t.inventory.photo} <span className="font-normal text-slate-400">({t.ui.optional})</span>
      </span>
      <div className="relative flex items-center gap-4">
        <span className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]">
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element -- a local preview (blob: address)
            <img src={preview} alt="" className="size-full object-cover" data-testid="photo-preview" />
          ) : (
            <ProductPhoto path={saved} className="size-full object-cover" fallback={placeholder} />
          )}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => picker.current?.click()}>
            {busy ? <Loader2 aria-hidden className="animate-spin" /> : <ImagePlus aria-hidden />}
            {busy ? t.inventory.photoPreparing : hasPhoto ? t.inventory.photoChange : t.inventory.photoAdd}
          </Button>
          {hasPhoto && !busy ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                carry(null);
                setRemoved(true);
                setError(false);
              }}
            >
              <Trash2 aria-hidden />
              {t.inventory.photoRemove}
            </Button>
          ) : null}
        </div>
        {/* Not display:none, so the browser can point at it when it refuses to submit. */}
        <input
          ref={picker}
          id={id}
          type="file"
          accept="image/*"
          tabIndex={-1}
          aria-label={t.inventory.photo}
          className="pointer-events-none absolute bottom-0 left-24 size-px opacity-0"
          onChange={(e) => {
            void choose(e.target.files?.[0]);
            e.target.value = ""; // so choosing the same file again still counts
          }}
        />
        <input ref={carrier} type="file" name="photo" hidden />
        {removed && current ? <input type="hidden" name="photo_remove" value="1" /> : null}
      </div>
      {error ? <p role="alert" className="text-xs text-rose-200">{t.inventory.photoUnreadable}</p> : null}
      {hint ? <p className="text-xs text-slate-400">{hint}</p> : null}
    </div>
  );
}
