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

export function SaasSystemsBreakdown({
  systems,
  monthlyTrend,
  selectedScope,
  selectedMonth,
  onSelectScope,
  onSelectMonth,
}: SaasSystemsBreakdownProps) {
  const [trendOpen, setTrendOpen] = useState(false);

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

      {/* Collapsible 6-Month Comparative Trend */}
      {trendOpen && (
        <div className="rounded-2xl border border-line bg-surface-raised p-3.5 space-y-3 text-xs tabular-nums">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold text-ink">
                Cobros de los últimos 6 meses (hora Guatemala)
              </h3>
              <p className="text-[11px] text-subtle">
                Haz clic en cualquier mes para inspeccionar su detalle arriba.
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

          {/* Legend when viewing all systems */}
          {selectedScope === "all" && systems.length > 1 && (
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted">
              {systems.map((sys, idx) => (
                <span key={sys.scopeKey} className="inline-flex items-center gap-1.5">
                  <span
                    className={`h-2 w-2 rounded-full ${barFillClass(idx, sys.kind)}`}
                    aria-hidden="true"
                  />
                  <span>{sys.label}</span>
                </span>
              ))}
            </div>
          )}

          <div className="space-y-1.5">
            {monthlyTrend.map((point) => {
              const isSelectedMonth = point.monthKey === selectedMonth;
              const widthPct =
                point.totalGrossGtq > 0
                  ? Math.max(4, Math.round((point.totalGrossGtq / maxTrendGross) * 100))
                  : 0;

              return (
                <button
                  key={point.monthKey}
                  type="button"
                  onClick={() => onSelectMonth(point.monthKey)}
                  className={`w-full rounded-xl border px-3 py-2 text-left transition cursor-pointer grid grid-cols-[74px_1fr_auto] items-center gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 ${
                    isSelectedMonth
                      ? "border-primary bg-surface-soft/80"
                      : "border-transparent hover:border-line hover:bg-surface-soft/45"
                  }`}
                >
                  <span
                    className={`text-[11px] font-semibold capitalize ${
                      isSelectedMonth ? "text-primary-bright" : "text-ink"
                    }`}
                  >
                    {point.shortLabel}
                  </span>

                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-soft flex">
                    {widthPct > 0 &&
                      point.bySystem.map((slice, idx) => {
                        if (slice.grossGtq <= 0) return null;
                        const slicePct =
                          (slice.grossGtq / point.totalGrossGtq) * widthPct;
                        return (
                          <span
                            key={slice.scopeKey}
                            title={`${slice.label}: ${formatMoney(slice.grossGtq, "GTQ")}`}
                            className={`block h-full ${barFillClass(idx, slice.kind)}`}
                            style={{ width: `${Math.max(2, slicePct)}%` }}
                          />
                        );
                      })}
                  </div>

                  <div className="text-right min-w-[138px]">
                    <span className="font-semibold text-ink">
                      {formatMoney(point.totalGrossGtq, "GTQ")}
                    </span>
                    <span className="block text-[10px] text-subtle">
                      {point.paymentsCount > 0
                        ? `Neto ${formatMoney(point.totalNetGtq, "GTQ")} · ${point.paymentsCount} ${point.paymentsCount === 1 ? "pago" : "pagos"}`
                        : "Sin cobros"}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
