"use client";

import { useState } from "react";
import {
  AlertTriangle,
  BookmarkPlus,
  Check,
  Clock,
  Copy,
  Lock,
  ReceiptText,
  ShieldCheck,
  ShieldOff,
} from "lucide-react";
import type { IbkrOrderTicketSpec } from "../engine/ibkr-ticket";

interface IbkrTicketGuideCardProps {
  ticket: IbkrOrderTicketSpec;
  onSaveTicket?: () => void;
  savingTicket?: boolean;
}

export function IbkrTicketGuideCard({
  ticket,
  onSaveTicket,
  savingTicket = false,
}: IbkrTicketGuideCardProps) {
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const copyValue = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(key);
      window.setTimeout(() => setCopiedField(null), 1600);
    } catch {
      /* clipboard unavailable */
    }
  };

  return (
    <section
      className={`rounded-2xl border p-4 space-y-3.5 ${
        ticket.isBlocked
          ? "border-rose-500/40 bg-surface-raised/60 opacity-90"
          : "border-line bg-surface-raised/95"
      }`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {ticket.isBlocked ? (
            <Lock size={16} className="text-rose-600 dark:text-rose-400" />
          ) : (
            <ReceiptText size={16} className="text-primary-bright" />
          )}
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink">
              Guía de Ticket IBKR lista para copiar
              {ticket.isBlocked ? " (Solo vista educativa · Semáforo ROJO)" : ""}
            </h3>
            <p className="font-mono text-[11px] text-muted">
              {ticket.contractLabel} · {ticket.expirationLabel}
            </p>
          </div>
        </div>

        {!ticket.isBlocked && (
          <div className="flex flex-wrap items-center gap-2">
            {onSaveTicket && (
              <button
                type="button"
                disabled={savingTicket}
                onClick={onSaveTicket}
                className="btn-primary !py-1.5 !px-3 text-xs font-semibold"
              >
                <BookmarkPlus size={13} />
                {savingTicket ? "Guardando…" : "Guardar ticket"}
              </button>
            )}
            <button
              type="button"
              onClick={() => void copyValue("all", ticket.copyableSummary)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface-soft px-3 py-1.5 text-xs font-semibold text-ink hover:border-primary transition"
            >
              {copiedField === "all" ? (
                <>
                  <Check size={13} className="text-emerald-600 dark:text-emerald-400" />
                  ¡Ticket copiado!
                </>
              ) : (
                <>
                  <Copy size={13} />
                  Copiar ticket completo
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {/* Prominent Delayed Data Warning Banner */}
      {ticket.isDelayedData && (
        <div className="rounded-xl border border-amber-500/60 bg-amber-500/[0.11] px-3.5 py-2.5 flex items-start gap-2.5">
          <Clock size={16} className="mt-0.5 shrink-0 text-amber-700 dark:text-amber-300" />
          <div className="text-xs leading-snug">
            <p className="font-bold text-amber-900 dark:text-amber-200">
              Delayed Data detectado (cotizaciones con ~15 min de retraso)
            </p>
            <p className="text-ink mt-0.5">
              NUNCA uses orden <strong>Market</strong> con datos retrasados. Confirma el Bid/Ask
              actual o activa datos en tiempo real en IBKR antes de enviar tu orden{" "}
              <strong>Limit</strong>.
            </p>
          </div>
        </div>
      )}

      {/* Blocked State Note */}
      {ticket.isBlocked ? (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/[0.07] px-3.5 py-2.5 text-xs text-ink flex items-start gap-2">
          <AlertTriangle size={15} className="mt-0.5 shrink-0 text-rose-600 dark:text-rose-400" />
          <span>
            El ticket de compra simple está bloqueado por filtro <strong>ROJO</strong>. Usa arriba
            el botón <strong>Pegar 2.ª captura</strong> con un vencimiento más largo (o cambia a{" "}
            <strong>Vertical Spread</strong> si está disponible) para generar un ticket ejecutable.
          </span>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
          {/* Left Column: Core IBKR Entry Order Ticket */}
          <div className="lg:col-span-6 rounded-xl border border-line bg-surface-soft/45 p-3.5 space-y-2.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-subtle">
              1 · Orden de Entrada (Ticket IBKR)
            </p>

            <div className="grid grid-cols-2 gap-2">
              <TicketField label="Acción" value={ticket.actionLabel} highlight="emerald" />
              <TicketField
                label="Order Type"
                value={ticket.orderType}
                sub={ticket.orderTypeWarning}
                highlight="emerald"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-lg border border-line bg-surface-raised p-2.5">
                <p className="text-[10px] uppercase tracking-wider text-subtle">Limit Price (Mid)</p>
                <div className="mt-0.5 flex items-center justify-between gap-1">
                  <span className="font-mono text-base font-bold text-ink tabular-nums">
                    ${ticket.limitPrice.toFixed(2)}
                  </span>
                  <button
                    type="button"
                    onClick={() => void copyValue("limit", ticket.limitPrice.toFixed(2))}
                    className="inline-flex items-center gap-1 rounded-md border border-line bg-surface-soft px-2 py-0.5 text-[10px] font-semibold text-ink hover:border-primary"
                  >
                    {copiedField === "limit" ? <Check size={11} /> : <Copy size={11} />}
                    {copiedField === "limit" ? "Ok" : "Copiar"}
                  </button>
                </div>
                {ticket.bidReference !== null && ticket.askReference !== null && (
                  <p className="mt-0.5 font-mono text-[10px] text-subtle">
                    Bid ${ticket.bidReference.toFixed(2)} · Ask ${ticket.askReference.toFixed(2)}
                  </p>
                )}
              </div>

              <div className="rounded-lg border border-line bg-surface-raised p-2.5">
                <p className="text-[10px] uppercase tracking-wider text-subtle">Quantity</p>
                <p className="mt-0.5 font-mono text-base font-bold text-ink tabular-nums">
                  {ticket.quantity !== null ? `${ticket.quantity} cts` : "Pendiente"}
                </p>
                <p className="mt-0.5 text-[10px] text-subtle leading-tight">
                  {ticket.quantityHint}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div className="rounded-lg border border-line/70 bg-surface-raised/70 px-2.5 py-1.5 flex items-center justify-between">
                <span className="text-subtle">Trading Session</span>
                <strong className="font-mono text-ink">{ticket.tradingSession}</strong>
              </div>
              <div className="rounded-lg border border-line/70 bg-surface-raised/70 px-2.5 py-1.5 flex items-center justify-between">
                <span className="text-subtle">All or None</span>
                <strong className="font-mono text-ink">{ticket.allOrNone}</strong>
              </div>
            </div>
          </div>

          {/* Right Column: Attach Orders (Profit Taker ON / Stop Loss OFF) */}
          <div className="lg:col-span-6 rounded-xl border border-line bg-surface-soft/45 p-3.5 space-y-2.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-subtle">
              2 · Attach Orders (Salida y Protección)
            </p>

            {/* Profit Taker ON */}
            <div className="rounded-lg border border-emerald-600/40 bg-emerald-600/[0.07] p-2.5 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                  <ShieldCheck size={14} />
                  Profit Taker: ACTIVADO (ON)
                </span>
                <button
                  type="button"
                  onClick={() => void copyValue("pt", ticket.profitTaker.price.toFixed(2))}
                  className="inline-flex items-center gap-1 rounded-md border border-emerald-600/40 bg-surface-raised px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-700 dark:text-emerald-300 hover:border-emerald-500"
                >
                  {copiedField === "pt" ? <Check size={11} /> : <Copy size={11} />}
                  Limit ${ticket.profitTaker.price.toFixed(2)} (+{ticket.profitTaker.gainPct}%)
                </button>
              </div>
              <p className="text-[11px] text-ink leading-snug">{ticket.profitTaker.quantityNote}</p>
            </div>

            {/* Stop Loss OFF — Underlying Alert */}
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/[0.06] p-2.5 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-700 dark:text-rose-300">
                  <ShieldOff size={14} />
                  {ticket.stopLoss.ruleLabel}
                </span>
                {ticket.stopLoss.underlyingAlertPrice !== null && (
                  <button
                    type="button"
                    onClick={() =>
                      void copyValue("stop", ticket.stopLoss.underlyingAlertPrice!.toFixed(2))
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-rose-500/40 bg-surface-raised px-2 py-0.5 font-mono text-[11px] font-bold text-rose-700 dark:text-rose-300 hover:border-rose-500"
                  >
                    {copiedField === "stop" ? <Check size={11} /> : <Copy size={11} />}
                    Alerta {ticket.stopLoss.underlyingSymbol} $
                    {ticket.stopLoss.underlyingAlertPrice.toFixed(2)}
                  </button>
                )}
              </div>
              <p className="text-[11px] text-ink leading-snug">{ticket.stopLoss.ruleDetail}</p>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

function TicketField({
  label,
  value,
  sub,
  highlight,
}: {
  label: string;
  value: string;
  sub?: string;
  highlight?: "emerald";
}) {
  return (
    <div className="rounded-lg border border-line bg-surface-raised p-2.5">
      <p className="text-[10px] uppercase tracking-wider text-subtle">{label}</p>
      <p
        className={`mt-0.5 text-sm font-bold ${
          highlight === "emerald" ? "text-emerald-700 dark:text-emerald-300" : "text-ink"
        }`}
      >
        {value}
      </p>
      {sub && <p className="text-[10px] font-medium text-rose-600 dark:text-rose-400">{sub}</p>}
    </div>
  );
}
