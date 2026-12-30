"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { StatementOcrMatchedItem } from "@/app/api/finance/statement-ocr/route";
import type { AccountReconcileReasonCode } from "../utils/reconcile-rules";
import { useData } from "@/lib/data-context";
import { shiftYearMonth } from "../engine/billing-cycle";
import type {
  FinanceAccount,
  FinanceAccountType,
  FinanceCoachBriefing,
  FinanceCoachReport,
  FinanceDebtCategory,
  FinanceDebtStatus,
  FinanceInvestmentAssetType,
  FinanceInvoiceSource,
  FinanceOverviewPayload,
  FinanceReceivableCategory,
  FinanceReceivableStatus,
  FinanceRecurringAmountMode,
  FinanceRecurringFrequency,
  FinanceRecurringKind,
  FinanceRecurringStatus,
  FinanceTransaction,
  FinanceTxType,
  SatDeclarationStatus,
  StewardshipSnapshot,
} from "../types";

export interface StatementOcrResponse {
  sourceInstitution: string | null;
  summaryNote: string | null;
  extractionConfidence: "high" | "medium" | "low";
  items: StatementOcrMatchedItem[];
}

const SESSION_CACHE_PREFIX = "bosque:finance-overview:v2:";
const STALE_TIME_MS = 20_000;

interface CacheEntry {
  data: FinanceOverviewPayload;
  fetchedAt: number;
  stale: boolean;
}

const memoryCache = new Map<string, CacheEntry>();
const lastByUser = new Map<string, FinanceOverviewPayload>();
const inflightRequests = new Map<
  string,
  Promise<{ data: FinanceOverviewPayload | null; error: string | null }>
>();
const storeListeners = new Set<() => void>();

function emitStoreChange() {
  storeListeners.forEach((cb) => cb());
}

function subscribeOverviewStore(cb: () => void) {
  storeListeners.add(cb);
  return () => {
    storeListeners.delete(cb);
  };
}

function buildCacheKey(userScope: string, month: string, today: string): string {
  return `${userScope}|${month}|${today}`;
}

function readCachedEntry(cacheKey: string): CacheEntry | null {
  const mem = memoryCache.get(cacheKey);
  if (mem) return mem;
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(`${SESSION_CACHE_PREFIX}${cacheKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { data?: FinanceOverviewPayload; fetchedAt?: number };
    if (parsed?.data && typeof parsed.fetchedAt === "number") {
      const entry: CacheEntry = {
        data: parsed.data,
        fetchedAt: parsed.fetchedAt,
        stale: true,
      };
      memoryCache.set(cacheKey, entry);
      const userScope = cacheKey.split("|")[0] ?? "guest";
      if (!lastByUser.has(userScope)) {
        lastByUser.set(userScope, parsed.data);
      }
      return entry;
    }
  } catch {
    // Ignore restricted sessionStorage errors
  }
  return null;
}

export function subscribeLatestFinanceOverview(cb: () => void): () => void {
  return subscribeOverviewStore(cb);
}

export function getCachedLatestFinanceOverview(
  userId: string | null | undefined
): FinanceOverviewPayload | null {
  if (!userId) return null;
  return lastByUser.get(userId) ?? null;
}

function getOverviewSnapshot(
  cacheKey: string,
  userScope: string
): FinanceOverviewPayload | null {
  const exact = readCachedEntry(cacheKey);
  if (exact) return exact.data;
  return lastByUser.get(userScope) ?? null;
}

function writeCachedEntry(
  cacheKey: string,
  userScope: string,
  data: FinanceOverviewPayload
) {
  const entry: CacheEntry = {
    data,
    fetchedAt: Date.now(),
    stale: false,
  };
  memoryCache.set(cacheKey, entry);
  lastByUser.set(userScope, data);
  if (typeof window !== "undefined") {
    try {
      window.sessionStorage.setItem(
        `${SESSION_CACHE_PREFIX}${cacheKey}`,
        JSON.stringify({ data, fetchedAt: entry.fetchedAt })
      );
    } catch {
      // Ignore quota or privacy mode errors
    }
  }
  emitStoreChange();
}

function markAllCacheStale() {
  for (const [k, entry] of memoryCache.entries()) {
    memoryCache.set(k, { ...entry, stale: true });
  }
}

async function fetchOverviewDeduplicated(params: {
  cacheKey: string;
  userScope: string;
  month: string;
  today: string;
  force?: boolean;
}): Promise<{ data: FinanceOverviewPayload | null; error: string | null }> {
  const { cacheKey, userScope, month, today, force } = params;
  const existing = readCachedEntry(cacheKey);
  if (
    !force &&
    existing &&
    !existing.stale &&
    Date.now() - existing.fetchedAt < STALE_TIME_MS
  ) {
    return { data: existing.data, error: null };
  }

  const inflight = inflightRequests.get(cacheKey);
  if (inflight && !force) {
    return inflight;
  }

  const qs = new URLSearchParams({ month, today });
  const reqPromise = fetch(`/api/finance/overview?${qs.toString()}`, {
    cache: "no-store",
  })
    .then(async (res) => {
      if (res.status === 401) {
        return { data: null, error: null };
      }
      const json = (await res.json().catch(() => ({}))) as FinanceOverviewPayload & {
        error?: string;
      };
      if (!res.ok) {
        return {
          data: null,
          error: json.error || "No se pudo cargar tu resumen financiero.",
        };
      }
      writeCachedEntry(cacheKey, userScope, json);
      return { data: json, error: null };
    })
    .catch(() => ({
      data: null,
      error: "Error de conexión al cargar finanzas.",
    }))
    .finally(() => {
      inflightRequests.delete(cacheKey);
    });

  inflightRequests.set(cacheKey, reqPromise);
  return reqPromise;
}

export function notifyFinanceUpdated() {
  markAllCacheStale();
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("bosque:finance-updated"));
}

export type GuidedOnboardingStep = "liquid" | "card" | "obligations" | "guide";

export interface GuidedOnboardingLaunch {
  startStep: GuidedOnboardingStep;
  userName?: string;
}

export function openColibriForFinance(options?: {
  voice?: boolean;
  camera?: boolean;
  onboardingCapture?: boolean;
  autoSendPrompt?: string;
  guidedOnboarding?: GuidedOnboardingLaunch;
}) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent("bosque:open-colibri", {
      detail: {
        voice: Boolean(options?.voice),
        camera: Boolean(options?.camera),
        onboardingCapture: Boolean(options?.onboardingCapture),
        ...(options?.autoSendPrompt ? { autoSendPrompt: options.autoSendPrompt } : {}),
        ...(options?.guidedOnboarding
          ? { guidedOnboarding: options.guidedOnboarding }
          : {}),
      },
    })
  );
}

export function useFinanceOverview(params: { month: string; today: string }) {
  const { month, today } = params;
  const { user } = useData();
  const userScope = user?.id ?? "guest";
  const cacheKey = buildCacheKey(userScope, month, today);

  const overview = useSyncExternalStore(
    subscribeOverviewStore,
    () => getOverviewSnapshot(cacheKey, userScope),
    () => null
  );

  const [fetchedKey, setFetchedKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let active = true;
    const force = tick > 0;

    void fetchOverviewDeduplicated({
      cacheKey,
      userScope,
      month,
      today,
      force,
    }).then((result) => {
      if (!active) return;
      setError(result.error);
      setFetchedKey(cacheKey);
    });

    return () => {
      active = false;
    };
  }, [cacheKey, userScope, month, today, tick]);

  // Warm the previous month during idle time so "<" month navigation is instant
  useEffect(() => {
    if (!overview || overview.month !== month) return;
    const [y, m] = month.split("-").map(Number);
    if (!y || !m) return;
    const prev = shiftYearMonth(y, m, -1);
    const prevMonth = `${prev.year}-${String(prev.month).padStart(2, "0")}`;
    const prevKey = buildCacheKey(userScope, prevMonth, today);
    if (readCachedEntry(prevKey)) return;

    const warmPrev = () => {
      void fetchOverviewDeduplicated({
        cacheKey: prevKey,
        userScope,
        month: prevMonth,
        today,
      });
    };

    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(warmPrev, { timeout: 3000 });
      return () => w.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(warmPrev, 1800);
    return () => window.clearTimeout(timer);
  }, [overview, month, today, userScope]);

  useEffect(() => {
    const onUpdated = () => setTick((n) => n + 1);
    window.addEventListener("bosque:finance-updated", onUpdated);
    return () => window.removeEventListener("bosque:finance-updated", onUpdated);
  }, []);

  const refresh = useCallback(() => {
    markAllCacheStale();
    setTick((n) => n + 1);
  }, []);

  const loading = overview === null && fetchedKey !== cacheKey;
  const refreshing =
    overview !== null && (overview.month !== month || fetchedKey !== cacheKey);

  const mutate = useCallback(async (url: string, init: RequestInit) => {
    setSaving(true);
    try {
      const isFormData =
        typeof FormData !== "undefined" && init.body instanceof FormData;
      const res = await fetch(url, {
        ...init,
        headers: isFormData
          ? { ...(init.headers ?? {}) }
          : {
              "Content-Type": "application/json",
              ...(init.headers ?? {}),
            },
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(json.error || "No se pudo completar la operación.");
      }
      notifyFinanceUpdated();
      return json;
    } finally {
      setSaving(false);
    }
  }, []);

  const createTransaction = useCallback(
    (payload: {
      tx_type: FinanceTxType;
      amount: number;
      currency?: string;
      tx_date: string;
      account_id?: string | null;
      counterparty_account_id?: string | null;
      investment_id?: string | null;
      debt_id?: string | null;
      category_slug?: string | null;
      merchant?: string;
      description?: string;
      is_invoiced?: boolean;
      invoice_source?: FinanceInvoiceSource;
      invoice_reference?: string;
    }) => mutate("/api/finance/transactions", { method: "POST", body: JSON.stringify(payload) }),
    [mutate]
  );

  const updateTransaction = useCallback(
    (
      id: string,
      payload: Partial<{
        tx_type: FinanceTxType;
        amount: number;
        currency: string;
        tx_date: string;
        account_id: string | null;
        counterparty_account_id: string | null;
        investment_id: string | null;
        debt_id: string | null;
        category_slug: string | null;
        merchant: string;
        description: string;
        is_invoiced: boolean;
        invoice_source: FinanceInvoiceSource;
        invoice_reference: string;
      }>
    ) =>
      mutate(`/api/finance/transactions/${id}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    [mutate]
  );

  const deleteTransaction = useCallback(
    (id: string) => mutate(`/api/finance/transactions/${id}`, { method: "DELETE" }),
    [mutate]
  );

  const createAccount = useCallback(
    (payload: {
      name: string;
      account_type: FinanceAccountType;
      institution?: string;
      last4?: string;
      currency?: string;
      current_balance?: number;
      available_credit?: number | null;
      secondary_currency?: string | null;
      secondary_balance?: number;
      secondary_available_credit?: number | null;
      secondary_statement_balance?: number | null;
      secondary_minimum_payment?: number | null;
      credit_limit?: number | null;
      statement_balance?: number | null;
      minimum_payment?: number | null;
      monthly_interest_rate_pct?: number | null;
      cut_off_day?: number | null;
      payment_due_day?: number | null;
      reminder_days_before?: number[];
      cut_off_reminder_enabled?: boolean;
      last_statement_captured_at?: string | null;
      notes?: string;
      is_default?: boolean;
      is_favorite?: boolean;
      sort_order?: number;
      color_key?: string;
      today?: string;
    }) =>
      mutate("/api/finance/accounts", {
        method: "POST",
        body: JSON.stringify({ ...payload, today }),
      }),
    [mutate, today]
  );

  const updateAccount = useCallback(
    (id: string, payload: Record<string, unknown>) =>
      mutate(`/api/finance/accounts/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ ...payload, today }),
      }),
    [mutate, today]
  );

  const toggleAccountFavorite = useCallback(
    async (id: string, nextFavorite: boolean) => {
      const currentEntry = memoryCache.get(cacheKey);
      const prevData = currentEntry?.data ?? lastByUser.get(userScope) ?? null;

      if (prevData) {
        const patched: FinanceOverviewPayload = {
          ...prevData,
          accounts: prevData.accounts.map((acc) =>
            acc.id === id ? { ...acc, is_favorite: nextFavorite } : acc
          ),
        };
        writeCachedEntry(cacheKey, userScope, patched);
      }

      try {
        const res = await fetch(`/api/finance/accounts/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ is_favorite: nextFavorite, today }),
        });
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) {
          throw new Error(json.error || "No se pudo actualizar favorita.");
        }
        notifyFinanceUpdated();
      } catch (err) {
        if (prevData) {
          writeCachedEntry(cacheKey, userScope, prevData);
        }
        throw err;
      }
    },
    [cacheKey, userScope, today]
  );

  const updateAccountColor = useCallback(
    async (id: string, colorKey: string) => {
      const currentEntry = memoryCache.get(cacheKey);
      const prevData = currentEntry?.data ?? lastByUser.get(userScope) ?? null;

      if (prevData) {
        const patched: FinanceOverviewPayload = {
          ...prevData,
          accounts: prevData.accounts.map((acc) =>
            acc.id === id ? { ...acc, color_key: colorKey } : acc
          ),
        };
        writeCachedEntry(cacheKey, userScope, patched);
      }

      try {
        const res = await fetch(`/api/finance/accounts/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ color_key: colorKey, today }),
        });
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) {
          throw new Error(json.error || "No se pudo actualizar el color.");
        }
        notifyFinanceUpdated();
      } catch (err) {
        if (prevData) {
          writeCachedEntry(cacheKey, userScope, prevData);
        }
        throw err;
      }
    },
    [cacheKey, userScope, today]
  );

  const reconcileAccount = useCallback(
    (
      id: string,
      payload: {
        counted_balance: number;
        reason_code?: AccountReconcileReasonCode;
        counterparty_account_id?: string | null;
        notes?: string;
      }
    ) =>
      mutate(`/api/finance/accounts/${id}/reconcile`, {
        method: "POST",
        body: JSON.stringify({ ...payload, tx_date: today }),
      }),
    [mutate, today]
  );

  const markCardPaid = useCallback(
    (
      id: string,
      opts?: {
        payment_tier?: "full" | "minimum" | "custom";
        paid_amount?: number;
        secondary_paid_amount?: number;
        fx_rate_override?: number | null;
        secondary_source_amount?: number | null;
        from_account_id?: string | null;
      }
    ) =>
      mutate(`/api/finance/accounts/${id}`, {
        method: "PATCH",
        body: JSON.stringify({
          action: "mark_paid",
          payment_tier: opts?.payment_tier ?? "full",
          paid_amount: opts?.paid_amount,
          secondary_paid_amount: opts?.secondary_paid_amount,
          fx_rate_override: opts?.fx_rate_override ?? null,
          secondary_source_amount: opts?.secondary_source_amount ?? null,
          from_account_id: opts?.from_account_id ?? null,
          today,
        }),
      }),
    [mutate, today]
  );

  const scanStatementImage = useCallback(
    async (payload: {
      imageDataUrls?: string[];
      imageDataUrl?: string;
      targetAccountId?: string | null;
      hintText?: string | null;
    }): Promise<StatementOcrResponse> => {
      const res = await fetch("/api/finance/statement-ocr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => ({}))) as StatementOcrResponse & {
        error?: string;
      };
      if (!res.ok) {
        throw new Error(json.error || "No se pudo analizar la captura bancaria.");
      }
      return json;
    },
    []
  );

  const deleteAccount = useCallback(
    (id: string) => mutate(`/api/finance/accounts/${id}`, { method: "DELETE" }),
    [mutate]
  );

  const createRecurring = useCallback(
    (payload: {
      kind: FinanceRecurringKind;
      amount_mode?: FinanceRecurringAmountMode;
      name: string;
      amount?: number | null;
      currency?: string;
      category_slug?: string | null;
      account_id?: string | null;
      frequency?: FinanceRecurringFrequency;
      billing_day?: number | null;
      next_due_date?: string | null;
      total_installments?: number | null;
      paid_installments?: number;
      auto_log?: boolean;
      notes?: string;
    }) =>
      mutate("/api/finance/recurring", {
        method: "POST",
        body: JSON.stringify({ ...payload, today }),
      }),
    [mutate, today]
  );

  const updateRecurring = useCallback(
    (
      id: string,
      payload: Partial<{
        kind: FinanceRecurringKind;
        amount_mode: FinanceRecurringAmountMode;
        name: string;
        amount: number | null;
        currency: string;
        category_slug: string;
        account_id: string | null;
        frequency: FinanceRecurringFrequency;
        billing_day: number | null;
        next_due_date: string;
        auto_log: boolean;
        total_installments: number | null;
        paid_installments: number;
        status: FinanceRecurringStatus;
        notes: string;
      }>
    ) =>
      mutate(`/api/finance/recurring/${id}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    [mutate]
  );

  const markRecurringPaid = useCallback(
    (
      id: string,
      opts?:
        | boolean
        | {
            paid_amount?: number;
            from_account_id?: string | null;
            skip_account_balance?: boolean;
            currency?: string;
            notes?: string;
            log_transaction?: boolean;
            link_transaction_id?: string;
            tx_date?: string;
          }
    ) => {
      const normalized =
        typeof opts === "boolean" ? { log_transaction: opts } : (opts ?? {});
      return mutate(`/api/finance/recurring/${id}`, {
        method: "PATCH",
        body: JSON.stringify({
          action: "mark_paid",
          log_transaction: normalized.log_transaction ?? true,
          ...(normalized.link_transaction_id
            ? { link_transaction_id: normalized.link_transaction_id }
            : {}),
          ...(normalized.paid_amount !== undefined ? { paid_amount: normalized.paid_amount } : {}),
          ...(normalized.from_account_id !== undefined
            ? { from_account_id: normalized.from_account_id }
            : {}),
          ...(normalized.skip_account_balance !== undefined
            ? { skip_account_balance: normalized.skip_account_balance }
            : {}),
          ...(normalized.currency ? { currency: normalized.currency } : {}),
          ...(normalized.notes ? { notes: normalized.notes } : {}),
          today: normalized.tx_date ?? today,
        }),
      });
    },
    [mutate, today]
  );

  const deleteRecurring = useCallback(
    (id: string) => mutate(`/api/finance/recurring/${id}`, { method: "DELETE" }),
    [mutate]
  );

  const createInvestment = useCallback(
    (payload: {
      name: string;
      ticker?: string;
      asset_type?: FinanceInvestmentAssetType;
      platform?: string;
      currency?: string;
      source_account_id?: string | null;
      invested_capital?: number;
      current_value?: number;
      realized_gains?: number;
      dividends_received?: number;
      operating_expenses?: number;
      expected_monthly_yield?: number | null;
      yield_payout_day?: number | null;
      quantity?: number;
      notes?: string;
    }) =>
      mutate("/api/finance/investments", {
        method: "POST",
        body: JSON.stringify({ ...payload, today }),
      }),
    [mutate, today]
  );

  const updateInvestment = useCallback(
    (id: string, payload: Record<string, unknown>) =>
      mutate(`/api/finance/investments/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ ...payload, today }),
      }),
    [mutate, today]
  );

  const deleteInvestment = useCallback(
    (id: string) => mutate(`/api/finance/investments/${id}`, { method: "DELETE" }),
    [mutate]
  );

  const createDebt = useCallback(
    (payload: {
      creditor: string;
      title?: string;
      category?: FinanceDebtCategory;
      currency?: string;
      original_amount: number;
      remaining_balance?: number;
      due_date?: string | null;
      monthly_payment?: number | null;
      notes?: string;
    }) =>
      mutate("/api/finance/debts", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    [mutate]
  );

  const updateDebt = useCallback(
    (
      id: string,
      payload: Partial<{
        creditor: string;
        title: string;
        category: FinanceDebtCategory;
        currency: string;
        original_amount: number;
        remaining_balance: number;
        due_date: string | null;
        monthly_payment: number | null;
        status: FinanceDebtStatus;
        notes: string;
      }>
    ) =>
      mutate(`/api/finance/debts/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ action: "update", ...payload }),
      }),
    [mutate]
  );

  const recordDebtPayment = useCallback(
    (
      id: string,
      opts?: {
        paid_amount?: number;
        currency?: string;
        from_account_id?: string | null;
        tx_date?: string;
        notes?: string;
      }
    ) =>
      mutate(`/api/finance/debts/${id}`, {
        method: "PATCH",
        body: JSON.stringify({
          action: "record_payment",
          paid_amount: opts?.paid_amount,
          ...(opts?.currency ? { currency: opts.currency } : {}),
          from_account_id: opts?.from_account_id ?? null,
          tx_date: opts?.tx_date ?? today,
          notes: opts?.notes,
          today,
        }),
      }),
    [mutate, today]
  );

  const deleteDebt = useCallback(
    (id: string) => mutate(`/api/finance/debts/${id}`, { method: "DELETE" }),
    [mutate]
  );

  const createReceivable = useCallback(
    (payload: {
      client_name: string;
      project_title?: string;
      category?: FinanceReceivableCategory;
      currency?: string;
      original_amount: number;
      received_amount?: number;
      expected_date?: string | null;
      reminder_days_before?: number[];
      notes?: string;
    }) =>
      mutate("/api/finance/receivables", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    [mutate]
  );

  const updateReceivable = useCallback(
    (
      id: string,
      payload: Partial<{
        client_name: string;
        project_title: string;
        category: FinanceReceivableCategory;
        currency: string;
        original_amount: number;
        received_amount: number;
        remaining_amount: number;
        expected_date: string | null;
        status: FinanceReceivableStatus;
        notes: string;
      }>
    ) =>
      mutate(`/api/finance/receivables/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ action: "update", ...payload }),
      }),
    [mutate]
  );

  const collectReceivable = useCallback(
    (
      id: string,
      opts?: {
        collected_amount?: number;
        currency?: string;
        to_account_id?: string | null;
        tx_date?: string;
        notes?: string;
        is_invoiced?: boolean;
        invoice_source?: FinanceInvoiceSource;
        invoice_reference?: string;
      }
    ) =>
      mutate(`/api/finance/receivables/${id}`, {
        method: "PATCH",
        body: JSON.stringify({
          action: "collect",
          collected_amount: opts?.collected_amount,
          ...(opts?.currency ? { currency: opts.currency } : {}),
          to_account_id: opts?.to_account_id ?? null,
          tx_date: opts?.tx_date ?? today,
          notes: opts?.notes,
          ...(opts?.is_invoiced !== undefined ? { is_invoiced: opts.is_invoiced } : {}),
          ...(opts?.invoice_source !== undefined
            ? { invoice_source: opts.invoice_source }
            : {}),
          ...(opts?.invoice_reference !== undefined
            ? { invoice_reference: opts.invoice_reference }
            : {}),
          today,
        }),
      }) as Promise<{
        transaction?: FinanceTransaction;
      }>,
    [mutate, today]
  );

  const deleteReceivable = useCallback(
    (id: string) => mutate(`/api/finance/receivables/${id}`, { method: "DELETE" }),
    [mutate]
  );

  const updatePreferences = useCallback(
    (payload: Record<string, unknown>) =>
      mutate("/api/finance/preferences", {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    [mutate]
  );

  const fetchStewardshipReports = useCallback(async (): Promise<{
    snapshot: StewardshipSnapshot;
    reports: FinanceCoachReport[];
  }> => {
    const qs = new URLSearchParams({ today });
    const res = await fetch(`/api/finance/stewardship?${qs.toString()}`, {
      cache: "no-store",
    });
    const json = (await res.json().catch(() => ({}))) as {
      snapshot?: StewardshipSnapshot;
      reports?: FinanceCoachReport[];
      error?: string;
    };
    if (!res.ok || !json.snapshot) {
      throw new Error(json.error || "No se pudo cargar tu diagnóstico financiero.");
    }
    return { snapshot: json.snapshot, reports: json.reports ?? [] };
  }, [today]);

  const runStewardshipCoach = useCallback(
    async (opts?: {
      triggerKind?: "manual" | "income_event";
      incomingAmountInBase?: number | null;
    }): Promise<{
      snapshot: StewardshipSnapshot;
      report: FinanceCoachReport | null;
      briefing: FinanceCoachBriefing;
    }> => {
      const res = await fetch("/api/finance/stewardship", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          today,
          triggerKind: opts?.triggerKind ?? "manual",
          incomingAmountInBase: opts?.incomingAmountInBase ?? null,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        snapshot?: StewardshipSnapshot;
        report?: FinanceCoachReport | null;
        briefing?: FinanceCoachBriefing;
        error?: string;
      };
      if (!res.ok || !json.snapshot || !json.briefing) {
        throw new Error(json.error || "No se pudo ejecutar el análisis del Coach IA.");
      }
      return {
        snapshot: json.snapshot,
        report: json.report ?? null,
        briefing: json.briefing,
      };
    },
    [today]
  );

  const executeAutopilotPlan = useCallback(
    async (payload: {
      sourceAccountId: string | null;
      txDate: string;
      steps: Array<{
        id: string;
        bucket:
          | "giving"
          | "card_minimum"
          | "card_overlimit"
          | "card_contado"
          | "card_principal"
          | "recurring_essential"
          | "person_installment"
          | "person_snowball";
        targetKind: "giving" | "card" | "debt" | "recurring";
        targetId: string | null;
        label: string;
        amountInBase: number;
      }>;
    }) =>
      mutate("/api/finance/autopilot/execute", {
        method: "POST",
        body: JSON.stringify(payload),
      }) as Promise<{
        ok?: boolean;
        executedCount?: number;
        failedCount?: number;
        totalExecutedInBase?: number;
      }>,
    [mutate]
  );

  const saveCategoryBudgets = useCallback(
    async (
      budgets: Array<{ slug: string; monthly_budget: number | null; name?: string }>
    ) =>
      mutate("/api/finance/categories/budgets", {
        method: "PUT",
        body: JSON.stringify({ budgets }),
      }),
    [mutate]
  );

  const createSavingsGoal = useCallback(
    async (payload: {
      title: string;
      target_amount: number;
      current_amount?: number;
      currency?: string;
      target_date?: string | null;
      linked_account_id?: string | null;
      notes?: string;
    }) =>
      mutate("/api/finance/goals", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    [mutate]
  );

  const updateSavingsGoal = useCallback(
    async (
      id: string,
      payload: {
        title?: string;
        target_amount?: number;
        current_amount?: number;
        currency?: string;
        target_date?: string | null;
        linked_account_id?: string | null;
        status?: "active" | "completed" | "paused";
        notes?: string;
      }
    ) =>
      mutate(`/api/finance/goals/${id}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    [mutate]
  );

  const contributeSavingsGoal = useCallback(
    async (id: string, delta: number) =>
      mutate(`/api/finance/goals/${id}`, {
        method: "POST",
        body: JSON.stringify({ delta }),
      }),
    [mutate]
  );

  const deleteSavingsGoal = useCallback(
    async (id: string) =>
      mutate(`/api/finance/goals/${id}`, {
        method: "DELETE",
      }),
    [mutate]
  );

  const saveSatDeclaration = useCallback(
    (payload: {
      periodMonth: string;
      status: SatDeclarationStatus;
      paidTaxGtq?: number | null;
      satFormReference?: string;
      notes?: string;
      txDate?: string;
      logExpenseFromAccountId?: string | null;
      receiptFile?: File | null;
      removeReceipt?: boolean;
    }) => {
      if (payload.receiptFile) {
        const fd = new FormData();
        fd.append("periodMonth", payload.periodMonth);
        fd.append("status", payload.status);
        if (payload.paidTaxGtq !== undefined && payload.paidTaxGtq !== null) {
          fd.append("paidTaxGtq", String(payload.paidTaxGtq));
        }
        if (payload.satFormReference) {
          fd.append("satFormReference", payload.satFormReference);
        }
        if (payload.notes) {
          fd.append("notes", payload.notes);
        }
        if (payload.txDate) {
          fd.append("txDate", payload.txDate);
        }
        if (payload.logExpenseFromAccountId) {
          fd.append("logExpenseFromAccountId", payload.logExpenseFromAccountId);
        }
        if (payload.removeReceipt) {
          fd.append("removeReceipt", "true");
        }
        fd.append("file", payload.receiptFile);
        return mutate("/api/finance/sat-declarations", {
          method: "POST",
          body: fd,
        });
      }

      return mutate("/api/finance/sat-declarations", {
        method: "POST",
        body: JSON.stringify(payload),
      });
    },
    [mutate]
  );

  const ensureRecurrenteHoldingAccount = useCallback(
    () =>
      mutate("/api/finance/accounts/recurrente-holding", {
        method: "POST",
      }) as Promise<{ account?: FinanceAccount; created?: boolean }>,
    [mutate]
  );

  return {
    overview,
    loading,
    refreshing,
    error,
    saving,
    refresh,
    createTransaction,
    updateTransaction,
    deleteTransaction,
    createAccount,
    updateAccount,
    toggleAccountFavorite,
    updateAccountColor,
    reconcileAccount,
    markCardPaid,
    scanStatementImage,
    deleteAccount,
    createRecurring,
    updateRecurring,
    markRecurringPaid,
    deleteRecurring,
    createInvestment,
    updateInvestment,
    deleteInvestment,
    createDebt,
    updateDebt,
    recordDebtPayment,
    deleteDebt,
    createReceivable,
    updateReceivable,
    collectReceivable,
    deleteReceivable,
    saveCategoryBudgets,
    createSavingsGoal,
    updateSavingsGoal,
    contributeSavingsGoal,
    deleteSavingsGoal,
    updatePreferences,
    saveSatDeclaration,
    ensureRecurrenteHoldingAccount,
    fetchStewardshipReports,
    runStewardshipCoach,
    executeAutopilotPlan,
  };
}
