"use client";

import { SessionProvider } from "./SessionProvider";
import { ToastProvider } from "@/components/ui/Toast";
import type { MeResponse } from "@/types/api";

/**
 * Single mount point for every client-side provider, so pages and layouts
 * only ever wrap in one component.
 */
export function AppProviders({
  initialSession = null,
  children,
}: {
  initialSession?: MeResponse | null;
  children: React.ReactNode;
}) {
  return (
    <ToastProvider>
      <SessionProvider initial={initialSession}>{children}</SessionProvider>
    </ToastProvider>
  );
}
