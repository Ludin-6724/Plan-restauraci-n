"use client";

import { useMemo, useState } from "react";
import { CalendarCheck2, Flame, ShieldCheck, TrendingDown } from "lucide-react";
import { GlassCard } from "@/components/ui/Glass";
import type { FinanceOverviewPayload } from "../types";
import {
  formatYmShortEs,
  simulateDebtPayoffPlan,
  type DebtPayoffStrategy,
} from "../engine/debt-payoff-engine";

const EXTRA_PRESETS = [0, 500, 1000, 2000, 3500] as const;

export function DebtPayoffPanel({
  overview,
  fmtDisplay,
  onEditCardRates,
}: {
  overview: FinanceOverviewPayload;
  fmtDisplay: (
    amountInBase: number,
    options?: { signed?: boolean; compact?: boolean }
  ) => string;
  onEditCardRates?: () => void;
}) {
  const baseCur = overview.preferences.base_currency || "GTQ";
  const [strategy, setStrategy] = useState<DebtPayoffStrategy>("avalanche");
  const [extraInput, setExtraInput] = useState("1000");

  const extraMonthlyInBase = useMemo(() => {
    const n = Number(extraInput);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  }, [extraInput]);

  const sim = useMemo(() => {
    const fxRates = overview.preferences.fx_rates ?? { USD: 7.75 };
    return simulateDebtPayoffPlan({
      accounts: overview.accounts,
      debts: overview.debts,
      extraMonthlyInBase,
      strategy,
      today: overview.today,
      baseCurrency: baseCur,
      fxRates,
    });
  }, [
    overview.accounts,
    overview.debts,
    overview.today,
    overview.preferences.fx_rates,
    baseCur,
    extraMonthlyInBase,
    strategy,
  ]);

  if (sim.totalStartingDebtInBase <= 0.01) {
    return (
      <GlassCard className="border-success-line bg-success-soft/30 flex items-center gap-3">
        <ShieldCheck size={20} className="text-success shrink-0" aria-hidden="true" />
        <div className="text-xs">
          <p className="font-semibold text-success">¡Libre de deudas!</p>
          <p className="text-muted mt-0.5">
            No tienes saldos activos en tarjetas ni deudas generales. Todo tu excedente puede ir a fondo e inversión.
          </p>
        </div>
      </GlassCard>
    );
  }

  // Build SVG trajectory paths (accelerated vs baseline)
  const viewW = 420;
  const viewH = 148;
  const padTop = 14;
  const padBottom = 24;
  const padX = 12;
  const plotW = viewW - padX * 2;
  const plotH = viewH - padTop - padBottom;
  const maxDebt = Math.max(1, sim.totalStartingDebtInBase);
  const count = Math.max(2, sim.curve.length);

  const toPoint = (idx: number, val: number) => {
    const x = padX + (idx / (count - 1)) * plotW;
    const y = padTop + plotH * (1 - Math.max(0, Math.min(1, val / maxDebt)));
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  };

  const baselinePoints = sim.curve
    .map((pt, idx) => toPoint(idx, pt.baselineRemainingInBase))
    .join(" ");
  const accelPoints = sim.curve
    .map((pt, idx) => toPoint(idx, pt.acceleratedRemainingInBase))
    .join(" ");
  const accelAreaPoints =
    sim.curve.length > 1
      ? `${padX.toFixed(1)},${(padTop + plotH).toFixed(1)} ${accelPoints} ${(viewW - padX).toFixed(1)},${(padTop + plotH).toFixed(1)}`
      : "";
  const sliderMax = Math.max(5000, Math.ceil(sim.totalStartingDebtInBase / 4 / 500) * 500);
  const lastPoint = sim.curve[sim.curve.length - 1];
  const lastAccelCoords = lastPoint
    ? toPoint(sim.curve.length - 1, lastPoint.acceleratedRemainingInBase).split(",")
    : null;

  return (
    <GlassCard className="border-warning-line/45 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-0.5">
          <h2 className="text-sm sm:text-base font-bold text-ink flex items-center gap-1.5">
            <TrendingDown size={15} className="text-warning shrink-0" aria-hidden="true" />
            ¿Cuándo quedas en cero y cuánto ahorras en intereses?
          </h2>
          <p className="text-xs text-subtle">
            Simula cuánto acortas el camino al agregar un abono extra mensual sobre tus mínimos actuales ({fmtDisplay(sim.totalMinimumMonthlyInBase)}/mes).{" "}
            <span className="text-muted">
              Avalancha prioriza la tasa más alta; Bola de nieve liquida primero el saldo menor.
            </span>
          </p>
        </div>

        <div
          role="group"
          aria-label="Estrategia de pago de deudas"
          className="grid w-full sm:w-auto grid-cols-2 rounded-xl border border-line bg-surface-soft p-0.5 text-xs font-semibold"
        >
          {(
            [
              { id: "avalanche", label: "Avalancha (menos interés)" },
              { id: "snowball", label: "Bola de nieve" },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              aria-pressed={strategy === opt.id}
              onClick={() => setStrategy(opt.id)}
              className={`min-h-11 sm:min-h-9 rounded-lg px-2.5 py-1 text-center transition cursor-pointer ${
                strategy === opt.id
                  ? "bg-primary text-on-primary"
                  : "text-muted hover:text-ink"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Extra monthly payment controls (continuous slider + numeric input + presets) */}
      <div className="space-y-2.5 rounded-xl border border-line bg-surface-soft/35 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-xl border border-line bg-surface-raised px-3 py-1.5 text-xs focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/30 transition">
            <span className="text-muted font-medium">Extra / mes ({baseCur}):</span>
            <input
              type="number"
              name="debt-payoff-extra"
              autoComplete="off"
              inputMode="decimal"
              min="0"
              step="100"
              value={extraInput}
              onChange={(e) => setExtraInput(e.target.value)}
              className="w-24 bg-transparent text-right text-base sm:text-sm font-bold text-ink tabular-nums focus:outline-none"
            />
          </label>
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Abono extra rápido">
            {EXTRA_PRESETS.map((preset) => {
              const active = extraMonthlyInBase === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setExtraInput(String(preset))}
                  className={`min-h-11 sm:min-h-9 rounded-lg border px-2.5 py-1 text-xs font-semibold tabular-nums transition cursor-pointer ${
                    active
                      ? "border-primary bg-primary text-on-primary"
                      : "border-line bg-surface-raised text-muted hover:text-ink"
                  }`}
                >
                  +{fmtDisplay(preset, { compact: true })}
                </button>
              );
            })}
          </div>
        </div>
        <div className="space-y-1.5">
          <div className="flex min-h-11 items-center">
            <input
              type="range"
              aria-label="Abono extra mensual"
              min={0}
              max={sliderMax}
              step={100}
              value={Math.min(sliderMax, extraMonthlyInBase)}
              onChange={(e) => setExtraInput(e.target.value)}
              className="minimal-slider w-full"
            />
          </div>
          <div className="flex items-center justify-between gap-2 text-xs text-subtle tabular-nums">
            <span>{fmtDisplay(0)}</span>
            <span>{fmtDisplay(sliderMax, { compact: true })}</span>
          </div>
          <p className="text-center text-xs text-muted">
            Desliza para ver tu fecha libre cambiar al instante
          </p>
        </div>
      </div>

      {/* 4 Headline Payoff KPIs */}
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4 tabular-nums">
        <div className="rounded-xl border border-danger-line/60 bg-danger-soft/30 p-3 space-y-0.5">
          <p className="text-[10px] uppercase tracking-wider font-semibold text-danger-text flex items-center gap-1">
            <Flame size={11} aria-hidden="true" />
            Interés / mes hoy
          </p>
          <p className="text-base sm:text-lg font-bold text-danger-text">
            {fmtDisplay(sim.currentMonthlyInterestBleedInBase)}
          </p>
          <p className="text-[11px] text-subtle">
            {sim.hasEstimatedRates ? (
              onEditCardRates ? (
                <button
                  type="button"
                  onClick={onEditCardRates}
                  className="inline-flex min-h-11 sm:min-h-9 items-center text-primary-bright font-medium hover:underline cursor-pointer"
                >
                  Est. 4%/mes · Editar tasas →
                </button>
              ) : (
                "Est. 4%/mes (edita en Tarjetas)"
              )
            ) : (
              "Según tasa configurada"
            )}
          </p>
        </div>

        <div className="rounded-xl border border-line bg-surface-soft/45 p-3 space-y-0.5">
          <p className="text-[10px] uppercase tracking-wider font-semibold text-subtle flex items-center gap-1">
            <CalendarCheck2 size={11} aria-hidden="true" />
            Cero tarjetas
          </p>
          <p className="text-base sm:text-lg font-bold text-ink">
            {sim.cardFreeMonths === 0
              ? `Ya en ${fmtDisplay(0)}`
              : sim.cardFreeYm
                ? formatYmShortEs(sim.cardFreeYm)
                : ">10 años"}
          </p>
          <p className="text-[10px] text-subtle">
            {sim.cardFreeMonths !== null && sim.cardFreeMonths > 0
              ? `En ${sim.cardFreeMonths} ${sim.cardFreeMonths === 1 ? "mes" : "meses"}`
              : sim.totalCardDebtInBase > 0
                ? "Sube abono extra para salir"
                : "Sin saldo en tarjetas"}
          </p>
        </div>

        <div className="rounded-xl border border-line bg-surface-soft/45 p-3 space-y-0.5">
          <p className="text-[10px] uppercase tracking-wider font-semibold text-subtle">
            Libre de deudas
          </p>
          <p className="text-base sm:text-lg font-bold text-primary-bright">
            {sim.debtFreeYm ? formatYmShortEs(sim.debtFreeYm) : ">10 años"}
          </p>
          <p className="text-[10px] text-subtle">
            {sim.debtFreeMonths !== null
              ? `En ${sim.debtFreeMonths} meses${sim.monthsSaved > 0 ? ` (−${sim.monthsSaved}m)` : ""}`
              : "Agrega flujo extra mensual"}
          </p>
        </div>

        <div className="rounded-xl border border-success-line/60 bg-success-soft/30 p-3 space-y-0.5">
          <p className="text-[10px] uppercase tracking-wider font-semibold text-success">
            Interés ahorrado
          </p>
          <p className="text-base sm:text-lg font-bold text-success">
            {fmtDisplay(sim.interestSavedInBase)}
          </p>
          <p className="text-[10px] text-subtle">
            Total intereses: {fmtDisplay(sim.totalInterestPaidInBase, { compact: true })}
          </p>
        </div>
      </div>

      {/* Trajectory SVG Chart (Baseline vs Accelerated) */}
      {sim.curve.length > 1 && (
        <div className="rounded-xl border border-line bg-surface-soft/30 p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
            <span className="font-semibold text-ink">Trayectoria del saldo total</span>
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="h-0.5 w-3.5 rounded-full"
                  style={{ background: "var(--chart-gain)" }}
                  aria-hidden="true"
                />
                Plan acelerado
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="h-0.5 w-3.5 border-t-2 border-dashed"
                  style={{ borderColor: "var(--chart-loss)" }}
                  aria-hidden="true"
                />
                Solo mínimos
              </span>
            </div>
          </div>

          <svg
            viewBox={`0 0 ${viewW} ${viewH}`}
            role="img"
            aria-label="Curva de reducción de deuda comparando mínimos contra plan acelerado"
            className="w-full h-36 select-none"
          >
            {[0.25, 0.5, 0.75, 1].map((step) => {
              const y = padTop + plotH * (1 - step);
              return (
                <line
                  key={step}
                  x1={padX}
                  x2={viewW - padX}
                  y1={y}
                  y2={y}
                  stroke="var(--chart-grid)"
                  strokeWidth="1"
                  strokeDasharray="2 4"
                />
              );
            })}
            <line
              x1={padX}
              x2={viewW - padX}
              y1={padTop + plotH}
              y2={padTop + plotH}
              stroke="var(--chart-grid)"
              strokeWidth="1"
            />
            <polyline
              fill="none"
              stroke="var(--chart-loss)"
              strokeWidth="2"
              strokeDasharray="5 4"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={baselinePoints}
            />
            {accelAreaPoints && (
              <polygon
                fill="var(--chart-gain-zone)"
                points={accelAreaPoints}
              />
            )}
            <polyline
              fill="none"
              stroke="var(--chart-gain)"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={accelPoints}
            />
            {lastAccelCoords && (
              <circle
                cx={lastAccelCoords[0]}
                cy={lastAccelCoords[1]}
                r="3.5"
                fill="var(--chart-gain)"
              />
            )}
            <text
              x={padX}
              y={viewH - 6}
              fontSize="10"
              fill="var(--chart-axis)"
            >
              Hoy
            </text>
            <text
              x={viewW - padX}
              y={viewH - 6}
              textAnchor="end"
              fontSize="10"
              fill="var(--chart-axis)"
            >
              {formatYmShortEs(sim.curve[sim.curve.length - 1]?.monthYm ?? null)}
            </text>
          </svg>
        </div>
      )}

      {/* Payoff order schedule */}
      <div className="space-y-1.5">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-subtle">
          Orden estimado de liquidación ({strategy === "avalanche" ? "Avalancha" : "Bola de nieve"})
        </p>
        <div className="divide-y divide-line rounded-xl border border-line bg-surface-soft/35 px-3">
          {sim.payoffOrder.map((item, idx) => (
            <div
              key={item.id}
              className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums"
            >
              <div className="min-w-0 flex items-center gap-2">
                <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/14 text-[10px] font-bold text-primary-bright">
                  {idx + 1}
                </span>
                <div className="min-w-0">
                  <p className="font-semibold text-ink truncate">{item.label}</p>
                  <p className="text-[10px] text-subtle">
                    Saldo {fmtDisplay(item.startingBalanceInBase)}
                    {item.kind === "credit_card"
                      ? ` · ${item.monthlyRatePct}%/mes${item.isRateEstimated ? " est." : ""}`
                      : " · 0% interés"}
                  </p>
                </div>
              </div>
              <div className="text-right shrink-0">
                <p className="font-semibold text-ink">
                  {item.payoffMonthYm ? formatYmShortEs(item.payoffMonthYm) : ">10 años"}
                </p>
                {item.totalInterestPaidInBase > 0 && (
                  <p className="text-[10px] text-danger-text">
                    Int. {fmtDisplay(item.totalInterestPaidInBase, { compact: true })}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </GlassCard>
  );
}
