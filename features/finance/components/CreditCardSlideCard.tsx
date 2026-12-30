"use client";

import { CalendarClock, ChevronRight, CreditCard, Star } from "lucide-react";
import {
  formatAccountDisplayName,
  formatMoney,
  type FinanceAccountWithCycle,
} from "../types";

export function getCreditCardStatusBadge(card: FinanceAccountWithCycle) {
  const cyc = card.cycle;
  if (cyc?.isPaidThisCycle) {
    return {
      label: "Ciclo pagado",
      cls: "border-success-line bg-success-soft text-success",
    };
  }
  if (cyc?.isMinimumPaidThisCycle) {
    return {
      label: "Mín. cubierto",
      cls: "border-primary/40 bg-primary/14 text-primary-bright",
    };
  }
  if (cyc?.urgency === "due_today") {
    return {
      label: "Vence hoy",
      cls: "border-danger-line bg-danger-soft text-danger-text",
    };
  }
  if (cyc?.urgency === "urgent_48h" && cyc.daysUntilDue !== null) {
    return {
      label: `Vence en ${cyc.daysUntilDue}d`,
      cls: "border-danger-line bg-danger-soft text-danger-text",
    };
  }
  if (cyc?.urgency === "upcoming_5d" && cyc.daysUntilDue !== null) {
    return {
      label: `Vence en ${cyc.daysUntilDue}d`,
      cls: "border-warning-line bg-warning-soft text-warning",
    };
  }
  if (cyc?.nextDueDate && cyc.daysUntilDue !== null) {
    return {
      label: `Pago en ${cyc.daysUntilDue}d`,
      cls: "border-line bg-surface-soft text-muted",
    };
  }
  return null;
}

export function CreditCardSlideCard({
  card,
  displayCurrency,
  fmtDisplay,
  selected,
  togglingFavorite = false,
  onSelect,
  onToggleFavorite,
}: {
  card: FinanceAccountWithCycle;
  displayCurrency: string;
  fmtDisplay: (
    amountInBase: number,
    options?: { signed?: boolean; compact?: boolean }
  ) => string;
  selected: boolean;
  togglingFavorite?: boolean;
  onSelect: () => void;
  onToggleFavorite: () => void;
}) {
  const cyc = card.cycle;
  const util = cyc?.utilizationPct ?? null;
  const isBimonetary = Boolean(card.secondary_currency);
  const contadoPrimary =
    cyc?.amountDueEstimate ?? card.statement_balance ?? card.current_balance;
  const contadoSecondary = isBimonetary
    ? cyc?.secondaryAmountDueEstimate ??
      card.secondary_statement_balance ??
      card.secondary_balance ??
      0
    : 0;
  const isOverLimit =
    (card.available_credit !== null &&
      card.available_credit !== undefined &&
      card.available_credit <= 0) ||
    (isBimonetary &&
      card.secondary_available_credit !== null &&
      card.secondary_available_credit !== undefined &&
      card.secondary_available_credit <= 0) ||
    (util !== null && util >= 100);
  const statusBadge = getCreditCardStatusBadge(card);

  return (
    <div
      data-card-slide-id={card.id}
      className={`snap-start shrink-0 w-[85%] max-w-[320px] sm:w-[304px] rounded-2xl border p-4 transition-colors flex flex-col justify-between gap-3 ${
        selected
          ? "border-brand-accent-line bg-surface-raised ring-1 ring-brand-accent/30"
          : "border-line bg-surface-raised hover:border-line-strong"
      }`}
    >
      {/* Top row: Card icon + title + favorite star */}
      <div className="flex items-start justify-between gap-2">
        <button
          type="button"
          onClick={onSelect}
          aria-pressed={selected}
          className="flex items-start gap-2.5 min-w-0 flex-1 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-lg"
        >
          <span
            aria-hidden="true"
            className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
              isOverLimit
                ? "border-danger-line bg-danger-soft text-danger-text"
                : "border-line bg-surface-soft text-primary-bright"
            }`}
          >
            <CreditCard size={17} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-ink truncate">
              {formatAccountDisplayName(card)}
            </span>
            <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-subtle">
              <span className="truncate max-w-[120px]">
                {card.institution || "Tarjeta de crédito"}
              </span>
              <span className="rounded border border-line bg-surface-soft px-1 py-0.5 text-[10px] font-mono font-semibold text-muted leading-none">
                {card.currency}
                {isBimonetary ? `+${card.secondary_currency}` : ""}
              </span>
            </span>
          </span>
        </button>

        <button
          type="button"
          disabled={togglingFavorite}
          onClick={(e) => {
            e.stopPropagation();
            onToggleFavorite();
          }}
          aria-pressed={card.is_favorite}
          aria-label={
            card.is_favorite
              ? `Quitar ${card.name} de favoritas`
              : `Marcar ${card.name} como favorita`
          }
          title={card.is_favorite ? "Quitar de favoritas" : "Marcar como favorita"}
          className={`inline-flex h-10 w-10 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-xl border transition cursor-pointer disabled:opacity-60 ${
            card.is_favorite
              ? "border-warning-line bg-warning-soft text-warning"
              : "border-transparent bg-surface-soft/55 text-subtle hover:border-line hover:text-ink"
          }`}
        >
          <Star
            size={15}
            aria-hidden="true"
            className={card.is_favorite ? "fill-current" : ""}
          />
        </button>
      </div>

      {/* Status chips */}
      {(statusBadge || isOverLimit || cyc?.needsFreshStatementCapture) && (
        <div className="flex flex-wrap items-center gap-1.5">
          {statusBadge && (
            <span
              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusBadge.cls}`}
            >
              {statusBadge.label}
            </span>
          )}
          {isOverLimit && (
            <span className="rounded-full border border-danger-line bg-danger-soft px-2 py-0.5 text-[10px] font-semibold text-danger-text">
              Sin disponible
            </span>
          )}
          {cyc?.needsFreshStatementCapture && (
            <span className="rounded-full border border-warning-line bg-warning-soft px-2 py-0.5 text-[10px] font-semibold text-warning">
              Nuevo corte
            </span>
          )}
        </div>
      )}

      {/* Debt + Contado + Utilization */}
      <button
        type="button"
        onClick={onSelect}
        className="w-full text-left space-y-2.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-lg"
      >
        <div className="flex items-end justify-between gap-2 tabular-nums">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-muted">Deuda actual</p>
            <p
              className={`text-lg font-bold tracking-tight mt-0.5 ${
                isOverLimit
                  ? "text-danger-text"
                  : card.current_balance > 0
                    ? "text-warning"
                    : "text-ink"
              }`}
            >
              {formatMoney(card.current_balance, card.currency)}
            </p>
            {isBimonetary && card.secondary_currency && (
              <p className="text-[11px] font-semibold text-primary-bright">
                + {formatMoney(card.secondary_balance ?? 0, card.secondary_currency)}
              </p>
            )}
            {(isBimonetary || card.currency !== displayCurrency) && (
              <p className="text-[10px] text-subtle">
                ≈ {fmtDisplay(card.balanceInBase)}
              </p>
            )}
          </div>

          <div className="text-right shrink-0">
            <p className="text-[10px] font-medium text-subtle">Contado</p>
            <p className="text-xs font-bold text-ink mt-0.5">
              {formatMoney(contadoPrimary, card.currency, { compact: true })}
            </p>
            {isBimonetary && card.secondary_currency && contadoSecondary > 0 && (
              <p className="text-[10px] font-semibold text-primary-bright">
                + {formatMoney(contadoSecondary, card.secondary_currency, { compact: true })}
              </p>
            )}
          </div>
        </div>

        {/* Utilization progress bar */}
        {util !== null && (
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[10px] text-subtle tabular-nums">
              <span>Uso {util}%</span>
              <span>Límite {formatMoney(card.credit_limit!, card.currency, { compact: true })}</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-surface-soft overflow-hidden">
              <div
                className={`h-full rounded-full ${
                  util >= 70
                    ? "bg-danger-solid"
                    : util >= 30
                      ? "bg-warning"
                      : "bg-success"
                }`}
                style={{ width: `${Math.min(100, util)}%` }}
              />
            </div>
          </div>
        )}

        {/* Footer dates & selection cue */}
        <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px]">
          <span className="inline-flex items-center gap-1 text-subtle truncate">
            <CalendarClock size={11} aria-hidden="true" className="shrink-0" />
            Corte {card.cut_off_day ?? "—"} · Pago {card.payment_due_day ?? "—"}
          </span>
          <span
            className={`inline-flex items-center gap-0.5 font-semibold shrink-0 ${
              selected ? "text-brand-accent" : "text-muted"
            }`}
          >
            {selected ? "Activa" : "Gestionar"}
            <ChevronRight size={12} aria-hidden="true" />
          </span>
        </div>
      </button>
    </div>
  );
}
