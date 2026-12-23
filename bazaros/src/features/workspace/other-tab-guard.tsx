"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/format";
import { withBasePath } from "@/lib/config";

/**
 * The active business is a cookie shared by every tab, and Server Actions write to that business. When another tab
 * opens a different business, this tab is out of date: cover it, so nothing typed here is saved to the wrong shop.
 */
export function OtherTabGuard({ businessId, name }: { businessId: string; name: string }) {
  const { t } = useI18n();
  const [stale, setStale] = useState(false);

  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const channel = new BroadcastChannel("bazaros-active-business");
    channel.onmessage = (e) => setStale(e.data !== businessId);
    channel.postMessage(businessId);
    return () => channel.close();
  }, [businessId]);

  return (
    <Dialog open={stale}>
      <DialogContent hideClose data-testid="other-tab-dialog">
        <DialogTitle>{t.app.otherTab.title}</DialogTitle>
        <DialogDescription>{fill(t.app.otherTab.body, { name })}</DialogDescription>
        <div className="mt-5 flex justify-end">
          {/* A full load, so everything on the page belongs to the business that is open now */}
          <Button type="button" onClick={() => window.location.assign(withBasePath("/app"))}>{t.app.otherTab.action}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
