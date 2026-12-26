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
import { useData } from "@/lib/data-context";
import type { SaasSessionPayload } from "../types";
import { TransferPaymentModal } from "../components/TransferPaymentModal";

interface SaasSessionContextValue {
  session: SaasSessionPayload | null;
  loading: boolean;
  refreshSession: () => Promise<void>;
  openPaymentModal: () => void;
}

const SaasSessionContext = createContext<SaasSessionContextValue>({
  session: null,
  loading: false,
  refreshSession: async () => {},
  openPaymentModal: () => {},
});

export function SaasSessionProvider({ children }: { children: ReactNode }) {
  const { user, ready } = useData();
  const userId = user?.id ?? null;

  const [fetchedForUserId, setFetchedForUserId] = useState<string | null>(null);
  const [sessionState, setSessionState] = useState<SaasSessionPayload | null>(null);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);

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

  useEffect(() => {
    if (!ready || !userId) return;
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
  }, [ready, userId]);

  const refreshSession = useCallback(async () => {
    if (!userId) return;
    await loadForCurrentUser(userId);
  }, [userId, loadForCurrentUser]);

  const effectiveSession = userId && fetchedForUserId === userId ? sessionState : null;
  const loading = Boolean(ready && userId && fetchedForUserId !== userId);

  const openPaymentModal = useCallback(() => {
    setPaymentModalOpen(true);
  }, []);

  const value = useMemo(
    () => ({
      session: effectiveSession,
      loading,
      refreshSession,
      openPaymentModal,
    }),
    [effectiveSession, loading, refreshSession, openPaymentModal]
  );

  return (
    <SaasSessionContext.Provider value={value}>
      {children}
      {paymentModalOpen && effectiveSession && !effectiveSession.isOwner && (
        <TransferPaymentModal
          bankDetails={effectiveSession.bankDetails}
          access={effectiveSession.access}
          quota={effectiveSession.quota}
          onClose={() => setPaymentModalOpen(false)}
          onSubmitted={() => void refreshSession()}
        />
      )}
    </SaasSessionContext.Provider>
  );
}

export function useSaasSession(): SaasSessionContextValue {
  return useContext(SaasSessionContext);
}
