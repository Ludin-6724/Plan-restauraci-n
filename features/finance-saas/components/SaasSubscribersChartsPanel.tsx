"use client";

import { useMemo, useState } from "react";
import { BarChart3, Cpu, PieChart } from "lucide-react";
import { formatMoney } from "@/features/finance/types";
import { formatCompactTokenCount } from "../utils/ai-quota-alerts";
import type { UnifiedSubscriptionItem } from "../utils/saas-hub-metrics";
import {
  buildSubscriberAiUsageChart,
  buildSubscriberPortfolioDonut,
  buildSubscriberRevenueBars,
  type AiChartTierFilter,
  type PortfolioSliceKey,
} from "../utils/saas-subscriber-charts";
import type { UnifiedSubscriptionFilter } from "./SaasUnifiedSubscriptionsTab";

interface SaasSubscribersChartsPanelProps {
  items: UnifiedSubscriptionItem[];
  activeFilter: UnifiedSubscriptionFilter;
  onSelectFilter: (filter: UnifiedSubscriptionFilter) => void;
  onOpenSubscriber: (userId: string) => void;
  onOpenContract?: (contractId: string) => void;
}

const DONUT_RADIUS = 52;
const DONUT_CIRCUMFERENCE = 2 * Math.PI * DONUT_RADIUS;

export function SaasSubscribersChartsPanel({
  items,
  activeFilter,
  onSelectFilter,
  onOpenSubscriber,
  onOpenContract,
}: SaasSubscribersChartsPanelProps) {
  const [hoveredSliceKey, setHoveredSliceKey] =
    useState<PortfolioSliceKey | null>(null);
  const [hoveredAiUserId, setHoveredAiUserId] = useState<string | null>(null);
  const [manualAiTier, setManualAiTier] = useState<{
    forActiveFilter: UnifiedSubscriptionFilter;
    tier: AiChartTierFilter;
  } | null>(null);

  const effectiveAiTier: AiChartTierFilter =
    manualAiTier && manualAiTier.forActiveFilter === activeFilter
      ? manualAiTier.tier
      : activeFilter === "active"
        ? "paid"
        : activeFilter === "trial"
          ? "trial"
          : "all";

  const portfolio = useMemo(
    () => buildSubscriberPortfolioDonut(items),
    [items]
  );
  const aiChart = useMemo(
    () => buildSubscriberAiUsageChart(items, { tierFilter: effectiveAiTier }),
    [items, effectiveAiTier]
  );
  const revenueBars = useMemo(() => buildSubscriberRevenueBars(items), [items]);

  const donutArcs = useMemo(() => {
    const total = Math.max(1, portfolio.totalClients);
    const gap = portfolio.slices.length > 1 ? 2.5 : 0;
    return portfolio.slices.reduce<{
      offset: number;
      arcs: Array<
        (typeof portfolio.slices)[number] & {
          dashArray: string;
          dashOffset: string;
        }
      >;
    }>(
      (acc, slice) => {
        const length = (slice.count / total) * DONUT_CIRCUMFERENCE;
        const dashLength = Math.max(2, length - gap);
        const dashOffset = -acc.offset;
        acc.arcs.push({
          ...slice,
          dashArray: `${dashLength.toFixed(2)} ${DONUT_CIRCUMFERENCE.toFixed(2)}`,
          dashOffset: dashOffset.toFixed(2),
        });
        return { offset: acc.offset + length, arcs: acc.arcs };
      },
      { offset: 0, arcs: [] }
    ).arcs;
  }, [portfolio]);

  if (items.length === 0) return null;

  const focusedSlice =
    portfolio.slices.find((s) => s.key === hoveredSliceKey) ??
    portfolio.slices.find((s) => s.key === activeFilter) ??
    null;

  const focusedAiBar =
    aiChart.bars.find((b) => b.userId === hoveredAiUserId) ??
    aiChart.bars[0] ??
    null;

  const totalColibriAiUsers = aiChart.paidCount + aiChart.trialCount;
  const hasColibriAi = totalColibriAiUsers > 0 || aiChart.bars.length > 0;

  return (
    <div
      aria-label="Gráficos visuales de suscriptores y consumo IA"
      className="grid grid-cols-1 gap-3 lg:grid-cols-2 tabular-nums"
    >
      {/* Left Chart: Interactive Subscriber Portfolio Donut */}
      <section className="min-w-0 overflow-hidden rounded-2xl border border-line bg-surface-raised p-4 flex flex-col justify-between gap-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <PieChart
              size={14}
              className="text-primary-bright shrink-0"
              aria-hidden="true"
            />
            <h3 className="text-xs font-semibold text-ink truncate">
              Distribución de cartera
            </h3>
          </div>
          {activeFilter !== "all" && (
            <button
              type="button"
              onClick={() => onSelectFilter("all")}
              className="text-[11px] font-medium text-primary-bright hover:underline cursor-pointer shrink-0"
            >
              Ver todos
            </button>
          )}
        </div>

        <div className="flex flex-col sm:flex-row items-center gap-3 min-w-0">
          {/* Interactive SVG Donut */}
          <div className="relative h-32 w-32 shrink-0 flex items-center justify-center">
            <svg
              viewBox="0 0 140 140"
              role="img"
              aria-label={`Distribución de ${portfolio.totalClients} suscriptores por estado`}
              className="h-32 w-32 -rotate-90"
            >
              <circle
                cx="70"
                cy="70"
                r={DONUT_RADIUS}
                fill="none"
                stroke="var(--surface-soft)"
                strokeWidth="15"
              />
              {donutArcs.map((arc) => {
                const isSelected = activeFilter === arc.key;
                const isHovered = hoveredSliceKey === arc.key;
                const isDimmed =
                  (hoveredSliceKey !== null && !isHovered) ||
                  (hoveredSliceKey === null &&
                    activeFilter !== "all" &&
                    portfolio.slices.some((s) => s.key === activeFilter) &&
                    !isSelected);

                return (
                  <circle
                    key={arc.key}
                    cx="70"
                    cy="70"
                    r={DONUT_RADIUS}
                    fill="none"
                    stroke={arc.colorVar}
                    strokeWidth={isSelected || isHovered ? 18 : 15}
                    strokeDasharray={arc.dashArray}
                    strokeDashoffset={arc.dashOffset}
                    strokeLinecap="butt"
                    opacity={isDimmed ? 0.35 : 1}
                    className="transition-all duration-200 cursor-pointer"
                    onMouseEnter={() => setHoveredSliceKey(arc.key)}
                    onMouseLeave={() => setHoveredSliceKey(null)}
                    onClick={() =>
                      onSelectFilter(activeFilter === arc.key ? "all" : arc.key)
                    }
                  />
                );
              })}
            </svg>

            {/* Centered KPI Readout */}
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-3">
              {focusedSlice ? (
                <>
                  <span className="text-base font-bold text-ink leading-none">
                    {focusedSlice.count}
                  </span>
                  <span className="mt-1 text-[10px] font-medium text-muted leading-tight max-w-[78px] truncate">
                    {focusedSlice.label}
                  </span>
                  <span className="text-[10px] font-semibold text-subtle">
                    {focusedSlice.pct}%
                  </span>
                </>
              ) : (
                <>
                  <span className="text-base font-bold text-ink leading-none">
                    {portfolio.totalClients}
                  </span>
                  <span className="mt-1 text-[10px] font-medium text-muted">
                    cuentas
                  </span>
                  <span className="text-[10px] font-semibold text-success">
                    {formatMoney(portfolio.totalActiveMrrGtq, "GTQ")}
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Clickable Legend Drill-down (min-w-0 prevents horizontal clipping) */}
          <div className="flex-1 min-w-0 w-full space-y-1.5">
            {portfolio.slices.map((slice) => {
              const isSelected = activeFilter === slice.key;
              return (
                <button
                  key={slice.key}
                  type="button"
                  aria-pressed={isSelected}
                  onMouseEnter={() => setHoveredSliceKey(slice.key)}
                  onMouseLeave={() => setHoveredSliceKey(null)}
                  onFocus={() => setHoveredSliceKey(slice.key)}
                  onBlur={() => setHoveredSliceKey(null)}
                  onClick={() =>
                    onSelectFilter(isSelected ? "all" : slice.key)
                  }
                  className={`w-full min-w-0 rounded-xl border px-2.5 py-1.5 flex items-center justify-between gap-2 text-left text-xs transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 ${
                    isSelected
                      ? "border-primary bg-surface-soft/80"
                      : "border-transparent hover:border-line hover:bg-surface-soft/45"
                  }`}
                >
                  <span className="inline-flex items-center gap-2 min-w-0 flex-1">
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ background: slice.colorVar }}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium text-ink truncate leading-tight">
                        {slice.label}
                      </span>
                      {slice.key === "active" && slice.mrrGtq > 0 && (
                        <span className="block text-[10px] font-semibold text-success leading-tight">
                          {formatMoney(slice.mrrGtq, "GTQ")}/mes
                        </span>
                      )}
                    </span>
                  </span>

                  <span className="inline-flex items-center gap-2 shrink-0 text-[11px]">
                    <strong className="text-ink">{slice.count}</strong>
                    <span className="text-subtle w-8 text-right">
                      {slice.pct}%
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <p className="text-[11px] text-subtle border-t border-line/60 pt-2">
          Toca cualquier segmento para filtrar la lista de suscriptores abajo.
        </p>
      </section>

      {/* Right Chart: Active-Cycle AI Consumption vs 80% Threshold (or MRR by Client) */}
      {hasColibriAi ? (
        <section className="min-w-0 overflow-hidden rounded-2xl border border-line bg-surface-raised p-4 flex flex-col justify-between gap-3">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Cpu
                  size={14}
                  className="text-primary-bright shrink-0"
                  aria-hidden="true"
                />
                <h3 className="text-xs font-semibold text-ink truncate">
                  Consumo IA del ciclo (alerta 80%)
                </h3>
              </div>
              <span className="text-[11px] text-muted shrink-0">
                Ciclos:{" "}
                <strong className="text-ink">
                  {formatMoney(aiChart.totalAiCostGtq, "GTQ")}
                </strong>
                {aiChart.totalColibriMrrGtq > 0 && (
                  <span className="text-subtle">
                    {" "}
                    ({aiChart.aiCostShareOfMrrPct}% MRR)
                  </span>
                )}
              </span>
            </div>

            {/* Tier Filter Pills: Todos / De pago / Prueba */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div
                role="group"
                aria-label="Filtrar consumo IA por tipo de cuenta"
                className="inline-flex items-center rounded-xl border border-line bg-surface-soft p-0.5 text-[10px]"
              >
                {(
                  [
                    { id: "all", label: `Todos (${totalColibriAiUsers})` },
                    { id: "paid", label: `De pago (${aiChart.paidCount})` },
                    { id: "trial", label: `Prueba (${aiChart.trialCount})` },
                  ] as const
                ).map((tab) => {
                  const active = effectiveAiTier === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        setManualAiTier({
                          forActiveFilter: activeFilter,
                          tier: tab.id,
                        })
                      }
                      className={`min-h-6 rounded-lg px-2 font-medium transition cursor-pointer ${
                        active
                          ? "bg-surface-raised text-ink font-semibold"
                          : "text-muted hover:text-ink"
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {aiChart.nonAiSystemsCount > 0 && (
                <span className="text-[10px] text-subtle">
                  Solo Colibrí IA (apps externas no usan IA)
                </span>
              )}
            </div>
          </div>

          {aiChart.bars.length === 0 ? (
            <p className="text-xs text-subtle py-6 text-center">
              No hay cuentas Colibrí en esta categoría.
            </p>
          ) : (
            <div className="max-h-56 overflow-y-auto pr-1 space-y-1.5">
              {aiChart.bars.map((bar) => {
                const isFocused = focusedAiBar?.userId === bar.userId;
                const fillColor = bar.isExhausted
                  ? "var(--chart-loss)"
                  : bar.isHigh
                    ? "var(--chart-cat-2)"
                    : bar.tier === "paid"
                      ? "var(--chart-gain)"
                      : "var(--chart-cat-1)";

                return (
                  <button
                    key={bar.userId}
                    type="button"
                    onMouseEnter={() => setHoveredAiUserId(bar.userId)}
                    onMouseLeave={() => setHoveredAiUserId(null)}
                    onFocus={() => setHoveredAiUserId(bar.userId)}
                    onBlur={() => setHoveredAiUserId(null)}
                    onClick={() => onOpenSubscriber(bar.userId)}
                    className={`w-full rounded-xl px-2 py-1.5 text-left transition cursor-pointer grid grid-cols-[minmax(0,130px)_1fr_auto] items-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 ${
                      isFocused ? "bg-surface-soft/75" : "hover:bg-surface-soft/45"
                    }`}
                  >
                    <div className="min-w-0">
                      <span className="block text-[11px] font-medium text-ink truncate">
                        {bar.name}
                      </span>
                      <span className="block text-[10px] text-subtle truncate">
                        <span
                          className={
                            bar.tier === "paid"
                              ? "font-semibold text-success"
                              : "text-primary-bright"
                          }
                        >
                          {bar.tierLabel}
                        </span>{" "}
                        · {formatMoney(bar.costGtq, "GTQ")}/
                        {formatMoney(bar.budgetGtq, "GTQ")}
                      </span>
                    </div>

                    {/* Bar Track with crisp 80% threshold marker */}
                    <div className="relative h-2.5 w-full rounded-full bg-surface-soft overflow-visible">
                      <div
                        className="h-full rounded-full transition-all duration-200"
                        style={{
                          width: `${bar.usagePct > 0 ? Math.max(4, bar.usagePct) : bar.costGtq > 0 ? 3 : 0}%`,
                          background: fillColor,
                        }}
                      />
                      <span
                        aria-hidden="true"
                        title="Umbral de alerta privada: 80%"
                        className="pointer-events-none absolute top-[-2px] bottom-[-2px] w-px border-l border-dashed border-warning"
                        style={{ left: "80%" }}
                      />
                    </div>

                    <span
                      className={`text-[11px] font-semibold w-9 text-right ${
                        bar.isExhausted
                          ? "text-danger-text"
                          : bar.isHigh
                            ? "text-warning"
                            : "text-ink"
                      }`}
                    >
                      {bar.usagePct}%
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-subtle border-t border-line/60 pt-2">
            {focusedAiBar ? (
              <span className="truncate min-w-0">
                <strong className="text-ink">{focusedAiBar.name}:</strong>{" "}
                {focusedAiBar.chatUsed} chat · {focusedAiBar.ocrUsed} OCR ·{" "}
                {focusedAiBar.coachUsed} coach ·{" "}
                {formatCompactTokenCount(focusedAiBar.tokens)} tok
              </span>
            ) : (
              <span>Toca cualquier cliente para ajustar su tope IA.</span>
            )}
            <span className="shrink-0">
              {aiChart.nearLimitCount > 0 ? (
                <strong className="text-warning">
                  {aiChart.nearLimitCount} en ≥80%
                </strong>
              ) : (
                `Total: ${formatCompactTokenCount(aiChart.totalTokens)} tok`
              )}
            </span>
          </div>
        </section>
      ) : (
        <section className="min-w-0 overflow-hidden rounded-2xl border border-line bg-surface-raised p-4 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <BarChart3
                size={14}
                className="text-primary-bright shrink-0"
                aria-hidden="true"
              />
              <h3 className="text-xs font-semibold text-ink truncate">
                MRR normalizado por cuenta
              </h3>
            </div>
            <span className="text-[11px] font-semibold text-success shrink-0">
              {formatMoney(portfolio.totalActiveMrrGtq, "GTQ")}/mes
            </span>
          </div>

          {revenueBars.length === 0 ? (
            <p className="text-xs text-subtle py-4 text-center">
              Sin tarifas activas en este sistema.
            </p>
          ) : (
            <div className="max-h-56 overflow-y-auto pr-1 space-y-1.5">
              {revenueBars.map((bar) => (
                <button
                  key={bar.id}
                  type="button"
                  disabled={!bar.contractId || !onOpenContract}
                  onClick={() => {
                    if (bar.contractId && onOpenContract) {
                      onOpenContract(bar.contractId);
                    }
                  }}
                  className="w-full rounded-xl px-2 py-1.5 text-left transition hover:bg-surface-soft/45 grid grid-cols-[minmax(0,128px)_1fr_auto] items-center gap-2.5 cursor-pointer disabled:cursor-default"
                >
                  <div className="min-w-0">
                    <span className="block text-[11px] font-medium text-ink truncate">
                      {bar.name}
                    </span>
                    <span className="block text-[10px] text-subtle truncate">
                      {bar.statusLabel}
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-surface-soft overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${bar.sharePct}%`,
                        background: bar.isActive
                          ? "var(--chart-gain)"
                          : "var(--chart-cat-1)",
                      }}
                    />
                  </div>
                  <span className="text-[11px] font-semibold text-ink">
                    {formatMoney(bar.amountGtq, "GTQ")}
                  </span>
                </button>
              ))}
            </div>
          )}

          <p className="text-[11px] text-subtle border-t border-line/60 pt-2">
            Equivalente mensual (30d) para comparar suscripciones entre sistemas.
          </p>
        </section>
      )}
    </div>
  );
}
