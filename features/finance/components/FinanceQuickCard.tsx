"use client";

import Link from "next/link";
import { ArrowRight, CreditCard, Mic, Wallet } from "lucide-react";
import { GlassCard, PrimaryButton } from "@/components/ui/Glass";
import { todayISO } from "@/lib/plan-calendar";
import { formatMoney } from "../types";
import { openColibriForFinance, useFinanceOverview } from "../hooks/use-finance-overview";

/**
 * Compact Home (`Hoy`) quick-access personal finance card:
 * Surfaces upcoming card/subscription payments within 7 days, monthly cashflow,
 * and 1-tap voice capture with Colibrí.
 */
export function FinanceQuickCard() {
  const today = todayISO();
  const month = today.slice(0, 7);
  const { overview, loading } = useFinanceOverview({ month, today });

  const baseCur = overview?.preferences.base_currency ?? "GTQ";
  const summary = overview?.summary;
  const urgentSoon = (overview?.upcomingObligations ?? [])
    .filter((u) => !u.isPaid && u.daysUntil <= 7)
    .slice(0, 3);

  return (
    <GlassCard className="border-primary/30 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] uppercase tracking-wider text-primary-bright font-semibold flex items-center gap-1.5">
            <Wallet size={13} aria-hidden="true" /> Finanzas personales
          </p>
          <h2 className="text-base font-semibold text-ink mt-0.5 tabular-nums">
            {loading || !summary
              ? "Cargando resumen financiero…"
              : urgentSoon.length > 0
                ? `${urgentSoon.length} ${urgentSoon.length === 1 ? "pago próximo" : "pagos próximos"} esta semana`
                : `Flujo del mes: ${formatMoney(summary.monthNetCashflowInBase, baseCur, { signed: true })}`}
          </h2>
        </div>
        <Link
          href="/finanzas"
          className="text-xs text-primary-bright hover:underline shrink-0 inline-flex items-center gap-0.5"
        >
          <span>Abrir</span>
          <ArrowRight size={12} aria-hidden="true" />
        </Link>
      </div>

      {summary && (
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-xl border border-line bg-surface-soft/45 px-2.5 py-2">
            <p className="text-[10px] uppercase tracking-wide text-subtle">Capital</p>
            <p className="text-xs sm:text-sm font-bold text-ink tabular-nums mt-0.5">
              {formatMoney(summary.liquidAssetsInBase, baseCur, { compact: true })}
            </p>
          </div>
          <div className="rounded-xl border border-line bg-surface-soft/45 px-2.5 py-2">
            <p className="text-[10px] uppercase tracking-wide text-subtle">Flujo mes</p>
            <p
              className={`text-xs sm:text-sm font-bold tabular-nums mt-0.5 ${
                summary.monthNetCashflowInBase >= 0 ? "text-success" : "text-danger-text"
              }`}
            >
              {formatMoney(summary.monthNetCashflowInBase, baseCur, {
                signed: true,
                compact: true,
              })}
            </p>
          </div>
          <div className="rounded-xl border border-line bg-surface-soft/45 px-2.5 py-2">
            <p className="text-[10px] uppercase tracking-wide text-subtle">Deudas</p>
            <p
              className={`text-xs sm:text-sm font-bold tabular-nums mt-0.5 ${
                summary.totalDebtInBase > 0 ? "text-warning" : "text-ink"
              }`}
            >
              {formatMoney(summary.totalDebtInBase, baseCur, { compact: true })}
            </p>
          </div>
        </div>
      )}

      {urgentSoon.length > 0 && (
        <div className="space-y-1.5">
          {urgentSoon.map((item) => (
            <Link
              key={item.id}
              href={
                item.kind === "card_payment"
                  ? "/finanzas?tab=tarjetas"
                  : item.kind === "debt_due"
                    ? "/finanzas?tab=deudas"
                    : "/finanzas?tab=suscripciones"
              }
              className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs transition hover:border-primary/50 ${
                item.daysUntil <= 1
                  ? "border-danger-line bg-danger-soft/40"
                  : "border-warning-line bg-warning-soft/40"
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <CreditCard size={13} className="shrink-0 text-warning" aria-hidden="true" />
                <span className="font-medium text-ink truncate">{item.title}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0 tabular-nums">
                <div className="text-right leading-tight">
                  <span className="block font-semibold text-ink">
                    {item.kind === "recurring_due" && item.isVariable
                      ? item.amount > 0
                        ? `~${formatMoney(item.amount, item.currency)}`
                        : "Variable"
                      : formatMoney(item.amount, item.currency)}
                  </span>
                  {item.secondaryAmount &&
                  item.secondaryAmount > 0 &&
                  item.secondaryCurrency ? (
                    <span className="block text-[10px] font-semibold text-primary-bright">
                      + {formatMoney(item.secondaryAmount, item.secondaryCurrency)}
                    </span>
                  ) : null}
                </div>
                <span className="rounded-full bg-surface-raised px-2 py-0.5 text-[10px] font-semibold text-warning">
                  {item.daysUntil <= 0
                    ? "Hoy"
                    : item.daysUntil === 1
                      ? "Mañana"
                      : `En ${item.daysUntil}d`}
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        <PrimaryButton
          onClick={() => openColibriForFinance({ voice: true })}
          className="flex-1 sm:flex-none !py-2 !px-3.5 text-xs inline-flex items-center justify-center gap-1.5"
        >
          <Mic size={13} aria-hidden="true" />
          <span>Anotar con Colibrí</span>
        </PrimaryButton>
        <Link
          href="/finanzas"
          className="inline-flex items-center gap-1 rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs font-medium text-ink hover:border-primary/50 transition"
        >
          <span>Ver finanzas</span>
        </Link>
      </div>
    </GlassCard>
  );
}
