import type {
  CombinedAction,
  CombinedVerdict,
  QuantEvaluationResult,
  SetupEvaluation,
} from "../types";
import { MIN_TRADE_DTE } from "./cardona-playbook";
import { roundTo } from "./number-normalizer";

const HEADLINES: Record<CombinedAction, string> = {
  TRADE: "Señal y estructura alineadas: puedes operar con tu riesgo completo.",
  TRADE_SPREAD_ONLY: "Señal válida: opera solo con spread vertical.",
  TRADE_HALF_RISK_SPREAD: "Señal B: spread vertical con la mitad de tu riesgo.",
  PAPER_ONLY: "Solo papel: anótalo como trade simulado y aprende sin arriesgar dinero.",
  NO_TRADE: "No operar.",
};

function noTrade(reasons: string[], setup: SetupEvaluation | null): CombinedVerdict {
  return {
    action: "NO_TRADE",
    headline: HEADLINES.NO_TRADE,
    reasons,
    riskMultiplier: 0,
    requireSpread: false,
    effectiveMaxRiskUsd: 0,
    setupId: setup?.setupId ?? null,
    setupGrade: setup?.grade ?? "NO_SETUP",
    setupDirection: setup?.direction ?? null,
    invalidationUnderlyingPrice: setup?.invalidationUnderlyingPrice ?? null,
  };
}

/**
 * Deterministic chart x chain x risk matrix.
 *
 * | Setup \ Chain | GREEN                    | AMBER        | RED      |
 * | A             | TRADE                    | SPREAD_ONLY  | NO_TRADE |
 * | B             | HALF_RISK_SPREAD         | PAPER_ONLY   | NO_TRADE |
 * | C / none      | NO_TRADE                 | NO_TRADE     | NO_TRADE |
 *
 * Then: affordability (debit must fit the effective max risk) and DTE vs signal clock.
 */
export function buildCombinedVerdict(params: {
  setup: SetupEvaluation | null;
  hasChartAnalysis: boolean;
  evaluation: QuantEvaluationResult;
  chainDteDays: number;
  maxRiskPerTradeUsd: number;
  chartSymbol?: string | null;
  chainSymbol?: string | null;
}): CombinedVerdict {
  const { setup, evaluation, chainDteDays, maxRiskPerTradeUsd } = params;

  if (!params.hasChartAnalysis) {
    return noTrade(
      ["Sin gráfico no hay señal de Cardona. Sube primero el gráfico de la hora y el diario."],
      null
    );
  }
  if (params.chartSymbol && params.chainSymbol && params.chartSymbol !== params.chainSymbol) {
    return noTrade(
      [`El gráfico es de ${params.chartSymbol} y la cadena de ${params.chainSymbol}. Deben ser del mismo ticker.`],
      setup
    );
  }
  if (!setup || setup.grade === "NO_SETUP") {
    return noTrade(
      ["Ningún setup del método cumple sus condiciones obligatorias. Una cadena perfecta sin señal no es un trade."],
      setup
    );
  }
  if (setup.grade === "C") {
    return noTrade(
      [`${setup.label}: confluencia débil (${Math.round(setup.score * 100)}%). Espera una señal más completa.`],
      setup
    );
  }
  if (setup.direction !== evaluation.direction) {
    return noTrade(
      [
        `La señal es ${setup.direction === "BEARISH" ? "PUT (bajista)" : "CALL (alcista)"} pero la cadena se analizó como ${evaluation.direction === "BEARISH" ? "bajista" : "alcista"}. Vuelve a analizar la cadena con la tesis correcta.`,
      ],
      setup
    );
  }
  if (chainDteDays < MIN_TRADE_DTE) {
    return noTrade([`${chainDteDays} DTE: tu regla exige mínimo ${MIN_TRADE_DTE} días al vencimiento.`], setup);
  }
  if (chainDteDays < setup.dteRange[0]) {
    return noTrade(
      [
        `El vencimiento (${chainDteDays} DTE) no cubre lo que promete la señal (${setup.expectedMove}). Captura una serie de ${setup.dteRange[0]}–${setup.dteRange[1]} DTE.`,
      ],
      setup
    );
  }
  if (evaluation.verdict === "RED") {
    return noTrade(
      ["La estructura de la cadena está en ROJO (Theta, spread o IV). Busca otro vencimiento o subyacente."],
      setup
    );
  }

  const reasons: string[] = [
    `${setup.label} · calificación ${setup.grade} (${Math.round(setup.score * 100)}% de confluencia).`,
  ];
  if (chainDteDays > setup.dteRange[1] + 14) {
    reasons.push(
      `${chainDteDays} DTE es bastante más de lo que promete la señal (${setup.dteRange[0]}–${setup.dteRange[1]}): pagas tiempo que el método no va a usar.`
    );
  }

  let action: CombinedAction;
  let riskMultiplier: number;
  let requireSpread: boolean;

  if (setup.grade === "A" && evaluation.verdict === "GREEN") {
    action = "TRADE";
    riskMultiplier = 1;
    requireSpread = false;
  } else if (setup.grade === "A") {
    action = "TRADE_SPREAD_ONLY";
    riskMultiplier = 1;
    requireSpread = true;
    reasons.push("La cadena está en ÁMBAR: el spread neutraliza Theta/Vega.");
  } else if (evaluation.verdict === "GREEN") {
    action = "TRADE_HALF_RISK_SPREAD";
    riskMultiplier = 0.5;
    requireSpread = true;
    reasons.push("Setup B: menos confluencia, menos tamaño.");
  } else {
    return {
      ...noTrade([], setup),
      action: "PAPER_ONLY",
      headline: HEADLINES.PAPER_ONLY,
      reasons: [...reasons, "Setup B con cadena en ÁMBAR: suma muestra en papel antes de arriesgar dinero."],
    };
  }

  const effectiveMaxRiskUsd = roundTo(maxRiskPerTradeUsd * riskMultiplier, 2);
  const singleCostUsd = evaluation.optimalContract
    ? roundTo(evaluation.optimalContract.limitOrderPrice * 100, 2)
    : null;
  const spreadCostUsd = evaluation.verticalSpread?.netDebitUsd ?? null;

  if (!requireSpread && singleCostUsd !== null && singleCostUsd > effectiveMaxRiskUsd) {
    action = "TRADE_SPREAD_ONLY";
    requireSpread = true;
    reasons.push(
      `La opción simple cuesta $${singleCostUsd.toFixed(0)} y tu riesgo máximo es $${effectiveMaxRiskUsd.toFixed(0)}: usa spread.`
    );
  }

  if (requireSpread) {
    if (spreadCostUsd === null) {
      return noTrade(
        [
          ...reasons,
          evaluation.verticalSpreadUnavailableReason ??
            "No hay un spread vertical armable en esta captura. Amplía los strikes.",
        ],
        setup
      );
    }
    if (spreadCostUsd > effectiveMaxRiskUsd) {
      return noTrade(
        [
          ...reasons,
          `Ni el spread cabe: cuesta $${spreadCostUsd.toFixed(0)} y tu riesgo efectivo es $${effectiveMaxRiskUsd.toFixed(0)}. Captura strikes más cercanos (spread más angosto) o un subyacente más barato.`,
        ],
        setup
      );
    }
  }

  if (setup.warnings.length > 0) reasons.push(...setup.warnings);

  return {
    action,
    headline: HEADLINES[action],
    reasons,
    riskMultiplier,
    requireSpread,
    effectiveMaxRiskUsd,
    setupId: setup.setupId,
    setupGrade: setup.grade,
    setupDirection: setup.direction,
    invalidationUnderlyingPrice: setup.invalidationUnderlyingPrice,
  };
}

export function isTradeableAction(action: CombinedAction): boolean {
  return action === "TRADE" || action === "TRADE_SPREAD_ONLY" || action === "TRADE_HALF_RISK_SPREAD";
}
