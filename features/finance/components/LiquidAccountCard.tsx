"use client";

import {
  ArrowDownLeft,
  ArrowRight,
  ArrowRightLeft,
  ArrowUpRight,
  Banknote,
  Camera,
  ChevronDown,
  ChevronUp,
  Landmark,
  Pencil,
  PiggyBank,
  SlidersHorizontal,
  Star,
} from "lucide-react";
import { GlassCard } from "@/components/ui/Glass";
import { ConfirmDeleteButton } from "./ConfirmDeleteButton";
import {
  FINANCE_ACCOUNT_TYPE_LABELS,
  formatAccountDisplayName,
  formatMoney,
  type FinanceAccountWithCycle,
} from "../types";
import type { AccountMonthlyActivitySummary } from "../utils/account-monthly-activity";
import { resolveAccountColorKey } from "../utils/account-colors";

const MAX_INLINE_MOVEMENTS = 8;

function formatShortYmd(ymd: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd);
  if (!m) return ymd;
  return `${m[3]}/${m[2]}`;
}

export function AccountMonthlyLedgerPanel({
  panelId,
  accountCurrency,
  monthLabel,
  activity,
  isLiability = false,
  onViewAllMovements,
}: {
  panelId: string;
  accountCurrency: string;
  monthLabel: string;
  activity: AccountMonthlyActivitySummary;
  isLiability?: boolean;
  onViewAllMovements: () => void;
}) {
  const visibleEntries = activity.entries.slice(0, MAX_INLINE_MOVEMENTS);
  const remainingCount = Math.max(0, activity.count - visibleEntries.length);

  return (
    <div
      id={panelId}
      className="rounded-xl border border-line bg-surface-soft/45 p-3 space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <span className="font-semibold text-ink">
          Movimientos de {monthLabel} ({activity.count})
        </span>
        <button
          type="button"
          onClick={onViewAllMovements}
          className="inline-flex min-h-9 sm:min-h-7 items-center gap-1 rounded-lg px-2 font-medium text-muted hover:text-ink hover:bg-hover transition cursor-pointer"
        >
          <span>Ver todos en Movimientos</span>
          <ArrowRight size={11} aria-hidden="true" />
        </button>
      </div>

      {visibleEntries.length === 0 ? (
        <p className="text-xs text-subtle py-2 text-center">
          Sin movimientos registrados en {monthLabel} en esta{" "}
          {isLiability ? "tarjeta" : "cuenta"}.
        </p>
      ) : (
        <ul className="divide-y divide-line/80">
          {visibleEntries.map((item) => {
            const isIn = item.direction === "in";
            const amountPrefix = isIn ? "+" : "−";
            return (
              <li
                key={item.id}
                className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-2 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    aria-hidden="true"
                    className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-line bg-surface-raised ${
                      isIn ? "text-success" : "text-muted"
                    }`}
                  >
                    {isIn ? (
                      <ArrowDownLeft size={12} />
                    ) : (
                      <ArrowUpRight size={12} />
                    )}
                  </span>
                  <div className="min-w-0">
                    <p className="font-medium text-ink truncate">{item.title}</p>
                    <p className="text-[11px] text-subtle truncate">
                      {formatShortYmd(item.txDate)} · {item.subtitle}
                    </p>
                  </div>
                </div>
                <span
                  className={`shrink-0 font-semibold tabular-nums ${
                    isIn ? "text-success" : "text-ink"
                  }`}
                >
                  {amountPrefix}
                  {formatMoney(item.amount, item.currency)}
                  {item.currency !== accountCurrency && (
                    <span className="block text-right text-[10px] font-normal text-subtle">
                      ≈ {formatMoney(item.amountInAccountCurrency, accountCurrency)}
                    </span>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      {remainingCount > 0 && (
        <button
          type="button"
          onClick={onViewAllMovements}
          className="w-full min-h-10 sm:min-h-8 rounded-lg border border-line bg-surface-raised px-3 py-1.5 text-xs font-medium text-ink hover:border-line-strong hover:bg-hover transition cursor-pointer"
        >
          Ver {remainingCount} {remainingCount === 1 ? "movimiento más" : "movimientos más"} →
        </button>
      )}
    </div>
  );
}

export function LiquidAccountCard({
  account,
  activity,
  monthLabel,
  displayCurrency,
  fmtDisplay,
  expanded,
  saving,
  onToggleExpanded,
  onAdjustBalance,
  onScanBalance,
  onWithdraw,
  onToggleFavorite,
  onEdit,
  onDelete,
  onViewAllMovements,
}: {
  account: FinanceAccountWithCycle;
  activity: AccountMonthlyActivitySummary;
  monthLabel: string;
  displayCurrency: string;
  fmtDisplay: (
    amountInBase: number,
    options?: { signed?: boolean; compact?: boolean }
  ) => string;
  expanded: boolean;
  saving: boolean;
  onToggleExpanded: () => void;
  onAdjustBalance: () => void;
  onScanBalance?: () => void;
  onWithdraw?: () => void;
  onToggleFavorite?: () => void;
  onEdit: () => void;
  onDelete: () => Promise<void>;
  onViewAllMovements: () => void;
}) {
  const Icon =
    account.account_type === "cash"
      ? Banknote
      : account.account_type === "savings"
        ? PiggyBank
        : Landmark;
  const panelId = `account-ledger-${account.id}`;
  const colorKey = resolveAccountColorKey(account);

  return (
    <GlassCard className="space-y-3">
      {/* Header matching Credit Card visual hierarchy */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              data-account-color={colorKey}
              aria-hidden="true"
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border acct-badge"
            >
              <Icon size={14} />
            </span>
            <h3 className="text-sm font-semibold text-ink truncate">
              {formatAccountDisplayName(account)}
            </h3>
            {account.is_default && (
              <span className="rounded-full border border-line bg-surface-soft px-2 py-0.5 text-[10px] font-medium text-muted">
                Principal
              </span>
            )}
          </div>
          <p className="text-[11px] text-subtle mt-0.5 flex flex-wrap items-center gap-1.5">
            <span>
              {FINANCE_ACCOUNT_TYPE_LABELS[account.account_type]}
              {account.institution ? ` · ${account.institution}` : ""}
            </span>
            <span className="rounded border border-line bg-surface-soft px-1.5 py-0.5 text-[10px] font-mono font-semibold text-muted">
              {account.currency}
            </span>
          </p>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {onToggleFavorite && (
            <button
              type="button"
              onClick={onToggleFavorite}
              aria-pressed={account.is_favorite}
              aria-label={
                account.is_favorite
                  ? `Quitar ${account.name} de favoritas`
                  : `Marcar ${account.name} como favorita`
              }
              className={`inline-flex min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 items-center justify-center rounded-lg transition cursor-pointer ${
                account.is_favorite
                  ? "text-warning bg-warning-soft"
                  : "text-muted hover:bg-hover hover:text-ink"
              }`}
            >
              <Star
                size={14}
                aria-hidden="true"
                className={account.is_favorite ? "fill-current" : ""}
              />
            </button>
          )}
          <button
            type="button"
            onClick={onEdit}
            aria-label={`Editar ${account.name}`}
            className="inline-flex min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-ink transition cursor-pointer"
          >
            <Pencil size={14} aria-hidden="true" />
          </button>
          <ConfirmDeleteButton
            disabled={saving}
            ariaLabel={`Eliminar ${account.name}`}
            onConfirm={onDelete}
          />
        </div>
      </div>

      {/* 3-tile KPI breakdown: Saldo actual + Entradas del mes + Salidas del mes */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 tabular-nums">
        <div className="col-span-2 sm:col-span-1 rounded-xl border border-line bg-surface-soft/45 px-3 py-2">
          <p className="text-[11px] font-medium text-subtle">Saldo actual</p>
          <p className="text-base sm:text-sm font-bold text-ink mt-0.5">
            {formatMoney(account.current_balance, account.currency)}
          </p>
          {account.currency !== displayCurrency && (
            <p className="text-[10px] text-subtle mt-0.5">
              ≈ {fmtDisplay(account.balanceInBase)}
            </p>
          )}
        </div>

        <div className="rounded-xl border border-line bg-surface-soft/45 px-2.5 py-2">
          <p className="text-[11px] font-medium text-subtle">Entradas</p>
          <p
            className={`text-sm font-semibold mt-0.5 ${
              activity.inflows > 0 ? "text-success" : "text-muted"
            }`}
          >
            {activity.inflows > 0
              ? `+${formatMoney(activity.inflows, account.currency)}`
              : formatMoney(0, account.currency)}
          </p>
        </div>

        <div className="rounded-xl border border-line bg-surface-soft/45 px-2.5 py-2">
          <p className="text-[11px] font-medium text-subtle">Salidas</p>
          <p
            className={`text-sm font-semibold mt-0.5 ${
              activity.outflows > 0 ? "text-ink" : "text-muted"
            }`}
          >
            {activity.outflows > 0
              ? `−${formatMoney(activity.outflows, account.currency)}`
              : formatMoney(0, account.currency)}
          </p>
        </div>
      </div>

      {/* Expandable Inline Monthly Ledger */}
      {expanded && (
        <AccountMonthlyLedgerPanel
          panelId={panelId}
          accountCurrency={account.currency}
          monthLabel={monthLabel}
          activity={activity}
          onViewAllMovements={onViewAllMovements}
        />
      )}

      {/* Footer: Net monthly delta + Movimientos toggle + Ajustar saldo */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-line text-xs">
        <span className="text-[11px] text-subtle tabular-nums">
          {activity.count > 0 ? (
            <>
              Neto {monthLabel}:{" "}
              <strong
                className={
                  activity.net > 0
                    ? "text-success"
                    : activity.net < 0
                      ? "text-warning"
                      : "text-ink"
                }
              >
                {formatMoney(activity.net, account.currency, { signed: true })}
              </strong>
            </>
          ) : (
            `Sin movimientos en ${monthLabel}`
          )}
        </span>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={panelId}
            onClick={onToggleExpanded}
            className={`inline-flex min-h-11 sm:min-h-9 items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold transition cursor-pointer ${
              expanded
                ? "border-line-strong bg-surface-raised text-ink"
                : "border-line bg-surface-soft text-ink hover:border-line-strong hover:bg-hover"
            }`}
          >
            <span>Movimientos ({activity.count})</span>
            {expanded ? (
              <ChevronUp size={12} aria-hidden="true" />
            ) : (
              <ChevronDown size={12} aria-hidden="true" />
            )}
          </button>

          {onWithdraw && account.current_balance > 0 && (
            <button
              type="button"
              onClick={onWithdraw}
              className="inline-flex min-h-11 sm:min-h-9 items-center gap-1 rounded-xl border border-primary/40 bg-primary/10 px-2.5 py-1.5 text-[11px] font-semibold text-primary-bright hover:bg-primary hover:text-on-primary transition cursor-pointer"
            >
              <ArrowRightLeft size={12} aria-hidden="true" />
              <span>Retirar a banco</span>
            </button>
          )}

          {onScanBalance && (
            <button
              type="button"
              onClick={onScanBalance}
              className="inline-flex min-h-11 sm:min-h-9 items-center gap-1 rounded-xl border border-line bg-surface-soft px-2.5 py-1.5 text-[11px] font-medium text-ink hover:border-line-strong hover:bg-hover transition cursor-pointer"
            >
              <Camera size={12} aria-hidden="true" />
              <span>Arqueo con foto</span>
            </button>
          )}

          <button
            type="button"
            onClick={onAdjustBalance}
            className="inline-flex min-h-11 sm:min-h-9 items-center gap-1 rounded-xl border border-line bg-surface-soft px-2.5 py-1.5 text-[11px] font-medium text-ink hover:border-line-strong hover:bg-hover transition cursor-pointer"
          >
            <SlidersHorizontal size={12} aria-hidden="true" />
            <span>Arqueo</span>
          </button>
        </div>
      </div>
    </GlassCard>
  );
}
