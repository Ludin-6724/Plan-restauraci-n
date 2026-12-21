"use client";

import { useMemo, useState } from "react";
import { Ban, BookmarkPlus, CheckCircle2, Lock, ShieldAlert } from "lucide-react";
import { computePositionSizing } from "../engine/position-sizing";
import { parseLocaleNumber } from "../engine/number-normalizer";
import type {
  CombinedVerdict,
  ComputedContractMetrics,
  TradeDirection,
  TrafficVerdict,
  VerticalSpreadSuggestion,
} from "../types";
import { isTradeableAction } from "../engine/combined-verdict";
import type { RiskConfigRecord } from "../services/trading-repository";
import type { CircuitBreakerStatus } from "../services/circuit-breaker";

interface DisciplineGatePanelProps {
  analysisId: string;
  symbol: string;
  direction: TradeDirection;
  verdict: TrafficVerdict;
  combinedVerdict?: CombinedVerdict | null;
  underlyingPrice: number;
  optimal: ComputedContractMetrics | null;
  spread: VerticalSpreadSuggestion | null;
  selectedMode: "SINGLE" | "SPREAD";
  config: RiskConfigRecord | null;
  circuitBreaker: CircuitBreakerStatus | null;
  panicBlocked: boolean;
  invalidationInput: string;
  onInvalidationInputChange: (v: string) => void;
  submitting: boolean;
  onSaveTicket: (payload: {
    analysisId: string;
    action: "PLAN";
    useVerticalSpread: boolean;
    invalidationUnderlyingPrice?: number;
    thesisNotes?: string;
    emotionScore?: number | null;
    createFillReminder: boolean;
  }) => Promise<unknown>;
  onOpenTrade: (payload: {
    analysisId: string;
    action: "OPEN";
    useVerticalSpread: boolean;
    invalidationUnderlyingPrice: number;
    contractsOpened: number;
    entryFillPrice?: number;
    thesisNotes?: string;
    emotionScore?: number | null;
  }) => Promise<unknown>;
  onDiscardTrade: (payload: {
    analysisId: string;
    action: "DISCARDED";
    useVerticalSpread: boolean;
    invalidationUnderlyingPrice?: number;
    discardReason: string;
    thesisNotes?: string;
    emotionScore?: number | null;
  }) => Promise<unknown>;
}

export function DisciplineGatePanel({
  analysisId,
  symbol,
  direction,
  verdict,
  combinedVerdict = null,
  underlyingPrice,
  optimal,
  spread,
  selectedMode,
  config,
  circuitBreaker,
  panicBlocked,
  invalidationInput,
  onInvalidationInputChange,
  submitting,
  onSaveTicket,
  onOpenTrade,
  onDiscardTrade,
}: DisciplineGatePanelProps) {
  const [contractsDraft, setContractsDraft] = useState("");
  const [fillPriceDraft, setFillPriceDraft] = useState("");
  const [thesisNotes, setThesisNotes] = useState("");
  const [discardReason, setDiscardReason] = useState("");
  const [emotion, setEmotion] = useState("6");

  const useSpread = selectedMode === "SPREAD" && spread !== null;
  const entryMid = useSpread ? spread!.netDebitPerShare : (optimal?.limitOrderPrice ?? 0);
  const netDelta = useSpread ? spread!.netDelta : (optimal?.delta ?? 0);
  const netGamma = useSpread ? (spread!.netGamma ?? 0) : (optimal?.gamma ?? 0);
  const slippageBuf = useSpread ? spread!.combinedSpreadAbs : (optimal?.spreadAbs ?? 0);

  const parsedInvalidation = parseLocaleNumber(invalidationInput);
  const maxRiskUsd =
    combinedVerdict && isTradeableAction(combinedVerdict.action)
      ? combinedVerdict.effectiveMaxRiskUsd
      : (config?.max_risk_per_trade_usd ?? 200);

  const sizing = useMemo(() => {
    if (!parsedInvalidation || entryMid <= 0) return null;
    return computePositionSizing({
      direction,
      underlyingPrice,
      invalidationUnderlyingPrice: parsedInvalidation,
      entryMidPrice: entryMid,
      netDelta,
      netGamma,
      spreadSlippageBuffer: slippageBuf,
      maxRiskUsd,
      sizingMode: config?.sizing_mode ?? "stop_estimated",
      maxContractsHardLimit: config?.max_contracts_hard_limit ?? 10,
    });
  }, [
    parsedInvalidation,
    entryMid,
    direction,
    underlyingPrice,
    netDelta,
    netGamma,
    slippageBuf,
    maxRiskUsd,
    config?.sizing_mode,
    config?.max_contracts_hard_limit,
  ]);

  const recommended = sizing?.valid ? sizing.recommendedContracts : 0;
  const parsedContracts = Number(contractsDraft);
  const effectiveContracts =
    contractsDraft.trim() && Number.isInteger(parsedContracts) && parsedContracts >= 1
      ? Math.min(recommended, parsedContracts)
      : recommended;

  const isCoolOff = Boolean(circuitBreaker?.isCoolOffActive);
  const isRed = verdict === "RED";
  const combinedBlockedReason = !combinedVerdict
    ? "Primero analiza el gráfico (Paso 1) para validar una señal del método Cardona."
    : !isTradeableAction(combinedVerdict.action)
      ? `${combinedVerdict.headline} ${combinedVerdict.reasons[0] ?? ""}`.trim()
      : combinedVerdict.requireSpread && !useSpread
        ? "Esta señal exige Spread Vertical: cambia a Spread para desbloquear."
        : null;

  const openDisabledReason = isCoolOff
    ? "Circuit Breaker activo (COOL-OFF 24h): solo modo estudio y descarte."
    : panicBlocked
      ? "Bloqueo emocional activo por episodio de pánico alto hoy."
      : combinedBlockedReason
        ? combinedBlockedReason
        : isRed && !useSpread
          ? "Semáforo ROJO: prohibido abrir compra simple."
          : !parsedInvalidation
            ? "Ingresa el precio técnico de invalidación sobre el activo subyacente."
            : !sizing?.valid
              ? sizing?.validationError || "Invalidación o riesgo fuera de parámetros."
              : null;

  const canPlan =
    combinedBlockedReason === null &&
    (!isRed || useSpread) &&
    Boolean(optimal || useSpread) &&
    !submitting;
  const canOpen = openDisabledReason === null && effectiveContracts >= 1 && !submitting;

  return (
    <div className="rounded-2xl border border-line bg-surface-raised p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {canOpen ? (
            <CheckCircle2 size={16} className="text-success" />
          ) : (
            <Lock size={16} className="text-subtle" />
          )}
          <h3 className="text-xs font-semibold uppercase tracking-wider text-ink">
            Compuerta de disciplina obligatoria
          </h3>
        </div>
        <span className="font-mono text-[11px] text-subtle">
          Riesgo máx. por trade: <strong className="text-ink">${maxRiskUsd.toFixed(0)}</strong>
        </span>
      </div>

      {/* Mandatory Stop on Underlying + Live Position Sizing */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
        <label className="md:col-span-5 block space-y-1">
          <span className="text-xs font-medium text-ink">
            Precio de invalidación en {symbol} *
          </span>
          <input
            type="text"
            inputMode="decimal"
            value={invalidationInput}
            onChange={(e) => onInvalidationInputChange(e.target.value)}
            placeholder={
              direction === "BULLISH"
                ? `Ej. ${(underlyingPrice * 0.992).toFixed(2)} (debajo de $${underlyingPrice.toFixed(2)})`
                : `Ej. ${(underlyingPrice * 1.008).toFixed(2)} (encima de $${underlyingPrice.toFixed(2)})`
            }
            className="input-field font-mono tabular-nums"
          />
          <span className="block text-[10px] text-subtle">
            Stop gestionado sobre la acción/ETF, nunca a ciegas sobre la prima.
          </span>
        </label>

        {/* Live Sizing Readout */}
        <div className="md:col-span-7 rounded-xl border border-line bg-surface-soft/45 p-3 flex flex-col justify-center">
          {sizing && sizing.valid ? (
            <div className="grid grid-cols-3 gap-2 text-center">
              <div>
                <p className="text-[10px] uppercase text-subtle">Máx. contratos</p>
                <p className="font-mono text-xl font-bold text-success">
                  {sizing.recommendedContracts}
                </p>
              </div>
              <div>
                <p className="text-[10px] uppercase text-subtle">Riesgo / contrato</p>
                <p className="font-mono text-sm font-semibold text-ink">
                  ~${sizing.estimatedRiskPerContractUsd.toFixed(0)}
                </p>
                <p className="text-[10px] font-mono text-subtle">
                  Dist. {sizing.underlyingDistancePct.toFixed(2)}%
                </p>
              </div>
              <div>
                <p className="text-[10px] uppercase text-subtle">Parcial +40/+50%</p>
                <p className="font-mono text-xs font-semibold text-ink">
                  ${sizing.partialTargetPrice40.toFixed(2)} – ${sizing.partialTargetPrice50.toFixed(2)}
                </p>
                <p className="text-[10px] text-subtle">Cerrar 50%</p>
              </div>
            </div>
          ) : (
            <div className="flex items-start gap-2 text-xs text-muted">
              <ShieldAlert size={15} className="mt-0.5 shrink-0 text-warning" />
              <span>
                {sizing?.validationError ||
                  `Define el nivel técnico de ${symbol} donde tu tesis muere para calcular contratos máximos permitidos.`}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Optional Execution Details (compact row) */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
        <label className="block space-y-1">
          <span className="text-[11px] text-subtle">Contratos (1–{Math.max(1, recommended)})</span>
          <input
            type="number"
            min={1}
            max={Math.max(1, recommended)}
            value={contractsDraft}
            onChange={(e) => setContractsDraft(e.target.value)}
            placeholder={recommended > 0 ? String(recommended) : "—"}
            disabled={recommended < 1}
            className="input-field !py-1.5 text-xs font-mono"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-[11px] text-subtle">Fill Límite (opc.)</span>
          <input
            type="text"
            inputMode="decimal"
            value={fillPriceDraft}
            onChange={(e) => setFillPriceDraft(e.target.value)}
            placeholder={`$${entryMid.toFixed(2)}`}
            className="input-field !py-1.5 text-xs font-mono"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-[11px] text-subtle">Calma / Emoción (1–10)</span>
          <input
            type="number"
            min={1}
            max={10}
            value={emotion}
            onChange={(e) => setEmotion(e.target.value)}
            className="input-field !py-1.5 text-xs font-mono"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-[11px] text-subtle">Nota breve / Razón descarte</span>
          <input
            type="text"
            value={isRed || isCoolOff || Boolean(combinedBlockedReason) ? discardReason : thesisNotes}
            onChange={(e) =>
              isRed || isCoolOff || Boolean(combinedBlockedReason)
                ? setDiscardReason(e.target.value)
                : setThesisNotes(e.target.value)
            }
            placeholder={
              combinedBlockedReason || isRed
                ? "Ej. Sin señal en gráfico / DTE < 15 / spread caro"
                : "Ej. Hanger en techo con volumen"
            }
            className="input-field !py-1.5 text-xs"
          />
        </label>
      </div>

      {/* Action Buttons */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
        <p className="text-[11px] text-subtle max-w-md">
          {openDisabledReason ? (
            <span className="text-warning">{openDisabledReason}</span>
          ) : (
            <span>
              Listo: {effectiveContracts} cts · Riesgo est. ~$
              {((sizing?.estimatedRiskPerContractUsd ?? 0) * effectiveContracts).toFixed(0)} · Se
              programarán 3 alertas automáticas.
            </span>
          )}
        </p>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={submitting || !optimal}
            onClick={() =>
              void onDiscardTrade({
                analysisId,
                action: "DISCARDED",
                useVerticalSpread: useSpread,
                invalidationUnderlyingPrice: parsedInvalidation ?? undefined,
                discardReason:
                  discardReason.trim() ||
                  (isRed
                    ? "Bloqueado por filtro ROJO"
                    : isCoolOff
                      ? "Modo estudio durante COOL-OFF 24h"
                      : "Descartado conscientemente por disciplina"),
                thesisNotes: thesisNotes.trim() || undefined,
                emotionScore: Number(emotion) || null,
              })
            }
            className="btn-secondary !py-2.5 !px-3.5 text-xs font-semibold"
          >
            <Ban size={14} />
            DESCARTADO POR FILTRO
          </button>

          <button
            type="button"
            disabled={!canPlan}
            onClick={() =>
              void onSaveTicket({
                analysisId,
                action: "PLAN",
                useVerticalSpread: useSpread,
                invalidationUnderlyingPrice: parsedInvalidation ?? undefined,
                thesisNotes: thesisNotes.trim() || undefined,
                emotionScore: Number(emotion) || null,
                createFillReminder: true,
              })
            }
            className="btn-secondary !py-2.5 !px-3.5 text-xs font-semibold border-warning-line"
          >
            <BookmarkPlus size={14} />
            GUARDAR TICKET
          </button>

          <button
            type="button"
            disabled={!canOpen}
            onClick={() => {
              if (!canOpen || !parsedInvalidation) return;
              const fillNum = parseLocaleNumber(fillPriceDraft);
              void onOpenTrade({
                analysisId,
                action: "OPEN",
                useVerticalSpread: useSpread,
                invalidationUnderlyingPrice: parsedInvalidation,
                contractsOpened: effectiveContracts,
                entryFillPrice: fillNum && fillNum > 0 ? fillNum : undefined,
                thesisNotes: thesisNotes.trim() || undefined,
                emotionScore: Number(emotion) || null,
              });
            }}
            className="btn-primary !py-2.5 !px-4 text-xs font-semibold"
          >
            {canOpen ? <CheckCircle2 size={14} /> : <Lock size={14} />}
            ABRÍ EL TRADE {useSpread ? "(SPREAD)" : ""}
          </button>
        </div>
      </div>
    </div>
  );
}
