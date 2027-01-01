"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  ExternalLink,
  Plus,
  RefreshCw,
  SlidersHorizontal,
} from "lucide-react";
import type { AiUsageDashboardData } from "@/features/ai-agent/services/usage-service";
import {
  formatLocalCurrency,
  formatUsd,
} from "@/features/ai-agent/utils/usage-pricing";

interface SaasAiStudioBalanceCardProps {
  onToast: (msg: string) => void;
}

type EditorMode = "sync_balance" | "add_topup";

export function SaasAiStudioBalanceCard({
  onToast,
}: SaasAiStudioBalanceCardProps) {
  const [data, setData] = useState<AiUsageDashboardData | null>(null);
  const [visible, setVisible] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorMode, setEditorMode] = useState<EditorMode>("sync_balance");
  const [amountInput, setAmountInput] = useState("");
  const [alertFloorInput, setAlertFloorInput] = useState("2");
  const [noteInput, setNoteInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const res = await fetch("/api/ai/usage", { cache: "no-store" });
        if (!res.ok || !active) return;
        const payload = (await res.json()) as {
          visible?: boolean;
          data?: AiUsageDashboardData;
        };
        if (!active || !payload.visible || !payload.data) return;
        setVisible(true);
        setData(payload.data);
        setAlertFloorInput(String(payload.data.lowBalanceAlertUsd ?? 2));
      } catch {
        /* non-admin or unavailable -> stay hidden */
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  if (!visible || !data) return null;

  const isConfigured = data.isConfigured && data.budget.budgetUsd !== null;
  const remainingUsd = data.budget.remainingUsd ?? 0;
  const budgetUsd = data.budget.budgetUsd ?? 0;
  const remainingPct =
    isConfigured && budgetUsd > 0
      ? Math.min(100, Math.max(0, Math.round((remainingUsd / budgetUsd) * 100)))
      : 0;
  const isCritical =
    isConfigured &&
    (remainingPct <= 5 ||
      remainingUsd <= Math.min(1, data.lowBalanceAlertUsd / 2));
  const isWarning =
    isConfigured &&
    !isCritical &&
    (remainingPct <= 20 ||
      (data.lowBalanceAlertUsd > 0 && remainingUsd <= data.lowBalanceAlertUsd));

  const openEditor = (mode: EditorMode) => {
    setEditorMode(mode);
    setErr(null);
    setNoteInput("");
    if (mode === "sync_balance") {
      setAmountInput(isConfigured ? remainingUsd.toFixed(2) : "");
    } else {
      setAmountInput("10");
    }
    setEditorOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(amountInput);
    if (
      !Number.isFinite(num) ||
      (editorMode === "add_topup" ? num <= 0 : num < 0)
    ) {
      setErr(
        editorMode === "add_topup"
          ? "Ingresa un abono válido mayor a $0."
          : "Ingresa el saldo exacto en USD (0 o mayor)."
      );
      return;
    }

    const alertNum = Number(alertFloorInput);
    setSaving(true);
    setErr(null);
    try {
      const body =
        editorMode === "sync_balance"
          ? {
              mode: "sync_balance",
              exactBalanceUsd: num,
              lowBalanceAlertUsd:
                Number.isFinite(alertNum) && alertNum >= 0 ? alertNum : 2,
              note: noteInput.trim() || undefined,
            }
          : {
              mode: "add_topup",
              topupAmountUsd: num,
              note: noteInput.trim() || undefined,
            };

      const res = await fetch("/api/ai/usage", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        data?: AiUsageDashboardData;
      };
      if (!res.ok || !payload.data) {
        throw new Error(payload.error || "No se pudo actualizar el saldo.");
      }
      setData(payload.data);
      setEditorOpen(false);
      onToast(
        editorMode === "sync_balance"
          ? `Saldo Google AI Studio sincronizado en ${formatUsd(num, 2)}.`
          : `Abono de +${formatUsd(num, 2)} registrado en Google AI Studio.`
      );
    } catch (submitErr) {
      setErr(
        submitErr instanceof Error
          ? submitErr.message
          : "Error actualizando saldo."
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <section
      aria-label="Saldo en tiempo real de Google AI Studio"
      className={`rounded-2xl border px-3.5 py-2.5 space-y-2.5 text-xs ${
        isCritical || data.recentApiErrors24h > 0
          ? "border-danger-line bg-danger-soft/20"
          : isWarning
            ? "border-warning-line bg-warning-soft/20"
            : "border-line bg-surface-raised"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 min-w-0 tabular-nums">
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex h-8 w-8 items-center justify-center rounded-xl border shrink-0 ${
                isCritical
                  ? "border-danger-line bg-danger-soft text-danger-text"
                  : isWarning
                    ? "border-warning-line bg-warning-soft text-warning"
                    : "border-line bg-surface-soft text-primary-bright"
              }`}
            >
              <Cpu size={15} aria-hidden="true" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-subtle leading-tight">
                  Saldo Google AI Studio
                </span>
                {data.billingProjectLabel && (
                  <span className="rounded-full border border-line bg-surface-soft px-1.5 py-0.5 text-[10px] text-muted">
                    {data.billingProjectLabel}
                  </span>
                )}
                {data.recentApiErrors24h > 0 ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-danger-line bg-danger-soft px-1.5 py-0.5 text-[10px] font-semibold text-danger-text">
                    <AlertTriangle size={10} aria-hidden="true" />
                    {data.recentApiErrors24h} error(es) 24h
                  </span>
                ) : isConfigured ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-success-line bg-success-soft px-1.5 py-0.5 text-[10px] font-semibold text-success">
                    <CheckCircle2 size={10} aria-hidden="true" />
                    {remainingPct}% disp.
                  </span>
                ) : null}
              </div>

              {isConfigured ? (
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <strong className="text-sm font-bold text-ink">
                    {formatUsd(remainingUsd, 2)}
                  </strong>
                  <span className="text-[11px] text-muted">
                    (
                    {formatLocalCurrency(
                      remainingUsd,
                      data.usdToLocalRate,
                      data.localCurrencyCode
                    )}
                    )
                  </span>
                  {data.budget.projectedDaysRemaining !== null && (
                    <span className="text-[11px] text-subtle">
                      · ~{data.budget.projectedDaysRemaining}d al ritmo actual
                    </span>
                  )}
                </div>
              ) : (
                <strong className="block text-xs font-semibold text-warning">
                  Sincroniza tu saldo actual de AI Studio para activar alertas automáticas
                </strong>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-subtle">
            <span>
              30d global:{" "}
              <strong className="text-ink">
                {formatUsd(data.last30d.costUsd)}
              </strong>{" "}
              (
              {formatLocalCurrency(
                data.last30d.costUsd,
                data.usdToLocalRate,
                data.localCurrencyCode
              )}
              )
            </span>
            <span>
              Tú: {formatUsd(data.byAudience.owner.costUsd)} · Clientes:{" "}
              {formatUsd(data.byAudience.subscribers.costUsd)}
            </span>
            {isConfigured && (
              <span
                aria-hidden="true"
                className="hidden sm:inline-block h-1.5 w-16 overflow-hidden rounded-full bg-surface-soft"
              >
                <span
                  className={`block h-full rounded-full ${
                    isCritical
                      ? "bg-danger-solid"
                      : isWarning
                        ? "bg-warning"
                        : "bg-primary"
                  }`}
                  style={{ width: `${Math.max(4, remainingPct)}%` }}
                />
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {isConfigured ? (
            <>
              <button
                type="button"
                onClick={() => openEditor("add_topup")}
                className="btn-secondary min-h-9 px-2.5 text-[11px] inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus size={12} aria-hidden="true" />
                <span>Registrar abono</span>
              </button>
              <button
                type="button"
                onClick={() => openEditor("sync_balance")}
                className="btn-secondary min-h-9 px-2.5 text-[11px] inline-flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw size={11} aria-hidden="true" />
                <span>Sincronizar</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => openEditor("sync_balance")}
              className="btn-primary min-h-9 px-3 text-[11px] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <SlidersHorizontal size={12} aria-hidden="true" />
              <span>Configurar saldo AI Studio</span>
            </button>
          )}
          <a
            href="https://aistudio.google.com/spend"
            target="_blank"
            rel="noopener noreferrer"
            className="btn-secondary min-h-9 px-2.5 text-[11px] inline-flex items-center gap-1"
          >
            <span>AI Studio</span>
            <ExternalLink size={11} aria-hidden="true" />
          </a>
        </div>
      </div>

      {editorOpen && (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="rounded-xl border border-line bg-surface-soft/55 p-3 space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-lg border border-line bg-surface-raised p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => openEditor("sync_balance")}
                className={`rounded-md px-2.5 py-1 font-medium transition cursor-pointer ${
                  editorMode === "sync_balance"
                    ? "bg-primary text-on-primary"
                    : "text-muted hover:text-ink"
                }`}
              >
                Sincronizar saldo exacto
              </button>
              <button
                type="button"
                onClick={() => openEditor("add_topup")}
                className={`rounded-md px-2.5 py-1 font-medium transition cursor-pointer ${
                  editorMode === "add_topup"
                    ? "bg-primary text-on-primary"
                    : "text-muted hover:text-ink"
                }`}
              >
                Registrar abono (+USD)
              </button>
            </div>
            <span className="text-[11px] text-subtle">
              Descuenta automáticamente cada token tuyo y de tus clientes en tiempo real.
            </span>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <label className="block space-y-1">
              <span className="text-[11px] text-muted">
                {editorMode === "sync_balance"
                  ? "Saldo actual en Google AI Studio (USD)"
                  : "Monto abonado (USD)"}
              </span>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                required
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                placeholder={editorMode === "sync_balance" ? "Ej. 15.00" : "Ej. 10.00"}
                className="input-field min-h-9 !py-1.5 text-xs font-mono tabular-nums"
              />
            </label>

            {editorMode === "sync_balance" ? (
              <label className="block space-y-1">
                <span className="text-[11px] text-muted">
                  Avisarme al bajar de (USD)
                </span>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.50"
                  min="0"
                  value={alertFloorInput}
                  onChange={(e) => setAlertFloorInput(e.target.value)}
                  className="input-field min-h-9 !py-1.5 text-xs font-mono tabular-nums"
                />
              </label>
            ) : (
              <div className="space-y-1">
                <span className="block text-[11px] text-muted">Montos rápidos</span>
                <div className="flex items-center gap-1.5">
                  {["5", "10", "25", "50"].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setAmountInput(preset)}
                      className="btn-secondary min-h-9 px-2.5 text-[11px] font-mono cursor-pointer"
                    >
                      +${preset}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <label className="block space-y-1">
              <span className="text-[11px] text-muted">Nota (opcional)</span>
              <input
                type="text"
                maxLength={120}
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder={
                  editorMode === "sync_balance"
                    ? "Ej. Verificado en Cloud Billing"
                    : "Ej. Recarga tarjeta Visa"
                }
                className="input-field min-h-9 !py-1.5 text-xs"
              />
            </label>
          </div>

          {err && (
            <p role="alert" className="text-[11px] text-danger-text">
              {err}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditorOpen(false)}
              className="btn-secondary min-h-9 px-3 text-xs cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn-primary min-h-9 px-3.5 text-xs cursor-pointer disabled:opacity-60"
            >
              {saving
                ? "Guardando…"
                : editorMode === "sync_balance"
                  ? "Guardar saldo exacto"
                  : "Sumar abono al saldo"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
