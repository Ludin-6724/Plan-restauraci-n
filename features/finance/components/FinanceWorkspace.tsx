"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentType,
} from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  BarChart3,
  Bell,
  Briefcase,
  CalendarCheck2,
  CalendarClock,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Compass,
  CreditCard,
  Download,
  ExternalLink,
  HandCoins,
  Info,
  Landmark,
  LineChart,
  Mic,
  Pause,
  Pencil,
  Play,
  Plus,
  Printer,
  Repeat,
  Search,
  Settings2,
  TrendingUp,
  Wallet,
  X,
} from "lucide-react";
import { GlassCard, PrimaryButton } from "@/components/ui/Glass";
import { todayISO } from "@/lib/plan-calendar";
import {
  FINANCE_ACCOUNT_TYPE_LABELS,
  FINANCE_ASSET_TYPE_LABELS,
  FINANCE_DEBT_CATEGORY_LABELS,
  FINANCE_RECURRING_FREQUENCY_LABELS,
  FINANCE_RECURRING_KIND_LABELS,
  FINANCE_TX_TYPE_LABELS,
  formatAccountDisplayName,
  formatMoney,
  getFinanceCategoryLabel,
  type FinanceAccountType,
  type FinanceAccountWithCycle,
  type FinanceDebtWithMetrics,
  type FinanceInvestmentWithMetrics,
  type FinanceReceivableCategory,
  type FinanceReceivableWithMetrics,
  type FinanceRecurringWithMetrics,
  type FinanceTransaction,
  type FinanceTxType,
} from "../types";
import {
  convertAmountBetweenCurrencies,
  convertToBaseCurrency,
  shiftYearMonth,
} from "../engine/billing-cycle";
import { INCOME_AUTOPILOT_MIN_THRESHOLD_BASE } from "../engine/income-autopilot";
import { WEEKLY_CLOSE_RITUAL_PROMPT } from "../engine/weekly-close-brief";
import {
  openColibriForFinance,
  useFinanceOverview,
} from "../hooks/use-finance-overview";
import {
  ExpenseCategoryDonut,
  MonthlyCashflowChart,
  WealthAndCoverageCard,
} from "./FinanceCharts";
import { ReceivablesSection } from "./ReceivablesSection";
import { ConfirmDeleteButton } from "./ConfirmDeleteButton";
import {
  AccountMonthlyLedgerPanel,
  LiquidAccountCard,
} from "./LiquidAccountCard";
import { DailyPulseAndBudgetsCard } from "./DailyPulseAndBudgetsCard";
import { SavingsGoalsPanel } from "./SavingsGoalsPanel";
import { computeAccountMonthlyActivity } from "../utils/account-monthly-activity";
import {
  computeCategoryBudgetProgress,
  computeCategoryMomComparisons,
  computeDailySafeToSpend,
} from "../utils/daily-safe-to-spend";
import { useSaasSession } from "@/features/finance-saas/context/SaasSessionContext";
import { ColibriFinanceOnboardingCard } from "@/features/finance-saas/components/ColibriFinanceOnboardingCard";
import {
  FINANCE_SHELL_ACTION_EVENT,
  formatShortDateEs,
  resolveFinanceTabParam,
  type FinanceShellAction,
  type FinanceTabId,
} from "@/features/finance-saas/navigation";

const WeeklyCloseDrawer = dynamic(
  () => import("./WeeklyCloseDrawer").then((m) => m.WeeklyCloseDrawer),
  { ssr: false }
);

const CategoryBudgetsModal = dynamic(
  () => import("./CategoryBudgetsModal").then((m) => m.CategoryBudgetsModal),
  { ssr: false }
);

const TransactionFormModal = dynamic(
  () => import("./FinanceModals").then((m) => m.TransactionFormModal),
  { ssr: false }
);
const AccountFormModal = dynamic(
  () => import("./FinanceModals").then((m) => m.AccountFormModal),
  { ssr: false }
);
const CardPaymentModal = dynamic(
  () => import("./FinanceModals").then((m) => m.CardPaymentModal),
  { ssr: false }
);
const DebtFormModal = dynamic(
  () => import("./FinanceModals").then((m) => m.DebtFormModal),
  { ssr: false }
);
const DebtPaymentModal = dynamic(
  () => import("./FinanceModals").then((m) => m.DebtPaymentModal),
  { ssr: false }
);
const RecurringFormModal = dynamic(
  () => import("./FinanceModals").then((m) => m.RecurringFormModal),
  { ssr: false }
);
const RecurringPaymentModal = dynamic(
  () => import("./FinanceModals").then((m) => m.RecurringPaymentModal),
  { ssr: false }
);
const InvestmentFormModal = dynamic(
  () => import("./FinanceModals").then((m) => m.InvestmentFormModal),
  { ssr: false }
);
const FinancePrefsModal = dynamic(
  () => import("./FinanceModals").then((m) => m.FinancePrefsModal),
  { ssr: false }
);
const StatementScannerModal = dynamic(
  () => import("./StatementScannerModal").then((m) => m.StatementScannerModal),
  { ssr: false }
);
const IncomeAutopilotModal = dynamic(
  () => import("./IncomeAutopilotModal").then((m) => m.IncomeAutopilotModal),
  { ssr: false }
);
const ReceivableFormModal = dynamic(
  () => import("./ReceivableModals").then((m) => m.ReceivableFormModal),
  { ssr: false }
);
const ReceivableCollectionModal = dynamic(
  () => import("./ReceivableModals").then((m) => m.ReceivableCollectionModal),
  { ssr: false }
);
const SatTaxCard = dynamic(
  () => import("./SatTaxCard").then((m) => m.SatTaxCard),
  { ssr: false }
);
const StewardshipPanel = dynamic(
  () => import("./StewardshipPanel").then((m) => m.StewardshipPanel),
  {
    ssr: false,
    loading: () => (
      <GlassCard className="space-y-3 animate-pulse">
        <div className="h-5 w-48 rounded bg-surface-soft" />
        <div className="h-24 w-full rounded-xl bg-surface-soft" />
      </GlassCard>
    ),
  }
);

type FinanceTab = FinanceTabId;

type TabIcon = ComponentType<{ size?: number; className?: string }>;

const TABS: Array<{ id: FinanceTab; label: string; icon: TabIcon }> = [
  { id: "resumen", label: "Resumen", icon: BarChart3 },
  { id: "movimientos", label: "Movimientos", icon: ArrowLeftRight },
  { id: "tarjetas", label: "Cuentas", icon: CreditCard },
  { id: "cobrar", label: "Por cobrar", icon: Briefcase },
  { id: "deudas", label: "Deudas", icon: HandCoins },
  { id: "suscripciones", label: "Recurrentes", icon: Repeat },
  { id: "inversiones", label: "Inversiones", icon: TrendingUp },
  { id: "estrategia", label: "Plan IA", icon: Compass },
];

const COLIBRI_VOICE_EXAMPLES = [
  "«Mi capital actual es Q15,000 en mi cuenta BI»",
  "«Registra energía eléctrica como gasto recurrente variable el día 15»",
  "«Ya pagué Q485 de energía eléctrica desde mi cuenta BI»",
  "«Le debo Q2,500 a Carlos, se lo pago el 15 de enero»",
  "«Gasté Q85 en almuerzo con la 4532»",
  "«Me entraron Q3,500 por un trabajo de desarrollo»",
];

const DISPLAY_CUR_STORAGE_KEY = "bosque:finance-display-currency:v1";

function subscribeDisplayCurrency(cb: () => void) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("bosque:finance-display-cur", cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener("bosque:finance-display-cur", cb);
    window.removeEventListener("storage", cb);
  };
}

function getDisplayCurrencySnapshot(): "GTQ" | "USD" | null {
  if (typeof window === "undefined") return null;
  try {
    const v = window.localStorage.getItem(DISPLAY_CUR_STORAGE_KEY);
    return v === "GTQ" || v === "USD" ? v : null;
  } catch {
    return null;
  }
}

function setStoredDisplayCurrency(cur: "GTQ" | "USD") {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(DISPLAY_CUR_STORAGE_KEY, cur);
  } catch {
    // Ignore restricted storage environments
  }
  window.dispatchEvent(new CustomEvent("bosque:finance-display-cur"));
}

function syncFinanceUrlParams(patch: Record<string, string | null>) {
  if (typeof window === "undefined") return;
  try {
    const url = new URL(window.location.href);
    for (const [key, value] of Object.entries(patch)) {
      if (!value) {
        url.searchParams.delete(key);
      } else {
        url.searchParams.set(key, value);
      }
    }
    window.history.replaceState(null, "", url.toString());
  } catch {
    // Ignore history restrictions
  }
}

function formatMonthLabelEs(monthYm: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(monthYm);
  if (!m) return monthYm;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, 15));
  const raw = new Intl.DateTimeFormat("es-GT", {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  }).format(dt);
  const clean = raw.replace(/\s+de\s+/i, " ");
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

function txDirectionTone(
  txType: FinanceTxType,
  tags?: string[]
): {
  sign: string;
  colorClass: string;
  badgeClass: string;
} {
  if (txType === "balance_adjustment") {
    const isShortfall = Boolean(tags?.includes("faltante"));
    return isShortfall
      ? {
          sign: "-",
          colorClass: "text-warning",
          badgeClass: "bg-warning-soft text-warning border-warning-line",
        }
      : {
          sign: "+",
          colorClass: "text-success",
          badgeClass: "bg-success-soft text-success border-success-line",
        };
  }
  if (txType === "investment_loss" || txType === "investment_expense") {
    return {
      sign: "-",
      colorClass: "text-danger-text",
      badgeClass: "bg-danger-soft text-danger-text border-danger-line",
    };
  }
  if (txType === "income" || txType === "investment_yield" || txType === "investment_sell") {
    return {
      sign: "+",
      colorClass: "text-success",
      badgeClass: "bg-success-soft text-success border-success-line",
    };
  }
  if (txType === "expense" || txType === "investment_buy") {
    return {
      sign: "-",
      colorClass: "text-ink",
      badgeClass: "bg-surface-soft text-muted border-line",
    };
  }
  return {
    sign: "",
    colorClass: "text-primary-bright",
    badgeClass: "bg-primary/14 text-primary-bright border-primary/40",
  };
}

function downloadTransactionsCsv(
  transactions: FinanceTransaction[],
  accountMap: Map<string, FinanceAccountWithCycle>,
  month: string
) {
  const headers = [
    "Fecha",
    "Tipo",
    "Monto",
    "Moneda",
    "Equivalente Base",
    "Categoría",
    "Concepto",
    "Cuenta",
    "Nota",
  ];
  const escape = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const rows = transactions.map((tx) => {
    const acc = tx.account_id ? accountMap.get(tx.account_id) : null;
    return [
      tx.tx_date,
      FINANCE_TX_TYPE_LABELS[tx.tx_type],
      tx.amount.toFixed(2),
      tx.currency,
      tx.amount_in_base.toFixed(2),
      getFinanceCategoryLabel(tx.category_slug),
      tx.merchant,
      acc ? formatAccountDisplayName(acc) : "",
      tx.description,
    ]
      .map(escape)
      .join(",");
  });
  const csv = [headers.join(","), ...rows].join("\n");
  const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `finanzas-${month}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function FinanceWorkspace() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const today = todayISO();
  const scanCardParam = searchParams.get("scanCard");
  const tab: FinanceTab = resolveFinanceTabParam(
    searchParams.get("tab"),
    searchParams.get("subtab"),
    scanCardParam
  );

  const monthParam = searchParams.get("month");
  const month =
    monthParam && /^\d{4}-\d{2}$/.test(monthParam)
      ? monthParam
      : today.slice(0, 7);

  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [weeklyCloseOpen, setWeeklyCloseOpen] = useState(false);
  const [budgetsModalOpen, setBudgetsModalOpen] = useState(false);
  const [dismissedRitualParam, setDismissedRitualParam] = useState<string | null>(null);
  const [resumenView, setResumenView] = useState<"hoy" | "analisis">("hoy");
  const [showAllRadar, setShowAllRadar] = useState(false);
  const [toastPaused, setToastPaused] = useState(false);
  const [showVoiceExamples, setShowVoiceExamples] = useState<boolean | null>(null);
  const quickAddRef = useRef<HTMLDivElement>(null);
  const quickAddTriggerRef = useRef<HTMLButtonElement>(null);
  const txSearchInputRef = useRef<HTMLInputElement>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const voiceShortcutHandledRef = useRef(false);
  const billingHandledRef = useRef<string | null>(null);

  const ritualParam = searchParams.get("ritual");
  const activeWeeklyCloseOpen =
    weeklyCloseOpen ||
    (ritualParam === "cierre-semanal" && dismissedRitualParam !== ritualParam);

  // Honor PWA Home Screen voice shortcut (/finanzas?voice=1&source=shortcut)
  const voiceParam = searchParams.get("voice");
  useEffect(() => {
    if (voiceParam !== "1" || voiceShortcutHandledRef.current) return;
    voiceShortcutHandledRef.current = true;
    openColibriForFinance({ voice: true });
    syncFinanceUrlParams({ voice: null, source: null });
  }, [voiceParam]);

  const selectTab = useCallback(
    (nextTab: FinanceTab, overrides?: Record<string, string | null>) => {
      const params = new URLSearchParams(searchParams.toString());
      if (nextTab === "resumen") {
        params.delete("tab");
      } else {
        params.set("tab", nextTab);
      }
      params.delete("subtab");
      params.delete("scanCard");
      if (overrides) {
        for (const [k, v] of Object.entries(overrides)) {
          if (v === null || v === "" || v === "all") params.delete(k);
          else params.set(k, v);
        }
      }
      const qs = params.toString();
      router.push(qs ? `/finanzas?${qs}` : "/finanzas", { scroll: false });
    },
    [router, searchParams]
  );

  const replaceFinanceParams = useCallback(
    (updates: Record<string, string | null>) => {
      const params = new URLSearchParams(searchParams.toString());
      for (const [k, v] of Object.entries(updates)) {
        if (v === null || v === "" || v === "all") params.delete(k);
        else params.set(k, v);
      }
      const qs = params.toString();
      router.replace(qs ? `/finanzas?${qs}` : "/finanzas", { scroll: false });
    },
    [router, searchParams]
  );

  const selectMonth = useCallback(
    (nextMonth: string) => {
      const params = new URLSearchParams(searchParams.toString());
      if (nextMonth === todayISO().slice(0, 7)) {
        params.delete("month");
      } else {
        params.set("month", nextMonth);
      }
      const qs = params.toString();
      router.replace(qs ? `/finanzas?${qs}` : "/finanzas", { scroll: false });
    },
    [router, searchParams]
  );

  useEffect(() => {
    if (!quickAddOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (quickAddRef.current && !quickAddRef.current.contains(e.target as Node)) {
        setQuickAddOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setQuickAddOpen(false);
        quickAddTriggerRef.current?.focus();
      }
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [quickAddOpen]);

  // Modal states
  const [showLibreInfo, setShowLibreInfo] = useState(false);
  const [txModal, setTxModal] = useState<{
    open: boolean;
    editing: FinanceTransaction | null;
    preset?: {
      tx_type?: FinanceTxType;
      amount?: number;
      currency?: string;
      account_id?: string | null;
      counterparty_account_id?: string | null;
      merchant?: string;
      description?: string;
    } | null;
  }>({ open: false, editing: null, preset: null });
  const [accountModal, setAccountModal] = useState<{
    open: boolean;
    editing: FinanceAccountWithCycle | null;
    defaultType?: FinanceAccountType;
  }>({ open: false, editing: null });
  const [debtModal, setDebtModal] = useState<{
    open: boolean;
    editing: FinanceDebtWithMetrics | null;
  }>({ open: false, editing: null });
  const [debtPaymentModal, setDebtPaymentModal] = useState<{
    debt: FinanceDebtWithMetrics;
    prefillFull?: boolean;
  } | null>(null);
  const [receivableModal, setReceivableModal] = useState<{
    open: boolean;
    editing: FinanceReceivableWithMetrics | null;
    defaultCategory?: FinanceReceivableCategory;
    defaultRecurring?: boolean;
  }>({ open: false, editing: null });
  const [receivableCollectModal, setReceivableCollectModal] =
    useState<FinanceReceivableWithMetrics | null>(null);
  const [recurringModal, setRecurringModal] = useState<{
    open: boolean;
    editing: FinanceRecurringWithMetrics | null;
  }>({ open: false, editing: null });
  const [recurringPaymentModal, setRecurringPaymentModal] =
    useState<FinanceRecurringWithMetrics | null>(null);
  const [dismissedPayRecurringParam, setDismissedPayRecurringParam] = useState<string | null>(null);
  const [investmentModal, setInvestmentModal] = useState<{
    open: boolean;
    editing: FinanceInvestmentWithMetrics | null;
  }>({ open: false, editing: null });
  const [scannerModal, setScannerModal] = useState<{
    open: boolean;
    targetAccount: FinanceAccountWithCycle | null;
  }>({ open: false, targetAccount: null });
  const [dismissedScanCardParam, setDismissedScanCardParam] = useState<string | null>(null);
  const [cardPaymentModal, setCardPaymentModal] = useState<{
    card: FinanceAccountWithCycle;
    initialTier: "full" | "minimum" | "custom";
  } | null>(null);
  const [autopilotPrompt, setAutopilotPrompt] = useState<{
    amountInBase: number;
    sourceAccountId: string | null;
    label?: string;
  } | null>(null);
  const [dismissedAutopilotParam, setDismissedAutopilotParam] = useState<string | null>(null);
  const [prefsModalOpen, setPrefsModalOpen] = useState(false);

  // Cash reconciliation ("Arqueo de caja") inline state for Capital actual accounts
  const [quickBalanceAcc, setQuickBalanceAcc] = useState<FinanceAccountWithCycle | null>(null);
  const [quickBalanceValue, setQuickBalanceValue] = useState("");
  const [quickBalanceNote, setQuickBalanceNote] = useState("");
  const [expandedAccountLedgers, setExpandedAccountLedgers] = useState<Record<string, boolean>>({});
  const toggleAccountLedger = (accountId: string) => {
    setExpandedAccountLedgers((prev) => ({
      ...prev,
      [accountId]: !prev[accountId],
    }));
  };
  const openAccountMovements = (accountId: string) => {
    replaceFinanceParams({
      tab: "movimientos",
      account: accountId,
      q: null,
      type: null,
      category: null,
    });
  };

  // Quick inline action form for an investment (contribute / record_yield / record_loss / record_expense / withdraw / update_value)
  const [quickInvAction, setQuickInvAction] = useState<{
    investment: FinanceInvestmentWithMetrics;
    mode:
      | "contribute"
      | "record_yield"
      | "record_loss"
      | "record_expense"
      | "withdraw"
      | "update_value";
  } | null>(null);
  const [quickInvAmount, setQuickInvAmount] = useState("");
  const [quickInvIsDividend, setQuickInvIsDividend] = useState(false);
  const [quickInvAccountId, setQuickInvAccountId] = useState("");
  const [quickInvNote, setQuickInvNote] = useState("");

  // Movement filters derived reactively from URL query params (Back/Forward & drilldown safe)
  const txSearch = searchParams.get("q") ?? "";
  const txTypeFilter = searchParams.get("type") ?? "all";
  const txAccountFilter = searchParams.get("account") ?? "all";
  const txCategoryFilter = searchParams.get("category") ?? "all";
  const rawSort = searchParams.get("sort");
  const txSort: "date_desc" | "amount_desc" | "amount_asc" =
    rawSort === "amount_desc" || rawSort === "amount_asc" ? rawSort : "date_desc";

  const hasActiveTxFilters = Boolean(
    txSearch.trim() ||
      txTypeFilter !== "all" ||
      txAccountFilter !== "all" ||
      txCategoryFilter !== "all" ||
      txSort !== "date_desc"
  );

  const updateTxSearch = (value: string) => {
    replaceFinanceParams({ q: value.trim() ? value : null });
  };

  const updateTxTypeFilter = (value: string) => {
    replaceFinanceParams({ type: value === "all" ? null : value });
  };

  const updateTxAccountFilter = (value: string) => {
    replaceFinanceParams({ account: value === "all" ? null : value });
  };

  const updateTxCategoryFilter = (value: string) => {
    replaceFinanceParams({ category: value === "all" ? null : value });
  };

  const updateTxSort = (value: "date_desc" | "amount_desc" | "amount_asc") => {
    replaceFinanceParams({ sort: value === "date_desc" ? null : value });
  };

  const clearTxFilters = () => {
    replaceFinanceParams({
      q: null,
      type: null,
      account: null,
      category: null,
      sort: null,
    });
  };
  const [actionToast, setActionToast] = useState<{
    message: string;
    undo?: () => Promise<void>;
  } | null>(null);

  const storedDisplayCur = useSyncExternalStore(
    subscribeDisplayCurrency,
    getDisplayCurrencySnapshot,
    () => null
  );

  const {
    session: saasSession,
    refreshSession: refreshSaasSession,
    openPaymentModal,
  } = useSaasSession();
  const isOwner = Boolean(saasSession?.isOwner);
  const isSaasCustomer = Boolean(saasSession && !saasSession.isOwner);

  const {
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
  } = useFinanceOverview({ month, today });

  const baseCur = overview?.preferences.base_currency ?? "GTQ";
  const fxRates = useMemo(
    () => overview?.preferences.fx_rates ?? { USD: 7.75 },
    [overview]
  );
  const displayCur = storedDisplayCur ?? baseCur;

  const fmtDisplay = (
    amountInBase: number,
    options?: { signed?: boolean; compact?: boolean }
  ) =>
    formatMoney(
      convertAmountBetweenCurrencies(
        amountInBase,
        baseCur,
        displayCur,
        baseCur,
        fxRates
      ),
      displayCur,
      options
    );

  const fmtEquivalentInDisplay = (amount: number, itemCur: string) =>
    formatMoney(
      convertAmountBetweenCurrencies(amount, itemCur, displayCur, baseCur, fxRates),
      displayCur
    );
  const accounts = useMemo(() => overview?.accounts ?? [], [overview]);
  const debts = useMemo(() => overview?.debts ?? [], [overview]);
  const receivables = useMemo(() => overview?.receivables ?? [], [overview]);
  const activeReceivablesCount = useMemo(
    () =>
      receivables.filter((r) => r.status === "pending" || r.status === "partial").length,
    [receivables]
  );
  const recurringIncomes = useMemo(
    () =>
      (overview?.recurring ?? []).filter(
        (r) => r.status === "active" && r.kind === "income"
      ),
    [overview]
  );
  const hasWeeklyCloseAttention = useMemo(() => {
    const hasVar7d = (overview?.recurring ?? []).some(
      (r) => r.status === "active" && r.kind !== "income" && r.isVariable && r.daysUntilDue <= 7
    );
    const hasOverdueRecbl = receivables.some(
      (r) =>
        (r.status === "pending" || r.status === "partial") &&
        r.daysUntilExpected !== null &&
        r.daysUntilExpected <= 0
    );
    return hasVar7d || hasOverdueRecbl;
  }, [overview, receivables]);
  const accountMap = useMemo(
    () => new Map(accounts.map((a) => [a.id, a])),
    [accounts]
  );

  // Derive statement scanner open state when arriving from a cut-off / payment reminder link (?scanCard=<id>)
  const activeScannerModal = scannerModal.open
    ? scannerModal
    : !scanCardParam || dismissedScanCardParam === scanCardParam || loading
      ? { open: false, targetAccount: null as FinanceAccountWithCycle | null }
      : {
          open: true,
          targetAccount: accounts.find((a) => a.id === scanCardParam) ?? null,
        };

  // Derive Income Autopilot modal state when arriving from Colibrí income receipt (?autopilotAmount=...)
  const autopilotAmountParam = searchParams.get("autopilotAmount");
  const autopilotAccountParam = searchParams.get("autopilotAccount");
  const activeAutopilotModal = useMemo(() => {
    if (autopilotPrompt) return autopilotPrompt;
    if (
      !autopilotAmountParam ||
      dismissedAutopilotParam === autopilotAmountParam ||
      !overview
    ) {
      return null;
    }
    const parsed = Number(autopilotAmountParam);
    if (!Number.isFinite(parsed) || parsed <= 0) return null;
    return {
      amountInBase: parsed,
      sourceAccountId: autopilotAccountParam || null,
      label: "Ingreso registrado",
    };
  }, [
    autopilotPrompt,
    autopilotAmountParam,
    autopilotAccountParam,
    dismissedAutopilotParam,
    overview,
  ]);

  // Derive modal open state when arriving from a push reminder link (?payRecurring=<id>)
  const payRecurringParam = searchParams.get("payRecurring");
  const activeRecurringPaymentModal = useMemo(() => {
    if (recurringPaymentModal) return recurringPaymentModal;
    if (!payRecurringParam || dismissedPayRecurringParam === payRecurringParam || !overview) {
      return null;
    }
    return overview.recurring.find((r) => r.id === payRecurringParam) ?? null;
  }, [recurringPaymentModal, payRecurringParam, dismissedPayRecurringParam, overview]);

  const liquidAccounts = useMemo(
    () =>
      accounts.filter(
        (a) =>
          a.account_type === "checking" ||
          a.account_type === "savings" ||
          a.account_type === "cash"
      ),
    [accounts]
  );
  const investmentCashAccounts = useMemo(
    () => accounts.filter((a) => a.account_type === "investment"),
    [accounts]
  );
  const creditCards = useMemo(
    () => accounts.filter((a) => a.account_type === "credit_card"),
    [accounts]
  );
  const legacyLoanAccounts = useMemo(
    () => accounts.filter((a) => a.account_type === "loan"),
    [accounts]
  );
  const activeDebts = useMemo(
    () => debts.filter((d) => d.status === "active"),
    [debts]
  );
  const settledDebts = useMemo(
    () => debts.filter((d) => d.status !== "active"),
    [debts]
  );

  const monthLabel = formatMonthLabelEs(month);

  const accountMonthlyActivityMap = useMemo(() => {
    const txs = overview?.transactions ?? [];
    const map = new Map<string, ReturnType<typeof computeAccountMonthlyActivity>>();
    for (const acc of accounts) {
      map.set(
        acc.id,
        computeAccountMonthlyActivity(acc, txs, baseCur, fxRates)
      );
    }
    return map;
  }, [accounts, overview?.transactions, baseCur, fxRates]);

  const dailyPulse = useMemo(
    () =>
      computeDailySafeToSpend({
        month,
        today,
        projectedFreeLiquidityInBase:
          overview?.summary.projectedFreeLiquidityInBase ?? 0,
        transactions: overview?.transactions ?? [],
      }),
    [month, today, overview?.summary.projectedFreeLiquidityInBase, overview?.transactions]
  );

  const categoryBudgetProgress = useMemo(
    () =>
      computeCategoryBudgetProgress({
        categories: overview?.categories ?? [],
        expensesByCategory: overview?.expensesByCategory ?? [],
        previousMonthExpenseByCategory: overview?.previousMonthExpenseByCategory,
      }),
    [
      overview?.categories,
      overview?.expensesByCategory,
      overview?.previousMonthExpenseByCategory,
    ]
  );

  const categoryMomComparisons = useMemo(
    () =>
      computeCategoryMomComparisons({
        expensesByCategory: overview?.expensesByCategory ?? [],
        previousMonthExpenseByCategory: overview?.previousMonthExpenseByCategory,
        limit: 3,
      }),
    [overview?.expensesByCategory, overview?.previousMonthExpenseByCategory]
  );

  const savingsGoals = useMemo(() => overview?.savingsGoals ?? [], [overview]);

  // Listen for actions dispatched from ColibriSaasShell (Quick Capture Sheet / Account Sheet)
  useEffect(() => {
    const onShellAction = (evt: Event) => {
      const action = (evt as CustomEvent<{ action?: FinanceShellAction }>).detail?.action;
      if (!action) return;
      switch (action) {
        case "new-tx":
          setTxModal({ open: true, editing: null });
          break;
        case "new-account":
          setAccountModal({ open: true, editing: null, defaultType: "checking" });
          break;
        case "new-card":
          setAccountModal({ open: true, editing: null, defaultType: "credit_card" });
          break;
        case "new-debt":
          setDebtModal({ open: true, editing: null });
          break;
        case "new-receivable":
          selectTab("cobrar");
          setReceivableModal({ open: true, editing: null });
          break;
        case "new-recurring":
          setRecurringModal({ open: true, editing: null });
          break;
        case "new-investment":
          setInvestmentModal({ open: true, editing: null });
          break;
        case "open-scanner":
          setScannerModal({ open: true, targetAccount: null });
          break;
        case "open-prefs":
          setPrefsModalOpen(true);
          break;
        case "open-weekly-close":
          setWeeklyCloseOpen(true);
          break;
      }
    };
    window.addEventListener(FINANCE_SHELL_ACTION_EVENT, onShellAction);
    return () => window.removeEventListener(FINANCE_SHELL_ACTION_EVENT, onShellAction);
  }, [selectTab]);

  // Guarded desktop power-user shortcuts: N (new tx), / (search), [ / ] (month switch)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (document.querySelector('dialog[open], [role="dialog"], [role="menu"]')) return;

      if (e.key === "n" || e.key === "N") {
        e.preventDefault();
        setTxModal({ open: true, editing: null });
      } else if (e.key === "/") {
        e.preventDefault();
        selectTab("movimientos");
        window.requestAnimationFrame(() => txSearchInputRef.current?.focus());
      } else if (e.key === "[" && (tab === "resumen" || tab === "movimientos")) {
        e.preventDefault();
        const [y, m] = month.split("-").map(Number);
        const prev = shiftYearMonth(y!, m!, -1);
        selectMonth(`${prev.year}-${String(prev.month).padStart(2, "0")}`);
      } else if (e.key === "]" && (tab === "resumen" || tab === "movimientos")) {
        e.preventDefault();
        const [y, m] = month.split("-").map(Number);
        const next = shiftYearMonth(y!, m!, 1);
        selectMonth(`${next.year}-${String(next.month).padStart(2, "0")}`);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [month, selectMonth, selectTab, tab]);

  const filteredTransactions = useMemo(() => {
    const list = overview?.transactions ?? [];
    const q = txSearch.trim().toLowerCase();
    const matched = list.filter((tx) => {
      if (txTypeFilter !== "all") {
        if (txTypeFilter === "payments") {
          if (tx.tx_type !== "card_payment" && tx.tx_type !== "debt_payment") return false;
        } else if (txTypeFilter === "other") {
          if (
            tx.tx_type === "expense" ||
            tx.tx_type === "income" ||
            tx.tx_type === "card_payment" ||
            tx.tx_type === "debt_payment"
          ) {
            return false;
          }
        } else if (tx.tx_type !== txTypeFilter) {
          return false;
        }
      }
      if (txCategoryFilter !== "all" && tx.category_slug !== txCategoryFilter) return false;
      if (
        txAccountFilter !== "all" &&
        tx.account_id !== txAccountFilter &&
        tx.counterparty_account_id !== txAccountFilter
      ) {
        return false;
      }
      if (!q) return true;
      const cat = getFinanceCategoryLabel(tx.category_slug, overview?.categories).toLowerCase();
      const acc = tx.account_id
        ? formatAccountDisplayName(accountMap.get(tx.account_id) ?? { name: "" }).toLowerCase()
        : "";
      return (
        tx.merchant.toLowerCase().includes(q) ||
        tx.description.toLowerCase().includes(q) ||
        cat.includes(q) ||
        acc.includes(q)
      );
    });

    if (txSort === "amount_desc") {
      return [...matched].sort((a, b) => b.amount_in_base - a.amount_in_base);
    }
    if (txSort === "amount_asc") {
      return [...matched].sort((a, b) => a.amount_in_base - b.amount_in_base);
    }
    return matched;
  }, [overview, txSearch, txTypeFilter, txCategoryFilter, txAccountFilter, accountMap, txSort]);

  const filteredSummary = useMemo(() => {
    let incomeInBase = 0;
    let expenseInBase = 0;
    for (const tx of filteredTransactions) {
      if (tx.tx_type === "income" || tx.tx_type === "investment_yield") {
        incomeInBase += tx.amount_in_base;
      } else if (tx.tx_type === "expense") {
        expenseInBase += tx.amount_in_base;
      }
    }
    return {
      count: filteredTransactions.length,
      incomeInBase,
      expenseInBase,
      netInBase: incomeInBase - expenseInBase,
    };
  }, [filteredTransactions]);

  useEffect(() => {
    if (!actionToast || toastPaused) return;
    const delayMs = actionToast.undo ? 8000 : 3500;
    const msg = actionToast.message;
    const timer = window.setTimeout(() => {
      setActionToast((cur) => (cur?.message === msg ? null : cur));
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [actionToast, toastPaused]);

  const showToast = (message: string, undo?: () => Promise<void>) => {
    setToastPaused(false);
    setActionToast({ message, undo });
  };

  // Handle return from automatic card checkout (Recurrente) or transfer deep-link
  const billingParam = searchParams.get("billing");
  const openPaymentParam = searchParams.get("openPayment");
  useEffect(() => {
    if (openPaymentParam === "transfer" && billingHandledRef.current !== "openPayment:transfer") {
      billingHandledRef.current = "openPayment:transfer";
      syncFinanceUrlParams({ openPayment: null });
      const id = window.setTimeout(() => {
        openPaymentModal();
      }, 0);
      return () => window.clearTimeout(id);
    }
    if (!billingParam || billingHandledRef.current === billingParam) return;
    billingHandledRef.current = billingParam;
    syncFinanceUrlParams({ billing: null });
    if (billingParam === "card_success") {
      void refreshSaasSession().finally(() => {
        setToastPaused(false);
        setActionToast({
          message:
            "¡Pago con tarjeta recibido! Tu Plan Fundador se está activando automáticamente.",
        });
      });
    } else if (billingParam === "card_cancelled") {
      const id = window.setTimeout(() => {
        setToastPaused(false);
        setActionToast({
          message:
            "Pago con tarjeta cancelado. Puedes reintentar o activar por transferencia en Mi Plan.",
        });
      }, 0);
      return () => window.clearTimeout(id);
    }
  }, [billingParam, openPaymentParam, openPaymentModal, refreshSaasSession]);

  const shiftMonth = (delta: number) => {
    const [y, m] = month.split("-").map(Number);
    const next = shiftYearMonth(y!, m!, delta);
    selectMonth(`${next.year}-${String(next.month).padStart(2, "0")}`);
  };

  const handleQuickInvSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickInvAction) return;
    const amt = Number(quickInvAmount);
    if (!Number.isFinite(amt) || amt < 0 || (quickInvAction.mode !== "update_value" && amt <= 0)) {
      return;
    }
    const { investment, mode } = quickInvAction;
    if (mode === "update_value") {
      await updateInvestment(investment.id, { action: "update", current_value: amt });
      showToast(`Valor de ${investment.name} actualizado.`);
    } else {
      await updateInvestment(investment.id, {
        action: mode,
        amount: amt,
        currency: investment.currency,
        source_account_id: mode === "record_loss" ? null : quickInvAccountId || null,
        is_dividend: mode === "record_yield" ? quickInvIsDividend : false,
        notes: quickInvNote.trim() || undefined,
      });
      const toastMsg =
        mode === "contribute"
          ? `Aporte registrado en ${investment.name}.`
          : mode === "withdraw"
            ? `Retiro registrado de ${investment.name}.`
            : mode === "record_loss"
              ? `Pérdida registrada en ${investment.name}.`
              : mode === "record_expense"
                ? `Gasto operativo registrado en ${investment.name}.`
                : investment.isProductive
                  ? `Ingreso registrado en ${investment.name}.`
                  : `Ganancia registrada en ${investment.name}.`;
      showToast(toastMsg);
    }
    setQuickInvAction(null);
    setQuickInvAmount("");
    setQuickInvIsDividend(false);
    setQuickInvAccountId("");
    setQuickInvNote("");
  };

  const summary = overview?.summary;
  const upcoming = overview?.upcomingObligations ?? [];
  const activeRecurringCount = (overview?.recurring ?? []).filter(
    (r) => r.status === "active"
  ).length;
  const voiceExamplesExpanded =
    showVoiceExamples !== null
      ? showVoiceExamples
      : (overview?.transactions.length ?? 0) === 0;

  const tabBadgeCount = (id: FinanceTab): number | null => {
    if (!overview) return null;
    if (id === "movimientos") return overview.transactions.length || null;
    if (id === "tarjetas") return accounts.length || null;
    if (id === "cobrar") {
      const total = activeReceivablesCount + recurringIncomes.length;
      return total || null;
    }
    if (id === "deudas") return activeDebts.length || null;
    if (id === "suscripciones") return activeRecurringCount || null;
    if (id === "inversiones") return overview.investments.length || null;
    return null;
  };

  const isDayZeroEmpty = Boolean(
    isSaasCustomer &&
      !loading &&
      overview &&
      accounts.length === 0 &&
      (overview.transactions ?? []).length === 0 &&
      debts.length === 0
  );

  const showMonthSwitcher = tab === "resumen" || tab === "movimientos";

  return (
    <div className="space-y-4 pb-6">
      {/* Compact Header: streamlined single strip for SaaS (Shell owns H1, nav & mobile capture); full bar for Bosque owner */}
      {isSaasCustomer ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {showMonthSwitcher ? (
              <div className="inline-flex items-center rounded-xl border border-line bg-surface-raised p-0.5">
                <button
                  type="button"
                  onClick={() => shiftMonth(-1)}
                  aria-label="Mes anterior"
                  className="inline-flex h-11 w-11 sm:h-9 sm:w-9 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-ink transition cursor-pointer"
                >
                  <ChevronLeft size={16} aria-hidden="true" />
                </button>
                <span className="px-2 text-xs font-semibold text-ink min-w-[104px] text-center inline-flex items-center justify-center gap-1.5 tabular-nums">
                  {formatMonthLabelEs(month)}
                  {refreshing && (
                    <span
                      aria-label="Actualizando cifras"
                      className="h-1.5 w-1.5 rounded-full bg-primary-bright animate-pulse shrink-0"
                    />
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => shiftMonth(1)}
                  aria-label="Mes siguiente"
                  className="inline-flex h-11 w-11 sm:h-9 sm:w-9 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-ink transition cursor-pointer"
                >
                  <ChevronRight size={16} aria-hidden="true" />
                </button>
              </div>
            ) : (
              <span className="text-xs text-muted truncate">
                {formatMonthLabelEs(month)}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Desktop quick capture shortcuts (secondary to sidebar primary Registrar CTA) */}
            <button
              type="button"
              onClick={() => openColibriForFinance({ voice: true })}
              className="hidden lg:inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-line bg-surface-raised px-3 text-xs font-semibold text-ink hover:border-primary/50 hover:bg-hover transition cursor-pointer"
            >
              <Mic size={13} className="text-primary-bright" aria-hidden="true" />
              <span>Dictar</span>
            </button>

            <button
              type="button"
              onClick={() => setScannerModal({ open: true, targetAccount: null })}
              className="hidden lg:inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-line bg-surface-raised px-3 text-xs font-semibold text-ink hover:border-line-strong hover:bg-hover transition cursor-pointer"
            >
              <Camera size={13} className="text-primary-bright" aria-hidden="true" />
              <span>Captura</span>
            </button>

            {/* 1-tap display currency toggle (Q GTQ | $ USD) */}
            <div
              role="group"
              aria-label="Moneda de visualización"
              title="Alterna la moneda en que ves los totales (sin alterar los registros)"
              className="inline-flex items-center rounded-xl border border-line bg-surface-raised p-0.5"
            >
              {(["GTQ", "USD"] as const).map((cur) => {
                const active = displayCur === cur;
                return (
                  <button
                    key={cur}
                    type="button"
                    onClick={() => setStoredDisplayCurrency(cur)}
                    aria-pressed={active}
                    className={`min-h-11 sm:min-h-9 min-w-10 sm:min-w-9 rounded-lg px-2.5 text-xs font-semibold transition cursor-pointer ${
                      active
                        ? "bg-primary text-on-primary"
                        : "text-muted hover:text-ink hover:bg-hover"
                    }`}
                  >
                    {cur === "GTQ" ? "Q" : "$"}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-ink text-balance">
              Finanzas
            </h1>
            <div className="inline-flex items-center rounded-xl border border-line bg-surface-raised p-0.5">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                aria-label="Mes anterior"
                className="inline-flex h-10 w-10 sm:h-8 sm:w-8 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-ink transition cursor-pointer"
              >
                <ChevronLeft size={16} aria-hidden="true" />
              </button>
              <span className="px-1.5 text-xs font-semibold text-ink min-w-[104px] text-center inline-flex items-center justify-center gap-1.5 tabular-nums">
                {formatMonthLabelEs(month)}
                {refreshing && (
                  <span
                    aria-label="Actualizando cifras"
                    className="h-1.5 w-1.5 rounded-full bg-primary-bright animate-pulse shrink-0"
                  />
                )}
              </span>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                aria-label="Mes siguiente"
                className="inline-flex h-10 w-10 sm:h-8 sm:w-8 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-ink transition cursor-pointer"
              >
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setWeeklyCloseOpen(true)}
              title="Inicia tu cierre financiero semanal rápido (sin consumir cuota IA)"
              className="relative inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-xl border border-line bg-surface-raised px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-primary/50 hover:text-primary-bright transition cursor-pointer"
            >
              <CalendarCheck2 size={13} className="text-primary-bright" aria-hidden="true" />
              <span>Cierre semanal</span>
              {hasWeeklyCloseAttention && (
                <span
                  aria-label="Hay variables o cobros por revisar esta semana"
                  className="h-1.5 w-1.5 rounded-full bg-primary shrink-0"
                />
              )}
            </button>

            {/* 1-tap display currency toggle (Q GTQ | $ USD) */}
            <div
              role="group"
              aria-label="Moneda de visualización"
              title="Alterna la moneda en que ves los totales (sin alterar los registros)"
              className="inline-flex items-center rounded-xl border border-line bg-surface-raised p-0.5"
            >
              {(["GTQ", "USD"] as const).map((cur) => {
                const active = displayCur === cur;
                return (
                  <button
                    key={cur}
                    type="button"
                    onClick={() => setStoredDisplayCurrency(cur)}
                    aria-pressed={active}
                    className={`min-h-10 sm:min-h-8 min-w-9 rounded-lg px-2.5 text-xs font-semibold transition cursor-pointer ${
                      active
                        ? "bg-primary text-on-primary"
                        : "text-muted hover:text-ink hover:bg-hover"
                    }`}
                  >
                    {cur === "GTQ" ? "Q" : "$"}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setPrefsModalOpen(true)}
              aria-label="Preferencias financieras"
              title="Moneda, tipo de cambio y recordatorios"
              className="inline-flex min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 items-center justify-center rounded-xl border border-line bg-surface-raised text-muted hover:border-primary/50 hover:text-ink transition cursor-pointer"
            >
              <Settings2 size={15} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Clean 3-action capture bar */}
        <div className="grid grid-cols-3 gap-2 sm:flex sm:flex-wrap sm:items-center">
          <PrimaryButton
            onClick={() => openColibriForFinance({ voice: true })}
            className="min-h-11 sm:min-h-10 !py-2 !px-3 text-xs inline-flex items-center justify-center gap-1.5"
          >
            <Mic size={14} aria-hidden="true" />
            <span>Dictar</span>
          </PrimaryButton>

          <button
            type="button"
            onClick={() => setScannerModal({ open: true, targetAccount: null })}
            className="min-h-11 sm:min-h-10 inline-flex items-center justify-center gap-1.5 rounded-xl border border-primary/45 bg-primary/12 px-3 py-2 text-xs font-semibold text-primary-bright hover:bg-primary hover:text-on-primary transition cursor-pointer"
          >
            <Camera size={14} aria-hidden="true" />
            <span>Captura</span>
          </button>

          <div ref={quickAddRef} className="relative">
            <button
              ref={quickAddTriggerRef}
              type="button"
              aria-expanded={quickAddOpen}
              aria-haspopup="menu"
              onClick={() => setQuickAddOpen((v) => !v)}
              className="btn-secondary w-full min-h-11 sm:min-h-10 !py-2 !px-3 text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus size={14} aria-hidden="true" />
              <span>Registrar</span>
              <ChevronDown
                size={13}
                className={`transition-transform ${quickAddOpen ? "rotate-180" : ""}`}
                aria-hidden="true"
              />
            </button>

            {quickAddOpen && (
              <div
                role="menu"
                onKeyDown={(e) => {
                  const items = Array.from(
                    e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')
                  );
                  if (items.length === 0) return;
                  const curIdx = items.indexOf(document.activeElement as HTMLButtonElement);
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    items[(curIdx + 1) % items.length]?.focus();
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    items[(curIdx - 1 + items.length) % items.length]?.focus();
                  } else if (e.key === "Home") {
                    e.preventDefault();
                    items[0]?.focus();
                  } else if (e.key === "End") {
                    e.preventDefault();
                    items[items.length - 1]?.focus();
                  }
                }}
                className="absolute right-0 sm:left-0 sm:right-auto top-full mt-1.5 z-50 w-56 rounded-2xl border border-line bg-surface-raised p-1.5 shadow-2xl space-y-0.5"
              >
                {[
                  {
                    label: "Gasto o ingreso",
                    hint: "Movimiento del mes",
                    icon: ArrowLeftRight,
                    onClick: () => setTxModal({ open: true, editing: null }),
                  },
                  {
                    label: "Capital / cuenta",
                    hint: "Efectivo, banco o ahorro",
                    icon: Wallet,
                    onClick: () =>
                      setAccountModal({ open: true, editing: null, defaultType: "checking" }),
                  },
                  {
                    label: "Tarjeta de crédito",
                    hint: "Corte, pago y límite",
                    icon: CreditCard,
                    onClick: () =>
                      setAccountModal({ open: true, editing: null, defaultType: "credit_card" }),
                  },
                  {
                    label: "Deuda general",
                    hint: "Persona, préstamo o atraso",
                    icon: HandCoins,
                    onClick: () => setDebtModal({ open: true, editing: null }),
                  },
                  {
                    label: "Cuenta por cobrar",
                    hint: "Próximo ingreso: proyecto, venta o préstamo",
                    icon: Briefcase,
                    onClick: () => {
                      selectTab("cobrar");
                      setReceivableModal({ open: true, editing: null });
                    },
                  },
                  {
                    label: "Gasto recurrente",
                    hint: "Fijo, variable o suscripción",
                    icon: Repeat,
                    onClick: () => setRecurringModal({ open: true, editing: null }),
                  },
                  {
                    label: "Inversión o máquina",
                    hint: "Portafolio o activo productivo",
                    icon: TrendingUp,
                    onClick: () => setInvestmentModal({ open: true, editing: null }),
                  },
                ].map((entry) => {
                  const Icon = entry.icon;
                  return (
                    <button
                      key={entry.label}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setQuickAddOpen(false);
                        entry.onClick();
                      }}
                      className="w-full min-h-11 rounded-xl px-2.5 py-2 text-left flex items-center gap-2.5 hover:bg-hover transition cursor-pointer"
                    >
                      <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary/14 text-primary-bright">
                        <Icon size={14} aria-hidden="true" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-xs font-semibold text-ink leading-tight">
                          {entry.label}
                        </span>
                        <span className="block text-[10px] text-subtle leading-tight mt-0.5">
                          {entry.hint}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
      )}

      {actionToast && (
        <div
          role="status"
          aria-live="polite"
          onMouseEnter={() => setToastPaused(true)}
          onFocus={() => setToastPaused(true)}
          onMouseLeave={() => setToastPaused(false)}
          onBlur={() => setToastPaused(false)}
          className="rounded-xl border border-line-strong bg-surface-raised px-3.5 py-2 text-xs font-medium text-ink flex items-center justify-between gap-2"
        >
          <span>{actionToast.message}</span>
          <div className="flex items-center gap-2 shrink-0">
            {actionToast.undo && (
              <button
                type="button"
                disabled={saving}
                onClick={async () => {
                  const fn = actionToast.undo;
                  setToastPaused(false);
                  setActionToast(null);
                  if (fn) await fn();
                }}
                className="min-h-11 sm:min-h-9 rounded-lg border border-line bg-surface-soft px-3 text-xs font-semibold text-ink hover:border-line-strong transition cursor-pointer"
              >
                Deshacer
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setToastPaused(false);
                setActionToast(null);
              }}
              className="min-h-11 sm:min-h-9 px-2.5 text-xs underline cursor-pointer"
            >
              Cerrar
            </button>
          </div>
        </div>
      )}

      {error && (
        <div role="alert">
          <GlassCard className="border-danger-line bg-danger-soft/40 text-xs text-danger-text flex flex-wrap items-center justify-between gap-2.5">
            <span className="min-w-0 flex-1">{error}</span>
            <button
              type="button"
              onClick={() => void refresh()}
              className="btn-secondary min-h-11 sm:min-h-9 !py-1.5 !px-3 text-xs shrink-0 cursor-pointer"
            >
              Reintentar
            </button>
          </GlassCard>
        </div>
      )}

      {/* Owner alert: pending SaaS transfer proofs or unclaimed card payments */}
      {isOwner &&
        ((saasSession?.pendingProofsCount ?? 0) > 0 ||
          (saasSession?.unclaimedPaymentsCount ?? 0) > 0) && (
          <div className="rounded-xl border border-warning-line bg-warning-soft/70 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-warning">
              Tienes{" "}
              {(saasSession?.pendingProofsCount ?? 0) +
                (saasSession?.unclaimedPaymentsCount ?? 0)}{" "}
              {(saasSession?.pendingProofsCount ?? 0) +
                (saasSession?.unclaimedPaymentsCount ?? 0) ===
              1
                ? "cobro SaaS pendiente de revisar"
                : "cobros SaaS pendientes de revisar"}
              .
            </span>
            <Link
              href="/suscriptores"
              className="rounded-lg border border-warning-line bg-surface-raised px-2.5 py-1 text-[11px] font-semibold text-ink hover:border-primary transition"
            >
              Abrir Suscriptores →
            </Link>
          </div>
        )}

      {/* Customer notice: expired trial/plan — manual tracking remains 100% available */}
      {isSaasCustomer && saasSession?.access && !saasSession.access.hasAiAccess && (
        <div className="rounded-xl border border-warning-line bg-warning-soft/75 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="min-w-0">
            <p className="font-semibold text-warning">
              {saasSession.access.reason ?? "Tu periodo de Colibrí IA venció."}
            </p>
            <p className="text-[11px] text-muted">
              Puedes seguir registrando tus cuentas y movimientos manualmente, o reactivar voz y OCR por transferencia.
            </p>
          </div>
          <button
            type="button"
            onClick={openPaymentModal}
            className="btn-primary min-h-11 sm:min-h-9 !py-1.5 !px-3 text-xs shrink-0 cursor-pointer"
          >
            Activar plan (Q{saasSession.bankDetails.founderPriceGtq}/mes)
          </button>
        </div>
      )}

      {/* Primary URL-synced Tabs (Bosque owner only — SaaS uses ColibriSaasShell Desktop Sidebar & Mobile Bottom Nav) */}
      {!isSaasCustomer && (
      <div
        role="tablist"
        aria-label="Secciones de finanzas"
        className="flex items-center gap-1.5 overflow-x-auto scrollbar-none scroll-fade-x pr-5 pb-0.5"
      >
        {TABS.map((t, idx) => {
          const active = tab === t.id;
          const Icon = t.icon;
          const badge = tabBadgeCount(t.id);
          return (
            <button
              key={t.id}
              ref={(el) => {
                tabRefs.current[idx] = el;
              }}
              id={`finance-tab-${t.id}`}
              role="tab"
              type="button"
              aria-selected={active}
              aria-controls={`finance-panel-${t.id}`}
              tabIndex={active ? 0 : -1}
              onClick={() => selectTab(t.id)}
              onKeyDown={(e) => {
                let nextIdx: number | null = null;
                if (e.key === "ArrowRight") nextIdx = (idx + 1) % TABS.length;
                else if (e.key === "ArrowLeft")
                  nextIdx = (idx - 1 + TABS.length) % TABS.length;
                else if (e.key === "Home") nextIdx = 0;
                else if (e.key === "End") nextIdx = TABS.length - 1;
                if (nextIdx !== null) {
                  e.preventDefault();
                  selectTab(TABS[nextIdx]!.id);
                  tabRefs.current[nextIdx]?.focus();
                }
              }}
              className={`shrink-0 min-h-11 sm:min-h-9 inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                active
                  ? "border-primary bg-primary text-on-primary"
                  : "border-line bg-surface-raised text-muted hover:text-ink hover:border-primary/40"
              }`}
            >
              <Icon size={13} aria-hidden="true" />
              <span>{t.label}</span>
              {badge !== null && (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                    active
                      ? "bg-on-primary-soft text-on-primary"
                      : "bg-surface-soft text-subtle"
                  }`}
                >
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </div>
      )}

      {/* Compact 1-line contextual strip on non-Resumen tabs (saves ~340px vertical space on mobile) */}
      {tab !== "resumen" && summary && (
        <div className="rounded-xl border border-line bg-surface-raised/75 px-3 py-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs tabular-nums">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="text-muted">
              Capital:{" "}
              <strong className="text-ink">{fmtDisplay(summary.liquidAssetsInBase)}</strong>
            </span>
            <span className="text-muted">
              Deudas:{" "}
              <strong className={summary.totalDebtInBase > 0 ? "text-warning" : "text-ink"}>
                {fmtDisplay(summary.totalDebtInBase, { compact: true })}
              </strong>
            </span>
            <span className="text-muted hidden sm:inline">
              Flujo:{" "}
              <strong
                className={
                  summary.monthNetCashflowInBase >= 0 ? "text-success" : "text-danger-text"
                }
              >
                {fmtDisplay(summary.monthNetCashflowInBase, { signed: true, compact: true })}
              </strong>
            </span>
          </div>
          <button
            type="button"
            onClick={() => selectTab("resumen")}
            className="inline-flex min-h-11 sm:min-h-9 items-center text-xs font-semibold text-primary-bright hover:underline cursor-pointer"
          >
            Ver KPIs →
          </button>
        </div>
      )}

      {/* Compact 1-line urgency ribbon ONLY on non-Resumen tabs when a payment is due within ≤ 2 days */}
      {tab !== "resumen" &&
        (() => {
          const urgentItems = upcoming.filter(
            (u) => !u.isPaid && u.kind !== "card_cutoff" && u.daysUntil <= 2
          );
          if (urgentItems.length === 0) return null;
          const nextUrgent = urgentItems[0]!;
          return (
            <div className="rounded-xl border border-warning-line/70 bg-warning-soft/35 px-3 py-2 flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <Bell size={13} className="text-warning shrink-0" aria-hidden="true" />
                <span className="text-ink truncate">
                  <strong className="text-warning">
                    {urgentItems.length === 1
                      ? "1 pago urgente"
                      : `${urgentItems.length} pagos urgentes`}
                  </strong>{" "}
                  · {nextUrgent.title} ({nextUrgent.daysUntil <= 0 ? "hoy" : `en ${nextUrgent.daysUntil}d`})
                </span>
              </div>
              <button
                type="button"
                onClick={() => selectTab("resumen")}
                className="shrink-0 inline-flex min-h-11 sm:min-h-9 items-center text-xs font-semibold text-primary-bright hover:underline cursor-pointer"
              >
                Ver radar →
              </button>
            </div>
          );
        })()}

      {/* Day-0 Focused Empty Onboarding for new SaaS users (replaces 6 zeroed KPIs & 5 empty panels) */}
      {tab === "resumen" && isDayZeroEmpty && (
        <ColibriFinanceOnboardingCard
          userName={saasSession?.userName}
          isEmptyWorkspace
          hasLiquidAccount={liquidAccounts.length > 0}
          hasObligation={
            creditCards.length > 0 || debts.length > 0 || activeRecurringCount > 0
          }
          hasTransaction={(overview?.transactions.length ?? 0) > 0}
          onStartGuidedOnboarding={(startStep, voice) =>
            openColibriForFinance({
              voice: Boolean(voice),
              guidedOnboarding: {
                startStep,
                userName: saasSession?.userName,
              },
            })
          }
          onStartVoiceCapture={() => openColibriForFinance({ voice: true })}
          onOpenScanner={() => setScannerModal({ open: true, targetAccount: null })}
          onOpenNewAccount={() =>
            setAccountModal({ open: true, editing: null, defaultType: "checking" })
          }
        />
      )}

      {/* Tiered Executive KPI Strip shown on Resumen only so inner tabs open immediately above the fold */}
      {tab === "resumen" && !isDayZeroEmpty && (
      <div className="space-y-2.5">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <GlassCard className="space-y-1.5 !p-4 h-full">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-muted flex items-center gap-1.5">
                <Wallet size={13} className="text-primary-bright" aria-hidden="true" />
                Capital actual
              </p>
              {summary && liquidAccounts.length > 0 && (
                <button
                  type="button"
                  aria-expanded={showLibreInfo}
                  aria-controls="libre-30d-info"
                  onClick={() => setShowLibreInfo((v) => !v)}
                  title="Capital disponible menos tarjetas, deudas y gastos fijos que vencen en los próximos 30 días"
                  className={`inline-flex min-h-11 sm:min-h-8 items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] sm:text-[10px] font-semibold tabular-nums transition cursor-pointer ${
                    summary.projectedFreeLiquidityInBase < 0
                      ? "border-danger-line bg-danger-soft text-danger-text"
                      : "border-success-line bg-success-soft text-success"
                  }`}
                >
                  <span>
                    Libre 30d: {fmtDisplay(summary.projectedFreeLiquidityInBase, { compact: true })}
                  </span>
                  <Info size={11} aria-hidden="true" />
                </button>
              )}
            </div>
            {showLibreInfo && summary && liquidAccounts.length > 0 && (
              <p
                id="libre-30d-info"
                className="rounded-lg border border-line bg-surface-soft/70 px-2.5 py-1.5 text-[11px] text-muted leading-snug"
              >
                Capital disponible menos tarjetas, deudas y gastos fijos que vencen en los próximos 30 días.
              </p>
            )}
            {loading && !summary ? (
              <div className="space-y-2 pt-1">
                <div className="h-8 w-36 rounded-lg bg-surface-soft animate-pulse" />
                <div className="h-3 w-44 rounded bg-surface-soft animate-pulse" />
              </div>
            ) : (
              <>
                <p className="text-2xl sm:text-3xl font-bold text-ink tabular-nums tracking-tight">
                  {summary ? fmtDisplay(summary.liquidAssetsInBase) : fmtDisplay(0)}
                </p>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => selectTab("tarjetas")}
                    className="inline-flex min-h-11 sm:min-h-9 items-center text-xs text-muted hover:text-primary-bright hover:underline text-left cursor-pointer"
                  >
                    {liquidAccounts.length === 0
                      ? "Registrar efectivo o cuenta bancaria →"
                      : `${liquidAccounts.length} ${liquidAccounts.length === 1 ? "cuenta líquida" : "cuentas líquidas"} →`}
                  </button>
                  <button
                    type="button"
                    onClick={() => selectTab("cobrar")}
                    className={
                      summary && (summary.totalReceivablesInBase ?? 0) > 0
                        ? "inline-flex min-h-11 sm:min-h-9 items-center gap-1 rounded-full border border-success-line/60 bg-success-soft/50 px-3 py-0.5 text-[11px] font-semibold text-success tabular-nums hover:border-success cursor-pointer"
                        : "inline-flex min-h-11 sm:min-h-9 items-center gap-1 text-xs font-medium text-muted hover:text-success hover:underline cursor-pointer"
                    }
                  >
                    <Briefcase size={10} aria-hidden="true" />
                    {summary && (summary.totalReceivablesInBase ?? 0) > 0
                      ? `Por cobrar: ${fmtDisplay(summary.totalReceivablesInBase ?? 0, { compact: true })} (${activeReceivablesCount})`
                      : "Por cobrar →"}
                  </button>
                </div>
              </>
            )}
          </GlassCard>

          <GlassCard className="space-y-1.5 !p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-muted">
                Flujo de {formatMonthLabelEs(month)}
              </p>
              {summary && summary.monthDebtPaymentsInBase > 0 && (
                <span className="text-[11px] font-medium text-subtle tabular-nums">
                  Abonos −{fmtDisplay(summary.monthDebtPaymentsInBase, { compact: true })}
                </span>
              )}
            </div>
            {loading && !summary ? (
              <div className="space-y-2 pt-1">
                <div className="h-8 w-36 rounded-lg bg-surface-soft animate-pulse" />
                <div className="h-3 w-44 rounded bg-surface-soft animate-pulse" />
              </div>
            ) : (
              <>
                <p
                  className={`text-2xl sm:text-3xl font-bold tabular-nums tracking-tight ${
                    (summary?.monthNetCashflowInBase ?? 0) >= 0
                      ? "text-success"
                      : "text-danger-text"
                  }`}
                >
                  {summary
                    ? fmtDisplay(summary.monthNetCashflowInBase, { signed: true })
                    : fmtDisplay(0)}
                </p>
                {summary && (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] tabular-nums">
                    <span className="text-success font-semibold">
                      +{fmtDisplay(summary.monthIncomeInBase, { compact: true })} ingresos
                    </span>
                    <span className="text-muted">
                      −{fmtDisplay(summary.monthExpenseInBase, { compact: true })} gastos
                    </span>
                  </div>
                )}
              </>
            )}
          </GlassCard>
        </div>

        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          <button
            type="button"
            onClick={() => selectTab("deudas")}
            className="text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-2xl group cursor-pointer"
          >
            <GlassCard className="space-y-1 !p-3.5 h-full transition group-hover:border-line-strong">
              <div className="flex items-center justify-between gap-1">
                <p className="text-xs font-medium text-muted">
                  Deudas totales
                </p>
                <span className="inline-flex items-center gap-0.5 shrink-0">
                  <HandCoins size={12} className="text-warning" aria-hidden="true" />
                  <ChevronRight
                    size={12}
                    className="text-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-ink"
                    aria-hidden="true"
                  />
                </span>
              </div>
              {loading && !summary ? (
                <div className="h-6 w-24 rounded bg-surface-soft animate-pulse mt-1" />
              ) : (
                <>
                  <p
                    className={`text-base sm:text-lg font-bold tabular-nums ${
                      (summary?.totalDebtInBase ?? 0) > 0 ? "text-warning" : "text-ink"
                    }`}
                  >
                    {summary ? fmtDisplay(summary.totalDebtInBase) : fmtDisplay(0)}
                  </p>
                  {summary && (
                    <p className="text-[11px] text-subtle tabular-nums truncate">
                      Tarj. {fmtDisplay(summary.totalCardDebtInBase, { compact: true })} · Gen.{" "}
                      {fmtDisplay(summary.totalGeneralDebtInBase, { compact: true })}
                    </p>
                  )}
                </>
              )}
            </GlassCard>
          </button>

          <button
            type="button"
            onClick={() => selectTab("movimientos")}
            className="text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-2xl group cursor-pointer"
          >
            <GlassCard className="space-y-1 !p-3.5 h-full transition group-hover:border-line-strong">
              <div className="flex items-center justify-between gap-1">
                <p className="text-xs font-medium text-muted">
                  Gastos del mes
                </p>
                <ChevronRight
                  size={12}
                  className="text-subtle shrink-0 transition-transform group-hover:translate-x-0.5 group-hover:text-ink"
                  aria-hidden="true"
                />
              </div>
              {loading && !summary ? (
                <div className="h-6 w-24 rounded bg-surface-soft animate-pulse mt-1" />
              ) : (
                <>
                  <p className="text-base sm:text-lg font-bold text-ink tabular-nums">
                    {summary ? fmtDisplay(summary.monthExpenseInBase) : fmtDisplay(0)}
                  </p>
                  {summary && (
                    <p className="text-[11px] text-subtle tabular-nums truncate">
                      Fijos/mes: {fmtDisplay(summary.monthlyRecurringExpensesInBase, { compact: true })}
                    </p>
                  )}
                </>
              )}
            </GlassCard>
          </button>

          <button
            type="button"
            onClick={() => selectTab("inversiones")}
            className="text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-2xl group cursor-pointer"
          >
            <GlassCard className="space-y-1 !p-3.5 h-full transition group-hover:border-line-strong">
              <div className="flex items-center justify-between gap-1">
                <p className="text-xs font-medium text-muted">
                  Inversiones
                </p>
                <ChevronRight
                  size={12}
                  className="text-subtle shrink-0 transition-transform group-hover:translate-x-0.5 group-hover:text-ink"
                  aria-hidden="true"
                />
              </div>
              {loading && !summary ? (
                <div className="h-6 w-24 rounded bg-surface-soft animate-pulse mt-1" />
              ) : (
                <>
                  <p className="text-base sm:text-lg font-bold text-ink tabular-nums">
                    {summary
                      ? fmtDisplay(
                          summary.totalInvestmentsValueInBase +
                            (isSaasCustomer
                              ? 0
                              : (overview?.tradingBridge.openPremiumInBase ?? 0))
                        )
                      : fmtDisplay(0)}
                  </p>
                  {summary && (
                    <p className="text-[11px] text-subtle tabular-nums truncate">
                      Retorno:{" "}
                      {fmtDisplay(summary.totalInvestmentsReturnInBase, {
                        signed: true,
                        compact: true,
                      })}
                    </p>
                  )}
                </>
              )}
            </GlassCard>
          </button>

          <GlassCard className="space-y-1 !p-3.5">
            <p className="text-xs font-medium text-muted">
              Patrimonio neto
            </p>
            {loading && !summary ? (
              <div className="h-6 w-24 rounded bg-surface-soft animate-pulse mt-1" />
            ) : (
              <>
                <p
                  className={`text-base sm:text-lg font-bold tabular-nums ${
                    (summary?.netWorthInBase ?? 0) >= 0 ? "text-ink" : "text-danger-text"
                  }`}
                >
                  {summary ? fmtDisplay(summary.netWorthInBase) : fmtDisplay(0)}
                </p>
                <p className="text-[10px] text-muted truncate">
                  Capital + Inv. − Deudas
                </p>
              </>
            )}
          </GlassCard>
        </div>
      </div>
      )}

      {/* TAB 1: RESUMEN (Payment Radar + Visual Charts + Reconciled Coverage + Recent Movements) */}
      {tab === "resumen" && !isDayZeroEmpty && (
        <div
          id={isSaasCustomer ? undefined : "finance-panel-resumen"}
          role={isSaasCustomer ? undefined : "tabpanel"}
          aria-labelledby={isSaasCustomer ? undefined : "finance-tab-resumen"}
          className="space-y-4"
        >
          {/* Clean 2-view toggle on SaaS Inicio so "Hoy" stays calm (<=4 modules) and "Análisis" houses deep charts */}
          {isSaasCustomer && (
            <div className="flex items-center justify-between gap-2">
              <div
                role="group"
                aria-label="Modo de vista en Inicio"
                className="inline-flex rounded-xl border border-line bg-surface-soft p-1 gap-1"
              >
                {(
                  [
                    { id: "hoy", label: "Hoy" },
                    { id: "analisis", label: "Análisis y gráficas" },
                  ] as const
                ).map((mode) => {
                  const active = resumenView === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setResumenView(mode.id)}
                      className={`min-h-11 sm:min-h-9 rounded-lg px-3.5 text-xs font-semibold transition cursor-pointer ${
                        active
                          ? "bg-primary text-on-primary shadow-sm"
                          : "text-muted hover:text-ink"
                      }`}
                    >
                      {mode.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {(!isSaasCustomer || resumenView === "hoy") && (
            <>
          {!loading && overview && (
            <ColibriFinanceOnboardingCard
              userName={saasSession?.userName}
              hasLiquidAccount={liquidAccounts.length > 0}
              hasObligation={
                creditCards.length > 0 || debts.length > 0 || activeRecurringCount > 0
              }
              hasTransaction={(overview.transactions ?? []).length > 0}
              onStartGuidedOnboarding={(startStep, voice) =>
                openColibriForFinance({
                  voice: Boolean(voice),
                  guidedOnboarding: {
                    startStep,
                    userName: saasSession?.userName,
                  },
                })
              }
              onStartVoiceCapture={() => openColibriForFinance({ voice: true })}
              onOpenScanner={() =>
                setScannerModal({ open: true, targetAccount: null })
              }
              onOpenNewAccount={() =>
                setAccountModal({
                  open: true,
                  editing: null,
                  defaultType: "checking",
                })
              }
            />
          )}

          {/* Daily Safe-to-Spend + Category Budget Caps + Month-over-Month Insights */}
          {!loading && overview && (
            <DailyPulseAndBudgetsCard
              dailyPulse={dailyPulse}
              budgets={categoryBudgetProgress}
              momComparisons={categoryMomComparisons}
              fmtDisplay={fmtDisplay}
              onOpenBudgetsModal={() => setBudgetsModalOpen(true)}
              onSelectCategory={(slug) =>
                selectTab("movimientos", { category: slug, type: "expense" })
              }
            />
          )}

          {/* Contextual Deterministic Weekly Close Card (zero AI quota) */}
          {hasWeeklyCloseAttention && (
            <div className="rounded-xl border border-line bg-surface-raised px-4 py-3 flex flex-wrap items-center justify-between gap-2.5">
              <div className="min-w-0 space-y-0.5">
                <p className="text-xs font-semibold text-ink flex items-center gap-1.5">
                  <CalendarCheck2 size={13} className="text-primary-bright shrink-0" aria-hidden="true" />
                  <span>Cierre semanal sugerido</span>
                </p>
                <p className="text-xs text-muted">
                  Tienes gastos variables o cobros próximos a confirmar esta semana.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setWeeklyCloseOpen(true)}
                className="btn-secondary min-h-11 sm:min-h-9 !py-1.5 !px-3 text-xs font-semibold shrink-0 cursor-pointer"
              >
                Revisar en 2 min →
              </button>
            </div>
          )}

          {(upcoming.length > 0 || overview?.bestCardToday) && (
            <GlassCard className="space-y-3 !p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Bell size={15} className="text-muted" aria-hidden="true" />
                  <h2 className="text-sm font-semibold text-ink">
                    Radar de pagos y tarjetas (próximos 30 días)
                  </h2>
                </div>
                {overview?.bestCardToday && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-soft px-2.5 py-1 text-[11px] font-medium text-muted">
                    <CreditCard size={12} className="text-primary-bright" aria-hidden="true" />
                    Mejor tarjeta hoy:{" "}
                    <strong className="text-ink">
                      {overview.bestCardToday.name}
                      {overview.bestCardToday.last4 ? ` ••••${overview.bestCardToday.last4}` : ""}
                    </strong>{" "}
                    ({overview.bestCardToday.daysOfFinancing}d)
                  </span>
                )}
              </div>

              {upcoming.length > 0 && (
                <>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {upcoming
                    .slice(0, isSaasCustomer && !showAllRadar ? 3 : 6)
                    .map((ob) => {
                    const badgeTone = ob.isPaid
                      ? "border-success-line bg-success-soft text-success"
                      : ob.daysUntil <= 1
                        ? "border-danger-line bg-danger-soft text-danger-text"
                        : ob.daysUntil <= 5
                          ? "border-warning-line bg-warning-soft text-warning"
                          : "border-line bg-surface-soft text-muted";
                    return (
                      <div
                        key={ob.id}
                        className="rounded-xl border border-line bg-surface-soft/50 p-3 flex items-start justify-between gap-2"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badgeTone}`}
                            >
                              {ob.isPaid
                                ? "Pagado"
                                : ob.daysUntil <= 0
                                  ? "Vence hoy"
                                  : ob.daysUntil === 1
                                    ? "Mañana"
                                    : `En ${ob.daysUntil}d`}
                            </span>
                            {ob.isMinimumPaid && !ob.isPaid && (
                              <span className="rounded-full border border-primary/40 bg-primary/12 px-1.5 py-0.5 text-[10px] font-semibold text-primary-bright">
                                Mín. ✓
                              </span>
                            )}
                            <span className="text-[10px] text-subtle">
                              {formatShortDateEs(ob.dueDate)}
                            </span>
                          </div>
                          <p className="text-xs font-semibold text-ink truncate">{ob.title}</p>
                          <p className="text-[11px] text-subtle truncate">{ob.subtitle}</p>
                        </div>
                        <div className="text-right shrink-0 space-y-1.5">
                          <div className="tabular-nums">
                            {ob.kind === "recurring_due" && ob.isVariable ? (
                              <p className="text-xs font-bold text-ink">
                                {ob.amount > 0
                                  ? `~${formatMoney(ob.amount, ob.currency)}`
                                  : "Variable"}
                              </p>
                            ) : (
                              <p className="text-xs font-bold text-ink">
                                {formatMoney(ob.amount, ob.currency)}
                              </p>
                            )}
                            {ob.secondaryAmount &&
                            ob.secondaryAmount > 0 &&
                            ob.secondaryCurrency ? (
                              <p className="text-[11px] font-semibold text-primary-bright">
                                + {formatMoney(ob.secondaryAmount, ob.secondaryCurrency)}
                              </p>
                            ) : null}
                          </div>
                          <div className="flex items-center justify-end gap-1.5">
                            {(ob.kind === "card_cutoff" ||
                              (ob.kind === "card_payment" && ob.needsFreshCapture)) && (
                              <button
                                type="button"
                                onClick={() => {
                                  const foundCard = accounts.find((a) => a.id === ob.targetId) ?? null;
                                  setScannerModal({ open: true, targetAccount: foundCard });
                                }}
                                title="Subir captura actualizada del banco"
                                className="inline-flex min-h-11 sm:min-h-9 items-center gap-1 rounded-lg border border-warning-line bg-warning-soft px-2.5 py-1 text-[11px] font-semibold text-warning hover:opacity-90 transition cursor-pointer"
                              >
                                <Camera size={11} aria-hidden="true" />
                                Captura
                              </button>
                            )}
                            {!ob.isPaid && ob.kind !== "card_cutoff" && (
                              <button
                                type="button"
                                disabled={saving}
                                onClick={async () => {
                                  if (ob.kind === "card_payment") {
                                    const foundCard = accounts.find((a) => a.id === ob.targetId);
                                    if (foundCard) {
                                      setCardPaymentModal({
                                        card: foundCard,
                                        initialTier: "full",
                                      });
                                    } else {
                                      await markCardPaid(ob.targetId, { paid_amount: ob.amount });
                                      showToast(`Pago registrado para ${ob.title}.`);
                                    }
                                  } else if (ob.kind === "recurring_due") {
                                    const foundRec = (overview?.recurring ?? []).find(
                                      (r) => r.id === ob.targetId
                                    );
                                    if (foundRec) {
                                      setRecurringPaymentModal(foundRec);
                                    } else {
                                      await markRecurringPaid(ob.targetId, true);
                                      showToast(`Cobro registrado para ${ob.title}.`);
                                    }
                                  } else if (ob.kind === "debt_due") {
                                    const foundDebt = debts.find((d) => d.id === ob.targetId);
                                    if (foundDebt) {
                                      setDebtPaymentModal({ debt: foundDebt });
                                    }
                                  }
                                }}
                                className="inline-flex min-h-11 sm:min-h-9 items-center gap-1 rounded-lg border border-primary/40 bg-primary/14 px-2.5 py-1 text-[11px] font-semibold text-primary-bright hover:bg-primary hover:text-on-primary transition cursor-pointer"
                              >
                                <Check size={12} aria-hidden="true" />
                                {ob.kind === "debt_due"
                                  ? "Abonar"
                                  : ob.kind === "recurring_due" && ob.isVariable
                                    ? "Registrar monto"
                                    : "Pagar"}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
                {isSaasCustomer && upcoming.length > 3 && (
                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={() => setShowAllRadar((v) => !v)}
                      className="inline-flex min-h-11 sm:min-h-9 items-center text-xs font-semibold text-primary-bright hover:underline cursor-pointer"
                    >
                      {showAllRadar
                        ? "Mostrar solo los 3 más próximos"
                        : `Ver todos los vencimientos (${Math.min(upcoming.length, 6)}) →`}
                    </button>
                  </div>
                )}
                </>
              )}
            </GlassCard>
          )}

          {/* Compact Incoming Cashflow Preview on Resumen (strictly separate from outgoing debts) */}
          {activeReceivablesCount > 0 && (
            <GlassCard className="space-y-2.5 !p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Briefcase size={15} className="text-muted shrink-0" aria-hidden="true" />
                  <h2 className="text-sm font-semibold text-ink">
                    Próximos ingresos por cobrar
                  </h2>
                  <span className="rounded-full border border-line bg-surface-soft px-2 py-0.5 text-[10px] font-semibold text-ink tabular-nums">
                    {fmtDisplay(summary?.totalReceivablesInBase ?? 0)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => selectTab("cobrar")}
                  className="inline-flex min-h-11 sm:min-h-9 items-center text-xs font-semibold text-primary-bright hover:underline cursor-pointer"
                >
                  Ver todos ({activeReceivablesCount}) →
                </button>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {receivables
                  .filter((r) => r.status === "pending" || r.status === "partial")
                  .slice(0, 3)
                  .map((rec) => (
                    <div
                      key={rec.id}
                      className="rounded-xl border border-line bg-surface-soft/50 p-3 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-ink truncate">
                          {rec.client_name}
                        </p>
                        <p className="text-[11px] text-subtle truncate">
                          {rec.project_title}
                          {rec.expected_date ? ` · ${formatShortDateEs(rec.expected_date)}` : ""}
                        </p>
                      </div>
                      <div className="text-right shrink-0 space-y-1">
                        <p className="text-xs font-bold text-success tabular-nums">
                          +{formatMoney(rec.remaining_amount, rec.currency)}
                        </p>
                        <button
                          type="button"
                          onClick={() => setReceivableCollectModal(rec)}
                          className="inline-flex min-h-11 sm:min-h-9 items-center gap-1 rounded-lg border border-success-line bg-success-soft px-2.5 py-1 text-[11px] font-semibold text-success hover:opacity-90 cursor-pointer"
                        >
                          <ArrowDownLeft size={11} aria-hidden="true" />
                          Cobrar
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            </GlassCard>
          )}
            </>
          )}

          {(!isSaasCustomer || resumenView === "analisis") ? (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            {/* 1. Interactive 6-Month Cashflow Chart */}
            <MonthlyCashflowChart
              series={overview?.monthlyTrend ?? []}
              activeMonth={month}
              fmtDisplay={fmtDisplay}
              onSelectMonth={(nextYm) => selectMonth(nextYm)}
            />

            {/* 2. Interactive Expense Category Donut Chart (click drills down to Movimientos) */}
            <ExpenseCategoryDonut
              categories={overview?.expensesByCategory ?? []}
              totalExpenseInBase={summary?.monthExpenseInBase ?? 0}
              monthLabel={formatMonthLabelEs(month)}
              fmtDisplay={fmtDisplay}
              onSelectCategory={(slug) => {
                selectTab("movimientos", { category: slug, type: "expense" });
              }}
            />

            {/* 3. Monthly Income by Source */}
            <GlassCard className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-ink">Ingresos del mes por fuente</h2>
                <span className="text-xs font-semibold text-success tabular-nums">
                  {summary ? fmtDisplay(summary.monthIncomeInBase, { signed: true }) : "—"}
                </span>
              </div>

              {(overview?.incomeByCategory ?? []).length === 0 ? (
                <p className="text-xs text-subtle">
                  Sin ingresos anotados en este mes. Di a Colibrí: «Me entraron Q2,500 por un proyecto».
                </p>
              ) : (
                <div className="space-y-2.5">
                  {overview!.incomeByCategory.map((cat) => (
                    <div key={cat.slug} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-ink truncate">
                          {cat.name}{" "}
                          <span className="text-[11px] text-subtle">({cat.txCount})</span>
                        </span>
                        <span className="tabular-nums font-semibold text-success shrink-0">
                          {fmtDisplay(cat.totalInBase, { signed: true })}{" "}
                          <span className="text-[11px] text-subtle font-normal">
                            {cat.sharePct}%
                          </span>
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-surface-soft overflow-hidden">
                        <div
                          className="h-full rounded-full bg-success"
                          style={{ width: `${Math.max(4, Math.min(100, cat.sharePct))}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </GlassCard>
          </div>

          <div className="space-y-4 lg:col-span-5">
            {/* 4. Wealth Balance + Reconciled 14d/30d Commitment Coverage Bar */}
            {overview && (
              <WealthAndCoverageCard
                overview={overview}
                isSaasCustomer={isSaasCustomer}
                fmtDisplay={fmtDisplay}
                onNavigateTab={(target) => selectTab(target)}
              />
            )}

            {/* 5. Recent transactions snapshot (owner view; SaaS shows this in Hoy) */}
            {!isSaasCustomer && (
            <GlassCard className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-ink">Últimos movimientos</h2>
                <button
                  type="button"
                  onClick={() => selectTab("movimientos")}
                  className="inline-flex min-h-9 items-center text-xs font-semibold text-primary-bright hover:underline cursor-pointer"
                >
                  Ver todos
                </button>
              </div>

              {(overview?.transactions ?? []).length === 0 ? (
                <p className="text-xs text-subtle">Todavía no hay movimientos este mes.</p>
              ) : (
                <div className="divide-y divide-line">
                  {overview!.transactions.slice(0, 6).map((tx) => {
                    const tone = txDirectionTone(tx.tx_type, tx.tags);
                    const acc = tx.account_id ? accountMap.get(tx.account_id) : null;
                    return (
                      <div
                        key={tx.id}
                        className="py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-ink truncate">
                            {tx.merchant ||
                              getFinanceCategoryLabel(tx.category_slug, overview?.categories)}
                          </p>
                          <p className="text-[11px] text-subtle truncate">
                            {formatShortDateEs(tx.tx_date)} ·{" "}
                            {getFinanceCategoryLabel(tx.category_slug, overview?.categories)}
                            {acc ? ` · ${formatAccountDisplayName(acc)}` : ""}
                          </p>
                        </div>
                        <p className={`font-semibold tabular-nums shrink-0 ${tone.colorClass}`}>
                          {tone.sign}
                          {formatMoney(tx.amount, tx.currency)}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </GlassCard>
            )}

            {/* 6. Collapsible voice-first cheat sheet (owner only; SaaS uses Colibrí IA starters & Help) */}
            {!isSaasCustomer && (
            <GlassCard className="space-y-2.5">
              <button
                type="button"
                aria-expanded={voiceExamplesExpanded}
                onClick={() => setShowVoiceExamples(!voiceExamplesExpanded)}
                className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
              >
                <span className="text-xs font-semibold text-muted flex items-center gap-1.5">
                  <Mic size={13} aria-hidden="true" /> Comandos rápidos de voz
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] text-muted">
                  <span>{voiceExamplesExpanded ? "Ocultar" : "Ver ejemplos"}</span>
                  {voiceExamplesExpanded ? (
                    <ChevronUp size={14} aria-hidden="true" />
                  ) : (
                    <ChevronDown size={14} aria-hidden="true" />
                  )}
                </span>
              </button>
              {voiceExamplesExpanded && (
                <>
                  <p className="text-xs text-muted">
                    Dicta, escribe o comparte una captura. Colibrí guarda al instante con opción Deshacer.
                  </p>
                  <ul className="space-y-1.5">
                    {COLIBRI_VOICE_EXAMPLES.map((ex) => (
                      <li
                        key={ex}
                        className="rounded-lg border border-line bg-surface-soft/50 px-2.5 py-1.5 text-[11px] text-ink"
                      >
                        {ex}
                      </li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    onClick={() => openColibriForFinance({ voice: true })}
                    className="btn-primary w-full !py-2 text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Mic size={13} aria-hidden="true" />
                    Hablar con Colibrí
                  </button>
                </>
              )}
            </GlassCard>
            )}
          </div>
          </div>
          ) : (
            /* SaaS Hoy view: clean recent movements card + quick link to Análisis */
            <GlassCard className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-ink">Últimos movimientos</h2>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setResumenView("analisis")}
                    className="inline-flex min-h-11 sm:min-h-9 items-center text-xs font-medium text-muted hover:text-ink cursor-pointer"
                  >
                    Ver gráficas →
                  </button>
                  <button
                    type="button"
                    onClick={() => selectTab("movimientos")}
                    className="inline-flex min-h-11 sm:min-h-9 items-center text-xs font-semibold text-primary-bright hover:underline cursor-pointer"
                  >
                    Ver todos
                  </button>
                </div>
              </div>

              {(overview?.transactions ?? []).length === 0 ? (
                <div className="py-4 text-center space-y-2">
                  <p className="text-xs text-subtle">Todavía no hay movimientos este mes.</p>
                  <button
                    type="button"
                    onClick={() => setTxModal({ open: true, editing: null })}
                    className="btn-secondary min-h-11 sm:min-h-9 px-3.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus size={13} aria-hidden="true" />
                    Registrar primer movimiento
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-line">
                  {overview!.transactions.slice(0, 5).map((tx) => {
                    const tone = txDirectionTone(tx.tx_type, tx.tags);
                    const acc = tx.account_id ? accountMap.get(tx.account_id) : null;
                    return (
                      <div
                        key={tx.id}
                        className="py-2.5 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-ink truncate">
                            {tx.merchant ||
                              getFinanceCategoryLabel(tx.category_slug, overview?.categories)}
                          </p>
                          <p className="text-[11px] text-subtle truncate">
                            {formatShortDateEs(tx.tx_date)} ·{" "}
                            {getFinanceCategoryLabel(tx.category_slug, overview?.categories)}
                            {acc ? ` · ${formatAccountDisplayName(acc)}` : ""}
                          </p>
                        </div>
                        <p className={`font-semibold tabular-nums shrink-0 ${tone.colorClass}`}>
                          {tone.sign}
                          {formatMoney(tx.amount, tx.currency)}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </GlassCard>
          )}

          {/* Guatemala SAT Tax Closing & Recurrente Holding Account Card */}
          {!loading &&
            overview?.satOverview &&
            (overview.satOverview.enabled ||
              overview.satOverview.currentMonth.totalInvoicedGtq > 0 ||
              overview.satOverview.previousMonth.totalInvoicedGtq > 0 ||
              overview.satOverview.recurrentePendingWithdrawalGtq > 0) && (
              <SatTaxCard
                satOverview={overview.satOverview}
                liquidAccounts={liquidAccounts}
                today={today}
                saving={saving}
                onSaveDeclaration={async (payload) => {
                  await saveSatDeclaration(payload);
                  showToast(
                    payload.status === "paid"
                      ? "Declaración y pago SAT registrados."
                      : "Declaración SAT guardada."
                  );
                }}
                onWithdrawFromRecurrente={({ recurrenteAccountId, amountGtq }) => {
                  const defaultBank =
                    liquidAccounts.find(
                      (a) => a.id !== recurrenteAccountId && a.is_default
                    ) ??
                    liquidAccounts.find((a) => a.id !== recurrenteAccountId) ??
                    null;
                  setTxModal({
                    open: true,
                    editing: null,
                    preset: {
                      tx_type: "transfer",
                      amount: amountGtq,
                      currency: "GTQ",
                      account_id: recurrenteAccountId,
                      counterparty_account_id: defaultBank?.id ?? null,
                      merchant: "Retiro Recurrente a banco",
                      description:
                        "Transferencia de saldo de membresías Recurrente hacia cuenta bancaria",
                    },
                  });
                }}
                onEnsureRecurrenteAccount={async () => {
                  const res = await ensureRecurrenteHoldingAccount();
                  showToast(
                    res?.created
                      ? "Cuenta Recurrente creada y vinculada."
                      : "Cuenta Recurrente vinculada."
                  );
                }}
                onOpenPreferences={() => setPrefsModalOpen(true)}
              />
            )}

          {/* Visual Savings Goals ("Metas de ahorro / Apartados") */}
          {!loading && overview && (
            <SavingsGoalsPanel
              goals={savingsGoals}
              liquidAccounts={liquidAccounts}
              baseCurrency={baseCur}
              saving={saving}
              fmtDisplay={fmtDisplay}
              onCreate={async (payload) => {
                await createSavingsGoal(payload);
                showToast(`Meta «${payload.title}» creada.`);
              }}
              onUpdate={async (id, payload) => {
                await updateSavingsGoal(id, payload);
                showToast("Meta de ahorro actualizada.");
              }}
              onContribute={async (id, delta) => {
                await contributeSavingsGoal(id, delta);
                showToast(
                  delta > 0
                    ? `Aporte de ${formatMoney(delta, baseCur)} sumado a tu meta.`
                    : "Saldo de meta actualizado."
                );
              }}
              onDelete={async (id) => {
                await deleteSavingsGoal(id);
                showToast("Meta de ahorro eliminada.");
              }}
            />
          )}
        </div>
      )}

      {/* Cold-load skeleton for non-Resumen tabs so users never see blank or false empty states */}
      {tab !== "resumen" && loading && !overview && (
        <div className="space-y-4" aria-busy="true" aria-label="Cargando sección">
          <GlassCard className="space-y-3">
            <div className="h-5 w-44 rounded bg-surface-soft animate-pulse" />
            <div className="h-4 w-72 max-w-full rounded bg-surface-soft animate-pulse" />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 pt-2">
              <div className="h-20 rounded-xl bg-surface-soft animate-pulse" />
              <div className="h-20 rounded-xl bg-surface-soft animate-pulse" />
              <div className="h-20 rounded-xl bg-surface-soft animate-pulse" />
            </div>
          </GlassCard>
          <GlassCard className="space-y-2.5">
            <div className="h-4 w-56 rounded bg-surface-soft animate-pulse" />
            <div className="h-12 rounded-xl bg-surface-soft animate-pulse" />
            <div className="h-12 rounded-xl bg-surface-soft animate-pulse" />
          </GlassCard>
        </div>
      )}

      {/* TAB 1B: PLAN Y COACH IA */}
      {tab === "estrategia" && overview && (
        <div
          id={isSaasCustomer ? undefined : "finance-panel-estrategia"}
          role={isSaasCustomer ? undefined : "tabpanel"}
          aria-labelledby={isSaasCustomer ? undefined : "finance-tab-estrategia"}
        >
          <StewardshipPanel
            overview={overview}
            displayCur={displayCur}
            fxRates={fxRates}
            saving={saving}
            isSaasCustomer={isSaasCustomer}
            fmtDisplay={fmtDisplay}
            onFetchReports={fetchStewardshipReports}
            onRunCoach={runStewardshipCoach}
            onUpdatePreferences={updatePreferences}
            onOpenCardPayment={(card, initialTier) =>
              setCardPaymentModal({ card, initialTier })
            }
            onOpenDebtPayment={(debt) => setDebtPaymentModal({ debt })}
            onOpenCardsTab={() => selectTab("tarjetas")}
            onOpenAutopilot={(amountInBase) =>
              setAutopilotPrompt({
                amountInBase,
                sourceAccountId: liquidAccounts[0]?.id ?? null,
                label: "Simulación de reparto",
              })
            }
            onAskColibri={() => openColibriForFinance({ voice: false })}
            onToast={(msg) => showToast(msg)}
          />
        </div>
      )}

      {/* TAB 2: MOVIMIENTOS */}
      {tab === "movimientos" && Boolean(overview) && (
        <div
          id={isSaasCustomer ? undefined : "finance-panel-movimientos"}
          role={isSaasCustomer ? undefined : "tabpanel"}
          aria-labelledby={isSaasCustomer ? undefined : "finance-tab-movimientos"}
        >
        <GlassCard className="space-y-3.5">
          <div className="space-y-2">
            <div className="relative w-full">
              <Search
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-subtle pointer-events-none"
                aria-hidden="true"
              />
              <input
                ref={txSearchInputRef}
                type="search"
                name="finance-tx-search"
                autoComplete="off"
                aria-label="Buscar movimientos por comercio, categoría o tarjeta"
                value={txSearch}
                onChange={(e) => updateTxSearch(e.target.value)}
                placeholder="Buscar comercio, categoría, tarjeta…"
                className="input-field min-h-11 sm:min-h-9 !pl-8 !pr-11 !py-2 text-xs"
              />
              {txSearch && (
                <button
                  type="button"
                  onClick={() => updateTxSearch("")}
                  aria-label="Limpiar búsqueda"
                  className="absolute right-0.5 top-1/2 -translate-y-1/2 inline-flex min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 items-center justify-center rounded-lg text-muted hover:text-ink cursor-pointer"
                >
                  <X size={14} aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
                <select
                  value={txTypeFilter}
                  onChange={(e) => updateTxTypeFilter(e.target.value)}
                  aria-label="Filtrar por tipo"
                  className="input-field min-w-0 max-w-full !w-auto min-h-11 sm:min-h-9 !py-1.5 text-xs flex-1 sm:flex-none"
                >
                  <option value="all">Todos los tipos</option>
                  <option value="expense">Gastos</option>
                  <option value="income">Ingresos</option>
                  <option value="payments">Pagos de tarjeta y deuda</option>
                  <option value="other">Transferencias, ajustes e inversiones</option>
                </select>

                <select
                  value={txAccountFilter}
                  onChange={(e) => updateTxAccountFilter(e.target.value)}
                  aria-label="Filtrar por cuenta"
                  className="input-field min-w-0 max-w-full !w-auto min-h-11 sm:min-h-9 !py-1.5 text-xs flex-1 sm:flex-none"
                >
                  <option value="all">Todas las cuentas</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {formatAccountDisplayName(a)}
                    </option>
                  ))}
                </select>

                <select
                  value={txSort}
                  onChange={(e) =>
                    updateTxSort(
                      e.target.value as "date_desc" | "amount_desc" | "amount_asc"
                    )
                  }
                  aria-label="Ordenar movimientos"
                  className="input-field min-w-0 max-w-full !w-auto min-h-11 sm:min-h-9 !py-1.5 text-xs flex-1 sm:flex-none"
                >
                  <option value="date_desc">Más recientes</option>
                  <option value="amount_desc">Mayor monto</option>
                  <option value="amount_asc">Menor monto</option>
                </select>
              </div>

              <div className="flex items-center gap-1.5 shrink-0 no-print">
                <button
                  type="button"
                  onClick={() => window.print()}
                  title="Imprimir o guardar reporte mensual en PDF"
                  className="btn-secondary min-h-11 sm:min-h-9 !py-1.5 !px-3 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer size={13} aria-hidden="true" />
                  PDF
                </button>
                <button
                  type="button"
                  disabled={filteredTransactions.length === 0}
                  onClick={() => downloadTransactionsCsv(filteredTransactions, accountMap, month)}
                  className="btn-secondary min-h-11 sm:min-h-9 !py-1.5 !px-3 text-xs inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  <Download size={13} aria-hidden="true" />
                  CSV
                </button>
                <button
                  type="button"
                  onClick={() => setTxModal({ open: true, editing: null })}
                  className="btn-primary min-h-11 sm:min-h-9 !py-1.5 !px-3 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus size={13} aria-hidden="true" />
                  Nuevo
                </button>
              </div>
            </div>

            {(txCategoryFilter !== "all" || hasActiveTxFilters) && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  {txCategoryFilter !== "all" && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-primary/40 bg-primary/14 pl-3 pr-1 py-0.5 text-[11px] font-semibold text-primary-bright">
                      <span>
                        Categoría:{" "}
                        {getFinanceCategoryLabel(txCategoryFilter, overview?.categories)}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateTxCategoryFilter("all")}
                        aria-label="Quitar filtro de categoría"
                        className="inline-flex min-h-11 min-w-11 sm:min-h-8 sm:min-w-8 items-center justify-center rounded-full hover:bg-primary/20 cursor-pointer"
                      >
                        <X size={12} aria-hidden="true" />
                      </button>
                    </span>
                  )}
                </div>
                {hasActiveTxFilters && (
                  <button
                    type="button"
                    onClick={clearTxFilters}
                    className="inline-flex min-h-11 sm:min-h-9 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-primary-bright hover:bg-primary/10 transition cursor-pointer"
                  >
                    <X size={12} aria-hidden="true" />
                    Limpiar filtros
                  </button>
                )}
              </div>
            )}

            {/* Filtered Summary Strip */}
            <div className="rounded-xl border border-line bg-surface-soft/55 px-3 py-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs tabular-nums">
              <span className="font-semibold text-ink">
                {filteredSummary.count}{" "}
                {filteredSummary.count === 1 ? "movimiento" : "movimientos"}
              </span>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="text-success font-semibold">
                  +{fmtDisplay(filteredSummary.incomeInBase, { compact: true })}
                </span>
                <span className="text-danger-text font-semibold">
                  −{fmtDisplay(filteredSummary.expenseInBase, { compact: true })}
                </span>
                <span
                  className={`font-bold ${
                    filteredSummary.netInBase >= 0 ? "text-primary-bright" : "text-warning"
                  }`}
                >
                  Neto {fmtDisplay(filteredSummary.netInBase, { signed: true, compact: true })}
                </span>
              </div>
            </div>
          </div>

          {filteredTransactions.length === 0 ? (
            <div className="py-8 text-center space-y-3">
              <p className="text-xs text-subtle">
                {hasActiveTxFilters
                  ? `No hay movimientos que coincidan con tus filtros en ${formatMonthLabelEs(month)}.`
                  : `Todavía no has registrado movimientos en ${formatMonthLabelEs(month)}.`}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {hasActiveTxFilters ? (
                  <button
                    type="button"
                    onClick={clearTxFilters}
                    className="btn-secondary min-h-11 sm:min-h-9 px-3.5 text-xs font-semibold cursor-pointer"
                  >
                    Limpiar filtros
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => openColibriForFinance({ voice: true })}
                      className="btn-primary min-h-11 sm:min-h-9 px-3.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Mic size={13} aria-hidden="true" />
                      Dictar gasto o ingreso
                    </button>
                    <button
                      type="button"
                      onClick={() => setTxModal({ open: true, editing: null })}
                      className="btn-secondary min-h-11 sm:min-h-9 px-3.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus size={13} aria-hidden="true" />
                      Registrar manual
                    </button>
                  </>
                )}
              </div>
            </div>
          ) : (
            <div className="divide-y divide-line">
              {filteredTransactions.map((tx, idx) => {
                const prevTx = idx > 0 ? filteredTransactions[idx - 1] : null;
                const showDateHeader =
                  txSort === "date_desc" && (!prevTx || prevTx.tx_date !== tx.tx_date);
                const dateGroupLabel =
                  tx.tx_date === today
                    ? "Hoy"
                    : formatShortDateEs(tx.tx_date);
                const tone = txDirectionTone(tx.tx_type, tx.tags);
                const acc = tx.account_id ? accountMap.get(tx.account_id) : null;
                const cpAcc = tx.counterparty_account_id
                  ? accountMap.get(tx.counterparty_account_id)
                  : null;
                const catName = getFinanceCategoryLabel(tx.category_slug, overview?.categories);
                return (
                  <div key={tx.id}>
                    {showDateHeader && (
                      <div className="bg-surface-soft/55 px-2.5 py-1 text-[11px] font-semibold text-subtle rounded-lg mt-2 first:mt-0">
                        {dateGroupLabel}
                      </div>
                    )}
                    <div
                      className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      <span
                        className={`mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${tone.badgeClass}`}
                      >
                        {tx.tx_type === "income" || tx.tx_type === "investment_yield" ? (
                          <ArrowDownLeft size={14} />
                        ) : tx.tx_type === "expense" || tx.tx_type === "investment_loss" ? (
                          <ArrowUpRight size={14} />
                        ) : (
                          <ArrowLeftRight size={14} />
                        )}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-ink truncate">
                            {tx.merchant || catName}
                          </span>
                          <span className="rounded-full border border-line bg-surface-soft px-2 py-0.5 text-[10px] text-muted">
                            {catName}
                          </span>
                          {tx.source === "AGENT" || tx.source === "AGENT_OCR" ? (
                            <span className="rounded-full bg-primary/14 px-2 py-0.5 text-[10px] font-medium text-primary-bright">
                              Colibrí
                            </span>
                          ) : null}
                        </div>
                        <p className="text-[11px] text-subtle mt-0.5 truncate">
                          {tx.tx_date}
                          {acc ? ` · ${formatAccountDisplayName(acc)}` : ""}
                          {cpAcc ? ` → ${formatAccountDisplayName(cpAcc)}` : ""}
                          {tx.description ? ` · ${tx.description}` : ""}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right tabular-nums">
                        <p className={`font-bold ${tone.colorClass}`}>
                          {tone.sign}
                          {formatMoney(tx.amount, tx.currency)}
                        </p>
                        {tx.currency !== displayCur && (
                          <p className="text-[10px] text-subtle">
                            ≈ {fmtEquivalentInDisplay(tx.amount, tx.currency)}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setTxModal({ open: true, editing: tx })}
                        aria-label="Editar movimiento"
                        className="inline-flex min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-ink transition cursor-pointer"
                      >
                        <Pencil size={14} aria-hidden="true" />
                      </button>
                      <ConfirmDeleteButton
                        disabled={saving}
                        ariaLabel="Eliminar movimiento"
                        onConfirm={async () => {
                          const snapshot = {
                            tx_type: tx.tx_type,
                            amount: tx.amount,
                            currency: tx.currency,
                            tx_date: tx.tx_date,
                            account_id: tx.account_id,
                            counterparty_account_id: tx.counterparty_account_id,
                            investment_id: tx.investment_id,
                            debt_id: tx.debt_id,
                            category_slug: tx.category_slug,
                            merchant: tx.merchant,
                            description: tx.description,
                          };
                          await deleteTransaction(tx.id);
                          showToast(
                            "Movimiento eliminado y saldos ajustados.",
                            async () => {
                              await createTransaction(snapshot);
                              showToast("Movimiento restaurado.");
                            }
                          );
                        }}
                      />
                    </div>
                  </div>
                  </div>
                );
              })}
            </div>
          )}
        </GlassCard>
        </div>
      )}

      {/* TAB 3: CAPITAL Y TARJETAS */}
      {tab === "tarjetas" && Boolean(overview) && (
        <div
          id={isSaasCustomer ? undefined : "finance-panel-tarjetas"}
          role={isSaasCustomer ? undefined : "tabpanel"}
          aria-labelledby={isSaasCustomer ? undefined : "finance-tab-tarjetas"}
          className="space-y-5"
        >
          {/* Section A: Capital Actual (Efectivo, cuentas bancarias y ahorros como tarjetas individuales) */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-ink flex items-center gap-2">
                <Wallet size={15} className="text-muted" aria-hidden="true" />
                Cuentas y efectivo (Capital disponible)
              </h2>
              <p className="text-xs text-subtle">
                Total disponible en efectivo, bancos y ahorros:{" "}
                <strong className="text-ink tabular-nums">
                  {summary ? fmtDisplay(summary.liquidAssetsInBase) : "—"}
                </strong>{" "}
                · Toca <strong>Movimientos</strong> en cada tarjeta para ver lo que se movió en {monthLabel}.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setAccountModal({ open: true, editing: null, defaultType: "checking" })
              }
              className="btn-primary min-h-11 sm:min-h-9 !py-2 !px-3.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus size={14} />
              Agregar capital / cuenta
            </button>
          </div>

          {quickBalanceAcc && (() => {
            const parsedCounted = Number(quickBalanceValue);
            const hasValidCounted =
              quickBalanceValue.trim() !== "" && Number.isFinite(parsedCounted);
            const previewDelta = hasValidCounted
              ? Math.round((parsedCounted - quickBalanceAcc.current_balance) * 100) / 100
              : null;
            return (
              <GlassCard className="!p-3.5">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!hasValidCounted) return;
                    await reconcileAccount(quickBalanceAcc.id, {
                      counted_balance: parsedCounted,
                      notes: quickBalanceNote.trim() || undefined,
                    });
                    const deltaLabel =
                      previewDelta !== null && Math.abs(previewDelta) >= 0.01
                        ? ` (${formatMoney(previewDelta, quickBalanceAcc.currency, { signed: true })} registrado en Movimientos)`
                        : " (cuadrado sin diferencia)";
                    showToast(`Saldo ajustado en ${quickBalanceAcc.name}${deltaLabel}.`);
                    setQuickBalanceAcc(null);
                    setQuickBalanceValue("");
                    setQuickBalanceNote("");
                  }}
                  className="space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-ink">
                      Ajuste de saldo · {formatAccountDisplayName(quickBalanceAcc)}
                    </span>
                    <span className="text-[11px] text-subtle tabular-nums">
                      Registrado:{" "}
                      <strong className="text-ink">
                        {formatMoney(quickBalanceAcc.current_balance, quickBalanceAcc.currency)}
                      </strong>
                      {previewDelta !== null && (
                        <>
                          {" · "}Diferencia:{" "}
                          <strong
                            className={
                              previewDelta < 0
                                ? "text-warning"
                                : previewDelta > 0
                                  ? "text-success"
                                  : "text-ink"
                            }
                          >
                            {Math.abs(previewDelta) < 0.01
                              ? formatMoney(0, quickBalanceAcc.currency)
                              : `${formatMoney(previewDelta, quickBalanceAcc.currency, { signed: true })} (${previewDelta < 0 ? "faltante" : "sobrante"})`}
                          </strong>
                        </>
                      )}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-end gap-2">
                    <label className="flex-1 min-w-[150px] space-y-1">
                      <span className="text-[11px] font-medium text-ink">
                        Saldo real contado ({quickBalanceAcc.currency})
                      </span>
                      <input
                        type="number"
                        name="quick-reconcile-balance"
                        autoComplete="off"
                        inputMode="decimal"
                        step="0.01"
                        value={quickBalanceValue}
                        onChange={(e) => setQuickBalanceValue(e.target.value)}
                        className="input-field !py-1.5 text-xs font-bold tabular-nums"
                        required
                      />
                    </label>
                    <label className="flex-1 min-w-[160px] space-y-1">
                      <span className="text-[11px] font-medium text-subtle">
                        Motivo / nota (opcional)
                      </span>
                      <input
                        type="text"
                        name="quick-reconcile-note"
                        autoComplete="off"
                        value={quickBalanceNote}
                        onChange={(e) => setQuickBalanceNote(e.target.value)}
                        placeholder="Ej. Gastos menores sin anotar…"
                        className="input-field !py-1.5 text-xs"
                      />
                    </label>
                    <button
                      type="submit"
                      disabled={saving || !hasValidCounted}
                      className="btn-primary min-h-11 sm:min-h-9 !py-1.5 !px-3 text-xs cursor-pointer"
                    >
                      Confirmar ajuste
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setQuickBalanceAcc(null);
                        setQuickBalanceValue("");
                        setQuickBalanceNote("");
                      }}
                      className="btn-secondary min-h-11 sm:min-h-9 !py-1.5 !px-3 text-xs cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </div>
                </form>
              </GlassCard>
            );
          })()}

          {liquidAccounts.length === 0 ? (
            <GlassCard className="text-center py-8 space-y-2.5">
              <Wallet size={24} className="mx-auto text-subtle" aria-hidden="true" />
              <p className="text-sm font-medium text-ink">
                Aún no has registrado tu capital actual
              </p>
              <p className="text-xs text-subtle max-w-md mx-auto">
                Agrega tu cuenta bancaria principal, ahorro o efectivo (o dile a Colibrí: «Tengo Q4,000 en efectivo») para medir tu liquidez libre y ver tus movimientos del mes.
              </p>
            </GlassCard>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {liquidAccounts.map((acc) => {
                const activity = accountMonthlyActivityMap.get(acc.id) ?? {
                  entries: [],
                  inflows: 0,
                  outflows: 0,
                  net: 0,
                  count: 0,
                };
                return (
                  <LiquidAccountCard
                    key={acc.id}
                    account={acc}
                    activity={activity}
                    monthLabel={monthLabel}
                    displayCurrency={displayCur}
                    fmtDisplay={fmtDisplay}
                    expanded={Boolean(expandedAccountLedgers[acc.id])}
                    saving={saving}
                    onToggleExpanded={() => toggleAccountLedger(acc.id)}
                    onAdjustBalance={() => {
                      setQuickBalanceAcc(acc);
                      setQuickBalanceValue(String(acc.current_balance));
                      setQuickBalanceNote("");
                    }}
                    onEdit={() => setAccountModal({ open: true, editing: acc })}
                    onDelete={async () => {
                      await deleteAccount(acc.id);
                      showToast("Cuenta eliminada.");
                    }}
                    onViewAllMovements={() => openAccountMovements(acc.id)}
                  />
                );
              })}
            </div>
          )}

          {/* Section B: Tarjetas de crédito */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div>
              <h2 className="text-sm font-semibold text-ink">Tarjetas de crédito</h2>
              <p className="text-xs text-subtle">
                Avisos en corte (para subir captura) y 5d / 2d / el día límite con Pago Contado y Mínimo.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setScannerModal({ open: true, targetAccount: null })}
                className="btn-secondary min-h-11 sm:min-h-9 !py-2 !px-3 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Camera size={14} aria-hidden="true" />
                Subir captura
              </button>
              <button
                type="button"
                onClick={() =>
                  setAccountModal({ open: true, editing: null, defaultType: "credit_card" })
                }
                className="btn-secondary min-h-11 sm:min-h-9 !py-2 !px-3.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <CreditCard size={14} />
                Agregar tarjeta
              </button>
            </div>
          </div>

          {summary && creditCards.length > 0 && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 tabular-nums">
              <div className="rounded-xl border border-line bg-surface-soft/45 px-3 py-2 flex items-center justify-between sm:block">
                <p className="text-[10px] uppercase tracking-wide text-subtle font-semibold">
                  Deuda total tarjetas ({creditCards.length})
                </p>
                <p className="text-sm sm:text-base font-bold text-warning sm:mt-0.5">
                  {fmtDisplay(summary.totalCardDebtInBase)}
                </p>
              </div>
              <div className="rounded-xl border border-line bg-surface-soft/45 px-3 py-2 flex items-center justify-between sm:block">
                <p className="text-[10px] uppercase tracking-wide text-subtle font-semibold">
                  Pago Contado del ciclo
                </p>
                <p className="text-sm sm:text-base font-bold text-ink sm:mt-0.5">
                  {fmtDisplay(summary.totalCardContadoInBase)}
                </p>
              </div>
              <div className="rounded-xl border border-line bg-surface-soft/45 px-3 py-2 flex items-center justify-between sm:block">
                <p className="text-[10px] uppercase tracking-wide text-subtle font-semibold">
                  Pago Mínimo pendiente
                </p>
                <p className="text-sm sm:text-base font-bold text-muted sm:mt-0.5">
                  {fmtDisplay(summary.totalCardMinimumInBase)}
                </p>
              </div>
            </div>
          )}

          {creditCards.length === 0 ? (
            <GlassCard className="text-center py-8 space-y-2.5">
              <CreditCard size={24} className="mx-auto text-subtle" />
              <p className="text-sm font-medium text-ink">Sin tarjetas configuradas aún</p>
              <p className="text-xs text-subtle max-w-md mx-auto">
                Sube una captura de tu banca en línea (BI, BAC, etc.) y Colibrí detecta automáticamente saldos en Q y US$, corte, pago contado y mínimo.
              </p>
              <div>
                <button
                  type="button"
                  onClick={() => setScannerModal({ open: true, targetAccount: null })}
                  className="btn-primary min-h-11 sm:min-h-9 !py-2 !px-4 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Camera size={14} />
                  Subir captura de tarjeta
                </button>
              </div>
            </GlassCard>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {creditCards.map((card) => {
                const cyc = card.cycle;
                const util = cyc?.utilizationPct ?? null;
                const isBimonetary = Boolean(card.secondary_currency);
                const contadoPrimary =
                  cyc?.amountDueEstimate ?? card.statement_balance ?? card.current_balance;
                const contadoSecondary = isBimonetary
                  ? cyc?.secondaryAmountDueEstimate ??
                    card.secondary_statement_balance ??
                    card.secondary_balance ??
                    0
                  : 0;
                const minPrimary = cyc?.minimumDueEstimate ?? card.minimum_payment ?? 0;
                const minSecondary = isBimonetary
                  ? cyc?.secondaryMinimumDueEstimate ?? card.secondary_minimum_payment ?? 0
                  : 0;
                const hasMinAmount = minPrimary > 0 || minSecondary > 0;

                const contadoCombinedInBase =
                  convertAmountBetweenCurrencies(
                    contadoPrimary,
                    card.currency,
                    baseCur,
                    baseCur,
                    fxRates
                  ) +
                  (isBimonetary && card.secondary_currency
                    ? convertAmountBetweenCurrencies(
                        contadoSecondary,
                        card.secondary_currency,
                        baseCur,
                        baseCur,
                        fxRates
                      )
                    : 0);

                const minCombinedInBase =
                  convertAmountBetweenCurrencies(
                    minPrimary,
                    card.currency,
                    baseCur,
                    baseCur,
                    fxRates
                  ) +
                  (isBimonetary && card.secondary_currency
                    ? convertAmountBetweenCurrencies(
                        minSecondary,
                        card.secondary_currency,
                        baseCur,
                        baseCur,
                        fxRates
                      )
                    : 0);

                const hasAvail =
                  (card.available_credit !== null && card.available_credit !== undefined) ||
                  (isBimonetary &&
                    card.secondary_available_credit !== null &&
                    card.secondary_available_credit !== undefined);
                const isOverLimit =
                  (card.available_credit !== null &&
                    card.available_credit !== undefined &&
                    card.available_credit <= 0) ||
                  (isBimonetary &&
                    card.secondary_available_credit !== null &&
                    card.secondary_available_credit !== undefined &&
                    card.secondary_available_credit <= 0) ||
                  (util !== null && util >= 100);

                const statusPill = cyc?.isPaidThisCycle
                  ? {
                      label: "✓ Ciclo pagado",
                      cls: "border-success-line bg-success-soft text-success",
                    }
                  : cyc?.isMinimumPaidThisCycle
                    ? {
                        label: "✓ Mínimo cubierto",
                        cls: "border-primary/40 bg-primary/14 text-primary-bright",
                      }
                    : cyc?.urgency === "due_today"
                      ? {
                          label: "Vence hoy",
                          cls: "border-danger-line bg-danger-soft text-danger-text",
                        }
                      : cyc?.urgency === "urgent_48h" && cyc.daysUntilDue !== null
                        ? {
                            label: `Vence en ${cyc.daysUntilDue}d`,
                            cls: "border-danger-line bg-danger-soft text-danger-text",
                          }
                        : cyc?.urgency === "upcoming_5d" && cyc.daysUntilDue !== null
                          ? {
                              label: `Vence en ${cyc.daysUntilDue}d`,
                              cls: "border-warning-line bg-warning-soft text-warning",
                            }
                          : cyc?.nextDueDate && cyc.daysUntilDue !== null
                            ? {
                                label: `Pago en ${cyc.daysUntilDue}d`,
                                cls: "border-line bg-surface-soft text-muted",
                              }
                            : null;

                return (
                  <GlassCard key={card.id} className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <CreditCard size={16} className="text-primary-bright shrink-0" aria-hidden="true" />
                          <h3 className="text-sm font-semibold text-ink truncate">
                            {formatAccountDisplayName(card)}
                          </h3>
                          {statusPill && (
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusPill.cls}`}
                            >
                              {statusPill.label}
                            </span>
                          )}
                          {isOverLimit && (
                            <span className="rounded-full border border-danger-line bg-danger-soft px-2 py-0.5 text-[10px] font-semibold text-danger-text">
                              Sin disponible
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-subtle mt-0.5 flex flex-wrap items-center gap-1.5">
                          <span>
                            {card.institution || "Tarjeta de crédito"}
                            {card.is_default ? " · Principal" : ""}
                          </span>
                          <span className="rounded border border-line bg-surface-soft px-1.5 py-0.5 text-[10px] font-mono font-semibold text-muted">
                            {card.currency}
                            {isBimonetary ? ` + ${card.secondary_currency}` : ""}
                          </span>
                        </p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => setAccountModal({ open: true, editing: card })}
                          aria-label="Editar tarjeta"
                          className="inline-flex min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-ink transition cursor-pointer"
                        >
                          <Pencil size={14} aria-hidden="true" />
                        </button>
                        <ConfirmDeleteButton
                          disabled={saving}
                          ariaLabel="Eliminar tarjeta"
                          onConfirm={async () => {
                            await deleteAccount(card.id);
                            showToast("Tarjeta eliminada.");
                          }}
                        />
                      </div>
                    </div>

                    {/* Available Credit / Over-Limit Banner */}
                    {hasAvail && (
                      <div
                        className={`rounded-xl border px-3 py-1.5 text-[11px] flex flex-wrap items-center justify-between gap-2 tabular-nums ${
                          isOverLimit
                            ? "border-danger-line bg-danger-soft/55 text-danger-text"
                            : "border-line bg-surface-soft/35 text-muted"
                        }`}
                      >
                        <span className="font-semibold">
                          {isOverLimit
                            ? "Sin disponible para gastar (sobregirada)"
                            : "Crédito disponible"}
                        </span>
                        <span className="font-mono font-semibold">
                          {card.available_credit !== null &&
                          card.available_credit !== undefined
                            ? formatMoney(card.available_credit, card.currency)
                            : ""}
                          {isBimonetary &&
                          card.secondary_currency &&
                          card.secondary_available_credit !== null &&
                          card.secondary_available_credit !== undefined
                            ? `${card.available_credit !== null && card.available_credit !== undefined ? " · " : ""}${formatMoney(card.secondary_available_credit, card.secondary_currency)}`
                            : ""}
                        </span>
                      </div>
                    )}

                    {/* Fresh cut-off statement capture prompt */}
                    {cyc?.needsFreshStatementCapture && (
                      <button
                        type="button"
                        onClick={() => setScannerModal({ open: true, targetAccount: card })}
                        className="w-full rounded-xl border border-warning-line bg-warning-soft/55 px-3 py-2 flex items-center justify-between gap-2 text-left hover:opacity-95 transition cursor-pointer"
                      >
                        <span className="text-[11px] font-medium text-warning">
                          Nuevo corte (día {card.cut_off_day}) — Sube captura actualizada para ver Contado y Mínimo
                        </span>
                        <span className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-warning-line bg-surface-raised px-2 py-0.5 text-[10px] font-semibold text-ink">
                          <Camera size={11} />
                          Actualizar
                        </span>
                      </button>
                    )}

                    {/* Responsive Bimonetary Debt & Payments Breakdown (Hero Debt + 2-up Contado/Mínimo on mobile) */}
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 tabular-nums">
                      <div className="col-span-2 sm:col-span-1 rounded-xl border border-line bg-surface-soft/45 px-3 py-2">
                        <p className="text-[10px] uppercase tracking-wide font-semibold text-warning">
                          Deuda total
                        </p>
                        <div className="flex flex-wrap items-baseline gap-x-2 mt-0.5 sm:block">
                          <p
                            className={`text-base sm:text-sm font-bold ${
                              isOverLimit
                                ? "text-danger-text"
                                : card.current_balance > 0
                                  ? "text-warning"
                                  : "text-ink"
                            }`}
                          >
                            {formatMoney(card.current_balance, card.currency)}
                          </p>
                          {isBimonetary && card.secondary_currency && (
                            <p className="text-xs sm:text-[11px] font-semibold text-primary-bright">
                              + {formatMoney(card.secondary_balance ?? 0, card.secondary_currency)}
                            </p>
                          )}
                        </div>
                        {(isBimonetary || card.currency !== displayCur) && (
                          <p className="text-[10px] text-subtle mt-0.5">
                            Total ≈ {fmtDisplay(card.balanceInBase)}
                          </p>
                        )}
                      </div>

                      <div className="rounded-xl border border-line bg-surface-soft/45 px-2.5 py-2">
                        <p className="text-[10px] uppercase tracking-wide font-semibold text-subtle">
                          Pago Contado
                        </p>
                        <p className="text-sm font-bold text-ink mt-0.5">
                          {formatMoney(contadoPrimary, card.currency)}
                        </p>
                        {isBimonetary && card.secondary_currency && (
                          <p className="text-[11px] font-semibold text-primary-bright">
                            + {formatMoney(contadoSecondary, card.secondary_currency)}
                          </p>
                        )}
                        {(isBimonetary || card.currency !== displayCur) &&
                          contadoCombinedInBase > 0 && (
                            <p className="text-[10px] text-subtle mt-0.5">
                              Total ≈ {fmtDisplay(contadoCombinedInBase)}
                            </p>
                          )}
                      </div>

                      <div className="rounded-xl border border-line bg-surface-soft/45 px-2.5 py-2">
                        <p className="text-[10px] uppercase tracking-wide font-semibold text-subtle">
                          Pago Mínimo
                        </p>
                        <p className="text-sm font-bold text-muted mt-0.5">
                          {minPrimary > 0
                            ? formatMoney(minPrimary, card.currency)
                            : isBimonetary && minSecondary > 0
                              ? formatMoney(0, card.currency)
                              : "—"}
                        </p>
                        {isBimonetary && card.secondary_currency && (
                          <p className="text-[11px] font-semibold text-muted">
                            {minSecondary > 0
                              ? `+ ${formatMoney(minSecondary, card.secondary_currency)}`
                              : "—"}
                          </p>
                        )}
                        {(isBimonetary || card.currency !== displayCur) &&
                          minCombinedInBase > 0 && (
                            <p className="text-[10px] text-subtle mt-0.5">
                              Total ≈ {fmtDisplay(minCombinedInBase)}
                            </p>
                          )}
                      </div>
                    </div>

                    {util !== null && (
                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px] text-subtle tabular-nums">
                          <span>Uso de límite: {util}%</span>
                          <span>Límite: {formatMoney(card.credit_limit!, card.currency)}</span>
                        </div>
                        <div className="h-2 rounded-full bg-surface-soft overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              util >= 70
                                ? "bg-danger-solid"
                                : util >= 30
                                  ? "bg-warning"
                                  : "bg-success"
                            }`}
                            style={{ width: `${Math.min(100, util)}%` }}
                          />
                        </div>
                      </div>
                    )}

                    {Boolean(expandedAccountLedgers[card.id]) && (
                      <AccountMonthlyLedgerPanel
                        panelId={`account-ledger-${card.id}`}
                        accountCurrency={card.currency}
                        monthLabel={monthLabel}
                        activity={
                          accountMonthlyActivityMap.get(card.id) ?? {
                            entries: [],
                            inflows: 0,
                            outflows: 0,
                            net: 0,
                            count: 0,
                          }
                        }
                        isLiability
                        onViewAllMovements={() => openAccountMovements(card.id)}
                      />
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-line text-xs">
                      <span className="text-subtle inline-flex items-center gap-1.5 text-[11px]">
                        <CalendarClock size={13} />
                        Corte día {card.cut_off_day ?? "—"} · Pago día{" "}
                        {card.payment_due_day ?? "—"}
                        {cyc?.nextDueDate ? ` (${cyc.nextDueDate})` : ""}
                      </span>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          aria-expanded={Boolean(expandedAccountLedgers[card.id])}
                          aria-controls={`account-ledger-${card.id}`}
                          onClick={() => toggleAccountLedger(card.id)}
                          className={`inline-flex min-h-11 sm:min-h-9 items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-medium transition cursor-pointer ${
                            expandedAccountLedgers[card.id]
                              ? "border-line-strong bg-surface-raised text-ink"
                              : "border-line bg-surface-soft text-ink hover:border-line-strong"
                          }`}
                        >
                          <span>
                            Movimientos ({accountMonthlyActivityMap.get(card.id)?.count ?? 0})
                          </span>
                          {expandedAccountLedgers[card.id] ? (
                            <ChevronUp size={12} aria-hidden="true" />
                          ) : (
                            <ChevronDown size={12} aria-hidden="true" />
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => setScannerModal({ open: true, targetAccount: card })}
                          className="inline-flex min-h-11 sm:min-h-9 items-center gap-1 rounded-xl border border-line bg-surface-soft px-2.5 py-1.5 text-[11px] font-medium text-ink hover:border-primary/50 transition cursor-pointer"
                        >
                          <Camera size={12} aria-hidden="true" />
                          Captura
                        </button>

                        {!cyc?.isPaidThisCycle && (
                          <>
                            {hasMinAmount && !cyc?.isMinimumPaidThisCycle && (
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() =>
                                  setCardPaymentModal({
                                    card,
                                    initialTier: "minimum",
                                  })
                                }
                                className="inline-flex min-h-11 sm:min-h-9 items-center gap-1 rounded-xl border border-warning-line bg-warning-soft px-2.5 py-1.5 text-[11px] font-semibold text-warning hover:opacity-90 transition cursor-pointer"
                              >
                                Mínimo
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() =>
                                setCardPaymentModal({
                                  card,
                                  initialTier: "full",
                                })
                              }
                              className="inline-flex min-h-11 sm:min-h-9 items-center gap-1 rounded-xl border border-primary/45 bg-primary/14 px-2.5 py-1.5 text-[11px] font-semibold text-primary-bright hover:bg-primary hover:text-on-primary transition cursor-pointer"
                            >
                              <Check size={12} aria-hidden="true" />
                              Pagar Contado
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </GlassCard>
                );
              })}
            </div>
          )}

          {/* Investment Cash Accounts (same 2-column card grid with monthly ledger) */}
          {investmentCashAccounts.length > 0 && (
            <div className="space-y-3 pt-1">
              <h2 className="text-sm font-semibold text-ink flex items-center gap-2">
                <Landmark size={15} className="text-muted" aria-hidden="true" />
                Cuentas de inversión / efectivo en plataforma
              </h2>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {investmentCashAccounts.map((acc) => {
                  const activity = accountMonthlyActivityMap.get(acc.id) ?? {
                    entries: [],
                    inflows: 0,
                    outflows: 0,
                    net: 0,
                    count: 0,
                  };
                  return (
                    <LiquidAccountCard
                      key={acc.id}
                      account={acc}
                      activity={activity}
                      monthLabel={monthLabel}
                      displayCurrency={displayCur}
                      fmtDisplay={fmtDisplay}
                      expanded={Boolean(expandedAccountLedgers[acc.id])}
                      saving={saving}
                      onToggleExpanded={() => toggleAccountLedger(acc.id)}
                      onAdjustBalance={() => {
                        setQuickBalanceAcc(acc);
                        setQuickBalanceValue(String(acc.current_balance));
                        setQuickBalanceNote("");
                      }}
                      onEdit={() => setAccountModal({ open: true, editing: acc })}
                      onDelete={async () => {
                        await deleteAccount(acc.id);
                        showToast("Cuenta eliminada.");
                      }}
                      onViewAllMovements={() => openAccountMovements(acc.id)}
                    />
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB: POR COBRAR (PRÓXIMOS INGRESOS — ÚNICOS Y RECURRENTES, SEPARADO DE DEUDAS) */}
      {tab === "cobrar" && Boolean(overview) && (
        <div
          id={isSaasCustomer ? undefined : "finance-panel-cobrar"}
          role={isSaasCustomer ? undefined : "tabpanel"}
          aria-labelledby={isSaasCustomer ? undefined : "finance-tab-cobrar"}
          className="space-y-4"
        >
          <ReceivablesSection
            receivables={receivables}
            recurringIncomes={recurringIncomes}
            totalReceivablesInBase={summary?.totalReceivablesInBase ?? 0}
            receivables30dInBase={summary?.receivables30dInBase ?? 0}
            upcomingObligations30dInBase={summary?.upcomingUnpaid30dInBase ?? 0}
            displayCur={displayCur}
            saving={saving}
            fmtDisplay={fmtDisplay}
            fmtEquivalentInDisplay={fmtEquivalentInDisplay}
            onNew={(opts) =>
              setReceivableModal({
                open: true,
                editing: null,
                defaultCategory: opts?.defaultCategory,
                defaultRecurring: opts?.defaultRecurring,
              })
            }
            onDictate={() => openColibriForFinance({ voice: true })}
            onEdit={(item) => setReceivableModal({ open: true, editing: item })}
            onCollect={(item) => setReceivableCollectModal(item)}
            onDelete={async (item) => {
              await deleteReceivable(item.id);
              showToast(`Cuenta por cobrar de ${item.client_name} eliminada.`);
            }}
            onCollectRecurring={(rec) => setRecurringPaymentModal(rec)}
            onEditRecurring={(rec) => setRecurringModal({ open: true, editing: rec })}
            onDeleteRecurring={async (rec) => {
              await deleteRecurring(rec.id);
              showToast(`Cobro recurrente «${rec.name}» eliminado.`);
            }}
          />
        </div>
      )}

      {/* TAB 4: DEUDAS GENERALES (SOLO LO QUE DEBES PAGAR A OTROS) */}
      {tab === "deudas" && Boolean(overview) && (
        <div
          id={isSaasCustomer ? undefined : "finance-panel-deudas"}
          role={isSaasCustomer ? undefined : "tabpanel"}
          aria-labelledby={isSaasCustomer ? undefined : "finance-tab-deudas"}
          className="space-y-4"
        >
          {/* Consolidated Total Debt & Native Currency Breakdown */}
          {summary && summary.totalDebtInBase > 0 && (
            <GlassCard className="border-warning-line/60 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] uppercase tracking-wider text-warning font-semibold">
                    Panorama total de deudas (Tarjetas + Generales)
                  </p>
                  <p className="text-xl sm:text-2xl font-bold text-ink tabular-nums mt-0.5">
                    {fmtDisplay(summary.totalDebtInBase)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPrefsModalOpen(true)}
                  className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-xl border border-line bg-surface-soft px-2.5 py-1.5 text-[11px] font-medium text-muted hover:border-primary/50 hover:text-ink transition cursor-pointer"
                >
                  <span>
                    TC: 1 USD = <strong className="text-ink">{fxRates.USD ?? 7.75} {baseCur}</strong>
                  </span>
                  <span className="text-primary-bright font-semibold">Editar</span>
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {/* Breakdown by source (Cards vs General Debts) */}
                <div className="rounded-xl border border-line bg-surface-soft/45 p-3 space-y-1.5 text-xs tabular-nums">
                  <p className="text-[10px] uppercase tracking-wider text-subtle font-semibold">
                    Cómo se suma tu deuda total
                  </p>
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => selectTab("tarjetas")}
                      className="inline-flex min-h-11 sm:min-h-9 items-center text-muted hover:text-primary-bright hover:underline text-left cursor-pointer"
                    >
                      Tarjetas de crédito ({creditCards.length}) →
                    </button>
                    <span className="font-semibold text-ink">
                      {fmtDisplay(summary.totalCardDebtInBase)}
                    </span>
                  </div>
                  {(summary.totalCardContadoInBase > 0 || summary.totalCardMinimumInBase > 0) && (
                    <p className="text-[11px] text-subtle">
                      Contado ciclo: {fmtDisplay(summary.totalCardContadoInBase)} · Mínimo:{" "}
                      {fmtDisplay(summary.totalCardMinimumInBase)}
                    </p>
                  )}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted">
                      Deudas generales ({activeDebts.length + legacyLoanAccounts.length})
                    </span>
                    <span className="font-semibold text-ink">
                      {fmtDisplay(summary.totalGeneralDebtInBase)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-line font-bold">
                    <span className="text-ink">Total consolidado</span>
                    <span className="text-warning">{fmtDisplay(summary.totalDebtInBase)}</span>
                  </div>
                </div>

                {/* Breakdown by native currency (GTQ vs USD -> GTQ) */}
                <div className="rounded-xl border border-line bg-surface-soft/45 p-3 space-y-1.5 text-xs tabular-nums">
                  <p className="text-[10px] uppercase tracking-wider text-subtle font-semibold">
                    Desglose por moneda (conversión automática)
                  </p>
                  {summary.debtByCurrency.map((row) => (
                    <div
                      key={row.currency}
                      className="flex items-center justify-between gap-2"
                    >
                      <span className="text-muted">
                        En {row.currency}
                        {row.currency !== baseCur ? ` (× ${row.fxRateToBase})` : ""}
                      </span>
                      <span className="font-semibold text-ink text-right">
                        {formatMoney(row.nativeTotal, row.currency)}
                        {row.currency !== displayCur && (
                          <span className="ml-1.5 text-[11px] font-normal text-primary-bright">
                            ≈ {fmtDisplay(row.equivalentInBase)}
                          </span>
                        )}
                      </span>
                    </div>
                  ))}
                  <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-line font-bold">
                    <span className="text-ink">Total en {displayCur}</span>
                    <span className="text-warning">{fmtDisplay(summary.totalDebtInBase)}</span>
                  </div>
                </div>
              </div>
            </GlassCard>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-ink">
                Deudas generales (personas, préstamos y pendientes)
              </h2>
              <p className="text-xs text-subtle">
                Subtotal deudas generales:{" "}
                <strong className="text-warning tabular-nums">
                  {summary ? fmtDisplay(summary.totalGeneralDebtInBase) : "—"}
                </strong>{" "}
                · {activeDebts.length + legacyLoanAccounts.length}{" "}
                {activeDebts.length + legacyLoanAccounts.length === 1
                  ? "deuda activa"
                  : "deudas activas"}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setScannerModal({ open: true, targetAccount: null })}
                className="btn-secondary min-h-11 sm:min-h-9 !py-2 !px-3 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Camera size={14} aria-hidden="true" />
                Subir captura
              </button>
              <button
                type="button"
                onClick={() => setDebtModal({ open: true, editing: null })}
                className="btn-primary min-h-11 sm:min-h-9 !py-2 !px-3.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus size={14} />
                Nueva deuda general
              </button>
            </div>
          </div>

          {activeDebts.length === 0 && legacyLoanAccounts.length === 0 ? (
            <GlassCard className="text-center py-8 space-y-3">
              <HandCoins size={24} className="mx-auto text-subtle" aria-hidden="true" />
              <div className="space-y-1">
                <p className="text-sm font-medium text-ink">Sin deudas generales activas</p>
                <p className="text-xs text-subtle max-w-md mx-auto">
                  Registra lo que le debes a personas, préstamos personales o facturas atrasadas (o dile a Colibrí: «Le debo Q2,500 a Carlos»). Cada abono se descuenta de tu capital actual.
                </p>
              </div>
              <div>
                <button
                  type="button"
                  onClick={() => setDebtModal({ open: true, editing: null })}
                  className="btn-primary min-h-11 sm:min-h-9 px-4 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus size={14} aria-hidden="true" />
                  Registrar deuda
                </button>
              </div>
            </GlassCard>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {activeDebts.map((debt) => {
                const dueTone =
                  debt.daysUntilDue === null
                    ? "border-line bg-surface-soft text-muted"
                    : debt.daysUntilDue <= 0
                      ? "border-danger-line bg-danger-soft text-danger-text"
                      : debt.daysUntilDue <= 5
                        ? "border-warning-line bg-warning-soft text-warning"
                        : "border-line bg-surface-soft text-muted";
                const dueLabel =
                  debt.daysUntilDue === null
                    ? "Sin fecha límite"
                    : debt.daysUntilDue < 0
                      ? `Vencida hace ${Math.abs(debt.daysUntilDue)}d`
                      : debt.daysUntilDue === 0
                        ? "Vence hoy"
                        : debt.daysUntilDue === 1
                          ? "Vence mañana"
                          : `Vence en ${debt.daysUntilDue}d`;

                return (
                  <GlassCard key={debt.id} className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h3 className="text-sm font-semibold text-ink truncate">
                            {debt.creditor}
                          </h3>
                          <span className="rounded-full border border-line bg-surface-soft px-2 py-0.5 text-[10px] text-muted">
                            {FINANCE_DEBT_CATEGORY_LABELS[debt.category]}
                          </span>
                        </div>
                        <p className="text-xs text-subtle truncate mt-0.5">{debt.title}</p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => setDebtModal({ open: true, editing: debt })}
                          aria-label="Editar deuda"
                          className="inline-flex min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-ink transition cursor-pointer"
                        >
                          <Pencil size={14} aria-hidden="true" />
                        </button>
                        <ConfirmDeleteButton
                          disabled={saving}
                          ariaLabel="Eliminar deuda"
                          onConfirm={async () => {
                            await deleteDebt(debt.id);
                            showToast("Deuda eliminada.");
                          }}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div className="rounded-xl border border-line bg-surface-soft/45 px-3 py-2">
                        <div className="flex items-center justify-between gap-1">
                          <p className="text-[10px] uppercase tracking-wide text-subtle">
                            Saldo pendiente
                          </p>
                          <span className="rounded border border-line bg-surface-raised px-1.5 py-0.5 text-[10px] font-mono font-semibold text-muted">
                            {debt.currency}
                          </span>
                        </div>
                        <p className="text-base font-bold text-warning tabular-nums">
                          {formatMoney(debt.remaining_balance, debt.currency)}
                        </p>
                        {debt.currency !== displayCur && (
                          <p className="text-[10px] text-subtle tabular-nums">
                            ≈ {fmtEquivalentInDisplay(debt.remaining_balance, debt.currency)}
                          </p>
                        )}
                      </div>
                      <div className="rounded-xl border border-line bg-surface-soft/45 px-3 py-2">
                        <p className="text-[10px] uppercase tracking-wide text-subtle">
                          Vencimiento
                        </p>
                        <span
                          className={`mt-1 inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${dueTone}`}
                        >
                          {dueLabel}
                        </span>
                        {debt.due_date && (
                          <p className="text-[10px] font-mono text-subtle mt-0.5">
                            {debt.due_date}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] text-subtle tabular-nums">
                        <span>
                          Pagado: {formatMoney(debt.paidAmount, debt.currency)} ({debt.progressPct}%)
                        </span>
                        <span>Original: {formatMoney(debt.original_amount, debt.currency)}</span>
                      </div>
                      <div className="h-2 rounded-full bg-surface-soft overflow-hidden">
                        <div
                          className="h-full rounded-full bg-success transition-[width]"
                          style={{ width: `${Math.min(100, debt.progressPct)}%` }}
                        />
                      </div>
                    </div>

                    {debt.notes && (
                      <p className="text-[11px] text-muted truncate">{debt.notes}</p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-line">
                      <span className="text-[11px] text-subtle tabular-nums">
                        {debt.monthly_payment
                          ? `Cuota acordada: ${formatMoney(debt.monthly_payment, debt.currency)}`
                          : "Abonos flexibles"}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => setDebtPaymentModal({ debt, prefillFull: false })}
                          className="inline-flex min-h-11 sm:min-h-9 items-center gap-1 rounded-xl border border-primary/45 bg-primary/14 px-3 py-1.5 text-xs font-semibold text-primary-bright hover:bg-primary hover:text-on-primary transition cursor-pointer"
                        >
                          <HandCoins size={13} aria-hidden="true" />
                          Abonar
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => setDebtPaymentModal({ debt, prefillFull: true })}
                          className="inline-flex min-h-11 sm:min-h-9 items-center gap-1 rounded-xl border border-success-line bg-success-soft px-2.5 py-1.5 text-xs font-semibold text-success hover:opacity-90 transition cursor-pointer"
                        >
                          <Check size={13} aria-hidden="true" />
                          Liquidar
                        </button>
                      </div>
                    </div>
                  </GlassCard>
                );
              })}
            </div>
          )}

          {legacyLoanAccounts.length > 0 && (
            <GlassCard className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-subtle">
                Préstamos registrados como cuenta
              </h3>
              <div className="divide-y divide-line">
                {legacyLoanAccounts.map((acc) => (
                  <div
                    key={acc.id}
                    className="py-2.5 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-ink truncate">
                        {formatAccountDisplayName(acc)}
                      </p>
                      <p className="text-[11px] text-subtle">
                        {FINANCE_ACCOUNT_TYPE_LABELS[acc.account_type]}
                        {acc.institution ? ` · ${acc.institution}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-bold text-warning tabular-nums">
                        {formatMoney(acc.current_balance, acc.currency)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setAccountModal({ open: true, editing: acc })}
                        aria-label="Editar préstamo"
                        className="inline-flex min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-ink transition cursor-pointer"
                      >
                        <Pencil size={14} aria-hidden="true" />
                      </button>
                      <ConfirmDeleteButton
                        disabled={saving}
                        ariaLabel="Eliminar préstamo"
                        onConfirm={async () => {
                          await deleteAccount(acc.id);
                          showToast("Préstamo eliminado.");
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </GlassCard>
          )}

          {settledDebts.length > 0 && (
            <GlassCard className="space-y-2.5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-success">
                Deudas liquidadas ({settledDebts.length})
              </h3>
              <div className="divide-y divide-line">
                {settledDebts.map((debt) => (
                  <div
                    key={debt.id}
                    className="py-2 flex items-center justify-between gap-2 text-xs opacity-75"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-ink truncate">
                        {debt.creditor} · {debt.title}
                      </p>
                      <p className="text-[11px] text-subtle">
                        Original: {formatMoney(debt.original_amount, debt.currency)} ·{" "}
                        {debt.status === "forgiven" ? "Condonada" : "Pagada 100%"}
                      </p>
                    </div>
                    <ConfirmDeleteButton
                      disabled={saving}
                      ariaLabel="Eliminar deuda liquidada"
                      onConfirm={async () => {
                        await deleteDebt(debt.id);
                        showToast("Registro eliminado.");
                      }}
                    />
                  </div>
                ))}
              </div>
            </GlassCard>
          )}
        </div>
      )}

      {/* TAB 4: SUSCRIPCIONES Y CUOTAS */}
      {tab === "suscripciones" && Boolean(overview) && (
        <div
          id={isSaasCustomer ? undefined : "finance-panel-suscripciones"}
          role={isSaasCustomer ? undefined : "tabpanel"}
          aria-labelledby={isSaasCustomer ? undefined : "finance-tab-suscripciones"}
        >
        <GlassCard className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-ink">
                Gastos recurrentes (fijos, variables y cuotas)
              </h2>
              <p className="text-xs text-subtle">
                Fijos:{" "}
                <strong className="text-ink tabular-nums">
                  {summary
                    ? fmtDisplay(
                        summary.monthlyFixedRecurringInBase ??
                          summary.monthlyRecurringExpensesInBase
                      )
                    : "—"}
                </strong>
                /mes
                {summary && (summary.monthlyVariableEstimateInBase ?? 0) > 0 && (
                  <>
                    {" "}
                    · Variables est.:{" "}
                    <strong className="text-ink tabular-nums">
                      ~{fmtDisplay(summary.monthlyVariableEstimateInBase ?? 0)}
                    </strong>
                    /mes
                  </>
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setRecurringModal({ open: true, editing: null })}
              className="btn-primary min-h-11 sm:min-h-9 !py-2 !px-3.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus size={14} />
              Nuevo gasto recurrente
            </button>
          </div>

          {(overview?.recurring ?? []).length === 0 ? (
            <div className="py-8 text-center space-y-3">
              <Repeat size={24} className="mx-auto text-subtle" aria-hidden="true" />
              <div className="space-y-1">
                <p className="text-sm font-medium text-ink">Sin compromisos recurrentes</p>
                <p className="text-xs text-subtle">
                  Di a Colibrí: «Registra alquiler Q3,500 fijo el día 1 y energía eléctrica variable el 15».
                </p>
              </div>
              <div>
                <button
                  type="button"
                  onClick={() => setRecurringModal({ open: true, editing: null })}
                  className="btn-primary min-h-11 sm:min-h-9 px-4 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus size={14} aria-hidden="true" />
                  Nuevo compromiso recurrente
                </button>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-line">
              {overview!.recurring.map((rec) => {
                const paused = rec.status === "paused";
                const isVar = rec.isVariable || rec.amount_mode === "variable";
                return (
                  <div
                    key={rec.id}
                    className={`py-3 flex flex-wrap items-center justify-between gap-3 text-xs ${
                      paused ? "opacity-60" : ""
                    }`}
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-ink">{rec.name}</span>
                        <span className="rounded-full border border-line bg-surface-soft px-2 py-0.5 text-[10px] text-muted">
                          {FINANCE_RECURRING_KIND_LABELS[rec.kind]} ·{" "}
                          {FINANCE_RECURRING_FREQUENCY_LABELS[rec.frequency]}
                        </span>
                        {isVar ? (
                          <span className="rounded-full border border-warning-line bg-warning-soft px-2 py-0.5 text-[10px] font-semibold text-warning">
                            Variable · Recordatorio
                          </span>
                        ) : (
                          <span className="rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary-bright">
                            Fijo
                          </span>
                        )}
                        {paused && (
                          <span className="rounded-full bg-warning-soft px-2 py-0.5 text-[10px] font-semibold text-warning">
                            Pausada
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-subtle">
                        {isVar ? "Próx. aviso:" : "Próx. cobro:"}{" "}
                        <strong className="text-ink">{rec.next_due_date}</strong> (
                        {rec.daysUntilDue <= 0
                          ? "hoy"
                          : `en ${rec.daysUntilDue}d`}
                        ){rec.accountLabel ? ` · ${rec.accountLabel}` : ""}
                        {rec.total_installments
                          ? ` · Cuota ${rec.paid_installments}/${rec.total_installments}`
                          : ""}
                        {isVar && rec.last_paid_date && rec.last_paid_amount
                          ? ` · Último: ${formatMoney(rec.last_paid_amount, rec.currency)} (${rec.last_paid_date})`
                          : ""}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="rounded-lg border border-line bg-surface-soft px-2 py-0.5 text-[10px] font-mono font-semibold text-muted">
                        {rec.currency}
                      </span>
                      <div className="text-right tabular-nums">
                        {isVar ? (
                          rec.effectiveAmount > 0 ? (
                            <>
                              <p className="font-bold text-ink">
                                ~{formatMoney(rec.effectiveAmount, rec.currency)}
                              </p>
                              <p className="text-[10px] text-subtle">
                                {rec.amount ? "Estimado" : "Último pago"}
                              </p>
                            </>
                          ) : (
                            <>
                              <p className="font-semibold text-muted">Variable</p>
                              <p className="text-[10px] text-subtle">Ingresar al pagar</p>
                            </>
                          )
                        ) : (
                          <>
                            <p className="font-bold text-ink">
                              {formatMoney(rec.amount ?? 0, rec.currency)}
                            </p>
                            {(rec.currency !== displayCur || rec.frequency !== "monthly") && (
                              <p className="text-[10px] text-subtle">
                                ≈{" "}
                                {rec.frequency !== "monthly"
                                  ? `${fmtDisplay(rec.monthlyNormalizedInBase)}/mes`
                                  : fmtEquivalentInDisplay(rec.amount ?? 0, rec.currency)}
                              </p>
                            )}
                          </>
                        )}
                      </div>

                      {!paused && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => setRecurringPaymentModal(rec)}
                          className="inline-flex min-h-11 sm:min-h-9 items-center gap-1 rounded-lg border border-primary/40 bg-primary/14 px-2.5 py-1.5 text-[11px] font-semibold text-primary-bright hover:bg-primary hover:text-on-primary transition cursor-pointer"
                        >
                          <Check size={12} aria-hidden="true" />
                          {isVar ? "Registrar monto" : "Pagar"}
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={saving}
                        onClick={async () => {
                          await updateRecurring(rec.id, {
                            status: paused ? "active" : "paused",
                          });
                          showToast(paused ? `${rec.name} reactivada.` : `${rec.name} pausada.`);
                        }}
                        aria-label={paused ? "Reactivar" : "Pausar"}
                        className="inline-flex min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-ink transition cursor-pointer"
                      >
                        {paused ? <Play size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />}
                      </button>

                      <button
                        type="button"
                        onClick={() => setRecurringModal({ open: true, editing: rec })}
                        aria-label="Editar compromiso"
                        className="inline-flex min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-ink transition cursor-pointer"
                      >
                        <Pencil size={14} aria-hidden="true" />
                      </button>

                      <ConfirmDeleteButton
                        disabled={saving}
                        ariaLabel="Eliminar compromiso"
                        onConfirm={async () => {
                          await deleteRecurring(rec.id);
                          showToast("Compromiso eliminado.");
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </GlassCard>
        </div>
      )}

      {/* TAB 5: INVERSIONES */}
      {tab === "inversiones" && Boolean(overview) && (
        <div
          id={isSaasCustomer ? undefined : "finance-panel-inversiones"}
          role={isSaasCustomer ? undefined : "tabpanel"}
          aria-labelledby={isSaasCustomer ? undefined : "finance-tab-inversiones"}
          className="space-y-4"
        >
          {/* Live Bridge Card to /trading (IBKR Options — owner only) */}
          {overview && !isSaasCustomer && (
            <GlassCard className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <p className="text-xs text-muted font-semibold flex items-center gap-1.5">
                  <LineChart size={13} aria-hidden="true" /> Puente en vivo · Opciones IBKR (/trading)
                </p>
                <div className="flex flex-wrap items-baseline gap-4 text-xs tabular-nums">
                  <span>
                    Posiciones abiertas:{" "}
                    <strong className="text-ink">
                      {overview.tradingBridge.openTradesCount} (
                      {formatMoney(overview.tradingBridge.openPremiumUsd, "USD")})
                    </strong>
                  </span>
                  <span>
                    PnL del mes:{" "}
                    <strong
                      className={
                        overview.tradingBridge.monthRealizedPnlUsd >= 0
                          ? "text-success"
                          : "text-danger-text"
                      }
                    >
                      {formatMoney(overview.tradingBridge.monthRealizedPnlUsd, "USD", {
                        signed: true,
                      })}
                    </strong>
                  </span>
                  <span>
                    PnL acumulado:{" "}
                    <strong
                      className={
                        overview.tradingBridge.allTimeRealizedPnlUsd >= 0
                          ? "text-success"
                          : "text-danger-text"
                      }
                    >
                      {formatMoney(overview.tradingBridge.allTimeRealizedPnlUsd, "USD", {
                        signed: true,
                      })}
                    </strong>
                  </span>
                </div>
              </div>
              <Link
                href="/trading"
                className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs font-medium text-ink hover:border-primary/50"
              >
                <span>Abrir /trading</span>
                <ExternalLink size={12} />
              </Link>
            </GlassCard>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5">
              <h2 className="text-sm font-semibold text-ink">Portafolio de inversiones</h2>
              {summary && (() => {
                const mGains = summary.monthInvestmentGainsInBase ?? 0;
                const mLosses = summary.monthInvestmentLossesInBase ?? 0;
                const mNet = summary.monthInvestmentNetPnlInBase ?? 0;
                return (
                  <div className="space-y-0.5 text-xs text-subtle tabular-nums">
                    <p>
                      Valor total:{" "}
                      <strong className="text-ink">
                        {fmtDisplay(summary.totalInvestmentsValueInBase)}
                      </strong>{" "}
                      · Invertido:{" "}
                      <span className="text-ink">
                        {fmtDisplay(summary.totalInvestmentsCostInBase)}
                      </span>
                    </p>
                    <p>
                      Retorno acumulado:{" "}
                      <strong
                        className={
                          summary.totalInvestmentsReturnInBase >= 0
                            ? "text-success"
                            : "text-danger-text"
                        }
                      >
                        {fmtDisplay(summary.totalInvestmentsReturnInBase, { signed: true })}
                      </strong>
                      {(mGains > 0 || mLosses > 0) && (
                        <>
                          {" · "}Mes:{" "}
                          <span className="text-success">
                            +{fmtDisplay(mGains)}
                          </span>{" "}
                          /{" "}
                          <span className="text-danger-text">
                            −{fmtDisplay(mLosses)}
                          </span>{" "}
                          ={" "}
                          <strong className={mNet >= 0 ? "text-success" : "text-danger-text"}>
                            {fmtDisplay(mNet, { signed: true })}
                          </strong>
                        </>
                      )}
                    </p>
                  </div>
                );
              })()}
            </div>
            <button
              type="button"
              onClick={() => setInvestmentModal({ open: true, editing: null })}
              className="btn-primary min-h-11 sm:min-h-9 !py-2 !px-3.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus size={14} />
              Nueva inversión
            </button>
          </div>

          {quickInvAction && (() => {
            const parsedAmt = Number(quickInvAmount);
            const hasAmt = quickInvAmount.trim() !== "" && Number.isFinite(parsedAmt) && parsedAmt >= 0;
            const eqBase =
              hasAmt && quickInvAction.investment.currency !== baseCur
                ? convertAmountBetweenCurrencies(
                    parsedAmt,
                    quickInvAction.investment.currency,
                    baseCur,
                    baseCur,
                    fxRates
                  )
                : null;
            const showAccountSelect =
              quickInvAction.mode === "contribute" ||
              quickInvAction.mode === "withdraw" ||
              quickInvAction.mode === "record_yield" ||
              quickInvAction.mode === "record_expense";
            const selectableAccounts =
              quickInvAction.mode === "record_expense" ? accounts : liquidAccounts;
            const isNegativeMode =
              quickInvAction.mode === "record_loss" || quickInvAction.mode === "record_expense";
            return (
              <GlassCard className="border-line-strong space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-ink">
                    {quickInvAction.mode === "contribute"
                      ? `Registrar aporte en ${quickInvAction.investment.name}`
                      : quickInvAction.mode === "withdraw"
                        ? quickInvAction.investment.isProductive
                          ? `Registrar retiro / venta de ${quickInvAction.investment.name}`
                          : `Registrar retiro de ${quickInvAction.investment.name}`
                        : quickInvAction.mode === "record_loss"
                          ? `Registrar pérdida de mercado en ${quickInvAction.investment.name}`
                          : quickInvAction.mode === "record_expense"
                            ? `Registrar gasto operativo de ${quickInvAction.investment.name}`
                            : quickInvAction.mode === "record_yield"
                              ? quickInvAction.investment.isProductive
                                ? `Registrar ingreso generado por ${quickInvAction.investment.name}`
                                : `Registrar ganancia / dividendo en ${quickInvAction.investment.name}`
                              : `Actualizar valor actual de ${quickInvAction.investment.name}`}
                  </p>
                  {eqBase !== null && (
                    <span className="text-[11px] text-primary-bright font-mono tabular-nums">
                      ≈{" "}
                      {formatMoney(isNegativeMode ? -eqBase : eqBase, baseCur, {
                        signed: quickInvAction.mode === "record_yield" || isNegativeMode,
                      })}
                    </span>
                  )}
                </div>
                <form
                  onSubmit={(e) => void handleQuickInvSubmit(e)}
                  className="flex flex-wrap items-center gap-2"
                >
                  <input
                    type="number"
                    name="quick-inv-amount"
                    autoComplete="off"
                    aria-label={`Monto en ${quickInvAction.investment.currency}`}
                    inputMode="decimal"
                    step="0.01"
                    min="0"
                    value={quickInvAmount}
                    onChange={(e) => setQuickInvAmount(e.target.value)}
                    placeholder={`Monto (${quickInvAction.investment.currency})…`}
                    className="input-field !w-40 !py-2 text-xs tabular-nums"
                    required
                  />
                  {showAccountSelect && (
                    <select
                      value={quickInvAccountId}
                      onChange={(e) => setQuickInvAccountId(e.target.value)}
                      aria-label="Cuenta bancaria asociada"
                      className="input-field !w-auto !py-2 text-xs"
                    >
                      <option value="">
                        {quickInvAction.mode === "record_yield"
                          ? quickInvAction.investment.isProductive
                            ? "Sin mover cuenta (solo registrar en utilidad)"
                            : "Se queda invertido (suma al valor)"
                          : "Sin mover cuenta"}
                      </option>
                      {selectableAccounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {quickInvAction.mode === "contribute" ||
                          quickInvAction.mode === "record_expense"
                            ? acc.account_type === "credit_card"
                              ? "Cargar a "
                              : "Descontar de "
                            : "Sumar a "}
                          {formatAccountDisplayName(acc)} ({formatMoney(acc.current_balance, acc.currency)})
                        </option>
                      ))}
                    </select>
                  )}
                  <input
                    type="text"
                    name="quick-inv-note"
                    autoComplete="off"
                    aria-label="Concepto o nota del movimiento de inversión"
                    value={quickInvNote}
                    onChange={(e) => setQuickInvNote(e.target.value)}
                    placeholder={
                      quickInvAction.mode === "record_expense"
                        ? "Concepto (ej. Repuestos, insumos)…"
                        : "Nota (ej. Venta del día / Semana 4)…"
                    }
                    className="input-field !w-52 !py-2 text-xs"
                  />
                  {quickInvAction.mode === "record_yield" && !quickInvAction.investment.isProductive && (
                    <label className="flex items-center gap-1.5 text-xs text-muted">
                      <input
                        type="checkbox"
                        checked={quickInvIsDividend}
                        onChange={(e) => setQuickInvIsDividend(e.target.checked)}
                      />
                      Es dividendo / interés
                    </label>
                  )}
                  <button
                    type="submit"
                    disabled={saving}
                    className="btn-primary min-h-11 sm:min-h-9 !py-2 !px-3 text-xs cursor-pointer"
                  >
                    Guardar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setQuickInvAction(null);
                      setQuickInvAccountId("");
                      setQuickInvNote("");
                    }}
                    className="btn-secondary min-h-11 sm:min-h-9 !py-2 !px-3 text-xs cursor-pointer"
                  >
                    Cancelar
                  </button>
                </form>
              </GlassCard>
            );
          })()}

          {(overview?.investments ?? []).length === 0 ? (
            <GlassCard className="text-center py-8 space-y-3">
              <TrendingUp size={24} className="mx-auto text-subtle" aria-hidden="true" />
              <div className="space-y-1">
                <p className="text-sm font-medium text-ink">Sin posiciones registradas aún</p>
                <p className="text-xs text-subtle max-w-md mx-auto">
                  Registra tus ahorros productivos, fondos, ETFs o negocios en Q o US$ para seguir su rendimiento y retorno acumulado.
                </p>
              </div>
              <div>
                <button
                  type="button"
                  onClick={() => setInvestmentModal({ open: true, editing: null })}
                  className="btn-primary min-h-11 sm:min-h-9 px-4 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus size={14} aria-hidden="true" />
                  Agregar inversión
                </button>
              </div>
            </GlassCard>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {overview!.investments.map((inv) => {
                const showDisplayEq = inv.currency.toUpperCase() !== displayCur.toUpperCase();
                return (
                  <GlassCard key={inv.id} className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <h3 className="text-sm font-semibold text-ink truncate">{inv.name}</h3>
                          {inv.ticker && (
                            <span className="rounded bg-surface-soft px-1.5 py-0.5 font-mono text-[10px] font-semibold text-primary-bright">
                              {inv.ticker}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-subtle">
                          {FINANCE_ASSET_TYPE_LABELS[inv.asset_type]}
                          {inv.platform ? ` · ${inv.platform}` : ""} · {inv.currency}
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setInvestmentModal({ open: true, editing: inv })}
                          aria-label="Editar inversión"
                          className="inline-flex min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-ink transition cursor-pointer"
                        >
                          <Pencil size={14} aria-hidden="true" />
                        </button>
                        <ConfirmDeleteButton
                          disabled={saving}
                          ariaLabel="Eliminar inversión"
                          onConfirm={async () => {
                            await deleteInvestment(inv.id);
                            showToast("Inversión eliminada.");
                          }}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-xs tabular-nums">
                      <div className="rounded-xl border border-line bg-surface-soft/45 px-2.5 py-2">
                        <p className="text-[10px] text-subtle">
                          {inv.isProductive ? "Valor del activo" : "Valor actual"}
                        </p>
                        <p className="font-bold text-ink mt-0.5">
                          {formatMoney(inv.current_value, inv.currency)}
                        </p>
                        {showDisplayEq && (
                          <p className="text-[10px] text-subtle mt-0.5">
                            ≈ {fmtDisplay(inv.currentValueInBase)}
                          </p>
                        )}
                      </div>
                      <div className="rounded-xl border border-line bg-surface-soft/45 px-2.5 py-2">
                        <p className="text-[10px] text-subtle">Invertido</p>
                        <p className="font-semibold text-muted mt-0.5">
                          {formatMoney(inv.invested_capital, inv.currency)}
                        </p>
                        {showDisplayEq && (
                          <p className="text-[10px] text-subtle mt-0.5">
                            ≈ {fmtDisplay(inv.investedCapitalInBase)}
                          </p>
                        )}
                      </div>
                      <div className="rounded-xl border border-line bg-surface-soft/45 px-2.5 py-2">
                        <p className="text-[10px] text-subtle">
                          {inv.isProductive ? "Utilidad neta" : "Retorno total"}
                        </p>
                        <p
                          className={`font-bold mt-0.5 ${
                            (inv.isProductive ? inv.operatingCashflowNet : inv.totalReturn) >= 0
                              ? "text-success"
                              : "text-danger-text"
                          }`}
                        >
                          {formatMoney(
                            inv.isProductive ? inv.operatingCashflowNet : inv.totalReturn,
                            inv.currency,
                            { signed: true }
                          )}
                          {!inv.isProductive && inv.roiPct !== null
                            ? ` (${inv.roiPct >= 0 ? "+" : ""}${inv.roiPct}%)`
                            : ""}
                        </p>
                        {showDisplayEq && (
                          <p className="text-[10px] text-subtle mt-0.5">
                            ≈{" "}
                            {fmtDisplay(
                              inv.isProductive
                                ? inv.operatingCashflowNetInBase
                                : inv.totalReturnInBase,
                              { signed: true }
                            )}
                          </p>
                        )}
                      </div>
                    </div>

                    {inv.isProductive && (
                      <div className="rounded-xl border border-line bg-surface-soft/35 px-3 py-2 space-y-1.5 text-[11px] tabular-nums">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-muted">
                            Ingresos:{" "}
                            <strong className="text-success">
                              +{formatMoney(inv.realized_gains + inv.dividends_received, inv.currency)}
                            </strong>{" "}
                            · Gastos:{" "}
                            <strong className="text-danger-text">
                              −{formatMoney(inv.operating_expenses, inv.currency)}
                            </strong>
                          </span>
                          {inv.paybackPct !== null && (
                            <span className="font-semibold text-primary-bright">
                              {inv.paybackPct >= 100
                                ? `¡Recuperado (${inv.paybackPct}%)!`
                                : `Recuperado: ${Math.max(0, inv.paybackPct)}%`}
                            </span>
                          )}
                        </div>
                        {inv.paybackPct !== null && (
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-raised">
                            <div
                              className="h-full rounded-full bg-primary transition-[width]"
                              style={{
                                width: `${Math.max(0, Math.min(100, inv.paybackPct))}%`,
                              }}
                            />
                          </div>
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap gap-1.5 pt-1 border-t border-line">
                      <button
                        type="button"
                        onClick={() => {
                          setQuickInvAction({ investment: inv, mode: "record_yield" });
                          setQuickInvAmount("");
                          setQuickInvAccountId(
                            inv.isProductive ? (inv.account_id ?? liquidAccounts[0]?.id ?? "") : ""
                          );
                          setQuickInvNote("");
                        }}
                        className="min-h-11 sm:min-h-9 rounded-lg border border-success-line bg-success-soft px-2.5 py-1 text-[11px] font-semibold text-success cursor-pointer"
                      >
                        {inv.isProductive ? "+ Ingreso" : "+ Ganancia"}
                      </button>
                      {inv.isProductive ? (
                        <button
                          type="button"
                          onClick={() => {
                            setQuickInvAction({ investment: inv, mode: "record_expense" });
                            setQuickInvAmount("");
                            setQuickInvAccountId(inv.account_id ?? liquidAccounts[0]?.id ?? "");
                            setQuickInvNote("");
                          }}
                          className="min-h-11 sm:min-h-9 rounded-lg border border-danger-line bg-danger-soft px-2.5 py-1 text-[11px] font-semibold text-danger-text cursor-pointer"
                        >
                          − Gasto
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setQuickInvAction({ investment: inv, mode: "record_loss" });
                            setQuickInvAmount("");
                            setQuickInvAccountId("");
                            setQuickInvNote("");
                          }}
                          className="min-h-11 sm:min-h-9 rounded-lg border border-danger-line bg-danger-soft px-2.5 py-1 text-[11px] font-semibold text-danger-text cursor-pointer"
                        >
                          − Pérdida
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setQuickInvAction({ investment: inv, mode: "contribute" });
                          setQuickInvAmount("");
                          setQuickInvAccountId(inv.account_id ?? "");
                          setQuickInvNote("");
                        }}
                        className="min-h-11 sm:min-h-9 rounded-lg border border-line bg-surface-soft px-2.5 py-1 text-[11px] font-medium text-ink hover:border-primary/50 cursor-pointer"
                      >
                        + Aporte
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setQuickInvAction({ investment: inv, mode: "withdraw" });
                          setQuickInvAmount("");
                          setQuickInvAccountId(inv.account_id ?? liquidAccounts[0]?.id ?? "");
                          setQuickInvNote("");
                        }}
                        className="min-h-11 sm:min-h-9 rounded-lg border border-line bg-surface-soft px-2.5 py-1 text-[11px] font-medium text-ink hover:border-primary/50 cursor-pointer"
                      >
                        {inv.isProductive ? "− Retiro / Venta" : "− Retiro"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setQuickInvAction({ investment: inv, mode: "update_value" });
                          setQuickInvAmount(String(inv.current_value));
                          setQuickInvAccountId("");
                          setQuickInvNote("");
                        }}
                        className="min-h-11 sm:min-h-9 rounded-lg border border-line bg-surface-soft px-2.5 py-1 text-[11px] font-medium text-muted hover:text-ink cursor-pointer"
                      >
                        Valor actual
                      </button>
                    </div>
                  </GlassCard>
                );
              })}
            </div>
          )}

          {(() => {
            const invTxs = (overview?.transactions ?? []).filter(
              (tx) =>
                tx.tx_type === "investment_buy" ||
                tx.tx_type === "investment_sell" ||
                tx.tx_type === "investment_yield" ||
                tx.tx_type === "investment_loss" ||
                tx.tx_type === "investment_expense"
            );
            if (invTxs.length === 0) return null;
            return (
              <GlassCard className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-subtle">
                    Flujo de inversiones en {formatMonthLabelEs(month)}
                  </h3>
                  <span className="text-[11px] text-subtle">{invTxs.length} registros</span>
                </div>
                <div className="divide-y divide-line">
                  {invTxs.map((tx) => {
                    const tone = txDirectionTone(tx.tx_type, tx.tags);
                    const acc = tx.account_id ? accountMap.get(tx.account_id) : null;
                    return (
                      <div
                        key={tx.id}
                        className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${tone.badgeClass}`}
                            >
                              {FINANCE_TX_TYPE_LABELS[tx.tx_type]}
                            </span>
                            <span className="font-semibold text-ink truncate">
                              {tx.merchant || "Inversión"}
                            </span>
                          </div>
                          <p className="text-[11px] text-subtle mt-0.5 truncate">
                            {tx.tx_date}
                            {acc ? ` · ${formatAccountDisplayName(acc)}` : " · Dentro de inversión"}
                            {tx.description ? ` · ${tx.description}` : ""}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 tabular-nums">
                          <div className="text-right">
                            <p className={`font-bold ${tone.colorClass}`}>
                              {tone.sign}
                              {formatMoney(tx.amount, tx.currency)}
                            </p>
                            {tx.currency.toUpperCase() !== displayCur.toUpperCase() && (
                              <p className="text-[10px] text-subtle">
                                ≈ {tone.sign}
                                {fmtDisplay(tx.amount_in_base)}
                              </p>
                            )}
                          </div>
                          <ConfirmDeleteButton
                            disabled={saving}
                            ariaLabel="Eliminar movimiento de inversión"
                            onConfirm={async () => {
                              await deleteTransaction(tx.id);
                              showToast("Movimiento de inversión revertido.");
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </GlassCard>
            );
          })()}
        </div>
      )}

      {/* Modals */}
      {txModal.open && (
        <TransactionFormModal
          initial={txModal.editing}
          preset={txModal.preset ?? null}
          defaultDate={today}
          baseCurrency={baseCur}
          fxRates={fxRates}
          accounts={accounts}
          investments={overview?.investments ?? []}
          debts={debts}
          saving={saving}
          onClose={() => setTxModal({ open: false, editing: null, preset: null })}
          onSubmit={async (payload) => {
            if (txModal.editing) {
              await updateTransaction(txModal.editing.id, payload);
              showToast("Movimiento actualizado.");
            } else {
              await createTransaction(payload);
              showToast("Movimiento registrado.");
              if (
                payload.tx_type === "income" ||
                payload.tx_type === "investment_yield"
              ) {
                const { amountInBase } = convertToBaseCurrency(
                  payload.amount,
                  payload.currency ?? baseCur,
                  baseCur,
                  fxRates
                );
                if (amountInBase >= INCOME_AUTOPILOT_MIN_THRESHOLD_BASE) {
                  setAutopilotPrompt({
                    amountInBase,
                    sourceAccountId: payload.account_id ?? null,
                    label: payload.merchant?.trim() || "Nuevo ingreso",
                  });
                }
              }
            }
          }}
        />
      )}

      {accountModal.open && (
        <AccountFormModal
          initial={accountModal.editing}
          defaultAccountType={accountModal.defaultType}
          baseCurrency={baseCur}
          fxRates={fxRates}
          saving={saving}
          onClose={() => setAccountModal({ open: false, editing: null })}
          onSubmit={async (payload) => {
            if (accountModal.editing) {
              await updateAccount(accountModal.editing.id, payload);
              showToast("Cuenta / tarjeta actualizada.");
            } else {
              await createAccount(payload);
              showToast("Cuenta / tarjeta guardada.");
            }
          }}
        />
      )}

      {debtModal.open && (
        <DebtFormModal
          initial={debtModal.editing}
          baseCurrency={baseCur}
          fxRates={fxRates}
          saving={saving}
          onClose={() => setDebtModal({ open: false, editing: null })}
          onSubmit={async (payload) => {
            if (debtModal.editing) {
              await updateDebt(debtModal.editing.id, payload);
              showToast("Deuda actualizada.");
            } else {
              await createDebt(payload);
              showToast("Deuda general registrada.");
            }
          }}
        />
      )}

      {debtPaymentModal && (
        <DebtPaymentModal
          debt={debtPaymentModal.debt}
          defaultDate={today}
          baseCurrency={baseCur}
          fxRates={fxRates}
          prefillFull={debtPaymentModal.prefillFull}
          accounts={accounts}
          saving={saving}
          onClose={() => setDebtPaymentModal(null)}
          onSubmit={async (payload) => {
            await recordDebtPayment(debtPaymentModal.debt.id, payload);
            showToast(`Abono registrado para ${debtPaymentModal.debt.creditor}.`);
          }}
        />
      )}

      {recurringModal.open && (
        <RecurringFormModal
          initial={recurringModal.editing}
          baseCurrency={baseCur}
          fxRates={fxRates}
          accounts={accounts}
          saving={saving}
          onClose={() => setRecurringModal({ open: false, editing: null })}
          onSubmit={async (payload) => {
            if (recurringModal.editing) {
              await updateRecurring(recurringModal.editing.id, {
                kind: payload.kind,
                amount_mode: payload.amount_mode,
                name: payload.name,
                amount: payload.amount,
                currency: payload.currency,
                frequency: payload.frequency,
                billing_day: payload.billing_day,
                ...(payload.next_due_date ? { next_due_date: payload.next_due_date } : {}),
                account_id: payload.account_id,
                total_installments: payload.total_installments,
                paid_installments: payload.paid_installments,
                auto_log: payload.auto_log,
                notes: payload.notes,
              });
              showToast("Gasto recurrente actualizado.");
            } else {
              await createRecurring(payload);
              showToast(
                payload.amount_mode === "variable"
                  ? "Recordatorio recurrente guardado."
                  : "Gasto recurrente guardado con avisos automáticos."
              );
            }
          }}
        />
      )}

      {activeRecurringPaymentModal && (
        <RecurringPaymentModal
          item={activeRecurringPaymentModal}
          accounts={accounts}
          baseCurrency={baseCur}
          fxRates={fxRates}
          today={today}
          saving={saving}
          onClose={() => {
            setRecurringPaymentModal(null);
            if (payRecurringParam) setDismissedPayRecurringParam(payRecurringParam);
          }}
          onSubmit={async (payload) => {
            const target = activeRecurringPaymentModal;
            await markRecurringPaid(target.id, payload);
            const isIncomeRec = target.kind === "income";
            showToast(
              `${isIncomeRec ? "Cobro registrado" : "Pago registrado"}: ${target.name} (${formatMoney(payload.paid_amount, payload.currency)}).`
            );
            if (isIncomeRec && payload.log_transaction) {
              const amtInBase = convertToBaseCurrency(
                payload.paid_amount,
                payload.currency,
                baseCur,
                fxRates
              ).amountInBase;
              if (amtInBase >= INCOME_AUTOPILOT_MIN_THRESHOLD_BASE) {
                setAutopilotPrompt({
                  amountInBase: amtInBase,
                  sourceAccountId: payload.from_account_id,
                  label: target.name,
                });
              }
            }
          }}
        />
      )}

      {investmentModal.open && (
        <InvestmentFormModal
          initial={investmentModal.editing}
          accounts={liquidAccounts}
          baseCurrency={baseCur}
          fxRates={fxRates}
          saving={saving}
          onClose={() => setInvestmentModal({ open: false, editing: null })}
          onSubmit={async (payload) => {
            if (investmentModal.editing) {
              await updateInvestment(investmentModal.editing.id, {
                action: "update",
                ...payload,
              });
              showToast("Inversión actualizada.");
            } else {
              await createInvestment(payload);
              showToast("Inversión agregada al portafolio.");
            }
          }}
        />
      )}

      {activeScannerModal.open && (
        <StatementScannerModal
          targetAccount={activeScannerModal.targetAccount}
          accounts={accounts}
          baseCurrency={baseCur}
          fxRates={fxRates}
          saving={saving}
          onClose={() => {
            setScannerModal({ open: false, targetAccount: null });
            if (scanCardParam) setDismissedScanCardParam(scanCardParam);
          }}
          onScan={scanStatementImage}
          onApplyAccount={async ({ action, accountId, payload }) => {
            if (action === "update" && accountId) {
              await updateAccount(accountId, payload);
            } else {
              await createAccount(
                payload as Parameters<typeof createAccount>[0]
              );
            }
          }}
          onApplyDebt={async ({ action, debtId, payload }) => {
            if (action === "update" && debtId) {
              await updateDebt(
                debtId,
                payload as Parameters<typeof updateDebt>[1]
              );
            } else {
              await createDebt(payload as Parameters<typeof createDebt>[0]);
            }
          }}
          onDone={(msg) => showToast(msg)}
        />
      )}

      {cardPaymentModal && (
        <CardPaymentModal
          card={cardPaymentModal.card}
          initialTier={cardPaymentModal.initialTier}
          baseCurrency={baseCur}
          fxRates={fxRates}
          accounts={accounts}
          saving={saving}
          onClose={() => setCardPaymentModal(null)}
          onOpenScanner={() =>
            setScannerModal({ open: true, targetAccount: cardPaymentModal.card })
          }
          onSubmit={async (payload) => {
            await markCardPaid(cardPaymentModal.card.id, payload);
            const tierLabel =
              payload.payment_tier === "full"
                ? "Pago Contado registrado"
                : payload.payment_tier === "minimum"
                  ? "Pago Mínimo registrado"
                  : "Abono registrado";
            showToast(
              `${tierLabel} para ${formatAccountDisplayName(cardPaymentModal.card)}.`
            );
          }}
        />
      )}

      {activeAutopilotModal && overview && (
        <IncomeAutopilotModal
          overview={overview}
          incomeAmountInBase={activeAutopilotModal.amountInBase}
          initialSourceAccountId={activeAutopilotModal.sourceAccountId}
          incomeLabel={activeAutopilotModal.label}
          today={today}
          saving={saving}
          isSaasCustomer={isSaasCustomer}
          fmtDisplay={fmtDisplay}
          onClose={() => {
            setAutopilotPrompt(null);
            if (autopilotAmountParam) {
              setDismissedAutopilotParam(autopilotAmountParam);
              try {
                const url = new URL(window.location.href);
                url.searchParams.delete("autopilotAmount");
                url.searchParams.delete("autopilotAccount");
                window.history.replaceState(null, "", url.toString());
              } catch {
                // Ignore history restrictions
              }
            }
          }}
          onExecute={executeAutopilotPlan}
          onDone={(msg) => showToast(msg)}
        />
      )}

      {activeWeeklyCloseOpen && overview && (
        <WeeklyCloseDrawer
          overview={overview}
          fmtDisplay={fmtDisplay}
          onClose={() => {
            setWeeklyCloseOpen(false);
            if (ritualParam) {
              setDismissedRitualParam(ritualParam);
              syncFinanceUrlParams({ ritual: null });
            }
          }}
          onPayRecurring={(item) => {
            setWeeklyCloseOpen(false);
            if (ritualParam) {
              setDismissedRitualParam(ritualParam);
              syncFinanceUrlParams({ ritual: null });
            }
            setRecurringPaymentModal(item);
          }}
          onCollectReceivable={(item) => {
            setWeeklyCloseOpen(false);
            if (ritualParam) {
              setDismissedRitualParam(ritualParam);
              syncFinanceUrlParams({ ritual: null });
            }
            setReceivableCollectModal(item);
          }}
          onAdjustAccount={(acc) => {
            setWeeklyCloseOpen(false);
            if (ritualParam) {
              setDismissedRitualParam(ritualParam);
              syncFinanceUrlParams({ ritual: null });
            }
            setQuickBalanceAcc(acc);
            setQuickBalanceValue(String(acc.current_balance));
            setQuickBalanceNote("");
            selectTab("tarjetas");
          }}
          onAskColibriReview={() =>
            openColibriForFinance({
              voice: false,
              autoSendPrompt: WEEKLY_CLOSE_RITUAL_PROMPT,
            })
          }
        />
      )}

      {prefsModalOpen && overview && (
        <FinancePrefsModal
          preferences={overview.preferences}
          accounts={accounts}
          saving={saving}
          isSaasCustomer={isSaasCustomer}
          onClose={() => setPrefsModalOpen(false)}
          onSubmit={async (payload) => {
            await updatePreferences(payload);
            showToast("Preferencias financieras guardadas.");
          }}
          onEnsureRecurrenteAccount={async () => {
            const res = await ensureRecurrenteHoldingAccount();
            showToast(
              res?.created
                ? "Cuenta Recurrente creada y vinculada."
                : "Cuenta Recurrente vinculada."
            );
            return res?.account?.id ?? null;
          }}
        />
      )}

      {receivableModal.open && (
        <ReceivableFormModal
          initial={receivableModal.editing}
          defaultCategory={receivableModal.defaultCategory}
          defaultRecurring={receivableModal.defaultRecurring}
          accounts={accounts}
          baseCurrency={baseCur}
          fxRates={fxRates}
          today={today}
          saving={saving}
          onClose={() => setReceivableModal({ open: false, editing: null })}
          onSubmit={async (payload) => {
            if (receivableModal.editing) {
              await updateReceivable(receivableModal.editing.id, payload);
              showToast(`Cuenta por cobrar de ${payload.client_name} actualizada.`);
            } else {
              await createReceivable(payload);
              showToast(`Cuenta por cobrar de ${payload.client_name} guardada.`);
            }
          }}
          onSubmitRecurring={async (payload) => {
            await createRecurring({
              kind: "income",
              amount_mode: "fixed",
              name: payload.name,
              amount: payload.amount,
              currency: payload.currency,
              category_slug: "trabajo_proyecto",
              account_id: payload.account_id,
              frequency: payload.frequency,
              billing_day: payload.billing_day,
              next_due_date: payload.next_due_date,
              auto_log: false,
              notes: payload.notes,
            });
            showToast(`Cobro recurrente «${payload.name}» guardado con avisos automáticos.`);
          }}
        />
      )}

      {receivableCollectModal && (
        <ReceivableCollectionModal
          receivable={receivableCollectModal}
          accounts={accounts}
          baseCurrency={baseCur}
          fxRates={fxRates}
          saving={saving}
          onClose={() => setReceivableCollectModal(null)}
          onSubmit={async (payload) => {
            const target = receivableCollectModal;
            const res = await collectReceivable(target.id, payload);
            const amountInBase =
              res?.transaction?.amount_in_base ??
              convertToBaseCurrency(
                payload.collected_amount,
                payload.currency,
                baseCur,
                fxRates
              ).amountInBase;
            showToast(
              `Cobro de ${formatMoney(payload.collected_amount, payload.currency)} registrado (${target.client_name}).`
            );
            if (amountInBase >= INCOME_AUTOPILOT_MIN_THRESHOLD_BASE) {
              setAutopilotPrompt({
                amountInBase,
                sourceAccountId: payload.to_account_id,
                label: `Cobro ${target.client_name}`,
              });
            }
          }}
        />
      )}

      {budgetsModalOpen && overview && (
        <CategoryBudgetsModal
          baseCurrency={baseCur}
          categories={overview.categories}
          expensesByCategory={overview.expensesByCategory}
          saving={saving}
          onClose={() => setBudgetsModalOpen(false)}
          onSave={async (budgets) => {
            await saveCategoryBudgets(budgets);
            showToast("Topes mensuales por categoría guardados.");
          }}
        />
      )}

      {/* Subtle clickable FX footer hint (owner only; SaaS manages FX inside Preferencias) */}
      {!isSaasCustomer && (
        <div className="flex items-center justify-center pt-2">
          <button
            type="button"
            onClick={() => setPrefsModalOpen(true)}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line bg-surface-soft/50 px-3 py-1 text-[11px] text-subtle hover:border-primary/50 hover:text-ink transition cursor-pointer"
          >
            <Wallet size={12} aria-hidden="true" />
            <span>
              Vista: <strong className="text-ink">{displayCur}</strong> · Base: {baseCur} · 1 USD ={" "}
              {fxRates.USD ?? 7.75} {baseCur} · Editar TC
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
