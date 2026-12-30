"use client";

import { useMemo } from "react";
import { ChevronRight, Plus, Star } from "lucide-react";
import { formatMoney, type FinanceAccountWithCycle } from "../types";
import { pickHomeQuickAccounts } from "../utils/account-ordering";
import { resolveAccountColorKey } from "../utils/account-colors";
import { getLiquidAccountMeta } from "./LiquidAccountSlideCard";

export function CapitalQuickAccountsStrip({
  liquidAccounts,
  onSelectAccount,
  onViewAll,
  onAddFirstAccount,
}: {
  liquidAccounts: FinanceAccountWithCycle[];
  onSelectAccount: (accountId: string) => void;
  onViewAll: () => void;
  onAddFirstAccount: () => void;
}) {
  const quickAccounts = useMemo(
    () => pickHomeQuickAccounts(liquidAccounts, 4),
    [liquidAccounts]
  );

  if (liquidAccounts.length === 0) {
    return (
      <div className="pt-1">
        <button
          type="button"
          onClick={onAddFirstAccount}
          className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-xl border border-dashed border-line-strong bg-surface-soft/45 px-3 py-1.5 text-xs font-semibold text-primary-bright hover:border-primary/50 hover:bg-hover transition cursor-pointer"
        >
          <Plus size={13} aria-hidden="true" />
          <span>Registrar efectivo, banco o ahorro</span>
        </button>
      </div>
    );
  }

  return (
    <div className="pt-1 space-y-1.5">
      <div
        role="region"
        aria-label="Acceso rápido a tus cuentas de capital"
        className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5 -mx-0.5 px-0.5"
      >
        {quickAccounts.map((acc) => {
          const { Icon } = getLiquidAccountMeta(acc.account_type);
          const colorKey = resolveAccountColorKey(acc);
          return (
            <button
              key={acc.id}
              type="button"
              data-account-color={colorKey}
              onClick={() => onSelectAccount(acc.id)}
              title={`Abrir ${acc.name} (${formatMoney(acc.current_balance, acc.currency)})`}
              className="shrink-0 min-h-10 sm:min-h-8 inline-flex items-center gap-1.5 rounded-xl border acct-chip px-2.5 py-1 text-left hover:border-line-strong transition cursor-pointer tabular-nums"
            >
              <span
                aria-hidden="true"
                className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border acct-badge"
              >
                <Icon size={11} />
              </span>
              <span className="text-[11px] font-medium text-ink truncate max-w-[92px]">
                {acc.name}
              </span>
              {acc.is_favorite && (
                <Star
                  size={10}
                  aria-hidden="true"
                  className="text-warning fill-current shrink-0"
                />
              )}
              <span className="text-[11px] font-semibold text-muted shrink-0">
                {formatMoney(acc.current_balance, acc.currency, { compact: true })}
              </span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={onViewAll}
          className="shrink-0 min-h-10 sm:min-h-8 inline-flex items-center gap-1 rounded-xl border border-line bg-surface-raised px-2.5 py-1 text-[11px] font-semibold text-primary-bright hover:border-line-strong hover:bg-hover transition cursor-pointer"
        >
          <span>Todas ({liquidAccounts.length})</span>
          <ChevronRight size={12} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
