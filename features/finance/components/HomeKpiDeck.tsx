"use client";

import { useState } from "react";
import {
  ArrowLeftRight,
  Briefcase,
  ChevronRight,
  HandCoins,
  Info,
  Receipt,
  Scale,
  TrendingUp,
  Wallet,
} from "lucide-react";
import type {
  FinanceAccountWithCycle,
  FinanceOverviewPayload,
} from "../types";
import { CapitalQuickAccountsStrip } from "./CapitalQuickAccountsStrip";

export interface HomeKpiDeckProps {
  summary: FinanceOverviewPayload["summary"] | null;
  loading: boolean;
  monthLabel: string;
  liquidAccounts: FinanceAccountWithCycle[];
  activeReceivablesCount: number;
  tradingOpenPremiumInBase: number;
  fmtDisplay: (
    amountInBase: number,
    options?: { signed?: boolean; compact?: boolean }
  ) => string;
  onSelectAccount: (accountId: string) => void;
  onOpenNewAccount: () => void;
  onNavigateTab: (
    tab: "tarjetas" | "deudas" | "cobrar" | "movimientos" | "inversiones"
  ) => void;
}

export function HomeKpiDeck({
  summary,
  loading,
  monthLabel,
  liquidAccounts,
  activeReceivablesCount,
  tradingOpenPremiumInBase,
  fmtDisplay,
  onSelectAccount,
  onOpenNewAccount,
  onNavigateTab,
}: HomeKpiDeckProps) {
  const [showLibreInfo, setShowLibreInfo] = useState(false);

  const flowPositive = (summary?.monthNetCashflowInBase ?? 0) >= 0;
  const hasDebt = (summary?.totalDebtInBase ?? 0) > 0;

  return (
    <div className="space-y-2.5">
      {/* Row 1: Primary Executive Cards (Capital actual + Flujo del mes) */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {/* Hero Card 1: Capital actual */}
        <div
          data-tour="liquidity-card"
          data-account-color="teal"
          className="home-kpi-surface rounded-2xl border p-4 h-full flex flex-col justify-between gap-2"
        >
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-ink flex items-center gap-2 min-w-0">
                <span
                  aria-hidden="true"
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border acct-badge"
                >
                  <Wallet size={14} />
                </span>
                <span className="truncate">Capital actual</span>
              </p>

              {summary && liquidAccounts.length > 0 && (
                <button
                  type="button"
                  aria-expanded={showLibreInfo}
                  aria-controls="libre-30d-info"
                  onClick={() => setShowLibreInfo((v) => !v)}
                  title="Capital disponible menos tarjetas, deudas y gastos fijos que vencen en los próximos 30 días"
                  className={`inline-flex min-h-10 sm:min-h-8 items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] sm:text-[10px] font-semibold tabular-nums transition cursor-pointer shrink-0 ${
                    summary.projectedFreeLiquidityInBase < 0
                      ? "border-danger-line bg-danger-soft text-danger-text"
                      : "border-success-line bg-success-soft text-success"
                  }`}
                >
                  <span>
                    Libre 30d:{" "}
                    {fmtDisplay(summary.projectedFreeLiquidityInBase, {
                      compact: true,
                    })}
                  </span>
                  <Info size={11} aria-hidden="true" />
                </button>
              )}
            </div>

            {showLibreInfo && summary && liquidAccounts.length > 0 && (
              <p
                id="libre-30d-info"
                className="rounded-xl border border-line bg-surface-raised/90 px-2.5 py-1.5 text-[11px] text-muted leading-snug"
              >
                Capital disponible menos tarjetas, deudas y gastos fijos que
                vencen en los próximos 30 días.
              </p>
            )}

            {loading && !summary ? (
              <div className="space-y-2 pt-1">
                <div className="h-8 w-36 rounded-lg bg-surface-soft animate-pulse" />
                <div className="h-3 w-44 rounded bg-surface-soft animate-pulse" />
              </div>
            ) : (
              <>
                <p
                  className={`text-2xl sm:text-3xl font-bold tabular-nums tracking-tight ${
                    (summary?.liquidAssetsInBase ?? 0) > 0
                      ? "text-success"
                      : (summary?.liquidAssetsInBase ?? 0) < 0
                        ? "text-danger-text"
                        : "text-ink"
                  }`}
                >
                  {summary
                    ? fmtDisplay(summary.liquidAssetsInBase)
                    : fmtDisplay(0)}
                </p>

                <CapitalQuickAccountsStrip
                  liquidAccounts={liquidAccounts}
                  onSelectAccount={onSelectAccount}
                  onViewAll={() => onNavigateTab("tarjetas")}
                  onAddFirstAccount={onOpenNewAccount}
                />
              </>
            )}
          </div>

          {!(loading && !summary) && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => onNavigateTab("cobrar")}
                className={
                  summary && (summary.totalReceivablesInBase ?? 0) > 0
                    ? "inline-flex min-h-10 sm:min-h-8 items-center gap-1.5 rounded-full border border-success-line bg-success-soft/80 px-3 py-0.5 text-[11px] font-semibold text-success tabular-nums hover:border-success transition cursor-pointer"
                    : "inline-flex min-h-10 sm:min-h-8 items-center gap-1 text-xs font-medium text-muted hover:text-success hover:underline cursor-pointer"
                }
              >
                <Briefcase size={11} aria-hidden="true" />
                {summary && (summary.totalReceivablesInBase ?? 0) > 0
                  ? `Por cobrar: ${fmtDisplay(summary.totalReceivablesInBase ?? 0, { compact: true })} (${activeReceivablesCount})`
                  : "Por cobrar →"}
              </button>

              {liquidAccounts.length > 0 && (
                <button
                  type="button"
                  onClick={() => onNavigateTab("tarjetas")}
                  className="inline-flex min-h-10 sm:min-h-8 items-center gap-0.5 text-[11px] font-semibold home-kpi-accent-text hover:underline cursor-pointer tabular-nums"
                >
                  <span>
                    {liquidAccounts.length}{" "}
                    {liquidAccounts.length === 1 ? "cuenta" : "cuentas"}
                  </span>
                  <ChevronRight size={12} aria-hidden="true" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Hero Card 2: Flujo del mes */}
        <div
          data-account-color={flowPositive ? "emerald" : "crimson"}
          className="home-kpi-surface rounded-2xl border p-4 h-full flex flex-col justify-between gap-2"
        >
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-ink flex items-center gap-2 min-w-0">
                <span
                  aria-hidden="true"
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border acct-badge"
                >
                  <ArrowLeftRight size={14} />
                </span>
                <span className="truncate">Flujo de {monthLabel}</span>
              </p>

              {summary && summary.monthDebtPaymentsInBase > 0 && (
                <span className="rounded-full border border-line bg-surface-raised/85 px-2.5 py-0.5 text-[10.5px] font-semibold text-muted tabular-nums shrink-0">
                  Abonos −
                  {fmtDisplay(summary.monthDebtPaymentsInBase, {
                    compact: true,
                  })}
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
                    flowPositive ? "text-success" : "text-danger-text"
                  }`}
                >
                  {summary
                    ? fmtDisplay(summary.monthNetCashflowInBase, {
                        signed: true,
                      })
                    : fmtDisplay(0)}
                </p>

                {summary && (
                  <>
                    {(summary.monthIncomeInBase > 0 ||
                      summary.monthExpenseInBase > 0) &&
                      (() => {
                        const totalFlow =
                          summary.monthIncomeInBase +
                          summary.monthExpenseInBase;
                        const incPct = Math.round(
                          (summary.monthIncomeInBase / totalFlow) * 100
                        );
                        const expPct = Math.max(0, 100 - incPct);
                        return (
                          <div
                            aria-hidden="true"
                            className="h-2 w-full rounded-full bg-surface-raised/90 overflow-hidden flex gap-0.5 mt-1"
                          >
                            {summary.monthIncomeInBase > 0 && (
                              <span
                                className="h-full bg-success rounded-l-full"
                                style={{ width: `${Math.max(4, incPct)}%` }}
                              />
                            )}
                            {summary.monthExpenseInBase > 0 && (
                              <span
                                className="h-full bg-danger-solid rounded-r-full"
                                style={{ width: `${Math.max(4, expPct)}%` }}
                              />
                            )}
                          </div>
                        );
                      })()}

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] tabular-nums pt-0.5">
                      <span className="text-success font-semibold">
                        +
                        {fmtDisplay(summary.monthIncomeInBase, {
                          compact: true,
                        })}{" "}
                        ingresos
                      </span>
                      <span
                        className={
                          summary.monthExpenseInBase > 0
                            ? "text-danger-text font-medium"
                            : "text-muted"
                        }
                      >
                        −
                        {fmtDisplay(summary.monthExpenseInBase, {
                          compact: true,
                        })}{" "}
                        gastos
                      </span>
                    </div>
                  </>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Row 2: Secondary 2x2 / 4-col Semantic KPI Grid */}
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        {/* Deudas totales */}
        <button
          type="button"
          onClick={() => onNavigateTab("deudas")}
          data-account-color={hasDebt ? "crimson" : "emerald"}
          className="home-kpi-surface home-kpi-interactive text-left rounded-2xl border p-3.5 h-full space-y-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary group cursor-pointer"
        >
          <div className="flex items-center justify-between gap-1.5">
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <span
                aria-hidden="true"
                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border acct-badge"
              >
                <HandCoins size={12} />
              </span>
              <span className="text-xs font-semibold text-muted truncate">
                Deudas totales
              </span>
            </span>
            <ChevronRight
              size={13}
              className="text-subtle shrink-0 transition-transform group-hover:translate-x-0.5 group-hover:text-ink"
              aria-hidden="true"
            />
          </div>

          {loading && !summary ? (
            <div className="h-6 w-24 rounded bg-surface-soft animate-pulse mt-1" />
          ) : (
            <>
              <p
                className={`text-base sm:text-lg font-bold tabular-nums ${
                  hasDebt ? "text-danger-text" : "text-ink"
                }`}
              >
                {summary ? fmtDisplay(summary.totalDebtInBase) : fmtDisplay(0)}
              </p>
              {summary && (
                <p className="text-[11px] text-subtle tabular-nums truncate">
                  Tarj.{" "}
                  {fmtDisplay(summary.totalCardDebtInBase, { compact: true })} ·
                  Gen.{" "}
                  {fmtDisplay(summary.totalGeneralDebtInBase, {
                    compact: true,
                  })}
                </p>
              )}
            </>
          )}
        </button>

        {/* Gastos del mes */}
        <button
          type="button"
          onClick={() => onNavigateTab("movimientos")}
          data-account-color="amber"
          className="home-kpi-surface home-kpi-interactive text-left rounded-2xl border p-3.5 h-full space-y-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary group cursor-pointer"
        >
          <div className="flex items-center justify-between gap-1.5">
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <span
                aria-hidden="true"
                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border acct-badge"
              >
                <Receipt size={12} />
              </span>
              <span className="text-xs font-semibold text-muted truncate">
                Gastos del mes
              </span>
            </span>
            <ChevronRight
              size={13}
              className="text-subtle shrink-0 transition-transform group-hover:translate-x-0.5 group-hover:text-ink"
              aria-hidden="true"
            />
          </div>

          {loading && !summary ? (
            <div className="h-6 w-24 rounded bg-surface-soft animate-pulse mt-1" />
          ) : (
            <>
              <p
                className={`text-base sm:text-lg font-bold tabular-nums ${
                  (summary?.monthExpenseInBase ?? 0) > 0
                    ? "text-danger-text"
                    : "text-ink"
                }`}
              >
                {summary
                  ? fmtDisplay(summary.monthExpenseInBase)
                  : fmtDisplay(0)}
              </p>
              {summary && (
                <p className="text-[11px] text-subtle tabular-nums truncate">
                  Fijos/mes:{" "}
                  {fmtDisplay(summary.monthlyRecurringExpensesInBase, {
                    compact: true,
                  })}
                </p>
              )}
            </>
          )}
        </button>

        {/* Inversiones */}
        <button
          type="button"
          onClick={() => onNavigateTab("inversiones")}
          data-account-color="ocean"
          className="home-kpi-surface home-kpi-interactive text-left rounded-2xl border p-3.5 h-full space-y-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary group cursor-pointer"
        >
          <div className="flex items-center justify-between gap-1.5">
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <span
                aria-hidden="true"
                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border acct-badge"
              >
                <TrendingUp size={12} />
              </span>
              <span className="text-xs font-semibold text-muted truncate">
                Inversiones
              </span>
            </span>
            <ChevronRight
              size={13}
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
                        tradingOpenPremiumInBase
                    )
                  : fmtDisplay(0)}
              </p>
              {summary && (
                <p className="text-[11px] text-subtle tabular-nums truncate">
                  Retorno:{" "}
                  <span
                    className={
                      summary.totalInvestmentsReturnInBase > 0
                        ? "text-success font-medium"
                        : summary.totalInvestmentsReturnInBase < 0
                          ? "text-danger-text font-medium"
                          : ""
                    }
                  >
                    {fmtDisplay(summary.totalInvestmentsReturnInBase, {
                      signed: true,
                      compact: true,
                    })}
                  </span>
                </p>
              )}
            </>
          )}
        </button>

        {/* Patrimonio neto */}
        <div
          data-account-color="slate"
          className="home-kpi-surface rounded-2xl border p-3.5 h-full space-y-1.5"
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              aria-hidden="true"
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border acct-badge"
            >
              <Scale size={12} />
            </span>
            <p className="text-xs font-semibold text-muted truncate">
              Patrimonio neto
            </p>
          </div>

          {loading && !summary ? (
            <div className="h-6 w-24 rounded bg-surface-soft animate-pulse mt-1" />
          ) : (
            <>
              <p
                className={`text-base sm:text-lg font-bold tabular-nums ${
                  (summary?.netWorthInBase ?? 0) > 0
                    ? "text-success"
                    : (summary?.netWorthInBase ?? 0) < 0
                      ? "text-danger-text"
                      : "text-ink"
                }`}
              >
                {summary ? fmtDisplay(summary.netWorthInBase) : fmtDisplay(0)}
              </p>
              <p className="text-[10.5px] text-subtle truncate">
                Capital + Inv. − Deudas
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
