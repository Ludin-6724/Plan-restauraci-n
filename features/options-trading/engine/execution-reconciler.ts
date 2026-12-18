import type {
  EntryGreeksSnapshot,
  ExtractedExecutionFill,
  FillReconciliationResult,
  ReconciliationWarning,
  SizingMode,
  TradeDirection,
} from "../types";
import { roundTo, roundToTick } from "./number-normalizer";
import { computePositionSizing } from "./position-sizing";

export interface ReconcileTradeContext {
  symbol: string;
  direction: TradeDirection;
  strategyType: "LONG_CALL" | "LONG_PUT" | "BULL_CALL_SPREAD" | "BEAR_PUT_SPREAD";
  longStrike: number;
  shortStrike: number | null;
  expirationDate: string | null;
  entryLimitMid: number;
  underlyingPriceAtEntry: number;
  invalidationUnderlyingPrice: number | null;
  contractsRecommended: number;
  contractsOpened: number;
  maxRiskUsd: number;
  estimatedRiskPerContractUsd: number;
  entryGreeks: EntryGreeksSnapshot | null;
  sizingMode?: SizingMode;
  maxContractsHardLimit?: number;
}

/**
 * Pure deterministic reconciliation comparing an OCR-extracted IBKR purchase/fill screenshot
 * against a saved PLANNED ticket (or OPEN trade). Never trusts AI math: computes exact slippage,
 * real profit-taker targets (+40%/+45%/+50%), and risk sizing verification in TypeScript.
 */
export function reconcileExecutionWithTrade(params: {
  trade: ReconcileTradeContext;
  extracted: ExtractedExecutionFill;
}): FillReconciliationResult {
  const { trade, extracted } = params;
  const warnings: ReconciliationWarning[] = [];

  const expectedSymbol = trade.symbol.trim().toUpperCase();
  const extractedSymbol = extracted.symbol?.trim().toUpperCase() ?? null;
  const isSymbolMatch = !extractedSymbol || extractedSymbol === expectedSymbol;

  if (!isSymbolMatch) {
    warnings.push({
      code: "SYMBOL_MISMATCH",
      severity: "RED",
      title: `Símbolo distinto detectado (${extractedSymbol} vs ${expectedSymbol})`,
      detail: `Tu ticket guardado es de ${expectedSymbol}, pero la captura muestra ${extractedSymbol}. Confirma que estás subiendo la captura del trade correcto.`,
    });
  }

  const expectedSide = trade.direction === "BULLISH" ? "CALL" : "PUT";
  const isSideMatch = !extracted.optionType || extracted.optionType === expectedSide;
  if (!isSideMatch) {
    warnings.push({
      code: "SIDE_MISMATCH",
      severity: "RED",
      title: `Tipo de opción distinto (${extracted.optionType} vs ${expectedSide})`,
      detail: `El ticket planeado era ${expectedSide} y la captura indica ${extracted.optionType}. Verifica el contrato ejecutado en IBKR.`,
    });
  }

  const strikeTolerance = Math.max(0.05, trade.longStrike * 0.001);
  const longStrikeMatches =
    extracted.strike === null || Math.abs(extracted.strike - trade.longStrike) <= strikeTolerance;
  const shortStrikeMatches =
    trade.shortStrike === null ||
    extracted.shortStrike === null ||
    Math.abs(extracted.shortStrike - trade.shortStrike) <= strikeTolerance;
  const isStrikeMatch = longStrikeMatches && shortStrikeMatches;

  if (!isStrikeMatch) {
    const expectedLabel = trade.shortStrike
      ? `${trade.longStrike}/${trade.shortStrike}`
      : `${trade.longStrike}`;
    const actualLabel = extracted.shortStrike
      ? `${extracted.strike ?? "?"}/${extracted.shortStrike}`
      : `${extracted.strike ?? "?"}`;
    warnings.push({
      code: "STRIKE_MISMATCH",
      severity: "AMBER",
      title: `Strike distinto al ticket planeado (${actualLabel} vs ${expectedLabel})`,
      detail: `Ejecutaste strike ${actualLabel} en lugar del ${expectedLabel} guardado. Revisa si tu invalidación técnica y riesgo siguen vigentes.`,
    });
  }

  const isExpirationMatch =
    !trade.expirationDate ||
    !extracted.expirationDate ||
    trade.expirationDate === extracted.expirationDate;

  if (!isExpirationMatch) {
    warnings.push({
      code: "EXPIRATION_MISMATCH",
      severity: "AMBER",
      title: `Vencimiento distinto (${extracted.expirationDate} vs ${trade.expirationDate})`,
      detail: `La fecha de vencimiento de la captura (${extracted.expirationDate}) difiere de la planeada (${trade.expirationDate}).`,
    });
  }

  if (extracted.orderType === "MKT") {
    warnings.push({
      code: "MARKET_ORDER_USED",
      severity: "AMBER",
      title: "Se detectó orden Market (MKT)",
      detail:
        "Recuerda la regla: en opciones usa siempre orden Limit en el Mid para evitar regalar el spread al market maker.",
    });
  }

  if (extracted.extractionConfidence === "low") {
    warnings.push({
      code: "LOW_OCR_CONFIDENCE",
      severity: "AMBER",
      title: "Confianza OCR baja en la captura",
      detail:
        "Verifica manualmente el precio de ejecución y la cantidad de contratos antes de confirmar.",
    });
  }

  const candidateFillPrice =
    extracted.avgFillPrice !== null && extracted.avgFillPrice > 0
      ? extracted.avgFillPrice
      : extracted.currentMarkPrice !== null && extracted.currentMarkPrice > 0
        ? extracted.currentMarkPrice
        : null;

  if (candidateFillPrice === null) {
    warnings.push({
      code: "MISSING_FILL_PRICE",
      severity: "AMBER",
      title: "Precio de ejecución no visible",
      detail: `No se pudo leer el precio promedio de compra; se prellenó el Mid planeado ($${trade.entryLimitMid.toFixed(2)}). Ajústalo con tu precio real de IBKR.`,
    });
  }

  const resolvedFillPrice = roundToTick(candidateFillPrice ?? trade.entryLimitMid, 0.01);

  if (extracted.quantity === null || extracted.quantity <= 0) {
    warnings.push({
      code: "MISSING_QUANTITY",
      severity: "AMBER",
      title: "Cantidad de contratos no visible",
      detail: "Confirma manualmente cuántos contratos se ejecutaron en tu orden.",
    });
  }

  const fallbackContracts =
    trade.contractsOpened > 0
      ? trade.contractsOpened
      : trade.contractsRecommended > 0
        ? trade.contractsRecommended
        : 1;
  const resolvedContracts = Math.max(1, Math.floor(extracted.quantity ?? fallbackContracts));
  const resolvedCommissionUsd = roundTo(Math.max(0, extracted.commissionUsd ?? 0), 2);

  const slippagePerShare = roundTo(resolvedFillPrice - trade.entryLimitMid, 4);
  const slippagePct =
    trade.entryLimitMid > 0 ? roundTo((slippagePerShare / trade.entryLimitMid) * 100, 2) : 0;
  const slippageTotalUsd = roundTo(slippagePerShare * 100 * resolvedContracts, 2);

  if (slippagePct > 5) {
    warnings.push({
      code: "CHASED_ASK_SLIPPAGE",
      severity: "AMBER",
      title: `Slippage elevado (+${slippagePct.toFixed(1)}% sobre Mid planeado)`,
      detail: `Pagaste $${resolvedFillPrice.toFixed(2)} frente al Mid planeado de $${trade.entryLimitMid.toFixed(2)} (+$${slippageTotalUsd.toFixed(0)} extra). Tus objetivos +40/+45/+50% se recalcularon sobre el fill real.`,
    });
  }

  // Recompute real risk & profit-taker targets anchored to actual fill price
  const underlyingRef =
    extracted.underlyingPrice && extracted.underlyingPrice > 0
      ? extracted.underlyingPrice
      : trade.underlyingPriceAtEntry;

  let updatedRiskPerContractUsd = trade.estimatedRiskPerContractUsd;
  if (
    trade.invalidationUnderlyingPrice &&
    trade.invalidationUnderlyingPrice > 0 &&
    trade.entryGreeks
  ) {
    const recalculated = computePositionSizing({
      direction: trade.direction,
      underlyingPrice: underlyingRef,
      invalidationUnderlyingPrice: trade.invalidationUnderlyingPrice,
      entryMidPrice: resolvedFillPrice,
      netDelta: trade.entryGreeks.delta,
      netGamma: trade.entryGreeks.gamma ?? 0,
      spreadSlippageBuffer: trade.entryGreeks.spreadAbs,
      maxRiskUsd: trade.maxRiskUsd,
      sizingMode: trade.sizingMode ?? "stop_estimated",
      maxContractsHardLimit: trade.maxContractsHardLimit ?? 10,
    });
    if (recalculated.estimatedRiskPerContractUsd > 0) {
      updatedRiskPerContractUsd = recalculated.estimatedRiskPerContractUsd;
    }
  } else if (updatedRiskPerContractUsd <= 0) {
    updatedRiskPerContractUsd = roundTo(resolvedFillPrice * 100 * 0.35, 2);
  }

  const updatedTotalPlannedRiskUsd = roundTo(
    updatedRiskPerContractUsd * resolvedContracts + resolvedCommissionUsd,
    2
  );
  const exceedsMaxRisk =
    trade.maxRiskUsd > 0 && updatedTotalPlannedRiskUsd > trade.maxRiskUsd * 1.05;

  if (exceedsMaxRisk) {
    warnings.push({
      code: "OVERSIZED_FILL",
      severity: "AMBER",
      title: `Riesgo real ($${updatedTotalPlannedRiskUsd.toFixed(0)}) supera tu límite ($${trade.maxRiskUsd.toFixed(0)})`,
      detail: `Con ${resolvedContracts} contrato(s) a $${resolvedFillPrice.toFixed(2)}, el riesgo estimado excede tu regla máxima. No agregues más contratos y respeta estrictamente el stop técnico.`,
    });
  }

  return {
    hasBlockingMismatch: !isSymbolMatch,
    isSymbolMatch,
    isSideMatch,
    isStrikeMatch,
    isExpirationMatch,
    resolvedFillPrice,
    resolvedContracts,
    resolvedCommissionUsd,
    slippagePerShare,
    slippagePct,
    slippageTotalUsd,
    updatedPartialTarget40: roundToTick(resolvedFillPrice * 1.4, 0.01),
    updatedPartialTarget45: roundToTick(resolvedFillPrice * 1.45, 0.01),
    updatedPartialTarget50: roundToTick(resolvedFillPrice * 1.5, 0.01),
    updatedRiskPerContractUsd: roundTo(updatedRiskPerContractUsd, 2),
    updatedTotalPlannedRiskUsd,
    exceedsMaxRisk,
    warnings,
  };
}
