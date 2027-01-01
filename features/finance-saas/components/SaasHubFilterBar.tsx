"use client";

import { Boxes, Calendar, ChevronLeft, ChevronRight, Layers } from "lucide-react";
import {
  formatMonthLongEs,
  shiftMonthKey,
  type SaasSystemBreakdown,
  type SaasSystemScope,
} from "../utils/saas-hub-metrics";

interface SaasHubFilterBarProps {
  systems: SaasSystemBreakdown[];
  selectedScope: SaasSystemScope;
  onSelectScope: (scope: SaasSystemScope) => void;
  selectedMonth: string;
  currentMonthGt: string;
  onSelectMonth: (monthKey: string) => void;
  loadingMonth?: boolean;
}

export function SaasHubFilterBar({
  systems,
  selectedScope,
  onSelectScope,
  selectedMonth,
  currentMonthGt,
  onSelectMonth,
  loadingMonth = false,
}: SaasHubFilterBarProps) {
  const totalClients = systems.reduce((sum, s) => sum + s.totalClients, 0);
  const totalAttention = systems.reduce((sum, s) => sum + s.attentionCount, 0);
  const canGoNext = selectedMonth < currentMonthGt;
  const isCurrentMonth = selectedMonth === currentMonthGt;

  return (
    <div
      aria-label="Filtros globales de sistema SaaS y mes"
      className="rounded-2xl border border-line bg-surface-raised px-3 py-2.5 flex flex-wrap items-center justify-between gap-2.5"
    >
      {/* Left: System Scope Switcher */}
      <div
        role="group"
        aria-label="Seleccionar sistema SaaS"
        className="flex flex-wrap items-center gap-1.5 tabular-nums"
      >
        <button
          type="button"
          aria-pressed={selectedScope === "all"}
          onClick={() => onSelectScope("all")}
          className={`min-h-8 rounded-full border px-3 text-xs font-medium transition inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 ${
            selectedScope === "all"
              ? "border-primary bg-primary/14 text-primary-bright font-semibold"
              : "border-line bg-surface-soft text-muted hover:text-ink hover:border-line-strong"
          }`}
        >
          <Layers size={12} aria-hidden="true" />
          <span>Todos los SaaS</span>
          <span
            className={`text-[10px] ${
              selectedScope === "all" ? "text-primary-bright" : "text-subtle"
            }`}
          >
            {totalClients}
          </span>
          {totalAttention > 0 && selectedScope !== "all" && (
            <span
              className="h-1.5 w-1.5 rounded-full bg-warning"
              aria-hidden="true"
            />
          )}
        </button>

        {systems.map((sys) => {
          const active = selectedScope === sys.scopeKey;
          return (
            <button
              key={sys.scopeKey}
              type="button"
              aria-pressed={active}
              onClick={() => onSelectScope(sys.scopeKey)}
              className={`min-h-8 rounded-full border px-3 text-xs font-medium transition inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 ${
                active
                  ? "border-primary bg-primary/14 text-primary-bright font-semibold"
                  : "border-line bg-surface-soft text-muted hover:text-ink hover:border-line-strong"
              }`}
            >
              {sys.kind !== "colibri" && <Boxes size={12} aria-hidden="true" />}
              <span>{sys.label}</span>
              <span
                className={`text-[10px] ${
                  active ? "text-primary-bright" : "text-subtle"
                }`}
              >
                {sys.totalClients}
              </span>
              {sys.attentionCount > 0 && (
                <span
                  title={`${sys.attentionCount} requiere atención`}
                  className="rounded-full bg-warning-soft px-1.5 text-[10px] font-bold text-warning"
                >
                  {sys.attentionCount}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Right: Guatemala Month Picker */}
      <div className="flex flex-wrap items-center gap-1.5 shrink-0 tabular-nums">
        <div className="inline-flex items-center rounded-xl border border-line bg-surface-soft p-0.5">
          <button
            type="button"
            disabled={loadingMonth}
            aria-label="Mes anterior"
            title="Mes anterior"
            onClick={() => onSelectMonth(shiftMonthKey(selectedMonth, -1))}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-surface-raised hover:text-ink transition cursor-pointer disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
          >
            <ChevronLeft size={14} aria-hidden="true" />
          </button>

          <label className="relative inline-flex items-center gap-1.5 px-2 text-xs font-semibold text-ink">
            <Calendar size={12} className="text-muted shrink-0" aria-hidden="true" />
            <span className="sr-only">Seleccionar mes de análisis (hora Guatemala)</span>
            <input
              type="month"
              aria-label="Mes de análisis (hora Guatemala)"
              value={selectedMonth}
              max={currentMonthGt}
              disabled={loadingMonth}
              onChange={(e) => {
                if (/^\d{4}-\d{2}$/.test(e.target.value)) {
                  onSelectMonth(e.target.value);
                }
              }}
              className="bg-transparent text-xs font-semibold text-ink outline-none cursor-pointer w-[112px] disabled:opacity-50"
            />
          </label>

          <button
            type="button"
            disabled={loadingMonth || !canGoNext}
            aria-label="Mes siguiente"
            title={canGoNext ? "Mes siguiente" : "Ya estás en el mes actual"}
            onClick={() => {
              if (canGoNext) onSelectMonth(shiftMonthKey(selectedMonth, 1));
            }}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-surface-raised hover:text-ink transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
          >
            <ChevronRight size={14} aria-hidden="true" />
          </button>
        </div>

        {!isCurrentMonth && (
          <button
            type="button"
            disabled={loadingMonth}
            onClick={() => onSelectMonth(currentMonthGt)}
            className="min-h-8 rounded-xl border border-line bg-surface-soft px-2.5 text-[11px] font-medium text-primary-bright hover:border-line-strong transition cursor-pointer"
          >
            Volver a {formatMonthLongEs(currentMonthGt).split(" ")[0]}
          </button>
        )}
      </div>
    </div>
  );
}
