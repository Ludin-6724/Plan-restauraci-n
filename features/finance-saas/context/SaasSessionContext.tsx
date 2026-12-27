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
import type { SaasSessionPayload } from "../types";
import {
  readCachedSaasSession,
  writeCachedSaasSession,
} from "../utils/session-cache";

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
  refreshSession: () => Promise<void>;
  /** Opens read-only "Mi Plan y Cuotas" overview modal (with CTA to activate/renew). */
  openPlanModal: () => void;
  /** Opens the transfer proof checkout modal directly. */
  openPaymentModal: () => void;
}

const SaasSessionContext = createContext<SaasSessionContextValue>({
  session: null,
  loading: false,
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

  const loadForCurrentUser = useCallback(async (uid: string) => {
    try {
      const res = await fetch("/api/saas/session", { cache: "no-store" });
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          writeCachedSaasSession(uid, null);
        }
        setSessionState(null);
        setFetchedForUserId(uid);
        return;
      }
      const payload = (await res.json()) as SaasSessionPayload;
      writeCachedSaasSession(uid, payload);
      setSessionState(payload);
      setFetchedForUserId(uid);
    } catch {
      setSessionState(null);
      setFetchedForUserId(uid);
    }
  }, []);

  // Starts immediately once Supabase userId is known — never waits for Bosque DataProvider.ready.
  // If a recent per-user sessionStorage entry exists, the UI unblocks immediately while this
  // effect silently revalidates against the server.
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/saas/session", { cache: "no-store" });
        if (cancelled) return;
        if (!res.ok) {
          if (res.status === 401 || res.status === 403) {
            writeCachedSaasSession(userId, null);
          }
          setSessionState(null);
          setFetchedForUserId(userId);
          return;
        }
        const payload = (await res.json()) as SaasSessionPayload;
        if (cancelled) return;
        writeCachedSaasSession(userId, payload);
        setSessionState(payload);
        setFetchedForUserId(userId);
      } catch {
        if (cancelled) return;
        // On transient network error, keep valid cached session if present instead of locking out offline
        setSessionState((prev) => prev ?? readCachedSaasSession(userId));
        setFetchedForUserId(userId);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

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
      refreshSession,
      openPlanModal,
      openPaymentModal,
    }),
    [effectiveSession, loading, refreshSession, openPlanModal, openPaymentModal]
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
