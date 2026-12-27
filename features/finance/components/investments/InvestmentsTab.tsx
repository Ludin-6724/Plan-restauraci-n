"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ChevronDown,
  ExternalLink,
  HelpCircle,
  Plus,
  Trash2,
  TrendingUp,
} from "lucide-react";
import { GlassCard } from "@/components/ui/Glass";
import { convertAmountBetweenCurrencies } from "../../engine/billing-cycle";
import {
  FINANCE_TX_TYPE_LABELS,
  formatAccountDisplayName,
  formatMoney,
  type FinanceAccountWithCycle,
  type FinanceInvestmentWithMetrics,
  type FinanceOverviewPayload,
  type FinanceTransaction,
} from "../../types";
import { InvestmentCard, type QuickInvestmentMode } from "./InvestmentCard";

interface InvestmentsTabProps {
  overview: FinanceOverviewPayload;
  showTradingBridge?: boolean;
  month: string;
  monthLabel: string;
  baseCur: string;
  displayCur: string;
  fxRates: Record<string, number>;
  accounts: FinanceAccountWithCycle[];
  liquidAccounts: FinanceAccountWithCycle[];
  accountMap: Map<string, FinanceAccountWithCycle>;
  saving: boolean;
  fmtDisplay: (amountInBase: number, opts?: { signed?: boolean }) => string;
  txDirectionTone: (
    txType: FinanceTransaction["tx_type"],
    tags?: string[]
  ) => { sign: string; colorClass: string; badgeClass: string };
  onOpenNewInvestment: () => void;
  onEditInvestment: (inv: FinanceInvestmentWithMetrics) => void;
  onDeleteInvestment: (inv: FinanceInvestmentWithMetrics) => Promise<void>;
  onDeleteTransaction: (txId: string) => Promise<void>;
  onSubmitQuickAction: (params: {
    investment: FinanceInvestmentWithMetrics;
    mode: QuickInvestmentMode;
    amount: number;
    accountId: string | null;
    isDividend: boolean;
    note: string;
  }) => Promise<void>;
}

export function InvestmentsTab({
  overview,
  showTradingBridge = false,
  monthLabel,
  baseCur,
  displayCur,
  fxRates,
  accounts,
  liquidAccounts,
  accountMap,
  saving,
  fmtDisplay,
  txDirectionTone,
  onOpenNewInvestment,
  onEditInvestment,
  onDeleteInvestment,
  onDeleteTransaction,
  onSubmitQuickAction,
}: InvestmentsTabProps) {
  const [guideOpen, setGuideOpen] = useState(false);
  const [confirmDeleteTxId, setConfirmDeleteTxId] = useState<string | null>(null);
  const [quickInvAction, setQuickInvAction] = useState<{
    investment: FinanceInvestmentWithMetrics;
    mode: QuickInvestmentMode;
  } | null>(null);
  const [quickInvAmount, setQuickInvAmount] = useState("");
  const [quickInvAccountId, setQuickInvAccountId] = useState("");
  const [quickInvIsDividend, setQuickInvIsDividend] = useState(false);
  const [quickInvNote, setQuickInvNote] = useState("");

  const summary = overview.summary;
  const investments = overview.investments;

  const monthNet = summary.monthInvestmentNetPnlInBase ?? 0;
  const monthPaidToAccounts = summary.portfolioMonthPaidToAccountsInBase ?? 0;
  const avgMonthly = summary.portfolioAvgMonthlyCashflowInBase ?? 0;
  const expectedMonthly = summary.portfolioExpectedMonthlyCashflowInBase ?? 0;
  const cumulativeGenerated = summary.portfolioCumulativeCashflowNetInBase ?? 0;

  const overallPaybackPct =
    summary.totalInvestmentsCostInBase > 0
      ? Math.round(
          (cumulativeGenerated / summary.totalInvestmentsCostInBase) * 1000
        ) / 10
      : null;

  const openQuickAction = (
    inv: FinanceInvestmentWithMetrics,
    mode: QuickInvestmentMode
  ) => {
    setQuickInvAction({ investment: inv, mode });
    setQuickInvAmount(mode === "update_value" ? String(inv.current_value) : "");
    setQuickInvIsDividend(false);
    setQuickInvNote("");

    if (mode === "record_yield") {
      setQuickInvAccountId(
        inv.isProductive ? (inv.account_id ?? liquidAccounts[0]?.id ?? "") : ""
      );
    } else if (mode === "record_expense" || mode === "withdraw") {
      setQuickInvAccountId(inv.account_id ?? liquidAccounts[0]?.id ?? "");
    } else if (mode === "contribute") {
      setQuickInvAccountId(inv.account_id ?? "");
    } else {
      setQuickInvAccountId("");
    }
  };

  const handleQuickSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickInvAction) return;
    const amt = Number(quickInvAmount);
    if (
      !Number.isFinite(amt) ||
      amt < 0 ||
      (quickInvAction.mode !== "update_value" && amt <= 0)
    ) {
      return;
    }
    await onSubmitQuickAction({
      investment: quickInvAction.investment,
      mode: quickInvAction.mode,
      amount: amt,
      accountId:
        quickInvAction.mode === "record_loss" ||
        quickInvAction.mode === "update_value"
          ? null
          : quickInvAccountId || null,
      isDividend: quickInvAction.mode === "record_yield" ? quickInvIsDividend : false,
      note: quickInvNote.trim(),
    });
    setQuickInvAction(null);
    setQuickInvAmount("");
    setQuickInvAccountId("");
    setQuickInvIsDividend(false);
    setQuickInvNote("");
  };

  const invTxs = overview.transactions.filter(
    (tx) =>
      tx.tx_type === "investment_buy" ||
      tx.tx_type === "investment_sell" ||
      tx.tx_type === "investment_yield" ||
      tx.tx_type === "investment_loss" ||
      tx.tx_type === "investment_expense"
  );

  return (
    <div className="space-y-4">
      {/* Trading Bridge Banner */}
      {showTradingBridge &&
        overview.tradingBridge &&
        overview.tradingBridge.openTradesCount > 0 && (
        <GlassCard className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <p className="text-[11px] uppercase tracking-wider text-subtle font-medium">
              Puente automático con /trading (solo lectura)
            </p>
            <div className="flex flex-wrap items-center gap-4 text-xs tabular-nums">
              <span>
                Contratos abiertos:{" "}
                <strong className="text-ink">
                  {overview.tradingBridge.openTradesCount}
                </strong>
              </span>
              <span>
                Prima en juego:{" "}
                <strong className="text-ink">
                  {formatMoney(overview.tradingBridge.openPremiumUsd, "USD")}
                </strong>
              </span>
              <span>
                PnL del mes:{" "}
                <strong
                  className={
                    overview.tradingBridge.monthRealizedPnlUsd >= 0
                      ? "text-success"
                      : "text-danger-text"
                  }
                >
                  {formatMoney(overview.tradingBridge.monthRealizedPnlUsd, "USD", {
                    signed: true,
                  })}
                </strong>
              </span>
              <span>
                PnL acumulado:{" "}
                <strong
                  className={
                    overview.tradingBridge.allTimeRealizedPnlUsd >= 0
                      ? "text-success"
                      : "text-danger-text"
                  }
                >
                  {formatMoney(overview.tradingBridge.allTimeRealizedPnlUsd, "USD", {
                    signed: true,
                  })}
                </strong>
              </span>
            </div>
          </div>
          <Link
            href="/trading"
            className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs font-medium text-ink hover:border-primary/50"
          >
            <span>Abrir /trading</span>
            <ExternalLink size={12} aria-hidden="true" />
          </Link>
        </GlassCard>
      )}

      {/* Header + Action */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <h2 className="text-sm font-semibold text-ink">
            Portafolio y flujo mensual de inversiones
          </h2>
          <p className="text-xs text-muted">
            Mide cuánto te deja cada inversión al mes, independiente de si luego gastas ese dinero.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-expanded={guideOpen}
            onClick={() => setGuideOpen((v) => !v)}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-line bg-surface-soft px-3 text-xs font-medium text-muted hover:text-ink hover:border-line-strong transition cursor-pointer"
          >
            <HelpCircle size={13} aria-hidden="true" />
            <span>¿Cómo se calcula?</span>
            <ChevronDown
              size={12}
              className={`transition-transform ${guideOpen ? "rotate-180" : ""}`}
              aria-hidden="true"
            />
          </button>
          <button
            type="button"
            onClick={onOpenNewInvestment}
            className="btn-primary min-h-10 sm:min-h-9 !py-2 !px-3.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus size={14} aria-hidden="true" />
            Nueva inversión
          </button>
        </div>
      </div>

      {/* Collapsible Plain-Spanish Mental Model Guide */}
      {guideOpen && (
        <GlassCard className="border-primary/30 bg-surface-soft/55 space-y-2 text-xs">
          <p className="font-semibold text-ink">
            ¿Qué pasa si uso el dinero que me dejó una inversión para otros gastos?
          </p>
          <ul className="space-y-1.5 text-muted leading-relaxed list-disc pl-4">
            <li>
              Cuando registras <strong className="text-ink">+ Ingreso / Ganancia</strong>{" "}
              y eliges una cuenta bancaria o efectivo, el dinero entra a tu saldo{" "}
              <em>y además</em> queda acreditado de forma permanente al rendimiento mensual
              y acumulado de esa inversión.
            </li>
            <li>
              Si después gastas ese efectivo en súper, recibos o deudas (como un gasto
              personal normal), solo baja tu cuenta bancaria: <strong className="text-ink">
                nunca borra cuánto te generó la inversión
              </strong>.
            </li>
            <li>
              Solo los egresos registrados como <strong className="text-ink">− Gasto op.</strong>{" "}
              dentro de la inversión (insumos, mantenimiento, repuestos) se restan de su
              utilidad neta.
            </li>
          </ul>
        </GlassCard>
      )}

      {/* 4-KPI Portfolio Cashflow & Capital Strip */}
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4 tabular-nums">
        <div className="rounded-2xl border border-line bg-surface-raised px-3.5 py-3 space-y-0.5">
          <p className="text-[11px] font-medium text-muted">
            Te dejaron en {monthLabel}
          </p>
          <p
            className={`text-lg font-bold tracking-tight ${
              monthNet > 0
                ? "text-success"
                : monthNet < 0
                  ? "text-danger-text"
                  : "text-ink"
            }`}
          >
            {fmtDisplay(monthNet, { signed: monthNet !== 0 })}
          </p>
          <p className="text-[11px] text-subtle leading-snug">
            {monthPaidToAccounts > 0
              ? `${fmtDisplay(monthPaidToAccounts)} a tus cuentas`
              : "Ingresos − gastos operativos"}
          </p>
        </div>

        <div className="rounded-2xl border border-line bg-surface-raised px-3.5 py-3 space-y-0.5">
          <p className="text-[11px] font-medium text-muted">Ritmo mensual real</p>
          <p className="text-lg font-bold tracking-tight text-ink">
            {fmtDisplay(avgMonthly)}
            <span className="text-xs font-medium text-subtle">/mes</span>
          </p>
          <p className="text-[11px] text-subtle leading-snug">
            {expectedMonthly > 0
              ? `Meta esperada: ${fmtDisplay(expectedMonthly)}/mes`
              : "Promedio de meses activos"}
          </p>
        </div>

        <div className="rounded-2xl border border-line bg-surface-raised px-3.5 py-3 space-y-0.5">
          <p className="text-[11px] font-medium text-muted">Generado acumulado</p>
          <p
            className={`text-lg font-bold tracking-tight ${
              cumulativeGenerated >= 0 ? "text-success" : "text-danger-text"
            }`}
          >
            {fmtDisplay(cumulativeGenerated, { signed: cumulativeGenerated !== 0 })}
          </p>
          <p className="text-[11px] text-subtle leading-snug">
            {overallPaybackPct !== null
              ? `${Math.max(0, overallPaybackPct)}% del capital recuperado`
              : "Se conserva aunque lo gastes"}
          </p>
        </div>

        <div className="rounded-2xl border border-line bg-surface-raised px-3.5 py-3 space-y-0.5">
          <p className="text-[11px] font-medium text-muted">Patrimonio invertido</p>
          <p className="text-lg font-bold tracking-tight text-ink">
            {fmtDisplay(summary.totalInvestmentsValueInBase)}
          </p>
          <p className="text-[11px] text-subtle leading-snug">
            Capital puesto: {fmtDisplay(summary.totalInvestmentsCostInBase)}
          </p>
        </div>
      </div>

      {/* Inline Quick Action Form */}
      {quickInvAction && (() => {
        const parsedAmt = Number(quickInvAmount);
        const hasAmt =
          quickInvAmount.trim() !== "" &&
          Number.isFinite(parsedAmt) &&
          parsedAmt >= 0;
        const eqBase =
          hasAmt && quickInvAction.investment.currency !== baseCur
            ? convertAmountBetweenCurrencies(
                parsedAmt,
                quickInvAction.investment.currency,
                baseCur,
                baseCur,
                fxRates
              )
            : null;
        const showAccountSelect =
          quickInvAction.mode === "contribute" ||
          quickInvAction.mode === "withdraw" ||
          quickInvAction.mode === "record_yield" ||
          quickInvAction.mode === "record_expense";
        const selectableAccounts =
          quickInvAction.mode === "record_expense" ? accounts : liquidAccounts;
        const isNegativeMode =
          quickInvAction.mode === "record_loss" ||
          quickInvAction.mode === "record_expense";

        return (
          <GlassCard className="border-line-strong space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-ink">
                {quickInvAction.mode === "contribute"
                  ? `Registrar aporte en ${quickInvAction.investment.name}`
                  : quickInvAction.mode === "withdraw"
                    ? quickInvAction.investment.isProductive
                      ? `Registrar retiro / venta de ${quickInvAction.investment.name}`
                      : `Registrar retiro de ${quickInvAction.investment.name}`
                    : quickInvAction.mode === "record_loss"
                      ? `Registrar pérdida de mercado en ${quickInvAction.investment.name}`
                      : quickInvAction.mode === "record_expense"
                        ? `Registrar gasto operativo de ${quickInvAction.investment.name}`
                        : quickInvAction.mode === "record_yield"
                          ? quickInvAction.investment.isProductive
                            ? `Registrar ingreso generado por ${quickInvAction.investment.name}`
                            : `Registrar ganancia / dividendo en ${quickInvAction.investment.name}`
                          : `Actualizar valor actual de ${quickInvAction.investment.name}`}
              </p>
              {eqBase !== null && (
                <span className="text-[11px] text-primary-bright font-mono tabular-nums">
                  ≈{" "}
                  {formatMoney(isNegativeMode ? -eqBase : eqBase, baseCur, {
                    signed:
                      quickInvAction.mode === "record_yield" || isNegativeMode,
                  })}
                </span>
              )}
            </div>
            <form
              onSubmit={(e) => void handleQuickSubmit(e)}
              className="flex flex-wrap items-center gap-2"
            >
              <input
                type="number"
                name="quick-inv-amount"
                autoComplete="off"
                aria-label={`Monto en ${quickInvAction.investment.currency}`}
                inputMode="decimal"
                step="0.01"
                min="0"
                value={quickInvAmount}
                onChange={(e) => setQuickInvAmount(e.target.value)}
                placeholder={`Monto (${quickInvAction.investment.currency})…`}
                className="input-field !w-40 !py-2 text-xs tabular-nums"
                required
              />
              {showAccountSelect && (
                <select
                  value={quickInvAccountId}
                  onChange={(e) => setQuickInvAccountId(e.target.value)}
                  aria-label="Cuenta bancaria asociada"
                  className="input-field !w-auto !py-2 text-xs"
                >
                  <option value="">
                    {quickInvAction.mode === "record_yield"
                      ? quickInvAction.investment.isProductive
                        ? "Sin mover cuenta (solo suma a utilidad generada)"
                        : "Se queda invertido (suma al valor actual)"
                      : "Sin mover cuenta"}
                  </option>
                  {selectableAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {quickInvAction.mode === "contribute" ||
                      quickInvAction.mode === "record_expense"
                        ? acc.account_type === "credit_card"
                          ? "Cargar a "
                          : "Descontar de "
                        : "Sumar a "}
                      {formatAccountDisplayName(acc)} (
                      {formatMoney(acc.current_balance, acc.currency)})
                    </option>
                  ))}
                </select>
              )}
              <input
                type="text"
                name="quick-inv-note"
                autoComplete="off"
                aria-label="Concepto o nota del movimiento de inversión"
                value={quickInvNote}
                onChange={(e) => setQuickInvNote(e.target.value)}
                placeholder={
                  quickInvAction.mode === "record_expense"
                    ? "Concepto (ej. Repuestos, insumos)…"
                    : "Nota (ej. Renta del mes, ventas semana 2)…"
                }
                className="input-field !w-52 !py-2 text-xs"
              />
              {quickInvAction.mode === "record_yield" &&
                !quickInvAction.investment.isProductive && (
                  <label className="flex items-center gap-1.5 text-xs text-muted">
                    <input
                      type="checkbox"
                      checked={quickInvIsDividend}
                      onChange={(e) => setQuickInvIsDividend(e.target.checked)}
                    />
                    Es dividendo / interés
                  </label>
                )}
              <button
                type="submit"
                disabled={saving}
                className="btn-primary min-h-10 sm:min-h-9 !py-2 !px-3 text-xs cursor-pointer"
              >
                Guardar
              </button>
              <button
                type="button"
                onClick={() => {
                  setQuickInvAction(null);
                  setQuickInvAccountId("");
                  setQuickInvNote("");
                }}
                className="btn-secondary min-h-10 sm:min-h-9 !py-2 !px-3 text-xs cursor-pointer"
              >
                Cancelar
              </button>
            </form>
          </GlassCard>
        );
      })()}

      {/* Investment Cards Grid */}
      {investments.length === 0 ? (
        <GlassCard className="text-center py-8 space-y-3">
          <TrendingUp size={24} className="mx-auto text-subtle" aria-hidden="true" />
          <div className="space-y-1">
            <p className="text-sm font-medium text-ink">
              Sin inversiones registradas aún
            </p>
            <p className="text-xs text-subtle max-w-md mx-auto leading-relaxed">
              Registra tus negocios, equipos, rentas, plazos fijos o ETFs para medir
              cuánto flujo mensual te genera cada uno — aunque después uses ese efectivo
              para tus gastos del día a día.
            </p>
          </div>
          <div>
            <button
              type="button"
              onClick={onOpenNewInvestment}
              className="btn-primary min-h-10 sm:min-h-9 px-4 text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus size={14} aria-hidden="true" />
              Agregar primera inversión
            </button>
          </div>
        </GlassCard>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {investments.map((inv) => (
            <InvestmentCard
              key={inv.id}
              investment={inv}
              displayCurrency={displayCur}
              fmtDisplay={fmtDisplay}
              saving={saving}
              onEdit={onEditInvestment}
              onDelete={onDeleteInvestment}
              onQuickAction={openQuickAction}
            />
          ))}
        </div>
      )}

      {/* Selected Month Investment Ledger */}
      {invTxs.length > 0 && (
        <GlassCard className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-ink">
              Movimientos de inversiones en {monthLabel}
            </h3>
            <span className="text-[11px] text-subtle tabular-nums">
              {invTxs.length} {invTxs.length === 1 ? "registro" : "registros"}
            </span>
          </div>
          <div className="divide-y divide-line">
            {invTxs.map((tx) => {
              const tone = txDirectionTone(tx.tx_type, tx.tags);
              const acc = tx.account_id ? accountMap.get(tx.account_id) : null;
              const confirming = confirmDeleteTxId === tx.id;
              return (
                <div
                  key={tx.id}
                  className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${tone.badgeClass}`}
                      >
                        {FINANCE_TX_TYPE_LABELS[tx.tx_type]}
                      </span>
                      <span className="font-semibold text-ink truncate">
                        {tx.merchant || "Inversión"}
                      </span>
                    </div>
                    <p className="text-[11px] text-subtle mt-0.5 truncate">
                      {tx.tx_date}
                      {acc
                        ? ` · ${formatAccountDisplayName(acc)}`
                        : " · Dentro de inversión"}
                      {tx.description ? ` · ${tx.description}` : ""}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 tabular-nums">
                    <div className="text-right">
                      <p className={`font-bold ${tone.colorClass}`}>
                        {tone.sign}
                        {formatMoney(tx.amount, tx.currency)}
                      </p>
                      {tx.currency.toUpperCase() !== displayCur.toUpperCase() && (
                        <p className="text-[10px] text-subtle">
                          ≈ {tone.sign}
                          {fmtDisplay(tx.amount_in_base)}
                        </p>
                      )}
                    </div>

                    {confirming ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => {
                            setConfirmDeleteTxId(null);
                            void onDeleteTransaction(tx.id);
                          }}
                          className="min-h-8 rounded-lg border border-danger-line bg-danger-soft px-2 text-[11px] font-semibold text-danger-text cursor-pointer"
                        >
                          Revertir
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteTxId(null)}
                          className="min-h-8 rounded-lg border border-line bg-surface-soft px-2 text-[11px] text-muted cursor-pointer"
                        >
                          No
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => setConfirmDeleteTxId(tx.id)}
                        aria-label="Revertir movimiento de inversión"
                        className="inline-flex min-h-8 min-w-8 items-center justify-center rounded-lg text-muted hover:bg-danger-soft/50 hover:text-danger-text transition cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 size={13} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </GlassCard>
      )}
    </div>
  );
}
