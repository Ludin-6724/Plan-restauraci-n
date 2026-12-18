import type { PositionSizingInput, PositionSizingResult } from "../types";
import { roundTo, roundToTick } from "./number-normalizer";

function invalidSizing(
  message: string,
  entryMidPrice: number,
  partial?: Partial<PositionSizingResult>
): PositionSizingResult {
  return {
    valid: false,
    validationError: message,
    underlyingDistanceAbs: partial?.underlyingDistanceAbs ?? 0,
    underlyingDistancePct: partial?.underlyingDistancePct ?? 0,
    estimatedRiskPerContractUsd: partial?.estimatedRiskPerContractUsd ?? 0,
    maxLossPerContractUsd: roundTo(Math.max(0, entryMidPrice) * 100, 2),
    recommendedContracts: 0,
    totalEstimatedRiskUsd: 0,
    totalCapitalAtRiskUsd: 0,
    partialTargetPrice40: roundToTick(Math.max(0, entryMidPrice) * 1.4, 0.01),
    partialTargetPrice50: roundToTick(Math.max(0, entryMidPrice) * 1.5, 0.01),
  };
}

/**
 * Computes disciplined position sizing anchored strictly to `invalidationUnderlyingPrice`
 * (stop managed on the underlying stock/ETF, never blindly on option premium percentage).
 *
 * Includes anti-overleverage guardrails so cheap OTM contracts cannot produce oversized lots
 * exposed to overnight gap ruin.
 */
export function computePositionSizing(input: PositionSizingInput): PositionSizingResult {
  const {
    direction,
    underlyingPrice,
    invalidationUnderlyingPrice,
    entryMidPrice,
    netDelta,
    netGamma,
    spreadSlippageBuffer,
    maxRiskUsd,
    sizingMode,
    maxContractsHardLimit,
  } = input;

  if (!Number.isFinite(entryMidPrice) || entryMidPrice <= 0) {
    return invalidSizing("El precio Mid de entrada debe ser mayor que cero.", 0);
  }
  if (!Number.isFinite(maxRiskUsd) || maxRiskUsd <= 0) {
    return invalidSizing("Configura un riesgo máximo por operación mayor a $0.", entryMidPrice);
  }
  if (!Number.isFinite(invalidationUnderlyingPrice) || invalidationUnderlyingPrice <= 0) {
    return invalidSizing(
      "Ingresa un precio técnico de invalidación válido del activo subyacente.",
      entryMidPrice
    );
  }

  if (direction === "BULLISH" && invalidationUnderlyingPrice >= underlyingPrice) {
    return invalidSizing(
      `En tesis ALCISTA, el precio de invalidación debe estar POR DEBAJO del precio actual ($${underlyingPrice.toFixed(2)}).`,
      entryMidPrice
    );
  }
  if (direction === "BEARISH" && invalidationUnderlyingPrice <= underlyingPrice) {
    return invalidSizing(
      `En tesis BAJISTA, el precio de invalidación debe estar POR ENCIMA del precio actual ($${underlyingPrice.toFixed(2)}).`,
      entryMidPrice
    );
  }

  const dS = invalidationUnderlyingPrice - underlyingPrice;
  const underlyingDistanceAbs = roundTo(Math.abs(dS), 4);
  const underlyingDistancePct = roundTo((underlyingDistanceAbs / underlyingPrice) * 100, 3);
  const maxLossPerContractUsd = roundTo(entryMidPrice * 100, 2);

  // Conservative 2nd-order Delta/Gamma loss estimate at invalidation + slippage buffer
  const linearLoss = Math.abs(netDelta * dS);
  const gammaCushion = 0.5 * Math.max(0, netGamma) * dS * dS;
  const adverseMoveLossPerShare = Math.max(linearLoss * 0.85, linearLoss - gammaCushion);
  const rawEstimatedRiskUsd = (adverseMoveLossPerShare + Math.max(0, spreadSlippageBuffer)) * 100;

  // Floor at 25% of premium to prevent reckless lot counts on ultra-tight stops or cheap OTM contracts
  const estimatedRiskPerContractUsd = roundTo(
    Math.min(maxLossPerContractUsd, Math.max(rawEstimatedRiskUsd, maxLossPerContractUsd * 0.25)),
    2
  );

  const byStop = Math.floor(maxRiskUsd / estimatedRiskPerContractUsd);
  // Overnight gap cap: total capital deployed cannot exceed 2.5x maxRiskUsd
  const byOvernightCap = Math.floor((maxRiskUsd * 2.5) / maxLossPerContractUsd);
  const byFullPremium = Math.floor(maxRiskUsd / maxLossPerContractUsd);

  const rawRecommended =
    sizingMode === "full_premium" ? byFullPremium : Math.min(byStop, byOvernightCap);
  const recommendedContracts = Math.max(0, Math.min(maxContractsHardLimit, rawRecommended));

  if (recommendedContracts < 1) {
    return invalidSizing(
      `1 contrato arriesga ~$${estimatedRiskPerContractUsd.toFixed(2)} (prima total $${maxLossPerContractUsd.toFixed(2)}), superando tu límite de riesgo ($${maxRiskUsd.toFixed(2)}). Cambia a Vertical Spread o descarta la operación.`,
      entryMidPrice,
      {
        underlyingDistanceAbs,
        underlyingDistancePct,
        estimatedRiskPerContractUsd,
      }
    );
  }

  return {
    valid: true,
    validationError: null,
    underlyingDistanceAbs,
    underlyingDistancePct,
    estimatedRiskPerContractUsd,
    maxLossPerContractUsd,
    recommendedContracts,
    totalEstimatedRiskUsd: roundTo(recommendedContracts * estimatedRiskPerContractUsd, 2),
    totalCapitalAtRiskUsd: roundTo(recommendedContracts * maxLossPerContractUsd, 2),
    partialTargetPrice40: roundToTick(entryMidPrice * 1.4, 0.01),
    partialTargetPrice50: roundToTick(entryMidPrice * 1.5, 0.01),
  };
}
