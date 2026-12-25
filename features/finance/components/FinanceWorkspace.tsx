"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Bell,
  CalendarClock,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Download,
  ExternalLink,
  HandCoins,
  Landmark,
  LineChart,
  Mic,
  Pause,
  Pencil,
  Play,
  Plus,
  Repeat,
  Search,
  Settings2,
  Sparkles,
  Trash2,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { GlassCard, PageHeader, PrimaryButton } from "@/components/ui/Glass";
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
  type FinanceRecurringWithMetrics,
  type FinanceTransaction,
  type FinanceTxType,
} from "../types";
import {
  convertAmountBetweenCurrencies,
  shiftYearMonth,
} from "../engine/billing-cycle";
import {
  openColibriForFinance,
  useFinanceOverview,
} from "../hooks/use-finance-overview";
import {
  AccountFormModal,
  CardPaymentModal,
  DebtFormModal,
  DebtPaymentModal,
  FinancePrefsModal,
  InvestmentFormModal,
  RecurringFormModal,
  RecurringPaymentModal,
  TransactionFormModal,
} from "./FinanceModals";
import { StatementScannerModal } from "./StatementScannerModal";
import { StewardshipPanel } from "./StewardshipPanel";

type FinanceTab =
  | "resumen"
  | "estrategia"
  | "movimientos"
  | "tarjetas"
  | "deudas"
  | "suscripciones"
  | "inversiones";

const TABS: Array<{ id: FinanceTab; label: string }> = [
  { id: "resumen", label: "Resumen" },
  { id: "estrategia", label: "Plan y Coach IA" },
  { id: "movimientos", label: "Movimientos" },
  { id: "tarjetas", label: "Capital y tarjetas" },
  { id: "deudas", label: "Deudas generales" },
  { id: "suscripciones", label: "Gastos recurrentes" },
  { id: "inversiones", label: "Inversiones" },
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

function nextQuickCurrency(current: string): "GTQ" | "USD" {
  return current.trim().toUpperCase() === "USD" ? "GTQ" : "USD";
}

function formatMonthLabelEs(monthYm: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(monthYm);
  if (!m) return monthYm;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, 15));
  return new Intl.DateTimeFormat("es-GT", {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  }).format(dt);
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
  const searchParams = useSearchParams();
  const today = todayISO();
  const initialTabParam = searchParams.get("tab");
  const mappedInitialTab: FinanceTab =
    initialTabParam === "capital"
      ? "tarjetas"
      : initialTabParam && TABS.some((t) => t.id === initialTabParam)
        ? (initialTabParam as FinanceTab)
        : "resumen";

  const [tab, setTab] = useState<FinanceTab>(mappedInitialTab);
  const [month, setMonth] = useState<string>(today.slice(0, 7));

  // Modal states
  const [txModal, setTxModal] = useState<{
    open: boolean;
    editing: FinanceTransaction | null;
  }>({ open: false, editing: null });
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
  const [cardPaymentModal, setCardPaymentModal] = useState<{
    card: FinanceAccountWithCycle;
    initialTier: "full" | "minimum" | "custom";
  } | null>(null);
  const [prefsModalOpen, setPrefsModalOpen] = useState(false);
  const handledScanCardParamRef = useRef<string | null>(null);

  // Cash reconciliation ("Arqueo de caja") inline state for Capital actual accounts
  const [quickBalanceAcc, setQuickBalanceAcc] = useState<FinanceAccountWithCycle | null>(null);
  const [quickBalanceValue, setQuickBalanceValue] = useState("");
  const [quickBalanceNote, setQuickBalanceNote] = useState("");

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

  // Movement filters
  const [txSearch, setTxSearch] = useState("");
  const [txTypeFilter, setTxTypeFilter] = useState<string>("all");
  const [txAccountFilter, setTxAccountFilter] = useState<string>("all");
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
    overview,
    loading,
    error,
    saving,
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
    updatePreferences,
    fetchStewardshipReports,
    runStewardshipCoach,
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
  const accountMap = useMemo(
    () => new Map(accounts.map((a) => [a.id, a])),
    [accounts]
  );

  // Auto-open statement scanner when arriving from a cut-off / payment reminder link (?scanCard=<id>)
  const scanCardParam = searchParams.get("scanCard");
  useEffect(() => {
    if (!scanCardParam || handledScanCardParamRef.current === scanCardParam) return;
    if (loading) return;
    const matchedCard = accounts.find((a) => a.id === scanCardParam) ?? null;
    handledScanCardParamRef.current = scanCardParam;
    setTab("tarjetas");
    setScannerModal({ open: true, targetAccount: matchedCard });
  }, [scanCardParam, accounts, loading]);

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

  const filteredTransactions = useMemo(() => {
    const list = overview?.transactions ?? [];
    const q = txSearch.trim().toLowerCase();
    return list.filter((tx) => {
      if (txTypeFilter !== "all" && tx.tx_type !== txTypeFilter) return false;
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
  }, [overview, txSearch, txTypeFilter, txAccountFilter, accountMap]);

  const showToast = (message: string, undo?: () => Promise<void>) => {
    setActionToast({ message, undo });
    window.setTimeout(
      () => setActionToast((cur) => (cur?.message === message ? null : cur)),
      undo ? 5500 : 3200
    );
  };

  const shiftMonth = (delta: number) => {
    const [y, m] = month.split("-").map(Number);
    const next = shiftYearMonth(y!, m!, delta);
    setMonth(`${next.year}-${String(next.month).padStart(2, "0")}`);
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

  return (
    <div className="space-y-5 pb-10">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <PageHeader
          title="Finanzas personales"
          subtitle="Díselo a Colibrí por voz, texto o foto de recibo y controla tus tarjetas, gastos e inversiones."
        />

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-xl border border-line bg-surface-raised px-1 py-1">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              aria-label="Mes anterior"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-ink"
            >
              <ChevronLeft size={16} />
            </button>
            <span className="px-2.5 text-xs font-semibold capitalize text-ink min-w-[126px] text-center">
              {formatMonthLabelEs(month)}
            </span>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              aria-label="Mes siguiente"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-ink"
            >
              <ChevronRight size={16} />
            </button>
          </div>

          {/* 1-tap display currency toggle (Q GTQ | $ USD) */}
          <div
            role="group"
            aria-label="Moneda de visualización"
            title="Alterna la moneda en que ves los totales (sin alterar los registros)"
            className="inline-flex items-center rounded-xl border border-line bg-surface-raised p-1"
          >
            {(["GTQ", "USD"] as const).map((cur) => {
              const active = displayCur === cur;
              return (
                <button
                  key={cur}
                  type="button"
                  onClick={() => setStoredDisplayCurrency(cur)}
                  aria-pressed={active}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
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

          <PrimaryButton
            onClick={() => openColibriForFinance({ voice: true })}
            className="!py-2 !px-3.5 text-xs inline-flex items-center gap-1.5"
          >
            <Mic size={14} aria-hidden="true" />
            <span>Dictar a Colibrí</span>
          </PrimaryButton>

          <button
            type="button"
            onClick={() => setScannerModal({ open: true, targetAccount: null })}
            className="inline-flex items-center gap-1.5 rounded-xl border border-primary/45 bg-primary/12 px-3 py-2 text-xs font-semibold text-primary-bright hover:bg-primary hover:text-on-primary transition cursor-pointer"
          >
            <Camera size={14} aria-hidden="true" />
            <span>Subir captura</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setAccountModal({ open: true, editing: null, defaultType: "checking" })
            }
            className="btn-secondary !py-2 !px-3 text-xs inline-flex items-center gap-1.5"
          >
            <Wallet size={14} aria-hidden="true" />
            <span>Capital</span>
          </button>

          <button
            type="button"
            onClick={() => setTxModal({ open: true, editing: null })}
            className="btn-secondary !py-2 !px-3 text-xs inline-flex items-center gap-1.5"
          >
            <Plus size={14} aria-hidden="true" />
            <span>Movimiento</span>
          </button>

          <button
            type="button"
            onClick={() => setPrefsModalOpen(true)}
            aria-label="Preferencias financieras"
            title="Moneda, tipo de cambio y recordatorios"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-surface-raised text-muted hover:border-primary/50 hover:text-ink"
          >
            <Settings2 size={15} />
          </button>
        </div>
      </div>

      {actionToast && (
        <div
          role="status"
          className="rounded-xl border border-success-line bg-success-soft px-3.5 py-2.5 text-xs font-medium text-success flex items-center justify-between gap-2"
        >
          <span>{actionToast.message}</span>
          <div className="flex items-center gap-3 shrink-0">
            {actionToast.undo && (
              <button
                type="button"
                disabled={saving}
                onClick={async () => {
                  const fn = actionToast.undo;
                  setActionToast(null);
                  if (fn) await fn();
                }}
                className="rounded-lg border border-success-line bg-surface-raised px-2 py-0.5 text-[11px] font-semibold text-ink hover:border-primary transition cursor-pointer"
              >
                Deshacer
              </button>
            )}
            <button
              type="button"
              onClick={() => setActionToast(null)}
              className="text-xs underline cursor-pointer"
            >
              Cerrar
            </button>
          </div>
        </div>
      )}

      {error && (
        <GlassCard className="border-danger-line bg-danger-soft/40 text-xs text-danger-text">
          {error}
        </GlassCard>
      )}

      {/* Executive KPI Strip (6 reconciled balance + cashflow metrics) */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <button
          type="button"
          onClick={() => setTab("tarjetas")}
          className="text-left focus:outline-none group"
        >
          <GlassCard className="space-y-1 !p-3.5 h-full transition group-hover:border-primary/50">
            <div className="flex items-center justify-between gap-1">
              <p className="text-[11px] uppercase tracking-wider text-subtle font-semibold">
                Capital actual
              </p>
              <Wallet size={13} className="text-primary-bright shrink-0" aria-hidden="true" />
            </div>
            <p className="text-lg sm:text-2xl font-bold text-ink tabular-nums">
              {loading || !summary ? "—" : fmtDisplay(summary.liquidAssetsInBase)}
            </p>
            {summary && (
              <p
                className={`text-[11px] tabular-nums truncate ${
                  liquidAccounts.length === 0
                    ? "text-primary-bright font-medium"
                    : summary.projectedFreeLiquidityInBase < 0
                      ? "text-danger-text"
                      : "text-muted"
                }`}
              >
                {liquidAccounts.length === 0
                  ? "+ Registra tu efectivo o banco"
                  : `Libre (30d): ${fmtDisplay(summary.projectedFreeLiquidityInBase, { compact: true })}`}
              </p>
            )}
          </GlassCard>
        </button>

        <GlassCard className="space-y-1 !p-3.5">
          <p className="text-[11px] uppercase tracking-wider text-subtle font-semibold">
            Flujo del mes
          </p>
          <p
            className={`text-lg sm:text-2xl font-bold tabular-nums ${
              (summary?.monthNetCashflowInBase ?? 0) >= 0 ? "text-success" : "text-danger-text"
            }`}
          >
            {loading || !summary
              ? "—"
              : fmtDisplay(summary.monthNetCashflowInBase, { signed: true })}
          </p>
          {summary && (
            <p className="text-[11px] text-muted tabular-nums truncate">
              +{fmtDisplay(summary.monthIncomeInBase, { compact: true })} · -
              {fmtDisplay(summary.monthExpenseInBase, { compact: true })}
              {summary.monthDebtPaymentsInBase > 0
                ? ` · Abonos -${fmtDisplay(summary.monthDebtPaymentsInBase, { compact: true })}`
                : ""}
            </p>
          )}
        </GlassCard>

        <button
          type="button"
          onClick={() => setTab("deudas")}
          className="text-left focus:outline-none group"
        >
          <GlassCard className="space-y-1 !p-3.5 h-full transition group-hover:border-primary/50">
            <div className="flex items-center justify-between gap-1">
              <p className="text-[11px] uppercase tracking-wider text-subtle font-semibold">
                Deudas totales
              </p>
              <HandCoins size={13} className="text-warning shrink-0" aria-hidden="true" />
            </div>
            <p
              className={`text-lg sm:text-2xl font-bold tabular-nums ${
                (summary?.totalDebtInBase ?? 0) > 0 ? "text-warning" : "text-ink"
              }`}
            >
              {loading || !summary ? "—" : fmtDisplay(summary.totalDebtInBase)}
            </p>
            {summary && (
              <p className="text-[11px] text-muted tabular-nums truncate">
                Tarjetas {fmtDisplay(summary.totalCardDebtInBase, { compact: true })} ·
                Generales {fmtDisplay(summary.totalGeneralDebtInBase, { compact: true })}
              </p>
            )}
          </GlassCard>
        </button>

        <button
          type="button"
          onClick={() => setTab("movimientos")}
          className="text-left focus:outline-none group"
        >
          <GlassCard className="space-y-1 !p-3.5 h-full transition group-hover:border-primary/50">
            <p className="text-[11px] uppercase tracking-wider text-subtle font-semibold">
              Gastos del mes
            </p>
            <p className="text-lg sm:text-2xl font-bold text-ink tabular-nums">
              {loading || !summary ? "—" : fmtDisplay(summary.monthExpenseInBase)}
            </p>
            {summary && (
              <p className="text-[11px] text-muted tabular-nums truncate">
                Fijos/mes: {fmtDisplay(summary.monthlyRecurringExpensesInBase, { compact: true })}
              </p>
            )}
          </GlassCard>
        </button>

        <button
          type="button"
          onClick={() => setTab("inversiones")}
          className="text-left focus:outline-none group"
        >
          <GlassCard className="space-y-1 !p-3.5 h-full transition group-hover:border-primary/50">
            <p className="text-[11px] uppercase tracking-wider text-subtle font-semibold">
              Inversiones
            </p>
            <p className="text-lg sm:text-2xl font-bold text-primary-bright tabular-nums">
              {loading || !summary
                ? "—"
                : fmtDisplay(
                    summary.totalInvestmentsValueInBase +
                      (overview?.tradingBridge.openPremiumInBase ?? 0)
                  )}
            </p>
            {summary && (
              <p className="text-[11px] text-muted tabular-nums truncate">
                Retorno:{" "}
                {fmtDisplay(summary.totalInvestmentsReturnInBase, {
                  signed: true,
                  compact: true,
                })}
              </p>
            )}
          </GlassCard>
        </button>

        <GlassCard className="space-y-1 !p-3.5">
          <p className="text-[11px] uppercase tracking-wider text-subtle font-semibold">
            Patrimonio neto
          </p>
          <p
            className={`text-lg sm:text-2xl font-bold tabular-nums ${
              (summary?.netWorthInBase ?? 0) >= 0 ? "text-ink" : "text-danger-text"
            }`}
          >
            {loading || !summary ? "—" : fmtDisplay(summary.netWorthInBase)}
          </p>
          <p className="text-[11px] text-muted truncate">
            Capital + Inversiones − Deudas
          </p>
        </GlassCard>
      </div>

      {/* Signature Strip: Radar de Tarjetas y Pagos Próximos */}
      {(upcoming.length > 0 || overview?.bestCardToday) && (
        <GlassCard className="border-primary/35 space-y-3 !p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Bell size={15} className="text-primary-bright" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-ink">
                Radar de pagos y tarjetas (próximos 30 días)
              </h2>
            </div>
            {overview?.bestCardToday && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-primary/12 px-2.5 py-1 text-[11px] font-medium text-primary-bright">
                <Sparkles size={12} aria-hidden="true" />
                Mejor tarjeta hoy:{" "}
                <strong className="text-ink">
                  {overview.bestCardToday.name}
                  {overview.bestCardToday.last4 ? ` ••••${overview.bestCardToday.last4}` : ""}
                </strong>{" "}
                ({overview.bestCardToday.daysOfFinancing}d financiamiento)
              </span>
            )}
          </div>

          {upcoming.length > 0 && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {upcoming.slice(0, 6).map((ob) => {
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
                        <span className="text-[10px] font-mono text-subtle">{ob.dueDate}</span>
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
                      <div className="flex items-center justify-end gap-1">
                        {(ob.kind === "card_cutoff" ||
                          (ob.kind === "card_payment" && ob.needsFreshCapture)) && (
                          <button
                            type="button"
                            onClick={() => {
                              const foundCard = accounts.find((a) => a.id === ob.targetId) ?? null;
                              setScannerModal({ open: true, targetAccount: foundCard });
                            }}
                            title="Subir captura actualizada del banco"
                            className="inline-flex items-center gap-1 rounded-lg border border-warning-line bg-warning-soft px-2 py-1 text-[10px] font-semibold text-warning hover:opacity-90 transition cursor-pointer"
                          >
                            <Camera size={10} />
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
                            className="inline-flex items-center gap-1 rounded-lg border border-primary/40 bg-primary/14 px-2 py-1 text-[10px] font-semibold text-primary-bright hover:bg-primary hover:text-on-primary transition cursor-pointer"
                          >
                            <Check size={11} />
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
          )}
        </GlassCard>
      )}

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="Secciones de finanzas"
        className="flex items-center gap-1.5 overflow-x-auto pb-1"
      >
        {TABS.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              role="tab"
              type="button"
              aria-selected={active}
              onClick={() => setTab(t.id)}
              className={`shrink-0 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                active
                  ? "border-primary bg-primary text-on-primary"
                  : "border-line bg-surface-raised text-muted hover:text-ink hover:border-primary/40"
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: RESUMEN */}
      {tab === "resumen" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            {/* Reconciled Cashflow & Liquidity Health Card */}
            {summary && (
              <GlassCard className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-ink">
                    Flujo de caja y liquidez real
                  </h3>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setAccountModal({ open: true, editing: null, defaultType: "checking" })
                      }
                      className="text-[11px] font-semibold text-primary-bright hover:underline"
                    >
                      + Capital
                    </button>
                    <span className="text-subtle">·</span>
                    <button
                      type="button"
                      onClick={() => setDebtModal({ open: true, editing: null })}
                      className="text-[11px] font-semibold text-warning hover:underline"
                    >
                      + Deuda general
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-line bg-surface-soft/45 p-3 space-y-1.5 text-xs tabular-nums">
                    <p className="text-[10px] uppercase tracking-wider text-subtle font-semibold">
                      Liquidez (próximos 30 días)
                    </p>
                    <div className="flex justify-between">
                      <span className="text-muted">Capital actual disponible</span>
                      <span className="font-semibold text-ink">
                        {fmtDisplay(summary.liquidAssetsInBase)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted">Compromisos 30d (sin pagar)</span>
                      <span className="font-semibold text-warning">
                        −{fmtDisplay(summary.upcomingUnpaid30dInBase)}
                      </span>
                    </div>
                    <div className="flex justify-between pt-1.5 border-t border-line font-bold">
                      <span className="text-ink">Capital libre proyectado</span>
                      <span
                        className={
                          summary.projectedFreeLiquidityInBase >= 0
                            ? "text-success"
                            : "text-danger-text"
                        }
                      >
                        {fmtDisplay(summary.projectedFreeLiquidityInBase)}
                      </span>
                    </div>
                  </div>

                  <div className="rounded-xl border border-line bg-surface-soft/45 p-3 space-y-1.5 text-xs tabular-nums">
                    <p className="text-[10px] uppercase tracking-wider text-subtle font-semibold">
                      Caja real de {formatMonthLabelEs(month)}
                    </p>
                    <div className="flex justify-between">
                      <span className="text-muted">Flujo operativo (ing. − gastos)</span>
                      <span
                        className={`font-semibold ${
                          summary.monthNetCashflowInBase >= 0
                            ? "text-success"
                            : "text-danger-text"
                        }`}
                      >
                        {fmtDisplay(summary.monthNetCashflowInBase, { signed: true })}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted">Abonos a tarjetas y deudas</span>
                      <span className="font-semibold text-primary-bright">
                        −{fmtDisplay(summary.monthDebtPaymentsInBase)}
                      </span>
                    </div>
                    <div className="flex justify-between pt-1.5 border-t border-line font-bold">
                      <span className="text-ink">Variación neta de caja</span>
                      <span
                        className={
                          summary.monthRealCashflowInBase >= 0
                            ? "text-success"
                            : "text-danger-text"
                        }
                      >
                        {fmtDisplay(summary.monthRealCashflowInBase, { signed: true })}
                      </span>
                    </div>
                  </div>
                </div>
              </GlassCard>
            )}

            <GlassCard className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-ink">Gastos del mes por categoría</h3>
                <span className="text-xs font-semibold text-muted tabular-nums">
                  {summary ? fmtDisplay(summary.monthExpenseInBase) : "—"}
                </span>
              </div>

              {(overview?.expensesByCategory ?? []).length === 0 ? (
                <div className="rounded-xl border border-dashed border-line bg-surface-soft/35 p-4 text-center space-y-2">
                  <p className="text-xs font-medium text-ink">
                    Aún no hay gastos registrados en {formatMonthLabelEs(month)}.
                  </p>
                  <p className="text-[11px] text-subtle">
                    Solo presiona «Dictar a Colibrí» y di: «Gasté 65 en almuerzo».
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {overview!.expensesByCategory.map((cat) => {
                    const overBudget =
                      cat.monthlyBudget !== null && cat.totalInBase > cat.monthlyBudget;
                    return (
                      <div key={cat.slug} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-ink truncate">
                            {cat.name}{" "}
                            <span className="text-[11px] text-subtle">({cat.txCount})</span>
                          </span>
                          <span className="tabular-nums font-semibold text-ink shrink-0">
                            {fmtDisplay(cat.totalInBase)}{" "}
                            <span className="text-[11px] text-subtle font-normal">
                              {cat.sharePct}%
                            </span>
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-surface-soft overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${
                              overBudget ? "bg-danger-solid" : "bg-primary"
                            }`}
                            style={{ width: `${Math.max(4, Math.min(100, cat.sharePct))}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </GlassCard>

            <GlassCard className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-ink">Ingresos del mes por fuente</h3>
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
            {/* Voice-first cheat sheet for forgetful users */}
            <GlassCard className="border-primary/30 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-primary-bright flex items-center gap-1.5">
                  <Mic size={13} aria-hidden="true" /> Modo práctico con Colibrí
                </p>
                <button
                  type="button"
                  onClick={() => openColibriForFinance({ voice: true })}
                  className="text-xs font-semibold text-primary-bright hover:underline"
                >
                  Hablar ahora →
                </button>
              </div>
              <p className="text-xs text-muted">
                Solo dicta, escribe o comparte la foto de un recibo. Colibrí guarda al instante y siempre incluye botón Deshacer.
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
            </GlassCard>

            {/* Recent transactions snapshot */}
            <GlassCard className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-ink">Últimos movimientos</h3>
                <button
                  type="button"
                  onClick={() => setTab("movimientos")}
                  className="text-xs text-primary-bright hover:underline"
                >
                  Ver todos
                </button>
              </div>

              {(overview?.transactions ?? []).length === 0 ? (
                <p className="text-xs text-subtle">Todavía no hay movimientos este mes.</p>
              ) : (
                <div className="divide-y divide-line">
                  {overview!.transactions.slice(0, 7).map((tx) => {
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
                            {tx.tx_date} ·{" "}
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
          </div>
        </div>
      )}

      {/* TAB 1B: PLAN Y COACH IA */}
      {tab === "estrategia" && overview && (
        <StewardshipPanel
          overview={overview}
          displayCur={displayCur}
          fxRates={fxRates}
          saving={saving}
          fmtDisplay={fmtDisplay}
          onFetchReports={fetchStewardshipReports}
          onRunCoach={runStewardshipCoach}
          onUpdatePreferences={updatePreferences}
          onOpenCardPayment={(card, initialTier) =>
            setCardPaymentModal({ card, initialTier })
          }
          onOpenDebtPayment={(debt) => setDebtPaymentModal({ debt })}
          onAskColibri={() => openColibriForFinance({ voice: false })}
          onToast={(msg) => showToast(msg)}
        />
      )}

      {/* TAB 2: MOVIMIENTOS */}
      {tab === "movimientos" && (
        <GlassCard className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
              <div className="relative flex-1 min-w-[180px]">
                <Search
                  size={14}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-subtle"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={txSearch}
                  onChange={(e) => setTxSearch(e.target.value)}
                  placeholder="Buscar comercio, categoría, tarjeta…"
                  className="input-field !pl-8 !py-2 text-xs"
                />
              </div>

              <select
                value={txTypeFilter}
                onChange={(e) => setTxTypeFilter(e.target.value)}
                aria-label="Filtrar por tipo"
                className="input-field !w-auto !py-2 text-xs"
              >
                <option value="all">Todos los tipos</option>
                <option value="expense">Gastos</option>
                <option value="income">Ingresos</option>
                <option value="card_payment">Pagos de tarjeta</option>
                <option value="debt_payment">Abonos a deudas</option>
                <option value="balance_adjustment">Arqueos de caja</option>
                <option value="transfer">Transferencias</option>
                <option value="investment_yield">Ganancias inversión</option>
                <option value="investment_loss">Pérdidas inversión</option>
                <option value="investment_buy">Aportes inversión</option>
                <option value="investment_sell">Retiros inversión</option>
              </select>

              <select
                value={txAccountFilter}
                onChange={(e) => setTxAccountFilter(e.target.value)}
                aria-label="Filtrar por cuenta"
                className="input-field !w-auto !py-2 text-xs"
              >
                <option value="all">Todas las cuentas</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {formatAccountDisplayName(a)}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={filteredTransactions.length === 0}
                onClick={() => downloadTransactionsCsv(filteredTransactions, accountMap, month)}
                className="btn-secondary !py-2 !px-3 text-xs inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Download size={13} />
                CSV
              </button>
              <button
                type="button"
                onClick={() => setTxModal({ open: true, editing: null })}
                className="btn-primary !py-2 !px-3 text-xs inline-flex items-center gap-1.5"
              >
                <Plus size={13} />
                Nuevo
              </button>
            </div>
          </div>

          {filteredTransactions.length === 0 ? (
            <p className="py-8 text-center text-xs text-subtle">
              No hay movimientos que coincidan con el filtro en {formatMonthLabelEs(month)}.
            </p>
          ) : (
            <div className="divide-y divide-line">
              {filteredTransactions.map((tx) => {
                const tone = txDirectionTone(tx.tx_type, tx.tags);
                const acc = tx.account_id ? accountMap.get(tx.account_id) : null;
                const cpAcc = tx.counterparty_account_id
                  ? accountMap.get(tx.counterparty_account_id)
                  : null;
                const catName = getFinanceCategoryLabel(tx.category_slug, overview?.categories);
                return (
                  <div
                    key={tx.id}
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
                      <button
                        type="button"
                        disabled={saving}
                        title={`Cambiar moneda a ${nextQuickCurrency(tx.currency)} (mantiene el monto y recalcula equivalencia)`}
                        onClick={async () => {
                          const prevCur = tx.currency;
                          const nextCur = nextQuickCurrency(prevCur);
                          await updateTransaction(tx.id, { currency: nextCur });
                          showToast(
                            `Movimiento cambiado a ${nextCur} (${formatMoney(tx.amount, nextCur)}).`,
                            async () => {
                              await updateTransaction(tx.id, { currency: prevCur });
                            }
                          );
                        }}
                        className="rounded-lg border border-line bg-surface-soft px-2 py-1 text-[10px] font-mono font-semibold text-muted hover:border-primary/60 hover:text-primary-bright transition cursor-pointer"
                      >
                        {tx.currency}
                      </button>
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
                        className="p-1.5 rounded-lg text-muted hover:bg-hover hover:text-ink"
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={async () => {
                          await deleteTransaction(tx.id);
                          showToast("Movimiento eliminado y saldos ajustados.");
                        }}
                        aria-label="Eliminar movimiento"
                        className="p-1.5 rounded-lg text-muted hover:bg-hover hover:text-danger-text"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </GlassCard>
      )}

      {/* TAB 3: CAPITAL Y TARJETAS */}
      {tab === "tarjetas" && (
        <div className="space-y-5">
          {/* Section A: Capital Actual (Liquidez: cuentas bancarias, ahorros y efectivo) */}
          <GlassCard className="border-primary/30 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-ink flex items-center gap-2">
                  <Wallet size={15} className="text-primary-bright" />
                  Capital actual (Liquidez disponible)
                </h3>
                <p className="text-xs text-subtle">
                  Total en cuentas bancarias, ahorros y efectivo:{" "}
                  <strong className="text-ink tabular-nums">
                    {summary ? fmtDisplay(summary.liquidAssetsInBase) : "—"}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setAccountModal({ open: true, editing: null, defaultType: "checking" })
                }
                className="btn-primary !py-2 !px-3.5 text-xs inline-flex items-center gap-1.5"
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
                    showToast(`Arqueo aplicado en ${quickBalanceAcc.name}${deltaLabel}.`);
                    setQuickBalanceAcc(null);
                    setQuickBalanceValue("");
                    setQuickBalanceNote("");
                  }}
                  className="rounded-xl border border-primary/40 bg-primary/8 p-3 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-ink">
                      Arqueo de caja · {formatAccountDisplayName(quickBalanceAcc)}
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
                        inputMode="decimal"
                        step="0.01"
                        value={quickBalanceValue}
                        onChange={(e) => setQuickBalanceValue(e.target.value)}
                        className="input-field !py-1.5 text-xs font-bold tabular-nums"
                        autoFocus
                        required
                      />
                    </label>
                    <label className="flex-1 min-w-[160px] space-y-1">
                      <span className="text-[11px] font-medium text-subtle">
                        Motivo / nota (opcional)
                      </span>
                      <input
                        type="text"
                        value={quickBalanceNote}
                        onChange={(e) => setQuickBalanceNote(e.target.value)}
                        placeholder="Ej. Gastos menores sin anotar"
                        className="input-field !py-1.5 text-xs"
                      />
                    </label>
                    <button
                      type="submit"
                      disabled={saving || !hasValidCounted}
                      className="btn-primary !py-1.5 !px-3 text-xs"
                    >
                      Autorizar arqueo
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setQuickBalanceAcc(null);
                        setQuickBalanceValue("");
                        setQuickBalanceNote("");
                      }}
                      className="btn-secondary !py-1.5 !px-3 text-xs"
                    >
                      Cancelar
                    </button>
                  </div>
                </form>
              );
            })()}

            {liquidAccounts.length === 0 ? (
              <div className="rounded-xl border border-dashed border-line bg-surface-soft/35 p-5 text-center space-y-2">
                <p className="text-xs font-semibold text-ink">
                  Aún no has registrado tu capital actual
                </p>
                <p className="text-[11px] text-subtle max-w-md mx-auto">
                  Agrega tu cuenta bancaria principal o efectivo (o dile a Colibrí: «Mi capital actual es Q15,000 en cuenta BI») para medir tu liquidez libre y ver cómo se mueve tu caja.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-line">
                {liquidAccounts.map((acc) => (
                  <div
                    key={acc.id}
                    className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="font-semibold text-ink truncate">
                          {formatAccountDisplayName(acc)}
                        </p>
                        {acc.is_default && (
                          <span className="rounded-full bg-primary/14 px-2 py-0.5 text-[10px] font-semibold text-primary-bright">
                            Principal
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-subtle">
                        {FINANCE_ACCOUNT_TYPE_LABELS[acc.account_type]}
                        {acc.institution ? ` · ${acc.institution}` : ""} · {acc.currency}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-bold text-ink tabular-nums text-sm">
                        {formatMoney(acc.current_balance, acc.currency)}
                      </span>
                      <button
                        type="button"
                        disabled={saving}
                        title={`Cambiar moneda a ${nextQuickCurrency(acc.currency)}`}
                        onClick={async () => {
                          const prevCur = acc.currency;
                          const nextCur = nextQuickCurrency(prevCur);
                          await updateAccount(acc.id, { currency: nextCur });
                          showToast(
                            `${acc.name} cambiada a ${nextCur}.`,
                            async () => {
                              await updateAccount(acc.id, { currency: prevCur });
                            }
                          );
                        }}
                        className="rounded-lg border border-line bg-surface-soft px-2 py-1 text-[10px] font-mono font-semibold text-muted hover:border-primary/60 hover:text-primary-bright transition cursor-pointer"
                      >
                        {acc.currency}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setQuickBalanceAcc(acc);
                          setQuickBalanceValue(String(acc.current_balance));
                          setQuickBalanceNote("");
                        }}
                        className="rounded-lg border border-line bg-surface-soft px-2.5 py-1 text-[11px] font-medium text-ink hover:border-primary/50"
                      >
                        Arqueo
                      </button>
                      <button
                        type="button"
                        onClick={() => setAccountModal({ open: true, editing: acc })}
                        aria-label="Editar cuenta"
                        className="p-1.5 rounded-lg text-muted hover:bg-hover hover:text-ink"
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={async () => {
                          await deleteAccount(acc.id);
                          showToast("Cuenta eliminada.");
                        }}
                        aria-label="Eliminar cuenta"
                        className="p-1.5 rounded-lg text-muted hover:bg-hover hover:text-danger-text"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </GlassCard>

          {/* Section B: Tarjetas de crédito */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div>
              <h3 className="text-sm font-semibold text-ink">Tarjetas de crédito</h3>
              <p className="text-xs text-subtle">
                Avisos en corte (para subir captura) y 5d / 2d / el día límite con Pago Contado y Mínimo.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setScannerModal({ open: true, targetAccount: null })}
                className="inline-flex items-center gap-1.5 rounded-xl border border-primary/45 bg-primary/12 px-3 py-2 text-xs font-semibold text-primary-bright hover:bg-primary hover:text-on-primary transition cursor-pointer"
              >
                <Camera size={14} />
                Subir captura
              </button>
              <button
                type="button"
                onClick={() =>
                  setAccountModal({ open: true, editing: null, defaultType: "credit_card" })
                }
                className="btn-secondary !py-2 !px-3.5 text-xs inline-flex items-center gap-1.5"
              >
                <CreditCard size={14} />
                Agregar tarjeta
              </button>
            </div>
          </div>

          {summary && creditCards.length > 0 && (
            <div className="grid grid-cols-3 gap-2 tabular-nums">
              <div className="rounded-xl border border-line bg-surface-soft/45 px-3 py-2">
                <p className="text-[10px] uppercase tracking-wide text-subtle font-semibold">
                  Deuda total tarjetas ({creditCards.length})
                </p>
                <p className="text-sm sm:text-base font-bold text-warning mt-0.5">
                  {fmtDisplay(summary.totalCardDebtInBase)}
                </p>
              </div>
              <div className="rounded-xl border border-line bg-surface-soft/45 px-3 py-2">
                <p className="text-[10px] uppercase tracking-wide text-subtle font-semibold">
                  Pago Contado del ciclo
                </p>
                <p className="text-sm sm:text-base font-bold text-ink mt-0.5">
                  {fmtDisplay(summary.totalCardContadoInBase)}
                </p>
              </div>
              <div className="rounded-xl border border-line bg-surface-soft/45 px-3 py-2">
                <p className="text-[10px] uppercase tracking-wide text-subtle font-semibold">
                  Pago Mínimo pendiente
                </p>
                <p className="text-sm sm:text-base font-bold text-muted mt-0.5">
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
                  className="btn-primary !py-2 !px-4 text-xs inline-flex items-center gap-1.5 cursor-pointer"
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
                          <CreditCard size={16} className="text-primary-bright shrink-0" />
                          <h4 className="text-sm font-semibold text-ink truncate">
                            {formatAccountDisplayName(card)}
                          </h4>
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
                          <button
                            type="button"
                            disabled={saving}
                            title={`Cambiar moneda principal a ${nextQuickCurrency(card.currency)}`}
                            onClick={async () => {
                              const prevCur = card.currency;
                              const nextCur = nextQuickCurrency(prevCur);
                              await updateAccount(card.id, { currency: nextCur });
                              showToast(
                                `${card.name} cambiada a ${nextCur}.`,
                                async () => {
                                  await updateAccount(card.id, { currency: prevCur });
                                }
                              );
                            }}
                            className="rounded border border-line bg-surface-soft px-1.5 py-0.5 text-[10px] font-mono font-semibold text-muted hover:border-primary/60 hover:text-primary-bright transition cursor-pointer"
                          >
                            {card.currency}
                            {isBimonetary ? ` + ${card.secondary_currency}` : ""}
                          </button>
                        </p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => setAccountModal({ open: true, editing: card })}
                          aria-label="Editar tarjeta"
                          className="p-1.5 rounded-lg text-muted hover:bg-hover hover:text-ink"
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={async () => {
                            await deleteAccount(card.id);
                            showToast("Tarjeta eliminada.");
                          }}
                          aria-label="Eliminar tarjeta"
                          className="p-1.5 rounded-lg text-muted hover:bg-hover hover:text-danger-text"
                        >
                          <Trash2 size={13} />
                        </button>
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

                    {/* 3-cell Bimonetary Debt & Payments Breakdown */}
                    <div className="grid grid-cols-3 gap-2 tabular-nums">
                      <div className="rounded-xl border border-line bg-surface-soft/45 px-2.5 py-2">
                        <p className="text-[10px] uppercase tracking-wide font-semibold text-warning">
                          Deuda total
                        </p>
                        <p
                          className={`text-sm font-bold mt-0.5 ${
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
                          <p className="text-[11px] font-semibold text-primary-bright">
                            {formatMoney(card.secondary_balance ?? 0, card.secondary_currency)}
                          </p>
                        )}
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
                            {formatMoney(contadoSecondary, card.secondary_currency)}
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
                              ? formatMoney(minSecondary, card.secondary_currency)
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
                          onClick={() => setScannerModal({ open: true, targetAccount: card })}
                          className="inline-flex items-center gap-1 rounded-xl border border-line bg-surface-soft px-2.5 py-1.5 text-[11px] font-medium text-ink hover:border-primary/50 transition cursor-pointer"
                        >
                          <Camera size={12} />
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
                                className="inline-flex items-center gap-1 rounded-xl border border-warning-line bg-warning-soft px-2.5 py-1.5 text-[11px] font-semibold text-warning hover:opacity-90 transition cursor-pointer"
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
                              className="inline-flex items-center gap-1 rounded-xl border border-primary/45 bg-primary/14 px-2.5 py-1.5 text-[11px] font-semibold text-primary-bright hover:bg-primary hover:text-on-primary transition cursor-pointer"
                            >
                              <Check size={12} />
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

          {/* Investment Cash Accounts (if any) */}
          {investmentCashAccounts.length > 0 && (
            <GlassCard className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-ink flex items-center gap-2">
                  <Landmark size={15} className="text-primary-bright" />
                  Cuentas de inversión / efectivo en broker
                </h3>
              </div>
              <div className="divide-y divide-line">
                {investmentCashAccounts.map((acc) => (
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
                      <span className="font-bold text-ink tabular-nums">
                        {formatMoney(acc.current_balance, acc.currency)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setAccountModal({ open: true, editing: acc })}
                        aria-label="Editar cuenta"
                        className="p-1.5 rounded-lg text-muted hover:bg-hover hover:text-ink"
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={async () => {
                          await deleteAccount(acc.id);
                          showToast("Cuenta eliminada.");
                        }}
                        aria-label="Eliminar cuenta"
                        className="p-1.5 rounded-lg text-muted hover:bg-hover hover:text-danger-text"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </GlassCard>
          )}
        </div>
      )}

      {/* TAB 4: DEUDAS GENERALES */}
      {tab === "deudas" && (
        <div className="space-y-4">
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
                  className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface-soft px-2.5 py-1.5 text-[11px] font-medium text-muted hover:border-primary/50 hover:text-ink transition cursor-pointer"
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
                      onClick={() => setTab("tarjetas")}
                      className="text-muted hover:text-primary-bright hover:underline text-left cursor-pointer"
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
              <h3 className="text-sm font-semibold text-ink">
                Deudas generales (personas, préstamos y pendientes)
              </h3>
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
                className="inline-flex items-center gap-1.5 rounded-xl border border-primary/45 bg-primary/12 px-3 py-2 text-xs font-semibold text-primary-bright hover:bg-primary hover:text-on-primary transition cursor-pointer"
              >
                <Camera size={14} />
                Subir captura
              </button>
              <button
                type="button"
                onClick={() => setDebtModal({ open: true, editing: null })}
                className="btn-primary !py-2 !px-3.5 text-xs inline-flex items-center gap-1.5"
              >
                <Plus size={14} />
                Nueva deuda general
              </button>
            </div>
          </div>

          {activeDebts.length === 0 && legacyLoanAccounts.length === 0 ? (
            <GlassCard className="text-center py-8 space-y-2">
              <HandCoins size={24} className="mx-auto text-subtle" />
              <p className="text-sm font-medium text-ink">Sin deudas generales activas</p>
              <p className="text-xs text-subtle max-w-md mx-auto">
                Registra lo que le debes a personas, préstamos personales o facturas atrasadas (o dile a Colibrí: «Le debo Q2,500 a Carlos»). Cada abono se descuenta de tu capital actual y se refleja en tu flujo de caja.
              </p>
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
                          <h4 className="text-sm font-semibold text-ink truncate">
                            {debt.creditor}
                          </h4>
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
                          className="p-1.5 rounded-lg text-muted hover:bg-hover hover:text-ink"
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={async () => {
                            await deleteDebt(debt.id);
                            showToast("Deuda eliminada.");
                          }}
                          aria-label="Eliminar deuda"
                          className="p-1.5 rounded-lg text-muted hover:bg-hover hover:text-danger-text"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div className="rounded-xl border border-line bg-surface-soft/45 px-3 py-2">
                        <div className="flex items-center justify-between gap-1">
                          <p className="text-[10px] uppercase tracking-wide text-subtle">
                            Saldo pendiente
                          </p>
                          <button
                            type="button"
                            disabled={saving}
                            title={`Cambiar moneda a ${nextQuickCurrency(debt.currency)}`}
                            onClick={async () => {
                              const prevCur = debt.currency;
                              const nextCur = nextQuickCurrency(prevCur);
                              await updateDebt(debt.id, { currency: nextCur });
                              showToast(
                                `Deuda con ${debt.creditor} cambiada a ${nextCur} (${formatMoney(debt.remaining_balance, nextCur)}).`,
                                async () => {
                                  await updateDebt(debt.id, { currency: prevCur });
                                }
                              );
                            }}
                            className="rounded border border-line bg-surface-raised px-1.5 py-0.5 text-[10px] font-mono font-semibold text-muted hover:border-primary/60 hover:text-primary-bright transition cursor-pointer"
                          >
                            {debt.currency} ⇄
                          </button>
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
                          className="h-full rounded-full bg-success transition-all"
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
                          className="inline-flex items-center gap-1 rounded-xl border border-primary/45 bg-primary/14 px-3 py-1.5 text-xs font-semibold text-primary-bright hover:bg-primary hover:text-on-primary transition"
                        >
                          <HandCoins size={13} />
                          Abonar
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => setDebtPaymentModal({ debt, prefillFull: true })}
                          className="inline-flex items-center gap-1 rounded-xl border border-success-line bg-success-soft px-2.5 py-1.5 text-xs font-semibold text-success hover:opacity-90 transition"
                        >
                          <Check size={13} />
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
              <h4 className="text-xs font-semibold uppercase tracking-wider text-subtle">
                Préstamos registrados como cuenta
              </h4>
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
                        className="p-1.5 rounded-lg text-muted hover:bg-hover hover:text-ink"
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={async () => {
                          await deleteAccount(acc.id);
                          showToast("Préstamo eliminado.");
                        }}
                        aria-label="Eliminar préstamo"
                        className="p-1.5 rounded-lg text-muted hover:bg-hover hover:text-danger-text"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </GlassCard>
          )}

          {settledDebts.length > 0 && (
            <GlassCard className="space-y-2.5">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-success">
                Deudas liquidadas ({settledDebts.length})
              </h4>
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
                    <button
                      type="button"
                      disabled={saving}
                      onClick={async () => {
                        await deleteDebt(debt.id);
                        showToast("Registro eliminado.");
                      }}
                      aria-label="Eliminar deuda liquidada"
                      className="p-1.5 rounded-lg text-muted hover:bg-hover hover:text-danger-text"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            </GlassCard>
          )}
        </div>
      )}

      {/* TAB 4: SUSCRIPCIONES Y CUOTAS */}
      {tab === "suscripciones" && (
        <GlassCard className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-ink">
                Gastos recurrentes (fijos, variables y cuotas)
              </h3>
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
              className="btn-primary !py-2 !px-3.5 text-xs inline-flex items-center gap-1.5"
            >
              <Plus size={14} />
              Nuevo gasto recurrente
            </button>
          </div>

          {(overview?.recurring ?? []).length === 0 ? (
            <div className="py-8 text-center space-y-2">
              <Repeat size={24} className="mx-auto text-subtle" />
              <p className="text-sm font-medium text-ink">Sin gastos recurrentes</p>
              <p className="text-xs text-subtle">
                Di a Colibrí: «Registra alquiler Q3,500 fijo el día 1 y energía eléctrica variable el 15».
              </p>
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
                      <button
                        type="button"
                        disabled={saving}
                        title={`Cambiar moneda a ${nextQuickCurrency(rec.currency)}`}
                        onClick={async () => {
                          const prevCur = rec.currency;
                          const nextCur = nextQuickCurrency(prevCur);
                          await updateRecurring(rec.id, { currency: nextCur });
                          showToast(
                            `${rec.name} cambiado a ${nextCur}${rec.effectiveAmount > 0 ? ` (${formatMoney(rec.effectiveAmount, nextCur)})` : ""}.`,
                            async () => {
                              await updateRecurring(rec.id, { currency: prevCur });
                            }
                          );
                        }}
                        className="rounded-lg border border-line bg-surface-soft px-2 py-1 text-[10px] font-mono font-semibold text-muted hover:border-primary/60 hover:text-primary-bright transition cursor-pointer"
                      >
                        {rec.currency}
                      </button>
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
                          className="inline-flex items-center gap-1 rounded-lg border border-primary/40 bg-primary/14 px-2.5 py-1.5 text-[11px] font-semibold text-primary-bright hover:bg-primary hover:text-on-primary transition cursor-pointer"
                        >
                          <Check size={12} />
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
                        className="p-1.5 rounded-lg text-muted hover:bg-hover hover:text-ink"
                      >
                        {paused ? <Play size={13} /> : <Pause size={13} />}
                      </button>

                      <button
                        type="button"
                        onClick={() => setRecurringModal({ open: true, editing: rec })}
                        aria-label="Editar compromiso"
                        className="p-1.5 rounded-lg text-muted hover:bg-hover hover:text-ink"
                      >
                        <Pencil size={13} />
                      </button>

                      <button
                        type="button"
                        disabled={saving}
                        onClick={async () => {
                          await deleteRecurring(rec.id);
                          showToast("Compromiso eliminado.");
                        }}
                        aria-label="Eliminar compromiso"
                        className="p-1.5 rounded-lg text-muted hover:bg-hover hover:text-danger-text"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </GlassCard>
      )}

      {/* TAB 5: INVERSIONES */}
      {tab === "inversiones" && (
        <div className="space-y-4">
          {/* Live Bridge Card to /trading (IBKR Options) */}
          {overview && (
            <GlassCard className="border-primary/35 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <p className="text-[11px] uppercase tracking-wider text-primary-bright font-semibold flex items-center gap-1.5">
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
              <h3 className="text-sm font-semibold text-ink">Portafolio de inversiones</h3>
              {summary && (() => {
                const usdRate = fxRates.USD ?? 7.75;
                const totalValUsd = usdRate > 0 ? summary.totalInvestmentsValueInBase / usdRate : 0;
                const totalCostUsd = usdRate > 0 ? summary.totalInvestmentsCostInBase / usdRate : 0;
                const totalRetUsd = usdRate > 0 ? summary.totalInvestmentsReturnInBase / usdRate : 0;
                const mGains = summary.monthInvestmentGainsInBase ?? 0;
                const mLosses = summary.monthInvestmentLossesInBase ?? 0;
                const mNet = summary.monthInvestmentNetPnlInBase ?? 0;
                return (
                  <div className="space-y-0.5 text-xs text-subtle tabular-nums">
                    <p>
                      Valor total:{" "}
                      <strong className="text-ink">
                        {formatMoney(totalValUsd, "USD")}
                      </strong>{" "}
                      ({formatMoney(summary.totalInvestmentsValueInBase, baseCur)}) · Invertido:{" "}
                      <span className="text-ink">
                        {formatMoney(totalCostUsd, "USD")} ({formatMoney(summary.totalInvestmentsCostInBase, baseCur)})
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
                        {formatMoney(totalRetUsd, "USD", { signed: true })} (
                        {formatMoney(summary.totalInvestmentsReturnInBase, baseCur, { signed: true })})
                      </strong>
                      {(mGains > 0 || mLosses > 0) && (
                        <>
                          {" · "}Mes:{" "}
                          <span className="text-success">
                            +{formatMoney(mGains, baseCur)}
                          </span>{" "}
                          /{" "}
                          <span className="text-danger-text">
                            -{formatMoney(mLosses, baseCur)}
                          </span>{" "}
                          ={" "}
                          <strong className={mNet >= 0 ? "text-success" : "text-danger-text"}>
                            {formatMoney(mNet, baseCur, { signed: true })}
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
              className="btn-primary !py-2 !px-3.5 text-xs inline-flex items-center gap-1.5"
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
              <GlassCard className="border-primary/50 space-y-2.5">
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
                    inputMode="decimal"
                    step="0.01"
                    min="0"
                    value={quickInvAmount}
                    onChange={(e) => setQuickInvAmount(e.target.value)}
                    placeholder={`Monto (${quickInvAction.investment.currency})`}
                    className="input-field !w-40 !py-2 text-xs tabular-nums"
                    autoFocus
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
                    value={quickInvNote}
                    onChange={(e) => setQuickInvNote(e.target.value)}
                    placeholder={
                      quickInvAction.mode === "record_expense"
                        ? "Concepto (ej. Repuestos, insumos)"
                        : "Nota (ej. Venta del día / Semana 4)"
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
                  <button type="submit" disabled={saving} className="btn-primary !py-2 !px-3 text-xs">
                    Guardar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setQuickInvAction(null);
                      setQuickInvAccountId("");
                      setQuickInvNote("");
                    }}
                    className="btn-secondary !py-2 !px-3 text-xs"
                  >
                    Cancelar
                  </button>
                </form>
              </GlassCard>
            );
          })()}

          {(overview?.investments ?? []).length === 0 ? (
            <GlassCard className="text-center py-8 space-y-2">
              <TrendingUp size={24} className="mx-auto text-subtle" />
              <p className="text-sm font-medium text-ink">Sin posiciones registradas aún</p>
              <p className="text-xs text-subtle max-w-md mx-auto">
                Registra tu capital en USD y ve la conversión en Quetzales al instante, o dile a Colibrí: «Metí 1,000 dólares en inversiones» y luego «Esta semana en inversiones me generó 400 de ganancia» o «150 de pérdida».
              </p>
            </GlassCard>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {overview!.investments.map((inv) => {
                const showBaseEq = inv.currency.toUpperCase() !== baseCur.toUpperCase();
                return (
                  <GlassCard key={inv.id} className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <h4 className="text-sm font-semibold text-ink truncate">{inv.name}</h4>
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
                          className="p-1.5 rounded-lg text-muted hover:bg-hover hover:text-ink"
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={async () => {
                            await deleteInvestment(inv.id);
                            showToast("Inversión eliminada.");
                          }}
                          aria-label="Eliminar inversión"
                          className="p-1.5 rounded-lg text-muted hover:bg-hover hover:text-danger-text"
                        >
                          <Trash2 size={13} />
                        </button>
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
                        {showBaseEq && (
                          <p className="text-[10px] text-subtle mt-0.5">
                            ≈ {formatMoney(inv.currentValueInBase, baseCur)}
                          </p>
                        )}
                      </div>
                      <div className="rounded-xl border border-line bg-surface-soft/45 px-2.5 py-2">
                        <p className="text-[10px] text-subtle">Invertido</p>
                        <p className="font-semibold text-muted mt-0.5">
                          {formatMoney(inv.invested_capital, inv.currency)}
                        </p>
                        {showBaseEq && (
                          <p className="text-[10px] text-subtle mt-0.5">
                            ≈ {formatMoney(inv.investedCapitalInBase, baseCur)}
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
                        {showBaseEq && (
                          <p className="text-[10px] text-subtle mt-0.5">
                            ≈{" "}
                            {formatMoney(
                              inv.isProductive
                                ? inv.operatingCashflowNetInBase
                                : inv.totalReturnInBase,
                              baseCur,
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
                              className="h-full rounded-full bg-primary transition-all"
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
                        className="rounded-lg border border-success-line bg-success-soft px-2.5 py-1 text-[11px] font-semibold text-success cursor-pointer"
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
                          className="rounded-lg border border-danger-line bg-danger-soft px-2.5 py-1 text-[11px] font-semibold text-danger-text cursor-pointer"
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
                          className="rounded-lg border border-danger-line bg-danger-soft px-2.5 py-1 text-[11px] font-semibold text-danger-text cursor-pointer"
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
                        className="rounded-lg border border-line bg-surface-soft px-2.5 py-1 text-[11px] font-medium text-ink hover:border-primary/50 cursor-pointer"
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
                        className="rounded-lg border border-line bg-surface-soft px-2.5 py-1 text-[11px] font-medium text-ink hover:border-primary/50 cursor-pointer"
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
                        className="rounded-lg border border-line bg-surface-soft px-2.5 py-1 text-[11px] font-medium text-muted hover:text-ink cursor-pointer"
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
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-subtle">
                    Flujo de inversiones en {formatMonthLabelEs(month)}
                  </h4>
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
                            {tx.currency !== baseCur && (
                              <p className="text-[10px] text-subtle">
                                ≈ {tone.sign}
                                {formatMoney(tx.amount_in_base, baseCur)}
                              </p>
                            )}
                          </div>
                          <button
                            type="button"
                            disabled={saving}
                            onClick={async () => {
                              await deleteTransaction(tx.id);
                              showToast("Movimiento de inversión revertido.");
                            }}
                            aria-label="Eliminar movimiento de inversión"
                            className="p-1.5 rounded-lg text-muted hover:bg-hover hover:text-danger-text"
                          >
                            <Trash2 size={13} />
                          </button>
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
          defaultDate={today}
          baseCurrency={baseCur}
          fxRates={fxRates}
          accounts={accounts}
          investments={overview?.investments ?? []}
          debts={debts}
          saving={saving}
          onClose={() => setTxModal({ open: false, editing: null })}
          onSubmit={async (payload) => {
            if (txModal.editing) {
              await updateTransaction(txModal.editing.id, payload);
              showToast("Movimiento actualizado.");
            } else {
              await createTransaction(payload);
              showToast("Movimiento registrado.");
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
            await markRecurringPaid(activeRecurringPaymentModal.id, payload);
            showToast(
              `Pago registrado: ${activeRecurringPaymentModal.name} (${formatMoney(payload.paid_amount, payload.currency)}).`
            );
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

      {scannerModal.open && (
        <StatementScannerModal
          targetAccount={scannerModal.targetAccount}
          accounts={accounts}
          baseCurrency={baseCur}
          fxRates={fxRates}
          saving={saving}
          onClose={() => setScannerModal({ open: false, targetAccount: null })}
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

      {prefsModalOpen && overview && (
        <FinancePrefsModal
          preferences={overview.preferences}
          saving={saving}
          onClose={() => setPrefsModalOpen(false)}
          onSubmit={async (payload) => {
            await updatePreferences(payload);
            showToast("Preferencias financieras guardadas.");
          }}
        />
      )}

      {/* Subtle clickable FX footer hint */}
      <div className="flex items-center justify-center pt-2">
        <button
          type="button"
          onClick={() => setPrefsModalOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-soft/50 px-3 py-1 text-[11px] text-subtle hover:border-primary/50 hover:text-ink transition cursor-pointer"
        >
          <Wallet size={12} aria-hidden="true" />
          <span>
            Vista: <strong className="text-ink">{displayCur}</strong> · Base: {baseCur} · 1 USD ={" "}
            {fxRates.USD ?? 7.75} {baseCur} · Editar TC
          </span>
        </button>
      </div>
    </div>
  );
}
