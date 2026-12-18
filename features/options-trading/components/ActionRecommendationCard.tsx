"use client";

import { ArrowRight, CheckCircle2, ClipboardPaste, Layers, Compass } from "lucide-react";
import type {
  NormalizedOptionsChain,
  QuantEvaluationResult,
} from "../types";
import { buildSecondCapturePrompt, type SecondCapturePrompt } from "../engine/ibkr-ticket";
import { ConceptTooltip } from "./ConceptTooltip";

interface ActionRecommendationCardProps {
  chain: NormalizedOptionsChain;
  evaluation: QuantEvaluationResult;
  selectedMode: "SINGLE" | "SPREAD";
  onSelectSpread: () => void;
  onRequestSecondCapture?: (prompt: SecondCapturePrompt) => void;
}

export function ActionRecommendationCard({
  chain,
  evaluation,
  selectedMode,
  onSelectSpread,
  onRequestSecondCapture,
}: ActionRecommendationCardProps) {
  const { verdict, optimalContract, verticalSpread, reasons, direction, horizon } = evaluation;
  const sideWord = direction === "BULLISH" ? "Call" : "Put";
  const reasonCodes = new Set(reasons.map((r) => r.code));
  const secondCapturePrompt = buildSecondCapturePrompt(chain, evaluation);

  // Build plain-Spanish guidance for the "Camino Simple (1 sola opción)" path
  const simplePathTips: string[] = [];
  if (
    reasonCodes.has("LOW_DTE_HIGH_IV") ||
    reasonCodes.has("DTE_INCOMPATIBLE_WITH_HORIZON") ||
    reasonCodes.has("DTE_BELOW_IDEAL") ||
    reasonCodes.has("SEVERE_THETA_DRAG") ||
    reasonCodes.has("SEVERE_THETA_BURN") ||
    reasonCodes.has("MODERATE_THETA_DRAG") ||
    reasonCodes.has("MODERATE_THETA_BURN")
  ) {
    simplePathTips.push(
      `Si solo quieres comprar 1 ${sideWord} simple sin complicarte, cambia en TWS a un vencimiento de 21 a 35 días (DTE) y vuelve a pegar la captura.`
    );
    if (horizon !== "INTRADAY" && chain.dteDays >= 4) {
      simplePathTips.push(
        "Si únicamente buscas un movimiento rápido para hoy mismo, cambia arriba el selector a Intradía y vuelve a analizar."
      );
    }
  }
  if (reasonCodes.has("HIGH_IV_CRUSH_RISK")) {
    simplePathTips.push(
      "La volatilidad está cara (riesgo de que la prima caiga aunque aciertes). Para 1 sola opción, sube a 30–45 DTE o espera a que la VI se enfríe."
    );
  }
  if (reasonCodes.has("ILLIQUID_SPREAD") || reasonCodes.has("MODERATE_SPREAD")) {
    simplePathTips.push(
      "El spread Bid/Ask está abierto. En TWS elige un strike redondo más líquido (ej. múltiplos de $5) o un vencimiento mensual estándar y entra siempre con orden Límite."
    );
  }
  if (reasonCodes.has("DELTA_OUT_OF_BAND") || reasonCodes.has("NO_QUOTABLE_CONTRACTS")) {
    simplePathTips.push(
      `Desplaza la tabla en TWS hasta centrar los strikes cerca del precio actual ($${chain.underlyingPrice.toFixed(2)}) para capturar contratos con Delta entre 0.40 y 0.70.`
    );
  }
  if (simplePathTips.length === 0) {
    simplePathTips.push(
      `Compra directa de 1 ${sideWord} con vencimiento saludable (14–35 DTE) y orden Límite exacta en el Mid.`
    );
  }

  const spreadMaxPct =
    verticalSpread && verticalSpread.netDebitPerShare > 0
      ? ((verticalSpread.width - verticalSpread.netDebitPerShare) /
          verticalSpread.netDebitPerShare) *
        100
      : null;

  return (
    <section className="rounded-2xl border border-line bg-surface-raised/90 p-4 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Compass size={16} className="text-primary-bright" />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-ink">
            Qué hacer en Interactive Brokers (en lenguaje simple)
          </h3>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 text-[11px] text-subtle">
          <span>Glosario rápido:</span>
          <ConceptTooltip concept="INTRADIA" />
          <span>·</span>
          <ConceptTooltip concept="SWING" />
          <span>·</span>
          <ConceptTooltip concept="VERTICAL_SPREAD" />
        </div>
      </div>

      {verdict === "GREEN" && optimalContract ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="rounded-xl border border-emerald-600/40 bg-emerald-600/[0.07] p-3.5 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 size={14} />
              Camino Simple (1 sola opción — Recomendado)
            </div>
            <p className="text-xs text-ink leading-relaxed">
              En TWS abre una orden de <strong>COMPRA</strong> sobre{" "}
              <strong className="font-mono">
                {chain.symbol} {optimalContract.strike} {optimalContract.optionType}
              </strong>{" "}
              ({chain.expirationLabel || `${chain.dteDays} DTE`}) como{" "}
              <strong>Orden Límite en ${optimalContract.limitOrderPrice.toFixed(2)}</strong>. Nunca
              compres a mercado ni al Ask (${optimalContract.ask.toFixed(2)}).
            </p>
            <p className="text-[11px] text-muted">
              Antes de enviar la orden, define abajo tu precio de invalidación en {chain.symbol} para
              saber exactamente cuántos contratos permite tu riesgo.
            </p>
          </div>

          <div className="rounded-xl border border-line bg-surface-soft/45 p-3.5 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-ink">
              <Layers size={14} className="text-amber-600 dark:text-amber-400" />
              Alternativa conservadora:{" "}
              <ConceptTooltip concept="VERTICAL_SPREAD">Vertical Spread</ConceptTooltip>
            </div>
            {verticalSpread ? (
              <>
                <p className="text-xs text-muted leading-relaxed">
                  Si prefieres arriesgar menos capital (<strong>${verticalSpread.netDebitUsd.toFixed(0)}</strong>{" "}
                  en vez de ${(optimalContract.midPrice * 100).toFixed(0)}), en TWS arma un{" "}
                  <strong>Combo Vertical</strong>: <strong>COMPRAR {verticalSpread.longLeg.strike}</strong>{" "}
                  + <strong>VENDER {verticalSpread.shortLeg.strike}</strong> con Límite neto en{" "}
                  <strong className="font-mono text-ink">
                    ${verticalSpread.netDebitPerShare.toFixed(2)}
                  </strong>{" "}
                  (techo de ganancia{" "}
                  <strong className="font-mono text-ink">
                    ${verticalSpread.maxProfitUsd.toFixed(0)}
                  </strong>
                  {spreadMaxPct !== null ? ` / +${spreadMaxPct.toFixed(0)}%` : ""}).
                </p>
                {selectedMode !== "SPREAD" && (
                  <button
                    type="button"
                    onClick={onSelectSpread}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary-bright hover:underline"
                  >
                    Cambiar compuerta a este Spread <ArrowRight size={12} />
                  </button>
                )}
              </>
            ) : (
              <p className="text-xs text-muted">
                No hace falta complicarte aquí: el contrato simple ya tiene buen equilibrio de
                tiempo y volatilidad.
              </p>
            )}
          </div>
        </div>
      ) : (
        /* AMBER or RED -> Always show two crisp paths */
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {/* Path 1: Simple single leg adjustment */}
          <div className="rounded-xl border border-line bg-surface-soft/50 p-3.5 space-y-2">
            <p className="text-xs font-bold text-ink">
              Camino 1 · Simple (1 sola opción, sin armar Spread)
            </p>
            <ul className="space-y-1.5 text-xs text-muted leading-relaxed list-disc pl-4">
              {simplePathTips.map((tip, idx) => (
                <li key={idx}>{tip}</li>
              ))}
            </ul>
            <p className="text-[11px] text-subtle">
              Horizonte actual:{" "}
              {horizon === "INTRADAY" ? (
                <ConceptTooltip concept="INTRADIA" />
              ) : horizon === "SWING" ? (
                <ConceptTooltip concept="SWING" />
              ) : (
                <strong className="text-ink">Corto (1–3 días)</strong>
              )}
              .
            </p>
            {secondCapturePrompt && onRequestSecondCapture && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => onRequestSecondCapture(secondCapturePrompt)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-primary/60 bg-primary/12 px-3 py-1.5 text-xs font-semibold text-ink hover:bg-primary/20 transition"
                >
                  <ClipboardPaste size={13} className="text-primary-bright" />
                  Pegar 2.ª captura ({secondCapturePrompt.targetDteLabel}) y comparar
                </button>
              </div>
            )}
          </div>

          {/* Path 2: Step-by-step Vertical Spread in TWS */}
          <div className="rounded-xl border border-amber-500/50 bg-amber-500/[0.07] p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-amber-900 dark:text-amber-300">
                Camino 2 · <ConceptTooltip concept="VERTICAL_SPREAD">Vertical Spread</ConceptTooltip>{" "}
                (2 patas en TWS)
              </p>
              {verticalSpread && selectedMode !== "SPREAD" && verdict !== "RED" && (
                <button
                  type="button"
                  onClick={onSelectSpread}
                  className="rounded-lg border border-amber-600/50 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-900 dark:text-amber-200 hover:bg-amber-500/25"
                >
                  Usar este Spread
                </button>
              )}
            </div>

            {verticalSpread ? (
              <ol className="space-y-1.5 text-xs text-ink list-decimal pl-4 leading-relaxed">
                <li>
                  <strong>COMPRAR</strong>{" "}
                  <span className="font-mono font-semibold">
                    {chain.symbol} {verticalSpread.longLeg.strike} {verticalSpread.longLeg.optionType}
                  </span>{" "}
                  (Mid ${verticalSpread.longLeg.midPrice.toFixed(2)}).
                </li>
                <li>
                  <strong>VENDER</strong>{" "}
                  <span className="font-mono font-semibold">
                    {chain.symbol} {verticalSpread.shortLeg.strike}{" "}
                    {verticalSpread.shortLeg.optionType}
                  </span>{" "}
                  (Mid ${verticalSpread.shortLeg.midPrice.toFixed(2)}) en el mismo vencimiento.
                </li>
                <li>
                  Enviar en TWS como <strong>Combo / Vertical</strong> con{" "}
                  <strong>Límite neto en ${verticalSpread.netDebitPerShare.toFixed(2)}</strong>{" "}
                  (${verticalSpread.netDebitUsd.toFixed(0)} de riesgo máximo). Techo de ganancia:{" "}
                  <strong>
                    ${verticalSpread.maxProfitUsd.toFixed(0)}
                    {spreadMaxPct !== null ? ` (+${spreadMaxPct.toFixed(0)}%)` : ""}
                  </strong>{" "}
                  si {chain.symbol} termina{" "}
                  {direction === "BULLISH" ? "por encima" : "por debajo"} de $
                  {verticalSpread.shortLeg.strike}.
                </li>
              </ol>
            ) : (
              <p className="text-xs text-muted leading-relaxed">
                En esta captura no se ven strikes más alejados del precio para vender la segunda
                pata. Haz zoom-out en TWS para mostrar strikes con Delta ~0.25 y vuelve a pegar la
                captura.
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
