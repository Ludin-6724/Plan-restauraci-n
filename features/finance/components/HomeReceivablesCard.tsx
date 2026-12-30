"use client";

import { useMemo } from "react";
import { ArrowDownLeft, ChevronRight, Repeat } from "lucide-react";
import {
  formatMoney,
  type FinanceReceivableWithMetrics,
  type FinanceRecurringWithMetrics,
} from "../types";
import { formatShortDateEs } from "@/features/finance-saas/navigation";

type UpcomingIncomingEntry =
  | {
      kind: "receivable";
      id: string;
      title: string;
      subtitle: string;
      amount: number;
      currency: string;
      sortRank: number;
      item: FinanceReceivableWithMetrics;
    }
  | {
      kind: "recurring";
      id: string;
      title: string;
      subtitle: string;
      amount: number | null;
      currency: string;
      sortRank: number;
      item: FinanceRecurringWithMetrics;
    };

export function HomeReceivablesCard({
  receivables,
  recurringIncomes,
  totalReceivablesInBase,
  receivables30dInBase,
  upcomingObligations30dInBase,
  saving,
  fmtDisplay,
  onCollectReceivable,
  onCollectRecurring,
  onViewAll,
}: {
  receivables: FinanceReceivableWithMetrics[];
  recurringIncomes: FinanceRecurringWithMetrics[];
  totalReceivablesInBase: number;
  receivables30dInBase: number;
  upcomingObligations30dInBase: number;
  saving: boolean;
  fmtDisplay: (
    amountInBase: number,
    options?: { signed?: boolean; compact?: boolean }
  ) => string;
  onCollectReceivable: (item: FinanceReceivableWithMetrics) => void;
  onCollectRecurring: (item: FinanceRecurringWithMetrics) => void;
  onViewAll: () => void;
}) {
  const activeReceivables = useMemo(
    () =>
      receivables.filter(
        (r) => r.status === "pending" || r.status === "partial"
      ),
    [receivables]
  );

  const recurringMonthlyInBase = useMemo(
    () =>
      recurringIncomes.reduce(
        (sum, r) => sum + Math.max(0, r.monthlyNormalizedInBase),
        0
      ),
    [recurringIncomes]
  );

  const recurring30dInBase = useMemo(
    () =>
      recurringIncomes
        .filter((r) => r.daysUntilDue <= 30)
        .reduce((sum, r) => sum + Math.max(0, r.amountInBase), 0),
    [recurringIncomes]
  );

  const totalIncomingPoolInBase = totalReceivablesInBase + recurringMonthlyInBase;
  const expected30dInBase = receivables30dInBase + recurring30dInBase;
  const totalCount = activeReceivables.length + recurringIncomes.length;

  const coveragePct =
    upcomingObligations30dInBase > 0 && expected30dInBase > 0
      ? Math.min(
          100,
          Math.round((expected30dInBase / upcomingObligations30dInBase) * 100)
        )
      : 0;

  const previewItems = useMemo<UpcomingIncomingEntry[]>(() => {
    const uniqueEntries: UpcomingIncomingEntry[] = activeReceivables.map((rec) => ({
      kind: "receivable",
      id: `rec-${rec.id}`,
      title: rec.client_name,
      subtitle: [
        rec.project_title,
        rec.expected_date ? formatShortDateEs(rec.expected_date) : null,
      ]
        .filter(Boolean)
        .join(" · "),
      amount: rec.remaining_amount,
      currency: rec.currency,
      sortRank: rec.daysUntilExpected ?? 999,
      item: rec,
    }));

    const recurringEntries: UpcomingIncomingEntry[] = recurringIncomes.map((inc) => ({
      kind: "recurring",
      id: `inc-${inc.id}`,
      title: inc.name,
      subtitle: `Recurrente · ${formatShortDateEs(inc.next_due_date)}`,
      amount: inc.amount,
      currency: inc.currency,
      sortRank: inc.daysUntilDue,
      item: inc,
    }));

    return [...uniqueEntries, ...recurringEntries]
      .sort((a, b) => a.sortRank - b.sortRank)
      .slice(0, 3);
  }, [activeReceivables, recurringIncomes]);

  if (totalCount === 0) return null;

  return (
    <section
      data-account-color="emerald"
      aria-label="Dinero por cobrar"
      className="home-kpi-surface rounded-2xl border p-4 space-y-3"
    >
      {/* Header: Positive Incoming Pool + Ver todos */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            aria-hidden="true"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-success-line bg-success-soft text-success"
          >
            <ArrowDownLeft size={17} />
          </span>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-ink truncate">
              Dinero por cobrar
            </h2>
            <p className="text-[11px] text-subtle tabular-nums truncate">
              {totalCount}{" "}
              {totalCount === 1 ? "pendiente" : "pendientes"}
              {expected30dInBase > 0
                ? ` · +${fmtDisplay(expected30dInBase, { compact: true })} en 30d`
                : ""}
            </p>
          </div>
        </div>

        <div className="text-right shrink-0 tabular-nums">
          <p className="text-base sm:text-lg font-bold text-success leading-tight">
            +{fmtDisplay(totalIncomingPoolInBase, { compact: true })}
          </p>
          <button
            type="button"
            onClick={onViewAll}
            className="inline-flex min-h-9 sm:min-h-7 items-center gap-0.5 text-xs font-semibold text-brand-accent hover:underline cursor-pointer"
          >
            <span>Ver todos</span>
            <ChevronRight size={13} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Subtle 30-day obligation relief bar when obligations exist */}
      {upcomingObligations30dInBase > 0 && expected30dInBase > 0 && (
        <div className="space-y-1 tabular-nums">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="text-muted">Respiro para pagos próximos 30d</span>
            <span className="font-semibold text-success">
              Cubre {coveragePct}%
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-surface-raised overflow-hidden">
            <div
              className="h-full rounded-full bg-success transition-[width] duration-300"
              style={{ width: `${Math.max(4, coveragePct)}%` }}
            />
          </div>
        </div>
      )}

      {/* Compact upcoming cobros with 1-tap Cobrar */}
      <div className="space-y-1.5">
        {previewItems.map((entry) => (
          <div
            key={entry.id}
            className="rounded-xl border border-line bg-surface-raised px-3 py-2 flex items-center justify-between gap-2"
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <p className="text-xs font-semibold text-ink truncate">
                  {entry.title}
                </p>
                {entry.kind === "recurring" && (
                  <Repeat
                    size={11}
                    aria-hidden="true"
                    className="text-brand-accent shrink-0"
                  />
                )}
              </div>
              {entry.subtitle && (
                <p className="text-[11px] text-subtle truncate">
                  {entry.subtitle}
                </p>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <span className="text-xs font-bold text-success tabular-nums">
                {entry.amount !== null && entry.amount > 0
                  ? `+${formatMoney(entry.amount, entry.currency, { compact: true })}`
                  : "Variable"}
              </span>
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  if (entry.kind === "receivable") {
                    onCollectReceivable(entry.item);
                  } else {
                    onCollectRecurring(entry.item);
                  }
                }}
                className="inline-flex min-h-10 sm:min-h-8 items-center gap-1 rounded-lg border border-success-line bg-success-soft px-2.5 text-[11px] font-semibold text-success hover:opacity-90 transition cursor-pointer disabled:opacity-50"
              >
                <ArrowDownLeft size={11} aria-hidden="true" />
                <span>Cobrar</span>
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
