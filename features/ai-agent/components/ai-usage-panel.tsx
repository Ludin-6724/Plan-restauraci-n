"use client";

import { useEffect, useState } from "react";
import {
  Activity,
  ChevronDown,
  ChevronUp,
  Cpu,
  ExternalLink,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import type { AiUsageDashboardData } from "../services/usage-service";
import { formatUsd } from "../utils/usage-pricing";

function formatCompactTokens(tokens: number): string {
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(2)}M`;
  if (tokens >= 1_000) return `${(tokens / 1_000).toFixed(1)}k`;
  return String(tokens);
}

function formatLocalAmount(amount: number, currencyCode: string): string {
  const code = currencyCode.trim().toUpperCase() || "USD";
  if (code === "GTQ" || code === "Q") return `Q${amount.toFixed(2)}`;
  if (code === "USD") return `$${amount.toFixed(2)}`;
  return `${code} ${amount.toFixed(2)}`;
}

/**
 * Operator-restricted AI usage & credit budget panel.
 * Renders NOTHING unless `/api/ai/usage` confirms `canViewAiUsagePanel(user.email)` on the server.
 */
export function AiUsagePanel() {
  const [data, setData] = useState<AiUsageDashboardData | null>(null);
  const [visible, setVisible] = useState(false);
  const [showConfig, setShowConfig] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [budgetInput, setBudgetInput] = useState("100");
  const [startDateInput, setStartDateInput] = useState("");
  const [rateInput, setRateInput] = useState("7.75");
  const [currencyInput, setCurrencyInput] = useState("GTQ");
  const [projectLabelInput, setProjectLabelInput] = useState("");
  const [lowBalanceAlertInput, setLowBalanceAlertInput] = useState("2");
  const [quickTopupInput, setQuickTopupInput] = useState("10");
  const [quickActionBusy, setQuickActionBusy] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const res = await fetch("/api/ai/usage", { cache: "no-store" });
        if (!res.ok) return;
        const payload = (await res.json()) as {
          visible?: boolean;
          data?: AiUsageDashboardData;
        };
        if (!active || !payload.visible || !payload.data) return;
        setVisible(true);
        setData(payload.data);
        setBudgetInput(
          payload.data.budgetUsd !== null ? String(payload.data.budgetUsd) : ""
        );
        setStartDateInput(payload.data.budgetStartDate);
        setRateInput(String(payload.data.usdToLocalRate));
        setCurrencyInput(payload.data.localCurrencyCode);
        setProjectLabelInput(payload.data.billingProjectLabel);
        setLowBalanceAlertInput(String(payload.data.lowBalanceAlertUsd ?? 2));
      } catch {
        /* non-admin or unavailable -> stay hidden */
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  if (!visible || !data) return null;

  const usedPct = data.budget.usedPct ?? 0;
  const barTone =
    usedPct >= 90
      ? "bg-danger-solid"
      : usedPct >= 70
        ? "bg-warning-solid"
        : "bg-primary";
  const maxDailyRequests = Math.max(1, ...data.dailySeries.map((d) => d.requests));

  const handleSaveBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const budgetNum = budgetInput.trim() === "" ? null : Number(budgetInput);
      const rateNum = Number(rateInput) || 7.75;
      const alertNum = Number(lowBalanceAlertInput);
      const res = await fetch("/api/ai/usage", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "settings",
          aiCreditBudgetUsd:
            budgetNum !== null && Number.isFinite(budgetNum) ? budgetNum : null,
          aiCreditBudgetStartDate: startDateInput,
          aiUsdToLocalRate: rateNum > 0 ? rateNum : 7.75,
          aiLocalCurrencyCode: currencyInput.trim() || "GTQ",
          aiBillingProjectLabel: projectLabelInput.trim(),
          aiLowBalanceAlertUsd:
            Number.isFinite(alertNum) && alertNum >= 0 ? alertNum : 2,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        data?: AiUsageDashboardData;
      };
      if (!res.ok || !payload.data) {
        setFeedback({ type: "err", text: payload.error || "No se pudo guardar." });
        return;
      }
      setData(payload.data);
      setFeedback({ type: "ok", text: "Presupuesto de créditos IA actualizado." });
      setShowConfig(false);
    } catch {
      setFeedback({ type: "err", text: "Error de red al guardar presupuesto." });
    } finally {
      setSaving(false);
    }
  };

  const handleQuickBalanceAction = async (mode: "sync_balance" | "add_topup") => {
    const rawNum =
      mode === "sync_balance" ? Number(budgetInput) : Number(quickTopupInput);
    if (!Number.isFinite(rawNum) || (mode === "add_topup" ? rawNum <= 0 : rawNum < 0)) {
      setFeedback({
        type: "err",
        text:
          mode === "add_topup"
            ? "Ingresa un abono válido mayor a $0."
            : "Ingresa un saldo exacto en USD válido.",
      });
      return;
    }
    setQuickActionBusy(mode);
    setFeedback(null);
    try {
      const alertNum = Number(lowBalanceAlertInput);
      const res = await fetch("/api/ai/usage", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          mode === "sync_balance"
            ? {
                mode: "sync_balance",
                exactBalanceUsd: rawNum,
                lowBalanceAlertUsd:
                  Number.isFinite(alertNum) && alertNum >= 0 ? alertNum : 2,
              }
            : {
                mode: "add_topup",
                topupAmountUsd: rawNum,
              }
        ),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        error?: string;
        data?: AiUsageDashboardData;
      };
      if (!res.ok || !payload.data) {
        setFeedback({
          type: "err",
          text: payload.error || "No se pudo actualizar el saldo.",
        });
        return;
      }
      setData(payload.data);
      setBudgetInput(
        payload.data.budgetUsd !== null ? String(payload.data.budgetUsd) : ""
      );
      setStartDateInput(payload.data.budgetStartDate);
      setFeedback({
        type: "ok",
        text:
          mode === "sync_balance"
            ? `Saldo sincronizado en ${formatUsd(rawNum, 2)}. Cada nuevo token se descontará en tiempo real.`
            : `Abono de +${formatUsd(rawNum, 2)} sumado al saldo disponible.`,
      });
    } catch {
      setFeedback({ type: "err", text: "Error de red actualizando saldo." });
    } finally {
      setQuickActionBusy(null);
    }
  };

  return (
    <section className="glass-card space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="inline-flex items-center gap-1.5 text-sm font-bold text-ink">
              <Sparkles size={15} className="text-primary-bright" />
              Consumo Real del Asistente IA y Créditos
            </h2>
            <span
              className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                data.apiKeyConfigured
                  ? "bg-success-soft text-success"
                  : "bg-danger-soft text-danger-text"
              }`}
            >
              {data.apiKeyConfigured ? data.configuredModel : "Sin GEMINI_API_KEY"}
            </span>
            {data.billingProjectLabel && (
              <span className="rounded-full border border-line bg-surface-soft px-2 py-0.5 text-[10px] text-muted">
                {data.billingProjectLabel}
              </span>
            )}
          </div>
          <p className="text-xs text-subtle">
            Consumo global de tu clave Gemini (tú + suscriptores Colibrí), saldo restante estimado y alertas automáticas de recarga.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <a
            href="https://aistudio.google.com/spend"
            target="_blank"
            rel="noopener noreferrer"
            className="btn-secondary !py-1.5 !px-2.5 text-[11px]"
          >
            Google AI Studio <ExternalLink size={11} />
          </a>
          <a
            href="https://console.cloud.google.com/billing"
            target="_blank"
            rel="noopener noreferrer"
            className="btn-secondary !py-1.5 !px-2.5 text-[11px]"
          >
            Cloud Billing <ExternalLink size={11} />
          </a>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-3 py-2 text-xs ${
            feedback.type === "ok"
              ? "border-success-line bg-success-soft text-success"
              : "border-danger-line bg-danger-soft text-danger-text"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* 4 KPI Tiles */}
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <div className="rounded-xl border border-line bg-surface-raised/85 p-3">
          <p className="text-[10px] uppercase tracking-wider text-subtle">Créditos restantes</p>
          <p className="mt-1 font-mono text-lg font-bold text-ink tabular-nums">
            {data.budget.remainingUsd !== null
              ? formatUsd(data.budget.remainingUsd, 2)
              : "Sin límite"}
          </p>
          <p className="text-[10px] text-subtle">
            {data.budget.budgetUsd !== null && data.budget.remainingLocal !== null
              ? `${formatLocalAmount(data.budget.remainingLocal, data.localCurrencyCode)} de ${formatUsd(data.budget.budgetUsd, 2)}`
              : "Configura saldo inicial"}
          </p>
        </div>

        <div className="rounded-xl border border-line bg-surface-raised/85 p-3">
          <p className="text-[10px] uppercase tracking-wider text-subtle">Consumido</p>
          <p className="mt-1 font-mono text-lg font-bold text-ink tabular-nums">
            {formatUsd(data.budget.spentSinceStartUsd)}
          </p>
          <p className="text-[10px] text-subtle">Desde {data.budgetStartDate}</p>
        </div>

        <div className="rounded-xl border border-line bg-surface-raised/85 p-3">
          <p className="text-[10px] uppercase tracking-wider text-subtle">Consultas (30d)</p>
          <p className="mt-1 font-mono text-lg font-bold text-ink tabular-nums">
            {data.last30d.requests}
          </p>
          <p className="text-[10px] text-subtle">
            Hoy: {data.today.requests} · Prom: {data.last30d.avgLatencyMs} ms
          </p>
        </div>

        <div className="rounded-xl border border-line bg-surface-raised/85 p-3">
          <p className="text-[10px] uppercase tracking-wider text-subtle">Tokens y caché (30d)</p>
          <p className="mt-1 font-mono text-lg font-bold text-ink tabular-nums">
            {formatCompactTokens(data.last30d.totalTokens)}
          </p>
          <p className="text-[10px] text-subtle">
            Caché {data.last30d.cacheHitPct}% · Ahorro {formatUsd(data.last30d.cacheSavingsUsd)}
          </p>
        </div>
      </div>

      {/* Budget Progress Bar */}
      {data.budget.budgetUsd !== null && data.budget.budgetUsd > 0 && (
        <div className="rounded-xl border border-line bg-surface-soft/35 p-3 space-y-1.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-semibold text-ink">
              Uso ({formatUsd(data.budget.spentSinceStartUsd)} / {formatUsd(data.budget.budgetUsd, 2)})
            </span>
            <span className="font-mono text-muted">
              {usedPct.toFixed(1)}%
              {data.budget.projectedDaysRemaining !== null
                ? ` · ~${data.budget.projectedDaysRemaining} días restantes`
                : data.budget.projectedMonthsRemaining !== null
                  ? data.budget.projectedMonthsRemaining > 24
                    ? " · > 24 meses"
                    : ` · ~${data.budget.projectedMonthsRemaining} meses`
                  : ""}
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-surface-raised">
            <div
              className={`h-full rounded-full transition-all ${barTone}`}
              style={{ width: `${Math.min(100, Math.max(usedPct > 0 ? 1.5 : 0, usedPct))}%` }}
            />
          </div>
        </div>
      )}

      {/* 14-day Daily Bar Strip */}
      <div className="rounded-xl border border-line bg-surface-raised/70 p-3 space-y-2">
        <div className="flex items-center justify-between text-[11px]">
          <span className="inline-flex items-center gap-1 font-semibold text-ink">
            <Activity size={13} className="text-primary-bright" />
            Actividad diaria (14 días)
          </span>
          <span className="font-mono text-subtle">
            30d: {formatUsd(data.last30d.costUsd)} · Histórico: {data.allTime.requests} req
          </span>
        </div>
        <div className="flex h-16 items-end gap-1">
          {data.dailySeries.map((day) => {
            const pctHeight =
              day.requests > 0
                ? Math.max(15, Math.round((day.requests / maxDailyRequests) * 100))
                : 6;
            return (
              <div
                key={day.date}
                title={`${day.date}: ${day.requests} req · ${formatCompactTokens(day.totalTokens)} tok · ${formatUsd(day.costUsd)}`}
                className="flex flex-1 flex-col items-center gap-1"
              >
                <div className="flex h-12 w-full items-end">
                  <div
                    className={`w-full rounded-t ${
                      day.requests > 0 ? "bg-primary/85" : "bg-surface-soft"
                    }`}
                    style={{ height: `${pctHeight}%` }}
                  />
                </div>
                <span className="font-mono text-[9px] text-subtle">{day.date.slice(8, 10)}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Global Split: Owner vs Colibrí Subscribers (30d) */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 tabular-nums">
        <div className="rounded-xl border border-line bg-surface-soft/35 p-3 flex items-center justify-between gap-2 text-xs">
          <div>
            <p className="font-semibold text-ink">Tu uso (Bosque + Trading · 30d)</p>
            <p className="text-[11px] text-subtle">
              {data.byAudience.owner.requests} req ·{" "}
              {formatCompactTokens(data.byAudience.owner.totalTokens)} tok
            </p>
          </div>
          <div className="text-right font-mono">
            <p className="font-bold text-ink">
              {formatUsd(data.byAudience.owner.costUsd)}
            </p>
            <p className="text-[10px] text-subtle">
              {formatLocalAmount(
                data.byAudience.owner.costLocal,
                data.localCurrencyCode
              )}
            </p>
          </div>
        </div>
        <div className="rounded-xl border border-line bg-surface-soft/35 p-3 flex items-center justify-between gap-2 text-xs">
          <div>
            <p className="font-semibold text-ink">
              Suscriptores Colibrí ({data.byAudience.subscribers.activeUsersCount} activos · 30d)
            </p>
            <p className="text-[11px] text-subtle">
              {data.byAudience.subscribers.requests} req ·{" "}
              {formatCompactTokens(data.byAudience.subscribers.totalTokens)} tok
            </p>
          </div>
          <div className="text-right font-mono">
            <p className="font-bold text-ink">
              {formatUsd(data.byAudience.subscribers.costUsd)}
            </p>
            <p className="text-[10px] text-subtle">
              {formatLocalAmount(
                data.byAudience.subscribers.costLocal,
                data.localCurrencyCode
              )}
            </p>
          </div>
        </div>
      </div>

      {/* Breakdown by Feature */}
      {data.byFeature && data.byFeature.length > 0 && (
        <div className="rounded-xl border border-line bg-surface-soft/35 p-3 space-y-1.5">
          <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink">
            <Sparkles size={12} className="text-primary-bright" />
            Por función (30 días)
          </p>
          {data.byFeature.map((row) => (
            <div
              key={row.source}
              className="flex items-center justify-between gap-2 text-[11px] font-mono"
            >
              <span className="text-ink truncate">{row.label}</span>
              <span className="text-muted shrink-0 tabular-nums">
                {row.requests} req · {formatCompactTokens(row.totalTokens)} tok ·{" "}
                <strong className="text-ink">{formatUsd(row.costUsd)}</strong>
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Breakdown by Model */}
      {data.byModel.length > 0 && (
        <div className="rounded-xl border border-line bg-surface-soft/35 p-3 space-y-1.5">
          <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink">
            <Cpu size={12} className="text-primary-bright" />
            Por modelo (30 días)
          </p>
          {data.byModel.map((row) => (
            <div
              key={row.label}
              className="flex items-center justify-between text-[11px] font-mono"
            >
              <span className="text-ink truncate">{row.label}</span>
              <span className="text-muted">
                {row.requests} req · {formatCompactTokens(row.totalTokens)} tok ·{" "}
                <strong className="text-ink">{formatUsd(row.costUsd)}</strong>
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Collapsible Budget Settings */}
      <div className="border-t border-line pt-2.5">
        <button
          type="button"
          onClick={() => setShowConfig((v) => !v)}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary-bright hover:underline"
        >
          <SlidersHorizontal size={13} />
          Configurar presupuesto de créditos
          {showConfig ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
        </button>

        {showConfig && (
          <form
            onSubmit={handleSaveBudget}
            className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2"
          >
            <label className="block space-y-1">
              <span className="text-[11px] text-subtle">Créditos disponibles (USD)</span>
              <input
                type="number"
                step="0.01"
                min="0"
                value={budgetInput}
                onChange={(e) => setBudgetInput(e.target.value)}
                className="input-field !py-1.5 text-xs font-mono"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] text-subtle">Contar desde</span>
              <input
                type="date"
                value={startDateInput}
                onChange={(e) => setStartDateInput(e.target.value)}
                className="input-field !py-1.5 text-xs font-mono"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] text-subtle">Tipo de cambio (por 1 USD)</span>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={rateInput}
                onChange={(e) => setRateInput(e.target.value)}
                className="input-field !py-1.5 text-xs font-mono"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] text-subtle">Moneda local (ej. GTQ, USD, MXN)</span>
              <input
                type="text"
                maxLength={8}
                value={currencyInput}
                onChange={(e) => setCurrencyInput(e.target.value)}
                className="input-field !py-1.5 text-xs font-mono"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] text-subtle">Alertarme cuando baje de (USD)</span>
              <input
                type="number"
                step="0.50"
                min="0"
                value={lowBalanceAlertInput}
                onChange={(e) => setLowBalanceAlertInput(e.target.value)}
                className="input-field !py-1.5 text-xs font-mono"
              />
            </label>
            <div className="space-y-1">
              <span className="block text-[11px] text-subtle">Registrar abono rápido (+USD)</span>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={quickTopupInput}
                  onChange={(e) => setQuickTopupInput(e.target.value)}
                  className="input-field !py-1.5 text-xs font-mono w-24"
                />
                <button
                  type="button"
                  disabled={quickActionBusy !== null}
                  onClick={() => void handleQuickBalanceAction("add_topup")}
                  className="btn-secondary !py-1.5 !px-2.5 text-xs cursor-pointer"
                >
                  {quickActionBusy === "add_topup" ? "Sumando…" : "Sumar abono"}
                </button>
              </div>
            </div>
            <label className="block space-y-1 sm:col-span-2">
              <span className="text-[11px] text-subtle">Etiqueta de proyecto Google (opcional)</span>
              <input
                type="text"
                maxLength={80}
                value={projectLabelInput}
                onChange={(e) => setProjectLabelInput(e.target.value)}
                placeholder="Ej. Bosque resstauracion"
                className="input-field !py-1.5 text-xs"
              />
            </label>
            <div className="flex flex-wrap justify-end gap-2 sm:col-span-2">
              <button
                type="button"
                onClick={() => setShowConfig(false)}
                className="btn-secondary !py-1.5 !px-3 text-xs cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={quickActionBusy !== null || saving}
                onClick={() => void handleQuickBalanceAction("sync_balance")}
                className="btn-secondary !py-1.5 !px-3 text-xs cursor-pointer"
              >
                {quickActionBusy === "sync_balance"
                  ? "Sincronizando…"
                  : "Sincronizar saldo desde hoy"}
              </button>
              <button
                type="submit"
                disabled={saving || quickActionBusy !== null}
                className="btn-primary !py-1.5 !px-3.5 text-xs cursor-pointer"
              >
                {saving ? "Guardando…" : "Guardar presupuesto"}
              </button>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}
