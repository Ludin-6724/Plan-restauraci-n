"use client";

import { useMemo, useState } from "react";
import {
  ArrowDownLeft,
  Briefcase,
  Check,
  HandCoins,
  Mic,
  Pencil,
  Plus,
  Repeat,
  Trash2,
} from "lucide-react";
import { GlassCard } from "@/components/ui/Glass";
import {
  FINANCE_RECEIVABLE_CATEGORY_LABELS,
  FINANCE_RECURRING_FREQUENCY_LABELS,
  formatMoney,
  type FinanceReceivableCategory,
  type FinanceReceivableWithMetrics,
  type FinanceRecurringWithMetrics,
} from "../types";

type ReceivableGroupFilter = "all" | "work_sales" | "owed_to_me";

function isWorkOrSalesCategory(cat: FinanceReceivableCategory): boolean {
  return cat === "project" || cat === "retainer" || cat === "sale";
}

export function ReceivablesSection({
  receivables,
  recurringIncomes = [],
  totalReceivablesInBase,
  receivables30dInBase,
  displayCur,
  saving,
  fmtDisplay,
  fmtEquivalentInDisplay,
  onNew,
  onDictate,
  onEdit,
  onCollect,
  onDelete,
}: {
  receivables: FinanceReceivableWithMetrics[];
  recurringIncomes?: FinanceRecurringWithMetrics[];
  totalReceivablesInBase: number;
  receivables30dInBase: number;
  displayCur: string;
  saving: boolean;
  fmtDisplay: (amountInBase: number, opts?: { signed?: boolean; compact?: boolean }) => string;
  fmtEquivalentInDisplay: (amount: number, itemCur: string) => string;
  onNew: (defaultCategory?: FinanceReceivableCategory) => void;
  onDictate?: () => void;
  onEdit: (item: FinanceReceivableWithMetrics) => void;
  onCollect: (item: FinanceReceivableWithMetrics) => void;
  onDelete: (item: FinanceReceivableWithMetrics) => Promise<void>;
}) {
  const [groupFilter, setGroupFilter] = useState<ReceivableGroupFilter>("all");

  const activeReceivables = useMemo(
    () => receivables.filter((r) => r.status === "pending" || r.status === "partial"),
    [receivables]
  );
  const closedReceivables = useMemo(
    () => receivables.filter((r) => r.status === "collected" || r.status === "cancelled"),
    [receivables]
  );

  const workSalesItems = useMemo(
    () => activeReceivables.filter((r) => isWorkOrSalesCategory(r.category)),
    [activeReceivables]
  );
  const owedToMeItems = useMemo(
    () => activeReceivables.filter((r) => !isWorkOrSalesCategory(r.category)),
    [activeReceivables]
  );

  const workSalesTotalInBase = useMemo(
    () => workSalesItems.reduce((sum, r) => sum + Math.max(0, r.remainingInBase), 0),
    [workSalesItems]
  );
  const owedToMeTotalInBase = useMemo(
    () => owedToMeItems.reduce((sum, r) => sum + Math.max(0, r.remainingInBase), 0),
    [owedToMeItems]
  );

  const visibleActive = useMemo(() => {
    if (groupFilter === "work_sales") return workSalesItems;
    if (groupFilter === "owed_to_me") return owedToMeItems;
    return activeReceivables;
  }, [groupFilter, workSalesItems, owedToMeItems, activeReceivables]);

  return (
    <div className="space-y-4">
      {/* Executive Incoming Cashflow Header (strictly incoming, never mixed with debts) */}
      <GlassCard className="border-success-line/50 space-y-3.5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-0.5">
            <p className="text-[11px] uppercase tracking-wider text-success font-semibold flex items-center gap-1.5">
              <Briefcase size={13} aria-hidden="true" />
              Próximos ingresos · Cuentas por cobrar
            </p>
            <p className="text-2xl sm:text-3xl font-bold text-ink tabular-nums tracking-tight">
              {fmtDisplay(totalReceivablesInBase)}
            </p>
            <p className="text-xs text-subtle tabular-nums">
              {activeReceivables.length}{" "}
              {activeReceivables.length === 1 ? "ingreso pendiente" : "ingresos pendientes"}
              {receivables30dInBase > 0 && (
                <>
                  {" · "}Esperado en 30d:{" "}
                  <strong className="text-success">{fmtDisplay(receivables30dInBase)}</strong>
                </>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onNew("project")}
              className="btn-primary !py-2 !px-3 text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus size={14} aria-hidden="true" />
              Cobro de proyecto / venta
            </button>
            <button
              type="button"
              onClick={() => onNew("personal_loan")}
              className="btn-secondary !py-2 !px-3 text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <HandCoins size={13} aria-hidden="true" />
              Dinero que me deben
            </button>
          </div>
        </div>

        {/* Clean breakdown between the 2 incoming types */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 pt-1 tabular-nums">
          <button
            type="button"
            onClick={() =>
              setGroupFilter((prev) => (prev === "work_sales" ? "all" : "work_sales"))
            }
            className={`rounded-xl border px-3 py-2.5 text-left transition cursor-pointer ${
              groupFilter === "work_sales"
                ? "border-primary bg-primary/8"
                : "border-line bg-surface-soft/45 hover:border-line-strong"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-muted">
                Proyectos, servicios y ventas
              </span>
              <span className="text-[10px] font-mono text-subtle">
                {workSalesItems.length}
              </span>
            </div>
            <p className="text-base font-bold text-ink mt-0.5">
              {fmtDisplay(workSalesTotalInBase)}
            </p>
            <p className="text-[10px] text-subtle">
              Cobros que gestionas para recibir ingreso
            </p>
          </button>

          <button
            type="button"
            onClick={() =>
              setGroupFilter((prev) => (prev === "owed_to_me" ? "all" : "owed_to_me"))
            }
            className={`rounded-xl border px-3 py-2.5 text-left transition cursor-pointer ${
              groupFilter === "owed_to_me"
                ? "border-primary bg-primary/8"
                : "border-line bg-surface-soft/45 hover:border-line-strong"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-muted">
                Dinero que me deben / reembolsos
              </span>
              <span className="text-[10px] font-mono text-subtle">
                {owedToMeItems.length}
              </span>
            </div>
            <p className="text-base font-bold text-ink mt-0.5">
              {fmtDisplay(owedToMeTotalInBase)}
            </p>
            <p className="text-[10px] text-subtle">
              Préstamos hechos a terceros o pagos que te deben
            </p>
          </button>
        </div>
      </GlassCard>

      {/* Segmented Filter */}
      {activeReceivables.length > 0 && (
        <div
          role="tablist"
          aria-label="Filtrar cuentas por cobrar"
          className="inline-flex flex-wrap rounded-xl border border-line bg-surface-soft p-1 gap-1"
        >
          {(
            [
              { id: "all", label: `Todos (${activeReceivables.length})` },
              { id: "work_sales", label: `Proyectos y ventas (${workSalesItems.length})` },
              { id: "owed_to_me", label: `Me deben (${owedToMeItems.length})` },
            ] as const
          ).map((item) => {
            const active = groupFilter === item.id;
            return (
              <button
                key={item.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setGroupFilter(item.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  active
                    ? "bg-primary text-on-primary shadow-sm"
                    : "text-muted hover:text-ink"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      )}

      {visibleActive.length === 0 ? (
        <GlassCard className="text-center py-8 space-y-3">
          <Briefcase size={24} className="mx-auto text-subtle" aria-hidden="true" />
          <div className="space-y-1">
            <p className="text-sm font-medium text-ink">
              {activeReceivables.length === 0
                ? "Aún no tienes ingresos por cobrar registrados"
                : "Sin registros en esta categoría"}
            </p>
            <p className="text-xs text-subtle max-w-md mx-auto">
              Registra proyectos/ventas que debes cobrar o dinero que otras personas te deben pagar. Al cobrarlo, se suma a tu cuenta y abre tu Plan de Reparto.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() =>
                onNew(groupFilter === "owed_to_me" ? "personal_loan" : "project")
              }
              className="btn-primary !py-2 !px-3.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus size={14} aria-hidden="true" />
              Agregar por cobrar
            </button>
            {onDictate && (
              <button
                type="button"
                onClick={onDictate}
                className="btn-secondary !py-2 !px-3.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Mic size={13} aria-hidden="true" />
                Dictar a Colibrí
              </button>
            )}
          </div>
        </GlassCard>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {visibleActive.map((rec) => {
            const dueTone =
              rec.daysUntilExpected === null
                ? "border-line bg-surface-soft text-muted"
                : rec.daysUntilExpected < 0
                  ? "border-danger-line bg-danger-soft text-danger-text"
                  : rec.daysUntilExpected <= 2
                    ? "border-warning-line bg-warning-soft text-warning"
                    : "border-success-line/60 bg-success-soft/50 text-success";
            const dueLabel =
              rec.daysUntilExpected === null
                ? "Sin fecha estimada"
                : rec.daysUntilExpected < 0
                  ? `Atrasado ${Math.abs(rec.daysUntilExpected)}d`
                  : rec.daysUntilExpected === 0
                    ? "Esperado hoy"
                    : rec.daysUntilExpected === 1
                      ? "Esperado mañana"
                      : `En ${rec.daysUntilExpected}d`;

            return (
              <GlassCard key={rec.id} className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h4 className="text-sm font-semibold text-ink truncate">
                        {rec.client_name}
                      </h4>
                      <span className="rounded-full border border-line bg-surface-soft px-2 py-0.5 text-[10px] text-muted">
                        {FINANCE_RECEIVABLE_CATEGORY_LABELS[rec.category]}
                      </span>
                    </div>
                    <p className="text-xs text-subtle truncate mt-0.5">{rec.project_title}</p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold tabular-nums ${dueTone}`}
                  >
                    {dueLabel}
                  </span>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2 tabular-nums">
                    <span className="text-xs text-muted">Por cobrar</span>
                    <div className="text-right">
                      <span className="text-base font-bold text-success">
                        +{formatMoney(rec.remaining_amount, rec.currency)}
                      </span>
                      {rec.currency !== displayCur && (
                        <span className="ml-1.5 text-[11px] text-subtle">
                          ≈ {fmtEquivalentInDisplay(rec.remaining_amount, rec.currency)}
                        </span>
                      )}
                    </div>
                  </div>
                  {rec.received_amount > 0 && (
                    <div className="space-y-1">
                      <div className="h-1.5 w-full rounded-full bg-surface-soft overflow-hidden">
                        <div
                          className="h-full rounded-full bg-success transition-all"
                          style={{ width: `${Math.min(100, rec.progressPct)}%` }}
                        />
                      </div>
                      <p className="text-[11px] text-subtle tabular-nums flex items-center justify-between">
                        <span>
                          Cobrado: {formatMoney(rec.received_amount, rec.currency)} ({rec.progressPct}%)
                        </span>
                        <span>Total: {formatMoney(rec.original_amount, rec.currency)}</span>
                      </p>
                    </div>
                  )}
                  {rec.expected_date && (
                    <p className="text-[11px] text-subtle tabular-nums">
                      Fecha esperada: {rec.expected_date}
                    </p>
                  )}
                  {rec.notes && (
                    <p className="text-[11px] text-muted line-clamp-2">{rec.notes}</p>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-line">
                  <button
                    type="button"
                    onClick={() => onCollect(rec)}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-primary px-3 py-1.5 text-xs font-semibold text-on-primary hover:opacity-95 transition cursor-pointer"
                  >
                    <ArrowDownLeft size={13} aria-hidden="true" />
                    Registrar cobro
                  </button>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onEdit(rec)}
                      aria-label={`Editar cobro de ${rec.client_name}`}
                      className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-ink transition cursor-pointer"
                    >
                      <Pencil size={13} />
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void onDelete(rec)}
                      aria-label={`Eliminar cobro de ${rec.client_name}`}
                      className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-danger-text transition cursor-pointer"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              </GlassCard>
            );
          })}
        </div>
      )}

      {/* Optional Recurring Expected Incomes block (keeps all incoming cashflow unified) */}
      {recurringIncomes.length > 0 && (
        <GlassCard className="space-y-2.5">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-primary-bright flex items-center gap-1.5">
            <Repeat size={13} aria-hidden="true" />
            Ingresos recurrentes programados ({recurringIncomes.length})
          </h4>
          <div className="divide-y divide-line">
            {recurringIncomes.map((inc) => (
              <div
                key={inc.id}
                className="py-2 flex items-center justify-between gap-2 text-xs tabular-nums"
              >
                <div className="min-w-0">
                  <p className="font-medium text-ink truncate">{inc.name}</p>
                  <p className="text-[11px] text-subtle">
                    {FINANCE_RECURRING_FREQUENCY_LABELS[inc.frequency]} · Próximo:{" "}
                    {inc.next_due_date}
                  </p>
                </div>
                <span className="font-semibold text-success shrink-0">
                  +{formatMoney(inc.effectiveAmount, inc.currency)}
                </span>
              </div>
            ))}
          </div>
        </GlassCard>
      )}

      {closedReceivables.length > 0 && (
        <GlassCard className="space-y-2.5">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-success flex items-center gap-1.5">
            <Check size={13} aria-hidden="true" />
            Cobros completados ({closedReceivables.length})
          </h4>
          <div className="divide-y divide-line">
            {closedReceivables.map((rec) => (
              <div
                key={rec.id}
                className="py-2 flex items-center justify-between gap-2 text-xs opacity-75"
              >
                <div className="min-w-0">
                  <p className="font-medium text-ink truncate">
                    {rec.client_name} · {rec.project_title}
                  </p>
                  <p className="text-[11px] text-subtle tabular-nums">
                    {formatMoney(rec.original_amount, rec.currency)} ·{" "}
                    {rec.status === "cancelled" ? "Cancelado" : "Cobrado 100%"}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void onDelete(rec)}
                  aria-label="Eliminar cobro completado"
                  className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-danger-text transition cursor-pointer"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>
        </GlassCard>
      )}
    </div>
  );
}
