"use client";

import { useMemo } from "react";
import {
  ArrowDownLeft,
  CalendarClock,
  Check,
  CheckCircle2,
  Repeat,
  Wallet,
} from "lucide-react";
import { ColibriMark } from "@/features/finance-saas/components/ColibriMark";
import { FinanceModalFrame } from "./FinanceModalFrame";
import { buildWeeklyCloseBrief } from "../engine/weekly-close-brief";
import {
  formatMoney,
  type FinanceAccountWithCycle,
  type FinanceOverviewPayload,
  type FinanceReceivableWithMetrics,
  type FinanceRecurringWithMetrics,
} from "../types";

export interface WeeklyCloseDrawerProps {
  overview: FinanceOverviewPayload;
  fmtDisplay: (
    amountInBase: number,
    options?: { signed?: boolean; compact?: boolean }
  ) => string;
  onClose: () => void;
  onPayRecurring: (item: FinanceRecurringWithMetrics) => void;
  onCollectReceivable: (item: FinanceReceivableWithMetrics) => void;
  onAdjustAccount: (acc: FinanceAccountWithCycle) => void;
  onAskColibriReview: () => void;
}

/**
 * Deterministic, zero-AI-quota 4-point weekly financial close drawer.
 * Lets users confirm variable bills, reconcile liquid balances, and log expected collections
 * in 1 tap before optionally asking Colibrí IA for strategic feedback.
 */
export function WeeklyCloseDrawer({
  overview,
  fmtDisplay,
  onClose,
  onPayRecurring,
  onCollectReceivable,
  onAdjustAccount,
  onAskColibriReview,
}: WeeklyCloseDrawerProps) {
  const brief = useMemo(() => buildWeeklyCloseBrief(overview), [overview]);

  const accountsById = useMemo(
    () => new Map(overview.accounts.map((a) => [a.id, a])),
    [overview.accounts]
  );
  const recurringById = useMemo(
    () => new Map(overview.recurring.map((r) => [r.id, r])),
    [overview.recurring]
  );
  const receivablesById = useMemo(
    () => new Map((overview.receivables ?? []).map((r) => [r.id, r])),
    [overview.receivables]
  );

  const pendingCount =
    brief.pendingVariableBills7d.length + brief.pendingReceivables7d.length;

  return (
    <FinanceModalFrame
      title="Cierre semanal rápido"
      subtitle={`Revisión de tus próximos 7 días (al ${brief.today}) · Sin consumir cuota IA.`}
      onClose={onClose}
      stickyLayout
      maxWidthClass="max-w-xl"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary min-h-11 px-4 text-xs cursor-pointer"
          >
            Listo por hoy
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onAskColibriReview();
            }}
            className="btn-primary min-h-11 px-4 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ColibriMark size={14} />
            <span>Revisar estrategia con Colibrí</span>
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        {/* 1. Upcoming 7d summary */}
        <section className="rounded-2xl border border-line bg-surface-soft/45 p-3.5 space-y-1.5 tabular-nums">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-ink inline-flex items-center gap-1.5">
              <CalendarClock size={14} className="text-primary-bright" aria-hidden="true" />
              Pagos próximos 7 días
            </h3>
            <span className="text-xs font-bold text-ink">
              {fmtDisplay(brief.upcoming7d.contado.totalInBase)}
            </span>
          </div>
          <p className="text-xs text-muted">
            {brief.upcoming7d.itemCount === 0
              ? "No tienes compromisos urgentes en los próximos 7 días."
              : `${brief.upcoming7d.itemCount} ${
                  brief.upcoming7d.itemCount === 1 ? "pago programado" : "pagos programados"
                } hasta el ${brief.upcoming7d.untilDate}.`}
            {brief.upcoming7d.hasCreditCard &&
              brief.upcoming7d.minimum.totalInBase > 0 &&
              ` Mínimos de tarjeta: ${fmtDisplay(brief.upcoming7d.minimum.totalInBase)}.`}
          </p>
        </section>

        {/* 2. Variable bills to confirm */}
        <section className="space-y-2">
          <h3 className="text-xs font-semibold text-ink inline-flex items-center gap-1.5">
            <Repeat size={14} className="text-warning" aria-hidden="true" />
            Gastos variables por confirmar ({brief.pendingVariableBills7d.length})
          </h3>
          {brief.pendingVariableBills7d.length === 0 ? (
            <p className="rounded-xl border border-line bg-surface-soft/30 px-3 py-2.5 text-xs text-muted inline-flex items-center gap-2 w-full">
              <CheckCircle2 size={14} className="text-success shrink-0" aria-hidden="true" />
              <span>Sin gastos variables pendientes esta semana.</span>
            </p>
          ) : (
            <div className="divide-y divide-line rounded-xl border border-line bg-surface-soft/35 overflow-hidden">
              {brief.pendingVariableBills7d.map((item) => {
                const fullRec = recurringById.get(item.id);
                return (
                  <div
                    key={item.id}
                    className="p-3 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-ink truncate">{item.name}</p>
                      <p className="text-[11px] text-subtle tabular-nums">
                        Vence {item.dueDate}
                        {item.referenceAmount
                          ? ` · Ref. ~${formatMoney(item.referenceAmount, item.currency)}`
                          : ""}
                      </p>
                    </div>
                    {fullRec && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onPayRecurring(fullRec);
                        }}
                        className="inline-flex min-h-11 sm:min-h-9 items-center gap-1 rounded-xl border border-primary/40 bg-primary/12 px-3 text-xs font-semibold text-primary-bright hover:bg-primary hover:text-on-primary transition shrink-0 cursor-pointer"
                      >
                        <Check size={13} aria-hidden="true" />
                        Confirmar monto
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 3. Expected receivables */}
        <section className="space-y-2">
          <h3 className="text-xs font-semibold text-ink inline-flex items-center gap-1.5">
            <ArrowDownLeft size={14} className="text-success" aria-hidden="true" />
            Cobros esperados esta semana ({brief.pendingReceivables7d.length})
          </h3>
          {brief.pendingReceivables7d.length === 0 ? (
            <p className="rounded-xl border border-line bg-surface-soft/30 px-3 py-2.5 text-xs text-muted inline-flex items-center gap-2 w-full">
              <CheckCircle2 size={14} className="text-success shrink-0" aria-hidden="true" />
              <span>No hay cobros atrasados ni por vencer en los próximos 7 días.</span>
            </p>
          ) : (
            <div className="divide-y divide-line rounded-xl border border-line bg-surface-soft/35 overflow-hidden">
              {brief.pendingReceivables7d.map((rec) => {
                const fullRec = receivablesById.get(rec.id);
                return (
                  <div
                    key={rec.id}
                    className="p-3 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-ink truncate">
                        {rec.clientName} · {rec.projectTitle}
                      </p>
                      <p className="text-[11px] text-subtle tabular-nums">
                        {rec.daysUntilExpected < 0
                          ? `Atrasado ${Math.abs(rec.daysUntilExpected)}d`
                          : rec.daysUntilExpected === 0
                            ? "Esperado hoy"
                            : `En ${rec.daysUntilExpected}d`}{" "}
                        · {formatMoney(rec.remainingAmount, rec.currency)}
                      </p>
                    </div>
                    {fullRec && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onCollectReceivable(fullRec);
                        }}
                        className="inline-flex min-h-11 sm:min-h-9 items-center gap-1 rounded-xl border border-success-line bg-success-soft px-3 text-xs font-semibold text-success hover:opacity-90 transition shrink-0 cursor-pointer"
                      >
                        Cobrar
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 4. Liquid accounts balance verification */}
        <section className="space-y-2">
          <h3 className="text-xs font-semibold text-ink inline-flex items-center gap-1.5">
            <Wallet size={14} className="text-primary-bright" aria-hidden="true" />
            Saldos líquidos a confirmar ({brief.liquidAccounts.length})
          </h3>
          {brief.liquidAccounts.length === 0 ? (
            <p className="text-xs text-subtle">Aún no tienes cuentas líquidas registradas.</p>
          ) : (
            <div className="divide-y divide-line rounded-xl border border-line bg-surface-soft/35 overflow-hidden">
              {brief.liquidAccounts.map((acc) => {
                const fullAcc = accountsById.get(acc.id);
                return (
                  <div
                    key={acc.id}
                    className="p-3 flex items-center justify-between gap-2 text-xs tabular-nums"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-ink truncate">{acc.label}</p>
                      <p className="text-xs font-bold text-ink">
                        {formatMoney(acc.balance, acc.currency)}
                      </p>
                    </div>
                    {fullAcc && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onAdjustAccount(fullAcc);
                        }}
                        className="inline-flex min-h-11 sm:min-h-9 items-center rounded-xl border border-line bg-surface-raised px-3 text-xs font-medium text-ink hover:border-line-strong transition shrink-0 cursor-pointer"
                      >
                        Ajustar saldo
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {pendingCount === 0 && brief.upcoming7d.itemCount === 0 && (
          <p className="text-xs text-success text-center font-medium">
            Tu semana está completamente al día.
          </p>
        )}
      </div>
    </FinanceModalFrame>
  );
}
