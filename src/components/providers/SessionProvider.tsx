"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { apiGet } from "@/lib/client/fetcher";
import { guessTimezone } from "@/lib/utils";
import type { Entitlements, MeResponse } from "@/types/api";

interface SessionValue {
  me: MeResponse | null;
  loading: boolean;
  /** Re-fetches `/api/auth/me`. */
  refresh: () => Promise<void>;
  /** Optimistically replaces the cached session (after login/register). */
  setMe: (next: MeResponse) => void;
  /** Patches just the entitlements — used after a streamed answer lands. */
  setEntitlements: (next: Entitlements) => void;
  premium: boolean;
  questionsRemaining: number | null;
}

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({
  initial = null,
  children,
}: {
  initial?: MeResponse | null;
  children: React.ReactNode;
}) {
  const [me, setMeState] = useState<MeResponse | null>(initial);
  const [loading, setLoading] = useState(initial === null);
  const bootstrapped = useRef(initial !== null);

  const refresh = useCallback(async () => {
    try {
      const tz = guessTimezone();
      const next = await apiGet<MeResponse>(`/api/auth/me?tz=${encodeURIComponent(tz)}`);
      setMeState(next);
    } catch {
      // A failed refresh keeps the last good session rather than logging the
      // person out on a flaky network.
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (bootstrapped.current) return;
    bootstrapped.current = true;
    void refresh();
  }, [refresh]);

  const setMe = useCallback((next: MeResponse) => {
    setMeState(next);
    setLoading(false);
  }, []);

  const setEntitlements = useCallback((next: Entitlements) => {
    setMeState((prev) => (prev ? { ...prev, entitlements: next } : prev));
  }, []);

  const value = useMemo<SessionValue>(
    () => ({
      me,
      loading,
      refresh,
      setMe,
      setEntitlements,
      premium: me?.entitlements.premium ?? false,
      questionsRemaining: me?.entitlements.questionsRemaining ?? null,
    }),
    [me, loading, refresh, setMe, setEntitlements],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const ctx = useContext(SessionContext);
  if (!ctx) {
    throw new Error("useSession must be used inside <SessionProvider>");
  }
  return ctx;
}

/** Non-throwing variant for components that may render outside the app shell. */
export function useOptionalSession(): SessionValue | null {
  return useContext(SessionContext);
}
