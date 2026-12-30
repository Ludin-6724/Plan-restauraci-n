"use client";

import { useMemo, useState } from "react";
import { Check, Loader2, ShieldCheck, SlidersHorizontal, Wallet } from "lucide-react";
import { FinanceModalFrame } from "./FinanceModalFrame";
import {
  formatAccountDisplayName,
  formatMoney,
  type FinanceAccountWithCycle,
  type FinanceOverviewPayload,
} from "../types";
import {
  buildIncomeAutopilotPlan,
  computeAutopilotSelectionSummary,
  type IncomeAutopilotStep,
} from "../engine/income-autopilot";

export interface ExecuteAutopilotPayload {
  sourceAccountId: string | null;
  txDate: string;
  steps: Array<{
    id: string;
    bucket:
      | "giving"
      | "card_minimum"
      | "card_overlimit"
      | "card_contado"
      | "card_principal"
      | "recurring_essential"
      | "person_installment"
      | "person_snowball";
    targetKind: "giving" | "card" | "debt" | "recurring";
    targetId: string | null;
    label: string;
    amountInBase: number;
  }>;
}

export interface IncomeAutopilotModalProps {
  overview: FinanceOverviewPayload;
  incomeAmountInBase: number;
  initialSourceAccountId?: string | null;
  incomeLabel?: string;
  today: string;
  saving: boolean;
  isSaasCustomer?: boolean;
  fmtDisplay: (
    amountInBase: number,
    options?: { signed?: boolean; compact?: boolean }
  ) => string;
  onClose: () => void;
  onExecute: (payload: ExecuteAutopilotPayload) => Promise<{
    ok?: boolean;
    executedCount?: number;
    failedCount?: number;
    totalExecutedInBase?: number;
  }>;
  onDone: (message: string) => void;
}

export function IncomeAutopilotModal({
  overview,
  incomeAmountInBase,
  initialSourceAccountId,
  incomeLabel,
  today,
  saving,
  isSaasCustomer = false,
  fmtDisplay,
  onClose,
  onExecute,
  onDone,
}: IncomeAutopilotModalProps) {
  const baseCur = overview.preferences.base_currency || "GTQ";
  const liquidAccounts: FinanceAccountWithCycle[] = useMemo(
    () =>
      overview.accounts.filter(
        (a) =>
          a.is_active &&
          (a.account_type === "checking" ||
            a.account_type === "savings" ||
            a.account_type === "cash")
      ),
    [overview.accounts]
  );

  const configuredGivingPct =
    overview.preferences.giving_pct ?? (isSaasCustomer ? 0 : 10);
  const [includeGiving, setIncludeGiving] = useState(configuredGivingPct > 0);

  const plan = useMemo(
    () =>
      buildIncomeAutopilotPlan({
        overview,
        incomeAmountInBase,
        sourceAccountId: initialSourceAccountId ?? null,
        includeGiving,
        isSaasCustomer,
      }),
    [overview, incomeAmountInBase, initialSourceAccountId, includeGiving, isSaasCustomer]
  );

  const [sourceAccountId, setSourceAccountId] = useState<string>(
    initialSourceAccountId &&
      liquidAccounts.some((a) => a.id === initialSourceAccountId)
      ? initialSourceAccountId
      : (plan.sourceAccountId ?? "")
  );

  // Per-step overrides (selection + custom base amount) keyed by step.id
  const [selectedMap, setSelectedMap] = useState<Record<string, boolean>>({});
  const [amountMap, setAmountMap] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const effectiveExecutableRows = useMemo(
    () =>
      plan.executableSteps.map((step) => {
        const selected =
          selectedMap[step.id] !== undefined
            ? selectedMap[step.id]!
            : step.defaultSelected;
        const rawInput =
          amountMap[step.id] !== undefined
            ? amountMap[step.id]!
            : String(step.allocatedInBase);
        const parsedAmt = Number(rawInput);
        const amountInBase =
          Number.isFinite(parsedAmt) && parsedAmt >= 0 ? parsedAmt : 0;
        return {
          step,
          selected,
          rawInput,
          amountInBase,
        };
      }),
    [plan.executableSteps, selectedMap, amountMap]
  );

  const selectionSummary = useMemo(
    () =>
      computeAutopilotSelectionSummary(
        effectiveExecutableRows.map((r) => ({
          selected: r.selected,
          amountInBase: r.amountInBase,
        })),
        plan.incomingAmountInBase
      ),
    [effectiveExecutableRows, plan.incomingAmountInBase]
  );

  const handleApply = async () => {
    const toExecute = effectiveExecutableRows.filter(
      (r) => r.selected && r.amountInBase > 0.009
    );
    if (toExecute.length === 0) {
      onClose();
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const payload: ExecuteAutopilotPayload = {
        sourceAccountId: sourceAccountId || null,
        txDate: today,
        steps: toExecute.map(({ step, amountInBase }) => ({
          id: step.id,
          bucket: step.bucket as ExecuteAutopilotPayload["steps"][number]["bucket"],
          targetKind:
            step.targetKind as ExecuteAutopilotPayload["steps"][number]["targetKind"],
          targetId: step.targetId,
          label: step.label,
          amountInBase,
        })),
      };

      const res = await onExecute(payload);
      const okCount = res.executedCount ?? toExecute.length;
      const failCount = res.failedCount ?? 0;
      const executedAmt = res.totalExecutedInBase ?? selectionSummary.selectedTotalInBase;
      if (failCount > 0) {
        setError(
          `Se aplicaron ${okCount} ${okCount === 1 ? "pago" : "pagos"} (${fmtDisplay(executedAmt)}), pero ${failCount} ${failCount === 1 ? "falló" : "fallaron"}. Revisa tus movimientos antes de volver a intentar para evitar pagos duplicados.`
        );
        return;
      }
      onDone(
        `Plan de reparto aplicado: ${okCount} ${okCount === 1 ? "pago ejecutado" : "pagos ejecutados"} (${fmtDisplay(executedAmt)}).`
      );
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudo ejecutar el plan de reparto."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const allocatedPct =
    plan.incomingAmountInBase > 0
      ? Math.min(100, Math.round((selectionSummary.selectedTotalInBase / plan.incomingAmountInBase) * 100))
      : 0;

  const setAllSelected = (checked: boolean) => {
    const next: Record<string, boolean> = {};
    for (const step of plan.executableSteps) {
      next[step.id] = checked;
    }
    setSelectedMap(next);
  };

  const renderExecutableRow = (row: {
    step: IncomeAutopilotStep;
    selected: boolean;
    rawInput: string;
    amountInBase: number;
  }) => {
    const { step, selected, rawInput } = row;
    return (
      <div
        key={step.id}
        className={`rounded-xl border p-2.5 transition ${
          selected
            ? "border-primary/45 bg-primary/8"
            : "border-line bg-surface-soft/35 opacity-75"
        }`}
      >
        <div className="flex items-center gap-2">
          <button
            type="button"
            role="checkbox"
            aria-checked={selected}
            aria-label={`Incluir ${step.label}`}
            onClick={() =>
              setSelectedMap((prev) => ({ ...prev, [step.id]: !selected }))
            }
            className="flex min-h-11 flex-1 min-w-0 items-start gap-2.5 py-1 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-lg"
          >
            <span
              aria-hidden="true"
              className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition ${
                selected
                  ? "border-primary bg-primary text-on-primary"
                  : "border-line bg-surface-raised text-transparent"
              }`}
            >
              <Check size={13} strokeWidth={2.75} />
            </span>

            <span className="min-w-0 flex-1">
              <span className="block text-xs font-semibold text-ink leading-snug">
                {step.label}
              </span>
              <span className="block text-[11px] text-subtle leading-snug mt-0.5">
                {step.impactNote}
              </span>
              {step.nativeCurrency !== baseCur && (
                <span className="block text-[10px] font-mono text-primary-bright mt-0.5">
                  Destino en {step.nativeCurrency} (≈{" "}
                  {formatMoney(step.nativeAmount, step.nativeCurrency)})
                </span>
              )}
            </span>
          </button>

          <div className="w-28 shrink-0">
            <label className="sr-only" htmlFor={`autopilot-amt-${step.id}`}>
              Monto en {baseCur} para {step.label}
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-subtle">
                {baseCur === "GTQ" ? "Q" : "$"}
              </span>
              <input
                id={`autopilot-amt-${step.id}`}
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                disabled={!selected || submitting}
                value={rawInput}
                onChange={(e) =>
                  setAmountMap((prev) => ({ ...prev, [step.id]: e.target.value }))
                }
                className="input-field !py-1.5 !pl-6 !pr-2 text-right text-xs font-bold tabular-nums"
              />
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <FinanceModalFrame
      stickyLayout
      ariaLabel="Plan de reparto automático"
      onClose={onClose}
      title={
        <span className="block">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-primary-bright flex items-center gap-1.5">
            <SlidersHorizontal size={12} aria-hidden="true" />
            Autopilot de Ingresos
          </span>
          <span className="block text-base font-bold text-ink mt-0.5 tabular-nums">
            Entraron {fmtDisplay(plan.incomingAmountInBase)}
            {incomeLabel ? ` · ${incomeLabel}` : ""}
          </span>
        </span>
      }
      subtitle="Revisa o ajusta los montos y aplica tus pagos prioritarios en 1 toque."
      footer={
        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-xs tabular-nums">
            <span className="text-muted">Restante libre de este ingreso</span>
            <span
              className={`font-bold ${
                selectionSummary.exceedsIncoming ? "text-danger-text" : "text-success"
              }`}
            >
              {fmtDisplay(selectionSummary.remainingInAccountInBase)}
            </span>
          </div>

          {selectionSummary.exceedsIncoming && (
            <p className="text-[11px] text-warning">
              Los pagos marcados superan este ingreso; la diferencia se cubrirá con tu saldo actual.
            </p>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="btn-secondary flex-1 min-h-11 text-xs cursor-pointer"
            >
              Omitir por ahora
            </button>
            <button
              type="button"
              disabled={
                submitting ||
                saving ||
                selectionSummary.selectedCount === 0
              }
              onClick={() => void handleApply()}
              className="btn-primary flex-[1.5] min-h-11 text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  Aplicando…
                </>
              ) : (
                <>
                  <Check size={14} aria-hidden="true" />
                  Aplicar {selectionSummary.selectedCount}{" "}
                  {selectionSummary.selectedCount === 1 ? "pago" : "pagos"} ·{" "}
                  {fmtDisplay(selectionSummary.selectedTotalInBase, { compact: true })}
                </>
              )}
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Slim Allocation Progress Strip */}
        <div className="rounded-xl border border-line bg-surface-soft/35 px-3.5 py-2.5 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] tabular-nums">
            <span className="text-muted">
              Asignado: <strong className="text-ink">{allocatedPct}%</strong>
            </span>
            <span className="text-subtle">
              Libre:{" "}
              <strong
                className={
                  selectionSummary.exceedsIncoming ? "text-danger-text" : "text-success"
                }
              >
                {fmtDisplay(selectionSummary.remainingInAccountInBase)}
              </strong>
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-surface-soft overflow-hidden">
            <div
              className={`h-full rounded-full transition-[width] duration-200 ${
                selectionSummary.exceedsIncoming ? "bg-warning" : "bg-primary"
              }`}
              style={{ width: `${allocatedPct}%` }}
            />
          </div>
        </div>

        <div className="space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-danger-line bg-danger-soft/50 px-3 py-2 text-xs text-danger-text"
            >
              {error}
            </div>
          )}

          {/* Source liquid account + giving toggle */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-muted flex items-center gap-1">
                <Wallet size={11} aria-hidden="true" />
                Descontar pagos desde
              </span>
              <select
                value={sourceAccountId}
                onChange={(e) => setSourceAccountId(e.target.value)}
                className="input-field !py-2 text-xs"
              >
                <option value="">Sin descontar de cuenta</option>
                {liquidAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {formatAccountDisplayName(acc)} (
                    {formatMoney(acc.current_balance, acc.currency)})
                  </option>
                ))}
              </select>
            </label>

            {configuredGivingPct > 0 && (
              <div className="flex items-end">
                <label className="w-full min-h-11 rounded-xl border border-line bg-surface-soft/45 px-3 py-2 flex items-center justify-between gap-2 text-xs cursor-pointer">
                  <span className="font-medium text-ink">
                    {isSaasCustomer
                      ? `Aplicar apartado (${configuredGivingPct}%)`
                      : `Apartar diezmo (${configuredGivingPct}%)`}
                  </span>
                  <input
                    type="checkbox"
                    checked={includeGiving}
                    onChange={(e) => setIncludeGiving(e.target.checked)}
                    className="h-5 w-5 shrink-0 accent-primary"
                  />
                </label>
              </div>
            )}
          </div>

          {/* Executable payment steps */}
          {effectiveExecutableRows.length > 0 ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-subtle">
                  Pagos a ejecutar ahora ({selectionSummary.selectedCount}/
                  {effectiveExecutableRows.length})
                </p>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() =>
                      setAllSelected(
                        selectionSummary.selectedCount < effectiveExecutableRows.length
                      )
                    }
                    className="inline-flex min-h-9 items-center rounded-lg px-2 text-xs font-medium text-muted hover:text-primary-bright hover:bg-hover cursor-pointer"
                  >
                    {selectionSummary.selectedCount < effectiveExecutableRows.length
                      ? "Todos"
                      : "Ninguno"}
                  </button>
                  <span className="text-xs font-bold text-primary-bright tabular-nums">
                    {fmtDisplay(selectionSummary.selectedTotalInBase)}
                  </span>
                </div>
              </div>
              <div className="space-y-2">
                {effectiveExecutableRows.map(renderExecutableRow)}
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-success-line bg-success-soft/35 p-3.5 text-xs text-success flex items-center gap-2">
              <ShieldCheck size={16} className="shrink-0" aria-hidden="true" />
              <span>
                No tienes pagos urgentes ni deudas pendientes para descontar ahora. ¡Todo queda en tu reserva o inversión!
              </span>
            </div>
          )}

          {/* Reserve-only steps (earmarked in liquid cash, no transaction needed) */}
          {plan.reserveSteps.length > 0 && (
            <div className="space-y-2 pt-1">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-subtle">
                Se queda reservado en tu cuenta (no genera cargo)
              </p>
              <div className="rounded-xl border border-line bg-surface-soft/35 divide-y divide-line">
                {plan.reserveSteps.map((step) => (
                  <div
                    key={step.id}
                    className="px-3 py-2 flex items-start justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-ink">{step.label}</p>
                      <p className="text-[11px] text-subtle">{step.impactNote}</p>
                    </div>
                    <span className="font-semibold text-ink tabular-nums shrink-0">
                      {fmtDisplay(step.allocatedInBase)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </FinanceModalFrame>
  );
}
