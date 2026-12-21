"use client";

import { useState } from "react";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  CircleHelp,
  Compass,
  OctagonAlert,
  ShieldAlert,
  Target,
  TrendingDown,
  TrendingUp,
  XCircle,
} from "lucide-react";
import type {
  ChartSetupAnalysis,
  ChartSlot,
  MarketBias,
  SetupCondition,
  SetupEvaluation,
  SetupGrade,
  TradeDirection,
} from "../types";

interface SetupVerdictCardProps {
  analysis: ChartSetupAnalysis;
}

const GRADE_STYLE: Record<SetupGrade, { badge: string; border: string; bg: string; label: string }> =
  {
    A: {
      badge: "bg-success-solid text-on-solid",
      border: "border-success-line",
      bg: "bg-success-soft",
      label: "GRADO A · SEÑAL COMPLETA",
    },
    B: {
      badge: "bg-warning-solid text-on-solid",
      border: "border-warning-line",
      bg: "bg-warning-soft",
      label: "GRADO B · CONFLUENCIA PARCIAL (½ RIESGO / SPREAD)",
    },
    C: {
      badge: "bg-surface-soft text-muted border border-line",
      border: "border-line",
      bg: "bg-surface-raised",
      label: "GRADO C · DÉBIL (NO OPERAR)",
    },
    NO_SETUP: {
      badge: "bg-danger-solid text-on-solid",
      border: "border-danger-line",
      bg: "bg-danger-soft",
      label: "SIN SEÑAL VÁLIDA · NO OPERAR",
    },
  };

const SLOT_LABELS: Record<ChartSlot, string> = {
  SIGNAL: "Señal (1H)",
  CONTEXT: "Contexto (Diario)",
  MARKET: "Mercado (SPY)",
};

const BIAS_META: Record<MarketBias, { label: string; pill: string }> = {
  BEARISH: {
    label: "TENDENCIA BAJISTA · PRIORIZAR PUTS",
    pill: "border-danger-line bg-danger-soft text-danger-text",
  },
  BULLISH: {
    label: "TENDENCIA ALCISTA · PRIORIZAR CALLS",
    pill: "border-success-line bg-success-soft text-success",
  },
  MIXED: {
    label: "TENDENCIA MIXTA · ESPERAR DEFINICIÓN",
    pill: "border-warning-line bg-warning-soft text-warning",
  },
};

export function SetupVerdictCard({ analysis }: SetupVerdictCardProps) {
  const best = analysis.best;
  const diagnosis = analysis.trendDiagnosis ?? null;
  const bestPut = analysis.evaluations.find((e) => e.direction === "BEARISH") ?? null;
  const bestCall = analysis.evaluations.find((e) => e.direction === "BULLISH") ?? null;

  const defaultSide: TradeDirection =
    best?.direction ?? (diagnosis?.overallBias === "BULLISH" ? "BULLISH" : "BEARISH");
  const [inspectSide, setInspectSide] = useState<TradeDirection>(defaultSide);

  const inspectedCandidate =
    inspectSide === "BEARISH"
      ? (bestPut ?? analysis.evaluations[0] ?? null)
      : (bestCall ?? analysis.evaluations[0] ?? null);

  const grade: SetupGrade = best?.grade ?? "NO_SETUP";
  const style = GRADE_STYLE[grade];

  return (
    <section className={`rounded-2xl border p-4 sm:p-5 space-y-4 ${style.border} ${style.bg}`}>
      {/* Header row */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold tracking-wide ${style.badge}`}
            >
              {grade === "A" ? (
                <CheckCircle2 size={13} />
              ) : grade === "B" ? (
                <AlertTriangle size={13} />
              ) : (
                <OctagonAlert size={13} />
              )}
              {style.label}
            </span>
            {best && (
              <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-raised px-2.5 py-0.5 font-mono text-xs font-semibold text-ink">
                {best.direction === "BEARISH" ? (
                  <ArrowDownRight size={13} className="text-danger-text" />
                ) : (
                  <ArrowUpRight size={13} className="text-success" />
                )}
                {best.direction === "BEARISH" ? "PUT" : "CALL"} · {Math.round(best.score * 100)}%
              </span>
            )}
            <MarketFilterBadge analysis={analysis} />
          </div>

          <h3 className="text-base sm:text-lg font-semibold text-ink">
            {best
              ? `${analysis.symbol} · ${best.label}`
              : `${analysis.symbol || "Gráfico"} · Sin entrada alineada todavía (ni en Put ni en Call)`}
          </h3>
        </div>

        {/* Next concrete instruction for Step 2 (chain capture) */}
        {best && (best.grade === "A" || best.grade === "B") && (
          <div className="rounded-xl border border-line bg-surface-raised px-3.5 py-2.5 text-xs space-y-0.5 max-w-xs">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-subtle">
              Siguiente paso · Tabla de opciones
            </p>
            <p className="font-semibold text-ink">
              Captura {analysis.symbol} ({best.direction === "BEARISH" ? "PUT" : "CALL"}) en{" "}
              <span className="font-mono text-primary-bright">
                {best.dteRange[0]}–{best.dteRange[1]} DTE
              </span>
            </p>
            <p className="text-[11px] text-muted">
              Reloj de la señal: {best.expectedMove} · mínimo 15 DTE.
            </p>
          </div>
        )}
      </div>

      {/* 3-Chart Trend Diagnosis + PUT vs CALL Breakdown */}
      {diagnosis && (
        <div className="rounded-xl border border-line bg-surface-raised p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-ink">
              <Compass size={14} className="text-primary-bright" />
              <span>Diagnóstico de tendencia (tus {diagnosis.perChart.length} capturas)</span>
            </div>
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                BIAS_META[diagnosis.overallBias].pill
              }`}
            >
              {diagnosis.overallBias === "BEARISH" ? (
                <TrendingDown size={12} />
              ) : diagnosis.overallBias === "BULLISH" ? (
                <TrendingUp size={12} />
              ) : null}
              {BIAS_META[diagnosis.overallBias].label}
            </span>
          </div>

          <p className="text-xs sm:text-sm font-medium text-ink">{diagnosis.headline}</p>

          {/* Per-chart readings */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {diagnosis.perChart.map((item) => (
              <div
                key={item.slot}
                className="rounded-lg border border-line bg-surface-soft/45 px-2.5 py-2 space-y-0.5"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-subtle">
                    {SLOT_LABELS[item.slot]} · {item.symbol} {item.timeframe}
                  </span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      item.bias === "BEARISH"
                        ? "bg-danger-soft text-danger-text"
                        : item.bias === "BULLISH"
                          ? "bg-success-soft text-success"
                          : "bg-surface-raised text-subtle"
                    }`}
                  >
                    {item.bias === "BEARISH"
                      ? "Bajista"
                      : item.bias === "BULLISH"
                        ? "Alcista"
                        : "Mixto"}
                  </span>
                </div>
                <p className="text-[11px] text-muted leading-snug">{item.summary}</p>
              </div>
            ))}
          </div>

          {/* Explicit PUT vs CALL verdict */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="rounded-lg border border-danger-line/50 bg-danger-soft/35 p-2.5 text-xs space-y-1">
              <p className="inline-flex items-center gap-1 font-bold text-danger-text">
                <ArrowDownRight size={13} />
                Evaluación para PUTS (Bajista)
              </p>
              <p className="text-ink leading-snug">{diagnosis.whyNotPut}</p>
            </div>
            <div className="rounded-lg border border-success-line/50 bg-success-soft/35 p-2.5 text-xs space-y-1">
              <p className="inline-flex items-center gap-1 font-bold text-success">
                <ArrowUpRight size={13} />
                Evaluación para CALLS (Alcista)
              </p>
              <p className="text-ink leading-snug">{diagnosis.whyNotCall}</p>
            </div>
          </div>

          {/* Actionable coaching tip */}
          <div className="rounded-lg border border-primary/30 bg-primary/8 px-3 py-2 text-xs text-ink">
            <strong className="font-semibold">Qué esperar:</strong>{" "}
            <span className="text-muted">{diagnosis.whatToWaitFor}</span>
          </div>
        </div>
      )}

      {/* Global blockers */}
      {analysis.globalBlockers.length > 0 && (
        <div className="rounded-xl border border-danger-line bg-surface-raised/90 p-3 space-y-1">
          <p className="inline-flex items-center gap-1.5 text-xs font-bold text-danger-text">
            <ShieldAlert size={14} />
            Bloqueo activo
          </p>
          {analysis.globalBlockers.map((b, i) => (
            <p key={i} className="text-xs text-ink">
              · {b}
            </p>
          ))}
        </div>
      )}

      {/* Global + setup warnings */}
      {(analysis.globalWarnings.length > 0 || (best && best.warnings.length > 0)) && (
        <div className="rounded-xl border border-warning-line bg-surface-raised/85 p-3 space-y-1">
          {[...analysis.globalWarnings, ...(best?.warnings ?? [])].map((w, i) => (
            <p key={i} className="text-xs text-ink flex items-start gap-1.5">
              <AlertTriangle size={13} className="mt-0.5 shrink-0 text-warning" />
              <span>{w}</span>
            </p>
          ))}
        </div>
      )}

      {/* Key levels + staged exit plan when a setup exists */}
      {best && (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
          <div className="lg:col-span-5 grid grid-cols-2 gap-2">
            <div className="rounded-xl border border-line bg-surface-raised p-3">
              <p className="text-[10px] uppercase tracking-wider text-subtle flex items-center gap-1">
                <Target size={11} />
                Objetivo técnico
              </p>
              <p className="mt-0.5 font-mono text-base font-bold text-ink tabular-nums">
                {best.targetUnderlyingPrice !== null
                  ? `$${best.targetUnderlyingPrice.toFixed(2)}`
                  : "PM40 / canal"}
              </p>
              <p className="text-[11px] text-subtle">Sobre el subyacente</p>
            </div>
            <div className="rounded-xl border border-line bg-surface-raised p-3">
              <p className="text-[10px] uppercase tracking-wider text-subtle">
                Invalidación (stop)
              </p>
              <p className="mt-0.5 font-mono text-base font-bold text-danger-text tabular-nums">
                {best.invalidationUnderlyingPrice !== null
                  ? `$${best.invalidationUnderlyingPrice.toFixed(2)}`
                  : "Definir en vela"}
              </p>
              <p className="text-[11px] text-subtle">Se precarga en Compuerta</p>
            </div>
          </div>

          <div className="lg:col-span-7 rounded-xl border border-line bg-surface-raised p-3 space-y-1.5">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-subtle">
              Salida escalonada del método (ponderado {best.exitPlan.weightedReturnPct}% si cumplen los 3 trozos)
            </p>
            <div className="flex flex-wrap gap-1.5">
              {best.exitPlan.tranches.map((t, i) => (
                <span
                  key={i}
                  className="rounded-lg border border-line bg-surface-soft px-2.5 py-1 font-mono text-[11px] font-semibold text-ink"
                >
                  {t.sharePct}% al +{t.targetGainPct}%
                </span>
              ))}
            </div>
            <p className="text-[11px] text-muted">{best.exitPlan.candleExit}</p>
            <p className="text-[11px] text-subtle">{best.exitPlan.timeStop}</p>
          </div>
        </div>
      )}

      {/* Conditions breakdown with interactive PUT / CALL switcher */}
      {inspectedCandidate && (
        <div className="rounded-xl border border-line bg-surface-raised p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-subtle">
              Condiciones · {inspectedCandidate.label}
            </p>
            <div className="inline-flex rounded-lg border border-line bg-surface-soft/60 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setInspectSide("BEARISH")}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-semibold transition ${
                  inspectSide === "BEARISH"
                    ? "bg-danger-soft text-danger-text"
                    : "text-muted hover:text-ink"
                }`}
              >
                <ArrowDownRight size={12} />
                Ver mejor PUT
              </button>
              <button
                type="button"
                onClick={() => setInspectSide("BULLISH")}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-semibold transition ${
                  inspectSide === "BULLISH"
                    ? "bg-success-soft text-success"
                    : "text-muted hover:text-ink"
                }`}
              >
                <ArrowUpRight size={12} />
                Ver mejor CALL
              </button>
            </div>
          </div>
          <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {inspectedCandidate.conditions.map((c) => (
              <ConditionRow key={c.id} condition={c} />
            ))}
          </ul>
        </div>
      )}

      {/* All 6 Cardona signals accordion */}
      {analysis.evaluations.length > 1 && (
        <details className="group rounded-xl border border-line bg-surface-raised/85">
          <summary className="flex cursor-pointer list-none items-center justify-between px-3.5 py-2.5 text-xs font-semibold text-ink hover:bg-hover rounded-xl [&::-webkit-details-marker]:hidden">
            <span>Ver las {analysis.evaluations.length} señales de Cardona evaluadas (3 Puts y 3 Calls)</span>
            <ChevronDown
              size={14}
              aria-hidden="true"
              className="text-subtle transition-transform duration-200 group-open:rotate-180"
            />
          </summary>
          <div className="divide-y divide-line border-t border-line px-3.5 py-2">
            {analysis.evaluations.map((ev: SetupEvaluation) => {
              const reqUnmet = ev.conditions.filter(
                (c) => c.kind === "REQUIRED" && c.status !== "MET"
              );
              return (
                <div
                  key={ev.setupId}
                  className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                          ev.direction === "BEARISH"
                            ? "bg-danger-soft text-danger-text"
                            : "bg-success-soft text-success"
                        }`}
                      >
                        {ev.direction === "BEARISH" ? "PUT" : "CALL"}
                      </span>
                      <span className="font-semibold text-ink">{ev.label}</span>
                    </div>
                    {ev.blockers.length > 0 ? (
                      <p className="text-[11px] text-danger-text">{ev.blockers[0]}</p>
                    ) : reqUnmet.length > 0 ? (
                      <p className="text-[11px] text-subtle">
                        Falta: {reqUnmet.map((u) => u.label).join(" · ")}
                      </p>
                    ) : (
                      <p className="text-[11px] text-muted">
                        Confluencia {Math.round(ev.score * 100)}% · {ev.dteRange[0]}–{ev.dteRange[1]}{" "}
                        DTE
                      </p>
                    )}
                  </div>
                  <span className="rounded-full border border-line bg-surface-soft px-2 py-0.5 font-mono text-[11px] font-bold text-ink">
                    {ev.grade === "NO_SETUP" ? "—" : `Grado ${ev.grade}`}
                  </span>
                </div>
              );
            })}
          </div>
        </details>
      )}
    </section>
  );
}

function MarketFilterBadge({ analysis }: { analysis: ChartSetupAnalysis }) {
  const f = analysis.marketFilter;
  const tone =
    f.status === "BLOCKS_CALLS"
      ? "border-danger-line bg-danger-soft text-danger-text"
      : f.status === "SUPPORTS_CALLS"
        ? "border-success-line bg-success-soft text-success"
        : f.status === "SUPPORTS_PUTS"
          ? "border-danger-line bg-danger-soft text-danger-text"
          : "border-line bg-surface-raised text-subtle";
  const label =
    f.status === "BLOCKS_CALLS"
      ? "SPY bloquea Calls"
      : f.status === "SUPPORTS_CALLS"
        ? "SPY alcista (acompaña Calls)"
        : f.status === "SUPPORTS_PUTS"
          ? "SPY bajista (favorece Puts)"
          : f.status === "NOT_PROVIDED"
            ? "Sin filtro SPY"
            : "SPY neutral";
  return (
    <span
      title={f.detail}
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${tone}`}
    >
      {label}
    </span>
  );
}

function ConditionRow({ condition }: { condition: SetupCondition }) {
  const Icon =
    condition.status === "MET"
      ? CheckCircle2
      : condition.status === "UNMET"
        ? XCircle
        : CircleHelp;
  const iconTone =
    condition.status === "MET"
      ? "text-success"
      : condition.status === "UNMET"
        ? condition.kind === "REQUIRED"
          ? "text-danger-text"
          : "text-subtle"
        : "text-warning";

  return (
    <li className="flex items-start gap-2 rounded-lg border border-line/70 bg-surface-soft/35 px-2.5 py-1.5 text-xs">
      <Icon size={14} className={`mt-0.5 shrink-0 ${iconTone}`} />
      <div className="min-w-0 flex-1">
        <span className="text-ink leading-snug">{condition.label}</span>
        <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
          <span className="text-[10px] uppercase tracking-wider text-subtle">
            {condition.kind === "REQUIRED"
              ? "Obligatoria"
              : condition.kind === "CONFLUENCE"
                ? "Confluencia"
                : "Extra"}
          </span>
          {condition.detail && (
            <span className="font-mono text-[10px] text-muted">· {condition.detail}</span>
          )}
        </div>
      </div>
    </li>
  );
}
