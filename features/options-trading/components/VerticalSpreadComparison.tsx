"use client";

import { ArrowRightLeft, CheckCircle2, ShieldCheck } from "lucide-react";
import type { ComputedContractMetrics, TrafficVerdict, VerticalSpreadSuggestion } from "../types";
import { ConceptTooltip } from "./ConceptTooltip";

interface VerticalSpreadComparisonProps {
  verdict: TrafficVerdict;
  single: ComputedContractMetrics;
  spread: VerticalSpreadSuggestion | null;
  unavailableReason: string | null;
  selectedMode: "SINGLE" | "SPREAD";
  onSelectMode: (mode: "SINGLE" | "SPREAD") => void;
}

export function VerticalSpreadComparison({
  verdict,
  single,
  spread,
  unavailableReason,
  selectedMode,
  onSelectMode,
}: VerticalSpreadComparisonProps) {
  if (!spread) {
    if (verdict !== "AMBER") return null;
    return (
      <div className="rounded-2xl border border-amber-500/40 bg-amber-500/8 p-4 text-xs text-ink">
        <p className="font-semibold">Vertical Spread no disponible en esta captura</p>
        <p className="mt-1 text-muted">{unavailableReason}</p>
      </div>
    );
  }

  const singleCostUsd = single.midPrice * 100;
  const spreadLabel =
    spread.strategyType === "BULL_CALL_SPREAD"
      ? `Bull Call ${spread.longLeg.strike}/${spread.shortLeg.strike}C`
      : `Bear Put ${spread.longLeg.strike}/${spread.shortLeg.strike}P`;

  return (
    <div
      className={`rounded-2xl border p-4 space-y-3.5 ${
        verdict === "AMBER"
          ? "border-amber-500/55 bg-amber-500/[0.06]"
          : "border-line bg-surface-raised/85"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ArrowRightLeft size={16} className="text-amber-600 dark:text-amber-400" />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-ink">
            Compra Simple vs. <ConceptTooltip concept="VERTICAL_SPREAD">Vertical Spread</ConceptTooltip> ({spreadLabel})
          </h3>
        </div>
        {verdict === "AMBER" && (
          <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/50 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-300">
            <ShieldCheck size={12} /> Recomendado para neutralizar IV/Theta
          </span>
        )}
      </div>

      {/* Savings visual highlights */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        <div className="rounded-xl border border-line bg-surface-raised p-3">
          <p className="text-[10px] uppercase tracking-wider text-subtle">Ahorro de capital</p>
          <p className="mt-0.5 font-mono text-lg font-bold text-emerald-700 dark:text-emerald-400">
            -{spread.costReductionPct.toFixed(1)}%
          </p>
          <div className="mt-1.5 h-1.5 w-full rounded-full bg-surface-soft">
            <div
              className="h-full rounded-full bg-emerald-600 dark:bg-emerald-400"
              style={{ width: `${Math.min(100, Math.max(4, spread.costReductionPct))}%` }}
            />
          </div>
        </div>
        <div className="rounded-xl border border-line bg-surface-raised p-3">
          <p className="text-[10px] uppercase tracking-wider text-subtle">Reducción Theta diario</p>
          <p className="mt-0.5 font-mono text-lg font-bold text-emerald-700 dark:text-emerald-400">
            -{spread.thetaReductionPct.toFixed(1)}%
          </p>
          <div className="mt-1.5 h-1.5 w-full rounded-full bg-surface-soft">
            <div
              className="h-full rounded-full bg-emerald-600 dark:bg-emerald-400"
              style={{ width: `${Math.min(100, Math.max(4, spread.thetaReductionPct))}%` }}
            />
          </div>
        </div>
        <div className="rounded-xl border border-line bg-surface-raised p-3">
          <p className="text-[10px] uppercase tracking-wider text-subtle">Vega neutralizado</p>
          <p className="mt-0.5 font-mono text-lg font-bold text-ink">
            {spread.vegaReductionPct !== null ? `-${spread.vegaReductionPct.toFixed(1)}%` : "—"}
          </p>
          <p className="mt-1 text-[10px] font-mono text-subtle">
            Ganancia máx. ${spread.maxProfitUsd.toFixed(0)} · R:R {spread.rewardToRiskRatio}:1
          </p>
        </div>
      </div>

      {/* Side-by-side selectable cards */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <button
          type="button"
          onClick={() => onSelectMode("SINGLE")}
          className={`rounded-xl border p-3.5 text-left transition ${
            selectedMode === "SINGLE"
              ? "border-primary bg-primary/10"
              : "border-line bg-surface-raised/80 hover:border-primary/40"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-ink">
              Compra Simple · {single.strike} {single.optionType}
            </span>
            {selectedMode === "SINGLE" && <CheckCircle2 size={15} className="text-primary-bright" />}
          </div>
          <div className="mt-2.5 grid grid-cols-2 gap-y-1.5 text-xs font-mono">
            <span className="text-subtle">Costo neto:</span>
            <span className="text-right font-semibold text-ink">${singleCostUsd.toFixed(0)}</span>
            <span className="text-subtle">Theta diario:</span>
            <span className="text-right text-rose-700 dark:text-rose-300">
              ${(single.theta * 100).toFixed(1)}/d
            </span>
            <span className="text-subtle">Vega neto:</span>
            <span className="text-right text-ink">
              {single.vega !== null ? `$${(single.vega * 100).toFixed(1)}` : "—"}
            </span>
            <span className="text-subtle">Ganancia máx.:</span>
            <span className="text-right text-ink">Ilimitada</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onSelectMode("SPREAD")}
          className={`rounded-xl border p-3.5 text-left transition ${
            selectedMode === "SPREAD"
              ? "border-amber-600 bg-amber-500/12"
              : "border-line bg-surface-raised/80 hover:border-amber-500/50"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-ink">
              Vertical Spread · +{spread.longLeg.strike} / -{spread.shortLeg.strike}
            </span>
            {selectedMode === "SPREAD" && (
              <CheckCircle2 size={15} className="text-amber-600 dark:text-amber-400" />
            )}
          </div>
          <div className="mt-2.5 grid grid-cols-2 gap-y-1.5 text-xs font-mono">
            <span className="text-subtle">Débito neto (Límite):</span>
            <span className="text-right font-semibold text-emerald-700 dark:text-emerald-400">
              ${spread.netDebitPerShare.toFixed(2)} (${spread.netDebitUsd.toFixed(0)})
            </span>
            <span className="text-subtle">Theta neto:</span>
            <span className="text-right text-emerald-700 dark:text-emerald-400">
              ${(spread.netTheta * 100).toFixed(1)}/d
            </span>
            <span className="text-subtle">Vega neto:</span>
            <span className="text-right text-ink">
              {spread.netVega !== null ? `$${(spread.netVega * 100).toFixed(1)}` : "—"}
            </span>
            <span className="text-subtle">Ganancia máx.:</span>
            <span className="text-right font-semibold text-ink">
              ${spread.maxProfitUsd.toFixed(0)} (BE ${spread.breakevenPrice.toFixed(2)})
            </span>
          </div>
        </button>
      </div>

      {spread.narrowChainWarning && (
        <p className="text-[11px] text-amber-800 dark:text-amber-300">{spread.narrowChainWarning}</p>
      )}
    </div>
  );
}
