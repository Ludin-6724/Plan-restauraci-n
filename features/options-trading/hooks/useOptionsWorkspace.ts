"use client";

import { useCallback, useEffect, useState } from "react";
import { useData } from "@/lib/data-context";
import { todayISO } from "@/lib/plan-calendar";
import type { ChartFacts, SetupUserInputs, TradeDirection, TradeHorizon } from "../types";
import type { SecondCapturePrompt } from "../engine/ibkr-ticket";
import type {
  DisciplineSummaryStats,
  OptionsAlertRecord,
  OptionsTradeRecord,
  RiskConfigRecord,
} from "../services/trading-repository";
import type { CircuitBreakerStatus } from "../services/circuit-breaker";
import {
  acknowledgeTradingAlert,
  analyzeChartScreenshots,
  analyzeOptionsScreenshot,
  confirmChartAnalysis,
  createCustomReminder,
  deleteTradingAlert,
  fetchRiskConfig,
  fetchTradesAndBreaker,
  fetchTradingAlerts,
  patchOptionsTrade,
  saveRiskConfig,
  submitTradeDecision,
  type AnalyzeApiResponse,
} from "../services/trading-api-client";
import type { ChartAnalysisRecord } from "../services/chart-repository";

const EMPTY_STATS: DisciplineSummaryStats = {
  plannedCount: 0,
  openCount: 0,
  closedCount: 0,
  winCount: 0,
  lossCount: 0,
  netRealizedPnlUsd: 0,
  discardedCount: 0,
  discardedAuditedCount: 0,
  totalMoneySavedUsd: 0,
  bySetup: [],
};

export function useOptionsWorkspace() {
  const { addTradingEntry, updateTradingRules, data } = useData();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [config, setConfig] = useState<RiskConfigRecord | null>(null);
  const [circuitBreaker, setCircuitBreaker] = useState<CircuitBreakerStatus | null>(null);
  const [trades, setTrades] = useState<OptionsTradeRecord[]>([]);
  const [stats, setStats] = useState<DisciplineSummaryStats>(EMPTY_STATS);
  const [alerts, setAlerts] = useState<OptionsAlertRecord[]>([]);

  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<AnalyzeApiResponse | null>(null);
  const [previousAnalysis, setPreviousAnalysis] = useState<AnalyzeApiResponse | null>(null);
  const [pendingSecondCapture, setPendingSecondCapture] = useState<SecondCapturePrompt | null>(null);

  const [chartAnalysis, setChartAnalysis] = useState<ChartAnalysisRecord | null>(null);
  const [chartAuditIssues, setChartAuditIssues] = useState<Record<string, string[]>>({});
  const [chartBusy, setChartBusy] = useState<"idle" | "analyzing" | "confirming">("idle");
  const [chartError, setChartError] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [actionBanner, setActionBanner] = useState<{
    tone: "ok" | "warn" | "error";
    text: string;
  } | null>(null);

  const refreshAll = useCallback(async () => {
    try {
      const [tradesRes, configRes, alertsRes] = await Promise.all([
        fetchTradesAndBreaker(),
        fetchRiskConfig(),
        fetchTradingAlerts(),
      ]);
      setLoadError(null);
      setTrades(tradesRes.trades);
      setStats(tradesRes.stats);
      setCircuitBreaker(tradesRes.circuitBreaker);
      setConfig(configRes.config);
      setAlerts(alertsRes.alerts);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "No se pudo cargar el módulo de opciones.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [tradesRes, configRes, alertsRes] = await Promise.all([
          fetchTradesAndBreaker(),
          fetchRiskConfig(),
          fetchTradingAlerts(),
        ]);
        if (cancelled) return;
        setLoadError(null);
        setTrades(tradesRes.trades);
        setStats(tradesRes.stats);
        setCircuitBreaker(tradesRes.circuitBreaker);
        setConfig(configRes.config);
        setAlerts(alertsRes.alerts);
      } catch (err) {
        if (cancelled) return;
        setLoadError(
          err instanceof Error ? err.message : "No se pudo cargar el módulo de opciones."
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Stay live-synced whenever the conversational AI assistant executes or undoes a trading operation
  useEffect(() => {
    const onExternalTradingUpdate = () => {
      void refreshAll();
    };
    window.addEventListener("bosque:trading-updated", onExternalTradingUpdate);
    return () => {
      window.removeEventListener("bosque:trading-updated", onExternalTradingUpdate);
    };
  }, [refreshAll]);

  const runChartAnalysis = useCallback(
    async (params: {
      signal: File;
      context?: File | null;
      market?: File | null;
      inputs: SetupUserInputs;
    }) => {
      setChartBusy("analyzing");
      setChartError(null);
      try {
        const res = await analyzeChartScreenshots(params);
        setChartAnalysis(res.chartAnalysis);
        setChartAuditIssues(res.auditIssues ?? {});
        // A new chart invalidates any chain analysis linked to a previous chart
        setAnalysis(null);
        setPreviousAnalysis(null);
        setPendingSecondCapture(null);
        return res.chartAnalysis;
      } catch (err) {
        setChartError(err instanceof Error ? err.message : "Error al analizar el gráfico.");
        return null;
      } finally {
        setChartBusy("idle");
      }
    },
    []
  );

  const confirmChart = useCallback(
    async (body: { facts: ChartFacts[]; userInputs: SetupUserInputs }) => {
      if (!chartAnalysis) return null;
      setChartBusy("confirming");
      setChartError(null);
      try {
        const res = await confirmChartAnalysis(chartAnalysis.id, body);
        setChartAnalysis(res.chartAnalysis);
        setAnalysis(null);
        setPreviousAnalysis(null);
        return res.chartAnalysis;
      } catch (err) {
        setChartError(err instanceof Error ? err.message : "No se pudo recalcular el setup.");
        return null;
      } finally {
        setChartBusy("idle");
      }
    },
    [chartAnalysis]
  );

  const clearChart = useCallback(() => {
    setChartAnalysis(null);
    setChartAuditIssues({});
    setChartError(null);
    setAnalysis(null);
    setPreviousAnalysis(null);
  }, []);

  const runAnalysis = useCallback(
    async (params: { file: File; direction: TradeDirection; horizon: TradeHorizon }) => {
      setAnalyzing(true);
      setAnalyzeError(null);
      setActionBanner(null);
      const preserveForCompare = pendingSecondCapture !== null ? analysis : null;
      try {
        const res = await analyzeOptionsScreenshot({
          ...params,
          chartAnalysisId: chartAnalysis?.id ?? null,
        });
        if (preserveForCompare) {
          setPreviousAnalysis(preserveForCompare);
          setPendingSecondCapture(null);
        } else {
          setPreviousAnalysis(null);
        }
        setAnalysis(res);
        return res;
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Error al analizar la captura de opciones.";
        setAnalyzeError(message);
        return null;
      } finally {
        setAnalyzing(false);
      }
    },
    [analysis, pendingSecondCapture, chartAnalysis]
  );

  const requestSecondCapture = useCallback((prompt: SecondCapturePrompt) => {
    setPendingSecondCapture(prompt);
    setAnalyzeError(null);
  }, []);

  const cancelSecondCapture = useCallback(() => {
    setPendingSecondCapture(null);
  }, []);

  const swapWithPreviousAnalysis = useCallback(() => {
    if (!previousAnalysis || !analysis) return;
    const prev = previousAnalysis;
    setPreviousAnalysis(analysis);
    setAnalysis(prev);
  }, [analysis, previousAnalysis]);

  const clearComparison = useCallback(() => {
    setPreviousAnalysis(null);
  }, []);

  const clearAnalysis = useCallback(() => {
    setAnalysis(null);
    setPreviousAnalysis(null);
    setPendingSecondCapture(null);
    setAnalyzeError(null);
  }, []);

  const recordTrade = useCallback(
    async (payload: Parameters<typeof submitTradeDecision>[0]) => {
      setSubmitting(true);
      setActionBanner(null);
      try {
        const res = await submitTradeDecision(payload);
        setCircuitBreaker(res.circuitBreaker);

        // Lightweight bridge to Bosque DataContext for OPEN / DISCARDED trades
        const t = res.trade;
        const strikeLabel = t.short_strike
          ? `${t.long_strike}/${t.short_strike}`
          : `${t.long_strike}`;
        if (t.status === "OPEN" || t.status === "DISCARDED") {
          addTradingEntry({
            date: todayISO(),
            thesis:
              t.status === "OPEN"
                ? `${t.symbol} ${t.strategy_type} ${strikeLabel} · Límite $${t.entry_limit_mid.toFixed(2)} (${t.contracts_opened} cts) · Stop subyacente $${t.invalidation_underlying_price?.toFixed(2) ?? "—"}`
                : `${t.symbol} ${strikeLabel} (${t.verdict_at_entry})`,
            emotion: t.emotion_score ?? 5,
            result: t.status === "OPEN" ? "ABIERTA" : "DESCARTADA",
            lesson: t.thesis_notes || "",
            skipped_reason:
              t.status === "DISCARDED"
                ? `Filtro cuantitativo (${t.verdict_at_entry}): ${t.discard_reason}`
                : "",
          });
        }

        await refreshAll();
        setActionBanner({
          tone: "ok",
          text:
            payload.action === "PLAN"
              ? `Ticket ${t.symbol} ${strikeLabel} guardado${res.alertsCreated > 0 ? " · Recordatorio de revisión programado." : "."} Cuando compres en IBKR, sube tu captura aquí.`
              : payload.action === "OPEN"
                ? `Trade ${t.symbol} abierto (${t.contracts_opened} cts) · ${res.alertsCreated} alertas programadas.`
                : `Setup ${t.symbol} guardado como DESCARTADO · Auditoría programada a las 16:05 ET.`,
        });
        return res;
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "No se pudo registrar la decisión.";
        setActionBanner({ tone: "error", text: message });
        return null;
      } finally {
        setSubmitting(false);
      }
    },
    [addTradingEntry, refreshAll]
  );

  const updateTrade = useCallback(
    async (tradeId: string, body: Parameters<typeof patchOptionsTrade>[1]) => {
      setSubmitting(true);
      setActionBanner(null);
      try {
        const res = await patchOptionsTrade(tradeId, body);
        setCircuitBreaker(res.circuitBreaker);
        await refreshAll();

        if (res.circuitBreakerTripped) {
          setActionBanner({
            tone: "warn",
            text:
              res.circuitBreaker.coolOffReason ||
              "Circuit Breaker activado (24h COOL-OFF). Modo estudio y descarte siguen activos.",
          });
        } else if (body.action === "CONFIRM_FILL") {
          const t = res.trade;
          if (t.cool_off_override_warning) {
            setActionBanner({
              tone: "warn",
              text: `Compra real de ${t.symbol} registrada en OPEN (${t.contracts_opened} cts @ $${(t.entry_fill_price ?? t.entry_limit_mid).toFixed(2)}) con aviso de COOL-OFF activo. Tus alertas de stop y Anti-Theta están activas para proteger el capital.`,
            });
          } else {
            setActionBanner({
              tone: "ok",
              text: `Compra de ${t.symbol} confirmada (${t.contracts_opened} cts @ $${(t.entry_fill_price ?? t.entry_limit_mid).toFixed(2)})${res.alertsCreated ? ` · ${res.alertsCreated} alertas activadas.` : " · Fill actualizado."}`,
            });
          }
        } else if (body.action === "DISCARD_PLANNED") {
          setActionBanner({
            tone: "ok",
            text: "Ticket guardado descartado y recordatorios cancelados.",
          });
        } else if (body.action === "UPDATE_PLANNED") {
          setActionBanner({
            tone: "ok",
            text: "Ticket guardado actualizado.",
          });
        } else if (body.action === "TAKE_PARTIAL") {
          setActionBanner({
            tone: "ok",
            text: "Toma parcial registrada y stop movido a entrada.",
          });
        } else if (body.action === "CLOSE") {
          setActionBanner({
            tone: "ok",
            text: `Operación cerrada (PnL $${(body.realizedPnlUsd ?? 0).toFixed(2)}). Alertas pendientes canceladas.`,
          });
        } else {
          setActionBanner({
            tone: "ok",
            text: "Auditoría 16:05 ET guardada en tu registro de disciplina.",
          });
        }
        return res;
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "No se pudo actualizar la operación.";
        setActionBanner({ tone: "error", text: message });
        return null;
      } finally {
        setSubmitting(false);
      }
    },
    [refreshAll]
  );

  const updateConfig = useCallback(
    async (patch: Parameters<typeof saveRiskConfig>[0]) => {
      setSubmitting(true);
      try {
        const res = await saveRiskConfig(patch);
        setConfig(res.config);
        setCircuitBreaker(res.circuitBreaker);
        // Keep legacy DataContext rules synced as backup mirror
        updateTradingRules({
          max_daily_loss: res.config.max_daily_loss_usd,
          max_weekly_loss: res.config.max_weekly_loss_usd,
          rules_text: res.config.rules_notes || data.trading_rules.rules_text,
        });
        setActionBanner({ tone: "ok", text: "Configuración de riesgo guardada." });
        return res;
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "No se pudo guardar la configuración.";
        setActionBanner({ tone: "error", text: message });
        return null;
      } finally {
        setSubmitting(false);
      }
    },
    [data.trading_rules.rules_text, updateTradingRules]
  );

  const markAlert = useCallback(
    async (alertId: string, status: "ACKNOWLEDGED" | "DISMISSED") => {
      try {
        await acknowledgeTradingAlert(alertId, status);
        setAlerts((prev) =>
          prev
            .map((a) => (a.id === alertId ? { ...a, status } : a))
            .filter((a) => a.status !== "DISMISSED")
        );
      } catch (err) {
        setActionBanner({
          tone: "error",
          text: err instanceof Error ? err.message : "No se pudo actualizar la alerta.",
        });
      }
    },
    []
  );

  const addCustomReminder = useCallback(
    async (body: { tradeId: string; scheduledFor: string; title: string; body?: string }) => {
      setSubmitting(true);
      try {
        const res = await createCustomReminder(body);
        await refreshAll();
        setActionBanner({
          tone: "ok",
          text: `Recordatorio programado: ${res.alert.title}`,
        });
        return res.alert;
      } catch (err) {
        setActionBanner({
          tone: "error",
          text: err instanceof Error ? err.message : "No se pudo crear el recordatorio.",
        });
        return null;
      } finally {
        setSubmitting(false);
      }
    },
    [refreshAll]
  );

  const removeAlert = useCallback(async (alertId: string) => {
    try {
      await deleteTradingAlert(alertId);
      setAlerts((prev) => prev.filter((a) => a.id !== alertId));
    } catch (err) {
      setActionBanner({
        tone: "error",
        text: err instanceof Error ? err.message : "No se pudo eliminar el recordatorio.",
      });
    }
  }, []);

  return {
    loading,
    loadError,
    config,
    circuitBreaker,
    trades,
    stats,
    alerts,
    analyzing,
    analyzeError,
    analysis,
    previousAnalysis,
    pendingSecondCapture,
    chartAnalysis,
    chartAuditIssues,
    chartBusy,
    chartError,
    runChartAnalysis,
    confirmChart,
    clearChart,
    submitting,
    actionBanner,
    clearActionBanner: () => setActionBanner(null),
    refreshAll,
    runAnalysis,
    requestSecondCapture,
    cancelSecondCapture,
    swapWithPreviousAnalysis,
    clearComparison,
    clearAnalysis,
    recordTrade,
    updateTrade,
    updateConfig,
    markAlert,
    addCustomReminder,
    removeAlert,
  };
}
