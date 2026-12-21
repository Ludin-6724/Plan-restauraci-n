"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  OctagonAlert,
  Sparkles,
} from "lucide-react";
import type { CombinedAction, CombinedVerdict } from "../types";
import type { AnalyzeApiResponse } from "../services/trading-api-client";
import type { RiskConfigRecord } from "../services/trading-repository";
import type { CircuitBreakerStatus } from "../services/circuit-breaker";
import { parseLocaleNumber } from "../engine/number-normalizer";
import { SETUP_LABELS } from "../engine/cardona-playbook";
import { isTradeableAction } from "../engine/combined-verdict";
import {
  buildIbkrOrderTicket,
  compareChainSnapshots,
  type SecondCapturePrompt,
} from "../engine/ibkr-ticket";
import { GreeksImpactVisual } from "./GreeksImpactVisual";
import { PayoffCurveChart } from "./PayoffCurveChart";
import { ActionRecommendationCard } from "./ActionRecommendationCard";
import { IbkrTicketGuideCard } from "./IbkrTicketGuideCard";
import { SecondCaptureComparisonBar } from "./SecondCaptureComparisonBar";
import { VerticalSpreadComparison } from "./VerticalSpreadComparison";
import { ExtractedChainTable } from "./ExtractedChainTable";
import { DisciplineGatePanel } from "./DisciplineGatePanel";

interface VerdictTrafficLightProps {
  analysis: AnalyzeApiResponse;
  previousAnalysis?: AnalyzeApiResponse | null;
  config: RiskConfigRecord | null;
  circuitBreaker: CircuitBreakerStatus | null;
  panicBlocked: boolean;
  submitting: boolean;
  onSaveTicket: Parameters<typeof DisciplineGatePanel>[0]["onSaveTicket"];
  onOpenTrade: Parameters<typeof DisciplineGatePanel>[0]["onOpenTrade"];
  onDiscardTrade: Parameters<typeof DisciplineGatePanel>[0]["onDiscardTrade"];
  onRequestSecondCapture?: (prompt: SecondCapturePrompt) => void;
  onSwapToPrevious?: () => void;
  onClearComparison?: () => void;
}

const VERDICT_META = {
  GREEN: {
    label: "VERDE · APROBADO",
    border: "border-success-line",
    bg: "bg-success-soft",
    badge: "bg-success-solid text-on-solid",
    Icon: CheckCircle2,
  },
  AMBER: {
    label: "ÁMBAR · VERTICAL SPREAD O MÁS DTE",
    border: "border-warning-line",
    bg: "bg-warning-soft",
    badge: "bg-warning-solid text-on-solid",
    Icon: AlertTriangle,
  },
  RED: {
    label: "ROJO · BLOQUEADO (NO ABRIR COMPRA SIMPLE)",
    border: "border-danger-line",
    bg: "bg-danger-soft",
    badge: "bg-danger-solid text-on-solid",
    Icon: OctagonAlert,
  },
} as const;

const COMBINED_STYLE: Record<
  CombinedAction,
  { label: string; border: string; bg: string; badge: string }
> = {
  TRADE: {
    label: "OPERAR · SEÑAL + CADENA ALINEADAS",
    border: "border-success-line",
    bg: "bg-success-soft",
    badge: "bg-success-solid text-on-solid",
  },
  TRADE_SPREAD_ONLY: {
    label: "OPERAR SOLO CON SPREAD VERTICAL",
    border: "border-warning-line",
    bg: "bg-warning-soft",
    badge: "bg-warning-solid text-on-solid",
  },
  TRADE_HALF_RISK_SPREAD: {
    label: "SEÑAL B · SPREAD CON ½ RIESGO",
    border: "border-warning-line",
    bg: "bg-warning-soft",
    badge: "bg-warning-solid text-on-solid",
  },
  PAPER_ONLY: {
    label: "SOLO PAPEL · NO ARRIESGAR DINERO",
    border: "border-line",
    bg: "bg-surface-raised",
    badge: "bg-surface-soft text-ink border border-line",
  },
  NO_TRADE: {
    label: "NO OPERAR · BLOQUEADO POR MÉTODO",
    border: "border-danger-line",
    bg: "bg-danger-soft",
    badge: "bg-danger-solid text-on-solid",
  },
};

export function VerdictTrafficLight({
  analysis,
  previousAnalysis = null,
  config,
  circuitBreaker,
  panicBlocked,
  submitting,
  onSaveTicket,
  onOpenTrade,
  onDiscardTrade,
  onRequestSecondCapture,
  onSwapToPrevious,
  onClearComparison,
}: VerdictTrafficLightProps) {
  const { chain, evaluation, visionMeta, combinedVerdict } = analysis;
  const defaultMode: "SINGLE" | "SPREAD" =
    (combinedVerdict?.requireSpread || evaluation.verdict === "AMBER") && evaluation.verticalSpread
      ? "SPREAD"
      : "SINGLE";

  // Keyed state resets cleanly when parent passes key={analysis.analysisId}
  const [selectedMode, setSelectedMode] = useState<"SINGLE" | "SPREAD">(defaultMode);
  const [invalidationInput, setInvalidationInput] = useState(
    combinedVerdict?.invalidationUnderlyingPrice
      ? combinedVerdict.invalidationUnderlyingPrice.toFixed(2)
      : ""
  );
  const [copied, setCopied] = useState(false);

  const effectiveMaxRiskUsd =
    combinedVerdict && isTradeableAction(combinedVerdict.action)
      ? combinedVerdict.effectiveMaxRiskUsd
      : (config?.max_risk_per_trade_usd ?? 200);

  const meta = VERDICT_META[evaluation.verdict];
  const VerdictIcon = meta.Icon;

  const activeMidPrice =
    selectedMode === "SPREAD" && evaluation.verticalSpread
      ? evaluation.verticalSpread.netDebitPerShare
      : (evaluation.optimalContract?.limitOrderPrice ?? null);

  const activeLabel =
    selectedMode === "SPREAD" && evaluation.verticalSpread
      ? `${evaluation.verticalSpread.longLeg.strike}/${evaluation.verticalSpread.shortLeg.strike} ${evaluation.direction === "BULLISH" ? "CALL SPREAD" : "PUT SPREAD"}`
      : evaluation.optimalContract
        ? `${evaluation.optimalContract.strike} ${evaluation.optimalContract.optionType}`
        : "Sin contrato";

  const copyLimitPrice = async () => {
    if (activeMidPrice === null) return;
    try {
      await navigator.clipboard.writeText(activeMidPrice.toFixed(2));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard blocked */
    }
  };

  const invalidationNum = parseLocaleNumber(invalidationInput);
  const ibkrTicket = buildIbkrOrderTicket({
    chain,
    evaluation,
    selectedMode,
    invalidationPrice: invalidationNum,
    maxRiskUsd: effectiveMaxRiskUsd,
    sizingMode: config?.sizing_mode ?? "stop_estimated",
    maxContractsHardLimit: config?.max_contracts_hard_limit ?? 10,
  });
  const comparison = previousAnalysis
    ? compareChainSnapshots(
        { chain: previousAnalysis.chain, evaluation: previousAnalysis.evaluation },
        { chain, evaluation }
      )
    : null;

  return (
    <div className="space-y-4">
      {comparison && onSwapToPrevious && onClearComparison && (
        <SecondCaptureComparisonBar
          comparison={comparison}
          onSwapToPrevious={onSwapToPrevious}
          onClearComparison={onClearComparison}
        />
      )}

      {/* 0) Combined Verdict (Chart x Chain x Risk — Cardona Gate) */}
      {combinedVerdict && <CombinedVerdictBanner combined={combinedVerdict} />}

      {/* 1) Verdict Hero + Key Numbers above the fold */}
      <div className={`rounded-2xl border p-4 sm:p-5 ${meta.border} ${meta.bg}`}>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2.5 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold tracking-wide ${meta.badge}`}
              >
                <VerdictIcon size={14} />
                {meta.label}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-raised/80 px-2.5 py-0.5 text-[11px] font-mono text-subtle">
                <Sparkles size={11} />
                {visionMeta.modelUsed}
                {visionMeta.usedFallbackModel ? " (fallback)" : ""}
              </span>
            </div>

            <ul className="space-y-1.5">
              {evaluation.reasons.map((r) => (
                <li key={r.code} className="text-xs sm:text-sm text-ink leading-snug">
                  <strong className="font-semibold">{r.title}:</strong>{" "}
                  <span className="text-muted">{r.detail}</span>
                </li>
              ))}
            </ul>

            {evaluation.executionWarnings.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {evaluation.executionWarnings.map((w) => (
                  <span
                    key={w.code}
                    title={w.detail}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-warning-line bg-warning-soft px-2.5 py-1 text-[11px] font-medium text-warning"
                  >
                    <AlertTriangle size={12} />
                    {w.title}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* High-contrast Limit Mid Price Badge with 1-click Copy */}
          {activeMidPrice !== null && (
            <div className="shrink-0 rounded-2xl border border-line bg-surface-raised px-5 py-3.5 text-center shadow-sm min-w-[210px]">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-subtle">
                Orden Límite (Mid exacto)
              </p>
              <p className="mt-0.5 font-mono text-3xl font-bold tracking-tight text-ink tabular-nums">
                ${activeMidPrice.toFixed(2)}
              </p>
              <p className="text-[11px] font-mono font-medium text-muted">{activeLabel}</p>
              <button
                type="button"
                onClick={() => void copyLimitPrice()}
                className="mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-line bg-surface-soft px-3 py-1.5 text-xs font-semibold text-ink hover:border-primary transition"
              >
                {copied ? (
                  <>
                    <Check size={13} className="text-success" />
                    ¡Copiado ${activeMidPrice.toFixed(2)}!
                  </>
                ) : (
                  <>
                    <Copy size={13} />
                    Copiar Mid (no usar Ask)
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Extracted Market Key Numbers Strip */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <HeaderMetric
          label={chain.symbol}
          value={`$${chain.underlyingPrice.toFixed(2)}`}
          sub="Precio actual"
          emphasis
        />
        <HeaderMetric
          label="VWAP"
          value={chain.vwap !== null ? `$${chain.vwap.toFixed(2)}` : "—"}
          sub={
            evaluation.vwapDistancePct !== null
              ? `${evaluation.vwapDistancePct >= 0 ? "+" : ""}${evaluation.vwapDistancePct.toFixed(2)}% vs Spot`
              : "No visible"
          }
        />
        <HeaderMetric
          label="Vencimiento"
          value={`${chain.dteDays} DTE`}
          sub={chain.expirationLabel || chain.expirationDate || "—"}
        />
        <HeaderMetric
          label="VI General"
          value={chain.ivGeneralPct !== null ? `${chain.ivGeneralPct.toFixed(1)}%` : "—"}
          sub="Último VI"
        />
        <HeaderMetric
          label="VI Serie"
          value={chain.ivSeriesPct !== null ? `${chain.ivSeriesPct.toFixed(1)}%` : "—"}
          sub="Venc. activo"
        />
        <HeaderMetric
          label="Percentil VI 52S"
          value={chain.ivPercentile52w !== null ? `${chain.ivPercentile52w.toFixed(0)}%` : "—"}
          sub={chain.ivRank52w !== null ? `IV Rank ${chain.ivRank52w.toFixed(0)}` : "52 semanas"}
        />
      </div>

      {/* 2) Invalidation Stop & Mandatory Discipline Gate (drives ticket + chart below) */}
      <DisciplineGatePanel
        analysisId={analysis.analysisId}
        symbol={chain.symbol}
        direction={evaluation.direction}
        verdict={evaluation.verdict}
        combinedVerdict={combinedVerdict}
        underlyingPrice={chain.underlyingPrice}
        optimal={evaluation.optimalContract}
        spread={evaluation.verticalSpread}
        selectedMode={selectedMode}
        config={config}
        circuitBreaker={circuitBreaker}
        panicBlocked={panicBlocked}
        invalidationInput={invalidationInput}
        onInvalidationInputChange={setInvalidationInput}
        submitting={submitting}
        onSaveTicket={onSaveTicket}
        onOpenTrade={onOpenTrade}
        onDiscardTrade={onDiscardTrade}
      />

      {/* 3) Action Recommendation + Copy-Ready IBKR Ticket */}
      <ActionRecommendationCard
        chain={chain}
        evaluation={evaluation}
        selectedMode={selectedMode}
        onSelectSpread={() => setSelectedMode("SPREAD")}
        onRequestSecondCapture={onRequestSecondCapture}
      />

      {ibkrTicket && <IbkrTicketGuideCard ticket={ibkrTicket} />}

      {/* 4) Responsive SVG Payoff Return (%) Curves */}
      {evaluation.optimalContract && (
        <PayoffCurveChart
          symbol={chain.symbol}
          direction={evaluation.direction}
          underlyingPrice={chain.underlyingPrice}
          single={evaluation.optimalContract}
          spread={evaluation.verticalSpread}
          invalidationPrice={invalidationNum}
          selectedMode={selectedMode}
        />
      )}

      {/* 5) Collapsible Advanced Analysis: Greeks, Vertical Spread Comparison & Extracted Chain */}
      <details className="group rounded-2xl border border-line bg-surface-raised/85">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-2xl px-4 py-3.5 text-xs sm:text-sm font-semibold text-ink hover:bg-hover transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary [&::-webkit-details-marker]:hidden">
          <span>Análisis avanzado (Greeks, spreads y cadena)</span>
          <ChevronDown
            size={16}
            aria-hidden="true"
            className="shrink-0 text-subtle transition-transform duration-200 group-open:rotate-180"
          />
        </summary>
        <div className="space-y-4 border-t border-line p-4">
          {evaluation.optimalContract && (
            <GreeksImpactVisual
              contract={evaluation.optimalContract}
              direction={evaluation.direction}
              underlyingPrice={chain.underlyingPrice}
              invalidationPrice={invalidationNum}
              expected1dMovePct={evaluation.expected1dMovePct}
            />
          )}

          {evaluation.optimalContract && (
            <VerticalSpreadComparison
              verdict={evaluation.verdict}
              single={evaluation.optimalContract}
              spread={evaluation.verticalSpread}
              unavailableReason={evaluation.verticalSpreadUnavailableReason}
              selectedMode={selectedMode}
              onSelectMode={setSelectedMode}
            />
          )}

          <ExtractedChainTable
            calls={evaluation.allCalls}
            puts={evaluation.allPuts}
            optimal={evaluation.optimalContract}
            spread={evaluation.verticalSpread}
          />
        </div>
      </details>
    </div>
  );
}

function CombinedVerdictBanner({ combined }: { combined: CombinedVerdict }) {
  const style = COMBINED_STYLE[combined.action];
  const setupLabel = combined.setupId ? SETUP_LABELS[combined.setupId] : null;
  return (
    <div className={`rounded-2xl border p-4 space-y-2.5 ${style.border} ${style.bg}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold tracking-wide ${style.badge}`}
          >
            {style.label}
          </span>
          {setupLabel && (
            <span className="rounded-full border border-line bg-surface-raised px-2.5 py-0.5 text-[11px] font-semibold text-ink">
              {setupLabel} · Grado {combined.setupGrade}
            </span>
          )}
        </div>
        {isTradeableAction(combined.action) && (
          <span className="rounded-lg border border-line bg-surface-raised px-2.5 py-1 font-mono text-xs text-ink">
            Riesgo efectivo: <strong>${combined.effectiveMaxRiskUsd.toFixed(0)}</strong>
            {combined.riskMultiplier < 1 ? " (½ riesgo)" : ""}
          </span>
        )}
      </div>
      <p className="text-sm font-semibold text-ink">{combined.headline}</p>
      {combined.reasons.length > 0 && (
        <ul className="space-y-1">
          {combined.reasons.map((r, i) => (
            <li key={i} className="text-xs text-muted leading-snug">
              · {r}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function HeaderMetric({
  label,
  value,
  sub,
  emphasis = false,
}: {
  label: string;
  value: string;
  sub: string;
  emphasis?: boolean;
}) {
  return (
    <div className="rounded-xl border border-line bg-surface-raised/90 px-3 py-2.5">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-subtle">{label}</p>
      <p
        className={`mt-0.5 font-mono tabular-nums font-bold ${
          emphasis ? "text-base text-ink" : "text-sm text-ink"
        }`}
      >
        {value}
      </p>
      <p className="text-[11px] text-subtle truncate">{sub}</p>
    </div>
  );
}
