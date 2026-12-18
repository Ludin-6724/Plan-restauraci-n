"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  ImagePlus,
  Loader2,
  OctagonAlert,
  Sparkles,
  TrendingUp,
  X,
} from "lucide-react";
import type {
  OptionsTradeCheckinRecord,
  OptionsTradeRecord,
} from "../services/trading-repository";
import {
  fetchTradeCheckins,
  submitTradeRecheck,
  type TradeRecheckApiResponse,
} from "../services/trading-api-client";
import { parseLocaleNumber } from "../engine/number-normalizer";

interface TradeHealthCheckDrawerProps {
  trade: OptionsTradeRecord;
  onCheckinCompleted?: () => Promise<void>;
  onQuickTakePartial?: () => void;
  onQuickCloseTrade?: () => void;
  onClose: () => void;
}

const SEVERITY_STYLES = {
  GREEN: {
    border: "border-emerald-600/45",
    bg: "bg-emerald-600/[0.08]",
    badge: "bg-emerald-600 text-white",
    Icon: CheckCircle2,
  },
  AMBER: {
    border: "border-amber-500/55",
    bg: "bg-amber-500/[0.09]",
    badge: "bg-amber-600 text-white",
    Icon: AlertTriangle,
  },
  RED: {
    border: "border-rose-600/55",
    bg: "bg-rose-600/[0.09]",
    badge: "bg-rose-600 text-white",
    Icon: OctagonAlert,
  },
} as const;

function formatShortDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("es-MX", {
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function TradeHealthCheckDrawer({
  trade,
  onCheckinCompleted,
  onQuickTakePartial,
  onQuickCloseTrade,
  onClose,
}: TradeHealthCheckDrawerProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [optionPriceInput, setOptionPriceInput] = useState(
    trade.last_checked_option_price ? String(trade.last_checked_option_price) : ""
  );
  const [underlyingPriceInput, setUnderlyingPriceInput] = useState("");
  const [userNote, setUserNote] = useState("");
  const [attachedFile, setAttachedFile] = useState<File | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [latestResult, setLatestResult] = useState<TradeRecheckApiResponse | null>(null);
  const [history, setHistory] = useState<OptionsTradeCheckinRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [showHistory, setShowHistory] = useState(false);

  const strikeLabel = trade.short_strike
    ? `${trade.long_strike}/${trade.short_strike}${trade.direction === "BULLISH" ? "C" : "P"}`
    : `${trade.long_strike}${trade.direction === "BULLISH" ? "C" : "P"}`;

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const res = await fetchTradeCheckins(trade.id);
        if (active) setHistory(res.checkins);
      } catch {
        /* non-blocking */
      } finally {
        if (active) setLoadingHistory(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [trade.id]);

  // Allow pasting an IBKR live screenshot directly while focused in the drawer
  const handlePaste = (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.type.startsWith("image/")) {
        const blob = item.getAsFile();
        if (blob) {
          e.preventDefault();
          setAttachedFile(blob);
          break;
        }
      }
    }
  };

  const handleRunCheckin = async () => {
    const parsedOpt = parseLocaleNumber(optionPriceInput);
    const parsedUnd = parseLocaleNumber(underlyingPriceInput);

    if (!attachedFile && (parsedOpt === null || parsedOpt < 0)) {
      setError("Ingresa el precio actual de la opción o adjunta una captura de IBKR.");
      return;
    }

    setRunning(true);
    setError(null);
    try {
      const res = await submitTradeRecheck(trade.id, {
        currentOptionPrice: parsedOpt ?? undefined,
        currentUnderlyingPrice: parsedUnd ?? undefined,
        userNote: userNote.trim() || undefined,
        file: attachedFile,
      });
      setLatestResult(res);
      setOptionPriceInput(res.checkin.current_option_price.toFixed(2));
      if (res.checkin.current_underlying_price) {
        setUnderlyingPriceInput(res.checkin.current_underlying_price.toFixed(2));
      }
      setAttachedFile(null);
      setHistory((prev) => [res.checkin, ...prev]);
      if (onCheckinCompleted) await onCheckinCompleted();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo evaluar la rentabilidad del trade."
      );
    } finally {
      setRunning(false);
    }
  };

  const entryPrice = trade.entry_fill_price ?? trade.entry_limit_mid;

  return (
    <div
      onPaste={handlePaste}
      className="rounded-2xl border border-primary/45 bg-surface-raised p-3.5 space-y-3.5"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-ink flex items-center gap-1.5">
            <TrendingUp size={14} className="text-primary-bright" />
            Revisar rentabilidad en vivo · {trade.symbol} {strikeLabel}
          </h4>
          <p className="text-[11px] text-subtle mt-0.5">
            Dime a qué precio va la opción (o pega una captura) para recalcular ventaja, Theta y qué te recomiendo hacer en TWS.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar revisión de rentabilidad"
          className="rounded-md p-1 text-subtle hover:text-ink"
        >
          <X size={14} />
        </button>
      </div>

      {/* Input Form */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
        <label className="sm:col-span-4 block space-y-1">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-subtle">
            Precio actual opción ($) *
          </span>
          <input
            type="text"
            inputMode="decimal"
            value={optionPriceInput}
            onChange={(e) => setOptionPriceInput(e.target.value)}
            placeholder={`Entrada $${entryPrice.toFixed(2)}`}
            className="input-field !py-1.5 text-xs font-mono"
          />
        </label>

        <label className="sm:col-span-4 block space-y-1">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-subtle">
            Precio {trade.symbol} ahora (opc.)
          </span>
          <input
            type="text"
            inputMode="decimal"
            value={underlyingPriceInput}
            onChange={(e) => setUnderlyingPriceInput(e.target.value)}
            placeholder={`Stop $${trade.invalidation_underlying_price?.toFixed(2) ?? "—"}`}
            className="input-field !py-1.5 text-xs font-mono"
          />
        </label>

        <div className="sm:col-span-4 flex items-end gap-1.5">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="btn-secondary !py-1.5 !px-2.5 text-[11px] w-full justify-center"
          >
            <ImagePlus size={13} />
            {attachedFile ? "Captura lista ✓" : "Captura (o Ctrl+V)"}
          </button>
          {attachedFile && (
            <button
              type="button"
              onClick={() => setAttachedFile(null)}
              aria-label="Quitar captura"
              className="rounded-lg border border-line p-1.5 text-subtle hover:text-ink"
            >
              <X size={12} />
            </button>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) setAttachedFile(f);
            }}
          />
        </div>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <input
          type="text"
          value={userNote}
          onChange={(e) => setUserNote(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void handleRunCheckin();
            }
          }}
          placeholder={`Ej. "La opción de ${trade.symbol} va a este precio, revisa si sigue rentable o qué me recomiendas"`}
          className="input-field !py-1.5 text-xs flex-1"
        />
        <button
          type="button"
          disabled={running}
          onClick={() => void handleRunCheckin()}
          className="btn-primary !py-1.5 !px-4 text-xs font-semibold shrink-0"
        >
          {running ? (
            <>
              <Loader2 size={13} className="animate-spin" />
              Evaluando…
            </>
          ) : (
            <>
              <Sparkles size={13} />
              Revisar ahora
            </>
          )}
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/45 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-200">
          {error}
        </div>
      )}

      {/* Latest Result Card (Deterministic + AI Coach) */}
      {latestResult && (() => {
        const { health, aiAdvice } = latestResult;
        const m = health.metrics;
        const style = SEVERITY_STYLES[health.severity];
        const StatusIcon = style.Icon;

        return (
          <div className={`rounded-2xl border p-3.5 space-y-3 ${style.border} ${style.bg}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold ${style.badge}`}
              >
                <StatusIcon size={13} />
                {health.headline}
              </span>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                  health.isStillProfitableForward
                    ? "border-emerald-600/40 bg-emerald-600/15 text-emerald-800 dark:text-emerald-200"
                    : "border-rose-500/40 bg-rose-500/15 text-rose-800 dark:text-rose-200"
                }`}
              >
                Ventaja desde hoy: {health.isStillProfitableForward ? "SÍ SIGUE RENTABLE" : "NO COMPENSA MANTENER"}
              </span>
            </div>

            {/* 4 Deterministic Quantitative KPIs */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded-xl border border-line bg-surface-raised/90 p-2">
                <p className="text-[10px] uppercase text-subtle">PnL Abierto</p>
                <p
                  className={`font-mono text-sm font-bold tabular-nums ${
                    m.unrealizedPnlUsd >= 0
                      ? "text-emerald-700 dark:text-emerald-400"
                      : "text-rose-700 dark:text-rose-400"
                  }`}
                >
                  {m.unrealizedPnlUsd >= 0 ? "+" : ""}${m.unrealizedPnlUsd.toFixed(0)} (
                  {m.unrealizedPnlPct >= 0 ? "+" : ""}
                  {m.unrealizedPnlPct.toFixed(1)}%)
                </p>
              </div>
              <div className="rounded-xl border border-line bg-surface-raised/90 p-2">
                <p className="text-[10px] uppercase text-subtle">R/R hacia adelante</p>
                <p className="font-mono text-sm font-bold text-ink tabular-nums">
                  {m.forwardRewardToRisk !== null ? `${m.forwardRewardToRisk.toFixed(2)}x` : "—"}
                </p>
                <p className="text-[10px] text-subtle">Meta ${m.partialTargetPrice45.toFixed(2)}</p>
              </div>
              <div className="rounded-xl border border-line bg-surface-raised/90 p-2">
                <p className="text-[10px] uppercase text-subtle">Reloj Anti-Theta</p>
                <p className="font-mono text-sm font-bold text-ink tabular-nums">
                  {m.antiThetaElapsedPct.toFixed(0)}%
                </p>
                <p className="text-[10px] text-subtle">
                  {m.elapsedMarketMinutes}/{m.antiThetaLimitMinutes} min NY
                </p>
              </div>
              <div className="rounded-xl border border-line bg-surface-raised/90 p-2">
                <p className="text-[10px] uppercase text-subtle">DTE / Quema Theta</p>
                <p className="font-mono text-sm font-bold text-ink tabular-nums">
                  {m.remainingDte} DTE
                </p>
                <p className="text-[10px] text-subtle">
                  {m.currentDailyThetaBurnPct !== null
                    ? `${m.currentDailyThetaBurnPct.toFixed(1)}%/día`
                    : "Sin Theta"}
                </p>
              </div>
            </div>

            {/* AI Coach Narrative (or deterministic fallback) */}
            <div className="rounded-xl border border-line bg-surface-raised/95 p-3 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-ink flex items-center gap-1.5">
                  <Sparkles size={13} className="text-primary-bright" />
                  {aiAdvice ? aiAdvice.headline : "Análisis Cuantitativo"}
                </span>
                {aiAdvice && (
                  <span className="text-[10px] font-mono text-subtle">
                    Recomendación verificada
                  </span>
                )}
              </div>
              <p className="text-ink leading-relaxed">
                {aiAdvice ? aiAdvice.verdictSummary : health.deterministicSummary}
              </p>

              <ul className="space-y-1 text-muted">
                {(aiAdvice ? aiAdvice.keyReasons : health.reasons).map((r, idx) => (
                  <li key={idx} className="flex items-start gap-1.5">
                    <span className="text-primary-bright font-bold">•</span>
                    <span>{r}</span>
                  </li>
                ))}
              </ul>

              <div className="border-t border-line pt-2 space-y-1">
                <p className="text-[10px] font-bold uppercase tracking-wider text-subtle">
                  Qué hacer ahora en TWS
                </p>
                <ol className="space-y-1 text-ink">
                  {(aiAdvice ? aiAdvice.twsNextSteps : health.twsRuleChecklist).map((step, idx) => (
                    <li key={idx} className="flex items-start gap-1.5">
                      <span className="font-mono text-[10px] font-bold text-primary-bright mt-0.5">
                        {idx + 1}.
                      </span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>
              </div>

              {aiAdvice?.disciplineWarning && (
                <div className="rounded-lg border border-rose-500/40 bg-rose-500/[0.08] px-2.5 py-1.5 text-[11px] font-medium text-rose-800 dark:text-rose-200">
                  {aiAdvice.disciplineWarning}
                </div>
              )}
            </div>

            {/* Contextual Quick Actions */}
            <div className="flex flex-wrap items-center justify-end gap-2">
              {health.action === "TAKE_PARTIAL_NOW" && !trade.partial_taken_at && onQuickTakePartial && (
                <button
                  type="button"
                  onClick={onQuickTakePartial}
                  className="rounded-lg border border-emerald-600/50 bg-emerald-600/15 px-3 py-1 text-[11px] font-semibold text-emerald-800 dark:text-emerald-200 hover:bg-emerald-600/25"
                >
                  Registrar parcial 50% ahora
                </button>
              )}
              {(health.action === "EXIT_STOP_HIT" ||
                health.action === "EXIT_ANTI_THETA" ||
                health.action === "EXIT_OR_ROLL_RED_ZONE") &&
                onQuickCloseTrade && (
                  <button
                    type="button"
                    onClick={onQuickCloseTrade}
                    className="rounded-lg border border-rose-600/50 bg-rose-600/15 px-3 py-1 text-[11px] font-semibold text-rose-800 dark:text-rose-200 hover:bg-rose-600/25"
                  >
                    Cerrar trade ahora
                  </button>
                )}
            </div>
          </div>
        );
      })()}

      {/* Check-in History Accordion */}
      {!loadingHistory && history.length > 0 && (
        <div className="rounded-xl border border-line bg-surface-soft/35 overflow-hidden">
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            className="flex w-full items-center justify-between px-3 py-2 text-[11px] font-semibold text-muted hover:text-ink"
          >
            <span className="inline-flex items-center gap-1.5">
              <Clock size={12} />
              Historial de revisiones ({history.length})
            </span>
            {showHistory ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>
          {showHistory && (
            <ul className="divide-y divide-line border-t border-line px-3 py-1.5 space-y-2">
              {history.map((h) => (
                <li key={h.id} className="pt-2 first:pt-0 text-[11px] space-y-0.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-mono">
                      <span className="font-bold text-ink">
                        ${h.current_option_price.toFixed(2)}
                      </span>
                      <span
                        className={
                          h.unrealized_pnl_usd >= 0
                            ? "text-emerald-700 dark:text-emerald-400"
                            : "text-rose-700 dark:text-rose-400"
                        }
                      >
                        {h.unrealized_pnl_usd >= 0 ? "+" : ""}${h.unrealized_pnl_usd.toFixed(0)} (
                        {h.unrealized_pnl_pct >= 0 ? "+" : ""}
                        {h.unrealized_pnl_pct.toFixed(1)}%)
                      </span>
                      <span className="rounded border border-line bg-surface-raised px-1.5 py-0.5 text-[10px] text-ink">
                        {h.deterministic_action}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-[10px] text-subtle">
                      {h.capture_signed_url && (
                        <a
                          href={h.capture_signed_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-0.5 underline hover:text-ink"
                        >
                          Captura <ExternalLink size={10} />
                        </a>
                      )}
                      <span>{formatShortDate(h.created_at)}</span>
                    </div>
                  </div>
                  {h.user_note && <p className="text-muted italic">&ldquo;{h.user_note}&rdquo;</p>}
                  {h.ai_recommendation_json?.verdictSummary && (
                    <p className="text-subtle">{h.ai_recommendation_json.verdictSummary}</p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
