"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  ArrowRight,
  ArrowRightLeft,
  ArrowUpDown,
  Banknote,
  CalendarClock,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Landmark,
  LayoutGrid,
  Lightbulb,
  Mic,
  Palette,
  Pencil,
  PiggyBank,
  Plus,
  SlidersHorizontal,
  Star,
  Wallet,
  X,
} from "lucide-react";
import {
  isContextualHintSeen,
  markContextualHintSeen,
  subscribeContextualHints,
} from "@/features/finance-saas/utils/contextual-hints";
import { GlassCard } from "@/components/ui/Glass";
import { ConfirmDeleteButton } from "./ConfirmDeleteButton";
import { AccountColorPicker } from "./AccountColorPicker";
import { AccountMonthlyLedgerPanel, LiquidAccountCard } from "./LiquidAccountCard";
import {
  LiquidAccountSlideCard,
  getLiquidAccountMeta,
} from "./LiquidAccountSlideCard";
import {
  CreditCardSlideCard,
  getCreditCardStatusBadge,
} from "./CreditCardSlideCard";
import {
  FINANCE_ACCOUNT_TYPE_LABELS,
  formatAccountDisplayName,
  formatMoney,
  type FinanceAccountWithCycle,
  type FinanceOverviewPayload,
} from "../types";
import { convertAmountBetweenCurrencies } from "../engine/billing-cycle";
import type { AccountMonthlyActivitySummary } from "../utils/account-monthly-activity";
import {
  filterLiquidAccounts,
  sortCreditCards,
  sortLiquidAccounts,
  summarizeLiquidAccountsByType,
  type CreditCardSort,
  type LiquidAccountFilter,
  type LiquidAccountSort,
} from "../utils/account-ordering";
import {
  normalizeAccountColorKey,
  resolveAccountColorKey,
} from "../utils/account-colors";
import { formatShortDateEs } from "@/features/finance-saas/navigation";

const EMPTY_ACTIVITY: AccountMonthlyActivitySummary = {
  entries: [],
  inflows: 0,
  outflows: 0,
  net: 0,
  count: 0,
};

export function AccountsOverviewHub({
  liquidAccounts,
  creditCards,
  investmentCashAccounts,
  summary,
  accountMonthlyActivityMap,
  monthLabel,
  baseCur,
  displayCur,
  fxRates,
  recurrenteAccountId,
  initialSelectedAccountId,
  saving,
  reconcilePanel,
  expandedAccountLedgers,
  onToggleAccountLedger,
  fmtDisplay,
  onToggleFavorite,
  onUpdateColor,
  onOpenNewAccount,
  onOpenNewCard,
  onOpenScanner,
  onStartVoice,
  userId,
  isSampleMode = false,
  onEditAccount,
  onDeleteAccount,
  onOpenQuickReconcile,
  onWithdrawRecurrente,
  onOpenCardPayment,
  onOpenAccountMovements,
}: {
  liquidAccounts: FinanceAccountWithCycle[];
  creditCards: FinanceAccountWithCycle[];
  investmentCashAccounts: FinanceAccountWithCycle[];
  summary: FinanceOverviewPayload["summary"] | null;
  accountMonthlyActivityMap: Map<string, AccountMonthlyActivitySummary>;
  monthLabel: string;
  baseCur: string;
  displayCur: string;
  fxRates: Record<string, number>;
  recurrenteAccountId: string | null;
  initialSelectedAccountId: string | null;
  saving: boolean;
  reconcilePanel: React.ReactNode;
  expandedAccountLedgers: Record<string, boolean>;
  onToggleAccountLedger: (accountId: string) => void;
  fmtDisplay: (
    amountInBase: number,
    options?: { signed?: boolean; compact?: boolean }
  ) => string;
  onToggleFavorite: (account: FinanceAccountWithCycle) => Promise<void>;
  onUpdateColor: (account: FinanceAccountWithCycle, colorKey: string) => Promise<void>;
  onOpenNewAccount: () => void;
  onOpenNewCard: () => void;
  onOpenScanner: (target: FinanceAccountWithCycle | null) => void;
  onStartVoice?: () => void;
  userId?: string | null;
  isSampleMode?: boolean;
  onEditAccount: (account: FinanceAccountWithCycle) => void;
  onDeleteAccount: (account: FinanceAccountWithCycle) => Promise<void>;
  onOpenQuickReconcile: (account: FinanceAccountWithCycle) => void;
  onWithdrawRecurrente: (account: FinanceAccountWithCycle) => void;
  onOpenCardPayment: (
    card: FinanceAccountWithCycle,
    tier: "full" | "minimum"
  ) => void;
  onOpenAccountMovements: (accountId: string) => void;
}) {
  const ocrHintSeen = useSyncExternalStore(
    subscribeContextualHints,
    () => isContextualHintSeen(userId, "accounts-ocr-shortcut"),
    () => true
  );
  const [liquidFilterState, setLiquidFilterState] = useState<{
    forDeepLink: string | null;
    value: LiquidAccountFilter;
  }>({ forDeepLink: initialSelectedAccountId, value: "all" });
  const [liquidSort, setLiquidSort] = useState<LiquidAccountSort>("favorites");
  const [cardSort, setCardSort] = useState<CreditCardSort>("favorites");
  const [selectedLiquidState, setSelectedLiquidState] = useState<{
    forDeepLink: string | null;
    id: string | null;
  }>({ forDeepLink: initialSelectedAccountId, id: null });
  const [selectedCardState, setSelectedCardState] = useState<{
    forDeepLink: string | null;
    id: string | null;
  }>({ forDeepLink: initialSelectedAccountId, id: null });
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [colorPickerTargetId, setColorPickerTargetId] = useState<string | null>(null);
  const [updatingColorId, setUpdatingColorId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"slider" | "list">("slider");

  const liquidFilter: LiquidAccountFilter =
    liquidFilterState.forDeepLink === initialSelectedAccountId
      ? liquidFilterState.value
      : "all";
  const setLiquidFilter = (
    updater:
      | LiquidAccountFilter
      | ((prev: LiquidAccountFilter) => LiquidAccountFilter)
  ) => {
    setLiquidFilterState((prev) => {
      const current =
        prev.forDeepLink === initialSelectedAccountId ? prev.value : "all";
      const next =
        typeof updater === "function" ? updater(current) : updater;
      return { forDeepLink: initialSelectedAccountId, value: next };
    });
  };

  const selectedLiquidId: string | null =
    selectedLiquidState.forDeepLink === initialSelectedAccountId
      ? selectedLiquidState.id ?? initialSelectedAccountId
      : initialSelectedAccountId;
  const setSelectedLiquidId = (id: string | null) => {
    setSelectedLiquidState({ forDeepLink: initialSelectedAccountId, id });
  };

  const selectedCardId: string | null =
    selectedCardState.forDeepLink === initialSelectedAccountId
      ? selectedCardState.id ?? initialSelectedAccountId
      : initialSelectedAccountId;
  const setSelectedCardId = (id: string | null) => {
    setSelectedCardState({ forDeepLink: initialSelectedAccountId, id });
  };

  const liquidSliderRef = useRef<HTMLDivElement>(null);
  const cardSliderRef = useRef<HTMLDivElement>(null);
  const cardsSectionRef = useRef<HTMLElement>(null);
  const scrolledDeepLinkRef = useRef<string | null>(null);

  const liquidSummary = useMemo(
    () => summarizeLiquidAccountsByType(liquidAccounts),
    [liquidAccounts]
  );

  const filteredLiquid = useMemo(
    () =>
      sortLiquidAccounts(
        filterLiquidAccounts(liquidAccounts, liquidFilter),
        liquidSort
      ),
    [liquidAccounts, liquidFilter, liquidSort]
  );

  const sortedCards = useMemo(
    () => sortCreditCards(creditCards, cardSort),
    [creditCards, cardSort]
  );

  // Scroll slider smoothly to deep-linked account (?tab=tarjetas&accountId=<id>)
  useEffect(() => {
    if (!initialSelectedAccountId) return;
    if (scrolledDeepLinkRef.current === initialSelectedAccountId) return;

    const matchLiquid = liquidAccounts.find(
      (a) => a.id === initialSelectedAccountId
    );
    if (matchLiquid) {
      scrolledDeepLinkRef.current = initialSelectedAccountId;
      requestAnimationFrame(() => {
        const el = liquidSliderRef.current?.querySelector<HTMLElement>(
          `[data-account-slide-id="${matchLiquid.id}"]`
        );
        el?.scrollIntoView({
          behavior: "smooth",
          inline: "center",
          block: "nearest",
        });
      });
      return;
    }

    const matchCard = creditCards.find(
      (c) => c.id === initialSelectedAccountId
    );
    if (matchCard) {
      scrolledDeepLinkRef.current = initialSelectedAccountId;
      requestAnimationFrame(() => {
        cardsSectionRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
        const el = cardSliderRef.current?.querySelector<HTMLElement>(
          `[data-card-slide-id="${matchCard.id}"]`
        );
        el?.scrollIntoView({
          behavior: "smooth",
          inline: "center",
          block: "nearest",
        });
      });
    }
  }, [initialSelectedAccountId, liquidAccounts, creditCards]);

  const activeLiquidAccount = useMemo(() => {
    if (filteredLiquid.length === 0) return null;
    if (selectedLiquidId) {
      const found = filteredLiquid.find((a) => a.id === selectedLiquidId);
      if (found) return found;
    }
    return filteredLiquid[0] ?? null;
  }, [filteredLiquid, selectedLiquidId]);

  const activeCreditCard = useMemo(() => {
    if (sortedCards.length === 0) return null;
    if (selectedCardId) {
      const found = sortedCards.find((c) => c.id === selectedCardId);
      if (found) return found;
    }
    return sortedCards[0] ?? null;
  }, [sortedCards, selectedCardId]);

  const handleToggleFavorite = async (acc: FinanceAccountWithCycle) => {
    if (togglingId) return;
    setTogglingId(acc.id);
    try {
      await onToggleFavorite(acc);
    } finally {
      setTogglingId(null);
    }
  };

  const handleUpdateColor = async (
    acc: FinanceAccountWithCycle,
    nextColor: string
  ) => {
    if (updatingColorId) return;
    setUpdatingColorId(acc.id);
    try {
      await onUpdateColor(acc, nextColor);
    } finally {
      setUpdatingColorId(null);
    }
  };

  const scrollSlider = (
    ref: React.RefObject<HTMLDivElement | null>,
    dir: -1 | 1
  ) => {
    const node = ref.current;
    if (!node) return;
    const step = Math.max(260, Math.round(node.clientWidth * 0.78));
    node.scrollBy({ left: dir * step, behavior: "smooth" });
  };

  const selectAndCenterLiquid = (acc: FinanceAccountWithCycle) => {
    setSelectedLiquidId(acc.id);
    const el = liquidSliderRef.current?.querySelector<HTMLElement>(
      `[data-account-slide-id="${acc.id}"]`
    );
    el?.scrollIntoView({
      behavior: "smooth",
      inline: "nearest",
      block: "nearest",
    });
  };

  const selectAndCenterCard = (card: FinanceAccountWithCycle) => {
    setSelectedCardId(card.id);
    const el = cardSliderRef.current?.querySelector<HTMLElement>(
      `[data-card-slide-id="${card.id}"]`
    );
    el?.scrollIntoView({
      behavior: "smooth",
      inline: "nearest",
      block: "nearest",
    });
  };

  const toggleTypeFilter = (target: "checking" | "savings" | "cash") => {
    setLiquidFilter((cur) => (cur === target ? "all" : target));
  };

  const isRecurrenteAccount = (acc: FinanceAccountWithCycle) =>
    acc.id === recurrenteAccountId ||
    acc.name.toLowerCase().includes("recurrente") ||
    acc.institution.toLowerCase().includes("recurrente");

  return (
    <div className="space-y-6">
      {/* SECTION 0: UNIFIED CAPITAL & CARDS SUMMARY STRIP */}
      <GlassCard className="!p-4 space-y-3.5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <p className="text-xs font-medium text-muted flex items-center gap-1.5">
              <Wallet size={14} className="text-brand-accent" aria-hidden="true" />
              Capital disponible
            </p>
            <p
              className={`text-2xl sm:text-3xl font-bold tabular-nums tracking-tight ${
                liquidSummary.totalInBase > 0
                  ? "text-success"
                  : liquidSummary.totalInBase < 0
                    ? "text-danger-text"
                    : "text-ink"
              }`}
            >
              {fmtDisplay(liquidSummary.totalInBase)}
            </p>
            <p className="text-xs text-subtle">
              {liquidSummary.totalCount === 0
                ? "Registra tus bancos, ahorros o efectivo para ver tu resumen."
                : `${liquidSummary.totalCount} ${liquidSummary.totalCount === 1 ? "cuenta activa" : "cuentas activas"}${liquidSummary.favoritesCount > 0 ? ` · ${liquidSummary.favoritesCount} ${liquidSummary.favoritesCount === 1 ? "favorita" : "favoritas"}` : ""}`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {creditCards.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  cardsSectionRef.current?.scrollIntoView({
                    behavior: "smooth",
                    block: "start",
                  })
                }
                className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-xl border border-line bg-surface-soft px-3 text-xs font-semibold text-ink hover:border-line-strong transition cursor-pointer tabular-nums"
              >
                <CreditCard size={13} className="text-muted" aria-hidden="true" />
                <span>Tarjetas ({creditCards.length})</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenNewAccount}
              className="btn-primary min-h-11 sm:min-h-9 !py-2 !px-3.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus size={14} aria-hidden="true" />
              <span>Nueva cuenta</span>
            </button>
          </div>
        </div>

        {/* Clickable Type Breakdown Tiles: Bancos · Ahorros · Efectivo */}
        {liquidSummary.totalCount > 0 && (
          <div className="grid grid-cols-3 gap-2 tabular-nums">
            {(
              [
                {
                  id: "checking" as const,
                  label: "Bancos",
                  Icon: Landmark,
                  tone: "text-info",
                  softCls: "border-info-line/70 bg-info-soft/50",
                  bucket: liquidSummary.checking,
                },
                {
                  id: "savings" as const,
                  label: "Ahorros",
                  Icon: PiggyBank,
                  tone: "text-success",
                  softCls: "border-success-line/70 bg-success-soft/50",
                  bucket: liquidSummary.savings,
                },
                {
                  id: "cash" as const,
                  label: "Efectivo",
                  Icon: Banknote,
                  tone: "text-warning",
                  softCls: "border-warning-line/70 bg-warning-soft/50",
                  bucket: liquidSummary.cash,
                },
              ] as const
            ).map((item) => {
              const active = liquidFilter === item.id;
              const Icon = item.Icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleTypeFilter(item.id)}
                  className={`rounded-xl border p-2.5 text-left transition cursor-pointer ${
                    active
                      ? "border-brand-accent-line bg-brand-accent-soft/50 ring-1 ring-brand-accent/30"
                      : `${item.softCls} hover:border-line-strong`
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted truncate">
                      <Icon size={12} className={`${item.tone} shrink-0`} aria-hidden="true" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    <span className="text-[10px] font-semibold text-subtle shrink-0">
                      {item.bucket.count}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm font-bold text-ink mt-1 truncate">
                    {fmtDisplay(item.bucket.totalInBase, { compact: true })}
                  </p>
                </button>
              );
            })}
          </div>
        )}
      </GlassCard>

      {/* Inline Reconcile ("Arqueo de caja") form when active */}
      {reconcilePanel}

      {/* SECTION A: LIQUID ACCOUNTS SLIDER (BANCOS, AHORROS Y EFECTIVO) */}
      <section className="space-y-3" aria-labelledby="accounts-liquid-heading">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2
              id="accounts-liquid-heading"
              className="text-sm font-semibold text-ink"
            >
              Cuentas en bancos, ahorros y efectivo
            </h2>
            <p className="text-xs text-subtle">
              Desliza para recorrer tus cuentas, toca la estrella para fijar favoritas o selecciona una para gestionarla.
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onOpenScanner(null)}
              className="btn-secondary min-h-11 sm:min-h-9 !py-1.5 !px-3 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Camera size={13} aria-hidden="true" />
              <span>Arqueo foto</span>
            </button>
            <button
              type="button"
              onClick={() =>
                setViewMode((v) => (v === "slider" ? "list" : "slider"))
              }
              aria-pressed={viewMode === "list"}
              title={
                viewMode === "slider"
                  ? "Ver todas en cuadrícula"
                  : "Volver a vista slider"
              }
              className="hidden sm:inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-line bg-surface-raised px-2.5 text-xs font-medium text-muted hover:border-line-strong hover:text-ink transition cursor-pointer"
            >
              <LayoutGrid size={13} aria-hidden="true" />
              <span>{viewMode === "slider" ? "Cuadrícula" : "Slider"}</span>
            </button>
          </div>
        </div>

        {/* Filter pills + Sort select */}
        {liquidAccounts.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              role="group"
              aria-label="Filtrar cuentas líquidas"
              className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5 max-w-full"
            >
              {(
                [
                  { id: "all", label: `Todas (${liquidSummary.totalCount})` },
                  {
                    id: "favorites",
                    label: `Favoritas (${liquidSummary.favoritesCount})`,
                    star: true,
                  },
                  {
                    id: "checking",
                    label: `Bancos (${liquidSummary.checking.count})`,
                  },
                  {
                    id: "savings",
                    label: `Ahorros (${liquidSummary.savings.count})`,
                  },
                  {
                    id: "cash",
                    label: `Efectivo (${liquidSummary.cash.count})`,
                  },
                ] as Array<{ id: LiquidAccountFilter; label: string; star?: boolean }>
              ).map((pill) => {
                const active = liquidFilter === pill.id;
                return (
                  <button
                    key={pill.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setLiquidFilter(pill.id)}
                    className={`shrink-0 min-h-10 sm:min-h-8 inline-flex items-center gap-1 rounded-full border px-3 text-xs font-semibold transition cursor-pointer ${
                      active
                        ? "border-primary bg-primary text-on-primary"
                        : "border-line bg-surface-raised text-muted hover:border-line-strong hover:text-ink"
                    }`}
                  >
                    {pill.star && (
                      <Star
                        size={11}
                        aria-hidden="true"
                        className={active ? "fill-current" : "text-warning"}
                      />
                    )}
                    <span>{pill.label}</span>
                  </button>
                );
              })}
            </div>

            <label className="inline-flex items-center gap-1.5 text-xs text-muted shrink-0">
              <ArrowUpDown size={13} aria-hidden="true" />
              <span className="sr-only">Ordenar cuentas</span>
              <select
                value={liquidSort}
                onChange={(e) =>
                  setLiquidSort(e.target.value as LiquidAccountSort)
                }
                aria-label="Ordenar cuentas líquidas"
                className="min-h-10 sm:min-h-8 rounded-xl border border-line bg-surface-raised px-2.5 text-xs font-medium text-ink cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <option value="favorites">Orden: Favoritas</option>
                <option value="balance_desc">Orden: Mayor saldo</option>
                <option value="name_asc">Orden: Nombre A–Z</option>
              </select>
            </label>
          </div>
        )}

        {/* Liquid Accounts Content */}
        {liquidAccounts.length === 0 ? (
          <GlassCard className="text-center py-8 space-y-3">
            <Wallet size={24} className="mx-auto text-subtle" aria-hidden="true" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-ink">
                Aún no has registrado tu capital actual
              </p>
              <p className="text-xs text-subtle max-w-md mx-auto leading-relaxed">
                Agrega tu banco principal o efectivo para calcular tu{" "}
                <strong className="text-ink">Libre a 30 días</strong> y tu cupo{" "}
                <strong className="text-ink">Disponible hoy</strong>.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={onOpenNewAccount}
                className="btn-primary min-h-11 sm:min-h-9 !py-2 !px-4 text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus size={14} aria-hidden="true" />
                Agregar primera cuenta (0 cuota)
              </button>
              <button
                type="button"
                onClick={() => onOpenScanner(null)}
                className="btn-secondary min-h-11 sm:min-h-9 !py-2 !px-3.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Camera size={14} className="text-primary-bright" aria-hidden="true" />
                Escanear captura bancaria
              </button>
              {onStartVoice && (
                <button
                  type="button"
                  onClick={onStartVoice}
                  className="btn-secondary min-h-11 sm:min-h-9 !py-2 !px-3.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Mic size={14} className="text-primary-bright" aria-hidden="true" />
                  Dictar por voz
                </button>
              )}
            </div>
          </GlassCard>
        ) : filteredLiquid.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line bg-surface-soft/35 p-6 text-center space-y-2">
            <p className="text-xs font-medium text-ink">
              {liquidFilter === "favorites"
                ? "Todavía no has marcado cuentas como favoritas."
                : "No tienes cuentas registradas en esta categoría."}
            </p>
            <p className="text-[11px] text-subtle">
              {liquidFilter === "favorites"
                ? "Toca la estrella en cualquiera de tus cuentas para tenerla siempre a mano en Inicio y Cuentas."
                : "Cambia el filtro o agrega una nueva cuenta en este tipo."}
            </p>
            <button
              type="button"
              onClick={() => setLiquidFilter("all")}
              className="btn-secondary min-h-10 sm:min-h-8 !py-1.5 !px-3 text-xs cursor-pointer"
            >
              Ver todas las cuentas
            </button>
          </div>
        ) : viewMode === "list" ? (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {filteredLiquid.map((acc) => {
              const activity =
                accountMonthlyActivityMap.get(acc.id) ?? EMPTY_ACTIVITY;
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
                  onToggleExpanded={() => onToggleAccountLedger(acc.id)}
                  onAdjustBalance={() => onOpenQuickReconcile(acc)}
                  onScanBalance={() => onOpenScanner(acc)}
                  onWithdraw={
                    isRecurrenteAccount(acc)
                      ? () => onWithdrawRecurrente(acc)
                      : undefined
                  }
                  onToggleFavorite={() => void handleToggleFavorite(acc)}
                  onEdit={() => onEditAccount(acc)}
                  onDelete={() => onDeleteAccount(acc)}
                  onViewAllMovements={() => onOpenAccountMovements(acc.id)}
                />
              );
            })}
          </div>
        ) : (
          <div className="space-y-3">
            {/* Horizontal Scroll-Snap Slider */}
            <div className="relative">
              {filteredLiquid.length > 1 && (
                <div className="hidden sm:flex items-center justify-end gap-1.5 mb-2">
                  <button
                    type="button"
                    onClick={() => scrollSlider(liquidSliderRef, -1)}
                    aria-label="Deslizar cuentas a la izquierda"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface-raised text-muted hover:border-line-strong hover:text-ink transition cursor-pointer"
                  >
                    <ChevronLeft size={15} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollSlider(liquidSliderRef, 1)}
                    aria-label="Deslizar cuentas a la derecha"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface-raised text-muted hover:border-line-strong hover:text-ink transition cursor-pointer"
                  >
                    <ChevronRight size={15} aria-hidden="true" />
                  </button>
                </div>
              )}

              <div
                ref={liquidSliderRef}
                role="region"
                aria-label="Carrusel de cuentas en bancos, ahorros y efectivo"
                className="flex gap-3 overflow-x-auto snap-x snap-mandatory scroll-px-1 pb-1.5 scrollbar-none -mx-1 px-1"
              >
                {filteredLiquid.map((acc) => (
                  <LiquidAccountSlideCard
                    key={acc.id}
                    account={acc}
                    activity={
                      accountMonthlyActivityMap.get(acc.id) ?? EMPTY_ACTIVITY
                    }
                    displayCurrency={displayCur}
                    fmtDisplay={fmtDisplay}
                    selected={activeLiquidAccount?.id === acc.id}
                    togglingFavorite={togglingId === acc.id}
                    onSelect={() => selectAndCenterLiquid(acc)}
                    onToggleFavorite={() => void handleToggleFavorite(acc)}
                  />
                ))}
              </div>

              {/* Compact Slider Dot Indicators */}
              {filteredLiquid.length > 1 && (
                <div
                  className="flex items-center justify-center gap-1.5 pt-2"
                  role="tablist"
                  aria-label="Seleccionar cuenta en el carrusel"
                >
                  {filteredLiquid.map((acc) => {
                    const isActive = activeLiquidAccount?.id === acc.id;
                    return (
                      <button
                        key={`dot-${acc.id}`}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        aria-label={`Ver ${acc.name}`}
                        onClick={() => selectAndCenterLiquid(acc)}
                        className={`h-2 rounded-full transition-all cursor-pointer ${
                          isActive
                            ? "w-5 bg-primary"
                            : "w-2 bg-line-strong hover:bg-muted"
                        }`}
                      />
                    );
                  })}
                </div>
              )}
            </div>

            {/* Active Liquid Account Detail & Quick Access Panel */}
            {activeLiquidAccount && (() => {
              const acc = activeLiquidAccount;
              const activity =
                accountMonthlyActivityMap.get(acc.id) ?? EMPTY_ACTIVITY;
              const meta = getLiquidAccountMeta(acc.account_type);
              const MetaIcon = meta.Icon;
              const accColorKey = resolveAccountColorKey(acc);
              const showColorPicker = colorPickerTargetId === acc.id;
              const isRecurrente = isRecurrenteAccount(acc);

              return (
                <GlassCard className="space-y-3.5 !p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span
                        data-account-color={accColorKey}
                        aria-hidden="true"
                        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border acct-badge"
                      >
                        <MetaIcon size={17} />
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h3 className="text-sm font-semibold text-ink truncate">
                            {formatAccountDisplayName(acc)}
                          </h3>
                          {acc.is_favorite && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-warning-line bg-warning-soft px-2 py-0.5 text-[10px] font-semibold text-warning">
                              <Star size={10} className="fill-current" aria-hidden="true" />
                              Favorita
                            </span>
                          )}
                          {acc.is_default && (
                            <span className="rounded-full border border-line bg-surface-soft px-2 py-0.5 text-[10px] font-medium text-muted">
                              Principal
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-subtle mt-0.5">
                          {FINANCE_ACCOUNT_TYPE_LABELS[acc.account_type]}
                          {acc.institution ? ` · ${acc.institution}` : ""} ·{" "}
                          <span className="font-mono font-semibold text-muted">
                            {acc.currency}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setColorPickerTargetId((cur) =>
                            cur === acc.id ? null : acc.id
                          )
                        }
                        aria-expanded={showColorPicker}
                        aria-label={`Cambiar color de ${acc.name}`}
                        title="Personalizar color"
                        className={`inline-flex min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 items-center justify-center rounded-lg transition cursor-pointer ${
                          showColorPicker
                            ? "bg-brand-accent-soft text-brand-accent"
                            : "text-muted hover:bg-hover hover:text-ink"
                        }`}
                      >
                        <Palette size={14} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onEditAccount(acc)}
                        aria-label={`Editar ${acc.name}`}
                        className="inline-flex min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-ink transition cursor-pointer"
                      >
                        <Pencil size={14} aria-hidden="true" />
                      </button>
                      <ConfirmDeleteButton
                        disabled={saving}
                        ariaLabel={`Eliminar ${acc.name}`}
                        onConfirm={() => onDeleteAccount(acc)}
                      />
                    </div>
                  </div>

                  {showColorPicker && (
                    <div className="rounded-xl border border-line bg-surface-soft/50 p-3 space-y-2">
                      <p className="text-[11px] font-semibold text-muted">
                        Color de esta cuenta
                      </p>
                      <AccountColorPicker
                        compact
                        value={normalizeAccountColorKey(acc.color_key)}
                        autoColorKey={resolveAccountColorKey({
                          color_key: "",
                          account_type: acc.account_type,
                          institution: acc.institution,
                          name: acc.name,
                        })}
                        disabled={updatingColorId === acc.id}
                        onChange={(nextKey) => void handleUpdateColor(acc, nextKey)}
                      />
                    </div>
                  )}

                  {/* Quick Summary Metrics */}
                  <div className="grid grid-cols-3 gap-2 tabular-nums">
                    <div className="rounded-xl border border-line bg-surface-soft/45 px-2.5 py-2">
                      <p className="text-[10px] font-medium text-subtle">Entradas</p>
                      <p
                        className={`text-xs sm:text-sm font-semibold mt-0.5 ${
                          activity.inflows > 0 ? "text-success" : "text-muted"
                        }`}
                      >
                        +{formatMoney(activity.inflows, acc.currency, { compact: true })}
                      </p>
                    </div>
                    <div className="rounded-xl border border-line bg-surface-soft/45 px-2.5 py-2">
                      <p className="text-[10px] font-medium text-subtle">Salidas</p>
                      <p
                        className={`text-xs sm:text-sm font-semibold mt-0.5 ${
                          activity.outflows > 0 ? "text-ink" : "text-muted"
                        }`}
                      >
                        −{formatMoney(activity.outflows, acc.currency, { compact: true })}
                      </p>
                    </div>
                    <div className="rounded-xl border border-line bg-surface-soft/45 px-2.5 py-2">
                      <p className="text-[10px] font-medium text-subtle">
                        Neto {monthLabel.split(" ")[0]}
                      </p>
                      <p
                        className={`text-xs sm:text-sm font-semibold mt-0.5 ${
                          activity.net > 0
                            ? "text-success"
                            : activity.net < 0
                              ? "text-warning"
                              : "text-muted"
                        }`}
                      >
                        {formatMoney(activity.net, acc.currency, {
                          signed: true,
                          compact: true,
                        })}
                      </p>
                    </div>
                  </div>

                  {/* Direct Account Actions */}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenAccountMovements(acc.id)}
                      className="btn-primary min-h-11 sm:min-h-9 !py-1.5 !px-3.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>Ver movimientos</span>
                      <ArrowRight size={12} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenQuickReconcile(acc)}
                      className="btn-secondary min-h-11 sm:min-h-9 !py-1.5 !px-3 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <SlidersHorizontal size={12} aria-hidden="true" />
                      <span>Arqueo</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenScanner(acc)}
                      className="btn-secondary min-h-11 sm:min-h-9 !py-1.5 !px-3 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Camera size={12} aria-hidden="true" />
                      <span>Con foto</span>
                    </button>
                    {isRecurrente && acc.current_balance > 0 && (
                      <button
                        type="button"
                        onClick={() => onWithdrawRecurrente(acc)}
                        className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-xl border border-primary/40 bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary-bright hover:bg-primary hover:text-on-primary transition cursor-pointer"
                      >
                        <ArrowRightLeft size={12} aria-hidden="true" />
                        <span>Retirar a banco</span>
                      </button>
                    )}
                  </div>

                  {/* Direct Monthly Activity Feed for Selected Account */}
                  <AccountMonthlyLedgerPanel
                    panelId={`account-detail-ledger-${acc.id}`}
                    accountCurrency={acc.currency}
                    monthLabel={monthLabel}
                    activity={activity}
                    onViewAllMovements={() => onOpenAccountMovements(acc.id)}
                  />
                </GlassCard>
              );
            })()}
          </div>
        )}
      </section>

      {/* SECTION B: CREDIT CARDS SLIDER + ORDERING + FAVORITES + DETAIL PANEL */}
      <section
        ref={cardsSectionRef}
        className="space-y-3 pt-2 border-t border-line"
        aria-labelledby="accounts-cards-heading"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2
              id="accounts-cards-heading"
              className="text-sm font-semibold text-ink flex items-center gap-1.5"
            >
              <CreditCard size={15} className="text-muted" aria-hidden="true" />
              Tarjetas de crédito ({creditCards.length})
            </h2>
            <p className="text-xs text-subtle">
              Ordénalas por favoritas, próximo vencimiento o deuda y gestiona pagos Contado/Mínimo al instante.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenScanner(null)}
              className="btn-secondary min-h-11 sm:min-h-9 !py-1.5 !px-3 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Camera size={13} aria-hidden="true" />
              <span>Subir captura</span>
            </button>
            <button
              type="button"
              onClick={onOpenNewCard}
              className="btn-secondary min-h-11 sm:min-h-9 !py-1.5 !px-3 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus size={13} aria-hidden="true" />
              <span>Agregar tarjeta</span>
            </button>
          </div>
        </div>

        {/* 1-time progressive hint for OCR card capture */}
        {!isSampleMode && creditCards.length > 0 && !ocrHintSeen && (
          <div className="rounded-xl border border-line bg-surface-soft/75 px-3 py-2 flex items-start justify-between gap-2.5 text-xs">
            <div className="flex items-start gap-2 min-w-0">
              <Lightbulb
                size={14}
                className="text-primary-bright shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <p className="text-[11px] text-muted leading-relaxed">
                <strong className="text-ink">Tip rápido:</strong> después de tu
                fecha de corte, sube una captura de tu banca con{" "}
                <button
                  type="button"
                  onClick={() => {
                    markContextualHintSeen(userId, "accounts-ocr-shortcut");
                    onOpenScanner(creditCards[0] ?? null);
                  }}
                  className="font-semibold text-primary-bright hover:underline cursor-pointer"
                >
                  Subir captura OCR
                </button>{" "}
                para actualizar saldos en Q/US$, contado y pago mínimo en 5 segundos.
              </p>
            </div>
            <button
              type="button"
              aria-label="Ocultar consejo de escáner OCR"
              onClick={() => markContextualHintSeen(userId, "accounts-ocr-shortcut")}
              className="inline-flex min-h-8 min-w-8 shrink-0 items-center justify-center rounded-lg text-muted hover:text-ink hover:bg-hover transition cursor-pointer"
            >
              <X size={13} aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Summary KPI Strip + Sort Selector for Credit Cards */}
        {summary && creditCards.length > 0 && (
          <div className="space-y-2.5">
            <div className="grid grid-cols-3 gap-2 tabular-nums">
              <div className="rounded-xl border border-line bg-surface-soft/45 px-3 py-2">
                <p className="text-[10px] font-semibold text-subtle">Deuda total</p>
                <p
                  className={`text-xs sm:text-base font-bold mt-0.5 truncate ${
                    summary.totalCardDebtInBase > 0 ? "text-danger-text" : "text-ink"
                  }`}
                >
                  {fmtDisplay(summary.totalCardDebtInBase, { compact: true })}
                </p>
              </div>
              <div className="rounded-xl border border-line bg-surface-soft/45 px-3 py-2">
                <p className="text-[10px] font-semibold text-subtle">Pago Contado</p>
                <p className="text-xs sm:text-base font-bold text-ink mt-0.5 truncate">
                  {fmtDisplay(summary.totalCardContadoInBase, { compact: true })}
                </p>
              </div>
              <div className="rounded-xl border border-line bg-surface-soft/45 px-3 py-2">
                <p className="text-[10px] font-semibold text-subtle">Pago Mínimo</p>
                <p className="text-xs sm:text-base font-bold text-muted mt-0.5 truncate">
                  {fmtDisplay(summary.totalCardMinimumInBase, { compact: true })}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-1.5 text-xs text-muted">
                <ArrowUpDown size={13} aria-hidden="true" />
                <select
                  value={cardSort}
                  onChange={(e) => setCardSort(e.target.value as CreditCardSort)}
                  aria-label="Ordenar tarjetas de crédito"
                  className="min-h-10 sm:min-h-8 rounded-xl border border-line bg-surface-raised px-2.5 text-xs font-medium text-ink cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <option value="favorites">Orden: Favoritas primero</option>
                  <option value="due_soon">Orden: Próximo vencimiento</option>
                  <option value="debt_desc">Orden: Mayor deuda</option>
                  <option value="available_asc">Orden: Menor disponible</option>
                </select>
              </label>

              {sortedCards.length > 1 && (
                <div className="hidden sm:flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => scrollSlider(cardSliderRef, -1)}
                    aria-label="Deslizar tarjetas a la izquierda"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface-raised text-muted hover:border-line-strong hover:text-ink transition cursor-pointer"
                  >
                    <ChevronLeft size={15} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollSlider(cardSliderRef, 1)}
                    aria-label="Deslizar tarjetas a la derecha"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface-raised text-muted hover:border-line-strong hover:text-ink transition cursor-pointer"
                  >
                    <ChevronRight size={15} aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {creditCards.length === 0 ? (
          <GlassCard className="text-center py-8 space-y-2.5">
            <CreditCard size={24} className="mx-auto text-subtle" aria-hidden="true" />
            <p className="text-sm font-medium text-ink">Sin tarjetas configuradas aún</p>
            <p className="text-xs text-subtle max-w-md mx-auto">
              Sube una captura de tu banca en línea (BI, BAC, etc.) y Colibrí detecta automáticamente saldos en Q y US$, corte, pago contado y mínimo.
            </p>
            <div>
              <button
                type="button"
                onClick={() => onOpenScanner(null)}
                className="btn-primary min-h-11 sm:min-h-9 !py-2 !px-4 text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Camera size={14} aria-hidden="true" />
                Subir captura de tarjeta
              </button>
            </div>
          </GlassCard>
        ) : (
          <div className="space-y-3">
            {/* Horizontal Credit Card Slider */}
            <div
              ref={cardSliderRef}
              role="region"
              aria-label="Carrusel de tarjetas de crédito"
              className="flex gap-3 overflow-x-auto snap-x snap-mandatory scroll-px-1 pb-1.5 scrollbar-none -mx-1 px-1"
            >
              {sortedCards.map((card) => (
                <CreditCardSlideCard
                  key={card.id}
                  card={card}
                  displayCurrency={displayCur}
                  fmtDisplay={fmtDisplay}
                  selected={activeCreditCard?.id === card.id}
                  togglingFavorite={togglingId === card.id}
                  onSelect={() => selectAndCenterCard(card)}
                  onToggleFavorite={() => void handleToggleFavorite(card)}
                />
              ))}
            </div>

            {sortedCards.length > 1 && (
              <div
                className="flex items-center justify-center gap-1.5"
                role="tablist"
                aria-label="Seleccionar tarjeta de crédito en el carrusel"
              >
                {sortedCards.map((card) => {
                  const isActive = activeCreditCard?.id === card.id;
                  return (
                    <button
                      key={`card-dot-${card.id}`}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      aria-label={`Ver tarjeta ${card.name}`}
                      onClick={() => selectAndCenterCard(card)}
                      className={`h-2 rounded-full transition-all cursor-pointer ${
                        isActive
                          ? "w-5 bg-primary"
                          : "w-2 bg-line-strong hover:bg-muted"
                      }`}
                    />
                  );
                })}
              </div>
            )}

            {/* Selected Credit Card Detail & Payment Hub */}
            {activeCreditCard && (() => {
              const card = activeCreditCard;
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
              const statusPill = getCreditCardStatusBadge(card);
              const activity =
                accountMonthlyActivityMap.get(card.id) ?? EMPTY_ACTIVITY;
              const cardColorKey = resolveAccountColorKey(card);
              const showCardColorPicker = colorPickerTargetId === card.id;

              return (
                <GlassCard className="space-y-3.5 !p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          data-account-color={cardColorKey}
                          aria-hidden="true"
                          className="h-2.5 w-2.5 rounded-full acct-dot shrink-0"
                        />
                        <CreditCard
                          size={16}
                          className="text-primary-bright shrink-0"
                          aria-hidden="true"
                        />
                        <h3 className="text-sm font-semibold text-ink truncate">
                          {formatAccountDisplayName(card)}
                        </h3>
                        {card.is_favorite && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-warning-line bg-warning-soft px-2 py-0.5 text-[10px] font-semibold text-warning">
                            <Star size={10} className="fill-current" aria-hidden="true" />
                            Favorita
                          </span>
                        )}
                        {statusPill && (
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusPill.cls}`}
                          >
                            {statusPill.label}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-subtle mt-1 inline-flex items-center gap-1.5">
                        <CalendarClock size={12} aria-hidden="true" />
                        Corte día {card.cut_off_day ?? "—"} · Pago día{" "}
                        {card.payment_due_day ?? "—"}
                        {cyc?.nextDueDate ? ` (${formatShortDateEs(cyc.nextDueDate)})` : ""}
                      </p>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setColorPickerTargetId((cur) =>
                            cur === card.id ? null : card.id
                          )
                        }
                        aria-expanded={showCardColorPicker}
                        aria-label={`Cambiar color de tarjeta ${card.name}`}
                        title="Personalizar color de tarjeta"
                        className={`inline-flex min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 items-center justify-center rounded-lg transition cursor-pointer ${
                          showCardColorPicker
                            ? "bg-brand-accent-soft text-brand-accent"
                            : "text-muted hover:bg-hover hover:text-ink"
                        }`}
                      >
                        <Palette size={14} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onEditAccount(card)}
                        aria-label={`Editar tarjeta ${card.name}`}
                        className="inline-flex min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-ink transition cursor-pointer"
                      >
                        <Pencil size={14} aria-hidden="true" />
                      </button>
                      <ConfirmDeleteButton
                        disabled={saving}
                        ariaLabel={`Eliminar tarjeta ${card.name}`}
                        onConfirm={() => onDeleteAccount(card)}
                      />
                    </div>
                  </div>

                  {showCardColorPicker && (
                    <div className="rounded-xl border border-line bg-surface-soft/50 p-3 space-y-2">
                      <p className="text-[11px] font-semibold text-muted">
                        Color de esta tarjeta
                      </p>
                      <AccountColorPicker
                        compact
                        value={normalizeAccountColorKey(card.color_key)}
                        autoColorKey={resolveAccountColorKey({
                          color_key: "",
                          account_type: card.account_type,
                          institution: card.institution,
                          name: card.name,
                        })}
                        disabled={updatingColorId === card.id}
                        onChange={(nextKey) => void handleUpdateColor(card, nextKey)}
                      />
                    </div>
                  )}

                  {hasAvail && (
                    <div
                      className={`rounded-xl border px-3 py-2 text-[11px] flex flex-wrap items-center justify-between gap-2 tabular-nums ${
                        isOverLimit
                          ? "border-danger-line bg-danger-soft/55 text-danger-text"
                          : "border-line bg-surface-soft/40 text-muted"
                      }`}
                    >
                      <span className="font-semibold">
                        {isOverLimit
                          ? "Sin disponible para gastar (sobregirada)"
                          : "Crédito disponible"}
                      </span>
                      <span className="font-semibold text-ink">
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

                  {cyc?.needsFreshStatementCapture && (
                    <button
                      type="button"
                      onClick={() => onOpenScanner(card)}
                      className="w-full rounded-xl border border-warning-line bg-warning-soft/55 px-3 py-2 flex items-center justify-between gap-2 text-left hover:opacity-95 transition cursor-pointer"
                    >
                      <span className="text-[11px] font-medium text-warning">
                        Nuevo corte (día {card.cut_off_day}) — Sube captura actualizada para ver Contado y Mínimo
                      </span>
                      <span className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-warning-line bg-surface-raised px-2 py-0.5 text-[10px] font-semibold text-ink">
                        <Camera size={11} aria-hidden="true" />
                        Actualizar
                      </span>
                    </button>
                  )}

                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 tabular-nums">
                    <div className="col-span-2 sm:col-span-1 rounded-xl border border-line bg-surface-soft/45 px-3 py-2">
                      <p className="text-[10px] font-semibold text-warning">Deuda total</p>
                      <p
                        className={`text-base sm:text-sm font-bold mt-0.5 ${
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
                          + {formatMoney(card.secondary_balance ?? 0, card.secondary_currency)}
                        </p>
                      )}
                      {(isBimonetary || card.currency !== displayCur) && (
                        <p className="text-[10px] text-subtle mt-0.5">
                          Total ≈ {fmtDisplay(card.balanceInBase)}
                        </p>
                      )}
                    </div>

                    <div className="rounded-xl border border-line bg-surface-soft/45 px-2.5 py-2">
                      <p className="text-[10px] font-semibold text-subtle">Pago Contado</p>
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
                            ≈ {fmtDisplay(contadoCombinedInBase)}
                          </p>
                        )}
                    </div>

                    <div className="rounded-xl border border-line bg-surface-soft/45 px-2.5 py-2">
                      <p className="text-[10px] font-semibold text-subtle">Pago Mínimo</p>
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
                            ≈ {fmtDisplay(minCombinedInBase)}
                          </p>
                        )}
                    </div>
                  </div>

                  {/* Direct Credit Card Actions */}
                  <div className="flex flex-wrap items-center gap-2">
                    {!cyc?.isPaidThisCycle && (
                      <>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => onOpenCardPayment(card, "full")}
                          className="btn-primary min-h-11 sm:min-h-9 !py-1.5 !px-3.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Check size={13} aria-hidden="true" />
                          <span>Pagar Contado</span>
                        </button>
                        {hasMinAmount && !cyc?.isMinimumPaidThisCycle && (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => onOpenCardPayment(card, "minimum")}
                            className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-xl border border-warning-line bg-warning-soft px-3 py-1.5 text-xs font-semibold text-warning hover:opacity-90 transition cursor-pointer"
                          >
                            Pagar Mínimo
                          </button>
                        )}
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenScanner(card)}
                      className="btn-secondary min-h-11 sm:min-h-9 !py-1.5 !px-3 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Camera size={13} aria-hidden="true" />
                      <span>Captura</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenAccountMovements(card.id)}
                      className="btn-secondary min-h-11 sm:min-h-9 !py-1.5 !px-3 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>Ver movimientos</span>
                      <ArrowRight size={12} aria-hidden="true" />
                    </button>
                  </div>

                  <AccountMonthlyLedgerPanel
                    panelId={`card-detail-ledger-${card.id}`}
                    accountCurrency={card.currency}
                    monthLabel={monthLabel}
                    activity={activity}
                    isLiability
                    onViewAllMovements={() => onOpenAccountMovements(card.id)}
                  />
                </GlassCard>
              );
            })()}
          </div>
        )}
      </section>

      {/* SECTION C: INVESTMENT CASH ACCOUNTS (if any) */}
      {investmentCashAccounts.length > 0 && (
        <section className="space-y-3 pt-2 border-t border-line">
          <h2 className="text-sm font-semibold text-ink flex items-center gap-2">
            <Landmark size={15} className="text-muted" aria-hidden="true" />
            Cuentas de inversión / efectivo en plataforma
          </h2>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {investmentCashAccounts.map((acc) => {
              const activity =
                accountMonthlyActivityMap.get(acc.id) ?? EMPTY_ACTIVITY;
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
                  onToggleExpanded={() => onToggleAccountLedger(acc.id)}
                  onAdjustBalance={() => onOpenQuickReconcile(acc)}
                  onScanBalance={() => onOpenScanner(acc)}
                  onEdit={() => onEditAccount(acc)}
                  onDelete={() => onDeleteAccount(acc)}
                  onViewAllMovements={() => onOpenAccountMovements(acc.id)}
                />
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
