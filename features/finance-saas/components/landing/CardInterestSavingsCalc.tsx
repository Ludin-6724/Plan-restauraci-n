"use client";

import { useState } from "react";
import { Calculator } from "lucide-react";
import {
  CARD_CALC_DEFAULTS,
  estimateCardSlipCost,
  formatWholeGtq,
  type CardSlipScenario,
} from "../../utils/card-interest-calc";

const SCENARIOS: ReadonlyArray<{
  id: CardSlipScenario;
  label: string;
  caption: string;
}> = [
  {
    id: "late_payment",
    label: "Pagué 3 días tarde",
    caption: "Mora estimada Q175 + interés mensual 3.8%",
  },
  {
    id: "minimum_only",
    label: "Pagué solo el mínimo",
    caption: "Interés mensual 3.8% sobre saldo financiado",
  },
];

export function CardInterestSavingsCalc({
  planPriceGtq,
}: {
  planPriceGtq: number;
}) {
  const [balanceGtq, setBalanceGtq] = useState<number>(
    CARD_CALC_DEFAULTS.initialBalanceGtq
  );
  const [scenario, setScenario] = useState<CardSlipScenario>("late_payment");

  const estimate = estimateCardSlipCost({
    balanceGtq,
    scenario,
    planPriceGtq,
  });

  const sliderRatio =
    (balanceGtq - CARD_CALC_DEFAULTS.minBalanceGtq) /
    (CARD_CALC_DEFAULTS.maxBalanceGtq - CARD_CALC_DEFAULTS.minBalanceGtq);

  return (
    <div className="rounded-2xl border border-line bg-surface-1 p-5 sm:p-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
        {/* Left 7 cols: Honest Slider + Scenario Selector */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex items-start gap-2.5">
            <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line-strong bg-surface text-ink">
              <Calculator size={15} aria-hidden="true" />
            </span>
            <div className="space-y-0.5">
              <h3 className="text-sm sm:text-base font-semibold text-ink">
                ¿Cuánto te cuesta un solo descuido con tu tarjeta?
              </h3>
              <p className="text-xs text-muted">
                Desliza tu consumo mensual promedio para comparar contra{" "}
                <span translate="no" className="font-mono text-ink">
                  {formatWholeGtq(estimate.planPriceGtq)}/mes
                </span>
                .
              </p>
            </div>
          </div>

          {/* Interactive Balance Range Slider */}
          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <label
                htmlFor="colibri-card-balance-slider"
                className="text-xs font-medium text-muted"
              >
                Saldo promedio en tus tarjetas
              </label>
              <span
                translate="no"
                className="font-mono text-base sm:text-lg font-bold text-ink tabular-nums"
              >
                {formatWholeGtq(balanceGtq)}
              </span>
            </div>

            <div className="relative flex h-6 items-center">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 h-1.5 overflow-hidden rounded-full bg-surface-soft"
              >
                <div
                  className="h-full rounded-full bg-success"
                  style={{ width: `${Math.round(sliderRatio * 100)}%` }}
                />
              </div>
              <input
                id="colibri-card-balance-slider"
                type="range"
                min={CARD_CALC_DEFAULTS.minBalanceGtq}
                max={CARD_CALC_DEFAULTS.maxBalanceGtq}
                step={CARD_CALC_DEFAULTS.stepGtq}
                value={balanceGtq}
                onChange={(e) => setBalanceGtq(Number(e.target.value))}
                aria-valuetext={`${formatWholeGtq(balanceGtq)} quetzales`}
                className="colibri-video-scrubber relative z-10 w-full cursor-pointer"
              />
            </div>

            <div className="flex items-center justify-between font-mono text-[10px] text-subtle tabular-nums">
              <span>{formatWholeGtq(CARD_CALC_DEFAULTS.minBalanceGtq)}</span>
              <span>Q10,000</span>
              <span>{formatWholeGtq(CARD_CALC_DEFAULTS.maxBalanceGtq)}</span>
            </div>
          </div>

          {/* Scenario Toggle */}
          <div
            role="radiogroup"
            aria-label="Escenario de pago de tarjeta"
            className="grid grid-cols-1 gap-2 sm:grid-cols-2"
          >
            {SCENARIOS.map((opt) => {
              const active = scenario === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setScenario(opt.id)}
                  className={`min-h-11 rounded-xl border px-3 py-2 text-left transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                    active
                      ? "border-primary bg-primary text-on-primary"
                      : "border-line bg-surface text-ink hover:border-line-strong hover:bg-hover"
                  }`}
                >
                  <span className="block text-xs font-semibold">
                    {opt.label}
                  </span>
                  <span
                    className={`block text-[11px] ${
                      active ? "opacity-80" : "text-muted"
                    }`}
                  >
                    {opt.caption}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right 5 cols: Honest Comparison Readout */}
        <div className="lg:col-span-5 rounded-xl border border-line bg-surface p-4 sm:p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-muted">
              {scenario === "late_payment"
                ? "Costo de 1 atraso"
                : "Interés en 1 mes"}
            </span>
            <span className="rounded-full border border-success-line bg-success-soft px-2.5 py-0.5 font-mono text-[11px] font-semibold text-success tabular-nums">
              Colibrí se paga {estimate.coverageMultiple}×
            </span>
          </div>

          <div className="flex items-baseline justify-between gap-3 border-b border-line pb-3 tabular-nums">
            <div>
              <p
                translate="no"
                className="font-mono text-2xl sm:text-3xl font-bold text-danger-text tracking-tight"
              >
                ~{formatWholeGtq(estimate.singleEventCostGtq)}
              </p>
              <p className="text-[11px] text-muted mt-0.5">
                {scenario === "late_payment"
                  ? `${formatWholeGtq(estimate.interestGtq)} interés + ${formatWholeGtq(estimate.lateFeeGtq)} mora`
                  : `Solo en intereses ese mes`}
              </p>
            </div>

            <div className="text-right">
              <p className="text-[11px] text-subtle">Plan Fundador</p>
              <p
                translate="no"
                className="font-mono text-lg font-bold text-success"
              >
                {formatWholeGtq(estimate.planPriceGtq)}/mes
              </p>
            </div>
          </div>

          <p className="text-xs text-muted leading-relaxed">
            {scenario === "late_payment" ? (
              <>
                Evitar solo 3 atrasos al año te ahorra cerca de{" "}
                <strong
                  translate="no"
                  className="font-mono text-ink tabular-nums"
                >
                  {formatWholeGtq(estimate.annualReferenceGtq)}
                </strong>
                . El Radar y Calendario de Colibrí te avisan antes de cada corte
                y pago.
              </>
            ) : (
              <>
                Financiar ese saldo 12 meses cuesta alrededor de{" "}
                <strong
                  translate="no"
                  className="font-mono text-ink tabular-nums"
                >
                  {formatWholeGtq(estimate.annualReferenceGtq)}
                </strong>{" "}
                al año. Con Plan IA (Avalancha) y Pago Contado visible sales
                antes.
              </>
            )}
          </p>

          <p className="text-[10px] text-subtle">
            Cálculo ilustrativo de referencia (tasa promedio 3.8%/mes y mora Q175
            en Guatemala).
          </p>
        </div>
      </div>
    </div>
  );
}
