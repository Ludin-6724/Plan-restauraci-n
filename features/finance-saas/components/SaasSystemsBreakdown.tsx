"use client";

import { useState } from "react";
import {
  BarChart3,
  Boxes,
  CalendarClock,
  ChevronDown,
  Filter,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import { formatMoney } from "@/features/finance/types";
import {
  formatGuatemalaShortDateEs,
  formatMonthShortEs,
  type SaasMonthlyTrendPoint,
  type SaasSystemBreakdown,
  type SaasSystemScope,
} from "../utils/saas-hub-metrics";

interface SaasSystemsBreakdownProps {
  systems: SaasSystemBreakdown[];
  monthlyTrend: SaasMonthlyTrendPoint[];
  selectedScope: SaasSystemScope;
  selectedMonth: string;
  onSelectScope: (scope: SaasSystemScope) => void;
  onSelectMonth: (monthKey: string) => void;
}

function barFillClass(index: number, kind: SaasSystemBreakdown["kind"]): string {
  if (kind === "colibri") return "bg-primary";
  if (kind === "direct") return "bg-warning";
  return index % 2 === 1 ? "bg-success" : "bg-info";
}

function chartFillVar(index: number, kind: SaasSystemBreakdown["kind"]): string {
  if (kind === "colibri") return "var(--chart-cat-1)";
  if (kind === "direct") return "var(--chart-cat-2)";
  return index % 2 === 1 ? "var(--chart-gain)" : "var(--chart-cat-4)";
}

export function SaasSystemsBreakdown({
  systems,
  monthlyTrend,
  selectedScope,
  selectedMonth,
  onSelectScope,
  onSelectMonth,
}: SaasSystemsBreakdownProps) {
  const [trendOpen, setTrendOpen] = useState(false);
  const [hoveredMonth, setHoveredMonth] = useState<string | null>(null);

  if (systems.length === 0) return null;

  const monthLabel = formatMonthShortEs(selectedMonth);
  const maxTrendGross = Math.max(
    1,
    ...monthlyTrend.map((m) => m.totalGrossGtq)
  );
  const sixMonthGrossTotal = monthlyTrend.reduce(
    (sum, m) => sum + m.totalGrossGtq,
    0
  );
  const sixMonthNetTotal = monthlyTrend.reduce(
    (sum, m) => sum + m.totalNetGtq,
    0
  );

  return (
    <section
      aria-label="Desglose financiero por sistema SaaS"
      className="space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
        <div className="flex items-center gap-2 min-w-0">
          <h2 className="text-xs font-semibold text-ink">
            Desglose por sistema SaaS · {monthLabel}
          </h2>
          {selectedScope !== "all" && (
            <button
              type="button"
              onClick={() => onSelectScope("all")}
              className="text-[11px] font-medium text-primary-bright hover:underline cursor-pointer"
            >
              Ver todos
            </button>
          )}
        </div>

        <button
          type="button"
          aria-expanded={trendOpen}
          onClick={() => setTrendOpen((v) => !v)}
          className="inline-flex min-h-8 items-center gap-1.5 rounded-xl border border-line bg-surface-raised px-2.5 text-[11px] font-medium text-muted hover:text-ink hover:border-line-strong transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
        >
          <BarChart3 size={12} className="text-primary-bright" aria-hidden="true" />
          <span>Tendencia 6 meses</span>
          <ChevronDown
            size={12}
            className={`transition-transform ${trendOpen ? "rotate-180" : ""}`}
            aria-hidden="true"
          />
        </button>
      </div>

      {/* Comparative System Cards */}
      <div
        className={`grid grid-cols-1 gap-2.5 ${
          systems.length >= 3 ? "md:grid-cols-3" : "md:grid-cols-2"
        } tabular-nums`}
      >
        {systems.map((sys, idx) => {
          const isSelected = selectedScope === sys.scopeKey;
          const isDimmed = selectedScope !== "all" && !isSelected;
          const pctClamped = Math.min(100, Math.max(0, sys.collectionRatePct));
          const Icon =
            sys.kind === "colibri"
              ? ShieldCheck
              : sys.kind === "app"
                ? Boxes
                : Wrench;

          return (
            <button
              key={sys.scopeKey}
              type="button"
              aria-pressed={isSelected}
              onClick={() =>
                onSelectScope(isSelected ? "all" : sys.scopeKey)
              }
              className={`text-left rounded-2xl border p-3.5 transition cursor-pointer space-y-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 ${
                isSelected
                  ? "border-primary bg-surface-raised"
                  : isDimmed
                    ? "border-line bg-surface-soft/35 opacity-65 hover:opacity-100 hover:border-line-strong"
                    : "border-line bg-surface-raised hover:border-line-strong"
              }`}
            >
              {/* Header row */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`h-2 w-2 rounded-full shrink-0 ${barFillClass(idx, sys.kind)}`}
                    aria-hidden="true"
                  />
                  <Icon
                    size={14}
                    className="text-muted shrink-0"
                    aria-hidden="true"
                  />
                  <span className="text-sm font-semibold text-ink truncate">
                    {sys.label}
                  </span>
                </div>
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium shrink-0 ${
                    isSelected
                      ? "border-primary bg-primary/14 text-primary-bright"
                      : "border-line bg-surface-soft text-muted"
                  }`}
                >
                  <Filter size={9} aria-hidden="true" />
                  <span>{isSelected ? "Filtrado" : `${sys.totalClients} cuentas`}</span>
                </span>
              </div>

              {/* Financial figures: Collected (Gross/Net) vs Active MRR */}
              <div className="grid grid-cols-2 gap-3">
                <div className="min-w-0">
                  <span className="block text-[10px] font-medium text-subtle">
                    Cobrado ({monthLabel})
                  </span>
                  <p
                    className={`text-base font-bold leading-snug ${
                      sys.collectedGrossGtq > 0 ? "text-success" : "text-ink"
                    }`}
                  >
                    {formatMoney(sys.collectedGrossGtq, "GTQ")}
                  </p>
                  <span className="block text-[10px] text-muted truncate">
                    {sys.feesGtq > 0
                      ? `Neto ${formatMoney(sys.collectedNetGtq, "GTQ")} · −${formatMoney(sys.feesGtq, "GTQ")}`
                      : sys.paymentsCount > 0
                        ? `${sys.paymentsCount} ${sys.paymentsCount === 1 ? "cobro" : "cobros"} sin comisión`
                        : "Sin cobros en este mes"}
                  </span>
                </div>

                <div className="min-w-0 text-right">
                  <span className="block text-[10px] font-medium text-subtle">
                    MRR activo
                  </span>
                  <p className="text-base font-bold leading-snug text-ink">
                    {formatMoney(sys.activeMrrGtq, "GTQ")}
                  </p>
                  <span className="block text-[10px] text-muted">
                    {sys.activeMrrGtq > 0
                      ? `${sys.collectionRatePct}% cobrado del MRR`
                      : "Sin MRR activo"}
                  </span>
                </div>
              </div>

              {/* Progress bar: Collection execution vs MRR */}
              <div className="space-y-1">
                <div
                  aria-hidden="true"
                  className="h-1.5 w-full overflow-hidden rounded-full bg-surface-soft"
                >
                  <div
                    className={`h-full rounded-full transition-all ${barFillClass(idx, sys.kind)}`}
                    style={{
                      width: `${pctClamped > 0 ? Math.max(4, pctClamped) : 0}%`,
                    }}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span>
                      <strong className="text-ink">{sys.activeCount}</strong>{" "}
                      {sys.activeCount === 1 ? "activo" : "activos"}
                    </span>
                    <span>
                      <strong className="text-ink">{sys.trialingCount}</strong>{" "}
                      prueba
                    </span>
                    {sys.attentionCount > 0 && (
                      <span className="font-semibold text-warning">
                        {sys.attentionCount} atención
                      </span>
                    )}
                  </span>

                  {sys.nextDueDate && (
                    <span className="inline-flex items-center gap-1 text-[10px] text-subtle">
                      <CalendarClock size={10} aria-hidden="true" />
                      <span>
                        Próx. {formatGuatemalaShortDateEs(sys.nextDueDate)}
                      </span>
                    </span>
                  )}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Collapsible 6-Month Comparative Stacked SVG Column Chart */}
      {trendOpen && (() => {
        const focusedPoint =
          monthlyTrend.find((p) => p.monthKey === hoveredMonth) ??
          monthlyTrend.find((p) => p.monthKey === selectedMonth) ??
          monthlyTrend[monthlyTrend.length - 1] ??
          null;

        const viewW = 540;
        const viewH = 176;
        const padTop = 22;
        const padBottom = 28;
        const padX = 20;
        const plotH = viewH - padTop - padBottom;
        const count = Math.max(1, monthlyTrend.length);
        const slotW = (viewW - padX * 2) / count;
        const colW = Math.min(44, Math.max(22, slotW * 0.48));

        return (
          <div className="rounded-2xl border border-line bg-surface-raised p-4 space-y-3 text-xs tabular-nums">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold text-ink">
                  Cobros de los últimos 6 meses (hora Guatemala)
                </h3>
                <p className="text-[11px] text-subtle">
                  Pasa el cursor o haz clic en cualquier columna para inspeccionar ese mes.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted">
                <span>
                  Acumulado 6m:{" "}
                  <strong className="text-ink">
                    {formatMoney(sixMonthGrossTotal, "GTQ")}
                  </strong>
                </span>
                <span>
                  Neto 6m:{" "}
                  <strong className="text-success">
                    {formatMoney(sixMonthNetTotal, "GTQ")}
                  </strong>
                </span>
              </div>
            </div>

            {/* System color legend */}
            {systems.length > 0 && (
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted">
                {systems.map((sys, idx) => (
                  <span
                    key={sys.scopeKey}
                    className="inline-flex items-center gap-1.5"
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-sm shrink-0"
                      style={{ background: chartFillVar(idx, sys.kind) }}
                      aria-hidden="true"
                    />
                    <span>{sys.label}</span>
                  </span>
                ))}
              </div>
            )}

            {/* Responsive Interactive SVG Stacked Column Chart */}
            <div className="w-full overflow-hidden">
              <svg
                viewBox={`0 0 ${viewW} ${viewH}`}
                role="img"
                aria-label="Gráfico de barras apiladas de cobros de los últimos 6 meses por sistema SaaS"
                className="w-full h-44 sm:h-48 select-none"
              >
                {/* Horizontal gridlines */}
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

                {monthlyTrend.map((point, idx) => {
                  const slotX = padX + idx * slotW;
                  const cx = slotX + slotW / 2;
                  const colX = cx - colW / 2;
                  const isSelectedMonth = point.monthKey === selectedMonth;
                  const isHovered = point.monthKey === hoveredMonth;
                  const totalHeight =
                    point.totalGrossGtq > 0
                      ? Math.max(
                          8,
                          (point.totalGrossGtq / maxTrendGross) * plotH
                        )
                      : 0;

                  let yCursor = padTop + plotH;

                  return (
                    <g
                      key={point.monthKey}
                      role="button"
                      tabIndex={0}
                      aria-label={`${point.longLabel}: ${formatMoney(point.totalGrossGtq, "GTQ")} bruto`}
                      className="cursor-pointer focus:outline-none"
                      onMouseEnter={() => setHoveredMonth(point.monthKey)}
                      onMouseLeave={() => setHoveredMonth(null)}
                      onFocus={() => setHoveredMonth(point.monthKey)}
                      onBlur={() => setHoveredMonth(null)}
                      onClick={() => onSelectMonth(point.monthKey)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onSelectMonth(point.monthKey);
                        }
                      }}
                    >
                      {/* Interactive hit & highlight slot */}
                      <rect
                        x={slotX + 3}
                        y={padTop - 8}
                        width={Math.max(20, slotW - 6)}
                        height={plotH + 30}
                        rx="10"
                        fill={
                          isSelectedMonth || isHovered
                            ? "var(--surface-soft)"
                            : "transparent"
                        }
                        fillOpacity={isSelectedMonth ? 0.7 : isHovered ? 0.45 : 0}
                        stroke={isSelectedMonth ? "var(--primary)" : "none"}
                        strokeOpacity={isSelectedMonth ? 0.45 : 0}
                        strokeWidth="1"
                      />

                      {/* Stacked system segments */}
                      {totalHeight > 0 ? (
                        point.bySystem.map((slice, sIdx) => {
                          if (slice.grossGtq <= 0) return null;
                          const segH = Math.max(
                            3,
                            (slice.grossGtq / point.totalGrossGtq) * totalHeight
                          );
                          yCursor -= segH;
                          const sysIdx = systems.findIndex(
                            (s) => s.scopeKey === slice.scopeKey
                          );
                          return (
                            <rect
                              key={slice.scopeKey}
                              x={colX}
                              y={Math.max(padTop, yCursor)}
                              width={colW}
                              height={segH}
                              rx="4"
                              fill={chartFillVar(
                                sysIdx >= 0 ? sysIdx : sIdx,
                                slice.kind
                              )}
                              opacity={
                                hoveredMonth && !isHovered && !isSelectedMonth
                                  ? 0.5
                                  : 1
                              }
                            />
                          );
                        })
                      ) : (
                        <rect
                          x={colX}
                          y={padTop + plotH - 3}
                          width={colW}
                          height={3}
                          rx="1.5"
                          fill="var(--chart-grid)"
                        />
                      )}

                      {/* Value label above bar */}
                      {point.totalGrossGtq > 0 && (
                        <text
                          x={cx}
                          y={Math.max(12, padTop + plotH - totalHeight - 6)}
                          textAnchor="middle"
                          fontSize="10"
                          fontWeight={isSelectedMonth || isHovered ? "700" : "600"}
                          fill={
                            isSelectedMonth || isHovered
                              ? "var(--text)"
                              : "var(--chart-axis)"
                          }
                        >
                          Q{Math.round(point.totalGrossGtq)}
                        </text>
                      )}

                      {/* X-axis month label */}
                      <text
                        x={cx}
                        y={viewH - 8}
                        textAnchor="middle"
                        fontSize="10.5"
                        fontWeight={isSelectedMonth ? "700" : "500"}
                        fill={
                          isSelectedMonth
                            ? "var(--primary-bright)"
                            : "var(--chart-axis)"
                        }
                      >
                        {point.shortLabel}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            {/* Focused Month Summary Strip */}
            {focusedPoint && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/60 pt-2.5 text-[11px]">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-semibold text-ink capitalize">
                    {focusedPoint.longLabel}
                  </span>
                  <span className="text-muted">
                    Bruto:{" "}
                    <strong className="text-ink">
                      {formatMoney(focusedPoint.totalGrossGtq, "GTQ")}
                    </strong>
                  </span>
                  {focusedPoint.totalFeesGtq > 0 && (
                    <span className="text-warning">
                      Comisiones: −{formatMoney(focusedPoint.totalFeesGtq, "GTQ")}
                    </span>
                  )}
                  <span className="text-success font-semibold">
                    Neto: {formatMoney(focusedPoint.totalNetGtq, "GTQ")}
                  </span>
                </div>
                <span className="text-subtle">
                  {focusedPoint.paymentsCount}{" "}
                  {focusedPoint.paymentsCount === 1 ? "cobro" : "cobros"}
                </span>
              </div>
            )}
          </div>
        );
      })()}
    </section>
  );
}
