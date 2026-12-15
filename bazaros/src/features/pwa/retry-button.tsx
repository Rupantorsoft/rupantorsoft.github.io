"use client";

import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

export function RetryButton({ label }: { label: string }) {
  return (
    <Button type="button" variant="outline" onClick={() => location.reload()}>
      <RefreshCw aria-hidden />
      {label}
    </Button>
  );
}
