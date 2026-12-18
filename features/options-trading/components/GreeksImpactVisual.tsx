"use client";

import type { ComputedContractMetrics, TradeDirection } from "../types";
import { QUANT_THRESHOLDS } from "../engine/quant-engine";

interface GreeksImpactVisualProps {
  contract: ComputedContractMetrics;
  direction: TradeDirection;
  underlyingPrice: number;
  invalidationPrice?: number | null;
  expected1dMovePct: number | null;
}

function clampPct(value: number, max: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.min(100, Math.max(2, (value / max) * 100));
}

interface ForceBarProps {
  label: string;
  valueLabel: string;
  pct: number;
  tone: "push" | "ok" | "warn" | "danger" | "neutral";
  markers?: Array<{ pct: number; label: string }>;
  subtext?: string;
}

const BAR_COLOR: Record<ForceBarProps["tone"], string> = {
  push: "bg-emerald-600 dark:bg-emerald-400",
  ok: "bg-emerald-600 dark:bg-emerald-400",
  warn: "bg-amber-500 dark:bg-amber-400",
  danger: "bg-rose-600 dark:bg-rose-400",
  neutral: "bg-slate-500 dark:bg-slate-400",
};

function ForceBar({ label, valueLabel, pct, tone, markers, subtext }: ForceBarProps) {
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="font-medium text-ink">{label}</span>
        <span className="font-mono tabular-nums font-semibold text-ink">{valueLabel}</span>
      </div>
      <div className="relative h-2.5 w-full overflow-visible rounded-full bg-surface-soft border border-line/60">
        <div
          className={`h-full rounded-full transition-all duration-300 ${BAR_COLOR[tone]}`}
          style={{ width: `${pct}%` }}
        />
        {markers?.map((m) => (
          <span
            key={m.label}
            title={m.label}
            className="absolute -top-0.5 h-3.5 w-[1.5px] bg-ink/45"
            style={{ left: `${m.pct}%` }}
          />
        ))}
      </div>
      {subtext && <p className="text-[10px] text-subtle">{subtext}</p>}
    </div>
  );
}

export function GreeksImpactVisual({
  contract,
  direction,
  underlyingPrice,
  invalidationPrice,
  expected1dMovePct,
}: GreeksImpactVisualProps) {
  const absDelta = Math.abs(contract.delta);
  const deltaInSweetSpot =
    absDelta >= QUANT_THRESHOLDS.deltaBandMin && absDelta <= QUANT_THRESHOLDS.deltaBandMax;

  const thetaDragTone: ForceBarProps["tone"] =
    contract.thetaDeltaNorm100 > QUANT_THRESHOLDS.thetaDeltaNormAmberMax
      ? "danger"
      : contract.thetaDeltaNorm100 > QUANT_THRESHOLDS.thetaDeltaNormGreenMax
        ? "warn"
        : "ok";

  const burnTone: ForceBarProps["tone"] =
    contract.dailyThetaBurnPct > QUANT_THRESHOLDS.dailyThetaBurnAmberMax
      ? "danger"
      : contract.dailyThetaBurnPct > QUANT_THRESHOLDS.dailyThetaBurnGreenMax
        ? "warn"
        : "ok";

  const spreadTone: ForceBarProps["tone"] =
    contract.spreadPct > QUANT_THRESHOLDS.spreadPctRedMin
      ? "danger"
      : contract.spreadPct > QUANT_THRESHOLDS.spreadPctGreenMax
        ? "warn"
        : "ok";

  // Spot -> Break-even horizontal ruler calculation
  const hasValidInvalidation =
    typeof invalidationPrice === "number" &&
    Number.isFinite(invalidationPrice) &&
    invalidationPrice > 0 &&
    ((direction === "BULLISH" && invalidationPrice < underlyingPrice) ||
      (direction === "BEARISH" && invalidationPrice > underlyingPrice));

  const points = [
    underlyingPrice,
    contract.strike,
    contract.breakevenPrice,
    ...(hasValidInvalidation ? [invalidationPrice!] : []),
  ];
  const minP = Math.min(...points);
  const maxP = Math.max(...points);
  const pad = Math.max((maxP - minP) * 0.14, underlyingPrice * 0.004);
  const domainMin = minP - pad;
  const domainMax = maxP + pad;
  const toPos = (p: number) =>
    Math.min(98, Math.max(2, ((p - domainMin) / Math.max(0.0001, domainMax - domainMin)) * 100));

  const spotPos = toPos(underlyingPrice);
  const bePos = toPos(contract.breakevenPrice);
  const strikePos = toPos(contract.strike);
  const invPos = hasValidInvalidation ? toPos(invalidationPrice!) : null;

  const segLeft = Math.min(spotPos, bePos);
  const segWidth = Math.max(2, Math.abs(bePos - spotPos));

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* Left: Push vs Drag Horizontal Bars */}
      <div className="lg:col-span-7 rounded-2xl border border-line bg-surface-raised/85 p-4 space-y-3.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-subtle">
            Balance de fuerzas · Empuje vs. Freno
          </h3>
          <span className="text-[10px] font-mono text-subtle">
            Strike {contract.strike} {contract.optionType}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {/* Push forces */}
          <div className="space-y-3 rounded-xl border border-line/70 bg-surface-soft/35 p-3">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              Empuje direccional
            </p>
            <ForceBar
              label="Delta |Δ|"
              valueLabel={absDelta.toFixed(3)}
              pct={clampPct(absDelta, 1)}
              tone={deltaInSweetSpot ? "push" : "warn"}
              markers={[
                { pct: 40, label: "Mín. ideal 0.40" },
                { pct: 70, label: "Máx. ideal 0.70" },
              ]}
              subtext="Zona óptima: 0.40 – 0.70"
            />
            <ForceBar
              label="Gamma Γ"
              valueLabel={contract.gamma !== null ? contract.gamma.toFixed(3) : "—"}
              pct={contract.gamma !== null ? clampPct(contract.gamma, 0.08) : 0}
              tone="push"
              subtext="Aceleración de Delta por cada $1"
            />
          </div>

          {/* Drag forces */}
          <div className="space-y-3 rounded-xl border border-line/70 bg-surface-soft/35 p-3">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-rose-700 dark:text-rose-400">
              Freno temporal y fricción
            </p>
            <ForceBar
              label="Theta / Delta inv."
              valueLabel={`${contract.thetaDeltaNorm100.toFixed(2)}%/d`}
              pct={clampPct(contract.thetaDeltaNorm100, 1.0)}
              tone={thetaDragTone}
              markers={[
                { pct: 35, label: "Verde <= 0.35%" },
                { pct: 75, label: "Rojo > 0.75%" },
              ]}
              subtext={`Equiv. $${contract.thetaDeltaRatioRaw.toFixed(2)}/día en el activo`}
            />
            <ForceBar
              label="Quema prima / día"
              valueLabel={`${contract.dailyThetaBurnPct.toFixed(2)}%/d`}
              pct={clampPct(contract.dailyThetaBurnPct, 14)}
              tone={burnTone}
              markers={[
                { pct: (4.5 / 14) * 100, label: "Verde <= 4.5%" },
                { pct: (10 / 14) * 100, label: "Rojo > 10%" },
              ]}
              subtext={`Theta ${contract.theta.toFixed(3)} sobre Mid $${contract.midPrice.toFixed(2)}`}
            />
          </div>
        </div>

        {/* Bottom row: Vega & Spread compact meters */}
        <div className="grid grid-cols-2 gap-3 pt-1">
          <ForceBar
            label="Vega (riesgo IV)"
            valueLabel={contract.vega !== null ? `$${contract.vega.toFixed(3)} / 1% IV` : "—"}
            pct={contract.vega !== null ? clampPct(contract.vega, 1.0) : 0}
            tone="neutral"
          />
          <ForceBar
            label="Spread Bid/Ask"
            valueLabel={`${contract.spreadPct.toFixed(2)}% ($${contract.spreadAbs.toFixed(2)})`}
            pct={clampPct(contract.spreadPct, 12)}
            tone={spreadTone}
            markers={[
              { pct: 50, label: "Verde <= 6%" },
              { pct: (10 / 12) * 100, label: "Rojo > 10%" },
            ]}
          />
        </div>
      </div>

      {/* Right: Spot -> Break-even Distance Ruler */}
      <div className="lg:col-span-5 rounded-2xl border border-line bg-surface-raised/85 p-4 flex flex-col justify-between gap-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-subtle">
            Distancia Precio Actual → Break-even
          </h3>
          <span className="rounded-md border border-line bg-surface-soft px-2 py-0.5 font-mono text-xs font-semibold text-ink">
            {direction === "BULLISH" ? "+" : "-"}
            {Math.abs(contract.breakevenMovePct).toFixed(2)}%
          </span>
        </div>

        {/* Visual Track */}
        <div className="py-5 px-1">
          <div className="relative h-2 w-full rounded-full bg-surface-soft border border-line">
            {/* Spot -> Break-even distance highlight */}
            <div
              className={`absolute top-0 h-full rounded-full ${
                direction === "BULLISH"
                  ? "bg-emerald-600/75 dark:bg-emerald-400/75"
                  : "bg-rose-600/75 dark:bg-rose-400/75"
              }`}
              style={{ left: `${segLeft}%`, width: `${segWidth}%` }}
            />

            {/* Invalidation marker (when user fills discipline gate) */}
            {invPos !== null && (
              <div
                className="absolute -top-2 flex flex-col items-center -translate-x-1/2"
                style={{ left: `${invPos}%` }}
              >
                <span className="h-6 w-1 rounded-full bg-rose-600 dark:bg-rose-400" />
                <span className="mt-1 whitespace-nowrap rounded bg-rose-600/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-rose-700 dark:text-rose-300">
                  Stop ${invalidationPrice!.toFixed(2)}
                </span>
              </div>
            )}

            {/* Strike subtle tick */}
            <div
              className="absolute -top-1 flex flex-col items-center -translate-x-1/2"
              style={{ left: `${strikePos}%` }}
              title={`Strike $${contract.strike}`}
            >
              <span className="h-4 w-[2px] bg-ink/40" />
            </div>

            {/* Spot marker */}
            <div
              className="absolute -top-7 flex flex-col items-center -translate-x-1/2"
              style={{ left: `${spotPos}%` }}
            >
              <span className="whitespace-nowrap rounded border border-line bg-surface-raised px-1.5 py-0.5 font-mono text-[10px] font-bold text-ink shadow-xs">
                Hoy ${underlyingPrice.toFixed(2)}
              </span>
              <span className="mt-0.5 h-3.5 w-3.5 rounded-full border-2 border-surface-raised bg-ink" />
            </div>

            {/* Break-even marker */}
            <div
              className="absolute -top-1.5 flex flex-col items-center -translate-x-1/2"
              style={{ left: `${bePos}%` }}
            >
              <span
                className={`h-5 w-5 rounded-full border-2 border-surface-raised ${
                  direction === "BULLISH" ? "bg-emerald-600" : "bg-rose-600"
                }`}
              />
              <span className="mt-1 whitespace-nowrap font-mono text-[10px] font-semibold text-ink">
                BE ${contract.breakevenPrice.toFixed(2)}
              </span>
            </div>
          </div>
        </div>

        {/* Compact quantitative strip */}
        <div className="grid grid-cols-3 gap-2 border-t border-line pt-3 text-center">
          <div className="rounded-lg bg-surface-soft/45 px-2 py-1.5">
            <p className="text-[10px] text-subtle">Valor intrínseco</p>
            <p className="font-mono text-xs font-semibold text-ink">
              ${contract.intrinsicValue.toFixed(2)}
            </p>
          </div>
          <div className="rounded-lg bg-surface-soft/45 px-2 py-1.5">
            <p className="text-[10px] text-subtle">Extrínseco</p>
            <p className="font-mono text-xs font-semibold text-ink">
              ${contract.extrinsicValue.toFixed(2)}
            </p>
          </div>
          <div className="rounded-lg bg-surface-soft/45 px-2 py-1.5">
            <p className="text-[10px] text-subtle">Mov. 1d (1σ)</p>
            <p className="font-mono text-xs font-semibold text-ink">
              {expected1dMovePct !== null ? `±${expected1dMovePct.toFixed(2)}%` : "—"}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
