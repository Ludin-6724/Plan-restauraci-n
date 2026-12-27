"use client";

import { useState } from "react";
import { Calendar, ChevronDown, Pencil, Trash2 } from "lucide-react";
import { GlassCard } from "@/components/ui/Glass";
import {
  FINANCE_ASSET_TYPE_LABELS,
  formatMoney,
  type FinanceInvestmentWithMetrics,
} from "../../types";

export type QuickInvestmentMode =
  | "contribute"
  | "withdraw"
  | "record_yield"
  | "record_loss"
  | "record_expense"
  | "update_value";

interface InvestmentCardProps {
  investment: FinanceInvestmentWithMetrics;
  displayCurrency: string;
  fmtDisplay: (amountInBase: number, opts?: { signed?: boolean }) => string;
  saving: boolean;
  onEdit: (inv: FinanceInvestmentWithMetrics) => void;
  onDelete: (inv: FinanceInvestmentWithMetrics) => Promise<void> | void;
  onQuickAction: (
    inv: FinanceInvestmentWithMetrics,
    mode: QuickInvestmentMode
  ) => void;
}

export function InvestmentCard({
  investment: inv,
  displayCurrency,
  fmtDisplay,
  saving,
  onEdit,
  onDelete,
  onQuickAction,
}: InvestmentCardProps) {
  const [historyOpen, setHistoryOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const showDisplayEq =
    inv.currency.toUpperCase() !== displayCurrency.toUpperCase();

  const hasExpectedMonthly =
    typeof inv.expected_monthly_yield === "number" &&
    inv.expected_monthly_yield > 0;
  const hasRealAvg = inv.activeMonthsCount > 0;
  const showPaybackBar =
    inv.invested_capital > 0 &&
    (inv.isProductive || inv.operatingCashflowNet > 0 || hasExpectedMonthly);

  const maxAbsMonthNet = Math.max(
    1,
    ...inv.monthlyHistory.map((p) =>
      Math.max(Math.abs(p.netCashflow), p.grossYield, p.expensesAndLosses)
    )
  );
  const hasAnyHistoryFlow = inv.monthlyHistory.some(
    (p) => p.grossYield > 0 || p.expensesAndLosses > 0
  );

  const monthHasActivity =
    inv.monthGrossYield > 0 || inv.monthExpensesAndLosses > 0;

  return (
    <GlassCard className="space-y-3">
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <h3 className="text-sm font-semibold text-ink truncate">
              {inv.name}
            </h3>
            {inv.ticker && (
              <span className="rounded bg-surface-soft px-1.5 py-0.5 font-mono text-[10px] font-semibold text-primary-bright">
                {inv.ticker}
              </span>
            )}
            {inv.yield_payout_day && (
              <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-soft px-2 py-0.5 text-[10px] font-medium text-muted tabular-nums">
                <Calendar size={10} aria-hidden="true" />
                Día {inv.yield_payout_day}
              </span>
            )}
          </div>
          <p className="text-[11px] text-subtle">
            {FINANCE_ASSET_TYPE_LABELS[inv.asset_type]}
            {inv.platform ? ` · ${inv.platform}` : ""} · {inv.currency}
          </p>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onEdit(inv)}
            aria-label={`Editar ${inv.name}`}
            className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-ink transition cursor-pointer"
          >
            <Pencil size={14} aria-hidden="true" />
          </button>

          {confirmDelete ? (
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setConfirmDelete(false);
                  void onDelete(inv);
                }}
                className="min-h-8 rounded-lg border border-danger-line bg-danger-soft px-2 text-[11px] font-semibold text-danger-text cursor-pointer disabled:opacity-50"
              >
                Borrar
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="min-h-8 rounded-lg border border-line bg-surface-soft px-2 text-[11px] text-muted cursor-pointer"
              >
                No
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={saving}
              onClick={() => setConfirmDelete(true)}
              aria-label={`Eliminar ${inv.name}`}
              className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg text-muted hover:bg-danger-soft/50 hover:text-danger-text transition cursor-pointer disabled:opacity-50"
            >
              <Trash2 size={14} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Primary Monthly Cashflow Band (Answers: "¿Cuánto me deja al mes?") */}
      <div className="grid grid-cols-2 gap-2 rounded-xl border border-line bg-surface-soft/55 p-2.5 text-xs tabular-nums">
        <div className="space-y-0.5">
          <p className="text-[10px] font-medium text-muted">Te dejó este mes</p>
          <p
            className={`text-sm font-bold ${
              !monthHasActivity
                ? "text-muted"
                : inv.monthNetCashflow >= 0
                  ? "text-success"
                  : "text-danger-text"
            }`}
          >
            {monthHasActivity
              ? formatMoney(inv.monthNetCashflow, inv.currency, { signed: true })
              : formatMoney(0, inv.currency)}
          </p>
          <p className="text-[10px] text-subtle leading-snug">
            {monthHasActivity ? (
              inv.monthExpensesAndLosses > 0 ? (
                <>
                  +{formatMoney(inv.monthGrossYield, inv.currency)} −{" "}
                  {formatMoney(inv.monthExpensesAndLosses, inv.currency)} op.
                </>
              ) : inv.monthPaidToAccounts > 0 ? (
                <>Entregado a tus cuentas</>
              ) : (
                <>Registrado en utilidad</>
              )
            ) : (
              "Sin flujo registrado aún"
            )}
          </p>
        </div>

        <div className="space-y-0.5 border-l border-line pl-2.5">
          <p className="text-[10px] font-medium text-muted">
            {hasRealAvg ? "Promedio mensual" : "Esperado mensual"}
          </p>
          <p className="text-sm font-bold text-ink">
            {hasRealAvg
              ? `${formatMoney(inv.avgMonthlyNet, inv.currency, { signed: inv.avgMonthlyNet < 0 })}/mes`
              : hasExpectedMonthly
                ? `${formatMoney(inv.expected_monthly_yield!, inv.currency)}/mes`
                : "Sin historial"}
          </p>
          <p className="text-[10px] text-subtle leading-snug">
            {hasRealAvg && hasExpectedMonthly ? (
              <>
                Meta: {formatMoney(inv.expected_monthly_yield!, inv.currency)}/mes
              </>
            ) : inv.monthlyYieldOnCostPct !== null ? (
              <>
                Rendimiento: {inv.monthlyYieldOnCostPct}%/mes sobre capital
              </>
            ) : hasRealAvg ? (
              <>
                Promedio de {inv.activeMonthsCount}{" "}
                {inv.activeMonthsCount === 1 ? "mes" : "meses"}
              </>
            ) : (
              "Edita para fijar meta mensual"
            )}
          </p>
        </div>
      </div>

      {/* Capital vs. Generated Cumulative Strip */}
      <div className="grid grid-cols-3 gap-2 text-xs tabular-nums">
        <div className="rounded-xl border border-line bg-surface-soft/35 px-2.5 py-2">
          <p className="text-[10px] text-subtle">Invertido</p>
          <p className="font-semibold text-ink mt-0.5">
            {formatMoney(inv.invested_capital, inv.currency)}
          </p>
          {showDisplayEq && (
            <p className="text-[10px] text-subtle mt-0.5">
              ≈ {fmtDisplay(inv.investedCapitalInBase)}
            </p>
          )}
        </div>

        <div className="rounded-xl border border-line bg-surface-soft/35 px-2.5 py-2">
          <p className="text-[10px] text-subtle">
            {inv.isProductive ? "Valor del activo" : "Valor actual"}
          </p>
          <p className="font-semibold text-ink mt-0.5">
            {formatMoney(inv.current_value, inv.currency)}
          </p>
          {showDisplayEq && (
            <p className="text-[10px] text-subtle mt-0.5">
              ≈ {fmtDisplay(inv.currentValueInBase)}
            </p>
          )}
        </div>

        <div className="rounded-xl border border-line bg-surface-soft/35 px-2.5 py-2">
          <p className="text-[10px] text-subtle">
            {inv.isProductive ? "Generado neto" : "Retorno total"}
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
          </p>
          {showDisplayEq ? (
            <p className="text-[10px] text-subtle mt-0.5">
              ≈{" "}
              {fmtDisplay(
                inv.isProductive
                  ? inv.operatingCashflowNetInBase
                  : inv.totalReturnInBase,
                { signed: true }
              )}
            </p>
          ) : !inv.isProductive && inv.roiPct !== null ? (
            <p className="text-[10px] text-subtle mt-0.5">
              ROI {inv.roiPct >= 0 ? "+" : ""}
              {inv.roiPct}%
            </p>
          ) : null}
        </div>
      </div>

      {/* Capital Recovery (Payback) Progress */}
      {showPaybackBar && (
        <div className="rounded-xl border border-line bg-surface-soft/30 px-3 py-2 space-y-1.5 text-[11px] tabular-nums">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-muted">
              {inv.paybackPct !== null && inv.paybackPct >= 100 ? (
                <strong className="text-success">
                  Capital 100% recuperado ({inv.paybackPct}%)
                </strong>
              ) : (
                <>
                  Recuperado:{" "}
                  <strong className="text-primary-bright">
                    {Math.max(0, inv.paybackPct ?? 0)}%
                  </strong>{" "}
                  · Faltan{" "}
                  <strong className="text-ink">
                    {formatMoney(inv.remainingToPayback, inv.currency)}
                  </strong>
                </>
              )}
            </span>
            {inv.estimatedPaybackMonths !== null && inv.estimatedPaybackMonths > 0 && (
              <span className="text-[10px] font-medium text-subtle">
                ~{inv.estimatedPaybackMonths}{" "}
                {inv.estimatedPaybackMonths === 1 ? "mes" : "meses"} al ritmo actual
              </span>
            )}
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-raised">
            <div
              className="h-full rounded-full bg-primary transition-[width] duration-300"
              style={{
                width: `${Math.max(0, Math.min(100, inv.paybackPct ?? 0))}%`,
              }}
            />
          </div>
          {inv.isProductive && (
            <p className="text-[10px] text-subtle">
              Acumulado: +
              {formatMoney(inv.realized_gains + inv.dividends_received, inv.currency)}{" "}
              ingresos · −{formatMoney(inv.operating_expenses, inv.currency)} gastos
              operativos
            </p>
          )}
        </div>
      )}

      {/* Expandable 6-Month History Per Investment */}
      {inv.monthlyHistory.length > 0 && (
        <div className="border-t border-line/70 pt-2">
          <button
            type="button"
            aria-expanded={historyOpen}
            onClick={() => setHistoryOpen((v) => !v)}
            className="inline-flex min-h-8 items-center gap-1.5 text-[11px] font-medium text-muted hover:text-ink transition cursor-pointer"
          >
            <ChevronDown
              size={13}
              className={`transition-transform ${historyOpen ? "rotate-180" : ""}`}
              aria-hidden="true"
            />
            <span>Desglose mensual (últimos 6 meses)</span>
          </button>

          {historyOpen && (
            <div className="mt-2 space-y-1.5 text-[11px] tabular-nums">
              {!hasAnyHistoryFlow ? (
                <p className="text-[11px] text-subtle py-1">
                  Todavía no hay ingresos ni gastos operativos registrados en los últimos
                  6 meses para esta inversión.
                </p>
              ) : (
                inv.monthlyHistory.map((pt) => {
                  const pct = Math.round(
                    (Math.abs(pt.netCashflow) / maxAbsMonthNet) * 100
                  );
                  const isPos = pt.netCashflow >= 0;
                  const hasPtFlow = pt.grossYield > 0 || pt.expensesAndLosses > 0;
                  return (
                    <div
                      key={pt.month}
                      className="grid grid-cols-[44px_1fr_auto] items-center gap-2"
                    >
                      <span className="font-medium text-muted">{pt.label}</span>
                      <div className="h-2 overflow-hidden rounded-full bg-surface-raised">
                        {hasPtFlow && (
                          <div
                            className={`h-full rounded-full ${
                              isPos ? "bg-success" : "bg-danger-text"
                            }`}
                            style={{ width: `${Math.max(6, pct)}%` }}
                          />
                        )}
                      </div>
                      <span
                        className={`font-semibold text-right min-w-[78px] ${
                          !hasPtFlow
                            ? "text-subtle font-normal"
                            : isPos
                              ? "text-success"
                              : "text-danger-text"
                        }`}
                      >
                        {hasPtFlow
                          ? formatMoney(pt.netCashflow, inv.currency, { signed: true })
                          : "—"}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      )}

      {/* Action Buttons */}
      <div className="flex flex-wrap gap-1.5 pt-1 border-t border-line">
        <button
          type="button"
          onClick={() => onQuickAction(inv, "record_yield")}
          className="min-h-10 sm:min-h-9 rounded-lg border border-success-line bg-success-soft px-2.5 py-1 text-[11px] font-semibold text-success cursor-pointer"
        >
          {inv.isProductive ? "+ Ingreso" : "+ Ganancia"}
        </button>

        {inv.isProductive ? (
          <button
            type="button"
            onClick={() => onQuickAction(inv, "record_expense")}
            className="min-h-10 sm:min-h-9 rounded-lg border border-danger-line bg-danger-soft px-2.5 py-1 text-[11px] font-semibold text-danger-text cursor-pointer"
          >
            − Gasto op.
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onQuickAction(inv, "record_loss")}
            className="min-h-10 sm:min-h-9 rounded-lg border border-danger-line bg-danger-soft px-2.5 py-1 text-[11px] font-semibold text-danger-text cursor-pointer"
          >
            − Pérdida
          </button>
        )}

        <button
          type="button"
          onClick={() => onQuickAction(inv, "contribute")}
          className="min-h-10 sm:min-h-9 rounded-lg border border-line bg-surface-soft px-2.5 py-1 text-[11px] font-medium text-ink hover:border-primary/50 cursor-pointer"
        >
          + Aporte
        </button>

        <button
          type="button"
          onClick={() => onQuickAction(inv, "withdraw")}
          className="min-h-10 sm:min-h-9 rounded-lg border border-line bg-surface-soft px-2.5 py-1 text-[11px] font-medium text-ink hover:border-primary/50 cursor-pointer"
        >
          {inv.isProductive ? "− Retiro / Venta" : "− Retiro"}
        </button>

        <button
          type="button"
          onClick={() => onQuickAction(inv, "update_value")}
          className="min-h-10 sm:min-h-9 rounded-lg border border-line bg-surface-soft px-2.5 py-1 text-[11px] font-medium text-muted hover:text-ink cursor-pointer"
        >
          Valor actual
        </button>
      </div>
    </GlassCard>
  );
}
