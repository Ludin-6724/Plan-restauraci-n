"use client";

import { ArrowDownLeft, HandCoins, TrendingUp, Wallet } from "lucide-react";
import type { FinanceTabId } from "@/features/finance-saas/navigation";

export function PatrimonioNavDeck({
  activeTab,
  liquidAssetsInBase,
  liquidCount,
  creditCardsCount,
  totalDebtInBase,
  activeDebtsCount,
  totalIncomingPoolInBase,
  receivablesCount,
  totalInvestmentsInBase,
  investmentsCount,
  fmtDisplay,
  onSelectTab,
}: {
  activeTab: FinanceTabId;
  liquidAssetsInBase: number;
  liquidCount: number;
  creditCardsCount: number;
  totalDebtInBase: number;
  activeDebtsCount: number;
  totalIncomingPoolInBase: number;
  receivablesCount: number;
  totalInvestmentsInBase: number;
  investmentsCount: number;
  fmtDisplay: (
    amountInBase: number,
    options?: { signed?: boolean; compact?: boolean }
  ) => string;
  onSelectTab: (tab: "tarjetas" | "deudas" | "cobrar" | "inversiones") => void;
}) {
  const pillars = [
    {
      id: "tarjetas" as const,
      label: "Cuentas",
      amount: fmtDisplay(liquidAssetsInBase, { compact: true }),
      meta: `${liquidCount} ${liquidCount === 1 ? "cta" : "ctas"}${creditCardsCount > 0 ? ` · ${creditCardsCount} tarj.` : ""}`,
      Icon: Wallet,
      iconCls: "border-brand-accent-line bg-brand-accent-soft text-brand-accent",
      activeCls:
        "border-brand-accent-line bg-brand-accent-soft/45 ring-1 ring-brand-accent/35",
      amountActiveCls: "text-brand-accent",
    },
    {
      id: "deudas" as const,
      label: "Deudas",
      amount: fmtDisplay(totalDebtInBase, { compact: true }),
      meta:
        activeDebtsCount > 0 || creditCardsCount > 0
          ? "Tarj. + Generales"
          : "Sin deudas",
      Icon: HandCoins,
      iconCls: "border-danger-line bg-danger-soft text-danger-text",
      activeCls:
        "border-danger-line bg-danger-soft/45 ring-1 ring-danger/35",
      amountActiveCls: "text-danger-text",
    },
    {
      id: "cobrar" as const,
      label: "Por cobrar",
      amount:
        totalIncomingPoolInBase > 0
          ? `+${fmtDisplay(totalIncomingPoolInBase, { compact: true })}`
          : fmtDisplay(0, { compact: true }),
      meta:
        receivablesCount > 0
          ? `${receivablesCount} ${receivablesCount === 1 ? "pendiente" : "pendientes"}`
          : "Sin pendientes",
      Icon: ArrowDownLeft,
      iconCls: "border-success-line bg-success-soft text-success",
      activeCls:
        "border-success-line bg-success-soft/45 ring-1 ring-success/35",
      amountActiveCls: "text-success",
    },
    {
      id: "inversiones" as const,
      label: "Inversiones",
      amount: fmtDisplay(totalInvestmentsInBase, { compact: true }),
      meta:
        investmentsCount > 0
          ? `${investmentsCount} ${investmentsCount === 1 ? "activo" : "activos"}`
          : "Portafolio",
      Icon: TrendingUp,
      iconCls: "border-info-line bg-info-soft text-info",
      activeCls: "border-info-line bg-info-soft/45 ring-1 ring-info/35",
      amountActiveCls: "text-info",
    },
  ] as const;

  return (
    <nav
      aria-label="Secciones de cuentas y patrimonio"
      className="lg:hidden grid grid-cols-2 gap-2 tabular-nums"
    >
      {pillars.map((p) => {
        const active = activeTab === p.id;
        const Icon = p.Icon;
        return (
          <button
            key={p.id}
            type="button"
            data-tour={`nav-${p.id}`}
            aria-current={active ? "page" : undefined}
            onClick={() => onSelectTab(p.id)}
            className={`min-h-14 rounded-2xl border p-2.5 text-left transition cursor-pointer flex items-center gap-2.5 ${
              active
                ? p.activeCls
                : "border-line bg-surface-raised hover:border-line-strong"
            }`}
          >
            <span
              aria-hidden="true"
              className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${p.iconCls}`}
            >
              <Icon size={15} />
            </span>
            <span className="min-w-0 flex-1">
              <span
                className={`block text-[11px] font-semibold truncate ${
                  active ? "text-ink" : "text-muted"
                }`}
              >
                {p.label}
              </span>
              <span
                className={`block text-sm font-bold truncate ${
                  active ? p.amountActiveCls : "text-ink"
                }`}
              >
                {p.amount}
              </span>
              <span className="block text-[10px] text-subtle truncate">
                {p.meta}
              </span>
            </span>
          </button>
        );
      })}
    </nav>
  );
}
