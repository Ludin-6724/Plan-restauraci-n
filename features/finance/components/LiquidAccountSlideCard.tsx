"use client";

import {
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  ChevronRight,
  Landmark,
  PiggyBank,
  Star,
} from "lucide-react";
import {
  formatAccountDisplayName,
  formatMoney,
  type FinanceAccountType,
  type FinanceAccountWithCycle,
} from "../types";
import type { AccountMonthlyActivitySummary } from "../utils/account-monthly-activity";
import { resolveAccountColorKey } from "../utils/account-colors";

export function getLiquidAccountMeta(type: FinanceAccountType) {
  if (type === "savings") {
    return {
      shortLabel: "Ahorro",
      Icon: PiggyBank,
      badgeClass: "border-success-line bg-success-soft text-success",
    };
  }
  if (type === "cash") {
    return {
      shortLabel: "Efectivo",
      Icon: Banknote,
      badgeClass: "border-warning-line bg-warning-soft text-warning",
    };
  }
  return {
    shortLabel: "Banco",
    Icon: Landmark,
    badgeClass: "border-info-line bg-info-soft text-info",
  };
}

export function LiquidAccountSlideCard({
  account,
  activity,
  displayCurrency,
  fmtDisplay,
  selected,
  togglingFavorite = false,
  onSelect,
  onToggleFavorite,
}: {
  account: FinanceAccountWithCycle;
  activity: AccountMonthlyActivitySummary;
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
  const { shortLabel, Icon } = getLiquidAccountMeta(account.account_type);
  const colorKey = resolveAccountColorKey(account);

  return (
    <div
      data-account-slide-id={account.id}
      data-account-color={colorKey}
      className={`snap-start shrink-0 w-[82%] max-w-[300px] sm:w-[284px] rounded-2xl border p-4 transition-colors flex flex-col justify-between gap-3.5 ${
        selected
          ? "acct-liquid-surface-selected"
          : "acct-liquid-surface hover:border-line-strong"
      }`}
    >
      {/* Top row: Account type icon + name + favorite star */}
      <div className="flex items-start justify-between gap-2">
        <button
          type="button"
          onClick={onSelect}
          aria-pressed={selected}
          className="flex items-start gap-2.5 min-w-0 flex-1 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-lg"
        >
          <span
            aria-hidden="true"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border acct-badge"
          >
            <Icon size={17} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5">
              <span className="text-sm font-semibold text-ink truncate">
                {formatAccountDisplayName(account)}
              </span>
            </span>
            <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-subtle">
              <span>{shortLabel}</span>
              {account.institution && (
                <span className="truncate max-w-[110px]">· {account.institution}</span>
              )}
              <span className="rounded border border-line bg-surface-soft px-1 py-0.5 text-[10px] font-mono font-semibold text-muted leading-none">
                {account.currency}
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
          aria-pressed={account.is_favorite}
          aria-label={
            account.is_favorite
              ? `Quitar ${account.name} de favoritas`
              : `Marcar ${account.name} como favorita`
          }
          title={account.is_favorite ? "Quitar de favoritas" : "Marcar como favorita"}
          className={`inline-flex h-10 w-10 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-xl border transition cursor-pointer disabled:opacity-60 ${
            account.is_favorite
              ? "border-warning-line bg-warning-soft text-warning"
              : "border-transparent bg-surface-soft/55 text-subtle hover:border-line hover:text-ink"
          }`}
        >
          <Star
            size={15}
            aria-hidden="true"
            className={account.is_favorite ? "fill-current" : ""}
          />
        </button>
      </div>

      {/* Balance block (tapping selects the account) */}
      <button
        type="button"
        onClick={onSelect}
        className="w-full text-left space-y-2.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-lg"
      >
        <div className="tabular-nums">
          <p className="text-[11px] font-medium text-muted">Saldo disponible</p>
          <p
            className={`text-xl font-bold tracking-tight mt-0.5 ${
              account.current_balance < 0 ? "text-danger-text" : "text-ink"
            }`}
          >
            {formatMoney(account.current_balance, account.currency)}
          </p>
          {account.currency !== displayCurrency && (
            <p className="text-[11px] text-subtle mt-0.5">
              ≈ {fmtDisplay(account.balanceInBase)}
            </p>
          )}
        </div>

        {/* Monthly activity compact row */}
        <div className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface-raised/85 px-2.5 py-1.5 text-[11px] tabular-nums">
          <span className="inline-flex items-center gap-1 text-success font-medium truncate">
            <ArrowDownLeft size={11} aria-hidden="true" className="shrink-0" />
            {formatMoney(activity.inflows, account.currency, { compact: true })}
          </span>
          <span className="text-line-strong" aria-hidden="true">
            ·
          </span>
          <span className="inline-flex items-center gap-1 text-muted font-medium truncate">
            <ArrowUpRight size={11} aria-hidden="true" className="shrink-0" />
            {formatMoney(activity.outflows, account.currency, { compact: true })}
          </span>
        </div>

        {/* Footer state cue */}
        <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px]">
          <span className="flex items-center gap-1.5 text-subtle">
            {account.is_default && (
              <span className="rounded-full border border-line bg-surface-soft px-2 py-0.5 text-[10px] font-semibold text-muted">
                Principal
              </span>
            )}
            <span>
              {activity.count === 0
                ? "Sin movimientos"
                : `${activity.count} ${activity.count === 1 ? "movimiento" : "movimientos"}`}
            </span>
          </span>
          <span
            className={`inline-flex items-center gap-0.5 font-semibold ${
              selected ? "text-brand-accent" : "text-muted"
            }`}
          >
            {selected ? "Activa" : "Ver"}
            <ChevronRight size={12} aria-hidden="true" />
          </span>
        </div>
      </button>
    </div>
  );
}
