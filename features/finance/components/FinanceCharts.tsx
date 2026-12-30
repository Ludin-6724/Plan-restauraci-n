"use client";

import { useMemo, useState } from "react";
import { ArrowRight, BarChart3, PieChart, Scale } from "lucide-react";
import { GlassCard } from "@/components/ui/Glass";
import {
  formatMoney,
  type FinanceCategoryAggregate,
  type FinanceMonthlyCashflowPoint,
  type FinanceOverviewPayload,
} from "../types";
import { buildBalanceComposition } from "../engine/finance-charts";
import { computeUpcomingObligationsWindows } from "../engine/upcoming-obligations-summary";

const DONUT_SLICE_TOKENS = [
  "var(--chart-cat-1)",
  "var(--chart-cat-2)",
  "var(--chart-cat-3)",
  "var(--chart-cat-4)",
  "var(--chart-cat-5)",
  "var(--chart-cat-6)",
  "var(--text-subtle)",
] as const;

type FormatDisplayFn = (
  amountInBase: number,
  options?: { signed?: boolean; compact?: boolean }
) => string;

/**
 * Interactive 6-Month Cashflow Chart (Income vs. Expenses + Net Cashflow line).
 * Uses semantic theme CSS tokens exclusively (zero raw palette colors).
 */
export function MonthlyCashflowChart({
  series,
  activeMonth,
  fmtDisplay,
  onSelectMonth,
  embedded = false,
}: {
  series: FinanceMonthlyCashflowPoint[];
  activeMonth: string;
  fmtDisplay: FormatDisplayFn;
  onSelectMonth: (monthYm: string) => void;
  embedded?: boolean;
}) {
  const [focusedMonth, setFocusedMonth] = useState<string | null>(null);

  const selectedMonth = useMemo(() => {
    if (focusedMonth && series.some((p) => p.month === focusedMonth)) {
      return focusedMonth;
    }
    if (series.some((p) => p.month === activeMonth)) {
      return activeMonth;
    }
    return series[series.length - 1]?.month ?? null;
  }, [focusedMonth, series, activeMonth]);

  const activePoint =
    series.find((p) => p.month === selectedMonth) ?? series[series.length - 1] ?? null;

  const hasAnyData = series.some(
    (p) => p.incomeInBase > 0 || p.expenseInBase > 0 || p.debtPaymentsInBase > 0
  );

  const maxVal = Math.max(
    1,
    ...series.map((p) => Math.max(p.incomeInBase, p.expenseInBase))
  );

  const viewW = 436;
  const viewH = 164;
  const padTop = 14;
  const padBottom = 26;
  const padX = 18;
  const plotH = viewH - padTop - padBottom;
  const slotW = series.length > 0 ? (viewW - padX * 2) / series.length : 60;
  const barW = Math.min(18, Math.max(10, slotW * 0.28));

  const netLinePoints = series
    .map((pt, idx) => {
      const cx = padX + idx * slotW + slotW / 2;
      const ratio = Math.max(0, Math.min(1, (pt.netInBase + maxVal) / (maxVal * 2)));
      const y = padTop + plotH * (1 - ratio);
      return `${cx.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  const content = (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <BarChart3 size={15} className="text-muted shrink-0" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-ink truncate">
            Flujo de los últimos 6 meses
          </h2>
        </div>
        <div
          className="flex flex-wrap items-center gap-3 text-[11px] text-muted"
          aria-label="Leyenda del flujo mensual"
        >
          <span className="inline-flex items-center gap-1.5">
            <span
              className="h-2 w-2 rounded-sm"
              style={{ background: "var(--chart-gain)" }}
              aria-hidden="true"
            />
            Ingresos
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="h-2 w-2 rounded-sm"
              style={{ background: "var(--chart-loss)" }}
              aria-hidden="true"
            />
            Gastos
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="h-0.5 w-3 rounded-full"
              style={{ background: "var(--chart-series-1)" }}
              aria-hidden="true"
            />
            Neto
          </span>
        </div>
      </div>

      {!hasAnyData ? (
        <div className="rounded-xl border border-dashed border-line bg-surface-soft/35 p-5 text-center space-y-1.5">
          <p className="text-xs font-medium text-ink">
            Tu tendencia de 6 meses aparecerá aquí al registrar movimientos.
          </p>
          <p className="text-[11px] text-subtle">
            Cada ingreso y gasto se agrupa automáticamente por mes para comparar tu flujo real.
          </p>
        </div>
      ) : (
        <>
          <div className="w-full overflow-hidden">
            <svg
              viewBox={`0 0 ${viewW} ${viewH}`}
              role="img"
              aria-label="Gráfico de ingresos, gastos y flujo neto de los últimos 6 meses"
              className="w-full h-40 sm:h-44 select-none"
            >
              {/* Horizontal reference grid */}
              {[0.25, 0.5, 0.75, 1].map((step) => {
                const y = padTop + plotH * (1 - step);
                return (
                  <line
                    key={step}
                    x1={padX}
                    x2={viewW - padX}
                    y1={y}
                    y2={y}
                    stroke="var(--chart-grid)"
                    strokeWidth="1"
                    strokeDasharray={step === 0.5 ? "3 3" : "2 4"}
                  />
                );
              })}

              {/* Baseline */}
              <line
                x1={padX}
                x2={viewW - padX}
                y1={padTop + plotH}
                y2={padTop + plotH}
                stroke="var(--chart-grid)"
                strokeWidth="1"
              />

              {/* Grouped monthly bars */}
              {series.map((pt, idx) => {
                const cx = padX + idx * slotW + slotW / 2;
                const incH =
                  pt.incomeInBase > 0
                    ? Math.max(4, (pt.incomeInBase / maxVal) * plotH)
                    : 0;
                const expH =
                  pt.expenseInBase > 0
                    ? Math.max(4, (pt.expenseInBase / maxVal) * plotH)
                    : 0;
                const isSelected = pt.month === selectedMonth;
                const isCurrent = pt.month === activeMonth;

                return (
                  <g
                    key={pt.month}
                    onMouseEnter={() => setFocusedMonth(pt.month)}
                    onClick={() => setFocusedMonth(pt.month)}
                    className="cursor-pointer"
                  >
                    {/* Subtle active column highlight */}
                    {isSelected && (
                      <rect
                        x={cx - slotW * 0.44}
                        y={padTop - 4}
                        width={slotW * 0.88}
                        height={plotH + 8}
                        rx="8"
                        fill="var(--surface-hover)"
                      />
                    )}

                    {/* Income bar */}
                    {incH > 0 && (
                      <rect
                        x={cx - barW - 1.5}
                        y={padTop + plotH - incH}
                        width={barW}
                        height={incH}
                        rx="4"
                        fill="var(--chart-gain)"
                        opacity={isSelected ? 1 : 0.78}
                      />
                    )}

                    {/* Expense bar */}
                    {expH > 0 && (
                      <rect
                        x={cx + 1.5}
                        y={padTop + plotH - expH}
                        width={barW}
                        height={expH}
                        rx="4"
                        fill="var(--chart-loss)"
                        stroke="var(--text)"
                        strokeOpacity="0.28"
                        strokeWidth="1"
                        opacity={isSelected ? 1 : 0.82}
                      />
                    )}

                    {/* Month label */}
                    <text
                      x={cx}
                      y={viewH - 7}
                      textAnchor="middle"
                      fontSize="11"
                      fontWeight={isSelected || isCurrent ? "700" : "500"}
                      fill={isSelected ? "var(--text)" : "var(--chart-axis)"}
                    >
                      {pt.label}
                    </text>
                  </g>
                );
              })}

              {/* Net cashflow polyline */}
              {series.length > 1 && (
                <polyline
                  fill="none"
                  stroke="var(--chart-series-1)"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={netLinePoints}
                  pointerEvents="none"
                />
              )}

              {/* Net cashflow nodes */}
              {series.map((pt, idx) => {
                const cx = padX + idx * slotW + slotW / 2;
                const ratio = Math.max(
                  0,
                  Math.min(1, (pt.netInBase + maxVal) / (maxVal * 2))
                );
                const cy = padTop + plotH * (1 - ratio);
                const isSelected = pt.month === selectedMonth;
                return (
                  <circle
                    key={`node-${pt.month}`}
                    cx={cx}
                    cy={cy}
                    r={isSelected ? 4 : 2.6}
                    fill="var(--chart-series-1)"
                    stroke="var(--surface-1)"
                    strokeWidth="1.5"
                    pointerEvents="none"
                  />
                );
              })}
            </svg>
          </div>

          {/* Interactive month selector & exact numbers bar */}
          {activePoint && (
            <div className="rounded-xl border border-line bg-surface-soft/45 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
              <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
                <span className="font-semibold text-ink">
                  {activePoint.label} {activePoint.month.slice(0, 4)}
                </span>
                <span className="text-success font-semibold">
                  +{fmtDisplay(activePoint.incomeInBase, { compact: true })}
                </span>
                <span className="text-danger-text font-semibold">
                  −{fmtDisplay(activePoint.expenseInBase, { compact: true })}
                </span>
                <span
                  className={`font-semibold ${
                    activePoint.netInBase > 0
                      ? "text-success"
                      : activePoint.netInBase < 0
                        ? "text-danger-text"
                        : "text-ink"
                  }`}
                >
                  Neto {fmtDisplay(activePoint.netInBase, { signed: true, compact: true })}
                </span>
                {activePoint.debtPaymentsInBase > 0 && (
                  <span className="text-subtle text-[11px]">
                    Abonos {fmtDisplay(activePoint.debtPaymentsInBase, { compact: true })}
                  </span>
                )}
              </div>

              {activePoint.month !== activeMonth && (
                <button
                  type="button"
                  onClick={() => onSelectMonth(activePoint.month)}
                  className="inline-flex min-h-11 sm:min-h-9 items-center gap-1 rounded-lg border border-line-strong bg-surface-raised px-3 py-1 text-[11px] font-semibold text-ink hover:bg-hover transition cursor-pointer"
                >
                  Ver mes
                  <ArrowRight size={11} aria-hidden="true" />
                </button>
              )}
            </div>
          )}

          {/* Accessible quick month pills for touchscreens & keyboard (tap again to switch active month) */}
          <div className="grid grid-cols-6 gap-1" role="group" aria-label="Seleccionar mes en la gráfica">
            {series.map((pt) => {
              const isSelected = pt.month === selectedMonth;
              return (
                <button
                  key={`pill-${pt.month}`}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => {
                    if (isSelected && pt.month !== activeMonth) {
                      onSelectMonth(pt.month);
                    } else {
                      setFocusedMonth(pt.month);
                    }
                  }}
                  onDoubleClick={() => {
                    if (pt.month !== activeMonth) onSelectMonth(pt.month);
                  }}
                  className={`min-h-11 sm:min-h-9 rounded-lg border text-[11px] font-medium transition cursor-pointer ${
                    isSelected
                      ? "border-line-strong bg-surface-raised text-ink font-semibold"
                      : "border-line bg-surface-soft/35 text-muted hover:text-ink"
                  }`}
                >
                  {pt.label}
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );

  return embedded ? content : <GlassCard>{content}</GlassCard>;
}

/**
 * Interactive SVG Donut Chart for Monthly Expenses by Category with click-to-filter drilldown.
 */
export function ExpenseCategoryDonut({
  categories,
  totalExpenseInBase,
  monthLabel,
  fmtDisplay,
  onSelectCategory,
  embedded = false,
}: {
  categories: FinanceCategoryAggregate[];
  totalExpenseInBase: number;
  monthLabel: string;
  fmtDisplay: FormatDisplayFn;
  onSelectCategory: (slug: string) => void;
  embedded?: boolean;
}) {
  const [activeSlug, setActiveSlug] = useState<string | null>(null);

  const slices = useMemo(() => {
    const top = categories.slice(0, 6);
    const rest = categories.slice(6);
    const combined: Array<{
      slug: string;
      name: string;
      totalInBase: number;
      sharePct: number;
      txCount: number;
      overBudget: boolean;
      colorVar: string;
      isOtherGroup?: boolean;
    }> = top.map((c, idx) => ({
      slug: c.slug,
      name: c.name,
      totalInBase: c.totalInBase,
      sharePct: c.sharePct,
      txCount: c.txCount,
      overBudget: c.monthlyBudget !== null && c.totalInBase > c.monthlyBudget,
      colorVar: DONUT_SLICE_TOKENS[idx % (DONUT_SLICE_TOKENS.length - 1)]!,
    }));

    if (rest.length > 0) {
      const restTotal = rest.reduce((sum, c) => sum + c.totalInBase, 0);
      const restShare = Math.round(rest.reduce((sum, c) => sum + c.sharePct, 0) * 10) / 10;
      const restCount = rest.reduce((sum, c) => sum + c.txCount, 0);
      combined.push({
        slug: "__other__",
        name: `Otras (${rest.length})`,
        totalInBase: restTotal,
        sharePct: restShare,
        txCount: restCount,
        overBudget: false,
        colorVar: DONUT_SLICE_TOKENS[DONUT_SLICE_TOKENS.length - 1]!,
        isOtherGroup: true,
      });
    }
    return combined;
  }, [categories]);

  const focusedSlice = slices.find((s) => s.slug === activeSlug) ?? null;

  const size = 168;
  const stroke = 18;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;

  const arcSegments = useMemo(() => {
    const total = slices.reduce((sum, s) => sum + Math.max(0, s.totalInBase), 0);
    return slices.reduce<
      Array<(typeof slices)[number] & { dashArray: string; dashOffset: number }>
    >((acc, slice) => {
      const prevOffset = acc.reduce((sum, item) => {
        const frac = total > 0 ? Math.max(0, item.totalInBase) / total : 0;
        return sum + frac * circumference;
      }, 0);
      const fraction = total > 0 ? Math.max(0, slice.totalInBase) / total : 0;
      const dashLen = Math.max(0, fraction * circumference - 2);
      acc.push({
        ...slice,
        dashArray: `${dashLen.toFixed(2)} ${(circumference - dashLen).toFixed(2)}`,
        dashOffset: -prevOffset,
      });
      return acc;
    }, []);
  }, [slices, circumference]);

  const content = (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <PieChart size={15} className="text-muted shrink-0" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-ink truncate">
            Distribución de gastos
          </h2>
        </div>
        <span className="text-xs font-semibold text-muted tabular-nums shrink-0">
          {fmtDisplay(totalExpenseInBase)}
        </span>
      </div>

      {slices.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line bg-surface-soft/35 p-4 text-center space-y-1.5">
          <p className="text-xs font-medium text-ink">
            Aún no hay gastos en {monthLabel}.
          </p>
          <p className="text-[11px] text-subtle">
            Presiona «Dictar» y di: «Gasté Q65 en almuerzo».
          </p>
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row items-center gap-4">
          {/* Interactive SVG Donut */}
          <div className="relative shrink-0" style={{ width: size, height: size }}>
            <svg
              width={size}
              height={size}
              viewBox={`0 0 ${size} ${size}`}
              role="img"
              aria-label={`Distribución de gastos de ${monthLabel}`}
              className="-rotate-90"
            >
              <circle
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke="var(--surface-soft)"
                strokeWidth={stroke}
              />
              {arcSegments.map((seg) => {
                const isFocused = activeSlug === seg.slug;
                const dimmed = activeSlug !== null && !isFocused;
                return (
                  <circle
                    key={seg.slug}
                    cx={size / 2}
                    cy={size / 2}
                    r={radius}
                    fill="none"
                    stroke={seg.colorVar}
                    strokeWidth={isFocused ? stroke + 3 : stroke}
                    strokeDasharray={seg.dashArray}
                    strokeDashoffset={seg.dashOffset}
                    opacity={dimmed ? 0.35 : 1}
                    role="button"
                    tabIndex={0}
                    aria-label={`${seg.name}: ${fmtDisplay(seg.totalInBase)} (${seg.sharePct}%)`}
                    className="cursor-pointer transition-opacity duration-150 focus:outline-none focus-visible:opacity-100"
                    onMouseEnter={() => setActiveSlug(seg.slug)}
                    onMouseLeave={() => setActiveSlug(null)}
                    onFocus={() => setActiveSlug(seg.slug)}
                    onBlur={() => setActiveSlug(null)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setActiveSlug((cur) => (cur === seg.slug ? null : seg.slug));
                      }
                    }}
                    onClick={() =>
                      setActiveSlug((cur) => (cur === seg.slug ? null : seg.slug))
                    }
                  />
                );
              })}
            </svg>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-7 tabular-nums">
              <span className="text-[11px] font-medium text-subtle leading-tight line-clamp-2 max-w-[104px]">
                {focusedSlice ? focusedSlice.name : "Total mes"}
              </span>
              <span className="text-sm font-bold text-ink leading-tight mt-0.5">
                {focusedSlice
                  ? fmtDisplay(focusedSlice.totalInBase, { compact: true })
                  : fmtDisplay(totalExpenseInBase, { compact: true })}
              </span>
              {focusedSlice && (
                <span className="text-[11px] font-semibold text-muted">
                  {focusedSlice.sharePct}%
                </span>
              )}
            </div>
          </div>

          {/* Interactive Legend with Drilldown to Movimientos */}
          <div className="w-full min-w-0 flex-1 space-y-1">
            {slices.map((slice) => {
              const isFocused = activeSlug === slice.slug;
              const inner = (
                <>
                  <span className="flex items-center gap-2 min-w-0">
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ background: slice.colorVar }}
                      aria-hidden="true"
                    />
                    <span className="font-medium text-ink truncate">
                      {slice.name}
                    </span>
                    <span className="text-[10px] text-subtle shrink-0">
                      ({slice.txCount})
                    </span>
                  </span>
                  <span className="tabular-nums font-semibold text-ink shrink-0">
                    {fmtDisplay(slice.totalInBase, { compact: true })}{" "}
                    <span className="text-[10px] font-normal text-subtle">
                      {slice.sharePct}%
                    </span>
                  </span>
                </>
              );

              if (slice.isOtherGroup) {
                return (
                  <div
                    key={slice.slug}
                    onMouseEnter={() => setActiveSlug(slice.slug)}
                    onMouseLeave={() => setActiveSlug(null)}
                    className="w-full min-h-9 rounded-xl border border-transparent px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs text-muted"
                  >
                    {inner}
                  </div>
                );
              }

              return (
                <button
                  key={slice.slug}
                  type="button"
                  onMouseEnter={() => setActiveSlug(slice.slug)}
                  onMouseLeave={() => setActiveSlug(null)}
                  onFocus={() => setActiveSlug(slice.slug)}
                  onBlur={() => setActiveSlug(null)}
                  onClick={() => onSelectCategory(slice.slug)}
                  title={`Ver movimientos de ${slice.name}`}
                  className={`w-full min-h-11 sm:min-h-9 rounded-xl border px-2.5 py-1.5 text-left transition flex items-center justify-between gap-2 text-xs cursor-pointer ${
                    isFocused
                      ? "border-line-strong bg-surface-soft/75"
                      : "border-transparent hover:border-line hover:bg-surface-soft/45"
                  }`}
                >
                  {inner}
                </button>
              );
            })}
            <p className="text-[11px] text-subtle px-2 pt-0.5">
              Toca una categoría para filtrar sus movimientos.
            </p>
          </div>
        </div>
      )}
    </div>
  );

  return embedded ? content : <GlassCard>{content}</GlassCard>;
}

/**
 * Wealth Composition (Assets vs. Debt) + Reconciled 14d/30d Commitment Coverage Bar.
 * Powered by `computeUpcomingObligationsWindows` so numbers match Colibrí to the cent.
 */
export function WealthAndCoverageCard({
  overview,
  isSaasCustomer = false,
  fmtDisplay,
  onNavigateTab,
  embedded = false,
}: {
  overview: FinanceOverviewPayload;
  isSaasCustomer?: boolean;
  fmtDisplay: FormatDisplayFn;
  onNavigateTab: (tab: "tarjetas" | "deudas" | "inversiones") => void;
  embedded?: boolean;
}) {
  const [coverageMode, setCoverageMode] = useState<"contado" | "minimum">("contado");
  const [horizon, setHorizon] = useState<14 | 30>(14);

  const baseCur = overview.preferences.base_currency || "GTQ";
  const s = overview.summary;

  const balance = useMemo(
    () =>
      buildBalanceComposition({
        liquidAssetsInBase: s.liquidAssetsInBase,
        totalInvestmentsValueInBase: s.totalInvestmentsValueInBase,
        openTradingPremiumInBase: isSaasCustomer
          ? 0
          : overview.tradingBridge.openPremiumInBase,
        totalCardDebtInBase: s.totalCardDebtInBase,
        totalGeneralDebtInBase: s.totalGeneralDebtInBase,
      }),
    [s, isSaasCustomer, overview.tradingBridge.openPremiumInBase]
  );

  const windows = useMemo(() => {
    const fxRates = overview.preferences.fx_rates ?? { USD: 7.75 };
    return computeUpcomingObligationsWindows({
      obligations: overview.upcomingObligations,
      today: overview.today,
      baseCurrency: baseCur,
      fxRates,
      horizons: [14, 30],
    });
  }, [overview.upcomingObligations, overview.today, baseCur, overview.preferences.fx_rates]);

  const activeWindow =
    windows.find((w) => w.horizonDays === horizon) ?? windows[0] ?? null;
  const activeScenario =
    coverageMode === "minimum" ? activeWindow?.minimum : activeWindow?.contado;
  const dueInBase = activeScenario?.totalInBase ?? 0;
  const coveragePct =
    dueInBase > 0
      ? Math.min(100, Math.round((Math.max(0, s.liquidAssetsInBase) / dueInBase) * 100))
      : 100;
  const gapInBase = s.liquidAssetsInBase - dueInBase;

  const content = (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Scale size={15} className="text-muted shrink-0" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-ink truncate">
            Balance patrimonial y cobertura
          </h2>
        </div>
        <span
          className={`text-xs font-semibold tabular-nums ${
            balance.netWorthInBase >= 0 ? "text-ink" : "text-danger-text"
          }`}
        >
          Neto: {fmtDisplay(balance.netWorthInBase)}
        </span>
      </div>

      {/* Assets vs Liabilities proportional bars (visual bar + accessible legend buttons) */}
      <div className="space-y-3 text-xs tabular-nums">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium text-ink">Activos (Capital + Inversiones)</span>
            <span className="font-bold text-success">
              {fmtDisplay(balance.totalAssetsInBase)}
            </span>
          </div>
          <div
            aria-hidden="true"
            className="h-2.5 w-full rounded-full bg-surface-soft overflow-hidden flex"
          >
            {balance.totalAssetsInBase > 0 && (
              <div
                className="h-full flex overflow-hidden rounded-full"
                style={{ width: `${balance.assetsBarPct}%` }}
              >
                {balance.liquidAssetsInBase > 0 && (
                  <span
                    className="h-full"
                    style={{
                      width: `${balance.liquidShareOfAssetsPct}%`,
                      background: "var(--chart-gain)",
                    }}
                  />
                )}
                {balance.investmentsInBase > 0 && (
                  <span
                    className="h-full"
                    style={{
                      width: `${balance.investmentsShareOfAssetsPct}%`,
                      background: "var(--info)",
                    }}
                  />
                )}
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-subtle">
            <button
              type="button"
              onClick={() => onNavigateTab("tarjetas")}
              className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-lg border border-transparent px-2 hover:border-line hover:bg-hover hover:text-ink transition cursor-pointer"
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ background: "var(--chart-gain)" }}
                aria-hidden="true"
              />
              Capital {fmtDisplay(balance.liquidAssetsInBase, { compact: true })}
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab("inversiones")}
              className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-lg border border-transparent px-2 hover:border-line hover:bg-hover hover:text-ink transition cursor-pointer"
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ background: "var(--info)" }}
                aria-hidden="true"
              />
              Inversiones {fmtDisplay(balance.investmentsInBase, { compact: true })}
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium text-ink">Pasivos (Tarjetas + Deudas)</span>
            <span
              className={`font-bold ${
                balance.totalLiabilitiesInBase > 0 ? "text-danger-text" : "text-ink"
              }`}
            >
              {fmtDisplay(balance.totalLiabilitiesInBase)}
            </span>
          </div>
          <div
            aria-hidden="true"
            className="h-2.5 w-full rounded-full bg-surface-soft overflow-hidden flex"
          >
            {balance.totalLiabilitiesInBase > 0 && (
              <div
                className="h-full flex overflow-hidden rounded-full"
                style={{ width: `${balance.liabilitiesBarPct}%` }}
              >
                {balance.cardDebtInBase > 0 && (
                  <span
                    className="h-full"
                    style={{
                      width: `${balance.cardsShareOfDebtPct}%`,
                      background: "var(--chart-loss)",
                    }}
                  />
                )}
                {balance.generalDebtInBase > 0 && (
                  <span
                    className="h-full"
                    style={{
                      width: `${balance.generalShareOfDebtPct}%`,
                      background: "var(--warning)",
                    }}
                  />
                )}
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-subtle">
            <button
              type="button"
              onClick={() => onNavigateTab("tarjetas")}
              className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-lg border border-transparent px-2 hover:border-line hover:bg-hover hover:text-ink transition cursor-pointer"
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ background: "var(--chart-loss)" }}
                aria-hidden="true"
              />
              Tarjetas {fmtDisplay(balance.cardDebtInBase, { compact: true })}
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab("deudas")}
              className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-lg border border-transparent px-2 hover:border-line hover:bg-hover hover:text-ink transition cursor-pointer"
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ background: "var(--warning)" }}
                aria-hidden="true"
              />
              Generales {fmtDisplay(balance.generalDebtInBase, { compact: true })}
            </button>
          </div>
        </div>
      </div>

      {/* Reconciled Upcoming Commitment Coverage Meter */}
      {activeWindow && activeWindow.itemCount > 0 && (
        <div className="rounded-xl border border-line bg-surface-soft/45 p-3 space-y-2.5 text-xs tabular-nums">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-ink">
              Cobertura próximos {horizon} días
            </span>
            <div className="flex items-center gap-1.5">
              <div
                role="group"
                aria-label="Horizonte de cobertura"
                className="inline-flex rounded-lg border border-line bg-surface-raised p-0.5 text-[11px] font-semibold"
              >
                {([14, 30] as const).map((days) => (
                  <button
                    key={days}
                    type="button"
                    aria-pressed={horizon === days}
                    onClick={() => setHorizon(days)}
                    className={`min-h-11 sm:min-h-9 rounded-md px-2.5 transition cursor-pointer ${
                      horizon === days
                        ? "bg-primary text-on-primary"
                        : "text-muted hover:text-ink"
                    }`}
                  >
                    {days}d
                  </button>
                ))}
              </div>
              {activeWindow.hasCreditCard && (
                <div
                  role="group"
                  aria-label="Escenario de pago de tarjeta"
                  className="inline-flex rounded-lg border border-line bg-surface-raised p-0.5 text-[11px] font-semibold"
                >
                  {(
                    [
                      { id: "contado", label: "Contado" },
                      { id: "minimum", label: "Mínimo" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={coverageMode === opt.id}
                      onClick={() => setCoverageMode(opt.id)}
                      className={`min-h-11 sm:min-h-9 rounded-md px-2.5 transition cursor-pointer ${
                        coverageMode === opt.id
                          ? "bg-primary text-on-primary"
                          : "text-muted hover:text-ink"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted">
                Compromisos ({activeWindow.itemCount})
              </span>
              <span className="font-bold text-ink">{fmtDisplay(dueInBase)}</span>
            </div>
            <div className="h-2 rounded-full bg-surface-raised overflow-hidden">
              <div
                className="h-full rounded-full transition-[width]"
                style={{
                  width: `${Math.max(dueInBase > 0 ? 4 : 100, coveragePct)}%`,
                  background:
                    gapInBase >= 0
                      ? "var(--chart-gain)"
                      : coveragePct >= 50
                        ? "var(--warning)"
                        : "var(--chart-loss)",
                }}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
              <span className="text-subtle">
                Cubierto: <strong className="text-ink">{coveragePct}%</strong>
              </span>
              <span
                className={
                  gapInBase >= 0
                    ? "text-success font-semibold"
                    : "text-danger-text font-semibold"
                }
              >
                {gapInBase >= 0
                  ? `Excedente: ${fmtDisplay(gapInBase)}`
                  : `Faltante: ${fmtDisplay(Math.abs(gapInBase))}`}
              </span>
            </div>
          </div>

          {/* Native multi-currency pills (exact match with Colibrí) */}
          {activeScenario && activeScenario.byCurrency.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-line/70 text-[10px]">
              <span className="text-subtle">Por moneda:</span>
              {activeScenario.byCurrency.map((bucket) => (
                <span
                  key={bucket.currency}
                  className="rounded-md border border-line bg-surface-raised px-1.5 py-0.5 font-mono font-semibold text-ink"
                >
                  {formatMoney(bucket.nativeTotal, bucket.currency)}
                </span>
              ))}
              {activeWindow.pendingVariableItems.length > 0 && (
                <span className="text-warning">
                  +{activeWindow.pendingVariableItems.length}{" "}
                  {activeWindow.pendingVariableItems.length === 1
                    ? "variable"
                    : "variables"}
                </span>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );

  return embedded ? content : <GlassCard>{content}</GlassCard>;
}
