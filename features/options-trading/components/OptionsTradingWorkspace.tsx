"use client";

import { useEffect, useRef, useState } from "react";
import {
  Activity,
  BookOpenCheck,
  Clock,
  ScanEye,
  Settings2,
  ShieldAlert,
  SlidersHorizontal,
} from "lucide-react";
import { useData } from "@/lib/data-context";
import { todayISO, toLocalISODate } from "@/lib/plan-calendar";
import type { TradeDirection, TradeHorizon } from "../types";
import { useOptionsWorkspace } from "../hooks/useOptionsWorkspace";
import { CaptureDropzone } from "./CaptureDropzone";
import { ChartCaptureStep } from "./ChartCaptureStep";
import { ChartFactsChecklist } from "./ChartFactsChecklist";
import { SetupVerdictCard } from "./SetupVerdictCard";
import { VerdictTrafficLight } from "./VerdictTrafficLight";
import { ActiveTradesAndAlertsTab } from "./ActiveTradesAndAlertsTab";
import { JournalAndDiscardedTab } from "./JournalAndDiscardedTab";
import { RiskConfigDrawer } from "./RiskConfigDrawer";

type WorkspaceTab = "analyzer" | "active" | "journal";

function formatCountdown(targetIso: string | null, nowMs: number): string {
  if (!targetIso) return "00:00:00";
  const diffSec = Math.max(0, Math.floor((new Date(targetIso).getTime() - nowMs) / 1000));
  const h = Math.floor(diffSec / 3600);
  const m = Math.floor((diffSec % 3600) / 60);
  const s = diffSec % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function OptionsTradingWorkspace({
  initialTab = "analyzer",
  initialHighlightedTradeId = null,
}: {
  initialTab?: WorkspaceTab;
  initialHighlightedTradeId?: string | null;
}) {
  const { data } = useData();
  const ws = useOptionsWorkspace();

  const [tab, setTab] = useState<WorkspaceTab>(initialTab);
  const [direction, setDirection] = useState<TradeDirection>("BULLISH");
  const [horizon, setHorizon] = useState<TradeHorizon>("SWING");
  const [configOpen, setConfigOpen] = useState(false);
  const [highlightedTradeId, setHighlightedTradeId] = useState<string | null>(
    initialHighlightedTradeId
  );
  const [dropzoneResetKey, setDropzoneResetKey] = useState(0);
  const dropzoneAnchorRef = useRef<HTMLDivElement | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const isCoolOff = Boolean(ws.circuitBreaker?.isCoolOffActive);
  const coolOffUntil = ws.circuitBreaker?.coolOffUntil ?? null;

  // Live 1s countdown strictly while COOL_OFF is active
  useEffect(() => {
    if (!isCoolOff || !coolOffUntil) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [isCoolOff, coolOffUntil]);

  // Preserve Bosque's emotional panic guard using local date (not UTC prefix)
  const panicThreshold = data.profile.settings.panic_skip_trade_threshold;
  const todayLocal = todayISO();
  const todayPanicEpisodes = data.panic_episodes.filter((e) => {
    const dt = new Date(e.started_at);
    return !Number.isNaN(dt.getTime())
      ? toLocalISODate(dt) === todayLocal
      : e.started_at.startsWith(todayLocal);
  });
  const todayPanic = todayPanicEpisodes.reduce<typeof todayPanicEpisodes[number] | undefined>(
    (highest, ep) =>
      !highest || ep.intensity_before > highest.intensity_before ? ep : highest,
    undefined
  );
  const highPanicToday = Boolean(todayPanic && todayPanic.intensity_before >= panicThreshold);
  const panicBlocked = Boolean(highPanicToday && ws.config?.panic_lock_enabled);

  const plannedTradesCount = ws.trades.filter((t) => t.status === "PLANNED").length;
  const openTradesCount = ws.trades.filter((t) => t.status === "OPEN").length;
  const activeAlertsCount = ws.alerts.filter(
    (a) => a.status === "PENDING" || a.status === "SENT"
  ).length;
  const historyCount = ws.trades.filter(
    (t) => t.status === "CLOSED" || t.status === "DISCARDED"
  ).length;

  const selectTabWithFocus = (nextTab: WorkspaceTab) => {
    setTab(nextTab);
    window.requestAnimationFrame(() => {
      document.getElementById(`options-tab-${nextTab}`)?.focus();
    });
  };

  return (
    <div className="space-y-5">
      {/* Compact Header */}
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-ink">
            Opciones · Visión y Disciplina
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-muted">
            Valida la zona y la vela (método Cardona), filtra la cadena con mínimo 15 DTE y
            protege tu capital.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {ws.config && (
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface-raised px-3 py-1.5 font-mono text-xs text-ink">
              <SlidersHorizontal size={13} className="text-subtle" />
              Riesgo/trade: <strong>${ws.config.max_risk_per_trade_usd.toFixed(0)}</strong>
            </span>
          )}
          <button
            type="button"
            onClick={() => setConfigOpen(true)}
            disabled={!ws.config}
            className="btn-secondary !py-1.5 !px-3 text-xs font-semibold"
          >
            <Settings2 size={14} />
            Reglas de riesgo
          </button>
        </div>
      </header>

      {/* Sober 24h COOL_OFF Banner */}
      {isCoolOff && ws.circuitBreaker && (
        <div className="rounded-2xl border border-danger-line bg-danger-soft px-4 py-3.5 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <ShieldAlert size={18} className="mt-0.5 shrink-0 text-danger-text" />
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-danger-text">
                MODO COOL-OFF (24H) · SOLO ESTUDIO Y DESCARTE
              </p>
              <p className="text-xs text-ink mt-0.5">
                {ws.circuitBreaker.coolOffReason ||
                  "Límite diario de pérdidas alcanzado. El botón de apertura está bloqueado en servidor."}
              </p>
            </div>
          </div>
          <div className="shrink-0 inline-flex items-center gap-1.5 rounded-xl border border-danger-line bg-surface-raised px-3 py-1.5 font-mono text-sm font-bold text-danger-text tabular-nums">
            <Clock size={14} />
            {formatCountdown(coolOffUntil, nowMs)}
          </div>
        </div>
      )}

      {/* Bosque Emotional Panic Guard */}
      {highPanicToday && (
        <div className="rounded-2xl border border-warning-line bg-warning-soft px-4 py-2.5 text-xs text-ink flex items-center justify-between gap-2">
          <span>
            Hoy registraste pánico ≥ {panicThreshold}.{" "}
            {panicBlocked
              ? "El bloqueo emocional está activo: solo modo estudio y descarte."
              : "Considera analizar en modo estudio o reducir tamaño."}
          </span>
        </div>
      )}

      {/* Feedback Banner */}
      {ws.actionBanner && (
        <div
          className={`rounded-xl border px-3.5 py-2.5 text-xs flex items-center justify-between gap-2 ${
            ws.actionBanner.tone === "error"
              ? "border-danger-line bg-danger-soft text-danger-text"
              : ws.actionBanner.tone === "warn"
                ? "border-warning-line bg-warning-soft text-warning"
                : "border-success-line bg-success-soft text-success"
          }`}
        >
          <span>{ws.actionBanner.text}</span>
          <button
            type="button"
            onClick={ws.clearActionBanner}
            className="text-[11px] underline opacity-80 hover:opacity-100"
          >
            Cerrar
          </button>
        </div>
      )}

      {ws.loadError && (
        <div className="rounded-xl border border-danger-line bg-danger-soft px-3.5 py-2.5 text-xs text-danger-text">
          {ws.loadError}
        </div>
      )}

      {/* 3 Clear Top-Level Section Tabs */}
      <div
        role="tablist"
        aria-label="Secciones de Trading"
        className="grid grid-cols-3 gap-2 rounded-2xl border border-line bg-surface-raised/85 p-1.5"
      >
        <TabButton
          id="options-tab-analyzer"
          controls="options-panel-analyzer"
          active={tab === "analyzer"}
          onClick={() => setTab("analyzer")}
          onKeyNav={(dir) => selectTabWithFocus(dir === "next" ? "active" : "journal")}
          icon={ScanEye}
          mobileLabel="Analizar"
          desktopLabel="Analizador"
          desktopHint="(Ctrl+V)"
        />
        <TabButton
          id="options-tab-active"
          controls="options-panel-active"
          active={tab === "active"}
          onClick={() => setTab("active")}
          onKeyNav={(dir) => selectTabWithFocus(dir === "next" ? "journal" : "analyzer")}
          icon={Activity}
          mobileLabel="Activos"
          desktopLabel="Tickets, Trades y Alertas"
          badge={plannedTradesCount + openTradesCount + activeAlertsCount}
        />
        <TabButton
          id="options-tab-journal"
          controls="options-panel-journal"
          active={tab === "journal"}
          onClick={() => setTab("journal")}
          onKeyNav={(dir) => selectTabWithFocus(dir === "next" ? "analyzer" : "active")}
          icon={BookOpenCheck}
          mobileLabel="Diario"
          desktopLabel="Bitácora / Descartados"
          badge={historyCount}
        />
      </div>

      {/* Section 1: 3-Step Analyzer (Chart -> Chain -> Combined Verdict) */}
      {tab === "analyzer" && (() => {
        const bestSetup = ws.chartAnalysis?.setupAnalysis.best ?? null;
        const chartGuide =
          bestSetup && (bestSetup.grade === "A" || bestSetup.grade === "B")
            ? {
                symbol: ws.chartAnalysis!.symbol,
                direction: bestSetup.direction,
                dteRange: bestSetup.dteRange,
                setupLabel: bestSetup.label,
                setupGrade: bestSetup.grade,
              }
            : null;
        const chartOwnsPaste = !ws.chartAnalysis && !ws.pendingSecondCapture;

        return (
          <div
            id="options-panel-analyzer"
            role="tabpanel"
            aria-labelledby="options-tab-analyzer"
            className="space-y-4"
          >
            {/* Step 1: Cardona Chart Upload & Analysis */}
            <ChartCaptureStep
              analyzing={ws.chartBusy === "analyzing"}
              error={ws.chartError}
              pasteEnabled={chartOwnsPaste}
              hasActiveChart={Boolean(ws.chartAnalysis)}
              onReset={() => {
                ws.clearChart();
                setDropzoneResetKey((k) => k + 1);
              }}
              onAnalyze={(params) => {
                void ws.runChartAnalysis(params).then((record) => {
                  const best = record?.setupAnalysis.best;
                  const bias = record?.setupAnalysis.trendDiagnosis?.overallBias;
                  if (best) {
                    setDirection(best.direction);
                    setHorizon(best.suggestedHorizon);
                  } else if (bias === "BEARISH" || bias === "BULLISH") {
                    setDirection(bias);
                  }
                });
              }}
            />

            {/* Step 1b: Editable Observable Facts Checklist + Deterministic Setup Verdict */}
            {ws.chartAnalysis && (
              <>
                <SetupVerdictCard
                  key={`verdict-${ws.chartAnalysis.id}-${ws.chartAnalysis.confirmedAt ?? "raw"}`}
                  analysis={ws.chartAnalysis.setupAnalysis}
                />
                <ChartFactsChecklist
                  key={`${ws.chartAnalysis.id}-${ws.chartAnalysis.confirmedAt ?? "raw"}`}
                  record={ws.chartAnalysis}
                  auditIssues={ws.chartAuditIssues}
                  confirming={ws.chartBusy === "confirming"}
                  onConfirm={async (body) => {
                    const updated = await ws.confirmChart(body);
                    const best = updated?.setupAnalysis.best;
                    const bias = updated?.setupAnalysis.trendDiagnosis?.overallBias;
                    if (best) {
                      setDirection(best.direction);
                      setHorizon(best.suggestedHorizon);
                    } else if (bias === "BEARISH" || bias === "BULLISH") {
                      setDirection(bias);
                    }
                    return updated;
                  }}
                />
              </>
            )}

            {/* Step 2: IBKR Option Chain Capture (linked to Chart Analysis) */}
            <div ref={dropzoneAnchorRef}>
              <CaptureDropzone
                key={dropzoneResetKey}
                direction={direction}
                horizon={horizon}
                onDirectionChange={setDirection}
                onHorizonChange={setHorizon}
                onAnalyze={(file) => void ws.runAnalysis({ file, direction, horizon })}
                analyzing={ws.analyzing}
                error={ws.analyzeError}
                secondCapturePrompt={ws.pendingSecondCapture}
                onCancelSecondCapture={ws.cancelSecondCapture}
                chartGuide={chartGuide}
                hasChartAnalysis={Boolean(ws.chartAnalysis)}
                pasteEnabled={!chartOwnsPaste}
              />
            </div>

            {/* Step 3: Combined Verdict + Quant Verdict + Discipline Gate */}
            {ws.analysis && (
              <VerdictTrafficLight
                key={ws.analysis.analysisId}
                analysis={ws.analysis}
                previousAnalysis={ws.previousAnalysis}
                config={ws.config}
                circuitBreaker={ws.circuitBreaker}
                panicBlocked={panicBlocked}
                submitting={ws.submitting}
                onRequestSecondCapture={(prompt) => {
                  ws.requestSecondCapture(prompt);
                  setDropzoneResetKey((k) => k + 1);
                  dropzoneAnchorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                }}
                onSwapToPrevious={ws.swapWithPreviousAnalysis}
                onClearComparison={ws.clearComparison}
                onSaveTicket={async (payload) => {
                  const res = await ws.recordTrade(payload);
                  if (res) {
                    setHighlightedTradeId(res.trade.id);
                    setTab("active");
                  }
                }}
                onOpenTrade={async (payload) => {
                  const res = await ws.recordTrade(payload);
                  if (res) {
                    setHighlightedTradeId(res.trade.id);
                    setTab("active");
                  }
                }}
                onDiscardTrade={async (payload) => {
                  const res = await ws.recordTrade(payload);
                  if (res) setTab("journal");
                }}
              />
            )}
          </div>
        );
      })()}

      {/* Section 2: Saved Tickets, Active Trades & Alerts */}
      {tab === "active" && (
        <div
          id="options-panel-active"
          role="tabpanel"
          aria-labelledby="options-tab-active"
        >
          <ActiveTradesAndAlertsTab
            trades={ws.trades}
            alerts={ws.alerts}
            highlightedTradeId={highlightedTradeId}
            submitting={ws.submitting}
            onRefreshAll={ws.refreshAll}
            onConfirmFill={async (id, body) => {
              const res = await ws.updateTrade(id, body);
              if (res) setHighlightedTradeId(res.trade.id);
              return res;
            }}
            onDiscardPlanned={(id, body) => ws.updateTrade(id, body)}
            onTakePartial={(id, body) => ws.updateTrade(id, body)}
            onCloseTrade={(id, body) => ws.updateTrade(id, body)}
            onCreateReminder={(body) => ws.addCustomReminder(body)}
            onMarkAlert={(id, status) => ws.markAlert(id, status)}
            onDeleteAlert={(id) => ws.removeAlert(id)}
          />
        </div>
      )}

      {/* Section 3: Journal & Discarded Audit */}
      {tab === "journal" && (
        <div
          id="options-panel-journal"
          role="tabpanel"
          aria-labelledby="options-tab-journal"
        >
          <JournalAndDiscardedTab
            trades={ws.trades}
            stats={ws.stats}
            legacyEntries={data.trading_entries ?? []}
            submitting={ws.submitting}
            onAuditDiscarded={(id, body) => ws.updateTrade(id, body)}
          />
        </div>
      )}

      {/* Risk Config Drawer */}
      {configOpen && ws.config && (
        <RiskConfigDrawer
          config={ws.config}
          submitting={ws.submitting}
          onSave={(patch) => ws.updateConfig(patch)}
          onClose={() => setConfigOpen(false)}
        />
      )}
    </div>
  );
}

function TabButton({
  id,
  controls,
  active,
  onClick,
  onKeyNav,
  icon: Icon,
  mobileLabel,
  desktopLabel,
  desktopHint,
  badge,
}: {
  id: string;
  controls: string;
  active: boolean;
  onClick: () => void;
  onKeyNav: (direction: "prev" | "next") => void;
  icon: typeof ScanEye;
  mobileLabel: string;
  desktopLabel: string;
  desktopHint?: string;
  badge?: number;
}) {
  return (
    <button
      id={id}
      type="button"
      role="tab"
      aria-selected={active}
      aria-controls={controls}
      tabIndex={active ? 0 : -1}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") {
          e.preventDefault();
          onKeyNav("next");
        } else if (e.key === "ArrowLeft") {
          e.preventDefault();
          onKeyNav("prev");
        }
      }}
      className={`min-h-11 flex items-center justify-center gap-1.5 sm:gap-2 rounded-xl px-2.5 sm:px-3 py-2 text-xs sm:text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
        active
          ? "bg-primary text-on-primary shadow-xs"
          : "text-muted hover:bg-surface-soft/70 hover:text-ink"
      }`}
    >
      <Icon size={15} className="shrink-0" aria-hidden="true" />
      <span className="truncate sm:hidden">{mobileLabel}</span>
      <span className="hidden truncate sm:inline">
        {desktopLabel}
        {desktopHint && <span className="hidden sm:inline"> {desktopHint}</span>}
      </span>
      {badge !== undefined && badge > 0 && (
        <span
          className={`rounded-full px-1.5 py-0.5 font-mono text-[11px] font-bold ${
            active ? "bg-on-primary-soft text-on-primary" : "bg-surface-soft text-ink"
          }`}
        >
          {badge}
        </span>
      )}
    </button>
  );
}
