"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Bell,
  BellPlus,
  Bookmark,
  Camera,
  Check,
  Clock,
  ExternalLink,
  ShieldAlert,
  Target,
  Trash2,
  TrendingUp,
  X,
} from "lucide-react";
import type { OptionsAlertRecord, OptionsTradeRecord } from "../services/trading-repository";
import { parseLocaleNumber } from "../engine/number-normalizer";
import { ActiveTradePlaybook } from "./ActiveTradePlaybook";
import { SavedTicketCard } from "./SavedTicketCard";
import { FillCaptureModal } from "./FillCaptureModal";
import { TradeHealthCheckDrawer } from "./TradeHealthCheckDrawer";
import { CustomReminderPopover } from "./CustomReminderPopover";

interface ActiveTradesAndAlertsTabProps {
  trades: OptionsTradeRecord[];
  alerts: OptionsAlertRecord[];
  highlightedTradeId?: string | null;
  submitting: boolean;
  onRefreshAll: () => Promise<void>;
  onConfirmFill: (
    tradeId: string,
    payload: {
      action: "CONFIRM_FILL";
      executionId?: string;
      entryFillPrice: number;
      contractsOpened: number;
      commissionUsd?: number;
      invalidationUnderlyingPrice: number;
      thesisNotes?: string;
    }
  ) => Promise<unknown>;
  onDiscardPlanned: (
    tradeId: string,
    payload: { action: "DISCARD_PLANNED"; discardReason?: string }
  ) => Promise<unknown>;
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
  onCreateReminder: (payload: {
    tradeId: string;
    scheduledFor: string;
    title: string;
    body?: string;
  }) => Promise<unknown>;
  onMarkAlert: (alertId: string, status: "ACKNOWLEDGED" | "DISMISSED") => Promise<void>;
  onDeleteAlert: (alertId: string) => Promise<void>;
}

const ALERT_TYPE_LABEL: Record<OptionsAlertRecord["alert_type"], string> = {
  TICKET_FILL_CHECK: "Revisar Ticket",
  ANTI_THETA_30PCT: "Anti-Theta (30%)",
  PARTIAL_TAKE_PROFIT: "Toma Parcial 50%",
  GAMMA_THETA_RED_ZONE: "Zona Roja <5 DTE",
  DISCARDED_EOD_AUDIT: "Auditoría 16:05 ET",
  CUSTOM_REMINDER: "Recordatorio",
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
  onRefreshAll,
  onConfirmFill,
  onDiscardPlanned,
  onTakePartial,
  onCloseTrade,
  onCreateReminder,
  onMarkAlert,
  onDeleteAlert,
}: ActiveTradesAndAlertsTabProps) {
  const plannedTrades = trades.filter((t) => t.status === "PLANNED");
  const openTrades = trades.filter((t) => t.status === "OPEN");
  const activeAlerts = alerts.filter((a) => a.status === "PENDING" || a.status === "SENT");

  const [fillModalTrade, setFillModalTrade] = useState<OptionsTradeRecord | null>(null);
  const [healthDrawerTradeId, setHealthDrawerTradeId] = useState<string | null>(null);
  const [reminderTradeId, setReminderTradeId] = useState<string | null>(null);

  const [closingId, setClosingId] = useState<string | null>(null);
  const [exitPriceInput, setExitPriceInput] = useState("");
  const [pnlInput, setPnlInput] = useState("");
  const [closeReason, setCloseReason] = useState("");
  const [lesson, setLesson] = useState("");

  const startClosing = (t: OptionsTradeRecord) => {
    setClosingId(t.id);
    setExitPriceInput(t.last_checked_option_price ? t.last_checked_option_price.toFixed(2) : "");
    const entry = t.entry_fill_price ?? t.entry_limit_mid;
    if (t.last_checked_option_price) {
      const remaining = Math.max(1, t.contracts_opened - (t.partial_contracts_closed || 0));
      setPnlInput(((t.last_checked_option_price - entry) * 100 * remaining).toFixed(2));
    } else {
      setPnlInput("");
    }
    setCloseReason("");
    setLesson("");
  };

  const handleExitPriceChange = (t: OptionsTradeRecord, raw: string) => {
    setExitPriceInput(raw);
    const ex = parseLocaleNumber(raw);
    const entry = t.entry_fill_price ?? t.entry_limit_mid;
    if (ex !== null) {
      const remaining = Math.max(1, t.contracts_opened - (t.partial_contracts_closed || 0));
      const est = (ex - entry) * 100 * remaining;
      setPnlInput(est.toFixed(2));
    }
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* Left: Saved Tickets + Open Positions */}
      <div className="lg:col-span-7 space-y-5">
        {/* Saved Tickets (PLANNED) */}
        {plannedTrades.length > 0 && (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-ink flex items-center gap-1.5">
                <Bookmark size={14} className="text-amber-600 dark:text-amber-400" />
                Tickets Guardados ({plannedTrades.length})
              </h2>
              <span className="text-[11px] text-subtle">
                Sube tu captura de compra al llenarse en IBKR
              </span>
            </div>

            {plannedTrades.map((t) => (
              <SavedTicketCard
                key={t.id}
                trade={t}
                highlighted={highlightedTradeId === t.id}
                submitting={submitting}
                onOpenFillModal={setFillModalTrade}
                onDiscardPlanned={(id) =>
                  onDiscardPlanned(id, {
                    action: "DISCARD_PLANNED",
                    discardReason: "Ticket guardado descartado manualmente",
                  })
                }
                onCreateReminder={onCreateReminder}
              />
            ))}
          </section>
        )}

        {/* Active Open Trades */}
        <section className="space-y-3">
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
                {plannedTrades.length > 0
                  ? "Cuando se ejecute alguno de tus tickets guardados arriba, sube la captura de compra para activarlo aquí."
                  : "Analiza una captura en la primera pestaña para guardar un ticket o abrir un trade con precio de invalidación."}
              </p>
            </div>
          ) : (
            openTrades.map((t) => {
              const strikeLabel = t.short_strike
                ? `${t.long_strike}/${t.short_strike}${t.direction === "BULLISH" ? "C" : "P"}`
                : `${t.long_strike}${t.direction === "BULLISH" ? "C" : "P"}`;
              const isClosing = closingId === t.id;
              const isHealthOpen = healthDrawerTradeId === t.id;
              const isReminderOpen = reminderTradeId === t.id;
              const entry = t.entry_fill_price ?? t.entry_limit_mid;

              return (
                <article key={t.id} className="glass-card space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-base font-bold text-ink">
                          {t.symbol} {strikeLabel}
                        </span>
                        <span className="rounded-md border border-line bg-surface-soft px-2 py-0.5 text-[10px] font-semibold text-ink">
                          {t.strategy_type}
                        </span>
                        <span className="text-[11px] font-mono text-subtle">
                          {t.dte_at_decision} DTE
                        </span>
                        {t.last_checked_option_price !== null && (
                          <span className="rounded-full border border-primary/35 bg-primary/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-ink">
                            Últ. check: ${t.last_checked_option_price.toFixed(2)}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-muted font-mono">
                        {t.contracts_opened} cts · Entrada ${entry.toFixed(2)}
                        {t.commission_usd > 0 ? ` · Com. $${t.commission_usd.toFixed(2)}` : ""}
                        {" · "}Riesgo est. ${t.total_planned_risk_usd.toFixed(0)}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {t.execution_capture_signed_url && (
                        <a
                          href={t.execution_capture_signed_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface-soft px-2 py-1 text-[11px] font-medium text-ink hover:border-primary"
                        >
                          Compra <ExternalLink size={11} />
                        </a>
                      )}
                      <span className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1 font-mono text-xs font-semibold text-rose-700 dark:text-rose-300">
                        <ShieldAlert size={13} />
                        Stop {t.symbol} ${t.invalidation_underlying_price?.toFixed(2)}
                      </span>
                    </div>
                  </div>

                  {t.cool_off_override_warning && (
                    <div className="rounded-xl border border-amber-500/50 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-900 dark:text-amber-200 flex items-center gap-2">
                      <AlertTriangle size={13} className="shrink-0" />
                      <span>
                        Registrado durante periodo COOL-OFF 24h: respeta estrictamente tu stop en{" "}
                        <strong>
                          {t.symbol} ${t.invalidation_underlying_price?.toFixed(2)}
                        </strong>{" "}
                        y no agregues contratos.
                      </span>
                    </div>
                  )}

                  {/* Quick Live Management Action Strip */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setHealthDrawerTradeId((prev) => (prev === t.id ? null : t.id))
                      }
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                        isHealthOpen
                          ? "border-primary bg-primary/15 text-ink"
                          : "border-primary/45 bg-primary/[0.07] text-ink hover:bg-primary/15"
                      }`}
                    >
                      <TrendingUp size={13} className="text-primary-bright" />
                      Revisar rentabilidad / ¿Qué hago?
                    </button>

                    <button
                      type="button"
                      onClick={() => setFillModalTrade(t)}
                      className="btn-secondary !py-1.5 !px-2.5 text-xs"
                    >
                      <Camera size={12} />
                      {t.execution_capture_signed_url ? "Actualizar captura" : "Captura compra"}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setReminderTradeId((prev) => (prev === t.id ? null : t.id))
                      }
                      className="btn-secondary !py-1.5 !px-2.5 text-xs"
                    >
                      <BellPlus size={12} />
                      Recordatorio
                    </button>
                  </div>

                  {/* Live Profitability Check-in Drawer */}
                  {isHealthOpen && (
                    <TradeHealthCheckDrawer
                      trade={t}
                      onCheckinCompleted={onRefreshAll}
                      onQuickTakePartial={() => {
                        void onTakePartial(t.id, {
                          action: "TAKE_PARTIAL",
                          partialContractsClosed: Math.max(1, Math.ceil(t.contracts_opened / 2)),
                          partialExitPrice:
                            t.last_checked_option_price ?? t.partial_target_price_40 ?? undefined,
                          stopMovedToBreakeven: true,
                        });
                      }}
                      onQuickCloseTrade={() => {
                        setHealthDrawerTradeId(null);
                        startClosing(t);
                      }}
                      onClose={() => setHealthDrawerTradeId(null)}
                    />
                  )}

                  {/* Custom Reminder Popover */}
                  {isReminderOpen && (
                    <CustomReminderPopover
                      tradeId={t.id}
                      symbol={t.symbol}
                      strikeLabel={strikeLabel}
                      submitting={submitting}
                      onCreate={onCreateReminder}
                      onClose={() => setReminderTradeId(null)}
                    />
                  )}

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
        </section>
      </div>

      {/* Right: Scheduled & Sent Alerts */}
      <div className="lg:col-span-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-ink flex items-center gap-1.5">
            <Bell size={15} className="text-primary-bright" />
            Alertas y Recordatorios ({activeAlerts.length})
          </h2>
          <span className="text-[10px] font-mono text-subtle">09:00–16:45 ET</span>
        </div>

        {activeAlerts.length === 0 ? (
          <div className="glass-card text-center py-8">
            <p className="text-xs text-subtle">
              Sin alertas pendientes. Se generan automáticamente al guardar un ticket, abrir o
              descartar un trade, o al crear recordatorios personalizados.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {activeAlerts.map((a) => {
              const isSent = a.status === "SENT";
              const isCustom = a.alert_type === "CUSTOM_REMINDER";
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
                    {isCustom && a.status === "PENDING" && (
                      <button
                        type="button"
                        onClick={() => void onDeleteAlert(a.id)}
                        aria-label="Eliminar recordatorio"
                        className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface-soft px-2 py-1 text-[11px] text-subtle hover:text-rose-600"
                      >
                        <Trash2 size={11} /> Eliminar
                      </button>
                    )}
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

      {/* Purchase / Execution Screenshot Capture Modal */}
      {fillModalTrade && (
        <FillCaptureModal
          trade={fillModalTrade}
          submitting={submitting}
          onConfirmFill={onConfirmFill}
          onClose={() => setFillModalTrade(null)}
        />
      )}
    </div>
  );
}
