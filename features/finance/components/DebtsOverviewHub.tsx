"use client";

import { useMemo, useState } from "react";
import {
  ArrowUpDown,
  Briefcase,
  CalendarClock,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Compass,
  CreditCard,
  FileSpreadsheet,
  HandCoins,
  Landmark,
  Pencil,
  Plus,
  ReceiptText,
  Tag,
  User,
} from "lucide-react";
import { GlassCard } from "@/components/ui/Glass";
import { ConfirmDeleteButton } from "./ConfirmDeleteButton";
import {
  FINANCE_ACCOUNT_TYPE_LABELS,
  FINANCE_DEBT_CATEGORY_LABELS,
  formatAccountDisplayName,
  formatMoney,
  type FinanceAccountWithCycle,
  type FinanceDebtCategory,
  type FinanceDebtWithMetrics,
  type FinanceOverviewPayload,
} from "../types";
import { formatShortDateEs } from "@/features/finance-saas/navigation";

type DebtFilter = "all" | "urgent" | FinanceDebtCategory;
type DebtSort = "urgent" | "balance_desc" | "snowball_asc";

function getDebtCategoryMeta(category: FinanceDebtCategory) {
  switch (category) {
    case "person":
      return {
        Icon: User,
        badgeCls: "border-info-line bg-info-soft text-info",
      };
    case "loan":
      return {
        Icon: Landmark,
        badgeCls: "border-warning-line bg-warning-soft text-warning",
      };
    case "tax":
      return {
        Icon: FileSpreadsheet,
        badgeCls: "border-danger-line bg-danger-soft text-danger-text",
      };
    case "service_bill":
      return {
        Icon: ReceiptText,
        badgeCls: "border-brand-accent-line bg-brand-accent-soft text-brand-accent",
      };
    case "business":
      return {
        Icon: Briefcase,
        badgeCls: "border-info-line bg-info-soft text-info",
      };
    default:
      return {
        Icon: Tag,
        badgeCls: "border-line bg-surface-soft text-muted",
      };
  }
}

export function DebtsOverviewHub({
  summary,
  creditCards,
  activeDebts,
  settledDebts,
  legacyLoanAccounts,
  baseCur,
  displayCur,
  fxRates,
  saving,
  fmtDisplay,
  fmtEquivalentInDisplay,
  onOpenPrefs,
  onNavigateTab,
  onOpenScanner,
  onOpenNewDebt,
  onEditDebt,
  onDeleteDebt,
  onOpenDebtPayment,
  onEditAccount,
  onDeleteAccount,
}: {
  summary: FinanceOverviewPayload["summary"] | null;
  creditCards: FinanceAccountWithCycle[];
  activeDebts: FinanceDebtWithMetrics[];
  settledDebts: FinanceDebtWithMetrics[];
  legacyLoanAccounts: FinanceAccountWithCycle[];
  baseCur: string;
  displayCur: string;
  fxRates: Record<string, number>;
  saving: boolean;
  fmtDisplay: (
    amountInBase: number,
    options?: { signed?: boolean; compact?: boolean }
  ) => string;
  fmtEquivalentInDisplay: (amount: number, currency: string) => string;
  onOpenPrefs: () => void;
  onNavigateTab: (tab: "tarjetas" | "estrategia") => void;
  onOpenScanner: () => void;
  onOpenNewDebt: () => void;
  onEditDebt: (debt: FinanceDebtWithMetrics) => void;
  onDeleteDebt: (debt: FinanceDebtWithMetrics) => Promise<void>;
  onOpenDebtPayment: (debt: FinanceDebtWithMetrics, prefillFull: boolean) => void;
  onEditAccount: (acc: FinanceAccountWithCycle) => void;
  onDeleteAccount: (acc: FinanceAccountWithCycle) => Promise<void>;
}) {
  const [filter, setFilter] = useState<DebtFilter>("all");
  const [sort, setSort] = useState<DebtSort>("urgent");
  const [fxBreakdownOpen, setFxBreakdownOpen] = useState(false);

  const urgentCount = useMemo(
    () =>
      activeDebts.filter(
        (d) => d.daysUntilDue !== null && d.daysUntilDue <= 5
      ).length,
    [activeDebts]
  );

  const presentCategories = useMemo(() => {
    const counts = new Map<FinanceDebtCategory, number>();
    for (const d of activeDebts) {
      counts.set(d.category, (counts.get(d.category) ?? 0) + 1);
    }
    return [...counts.entries()];
  }, [activeDebts]);

  const filteredAndSortedDebts = useMemo(() => {
    const base = activeDebts.filter((d) => {
      if (filter === "all") return true;
      if (filter === "urgent") {
        return d.daysUntilDue !== null && d.daysUntilDue <= 5;
      }
      return d.category === filter;
    });

    const list = [...base];
    list.sort((a, b) => {
      if (sort === "balance_desc") {
        return b.remainingInBase - a.remainingInBase;
      }
      if (sort === "snowball_asc") {
        return a.remainingInBase - b.remainingInBase;
      }
      // "urgent": nearest due date first, then highest remaining balance
      const aDue = a.daysUntilDue ?? Number.POSITIVE_INFINITY;
      const bDue = b.daysUntilDue ?? Number.POSITIVE_INFINITY;
      if (aDue !== bDue) return aDue - bDue;
      return b.remainingInBase - a.remainingInBase;
    });
    return list;
  }, [activeDebts, filter, sort]);

  const payoffSummary = useMemo(() => {
    let originalTotal = 0;
    let remainingTotal = 0;
    for (const d of activeDebts) {
      const ratio =
        d.remaining_balance > 0
          ? d.remainingInBase / d.remaining_balance
          : 1;
      originalTotal += d.original_amount * ratio;
      remainingTotal += d.remainingInBase;
    }
    const paidTotal = Math.max(0, originalTotal - remainingTotal);
    const pct =
      originalTotal > 0
        ? Math.min(100, Math.round((paidTotal / originalTotal) * 100))
        : 0;
    return { originalTotal, paidTotal, pct };
  }, [activeDebts]);

  const totalDebt = summary?.totalDebtInBase ?? 0;
  const cardDebt = summary?.totalCardDebtInBase ?? 0;
  const generalDebt = summary?.totalGeneralDebtInBase ?? 0;
  const cardSharePct =
    totalDebt > 0 ? Math.round((cardDebt / totalDebt) * 100) : 0;
  const generalSharePct =
    totalDebt > 0 ? Math.max(0, 100 - cardSharePct) : 0;

  return (
    <div className="space-y-4">
      {/* Consolidated Visual Debt Hero */}
      {summary && totalDebt > 0 && (
        <GlassCard className="border-danger-line/65 space-y-3.5 !p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-muted flex items-center gap-1.5">
                <HandCoins size={14} className="text-danger-text" aria-hidden="true" />
                Deuda total consolidada
              </p>
              <p className="text-2xl sm:text-3xl font-bold text-danger-text tabular-nums tracking-tight mt-0.5">
                {fmtDisplay(totalDebt)}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {payoffSummary.originalTotal > 0 && payoffSummary.pct > 0 && (
                <span className="inline-flex items-center rounded-full border border-success-line bg-success-soft px-2.5 py-1 text-[11px] font-semibold text-success tabular-nums">
                  {payoffSummary.pct}% pagado
                </span>
              )}
              <button
                type="button"
                onClick={() => onNavigateTab("estrategia")}
                className="inline-flex min-h-10 sm:min-h-8 items-center gap-1.5 rounded-xl border border-brand-accent-line bg-brand-accent-soft px-3 text-xs font-semibold text-brand-accent hover:opacity-90 transition cursor-pointer"
              >
                <Compass size={13} aria-hidden="true" />
                <span>Ver Plan IA</span>
              </button>
            </div>
          </div>

          {/* Stacked Proportion Bar: Tarjetas vs. Deudas Generales */}
          <div className="space-y-2 tabular-nums">
            <div
              aria-hidden="true"
              className="h-2.5 w-full rounded-full bg-surface-soft overflow-hidden flex gap-0.5"
            >
              {cardDebt > 0 && (
                <span
                  className="h-full bg-danger-solid rounded-l-full"
                  style={{ width: `${Math.max(4, cardSharePct)}%` }}
                />
              )}
              {generalDebt > 0 && (
                <span
                  className="h-full bg-warning-solid rounded-r-full"
                  style={{ width: `${Math.max(4, generalSharePct)}%` }}
                />
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <button
                type="button"
                onClick={() => onNavigateTab("tarjetas")}
                className="rounded-xl border border-danger-line/60 bg-danger-soft/45 px-3 py-2 text-left hover:border-danger-line transition cursor-pointer"
              >
                <span className="flex items-center justify-between gap-1 text-[11px] text-muted">
                  <span className="inline-flex items-center gap-1.5 font-medium truncate">
                    <span
                      className="h-2 w-2 rounded-full bg-danger-solid shrink-0"
                      aria-hidden="true"
                    />
                    <span className="truncate">Tarjetas ({creditCards.length})</span>
                  </span>
                  <span className="text-[10px] font-semibold text-subtle shrink-0">
                    {cardSharePct}%
                  </span>
                </span>
                <p className="text-sm font-bold text-ink mt-0.5">
                  {fmtDisplay(cardDebt, { compact: true })}
                </p>
              </button>

              <div className="rounded-xl border border-warning-line/60 bg-warning-soft/45 px-3 py-2">
                <span className="flex items-center justify-between gap-1 text-[11px] text-muted">
                  <span className="inline-flex items-center gap-1.5 font-medium truncate">
                    <span
                      className="h-2 w-2 rounded-full bg-warning-solid shrink-0"
                      aria-hidden="true"
                    />
                    <span className="truncate">
                      Generales ({activeDebts.length + legacyLoanAccounts.length})
                    </span>
                  </span>
                  <span className="text-[10px] font-semibold text-subtle shrink-0">
                    {generalSharePct}%
                  </span>
                </span>
                <p className="text-sm font-bold text-ink mt-0.5">
                  {fmtDisplay(generalDebt, { compact: true })}
                </p>
              </div>
            </div>
          </div>

          {/* Footer: Monthly Debt Payments + Collapsible FX Breakdown */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-line text-xs tabular-nums">
            <span className="text-subtle">
              {summary.monthDebtPaymentsInBase > 0 ? (
                <>
                  Abonado este mes:{" "}
                  <strong className="text-success">
                    {fmtDisplay(summary.monthDebtPaymentsInBase, { compact: true })}
                  </strong>
                </>
              ) : (
                <>
                  TC: 1 USD ={" "}
                  <strong className="text-ink">
                    {fxRates.USD ?? 7.75} {baseCur}
                  </strong>
                </>
              )}
            </span>

            <button
              type="button"
              aria-expanded={fxBreakdownOpen}
              onClick={() => setFxBreakdownOpen((v) => !v)}
              className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-muted hover:bg-hover hover:text-ink transition cursor-pointer"
            >
              <span>Desglose por moneda</span>
              {fxBreakdownOpen ? (
                <ChevronUp size={13} aria-hidden="true" />
              ) : (
                <ChevronDown size={13} aria-hidden="true" />
              )}
            </button>
          </div>

          {fxBreakdownOpen && (
            <div className="rounded-xl border border-line bg-surface-soft/45 p-3 space-y-2 text-xs tabular-nums">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-muted">
                  Conversión automática (1 USD = {fxRates.USD ?? 7.75} {baseCur})
                </span>
                <button
                  type="button"
                  onClick={onOpenPrefs}
                  className="text-[11px] font-semibold text-primary-bright hover:underline cursor-pointer"
                >
                  Editar TC
                </button>
              </div>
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
              {(summary.totalCardContadoInBase > 0 ||
                summary.totalCardMinimumInBase > 0) && (
                <p className="text-[11px] text-subtle pt-1 border-t border-line">
                  Tarjetas · Contado ciclo: {fmtDisplay(summary.totalCardContadoInBase)} · Mínimo:{" "}
                  {fmtDisplay(summary.totalCardMinimumInBase)}
                </p>
              )}
            </div>
          )}
        </GlassCard>
      )}

      {/* Header + Action Buttons */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-ink">
            Deudas generales (personas, préstamos y pendientes)
          </h2>
          <p className="text-xs text-subtle">
            Subtotal activas:{" "}
            <strong
              className={`tabular-nums ${
                generalDebt > 0 ? "text-danger-text" : "text-ink"
              }`}
            >
              {summary ? fmtDisplay(generalDebt) : "—"}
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
            onClick={onOpenScanner}
            className="btn-secondary min-h-11 sm:min-h-9 !py-2 !px-3 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Camera size={14} aria-hidden="true" />
            Subir captura
          </button>
          <button
            type="button"
            onClick={onOpenNewDebt}
            className="btn-primary min-h-11 sm:min-h-9 !py-2 !px-3.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus size={14} aria-hidden="true" />
            Nueva deuda
          </button>
        </div>
      </div>

      {/* Category / Urgency Filter Pills + Sort Select */}
      {activeDebts.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            role="group"
            aria-label="Filtrar deudas generales"
            className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5 max-w-full"
          >
            <button
              type="button"
              aria-pressed={filter === "all"}
              onClick={() => setFilter("all")}
              className={`shrink-0 min-h-10 sm:min-h-8 rounded-full border px-3 text-xs font-semibold transition cursor-pointer ${
                filter === "all"
                  ? "border-primary bg-primary text-on-primary"
                  : "border-line bg-surface-raised text-muted hover:border-line-strong hover:text-ink"
              }`}
            >
              Todas ({activeDebts.length})
            </button>

            {urgentCount > 0 && (
              <button
                type="button"
                aria-pressed={filter === "urgent"}
                onClick={() => setFilter("urgent")}
                className={`shrink-0 min-h-10 sm:min-h-8 rounded-full border px-3 text-xs font-semibold transition cursor-pointer ${
                  filter === "urgent"
                    ? "border-danger-solid bg-danger-solid text-on-solid"
                    : "border-danger-line bg-danger-soft text-danger-text hover:border-danger"
                }`}
              >
                Urgentes ({urgentCount})
              </button>
            )}

            {presentCategories.map(([cat, count]) => {
              const active = filter === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilter(cat)}
                  className={`shrink-0 min-h-10 sm:min-h-8 rounded-full border px-3 text-xs font-semibold transition cursor-pointer ${
                    active
                      ? "border-primary bg-primary text-on-primary"
                      : "border-line bg-surface-raised text-muted hover:border-line-strong hover:text-ink"
                  }`}
                >
                  {FINANCE_DEBT_CATEGORY_LABELS[cat].split(" /")[0]} ({count})
                </button>
              );
            })}
          </div>

          <label className="inline-flex items-center gap-1.5 text-xs text-muted shrink-0">
            <ArrowUpDown size={13} aria-hidden="true" />
            <span className="sr-only">Ordenar deudas</span>
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as DebtSort)}
              aria-label="Ordenar deudas generales"
              className="min-h-10 sm:min-h-8 rounded-xl border border-line bg-surface-raised px-2.5 text-xs font-medium text-ink cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <option value="urgent">Orden: Más urgente</option>
              <option value="balance_desc">Orden: Mayor saldo</option>
              <option value="snowball_asc">Orden: Menor saldo (Bola de nieve)</option>
            </select>
          </label>
        </div>
      )}

      {/* Active Debts Grid */}
      {activeDebts.length === 0 && legacyLoanAccounts.length === 0 ? (
        <GlassCard className="text-center py-8 space-y-3">
          <HandCoins size={24} className="mx-auto text-subtle" aria-hidden="true" />
          <div className="space-y-1">
            <p className="text-sm font-medium text-ink">Sin deudas generales activas</p>
            <p className="text-xs text-subtle max-w-md mx-auto">
              Registra lo que le debes a personas, préstamos personales o facturas atrasadas. Cada abono se descuenta de tu capital actual.
            </p>
          </div>
          <div>
            <button
              type="button"
              onClick={onOpenNewDebt}
              className="btn-primary min-h-11 sm:min-h-9 px-4 text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus size={14} aria-hidden="true" />
              Registrar deuda
            </button>
          </div>
        </GlassCard>
      ) : filteredAndSortedDebts.length === 0 && activeDebts.length > 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-surface-soft/35 p-6 text-center space-y-2">
          <p className="text-xs font-medium text-ink">
            No hay deudas en este filtro.
          </p>
          <button
            type="button"
            onClick={() => setFilter("all")}
            className="btn-secondary min-h-10 sm:min-h-8 !py-1.5 !px-3 text-xs cursor-pointer"
          >
            Ver todas las deudas
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {filteredAndSortedDebts.map((debt) => {
            const isOverdueOrSoon =
              debt.daysUntilDue !== null && debt.daysUntilDue <= 2;
            const isWarningSoon =
              debt.daysUntilDue !== null &&
              debt.daysUntilDue > 2 &&
              debt.daysUntilDue <= 5;
            const { Icon: CatIcon, badgeCls } = getDebtCategoryMeta(debt.category);

            const cardTone = isOverdueOrSoon
              ? "border-danger-line bg-danger-soft/30"
              : isWarningSoon
                ? "border-warning-line/85"
                : "";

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
              <GlassCard key={debt.id} className={`space-y-3 ${cardTone}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span
                      aria-hidden="true"
                      className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${badgeCls}`}
                    >
                      <CatIcon size={16} />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="text-sm font-semibold text-ink truncate">
                          {debt.creditor}
                        </h3>
                        <span className="rounded-full border border-line bg-surface-soft px-2 py-0.5 text-[10px] text-muted">
                          {FINANCE_DEBT_CATEGORY_LABELS[debt.category]}
                        </span>
                      </div>
                      <p className="text-xs text-subtle truncate mt-0.5">
                        {debt.title}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onEditDebt(debt)}
                      aria-label={`Editar deuda ${debt.creditor}`}
                      className="inline-flex min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-ink transition cursor-pointer"
                    >
                      <Pencil size={14} aria-hidden="true" />
                    </button>
                    <ConfirmDeleteButton
                      disabled={saving}
                      ariaLabel={`Eliminar deuda ${debt.creditor}`}
                      onConfirm={() => onDeleteDebt(debt)}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-xl border border-line bg-surface-raised/80 px-3 py-2">
                    <div className="flex items-center justify-between gap-1">
                      <p className="text-[10px] font-medium text-subtle">
                        Saldo pendiente
                      </p>
                      <span className="rounded border border-line bg-surface-soft px-1.5 py-0.5 text-[10px] font-mono font-semibold text-muted">
                        {debt.currency}
                      </span>
                    </div>
                    <p
                      className={`text-base font-bold tabular-nums mt-0.5 ${
                        debt.remaining_balance > 0 ? "text-danger-text" : "text-ink"
                      }`}
                    >
                      {formatMoney(debt.remaining_balance, debt.currency)}
                    </p>
                    {debt.currency !== displayCur && (
                      <p className="text-[10px] text-subtle tabular-nums">
                        ≈ {fmtEquivalentInDisplay(debt.remaining_balance, debt.currency)}
                      </p>
                    )}
                  </div>

                  <div className="rounded-xl border border-line bg-surface-raised/80 px-3 py-2">
                    <p className="text-[10px] font-medium text-subtle">
                      Vencimiento
                    </p>
                    <span
                      className={`mt-1 inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${dueTone}`}
                    >
                      {dueLabel}
                    </span>
                    {debt.due_date && (
                      <p className="text-[11px] text-subtle mt-1 inline-flex items-center gap-1 tabular-nums">
                        <CalendarClock size={11} aria-hidden="true" />
                        {formatShortDateEs(debt.due_date)}
                      </p>
                    )}
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-subtle tabular-nums">
                    <span>
                      Pagado:{" "}
                      <strong className="text-success">
                        {formatMoney(debt.paidAmount, debt.currency)} ({debt.progressPct}%)
                      </strong>
                    </span>
                    <span>
                      Original: {formatMoney(debt.original_amount, debt.currency)}
                    </span>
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
                      ? `Cuota: ${formatMoney(debt.monthly_payment, debt.currency)}`
                      : "Abonos flexibles"}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => onOpenDebtPayment(debt, false)}
                      className="btn-primary min-h-11 sm:min-h-9 !py-1.5 !px-3.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <HandCoins size={13} aria-hidden="true" />
                      Abonar
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => onOpenDebtPayment(debt, true)}
                      className="inline-flex min-h-11 sm:min-h-9 items-center gap-1 rounded-xl border border-success-line bg-success-soft px-3 py-1.5 text-xs font-semibold text-success hover:opacity-90 transition cursor-pointer"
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

      {/* Legacy Loan Accounts */}
      {legacyLoanAccounts.length > 0 && (
        <GlassCard className="space-y-3">
          <h3 className="text-xs font-semibold text-muted flex items-center gap-1.5">
            <CreditCard size={13} aria-hidden="true" />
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
                    onClick={() => onEditAccount(acc)}
                    aria-label="Editar préstamo"
                    className="inline-flex min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-ink transition cursor-pointer"
                  >
                    <Pencil size={14} aria-hidden="true" />
                  </button>
                  <ConfirmDeleteButton
                    disabled={saving}
                    ariaLabel="Eliminar préstamo"
                    onConfirm={() => onDeleteAccount(acc)}
                  />
                </div>
              </div>
            ))}
          </div>
        </GlassCard>
      )}

      {/* Settled Debts Archive */}
      {settledDebts.length > 0 && (
        <GlassCard className="space-y-2.5">
          <h3 className="text-xs font-semibold text-success flex items-center gap-1.5">
            <Check size={13} aria-hidden="true" />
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
                  onConfirm={() => onDeleteDebt(debt)}
                />
              </div>
            ))}
          </div>
        </GlassCard>
      )}
    </div>
  );
}
