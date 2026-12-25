"use client";

import { ArrowDownLeft, Briefcase, Check, Mic, Pencil, Plus, Trash2 } from "lucide-react";
import { GlassCard } from "@/components/ui/Glass";
import {
  FINANCE_RECEIVABLE_CATEGORY_LABELS,
  formatMoney,
  type FinanceReceivableWithMetrics,
} from "../types";

export function ReceivablesSection({
  receivables,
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
  totalReceivablesInBase: number;
  receivables30dInBase: number;
  displayCur: string;
  saving: boolean;
  fmtDisplay: (amountInBase: number, opts?: { signed?: boolean; compact?: boolean }) => string;
  fmtEquivalentInDisplay: (amount: number, itemCur: string) => string;
  onNew: () => void;
  onDictate?: () => void;
  onEdit: (item: FinanceReceivableWithMetrics) => void;
  onCollect: (item: FinanceReceivableWithMetrics) => void;
  onDelete: (item: FinanceReceivableWithMetrics) => Promise<void>;
}) {
  const activeReceivables = receivables.filter(
    (r) => r.status === "pending" || r.status === "partial"
  );
  const closedReceivables = receivables.filter(
    (r) => r.status === "collected" || r.status === "cancelled"
  );

  return (
    <div className="space-y-4">
      {/* Executive Receivable Radar Summary */}
      <GlassCard className="border-success-line/50 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-success font-semibold flex items-center gap-1.5">
              <Briefcase size={13} aria-hidden="true" />
              Radar de cuentas por cobrar
            </p>
            <p className="text-xl sm:text-2xl font-bold text-ink tabular-nums mt-0.5">
              {fmtDisplay(totalReceivablesInBase)}
            </p>
            <p className="text-xs text-subtle mt-0.5 tabular-nums">
              {activeReceivables.length}{" "}
              {activeReceivables.length === 1 ? "cobro pendiente" : "cobros pendientes"}
              {receivables30dInBase > 0 && (
                <>
                  {" · "}Esperado en 30d:{" "}
                  <strong className="text-success">{fmtDisplay(receivables30dInBase)}</strong>
                </>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onNew}
            className="btn-primary !py-2 !px-3.5 text-xs inline-flex items-center gap-1.5"
          >
            <Plus size={14} aria-hidden="true" />
            Nueva cuenta por cobrar
          </button>
        </div>
      </GlassCard>

      {activeReceivables.length === 0 ? (
        <GlassCard className="text-center py-8 space-y-3">
          <Briefcase size={24} className="mx-auto text-subtle" aria-hidden="true" />
          <div className="space-y-1">
            <p className="text-sm font-medium text-ink">Sin cuentas por cobrar pendientes</p>
            <p className="text-xs text-subtle max-w-md mx-auto">
              Registra proyectos, anticipos o ventas pendientes. Al marcarlos cobrados, entran a tu capital y abren tu Plan de Reparto.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={onNew}
              className="btn-primary !py-2 !px-3.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus size={14} aria-hidden="true" />
              Nueva cuenta por cobrar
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
          {activeReceivables.map((rec) => {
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
                        {formatMoney(rec.remaining_amount, rec.currency)}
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
