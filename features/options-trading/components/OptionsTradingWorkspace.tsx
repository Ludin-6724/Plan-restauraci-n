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
import { todayISO } from "@/lib/plan-calendar";
import type { TradeDirection, TradeHorizon } from "../types";
import { useOptionsWorkspace } from "../hooks/useOptionsWorkspace";
import { CaptureDropzone } from "./CaptureDropzone";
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

  // Preserve Bosque's emotional panic guard
  const panicThreshold = data.profile.settings.panic_skip_trade_threshold;
  const todayPanic = data.panic_episodes.find((e) => e.started_at.startsWith(todayISO()));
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

  return (
    <div className="space-y-5">
      {/* Compact Header */}
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-ink">
            Opciones · Visión y Disciplina
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-muted">
            Extrae cadenas de Interactive Brokers, filtra Theta/IV con matemática determinista y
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
        <div className="rounded-2xl border border-rose-600/50 bg-rose-600/[0.08] px-4 py-3.5 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <ShieldAlert size={18} className="mt-0.5 shrink-0 text-rose-600 dark:text-rose-400" />
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-rose-700 dark:text-rose-300">
                MODO COOL-OFF (24H) · SOLO ESTUDIO Y DESCARTE
              </p>
              <p className="text-xs text-ink mt-0.5">
                {ws.circuitBreaker.coolOffReason ||
                  "Límite diario de pérdidas alcanzado. El botón de apertura está bloqueado en servidor."}
              </p>
            </div>
          </div>
          <div className="shrink-0 inline-flex items-center gap-1.5 rounded-xl border border-rose-600/40 bg-surface-raised px-3 py-1.5 font-mono text-sm font-bold text-rose-700 dark:text-rose-300 tabular-nums">
            <Clock size={14} />
            {formatCountdown(coolOffUntil, nowMs)}
          </div>
        </div>
      )}

      {/* Bosque Emotional Panic Guard */}
      {highPanicToday && (
        <div className="rounded-2xl border border-amber-500/45 bg-amber-500/[0.08] px-4 py-2.5 text-xs text-ink flex items-center justify-between gap-2">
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
              ? "border-rose-600/45 bg-rose-600/10 text-rose-700 dark:text-rose-200"
              : ws.actionBanner.tone === "warn"
                ? "border-amber-500/50 bg-amber-500/10 text-amber-800 dark:text-amber-200"
                : "border-emerald-600/45 bg-emerald-600/10 text-emerald-800 dark:text-emerald-200"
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
        <div className="rounded-xl border border-rose-600/40 bg-rose-600/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-200">
          {ws.loadError}
        </div>
      )}

      {/* 3 Clear Top-Level Section Tabs */}
      <nav
        aria-label="Secciones de Trading"
        className="grid grid-cols-3 gap-2 rounded-2xl border border-line bg-surface-raised/85 p-1.5"
      >
        <TabButton
          active={tab === "analyzer"}
          onClick={() => setTab("analyzer")}
          icon={ScanEye}
          label="Analizador (Ctrl+V)"
        />
        <TabButton
          active={tab === "active"}
          onClick={() => setTab("active")}
          icon={Activity}
          label="Tickets, Trades y Alertas"
          badge={plannedTradesCount + openTradesCount + activeAlertsCount}
        />
        <TabButton
          active={tab === "journal"}
          onClick={() => setTab("journal")}
          icon={BookOpenCheck}
          label="Bitácora / Descartados"
          badge={historyCount}
        />
      </nav>

      {/* Section 1: Analyzer (Ctrl+V) */}
      {tab === "analyzer" && (
        <div ref={dropzoneAnchorRef} className="space-y-4">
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
          />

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
      )}

      {/* Section 2: Saved Tickets, Active Trades & Alerts */}
      {tab === "active" && (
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
      )}

      {/* Section 3: Journal & Discarded Audit */}
      {tab === "journal" && (
        <JournalAndDiscardedTab
          trades={ws.trades}
          stats={ws.stats}
          legacyEntries={data.trading_entries ?? []}
          submitting={ws.submitting}
          onAuditDiscarded={(id, body) => ws.updateTrade(id, body)}
        />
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
  active,
  onClick,
  icon: Icon,
  label,
  badge,
}: {
  active: boolean;
  onClick: () => void;
  icon: typeof ScanEye;
  label: string;
  badge?: number;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs sm:text-sm font-semibold transition ${
        active
          ? "bg-primary text-white shadow-xs"
          : "text-muted hover:bg-surface-soft/70 hover:text-ink"
      }`}
      style={active ? { color: "var(--on-primary)" } : undefined}
    >
      <Icon size={15} className="shrink-0" />
      <span className="truncate">{label}</span>
      {badge !== undefined && badge > 0 && (
        <span
          className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold ${
            active ? "bg-white/20 text-white" : "bg-surface-soft text-ink"
          }`}
        >
          {badge}
        </span>
      )}
    </button>
  );
}
