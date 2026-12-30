"use client";

import { SlidersHorizontal, TrendingDown, TrendingUp } from "lucide-react";
import { GlassCard } from "@/components/ui/Glass";
import type {
  CategoryBudgetProgressItem,
  CategoryMomComparison,
  DailySafeToSpendSnapshot,
} from "../utils/daily-safe-to-spend";

export function DailyPulseAndBudgetsCard({
  dailyPulse,
  budgets,
  momComparisons,
  fmtDisplay,
  onOpenBudgetsModal,
  onSelectCategory,
}: {
  dailyPulse: DailySafeToSpendSnapshot;
  budgets: CategoryBudgetProgressItem[];
  momComparisons: CategoryMomComparison[];
  fmtDisplay: (amountInBase: number, opts?: { signed?: boolean; compact?: boolean }) => string;
  onOpenBudgetsModal: () => void;
  onSelectCategory: (slug: string) => void;
}) {
  const pulseTone =
    dailyPulse.status === "negative_liquidity" || dailyPulse.status === "over"
      ? "text-danger-text"
      : dailyPulse.status === "tight"
        ? "text-warning"
        : dailyPulse.status === "zero_balance"
          ? "text-muted"
          : "text-ink";

  return (
    <GlassCard className="space-y-3.5 !p-4">
      {/* A) Safe-to-Spend Today Strip */}
      {dailyPulse.isCurrentMonth && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <p className="text-xs font-medium text-muted">
              Disponible para gastar hoy
            </p>
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 tabular-nums">
              <span className={`text-xl sm:text-2xl font-bold tracking-tight ${pulseTone}`}>
                {dailyPulse.status === "negative_liquidity" ||
                dailyPulse.status === "zero_balance"
                  ? fmtDisplay(0)
                  : fmtDisplay(Math.max(0, dailyPulse.remainingTodayInBase))}
              </span>
              <span className="text-xs text-subtle">
                {dailyPulse.status === "negative_liquidity"
                  ? "Tu liquidez libre a 30d está comprometida"
                  : dailyPulse.status === "zero_balance"
                    ? "Agrega saldo a tus cuentas para calcular tu cupo diario"
                    : dailyPulse.status === "over"
                      ? `Excediste tu cupo diario en ${fmtDisplay(Math.abs(dailyPulse.remainingTodayInBase))}`
                      : `Cupo diario: ${fmtDisplay(dailyPulse.dailyAllowanceInBase)} · ${dailyPulse.daysRemainingInclusive}d restantes`}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs tabular-nums shrink-0">
            <div className="rounded-xl border border-line bg-surface-soft/55 px-3 py-1.5 text-right">
              <span className="block text-[10px] text-subtle">Gastado hoy</span>
              <strong className="text-xs font-semibold text-ink">
                {fmtDisplay(dailyPulse.spentTodayInBase)}
              </strong>
            </div>
            <button
              type="button"
              onClick={onOpenBudgetsModal}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-line bg-surface-soft px-3 text-xs font-semibold text-ink hover:border-line-strong transition cursor-pointer"
            >
              <SlidersHorizontal size={13} className="text-primary-bright" aria-hidden="true" />
              <span>{budgets.length > 0 ? "Topes" : "Fijar topes"}</span>
            </button>
          </div>
        </div>
      )}

      {/* B) Category Monthly Budget Caps (if configured) */}
      {budgets.length > 0 ? (
        <div className="space-y-2 border-t border-line pt-3">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-ink">
              Topes del mes por categoría
            </span>
            <button
              type="button"
              onClick={onOpenBudgetsModal}
              className="text-[11px] font-medium text-primary-bright hover:underline cursor-pointer"
            >
              Editar topes
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {budgets.map((b) => {
              const barCls =
                b.status === "exceeded"
                  ? "bg-danger-solid"
                  : b.status === "warning"
                    ? "bg-warning"
                    : "bg-primary";
              const pctTone =
                b.status === "exceeded"
                  ? "text-danger-text font-semibold"
                  : b.status === "warning"
                    ? "text-warning font-semibold"
                    : "text-muted";

              return (
                <button
                  key={b.slug}
                  type="button"
                  onClick={() => onSelectCategory(b.slug)}
                  className="rounded-xl border border-line bg-surface-soft/45 p-2.5 text-left space-y-1.5 hover:border-line-strong transition cursor-pointer tabular-nums"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-ink truncate">{b.name}</span>
                    <span className={`shrink-0 text-[11px] ${pctTone}`}>
                      {Math.round(b.pct)}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-raised">
                    <div
                      className={`h-full rounded-full transition-[width] duration-300 ${barCls}`}
                      style={{ width: `${Math.min(100, b.pct)}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-subtle">
                    <span>
                      {fmtDisplay(b.spentInBase)} / {fmtDisplay(b.monthlyBudget)}
                    </span>
                    <span>
                      {b.remainingInBase < 0
                        ? `Excedido ${fmtDisplay(Math.abs(b.remainingInBase))}`
                        : `Quedan ${fmtDisplay(b.remainingInBase)}`}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2.5 text-xs">
          <span className="text-subtle">
            ¿Quieres recibir aviso antes de pasarte en Comida, Gasolina o Café?
          </span>
          <button
            type="button"
            onClick={onOpenBudgetsModal}
            className="font-semibold text-primary-bright hover:underline cursor-pointer"
          >
            Configurar topes del mes →
          </button>
        </div>
      )}

      {/* C) Concise Month-over-Month Category Comparison Strip */}
      {momComparisons.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 border-t border-line pt-2.5 text-[11px] tabular-nums">
          <span className="text-subtle mr-1">Vs. mes anterior:</span>
          {momComparisons.map((c) => {
            const down = c.deltaPct < 0;
            return (
              <button
                key={c.slug}
                type="button"
                onClick={() => onSelectCategory(c.slug)}
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-medium transition cursor-pointer ${
                  down
                    ? "border-success-line bg-success-soft text-success"
                    : "border-warning-line bg-warning-soft text-warning"
                }`}
              >
                {down ? (
                  <TrendingDown size={11} aria-hidden="true" />
                ) : (
                  <TrendingUp size={11} aria-hidden="true" />
                )}
                <span>
                  {c.name} {c.deltaPct > 0 ? `+${c.deltaPct}%` : `${c.deltaPct}%`}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </GlassCard>
  );
}
