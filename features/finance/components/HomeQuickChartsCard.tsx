"use client";

import { useState } from "react";
import { ArrowRight, BarChart3, PieChart, Scale } from "lucide-react";
import { GlassCard } from "@/components/ui/Glass";
import type { FinanceOverviewPayload } from "../types";
import {
  ExpenseCategoryDonut,
  MonthlyCashflowChart,
  WealthAndCoverageCard,
} from "./FinanceCharts";

type QuickChartTab = "flujo" | "gastos" | "balance";

export function HomeQuickChartsCard({
  overview,
  activeMonth,
  monthLabel,
  isSaasCustomer = false,
  fmtDisplay,
  onSelectMonth,
  onSelectCategory,
  onNavigateTab,
  onOpenFullAnalysis,
}: {
  overview: FinanceOverviewPayload;
  activeMonth: string;
  monthLabel: string;
  isSaasCustomer?: boolean;
  fmtDisplay: (
    amountInBase: number,
    options?: { signed?: boolean; compact?: boolean }
  ) => string;
  onSelectMonth: (monthYm: string) => void;
  onSelectCategory: (slug: string) => void;
  onNavigateTab: (tab: "tarjetas" | "deudas" | "inversiones") => void;
  onOpenFullAnalysis?: () => void;
}) {
  const [chartTab, setChartTab] = useState<QuickChartTab>("flujo");

  return (
    <div id="home-quick-charts" className="scroll-mt-20">
    <GlassCard className="space-y-3.5 !p-4">
      {/* Unified 1-tap Chart Switcher Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Cambiar gráfica en Inicio"
          className="grid grid-cols-3 sm:inline-flex w-full sm:w-auto rounded-xl border border-line bg-surface-soft p-1 gap-1"
        >
          {(
            [
              { id: "flujo" as const, label: "Flujo 6m", Icon: BarChart3 },
              { id: "gastos" as const, label: "Gastos", Icon: PieChart },
              { id: "balance" as const, label: "Balance", Icon: Scale },
            ] as const
          ).map((item) => {
            const active = chartTab === item.id;
            const Icon = item.Icon;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setChartTab(item.id)}
                className={`min-h-10 sm:min-h-8 inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition cursor-pointer ${
                  active
                    ? "bg-primary text-on-primary shadow-sm"
                    : "text-muted hover:text-ink"
                }`}
              >
                <Icon size={13} aria-hidden="true" className="shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>

        {onOpenFullAnalysis && (
          <button
            type="button"
            onClick={onOpenFullAnalysis}
            className="inline-flex min-h-10 sm:min-h-8 items-center gap-1 text-xs font-semibold text-primary-bright hover:underline cursor-pointer ml-auto"
          >
            <span>Análisis completo</span>
            <ArrowRight size={12} aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Active Chart Body (embedded without nested card border) */}
      <div>
        {chartTab === "flujo" && (
          <MonthlyCashflowChart
            embedded
            series={overview.monthlyTrend ?? []}
            activeMonth={activeMonth}
            fmtDisplay={fmtDisplay}
            onSelectMonth={onSelectMonth}
          />
        )}

        {chartTab === "gastos" && (
          <ExpenseCategoryDonut
            embedded
            categories={overview.expensesByCategory ?? []}
            totalExpenseInBase={overview.summary.monthExpenseInBase ?? 0}
            monthLabel={monthLabel}
            fmtDisplay={fmtDisplay}
            onSelectCategory={onSelectCategory}
          />
        )}

        {chartTab === "balance" && (
          <WealthAndCoverageCard
            embedded
            overview={overview}
            isSaasCustomer={isSaasCustomer}
            fmtDisplay={fmtDisplay}
            onNavigateTab={onNavigateTab}
          />
        )}
      </div>
    </GlassCard>
    </div>
  );
}
