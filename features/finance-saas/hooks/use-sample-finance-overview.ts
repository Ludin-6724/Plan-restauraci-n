"use client";

import { useSyncExternalStore } from "react";
import type { FinanceOverviewPayload } from "@/features/finance/types";
import {
  getCachedSampleFinanceOverview,
  getSamplePreviewActive,
  getSamplePreviewServer,
  subscribeSamplePreview,
} from "../utils/sample-workspace";

/**
 * Resolves the active `FinanceOverviewPayload` for the workspace, overlaying
 * a read-only in-memory sample workspace ONLY when explicitly requested AND
 * the user's real workspace is still empty (zero DB writes).
 */
export function useSampleAwareFinanceOverview(params: {
  realOverview: FinanceOverviewPayload | null;
  isSaasCustomer: boolean;
  loading: boolean;
  today: string;
}): {
  overview: FinanceOverviewPayload | null;
  isSampleMode: boolean;
} {
  const { realOverview, isSaasCustomer, loading, today } = params;
  const samplePreviewRequested = useSyncExternalStore(
    subscribeSamplePreview,
    getSamplePreviewActive,
    getSamplePreviewServer
  );

  const isRealWorkspaceEmpty = Boolean(
    isSaasCustomer &&
      !loading &&
      realOverview &&
      realOverview.accounts.length === 0 &&
      (realOverview.transactions ?? []).length === 0 &&
      realOverview.debts.length === 0
  );

  const isSampleMode = Boolean(samplePreviewRequested && isRealWorkspaceEmpty);
  const overview = isSampleMode
    ? getCachedSampleFinanceOverview(
        realOverview?.preferences.base_currency ?? "GTQ",
        today
      )
    : realOverview;

  return { overview, isSampleMode };
}
