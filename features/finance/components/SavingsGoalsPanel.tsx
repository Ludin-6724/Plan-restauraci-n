"use client";

import { useState } from "react";
import { CheckCircle2, Pencil, Plus, Target } from "lucide-react";
import { GlassCard } from "@/components/ui/Glass";
import { FinanceModalFrame } from "./FinanceModalFrame";
import { ConfirmDeleteButton } from "./ConfirmDeleteButton";
import {
  COMMON_CURRENCIES,
  formatAccountDisplayName,
  formatMoney,
  type FinanceAccountWithCycle,
  type FinanceSavingsGoalWithMetrics,
} from "../types";

export function SavingsGoalsPanel({
  goals,
  liquidAccounts,
  baseCurrency,
  saving,
  fmtDisplay,
  onCreate,
  onUpdate,
  onContribute,
  onDelete,
}: {
  goals: FinanceSavingsGoalWithMetrics[];
  liquidAccounts: FinanceAccountWithCycle[];
  baseCurrency: string;
  saving: boolean;
  fmtDisplay: (amountInBase: number, opts?: { signed?: boolean; compact?: boolean }) => string;
  onCreate: (payload: {
    title: string;
    target_amount: number;
    current_amount?: number;
    currency?: string;
    target_date?: string | null;
    linked_account_id?: string | null;
    notes?: string;
  }) => Promise<unknown>;
  onUpdate: (
    id: string,
    payload: {
      title?: string;
      target_amount?: number;
      current_amount?: number;
      currency?: string;
      target_date?: string | null;
      linked_account_id?: string | null;
      notes?: string;
    }
  ) => Promise<unknown>;
  onContribute: (id: string, delta: number) => Promise<unknown>;
  onDelete: (id: string) => Promise<unknown>;
}) {
  const [modalGoal, setModalGoal] = useState<{
    open: boolean;
    editing: FinanceSavingsGoalWithMetrics | null;
  }>({ open: false, editing: null });
  const [contributeGoalId, setContributeGoalId] = useState<string | null>(null);
  const [contributeAmount, setContributeAmount] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const activeGoals = goals.filter((g) => g.status !== "completed");
  const completedGoals = goals.filter((g) => g.status === "completed");

  const handleQuickContribute = async (
    goal: FinanceSavingsGoalWithMetrics,
    delta: number
  ) => {
    if (!Number.isFinite(delta) || delta === 0) return;
    setBusyId(goal.id);
    try {
      await onContribute(goal.id, delta);
      setContributeGoalId(null);
      setContributeAmount("");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <GlassCard className="space-y-3 !p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <h3 className="text-sm font-semibold text-ink flex items-center gap-1.5">
            <Target size={14} className="text-primary-bright shrink-0" aria-hidden="true" />
            <span>Metas de ahorro</span>
            {goals.length > 0 && (
              <span className="text-xs font-normal text-subtle tabular-nums">
                ({activeGoals.length} activas
                {completedGoals.length > 0 ? ` · ${completedGoals.length} logradas` : ""})
              </span>
            )}
          </h3>
          <p className="text-xs text-subtle">
            Apartados con meta clara: fondo de tranquilidad, viaje, enganche o proyecto.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setModalGoal({ open: true, editing: null })}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-line bg-surface-soft px-3 text-xs font-semibold text-ink hover:border-line-strong transition cursor-pointer"
        >
          <Plus size={13} aria-hidden="true" />
          <span>Nueva meta</span>
        </button>
      </div>

      {goals.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line bg-surface-soft/35 px-3.5 py-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted">
            Crea tu primera meta (ej. Fondo de emergencia o Viaje) y hazle seguimiento mes a mes.
          </p>
          <button
            type="button"
            onClick={() => setModalGoal({ open: true, editing: null })}
            className="text-xs font-semibold text-primary-bright hover:underline cursor-pointer"
          >
            Crear meta →
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
          {goals.map((goal) => {
            const isCompleted = goal.status === "completed" || goal.progressPct >= 100;
            const isContributing = contributeGoalId === goal.id;
            const busy = busyId === goal.id || saving;
            return (
              <div
                key={goal.id}
                className="rounded-xl border border-line bg-surface-soft/45 p-3 space-y-2.5 flex flex-col justify-between"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-ink truncate flex items-center gap-1.5">
                        {isCompleted && (
                          <CheckCircle2
                            size={13}
                            className="text-success shrink-0"
                            aria-hidden="true"
                          />
                        )}
                        <span className="truncate">{goal.title}</span>
                      </p>
                      <p className="text-[11px] text-subtle tabular-nums">
                        {formatMoney(goal.current_amount, goal.currency)} de{" "}
                        {formatMoney(goal.target_amount, goal.currency)}
                        {goal.target_date ? ` · Meta ${goal.target_date}` : ""}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold tabular-nums ${
                        isCompleted
                          ? "border-success-line bg-success-soft text-success"
                          : "border-line bg-surface-raised text-ink"
                      }`}
                    >
                      {Math.min(100, Math.round(goal.progressPct))}%
                    </span>
                  </div>

                  {/* Progress bar */}
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-raised">
                    <div
                      className={`h-full rounded-full transition-[width] duration-300 ${
                        isCompleted ? "bg-success" : "bg-primary"
                      }`}
                      style={{ width: `${Math.min(100, goal.progressPct)}%` }}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-subtle tabular-nums">
                    <span>
                      {isCompleted
                        ? "Meta alcanzada"
                        : `Faltan ${fmtDisplay(goal.remainingInBase)}`}
                    </span>
                    {!isCompleted && goal.suggestedMonthlyInBase && (
                      <span>Sugerido: {fmtDisplay(goal.suggestedMonthlyInBase)}/mes</span>
                    )}
                  </div>
                </div>

                {/* Actions */}
                <div className="pt-1.5 border-t border-line space-y-2">
                  {isContributing ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const n = Number(contributeAmount);
                        if (Number.isFinite(n) && n !== 0) {
                          void handleQuickContribute(goal, n);
                        }
                      }}
                      className="flex flex-wrap items-center gap-1.5"
                    >
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.01"
                        placeholder={`Monto (${goal.currency})`}
                        value={contributeAmount}
                        onChange={(e) => setContributeAmount(e.target.value)}
                        autoFocus
                        className="input-field !py-1 text-xs flex-1 min-w-[100px] tabular-nums"
                      />
                      <button
                        type="submit"
                        disabled={busy || !contributeAmount.trim()}
                        className="btn-primary min-h-8 !py-1 !px-2.5 text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                      >
                        Sumar
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setContributeGoalId(null);
                          setContributeAmount("");
                        }}
                        className="btn-secondary min-h-8 !py-1 !px-2 text-[11px] cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </form>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5">
                        {!isCompleted && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setContributeGoalId(goal.id);
                              setContributeAmount("");
                            }}
                            className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-primary/40 bg-primary/10 px-2.5 text-[11px] font-semibold text-primary-bright hover:bg-primary hover:text-on-primary transition cursor-pointer disabled:opacity-50"
                          >
                            <Plus size={11} aria-hidden="true" />
                            <span>Aportar</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setModalGoal({ open: true, editing: goal })}
                          className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-line bg-surface-raised px-2 text-[11px] font-medium text-muted hover:text-ink transition cursor-pointer"
                        >
                          <Pencil size={11} aria-hidden="true" />
                          <span>Editar</span>
                        </button>
                      </div>
                      <ConfirmDeleteButton
                        onConfirm={() => void onDelete(goal.id)}
                        disabled={busy}
                        ariaLabel={`Eliminar meta ${goal.title}`}
                      />
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {modalGoal.open && (
        <GoalFormModal
          editing={modalGoal.editing}
          baseCurrency={baseCurrency}
          liquidAccounts={liquidAccounts}
          saving={saving}
          onClose={() => setModalGoal({ open: false, editing: null })}
          onSubmit={async (payload) => {
            if (modalGoal.editing) {
              await onUpdate(modalGoal.editing.id, payload);
            } else {
              await onCreate(payload);
            }
            setModalGoal({ open: false, editing: null });
          }}
        />
      )}
    </GlassCard>
  );
}

function GoalFormModal({
  editing,
  baseCurrency,
  liquidAccounts,
  saving,
  onClose,
  onSubmit,
}: {
  editing: FinanceSavingsGoalWithMetrics | null;
  baseCurrency: string;
  liquidAccounts: FinanceAccountWithCycle[];
  saving: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    title: string;
    target_amount: number;
    current_amount: number;
    currency: string;
    target_date: string | null;
    linked_account_id: string | null;
    notes: string;
  }) => Promise<void>;
}) {
  const [title, setTitle] = useState(editing?.title ?? "");
  const [targetAmount, setTargetAmount] = useState(
    editing ? String(editing.target_amount) : ""
  );
  const [currentAmount, setCurrentAmount] = useState(
    editing ? String(editing.current_amount) : "0"
  );
  const [currency, setCurrency] = useState(editing?.currency ?? baseCurrency);
  const [targetDate, setTargetDate] = useState(editing?.target_date ?? "");
  const [linkedAccountId, setLinkedAccountId] = useState(
    editing?.linked_account_id ?? ""
  );
  const [notes, setNotes] = useState(editing?.notes ?? "");
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = Number(targetAmount);
    const current = Number(currentAmount || 0);
    if (!title.trim()) {
      setError("Escribe un nombre para tu meta.");
      return;
    }
    if (!Number.isFinite(target) || target <= 0) {
      setError("La meta debe ser mayor a cero.");
      return;
    }
    if (!Number.isFinite(current) || current < 0) {
      setError("El ahorro actual no puede ser negativo.");
      return;
    }
    setError(null);
    try {
      await onSubmit({
        title: title.trim(),
        target_amount: target,
        current_amount: current,
        currency,
        target_date: targetDate.trim() || null,
        linked_account_id: linkedAccountId || null,
        notes: notes.trim(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar la meta.");
    }
  };

  return (
    <FinanceModalFrame
      title={editing ? "Editar meta de ahorro" : "Nueva meta de ahorro"}
      subtitle="Define un objetivo claro y registra tus avances en segundos."
      onClose={onClose}
      maxWidthClass="max-w-md"
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
        {error && (
          <div
            role="alert"
            className="rounded-xl border border-danger-line bg-danger-soft px-3 py-2 text-xs text-danger-text"
          >
            {error}
          </div>
        )}

        <label className="block space-y-1">
          <span className="text-xs text-muted">Nombre de la meta</span>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ej. Fondo de emergencia, Viaje, Enganche…"
            className="input-field text-xs"
          />
        </label>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <label className="space-y-1">
            <span className="text-xs text-muted">Objetivo</span>
            <input
              type="number"
              inputMode="decimal"
              required
              min="1"
              step="0.01"
              value={targetAmount}
              onChange={(e) => setTargetAmount(e.target.value)}
              placeholder="5000"
              className="input-field text-xs tabular-nums"
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs text-muted">Ahorrado hoy</span>
            <input
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              value={currentAmount}
              onChange={(e) => setCurrentAmount(e.target.value)}
              placeholder="0"
              className="input-field text-xs tabular-nums"
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs text-muted">Moneda</span>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="input-field text-xs"
            >
              {COMMON_CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label className="space-y-1">
            <span className="text-xs text-muted">Fecha objetivo (opcional)</span>
            <input
              type="date"
              value={targetDate}
              onChange={(e) => setTargetDate(e.target.value)}
              className="input-field text-xs font-mono"
            />
          </label>
          {liquidAccounts.length > 0 && (
            <label className="space-y-1">
              <span className="text-xs text-muted">Cuenta asociada (opcional)</span>
              <select
                value={linkedAccountId}
                onChange={(e) => setLinkedAccountId(e.target.value)}
                className="input-field text-xs"
              >
                <option value="">Ninguna</option>
                {liquidAccounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {formatAccountDisplayName(a)} ({a.currency})
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        <label className="block space-y-1">
          <span className="text-xs text-muted">Nota (opcional)</span>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Ej. Apartar Q500 cada quincena…"
            className="input-field text-xs"
          />
        </label>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary min-h-10 px-4 text-xs cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="btn-primary min-h-10 px-4 text-xs font-semibold cursor-pointer disabled:opacity-60"
          >
            {saving ? "Guardando…" : editing ? "Guardar cambios" : "Crear meta"}
          </button>
        </div>
      </form>
    </FinanceModalFrame>
  );
}
