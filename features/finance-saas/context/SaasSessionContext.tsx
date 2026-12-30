"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import dynamic from "next/dynamic";
import { useData } from "@/lib/data-context";
import { fetchWithTimeout } from "@/lib/boot-resilience";
import { shouldRenderColibriSaasShell } from "@/lib/pwa/app-surface";
import { isFinanceHost } from "@/lib/pwa/host-manifest";
import { getSession, onAuthStateEvent } from "@/lib/supabase/auth";
import type { SaasSessionPayload } from "../types";
import {
  readCachedSaasSession,
  writeCachedSaasSession,
} from "../utils/session-cache";

const SAAS_SESSION_TIMEOUT_MS = 7_000;
const SAAS_SESSION_RETRY_TIMEOUT_MS = 6_000;

const SubscriptionPlanModal = dynamic(
  () =>
    import("../components/SubscriptionPlanModal").then(
      (m) => m.SubscriptionPlanModal
    ),
  { ssr: false }
);

const TransferPaymentModal = dynamic(
  () =>
    import("../components/TransferPaymentModal").then(
      (m) => m.TransferPaymentModal
    ),
  { ssr: false }
);

interface SaasSessionContextValue {
  session: SaasSessionPayload | null;
  loading: boolean;
  /**
   * True when the current surface runs as Colibrí Finanzas SaaS (dedicated finance host
   * or authenticated non-owner customer). Single source of truth shared by Shell,
   * Floating Mascot Launcher, Assistant, and Finance Workspace to avoid Bosque copy leaks.
   */
  isColibriSaasMode: boolean;
  refreshSession: () => Promise<void>;
  /** Opens read-only "Mi Plan y Cuotas" overview modal (with CTA to activate/renew). */
  openPlanModal: () => void;
  /** Opens the transfer proof checkout modal directly. */
  openPaymentModal: () => void;
}

const SaasSessionContext = createContext<SaasSessionContextValue>({
  session: null,
  loading: false,
  isColibriSaasMode: false,
  refreshSession: async () => {},
  openPlanModal: () => {},
  openPaymentModal: () => {},
});

export function SaasSessionProvider({ children }: { children: ReactNode }) {
  const { user } = useData();
  const userId = user?.id ?? null;

  const [fetchedForUserId, setFetchedForUserId] = useState<string | null>(null);
  const [sessionState, setSessionState] = useState<SaasSessionPayload | null>(null);
  const [activeModal, setActiveModal] = useState<"none" | "plan" | "payment">("none");

  const cachedForUser = useMemo(() => readCachedSaasSession(userId), [userId]);

  const fetchSessionWithRetry = useCallback(
    async (
      uid: string,
      signal?: AbortSignal
    ): Promise<{
      status: "ok" | "unauthorized" | "error";
      payload: SaasSessionPayload | null;
    }> => {
      const attempt = async (timeoutMs: number) =>
        fetchWithTimeout(
          "/api/saas/session",
          { cache: "no-store", signal },
          timeoutMs
        );

      try {
        let res = await attempt(SAAS_SESSION_TIMEOUT_MS);
        // Close stale-cookie race during hard reload: wait briefly for browser token refresh and retry once.
        if (res.status === 401 && !signal?.aborted) {
          const refreshed = await getSession(3_000).catch(() => null);
          if (refreshed?.user?.id === uid && !signal?.aborted) {
            res = await attempt(SAAS_SESSION_RETRY_TIMEOUT_MS);
          }
        }
        if (!res.ok) {
          if (res.status === 401 || res.status === 403) {
            writeCachedSaasSession(uid, null);
            return { status: "unauthorized", payload: null };
          }
          return { status: "error", payload: null };
        }
        const payload = (await res.json()) as SaasSessionPayload;
        writeCachedSaasSession(uid, payload);
        return { status: "ok", payload };
      } catch {
        return { status: "error", payload: null };
      }
    },
    []
  );

  const loadForCurrentUser = useCallback(
    async (uid: string) => {
      const result = await fetchSessionWithRetry(uid);
      if (result.status === "ok") {
        setSessionState(result.payload);
      } else if (result.status === "unauthorized") {
        setSessionState(null);
      } else {
        setSessionState((prev) => prev ?? readCachedSaasSession(uid));
      }
      setFetchedForUserId(uid);
    },
    [fetchSessionWithRetry]
  );

  // Starts immediately once Supabase userId is known — never waits for Bosque DataProvider.ready.
  // Bounded timeout guarantees `loading` always settles, and TOKEN_REFRESHED self-heals stale-cookie races.
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    const controller = new AbortController();

    (async () => {
      const result = await fetchSessionWithRetry(userId, controller.signal);
      if (cancelled) return;
      if (result.status === "ok") {
        setSessionState(result.payload);
      } else if (result.status === "unauthorized") {
        setSessionState(null);
      } else {
        // On timeout or transient network error, keep valid cached session if present instead of locking out
        setSessionState((prev) => prev ?? readCachedSaasSession(userId));
      }
      setFetchedForUserId(userId);
    })();

    const unsubAuth = onAuthStateEvent((event, nextUser) => {
      if (
        cancelled ||
        event !== "TOKEN_REFRESHED" ||
        nextUser?.id !== userId
      ) {
        return;
      }
      void loadForCurrentUser(userId);
    });

    return () => {
      cancelled = true;
      controller.abort();
      unsubAuth();
    };
  }, [userId, fetchSessionWithRetry, loadForCurrentUser]);

  const refreshSession = useCallback(async () => {
    if (!userId) return;
    await loadForCurrentUser(userId);
  }, [userId, loadForCurrentUser]);

  const effectiveSession = userId
    ? fetchedForUserId === userId
      ? sessionState
      : cachedForUser
    : null;
  const loading = Boolean(userId && fetchedForUserId !== userId && !cachedForUser);

  const isDedicatedFinanceHost =
    typeof window !== "undefined" && isFinanceHost(window.location.host);
  const isColibriSaasMode = Boolean(
    isDedicatedFinanceHost ||
      (effectiveSession &&
        shouldRenderColibriSaasShell({
          isOwner: effectiveSession.isOwner,
          isDedicatedFinanceHost,
        }))
  );

  const openPlanModal = useCallback(() => {
    setActiveModal("plan");
  }, []);

  const openPaymentModal = useCallback(() => {
    setActiveModal("payment");
  }, []);

  const value = useMemo(
    () => ({
      session: effectiveSession,
      loading,
      isColibriSaasMode,
      refreshSession,
      openPlanModal,
      openPaymentModal,
    }),
    [
      effectiveSession,
      loading,
      isColibriSaasMode,
      refreshSession,
      openPlanModal,
      openPaymentModal,
    ]
  );

  return (
    <SaasSessionContext.Provider value={value}>
      {children}
      {activeModal === "plan" && effectiveSession && !effectiveSession.isOwner && (
        <SubscriptionPlanModal
          session={effectiveSession}
          onClose={() => setActiveModal("none")}
          onStartTransfer={() => setActiveModal("payment")}
          onSessionChanged={() => void refreshSession()}
        />
      )}
      {activeModal === "payment" && effectiveSession && !effectiveSession.isOwner && (
        <TransferPaymentModal
          bankDetails={effectiveSession.bankDetails}
          access={effectiveSession.access}
          quota={effectiveSession.quota}
          onClose={() => setActiveModal("none")}
          onBackToPlan={() => setActiveModal("plan")}
          onSubmitted={() => void refreshSession()}
        />
      )}
    </SaasSessionContext.Provider>
  );
}

export function useSaasSession(): SaasSessionContextValue {
  return useContext(SaasSessionContext);
}
