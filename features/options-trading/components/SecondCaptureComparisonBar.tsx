"use client";

import { ArrowLeftRight, ArrowRight, CheckCircle2, MinusCircle, X, AlertTriangle } from "lucide-react";
import type { ChainComparisonSummary } from "../engine/ibkr-ticket";
import type { TrafficVerdict } from "../types";

interface SecondCaptureComparisonBarProps {
  comparison: ChainComparisonSummary;
  onSwapToPrevious: () => void;
  onClearComparison: () => void;
}

const VERDICT_BADGE: Record<TrafficVerdict, { label: string; cls: string }> = {
  GREEN: { label: "VERDE", cls: "bg-success-solid text-on-solid" },
  AMBER: { label: "ÁMBAR", cls: "bg-warning-solid text-on-solid" },
  RED: { label: "ROJO", cls: "bg-danger-solid text-on-solid" },
};

function formatSigned(val: number | null, suffix: string, digits = 2): string {
  if (val === null) return "—";
  const sign = val > 0 ? "+" : "";
  return `${sign}${val.toFixed(digits)}${suffix}`;
}

export function SecondCaptureComparisonBar({
  comparison,
  onSwapToPrevious,
  onClearComparison,
}: SecondCaptureComparisonBarProps) {
  const prevBadge = VERDICT_BADGE[comparison.previousVerdict];
  const currBadge = VERDICT_BADGE[comparison.currentVerdict];

  const tone =
    comparison.overallStatus === "improved"
      ? {
          border: "border-success-line",
          bg: "bg-success-soft",
          Icon: CheckCircle2,
          iconCls: "text-success",
        }
      : comparison.overallStatus === "worse"
        ? {
            border: "border-danger-line",
            bg: "bg-danger-soft",
            Icon: AlertTriangle,
            iconCls: "text-danger-text",
          }
        : {
            border: "border-warning-line",
            bg: "bg-warning-soft",
            Icon: MinusCircle,
            iconCls: "text-warning",
          };

  const StatusIcon = tone.Icon;

  return (
    <section className={`rounded-2xl border p-4 space-y-3 ${tone.border} ${tone.bg}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2">
          <StatusIcon size={17} className={`mt-0.5 shrink-0 ${tone.iconCls}`} />
          <div>
            <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-ink">
              <span>Comparativa: 1.ª Captura vs. 2.ª Captura</span>
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${prevBadge.cls}`}>
                {comparison.previousDte} DTE · {prevBadge.label}
              </span>
              <ArrowRight size={12} className="text-subtle" />
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${currBadge.cls}`}>
                {comparison.currentDte} DTE · {currBadge.label}
              </span>
            </div>
            <p className="text-xs text-muted mt-0.5">{comparison.headline}</p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onSwapToPrevious}
            className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface-raised px-2.5 py-1 text-[11px] font-semibold text-ink hover:border-primary transition"
          >
            <ArrowLeftRight size={12} />
            Ver 1.ª captura ({comparison.previousDte} DTE)
          </button>
          <button
            type="button"
            onClick={onClearComparison}
            aria-label="Cerrar comparativa"
            className="rounded-lg border border-line bg-surface-raised p-1 text-subtle hover:text-ink"
          >
            <X size={13} />
          </button>
        </div>
      </div>

      {/* Side-by-side Numeric Deltas */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <DeltaTile
          label="Quema Theta / día"
          prev={
            comparison.dailyThetaBurnPct.previous !== null
              ? `${comparison.dailyThetaBurnPct.previous.toFixed(1)}%`
              : "—"
          }
          curr={
            comparison.dailyThetaBurnPct.current !== null
              ? `${comparison.dailyThetaBurnPct.current.toFixed(1)}%`
              : "—"
          }
          delta={formatSigned(comparison.dailyThetaBurnPct.delta, " pp", 1)}
          favorable={
            comparison.dailyThetaBurnPct.delta !== null && comparison.dailyThetaBurnPct.delta < 0
          }
        />
        <DeltaTile
          label="Mid Límite"
          prev={
            comparison.midPrice.previous !== null
              ? `$${comparison.midPrice.previous.toFixed(2)}`
              : "—"
          }
          curr={
            comparison.midPrice.current !== null
              ? `$${comparison.midPrice.current.toFixed(2)}`
              : "—"
          }
          delta={formatSigned(comparison.midPrice.delta, " USD", 2)}
          favorable={null}
        />
        <DeltaTile
          label="Spread Bid/Ask"
          prev={
            comparison.spreadPct.previous !== null
              ? `${comparison.spreadPct.previous.toFixed(1)}%`
              : "—"
          }
          curr={
            comparison.spreadPct.current !== null
              ? `${comparison.spreadPct.current.toFixed(1)}%`
              : "—"
          }
          delta={formatSigned(comparison.spreadPct.delta, " pp", 1)}
          favorable={comparison.spreadPct.delta !== null && comparison.spreadPct.delta < 0}
        />
        <DeltaTile
          label="VI Serie"
          prev={
            comparison.ivSeriesPct.previous !== null
              ? `${comparison.ivSeriesPct.previous.toFixed(1)}%`
              : "—"
          }
          curr={
            comparison.ivSeriesPct.current !== null
              ? `${comparison.ivSeriesPct.current.toFixed(1)}%`
              : "—"
          }
          delta={formatSigned(comparison.ivSeriesPct.delta, " pp", 1)}
          favorable={comparison.ivSeriesPct.delta !== null && comparison.ivSeriesPct.delta < 0}
        />
      </div>
    </section>
  );
}

function DeltaTile({
  label,
  prev,
  curr,
  delta,
  favorable,
}: {
  label: string;
  prev: string;
  curr: string;
  delta: string;
  favorable: boolean | null;
}) {
  return (
    <div className="rounded-xl border border-line bg-surface-raised/90 px-3 py-2">
      <p className="text-[10px] font-semibold uppercase tracking-wider text-subtle">{label}</p>
      <p className="mt-0.5 font-mono text-xs text-ink tabular-nums">
        <span className="text-subtle">{prev}</span> → <strong>{curr}</strong>
      </p>
      <p
        className={`font-mono text-[10px] font-semibold tabular-nums ${
          favorable === true
            ? "text-success"
            : favorable === false
              ? "text-warning"
              : "text-subtle"
        }`}
      >
        {delta}
      </p>
    </div>
  );
}
