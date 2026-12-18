"use client";

import { useState } from "react";
import {
  BellPlus,
  Bookmark,
  Camera,
  Check,
  Copy,
  ShieldAlert,
  Target,
  Trash2,
} from "lucide-react";
import type { OptionsTradeRecord } from "../services/trading-repository";
import { roundToTick } from "../engine/number-normalizer";
import { CustomReminderPopover } from "./CustomReminderPopover";

interface SavedTicketCardProps {
  trade: OptionsTradeRecord;
  highlighted?: boolean;
  submitting: boolean;
  onOpenFillModal: (trade: OptionsTradeRecord) => void;
  onDiscardPlanned: (tradeId: string) => Promise<unknown>;
  onCreateReminder: (payload: {
    tradeId: string;
    scheduledFor: string;
    title: string;
    body?: string;
  }) => Promise<unknown>;
}

export function SavedTicketCard({
  trade,
  highlighted = false,
  submitting,
  onOpenFillModal,
  onDiscardPlanned,
  onCreateReminder,
}: SavedTicketCardProps) {
  const [copied, setCopied] = useState(false);
  const [showReminder, setShowReminder] = useState(false);

  const strikeLabel = trade.short_strike
    ? `${trade.long_strike}/${trade.short_strike}${trade.direction === "BULLISH" ? "C" : "P"}`
    : `${trade.long_strike}${trade.direction === "BULLISH" ? "C" : "P"}`;

  const profitTaker45 = roundToTick(trade.entry_limit_mid * 1.45, 0.01);

  const copyTicket = async () => {
    const fallbackText = [
      `IBKR TICKET GUARDADO — ${trade.symbol} ${strikeLabel} (${trade.dte_at_decision} DTE)`,
      `• Limit Price (Mid): $${trade.entry_limit_mid.toFixed(2)}`,
      `• Quantity sugerida: ${trade.contracts_recommended > 0 ? `${trade.contracts_recommended} cts` : "Definir con stop"}`,
      `• Profit Taker (+45%): Limit $${profitTaker45.toFixed(2)}`,
      `• Stop en ${trade.symbol}: ${trade.invalidation_underlying_price ? `$${trade.invalidation_underlying_price.toFixed(2)}` : "Definir antes de abrir"}`,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(
        trade.ticket_snapshot_json?.copyableSummary || fallbackText
      );
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      /* ignore */
    }
  };

  return (
    <article
      className={`glass-card space-y-3 border ${
        highlighted ? "border-primary/70 ring-1 ring-primary/35" : "border-amber-500/40"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/40 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
              <Bookmark size={10} />
              Ticket Guardado
            </span>
            <span className="font-mono text-base font-bold text-ink">
              {trade.symbol} {strikeLabel}
            </span>
            <span className="rounded-md border border-line bg-surface-soft px-2 py-0.5 text-[10px] font-semibold text-ink">
              {trade.strategy_type}
            </span>
            <span className="text-[11px] font-mono text-subtle">
              {trade.dte_at_decision} DTE
            </span>
          </div>
          <p className="mt-1 text-xs text-muted font-mono">
            Limit Mid <strong className="text-ink">${trade.entry_limit_mid.toFixed(2)}</strong>
            {" · "}
            {trade.contracts_recommended > 0
              ? `${trade.contracts_recommended} cts sugeridos`
              : "Cantidad pendiente"}
            {trade.expiration_date ? ` · Vence ${trade.expiration_date}` : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-600/35 bg-emerald-600/10 px-2 py-1 font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
            <Target size={12} />
            PT ${profitTaker45.toFixed(2)}
          </span>
          <span className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2 py-1 font-mono text-[11px] font-semibold text-rose-700 dark:text-rose-300">
            <ShieldAlert size={12} />
            Stop{" "}
            {trade.invalidation_underlying_price
              ? `${trade.symbol} $${trade.invalidation_underlying_price.toFixed(2)}`
              : "Pendiente"}
          </span>
        </div>
      </div>

      {trade.thesis_notes && (
        <p className="text-xs text-muted rounded-lg border border-line/70 bg-surface-soft/35 px-2.5 py-1.5">
          {trade.thesis_notes}
        </p>
      )}

      {/* Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-line/80">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={submitting}
            onClick={() => onOpenFillModal(trade)}
            className="btn-primary !py-1.5 !px-3 text-xs font-semibold"
          >
            <Camera size={13} />
            Subir captura de compra
          </button>

          <button
            type="button"
            onClick={() => void copyTicket()}
            className="btn-secondary !py-1.5 !px-2.5 text-xs"
          >
            {copied ? (
              <>
                <Check size={12} className="text-emerald-600" /> Copiado
              </>
            ) : (
              <>
                <Copy size={12} /> Copiar ticket
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowReminder((v) => !v)}
            className="btn-secondary !py-1.5 !px-2.5 text-xs"
          >
            <BellPlus size={12} />
            Recordatorio
          </button>
        </div>

        <button
          type="button"
          disabled={submitting}
          onClick={() => void onDiscardPlanned(trade.id)}
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-subtle hover:text-rose-600 dark:hover:text-rose-400 transition"
        >
          <Trash2 size={12} />
          Descartar
        </button>
      </div>

      {showReminder && (
        <CustomReminderPopover
          tradeId={trade.id}
          symbol={trade.symbol}
          strikeLabel={strikeLabel}
          submitting={submitting}
          onCreate={onCreateReminder}
          onClose={() => setShowReminder(false)}
        />
      )}
    </article>
  );
}
