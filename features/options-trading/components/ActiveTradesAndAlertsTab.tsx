"use client";

import { useState } from "react";
import { Bell, Check, Clock, ShieldAlert, Target, X } from "lucide-react";
import type { OptionsAlertRecord, OptionsTradeRecord } from "../services/trading-repository";
import { parseLocaleNumber } from "../engine/number-normalizer";
import { ActiveTradePlaybook } from "./ActiveTradePlaybook";

interface ActiveTradesAndAlertsTabProps {
  trades: OptionsTradeRecord[];
  alerts: OptionsAlertRecord[];
  highlightedTradeId?: string | null;
  submitting: boolean;
  onTakePartial: (
    tradeId: string,
    payload: {
      action: "TAKE_PARTIAL";
      partialContractsClosed?: number;
      partialExitPrice?: number;
      stopMovedToBreakeven: boolean;
    }
  ) => Promise<unknown>;
  onCloseTrade: (
    tradeId: string,
    payload: {
      action: "CLOSE";
      exitPrice?: number;
      realizedPnlUsd: number;
      closeReason?: string;
      lessonNotes?: string;
    }
  ) => Promise<unknown>;
  onMarkAlert: (alertId: string, status: "ACKNOWLEDGED" | "DISMISSED") => Promise<void>;
}

const ALERT_TYPE_LABEL: Record<OptionsAlertRecord["alert_type"], string> = {
  ANTI_THETA_30PCT: "Anti-Theta (30%)",
  PARTIAL_TAKE_PROFIT: "Toma Parcial 50%",
  GAMMA_THETA_RED_ZONE: "Zona Roja <5 DTE",
  DISCARDED_EOD_AUDIT: "Auditoría 16:05 ET",
};

function formatDateTime(iso: string): string {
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

export function ActiveTradesAndAlertsTab({
  trades,
  alerts,
  highlightedTradeId = null,
  submitting,
  onTakePartial,
  onCloseTrade,
  onMarkAlert,
}: ActiveTradesAndAlertsTabProps) {
  const openTrades = trades.filter((t) => t.status === "OPEN");
  const activeAlerts = alerts.filter((a) => a.status === "PENDING" || a.status === "SENT");

  const [closingId, setClosingId] = useState<string | null>(null);
  const [exitPriceInput, setExitPriceInput] = useState("");
  const [pnlInput, setPnlInput] = useState("");
  const [closeReason, setCloseReason] = useState("");
  const [lesson, setLesson] = useState("");

  const startClosing = (t: OptionsTradeRecord) => {
    setClosingId(t.id);
    setExitPriceInput("");
    setPnlInput("");
    setCloseReason("");
    setLesson("");
  };

  const handleExitPriceChange = (t: OptionsTradeRecord, raw: string) => {
    setExitPriceInput(raw);
    const ex = parseLocaleNumber(raw);
    const entry = t.entry_fill_price ?? t.entry_limit_mid;
    if (ex !== null) {
      const est = (ex - entry) * 100 * t.contracts_opened;
      setPnlInput(est.toFixed(2));
    }
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* Left: Open Positions */}
      <div className="lg:col-span-7 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-ink">
            Trades Activos ({openTrades.length})
          </h2>
          <span className="text-[11px] text-subtle">Stop sobre el activo · Parcial +40/+50%</span>
        </div>

        {openTrades.length === 0 ? (
          <div className="glass-card text-center py-8">
            <p className="text-sm font-medium text-ink">Sin posiciones abiertas</p>
            <p className="mt-1 text-xs text-subtle">
              Analiza una captura en la primera pestaña y confirma con precio de invalidación.
            </p>
          </div>
        ) : (
          openTrades.map((t) => {
            const strikeLabel = t.short_strike
              ? `${t.long_strike}/${t.short_strike}`
              : `${t.long_strike}`;
            const isClosing = closingId === t.id;
            const entry = t.entry_fill_price ?? t.entry_limit_mid;

            return (
              <article key={t.id} className="glass-card space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-base font-bold text-ink">
                        {t.symbol} {strikeLabel}
                      </span>
                      <span className="rounded-md border border-line bg-surface-soft px-2 py-0.5 text-[10px] font-semibold text-ink">
                        {t.strategy_type}
                      </span>
                      <span className="text-[11px] font-mono text-subtle">
                        {t.dte_at_decision} DTE
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-muted font-mono">
                      {t.contracts_opened} cts · Entrada ${entry.toFixed(2)} · Riesgo est. $
                      {t.total_planned_risk_usd.toFixed(0)}
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1 font-mono text-xs font-semibold text-rose-700 dark:text-rose-300">
                      <ShieldAlert size={13} />
                      Stop {t.symbol} ${t.invalidation_underlying_price?.toFixed(2)}
                    </span>
                  </div>
                </div>

                {/* Live Playbook: Qué SÍ hacer (checklist) y Qué NO hacer (reglas rojas) */}
                <ActiveTradePlaybook
                  trade={t}
                  antiThetaAlert={alerts.find(
                    (a) => a.trade_id === t.id && a.alert_type === "ANTI_THETA_30PCT"
                  )}
                  highlighted={highlightedTradeId === t.id}
                />

                {/* Mechanical Partial Target Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-soft/45 px-3 py-2 text-xs">
                  <div className="flex items-center gap-2">
                    <Target size={14} className="text-emerald-600 dark:text-emerald-400" />
                    <span className="text-muted">
                      Parcial 50%:{" "}
                      <strong className="font-mono text-ink">
                        ${t.partial_target_price_40?.toFixed(2) ?? "—"} – $
                        {t.partial_target_price_50?.toFixed(2) ?? "—"}
                      </strong>
                    </span>
                  </div>
                  {t.partial_taken_at ? (
                    <span className="rounded-full bg-emerald-600/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                      ✓ Parcial tomado ({t.partial_contracts_closed} cts · stop a entrada)
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() =>
                        void onTakePartial(t.id, {
                          action: "TAKE_PARTIAL",
                          partialContractsClosed: Math.max(1, Math.ceil(t.contracts_opened / 2)),
                          partialExitPrice: t.partial_target_price_40 ?? undefined,
                          stopMovedToBreakeven: true,
                        })
                      }
                      className="rounded-lg border border-emerald-600/45 bg-emerald-600/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600/20 transition"
                    >
                      Marcar parcial 50% + BE
                    </button>
                  )}
                </div>

                {/* Close Trade Inline Form */}
                {isClosing ? (
                  <div className="rounded-xl border border-line bg-surface-raised p-3 space-y-2.5">
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <label className="block space-y-1">
                        <span className="text-[11px] text-subtle">Precio salida opción</span>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={exitPriceInput}
                          onChange={(e) => handleExitPriceChange(t, e.target.value)}
                          placeholder={`Ej. ${(entry * 1.35).toFixed(2)}`}
                          className="input-field !py-1.5 text-xs font-mono"
                        />
                      </label>
                      <label className="block space-y-1">
                        <span className="text-[11px] text-subtle">PnL realizado (USD) *</span>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={pnlInput}
                          onChange={(e) => setPnlInput(e.target.value)}
                          placeholder="Ej. -180 o +320"
                          className="input-field !py-1.5 text-xs font-mono"
                        />
                      </label>
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <input
                        type="text"
                        value={closeReason}
                        onChange={(e) => setCloseReason(e.target.value)}
                        placeholder="Motivo (Stop técnico / Target / Anti-Theta)"
                        className="input-field !py-1.5 text-xs"
                      />
                      <input
                        type="text"
                        value={lesson}
                        onChange={(e) => setLesson(e.target.value)}
                        placeholder="Lección clave (1 línea)"
                        className="input-field !py-1.5 text-xs"
                      />
                    </div>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setClosingId(null)}
                        className="btn-secondary !py-1.5 !px-3 text-xs"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        disabled={submitting || parseLocaleNumber(pnlInput) === null}
                        onClick={async () => {
                          const pnl = parseLocaleNumber(pnlInput);
                          if (pnl === null) return;
                          const ex = parseLocaleNumber(exitPriceInput);
                          await onCloseTrade(t.id, {
                            action: "CLOSE",
                            exitPrice: ex ?? undefined,
                            realizedPnlUsd: pnl,
                            closeReason: closeReason.trim() || undefined,
                            lessonNotes: lesson.trim() || undefined,
                          });
                          setClosingId(null);
                        }}
                        className="btn-primary !py-1.5 !px-3.5 text-xs"
                      >
                        Confirmar cierre
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[11px] text-subtle">
                      Abierto: {t.opened_at ? formatDateTime(t.opened_at) : "—"}
                    </span>
                    <button
                      type="button"
                      onClick={() => startClosing(t)}
                      className="btn-secondary !py-1.5 !px-3 text-xs font-semibold"
                    >
                      Cerrar trade (registrar PnL)
                    </button>
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>

      {/* Right: Scheduled & Sent Alerts */}
      <div className="lg:col-span-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-ink flex items-center gap-1.5">
            <Bell size={15} className="text-primary-bright" />
            Alertas Programadas ({activeAlerts.length})
          </h2>
          <span className="text-[10px] font-mono text-subtle">09:30–16:15 ET</span>
        </div>

        {activeAlerts.length === 0 ? (
          <div className="glass-card text-center py-8">
            <p className="text-xs text-subtle">
              Sin alertas pendientes. Se generan automáticamente al abrir o descartar un trade.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {activeAlerts.map((a) => {
              const isSent = a.status === "SENT";
              return (
                <div
                  key={a.id}
                  className={`rounded-2xl border p-3.5 space-y-2 ${
                    isSent
                      ? "border-amber-500/55 bg-amber-500/[0.08]"
                      : "border-line bg-surface-raised/85"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-soft px-2 py-0.5 text-[10px] font-semibold text-ink">
                        {ALERT_TYPE_LABEL[a.alert_type]}
                      </span>
                      <span
                        className={`ml-1.5 text-[10px] font-mono font-semibold ${
                          isSent ? "text-amber-700 dark:text-amber-300" : "text-subtle"
                        }`}
                      >
                        {isSent ? "ENVIADA" : "PROGRAMADA"}
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1 text-[10px] font-mono text-subtle">
                      <Clock size={11} />
                      {formatDateTime(a.scheduled_for)}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-ink">{a.title}</p>
                  <p className="text-xs text-muted leading-snug">{a.body}</p>
                  <div className="flex items-center justify-end gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => void onMarkAlert(a.id, "ACKNOWLEDGED")}
                      className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface-soft px-2.5 py-1 text-[11px] font-medium text-ink hover:border-primary"
                    >
                      <Check size={12} /> Confirmar
                    </button>
                    <button
                      type="button"
                      onClick={() => void onMarkAlert(a.id, "DISMISSED")}
                      aria-label="Descartar alerta"
                      className="rounded-lg border border-line bg-surface-soft p-1 text-subtle hover:text-ink"
                    >
                      <X size={12} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
