"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useSaasSession } from "@/features/finance-saas/context/SaasSessionContext";
import { SaasAdminConsole } from "@/features/finance-saas/components/SaasAdminConsole";
import type { FinanceAccountWithCycle } from "@/features/finance/types";

export default function SuscriptoresAdminPage() {
  const router = useRouter();
  const { session, loading, refreshSession } = useSaasSession();
  const [liquidAccounts, setLiquidAccounts] = useState<FinanceAccountWithCycle[]>([]);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && session && !session.isOwner) {
      router.replace("/finanzas");
    }
  }, [loading, session, router]);

  useEffect(() => {
    if (!session?.isOwner) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/finance/overview", { cache: "no-store" });
        if (!res.ok) return;
        const body = (await res.json()) as {
          accounts?: FinanceAccountWithCycle[];
        };
        if (!cancelled && Array.isArray(body.accounts)) {
          setLiquidAccounts(
            body.accounts.filter((a) => a.account_type !== "credit_card")
          );
        }
      } catch {
        /* ignore non-fatal liquid account list load */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [session?.isOwner]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((cur) => (cur === msg ? null : cur));
    }, 4500);
  };

  if (loading || !session) {
    return (
      <div className="space-y-4 pb-8" aria-busy="true">
        <div className="h-12 w-64 rounded-xl bg-surface-soft animate-pulse" />
        <div className="h-64 rounded-2xl border border-line bg-surface-raised animate-pulse" />
      </div>
    );
  }

  if (!session.isOwner) {
    return null;
  }

  return (
    <div className="space-y-4">
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 lg:bottom-6 right-4 z-[80] max-w-sm rounded-xl border border-line-strong bg-surface-raised px-4 py-2.5 text-xs font-medium text-ink shadow-xl"
        >
          {toast}
        </div>
      )}
      <SaasAdminConsole
        liquidAccounts={liquidAccounts}
        onMutated={() => void refreshSession()}
        onToast={showToast}
      />
    </div>
  );
}
