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

  const loadForCurrentUser = useCallback(async (uid: string) => {
    try {
      const res = await fetch("/api/saas/session", { cache: "no-store" });
      if (!res.ok) {
        setSessionState(null);
        setFetchedForUserId(uid);
        return;
      }
      const payload = (await res.json()) as SaasSessionPayload;
      setSessionState(payload);
      setFetchedForUserId(uid);
    } catch {
      setSessionState(null);
      setFetchedForUserId(uid);
    }
  }, []);

  // Starts immediately once Supabase userId is known — never waits for Bosque DataProvider.ready.
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/saas/session", { cache: "no-store" });
        if (cancelled) return;
        if (!res.ok) {
          setSessionState(null);
          setFetchedForUserId(userId);
          return;
        }
        const payload = (await res.json()) as SaasSessionPayload;
        if (cancelled) return;
        setSessionState(payload);
        setFetchedForUserId(userId);
      } catch {
        if (cancelled) return;
        setSessionState(null);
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

  const effectiveSession = userId && fetchedForUserId === userId ? sessionState : null;
  const loading = Boolean(userId && fetchedForUserId !== userId);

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
