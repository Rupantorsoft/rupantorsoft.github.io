"use client";

import { ErrorView } from "@/features/shared/error-view";

export default function ErrorPage(props: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorView {...props} />;
}
