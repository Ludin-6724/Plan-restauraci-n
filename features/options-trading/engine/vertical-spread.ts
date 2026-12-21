import type {
  ComputedContractMetrics,
  TradeDirection,
  VerticalSpreadSuggestion,
} from "../types";
import { roundTo } from "./number-normalizer";

export interface VerticalSpreadBuildResult {
  spread: VerticalSpreadSuggestion | null;
  unavailableReason: string | null;
}

/**
 * Deterministically pairs an ATM/near-ATM long leg with an OTM short leg
 * from the exact same extracted options chain JSON (never fabricates strikes).
 *
 * - BULLISH -> Bull Call Debit Spread (Buy lower-strike Call, Sell higher-strike Call)
 * - BEARISH -> Bear Put Debit Spread  (Buy higher-strike Put, Sell lower-strike Put)
 */
export function buildVerticalSpread(params: {
  direction: TradeDirection;
  longLeg: ComputedContractMetrics;
  sameSideContracts: ComputedContractMetrics[];
  /** When set, prefer short legs whose total debit (x100) fits this budget. */
  maxDebitUsd?: number | null;
}): VerticalSpreadBuildResult {
  const { direction, longLeg, sameSideContracts, maxDebitUsd = null } = params;

  const otmCandidates = sameSideContracts.filter((c) => {
    if (!c.isQuotable || c.midPrice <= 0) return false;
    return direction === "BULLISH" ? c.strike > longLeg.strike : c.strike < longLeg.strike;
  });

  if (otmCandidates.length === 0) {
    return {
      spread: null,
      unavailableReason:
        "No hay strikes OTM visibles en esta captura para vender la pierna corta. Amplía el rango de strikes en TWS y vuelve a capturar.",
    };
  }

  const viable = otmCandidates.filter((shortLeg) => {
    const width = Math.abs(shortLeg.strike - longLeg.strike);
    const netDebit = longLeg.midPrice - shortLeg.midPrice;
    return width > 0 && netDebit > 0.01 && width - netDebit > 0.01;
  });

  if (viable.length === 0) {
    return {
      spread: null,
      unavailableReason:
        "Los strikes OTM visibles no generan un débito neto positivo con ganancia máxima válida.",
    };
  }

  // Small-account budget: if any viable spread fits the max debit, restrict to those
  // (narrowest affordable widths first); otherwise keep the default sweet-spot logic.
  if (maxDebitUsd !== null && maxDebitUsd > 0) {
    const affordable = viable.filter(
      (c) => (longLeg.midPrice - c.midPrice) * 100 <= maxDebitUsd + 0.0001
    );
    if (affordable.length > 0) {
      const best = [...affordable].sort((a, b) => {
        const debitA = longLeg.midPrice - a.midPrice;
        const debitB = longLeg.midPrice - b.midPrice;
        const widthA = Math.abs(a.strike - longLeg.strike);
        const widthB = Math.abs(b.strike - longLeg.strike);
        // Highest reward/risk among affordable, then tighter quotes
        const rrA = (widthA - debitA) / debitA;
        const rrB = (widthB - debitB) / debitB;
        return rrB - rrA || a.spreadPct - b.spreadPct;
      })[0];
      return assembleSpread(direction, longLeg, best);
    }
  }

  // Prefer short leg in sweet-spot |Delta| 0.15-0.35 (target ~0.25) with tight spread
  const idealPool = viable.filter((c) => Math.abs(c.delta) >= 0.15 && Math.abs(c.delta) <= 0.35);
  const shortLeg = [...(idealPool.length > 0 ? idealPool : viable)].sort((a, b) => {
    const scoreA = Math.abs(Math.abs(a.delta) - 0.25) * 100 + a.spreadPct * 2;
    const scoreB = Math.abs(Math.abs(b.delta) - 0.25) * 100 + b.spreadPct * 2;
    return scoreA - scoreB;
  })[0];

  return assembleSpread(direction, longLeg, shortLeg);
}

function assembleSpread(
  direction: TradeDirection,
  longLeg: ComputedContractMetrics,
  shortLeg: ComputedContractMetrics
): VerticalSpreadBuildResult {
  const width = roundTo(Math.abs(shortLeg.strike - longLeg.strike), 4);
  const netDebitPerShare = roundTo(longLeg.midPrice - shortLeg.midPrice, 4);
  const maxProfitPerShare = roundTo(width - netDebitPerShare, 4);
  const netDelta = roundTo(longLeg.delta - shortLeg.delta, 5);
  const netTheta = roundTo(longLeg.theta - shortLeg.theta, 5);
  const netVega =
    longLeg.vega !== null && shortLeg.vega !== null
      ? roundTo(longLeg.vega - shortLeg.vega, 5)
      : null;
  const netGamma =
    longLeg.gamma !== null && shortLeg.gamma !== null
      ? roundTo(longLeg.gamma - shortLeg.gamma, 5)
      : null;

  const costReductionPct = roundTo((1 - netDebitPerShare / longLeg.midPrice) * 100, 1);
  const thetaReductionPct =
    Math.abs(longLeg.theta) > 0
      ? roundTo((1 - Math.abs(netTheta) / Math.abs(longLeg.theta)) * 100, 1)
      : 0;
  const vegaReductionPct =
    longLeg.vega !== null && Math.abs(longLeg.vega) > 0 && netVega !== null
      ? roundTo((1 - Math.abs(netVega) / Math.abs(longLeg.vega)) * 100, 1)
      : null;

  const narrowChainWarning =
    Math.abs(shortLeg.delta) > 0.38
      ? `Captura con ventana estrecha alrededor del ATM (pierna corta en |Delta| ${Math.abs(shortLeg.delta).toFixed(2)}). Haz zoom-out en TWS para evaluar una venta cerca de Delta 0.20–0.30 con mejor relación riesgo/beneficio.`
      : null;

  return {
    unavailableReason: null,
    spread: {
      strategyType: direction === "BULLISH" ? "BULL_CALL_SPREAD" : "BEAR_PUT_SPREAD",
      longLeg,
      shortLeg,
      width,
      netDebitPerShare,
      netDebitUsd: roundTo(netDebitPerShare * 100, 2),
      maxProfitPerShare,
      maxProfitUsd: roundTo(maxProfitPerShare * 100, 2),
      rewardToRiskRatio: roundTo(maxProfitPerShare / netDebitPerShare, 2),
      netDelta,
      netTheta,
      netVega,
      netGamma,
      combinedSpreadAbs: roundTo(longLeg.spreadAbs + shortLeg.spreadAbs, 4),
      breakevenPrice:
        direction === "BULLISH"
          ? roundTo(longLeg.strike + netDebitPerShare, 2)
          : roundTo(longLeg.strike - netDebitPerShare, 2),
      costReductionPct,
      thetaReductionPct,
      vegaReductionPct,
      narrowChainWarning,
    },
  };
}
