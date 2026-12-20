"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Coins,
  Cpu,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import type { AiUsageDashboardData } from "../services/usage-service";
import type { AiRequestUsageMeta } from "../types/envelope";
import {
  formatLocalCurrency,
  formatUsd,
  roundUsd6,
} from "../utils/usage-pricing";

function formatCompactTokens(tokens: number): string {
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(2)}M`;
  if (tokens >= 1_000) return `${(tokens / 1_000).toFixed(1)}k`;
  return String(tokens);
}

interface ColibriSpendPillProps {
  /** Optimistic spend delta added during the current live chat session. */
  sessionDeltaUsd?: number;
  sessionDeltaRequests?: number;
  sessionDeltaTokens?: number;
  lastUsage?: AiRequestUsageMeta | null;
}

/**
 * Compact zero-token live spend indicator mounted inside Colibrí's header.
 * - Shows cumulative 30d / today spend with a subtle budget ring.
 * - Updates optimistically on every turn without issuing extra API requests.
 * - Clicking opens an interactive popover with feature breakdown + inline budget settings.
 */
export function ColibriSpendPill({
  sessionDeltaUsd = 0,
  sessionDeltaRequests = 0,
  sessionDeltaTokens = 0,
  lastUsage = null,
}: ColibriSpendPillProps) {
  const [data, setData] = useState<AiUsageDashboardData | null>(null);
  const [visible, setVisible] = useState(false);
  const [open, setOpen] = useState(false);
  const [showConfig, setShowConfig] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [budgetInput, setBudgetInput] = useState("100");
  const [startDateInput, setStartDateInput] = useState("");
  const [rateInput, setRateInput] = useState("1");
  const [currencyInput, setCurrencyInput] = useState("USD");

  const [baselineDelta, setBaselineDelta] = useState({ usd: 0, reqs: 0, tokens: 0 });
  const containerRef = useRef<HTMLDivElement | null>(null);

  const loadUsage = useCallback(async () => {
    try {
      const res = await fetch("/api/ai/usage", { cache: "no-store" });
      if (!res.ok) return;
      const payload = (await res.json()) as {
        visible?: boolean;
        data?: AiUsageDashboardData;
      };
      if (!payload.visible || !payload.data) return;
      setVisible(true);
      setData(payload.data);
      setBaselineDelta({
        usd: sessionDeltaUsd,
        reqs: sessionDeltaRequests,
        tokens: sessionDeltaTokens,
      });
      setBudgetInput(
        payload.data.budgetUsd !== null ? String(payload.data.budgetUsd) : ""
      );
      setStartDateInput(payload.data.budgetStartDate);
      setRateInput(String(payload.data.usdToLocalRate));
      setCurrencyInput(payload.data.localCurrencyCode);
    } catch {
      /* ignore network hiccups */
    }
  }, [sessionDeltaRequests, sessionDeltaTokens, sessionDeltaUsd]);

  useEffect(() => {
    let mounted = true;
    void (async () => {
      try {
        const res = await fetch("/api/ai/usage", { cache: "no-store" });
        if (!res.ok || !mounted) return;
        const payload = (await res.json()) as {
          visible?: boolean;
          data?: AiUsageDashboardData;
        };
        if (!mounted || !payload.visible || !payload.data) return;
        setVisible(true);
        setData(payload.data);
        setBudgetInput(
          payload.data.budgetUsd !== null ? String(payload.data.budgetUsd) : ""
        );
        setStartDateInput(payload.data.budgetStartDate);
        setRateInput(String(payload.data.usdToLocalRate));
        setCurrencyInput(payload.data.localCurrencyCode);
      } catch {
        /* stay hidden */
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  // Close popover on outside click or Escape
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  if (!visible || !data) return null;

  const extraUsd = Math.max(0, sessionDeltaUsd - baselineDelta.usd);
  const extraReqs = Math.max(0, sessionDeltaRequests - baselineDelta.reqs);
  const extraTokens = Math.max(0, sessionDeltaTokens - baselineDelta.tokens);

  const liveTodayUsd = roundUsd6(data.today.costUsd + extraUsd);
  const liveTodayReqs = data.today.requests + extraReqs;
  const live30dUsd = roundUsd6(data.last30d.costUsd + extraUsd);
  const live30dReqs = data.last30d.requests + extraReqs;
  const live30dTokens = data.last30d.totalTokens + extraTokens;
  const liveSpentSinceStart = roundUsd6(data.budget.spentSinceStartUsd + extraUsd);
  const liveRemainingUsd =
    data.budget.budgetUsd !== null
      ? Math.max(0, roundUsd6(data.budget.budgetUsd - liveSpentSinceStart))
      : null;
  const usedPct =
    data.budget.budgetUsd && data.budget.budgetUsd > 0
      ? Math.min(100, (liveSpentSinceStart / data.budget.budgetUsd) * 100)
      : 0;

  const ringStroke =
    usedPct >= 85
      ? "text-danger-text"
      : usedPct >= 65
        ? "text-warning"
        : "text-primary-bright";

  const pillDisplay = formatLocalCurrency(
    live30dUsd,
    data.usdToLocalRate,
    data.localCurrencyCode
  );

  const handleToggle = () => {
    const next = !open;
    setOpen(next);
    if (next) {
      void loadUsage();
    }
  };

  const handleSaveBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const budgetNum = budgetInput.trim() === "" ? null : Number(budgetInput);
      const rateNum = Number(rateInput) || 1;
      const res = await fetch("/api/ai/usage", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          aiCreditBudgetUsd:
            budgetNum !== null && Number.isFinite(budgetNum) ? budgetNum : null,
          aiCreditBudgetStartDate: startDateInput || data.budgetStartDate,
          aiUsdToLocalRate: rateNum > 0 ? rateNum : 1,
          aiLocalCurrencyCode: currencyInput.trim() || "USD",
          aiBillingProjectLabel: data.billingProjectLabel,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        data?: AiUsageDashboardData;
        error?: string;
      };
      if (!res.ok || !payload.data) {
        setFeedback(payload.error || "No se pudo guardar.");
        return;
      }
      setData(payload.data);
      setBaselineDelta({
        usd: sessionDeltaUsd,
        reqs: sessionDeltaRequests,
        tokens: sessionDeltaTokens,
      });
      setShowConfig(false);
      setFeedback("Presupuesto actualizado.");
    } catch {
      setFeedback("Error de red al guardar.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={handleToggle}
        aria-expanded={open}
        aria-label={`Consumo IA últimos 30 días: ${pillDisplay}. Toca para ver desglose`}
        className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line bg-surface-soft/85 px-2.5 text-[11px] font-mono font-semibold text-ink transition hover:border-primary/60 hover:bg-surface-soft tabular-nums"
      >
        <Coins size={12} className={ringStroke} aria-hidden="true" />
        <span>{pillDisplay}</span>
        <span className="hidden sm:inline text-[10px] font-sans font-normal text-subtle">
          30d
        </span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Resumen de gasto IA"
          className="absolute right-0 top-10 z-50 w-[min(calc(100vw-1.5rem),21.5rem)] rounded-2xl border border-line bg-canvas p-3.5 shadow-2xl space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Sparkles size={13} className="text-primary-bright" />
              <span className="text-xs font-bold text-ink">
                Consumo real IA (Gemini)
              </span>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Cerrar resumen de gasto"
              className="rounded-lg p-1 text-subtle hover:text-ink"
            >
              <X size={13} />
            </button>
          </div>

          {/* 3 Compact KPIs */}
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl border border-line bg-surface-raised/85 p-2">
              <p className="text-[9px] uppercase tracking-wider text-subtle">Hoy</p>
              <p className="mt-0.5 font-mono text-xs font-bold text-ink tabular-nums">
                {formatLocalCurrency(
                  liveTodayUsd,
                  data.usdToLocalRate,
                  data.localCurrencyCode
                )}
              </p>
              <p className="text-[9px] text-subtle tabular-nums">{liveTodayReqs} req</p>
            </div>
            <div className="rounded-xl border border-line bg-surface-raised/85 p-2">
              <p className="text-[9px] uppercase tracking-wider text-subtle">30 días</p>
              <p className="mt-0.5 font-mono text-xs font-bold text-ink tabular-nums">
                {pillDisplay}
              </p>
              <p className="text-[9px] text-subtle tabular-nums">
                {live30dReqs} req · {formatCompactTokens(live30dTokens)}
              </p>
            </div>
            <div className="rounded-xl border border-line bg-surface-raised/85 p-2">
              <p className="text-[9px] uppercase tracking-wider text-subtle">Restante</p>
              <p className="mt-0.5 font-mono text-xs font-bold text-primary-bright tabular-nums">
                {liveRemainingUsd !== null
                  ? formatLocalCurrency(
                      liveRemainingUsd,
                      data.usdToLocalRate,
                      data.localCurrencyCode
                    )
                  : "Sin tope"}
              </p>
              <p className="text-[9px] text-subtle tabular-nums">
                Caché {data.last30d.cacheHitPct}%
              </p>
            </div>
          </div>

          {/* Budget Progress Bar */}
          {data.budget.budgetUsd !== null && data.budget.budgetUsd > 0 && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] font-mono tabular-nums">
                <span className="text-muted">
                  {formatUsd(liveSpentSinceStart)} / {formatUsd(data.budget.budgetUsd, 2)}
                </span>
                <span className="text-subtle">{usedPct.toFixed(1)}%</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-soft">
                <div
                  className={`h-full rounded-full transition-all ${
                    usedPct >= 85
                      ? "bg-danger-solid"
                      : usedPct >= 65
                        ? "bg-warning-solid"
                        : "bg-primary"
                  }`}
                  style={{ width: `${Math.min(100, Math.max(usedPct > 0 ? 2 : 0, usedPct))}%` }}
                />
              </div>
            </div>
          )}

          {/* Last Turn Telemetry */}
          {lastUsage && (
            <div className="rounded-xl border border-line/80 bg-surface-soft/45 px-2.5 py-2 text-[10px] font-mono text-muted flex flex-wrap items-center justify-between gap-1 tabular-nums">
              <span>
                Último turno: <strong className="text-ink">{formatUsd(lastUsage.estimatedCostUsd)}</strong>
              </span>
              <span>
                {formatCompactTokens(lastUsage.totalTokens)} tok · {lastUsage.latencyMs} ms
              </span>
            </div>
          )}

          {/* Breakdown by Feature */}
          {data.byFeature && data.byFeature.length > 0 && (
            <div className="space-y-1">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-subtle">
                Por función (30d)
              </p>
              <div className="space-y-1 rounded-xl border border-line/70 bg-surface-raised/60 p-2">
                {data.byFeature.map((row) => (
                  <div
                    key={row.source}
                    className="flex items-center justify-between gap-2 text-[10px]"
                  >
                    <span className="text-ink truncate">{row.label}</span>
                    <span className="font-mono text-muted shrink-0 tabular-nums">
                      {row.requests} · <strong className="text-ink">{formatUsd(row.costUsd)}</strong>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Breakdown by Model */}
          {data.byModel.length > 0 && (
            <div className="space-y-1">
              <p className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-subtle">
                <Cpu size={10} /> Modelos
              </p>
              <div className="space-y-0.5 text-[10px] font-mono text-muted">
                {data.byModel.slice(0, 3).map((m) => (
                  <div key={m.label} className="flex items-center justify-between gap-2">
                    <span className="truncate text-ink/90">{m.label}</span>
                    <span className="shrink-0 tabular-nums">
                      {m.requests} req · {formatUsd(m.costUsd)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {feedback && (
            <p className="text-[11px] text-primary-bright">{feedback}</p>
          )}

          {/* Inline Quick Budget Config */}
          <div className="border-t border-line/70 pt-2">
            <button
              type="button"
              onClick={() => setShowConfig((v) => !v)}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary-bright hover:underline"
            >
              <SlidersHorizontal size={11} />
              Configurar saldo / moneda
              {showConfig ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
            </button>

            {showConfig && (
              <form onSubmit={handleSaveBudget} className="mt-2 grid grid-cols-2 gap-2">
                <label className="space-y-0.5">
                  <span className="text-[10px] text-subtle">Saldo USD</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={budgetInput}
                    onChange={(e) => setBudgetInput(e.target.value)}
                    className="input-field !py-1 !px-2 text-[11px] font-mono"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-subtle">Desde</span>
                  <input
                    type="date"
                    value={startDateInput}
                    onChange={(e) => setStartDateInput(e.target.value)}
                    className="input-field !py-1 !px-2 text-[11px] font-mono"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-subtle">Moneda (USD/GTQ)</span>
                  <input
                    type="text"
                    maxLength={8}
                    value={currencyInput}
                    onChange={(e) => setCurrencyInput(e.target.value)}
                    className="input-field !py-1 !px-2 text-[11px] font-mono"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-subtle">Cambio / 1 USD</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={rateInput}
                    onChange={(e) => setRateInput(e.target.value)}
                    className="input-field !py-1 !px-2 text-[11px] font-mono"
                  />
                </label>
                <div className="col-span-2 flex justify-end gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() => setShowConfig(false)}
                    className="btn-secondary !py-1 !px-2.5 text-[11px]"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="btn-primary !py-1 !px-3 text-[11px]"
                  >
                    {saving ? "Guardando…" : "Guardar"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
