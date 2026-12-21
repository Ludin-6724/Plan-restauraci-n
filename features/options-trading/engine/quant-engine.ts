import type {
  ComputedContractMetrics,
  ExecutionWarning,
  NormalizedOptionsChain,
  OptionLegRaw,
  OptionSide,
  QuantEvaluationResult,
  RecommendedStrategy,
  TradeDirection,
  TradeHorizon,
  TrafficVerdict,
  VerdictReason,
} from "../types";
import { roundTo, roundToTick } from "./number-normalizer";
import { buildVerticalSpread } from "./vertical-spread";
import { MIN_TRADE_DTE } from "./cardona-playbook";

export const QUANT_ENGINE_VERSION = "1.2.0";

/**
 * Calibrated thresholds (ETFs + single stocks):
 * - Scale-invariant daily underlying breakeven move:
 *   thetaDeltaNorm100 = (|theta| / (|delta| * underlying_price)) * 100
 *   GREEN <= 0.35% | AMBER (0.35%, 0.75%] | RED > 0.75%
 * - Daily premium burn:
 *   dailyThetaBurnPct = (|theta| / mid_price) * 100
 *   GREEN <= 4.5%  | AMBER (4.5%, 10.0%]  | RED > 10.0%
 */
export const QUANT_THRESHOLDS = {
  thetaDeltaNormGreenMax: 0.35,
  thetaDeltaNormAmberMax: 0.75,
  dailyThetaBurnGreenMax: 4.5,
  dailyThetaBurnAmberMax: 10.0,
  spreadPctGreenMax: 6.0,
  spreadPctRedMin: 10.0,
  deltaBandMin: 0.4,
  deltaBandMax: 0.7,
  ivRedLowDteDays: 3,
  ivRedSeriesPct: 70.0,
  ivAmberSeriesPct: 65.0,
  ivAmberPercentile52w: 65.0,
  vwapExtensionWarnPct: 0.85,
} as const;

/**
 * Personal rule: every trade needs >= MIN_TRADE_DTE (15) days to expiration.
 * hardBlockDte = MIN_TRADE_DTE - 1 for all horizons; SWING (2–4 week signals) prefers 22–35 DTE.
 */
export const HORIZON_DTE_RULES: Record<
  TradeHorizon,
  {
    minGreenDte: number;
    idealMinDte: number;
    idealMaxDte: number;
    hardBlockDte: number;
    targetDelta: number;
  }
> = {
  INTRADAY: {
    minGreenDte: MIN_TRADE_DTE,
    idealMinDte: MIN_TRADE_DTE,
    idealMaxDte: 21,
    hardBlockDte: MIN_TRADE_DTE - 1,
    targetDelta: 0.55,
  },
  SHORT: {
    minGreenDte: MIN_TRADE_DTE,
    idealMinDte: MIN_TRADE_DTE,
    idealMaxDte: 21,
    hardBlockDte: MIN_TRADE_DTE - 1,
    targetDelta: 0.55,
  },
  SWING: {
    minGreenDte: 22,
    idealMinDte: 22,
    idealMaxDte: 35,
    hardBlockDte: MIN_TRADE_DTE - 1,
    targetDelta: 0.55,
  },
};

export function computeContractMetrics(params: {
  optionType: OptionSide;
  strike: number;
  leg: OptionLegRaw;
  underlyingPrice: number;
  expected1dMovePct: number | null;
}): ComputedContractMetrics {
  const { optionType, strike, leg, underlyingPrice, expected1dMovePct } = params;
  const bid = leg.bid;
  const ask = leg.ask;
  const isQuotable = bid > 0 && ask > 0 && ask >= bid && Math.abs(leg.delta) > 0.0001;

  const midPrice = isQuotable ? roundTo((bid + ask) / 2, 4) : 0;
  const limitOrderPrice = isQuotable ? roundToTick(midPrice, 0.01) : 0;
  const spreadAbs = isQuotable ? roundTo(ask - bid, 4) : 0;
  const spreadPct = isQuotable && midPrice > 0 ? roundTo((spreadAbs / midPrice) * 100, 4) : 999.99;

  const intrinsicValue =
    optionType === "CALL"
      ? roundTo(Math.max(0, underlyingPrice - strike), 4)
      : roundTo(Math.max(0, strike - underlyingPrice), 4);
  const extrinsicValue = isQuotable ? roundTo(Math.max(0, midPrice - intrinsicValue), 4) : 0;

  const absDelta = Math.abs(leg.delta);
  const absTheta = Math.abs(leg.theta);

  const thetaDeltaRatioRaw = absDelta > 0.0001 ? roundTo(absTheta / absDelta, 5) : 999.99;
  const thetaDeltaNorm100 =
    absDelta > 0.0001 && underlyingPrice > 0
      ? roundTo((absTheta / (absDelta * underlyingPrice)) * 100, 5)
      : 999.99;
  const dailyThetaBurnPct =
    isQuotable && midPrice > 0 ? roundTo((absTheta / midPrice) * 100, 4) : 999.99;

  const breakevenPrice =
    optionType === "CALL" ? roundTo(strike + midPrice, 4) : roundTo(strike - midPrice, 4);
  const breakevenMovePct =
    underlyingPrice > 0
      ? optionType === "CALL"
        ? roundTo(((breakevenPrice - underlyingPrice) / underlyingPrice) * 100, 4)
        : roundTo(((underlyingPrice - breakevenPrice) / underlyingPrice) * 100, 4)
      : 0;

  const thetaShareOf1dMovePct =
    expected1dMovePct !== null && expected1dMovePct > 0 && isQuotable
      ? roundTo((thetaDeltaNorm100 / expected1dMovePct) * 100, 2)
      : null;

  return {
    optionType,
    strike,
    bid,
    ask,
    last: leg.last,
    delta: leg.delta,
    theta: leg.theta,
    gamma: leg.gamma,
    vega: leg.vega,
    isQuotable,
    midPrice,
    limitOrderPrice,
    spreadAbs,
    spreadPct,
    intrinsicValue,
    extrinsicValue,
    thetaDeltaRatioRaw,
    thetaDeltaNorm100,
    dailyThetaBurnPct,
    breakevenPrice,
    breakevenMovePct,
    thetaShareOf1dMovePct,
  };
}

function scoreContract(c: ComputedContractMetrics, targetDelta: number): number {
  const deltaPenalty = Math.abs(Math.abs(c.delta) - targetDelta) * 100;
  const spreadPenalty = c.spreadPct * 4;
  const burnPenalty = c.dailyThetaBurnPct * 2;
  return deltaPenalty + spreadPenalty + burnPenalty;
}

export function pickOptimalContract(
  contracts: ComputedContractMetrics[],
  horizon: TradeHorizon
): ComputedContractMetrics | null {
  const quotable = contracts.filter((c) => c.isQuotable && Math.abs(c.delta) > 0.05);
  if (quotable.length === 0) return null;

  const targetDelta = HORIZON_DTE_RULES[horizon].targetDelta;
  const inBand = quotable.filter(
    (c) =>
      Math.abs(c.delta) >= QUANT_THRESHOLDS.deltaBandMin &&
      Math.abs(c.delta) <= QUANT_THRESHOLDS.deltaBandMax
  );
  const pool = inBand.length > 0 ? inBand : quotable;

  return [...pool].sort((a, b) => scoreContract(a, targetDelta) - scoreContract(b, targetDelta))[0];
}

export function evaluateOptionsChain(params: {
  chain: NormalizedOptionsChain;
  direction: TradeDirection;
  horizon: TradeHorizon;
  /** Small-account preference: prefer a spread whose total debit fits this budget. */
  maxSpreadDebitUsd?: number | null;
}): QuantEvaluationResult {
  const { chain, direction, horizon, maxSpreadDebitUsd = null } = params;
  const ivSeries = chain.ivSeriesPct ?? chain.ivGeneralPct;
  const expected1dMovePct =
    ivSeries !== null && ivSeries > 0 ? roundTo(ivSeries / Math.sqrt(252), 4) : null;

  const vwapDistancePct =
    chain.vwap !== null && chain.vwap > 0
      ? roundTo(((chain.underlyingPrice - chain.vwap) / chain.vwap) * 100, 3)
      : null;

  // Sort strikes ascending deterministically regardless of TWS screenshot sort order
  const sortedRows = [...chain.rows].sort((a, b) => a.strike - b.strike);

  const allCalls: ComputedContractMetrics[] = [];
  const allPuts: ComputedContractMetrics[] = [];

  for (const row of sortedRows) {
    if (row.call) {
      allCalls.push(
        computeContractMetrics({
          optionType: "CALL",
          strike: row.strike,
          leg: row.call,
          underlyingPrice: chain.underlyingPrice,
          expected1dMovePct,
        })
      );
    }
    if (row.put) {
      allPuts.push(
        computeContractMetrics({
          optionType: "PUT",
          strike: row.strike,
          leg: row.put,
          underlyingPrice: chain.underlyingPrice,
          expected1dMovePct,
        })
      );
    }
  }

  const sameSideContracts = direction === "BULLISH" ? allCalls : allPuts;
  const optimalContract = pickOptimalContract(sameSideContracts, horizon);

  const executionWarnings: ExecutionWarning[] = [];
  if (chain.isDelayedData === true) {
    executionWarnings.push({
      code: "DELAYED_DATA",
      title: "Datos retrasados (Delayed Data · ~15 min)",
      detail:
        "IBKR muestra cotizaciones con 15 minutos de retraso. NUNCA envíes orden Market: verifica el precio en vivo o habilita datos en tiempo real antes de colocar tu orden Límite.",
    });
  }
  if (vwapDistancePct !== null) {
    if (direction === "BULLISH" && vwapDistancePct > QUANT_THRESHOLDS.vwapExtensionWarnPct) {
      executionWarnings.push({
        code: "EXTENDED_ABOVE_VWAP",
        title: `Precio extendido +${vwapDistancePct.toFixed(2)}% sobre VWAP`,
        detail: `El activo ($${chain.underlyingPrice.toFixed(2)}) está extendido sobre el VWAP ($${chain.vwap?.toFixed(2)}). Evita perseguir la entrada: espera retroceso o coloca orden Límite paciente.`,
      });
    } else if (
      direction === "BEARISH" &&
      vwapDistancePct < -QUANT_THRESHOLDS.vwapExtensionWarnPct
    ) {
      executionWarnings.push({
        code: "EXTENDED_BELOW_VWAP",
        title: `Precio extendido ${vwapDistancePct.toFixed(2)}% debajo del VWAP`,
        detail: `El activo ($${chain.underlyingPrice.toFixed(2)}) ya cayó lejos del VWAP ($${chain.vwap?.toFixed(2)}). Evita perseguir Puts en sobreventa; espera rebote técnico o reduce tamaño.`,
      });
    }
  }

  if (chain.extractionConfidence !== "high") {
    executionWarnings.push({
      code: "LOW_OCR_CONFIDENCE",
      title: `Confianza de lectura OCR: ${chain.extractionConfidence.toUpperCase()}`,
      detail:
        "Verifica visualmente los precios y griegas en la tabla auditable antes de enviar órdenes a Interactive Brokers.",
    });
  }

  if (ivSeries === null && chain.ivPercentile52w === null) {
    executionWarnings.push({
      code: "MISSING_IV_METRICS",
      title: "Faltan métricas de Volatilidad Implícita en la captura",
      detail:
        "No se detectaron VI de serie ni Percentil VI 52S en la cabecera. Confirma el nivel de IV antes de abrir para evitar IV Crush.",
    });
  }

  if (!optimalContract) {
    return {
      engineVersion: QUANT_ENGINE_VERSION,
      direction,
      horizon,
      verdict: "RED",
      recommendedStrategy: "BLOCKED",
      reasons: [
        {
          code: "NO_QUOTABLE_CONTRACTS",
          severity: "RED",
          title: "Sin contratos cotizables en la dirección elegida",
          detail:
            "Ningún contrato visible presenta Bid > 0, Ask >= Bid y Delta válido. Amplía la tabla en TWS.",
        },
      ],
      executionWarnings,
      vwapDistancePct,
      expected1dMovePct,
      optimalContract: null,
      verticalSpread: null,
      verticalSpreadUnavailableReason: "No existe pierna larga cotizable para armar un spread.",
      allCalls,
      allPuts,
    };
  }

  const dteRule = HORIZON_DTE_RULES[horizon];
  const effectiveIvSeries = ivSeries ?? 0;
  const effectiveIvPctl = chain.ivPercentile52w ?? 0;

  const redReasons: VerdictReason[] = [];
  const amberReasons: VerdictReason[] = [];

  // --- RED (BLOCKED — Do not open simple long option) ---
  if (
    chain.dteDays <= QUANT_THRESHOLDS.ivRedLowDteDays &&
    effectiveIvSeries > QUANT_THRESHOLDS.ivRedSeriesPct
  ) {
    redReasons.push({
      code: "LOW_DTE_HIGH_IV",
      severity: "RED",
      title: "Prima inflada al borde del vencimiento",
      detail: `${chain.dteDays} DTE con VI de serie ${effectiveIvSeries.toFixed(1)}% (>70%). Riesgo extremo de destrucción por Theta + IV Crush.`,
    });
  }

  if (chain.dteDays <= dteRule.hardBlockDte) {
    redReasons.push({
      code: "DTE_INCOMPATIBLE_WITH_HORIZON",
      severity: "RED",
      title: "Vencimiento por debajo de tu mínimo de 15 días",
      detail: `${chain.dteDays} DTE no cumple tu regla de mínimo ${MIN_TRADE_DTE} días al vencimiento. Captura una serie de ${MIN_TRADE_DTE} DTE o más.`,
    });
  }

  if (optimalContract.thetaDeltaNorm100 > QUANT_THRESHOLDS.thetaDeltaNormAmberMax) {
    redReasons.push({
      code: "SEVERE_THETA_DRAG",
      severity: "RED",
      title: "Theta diario supera el límite tolerable frente a Delta",
      detail: `Desgaste invariante ${optimalContract.thetaDeltaNorm100.toFixed(3)}%/día (>0.75%). El activo debe moverse $${optimalContract.thetaDeltaRatioRaw.toFixed(2)} cada día solo para empatar Theta.`,
    });
  }

  if (optimalContract.dailyThetaBurnPct > QUANT_THRESHOLDS.dailyThetaBurnAmberMax) {
    redReasons.push({
      code: "SEVERE_THETA_BURN",
      severity: "RED",
      title: "Quema diaria de prima excesiva (>10%/día)",
      detail: `Theta destruye ${optimalContract.dailyThetaBurnPct.toFixed(2)}% de la prima pagada por día ($${Math.abs(optimalContract.theta).toFixed(3)} sobre Mid $${optimalContract.midPrice.toFixed(2)}).`,
    });
  }

  if (optimalContract.spreadPct > QUANT_THRESHOLDS.spreadPctRedMin) {
    redReasons.push({
      code: "ILLIQUID_SPREAD",
      severity: "RED",
      title: "Spread Bid/Ask ilíquido (>10%)",
      detail: `Spread de ${optimalContract.spreadPct.toFixed(2)}% ($${optimalContract.spreadAbs.toFixed(2)}). Entrar aquí regala demasiada ventaja al market maker.`,
    });
  }

  // --- AMBER (SWITCH TO VERTICAL SPREAD OR MORE DTE) ---
  if (
    effectiveIvPctl > QUANT_THRESHOLDS.ivAmberPercentile52w ||
    effectiveIvSeries > QUANT_THRESHOLDS.ivAmberSeriesPct
  ) {
    amberReasons.push({
      code: "HIGH_IV_CRUSH_RISK",
      severity: "AMBER",
      title: "Riesgo alto de IV Crush (>65%)",
      detail: `Percentil VI 52S (${effectiveIvPctl.toFixed(0)}%) o VI de serie (${effectiveIvSeries.toFixed(1)}%) supera 65%. Un Vertical Spread neutraliza Vega y reduce la prima en riesgo.`,
    });
  }

  if (
    optimalContract.thetaDeltaNorm100 > QUANT_THRESHOLDS.thetaDeltaNormGreenMax &&
    optimalContract.thetaDeltaNorm100 <= QUANT_THRESHOLDS.thetaDeltaNormAmberMax
  ) {
    amberReasons.push({
      code: "MODERATE_THETA_DRAG",
      severity: "AMBER",
      title: "Desgaste Theta moderado-alto (0.35%–0.75%/día)",
      detail: `Desgaste invariante ${optimalContract.thetaDeltaNorm100.toFixed(3)}%/día ($${optimalContract.thetaDeltaRatioRaw.toFixed(2)}/día). Cambia a Vertical Spread o sube a un vencimiento con mayor DTE.`,
    });
  }

  if (
    optimalContract.dailyThetaBurnPct > QUANT_THRESHOLDS.dailyThetaBurnGreenMax &&
    optimalContract.dailyThetaBurnPct <= QUANT_THRESHOLDS.dailyThetaBurnAmberMax
  ) {
    amberReasons.push({
      code: "MODERATE_THETA_BURN",
      severity: "AMBER",
      title: "Quema diaria de prima elevada (4.5%–10%/día)",
      detail: `Theta consume ${optimalContract.dailyThetaBurnPct.toFixed(2)}%/día de la prima. Un Vertical Spread o mayor DTE protege la posición si el activo consolida.`,
    });
  }

  if (chain.dteDays < dteRule.minGreenDte && chain.dteDays > dteRule.hardBlockDte) {
    amberReasons.push({
      code: "DTE_BELOW_IDEAL",
      severity: "AMBER",
      title: "DTE por debajo del mínimo recomendado",
      detail: `Tienes ${chain.dteDays} DTE; para horizonte ${horizon} se recomiendan >= ${dteRule.minGreenDte} DTE (ideal ${dteRule.idealMinDte}–${dteRule.idealMaxDte} DTE).`,
    });
  }

  if (
    optimalContract.spreadPct > QUANT_THRESHOLDS.spreadPctGreenMax &&
    optimalContract.spreadPct <= QUANT_THRESHOLDS.spreadPctRedMin
  ) {
    amberReasons.push({
      code: "MODERATE_SPREAD",
      severity: "AMBER",
      title: "Spread moderado (6%–10%)",
      detail: `Spread de ${optimalContract.spreadPct.toFixed(2)}%. Solo ejecutar con orden Límite en Mid $${optimalContract.limitOrderPrice.toFixed(2)} o buscar mayor liquidez.`,
    });
  }

  const absDelta = Math.abs(optimalContract.delta);
  if (absDelta < QUANT_THRESHOLDS.deltaBandMin || absDelta > QUANT_THRESHOLDS.deltaBandMax) {
    amberReasons.push({
      code: "DELTA_OUT_OF_BAND",
      severity: "AMBER",
      title: "Sin strike visible en banda Delta 0.40–0.70",
      detail: `El strike más cercano tiene |Delta| ${absDelta.toFixed(3)}. Centra la cadena en ATM en TWS y vuelve a capturar.`,
    });
  }

  // Always compute vertical spread comparison when possible (mandatory display in AMBER, optional reference in GREEN/RED)
  const spreadResult = buildVerticalSpread({
    direction,
    longLeg: optimalContract,
    sameSideContracts,
    maxDebitUsd: maxSpreadDebitUsd,
  });

  let verdict: TrafficVerdict;
  let reasons: VerdictReason[];
  let recommendedStrategy: RecommendedStrategy;

  if (redReasons.length > 0) {
    verdict = "RED";
    reasons = redReasons;
    recommendedStrategy = "BLOCKED";
  } else if (amberReasons.length > 0) {
    verdict = "AMBER";
    reasons = amberReasons;
    recommendedStrategy =
      spreadResult.spread?.strategyType ??
      (direction === "BULLISH" ? "BULL_CALL_SPREAD" : "BEAR_PUT_SPREAD");
  } else {
    verdict = "GREEN";
    reasons = [
      {
        code: "OPTIMAL_STRUCTURE",
        severity: "GREEN",
        title: "Estructura cuantitativa aprobada",
        detail: `${chain.dteDays} DTE acorde al horizonte, |Delta| ${absDelta.toFixed(3)}, desgaste ${optimalContract.thetaDeltaNorm100.toFixed(3)}%/día, quema ${optimalContract.dailyThetaBurnPct.toFixed(2)}%/día y spread ${optimalContract.spreadPct.toFixed(2)}%. Coloca orden Límite en Mid $${optimalContract.limitOrderPrice.toFixed(2)} (prohibido entrar al Ask).`,
      },
    ];
    recommendedStrategy = direction === "BULLISH" ? "LONG_CALL" : "LONG_PUT";
  }

  return {
    engineVersion: QUANT_ENGINE_VERSION,
    direction,
    horizon,
    verdict,
    recommendedStrategy,
    reasons,
    executionWarnings,
    vwapDistancePct,
    expected1dMovePct,
    optimalContract,
    verticalSpread: spreadResult.spread,
    verticalSpreadUnavailableReason: spreadResult.unavailableReason,
    allCalls,
    allPuts,
  };
}
