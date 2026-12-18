import type {
  ComputedContractMetrics,
  NormalizedOptionsChain,
  QuantEvaluationResult,
  SizingMode,
  TrafficVerdict,
  VerticalSpreadSuggestion,
} from "../types";
import { roundTo, roundToTick } from "./number-normalizer";
import { computePositionSizing } from "./position-sizing";
import { HORIZON_DTE_RULES } from "./quant-engine";

export interface IbkrOrderTicketSpec {
  mode: "SINGLE" | "SPREAD";
  isBlocked: boolean;
  actionLabel: string;
  contractLabel: string;
  expirationLabel: string;
  orderType: "Limit";
  orderTypeWarning: string;
  limitPrice: number;
  bidReference: number | null;
  askReference: number | null;
  quantity: number | null;
  quantityHint: string;
  tradingSession: "Regular Hours";
  allOrNone: "No";
  profitTaker: {
    attachEnabled: true;
    orderType: "Limit";
    price: number;
    gainPct: number;
    quantityNote: string;
  };
  stopLoss: {
    attachEnabled: false;
    underlyingSymbol: string;
    underlyingAlertPrice: number | null;
    ruleLabel: string;
    ruleDetail: string;
  };
  isDelayedData: boolean;
  copyableSummary: string;
}

export interface SecondCapturePrompt {
  symbol: string;
  currentDte: number;
  targetDteMin: number;
  targetDteMax: number;
  targetDteLabel: string;
  reasonSummary: string;
  ibkrInstruction: string;
}

export interface ChainComparisonMetric {
  previous: number | null;
  current: number | null;
  delta: number | null;
}

export interface ChainComparisonSummary {
  sameSymbol: boolean;
  previousSymbol: string;
  currentSymbol: string;
  previousDte: number;
  currentDte: number;
  dteDelta: number;
  previousVerdict: TrafficVerdict;
  currentVerdict: TrafficVerdict;
  verdictRankDelta: number; // > 0 improved, 0 same, < 0 worsened
  midPrice: ChainComparisonMetric;
  dailyThetaBurnPct: ChainComparisonMetric;
  thetaDeltaNorm100: ChainComparisonMetric;
  spreadPct: ChainComparisonMetric;
  ivSeriesPct: ChainComparisonMetric;
  overallStatus: "improved" | "mixed" | "worse";
  headline: string;
}

const VERDICT_RANK: Record<TrafficVerdict, number> = {
  RED: 0,
  AMBER: 1,
  GREEN: 2,
};

export function buildIbkrOrderTicket(params: {
  chain: NormalizedOptionsChain;
  evaluation: QuantEvaluationResult;
  selectedMode: "SINGLE" | "SPREAD";
  invalidationPrice: number | null;
  maxRiskUsd: number;
  sizingMode?: SizingMode;
  maxContractsHardLimit?: number;
}): IbkrOrderTicketSpec | null {
  const {
    chain,
    evaluation,
    selectedMode,
    invalidationPrice,
    maxRiskUsd,
    sizingMode = "stop_estimated",
    maxContractsHardLimit = 10,
  } = params;

  const useSpread = selectedMode === "SPREAD" && evaluation.verticalSpread !== null;
  const optimal: ComputedContractMetrics | null = evaluation.optimalContract;
  const spread: VerticalSpreadSuggestion | null = evaluation.verticalSpread;

  if (!useSpread && !optimal) return null;

  const limitPrice = useSpread
    ? roundToTick(spread!.netDebitPerShare, 0.01)
    : roundToTick(optimal!.limitOrderPrice, 0.01);

  if (limitPrice <= 0) return null;

  const profitTakerPrice = roundToTick(limitPrice * 1.45, 0.01);
  const netDelta = useSpread ? spread!.netDelta : optimal!.delta;
  const netGamma = useSpread ? (spread!.netGamma ?? 0) : (optimal!.gamma ?? 0);
  const slippageBuffer = useSpread ? spread!.combinedSpreadAbs : optimal!.spreadAbs;

  const sizing =
    invalidationPrice !== null && invalidationPrice > 0
      ? computePositionSizing({
          direction: evaluation.direction,
          underlyingPrice: chain.underlyingPrice,
          invalidationUnderlyingPrice: invalidationPrice,
          entryMidPrice: limitPrice,
          netDelta,
          netGamma,
          spreadSlippageBuffer: slippageBuffer,
          maxRiskUsd,
          sizingMode,
          maxContractsHardLimit,
        })
      : null;

  const quantity = sizing?.valid ? sizing.recommendedContracts : null;
  const quantityHint =
    quantity !== null
      ? `${quantity} contrato${quantity === 1 ? "" : "s"} (riesgo est. ~$${sizing!.totalEstimatedRiskUsd.toFixed(0)} / máx. $${maxRiskUsd.toFixed(0)})`
      : `Ingresa abajo tu precio de invalidación en ${chain.symbol} para calcular la cantidad exacta.`;

  const sideText = evaluation.direction === "BULLISH" ? "Call" : "Put";
  const expText = chain.expirationLabel || `${chain.dteDays} DTE`;

  const contractLabel = useSpread
    ? `BUY ${chain.symbol} ${spread!.longLeg.strike} ${sideText} / SELL ${spread!.shortLeg.strike} ${sideText}`
    : `${chain.symbol} ${expText} ${optimal!.strike} ${sideText}`;

  const profitQtyNote =
    quantity !== null && quantity >= 2
      ? `Vender ${Math.max(1, Math.floor(quantity / 2))} de ${quantity} contratos (50%) en Limit $${profitTakerPrice.toFixed(2)} y mover stop a entrada.`
      : `Activar Attach Order → Profit Taker (Limit $${profitTakerPrice.toFixed(2)}, +45%).`;

  const stopRuleDetail =
    invalidationPrice !== null && invalidationPrice > 0
      ? `Dejar Stop Loss adjunto DESACTIVADO en la prima. Crea alerta de precio en ${chain.symbol} en $${invalidationPrice.toFixed(2)} y cierra con orden Limit si la acción lo rompe.`
      : `Dejar Stop Loss adjunto DESACTIVADO en la prima (los spreads barren Stops/Trails). Define abajo tu invalidación sobre ${chain.symbol}.`;

  const isBlocked = evaluation.verdict === "RED" && !useSpread;

  const summaryLines = [
    `IBKR ORDER TICKET — ${contractLabel} (${expText})`,
    `• Action: ${useSpread ? "Buy Combo Vertical" : "Buy"}`,
    `• Order Type: Limit (PROHIBIDO Market)`,
    `• Limit Price (Mid): $${limitPrice.toFixed(2)}`,
    `• Quantity: ${quantity !== null ? `${quantity} contrato(s)` : "Definir tras invalidación"}`,
    `• Trading Session: Regular Hours | All or None: No`,
    `• Attach Order → Profit Taker: ON (Limit $${profitTakerPrice.toFixed(2)} · +45%)`,
    `• Attach Order → Stop Loss: OFF (Alerta sobre ${chain.symbol}${invalidationPrice ? ` en $${invalidationPrice.toFixed(2)}` : ""})`,
    ...(chain.isDelayedData
      ? ["• ALERTA: Delayed Data (~15 min) detectado — confirma precio en vivo antes de enviar."]
      : []),
  ];

  return {
    mode: useSpread ? "SPREAD" : "SINGLE",
    isBlocked,
    actionLabel: useSpread ? "Buy (Combo Vertical)" : "Buy",
    contractLabel,
    expirationLabel: `${expText} (${chain.dteDays} DTE)`,
    orderType: "Limit",
    orderTypeWarning: "PROHIBIDO usar Market en opciones",
    limitPrice,
    bidReference: useSpread ? null : optimal!.bid,
    askReference: useSpread ? null : optimal!.ask,
    quantity,
    quantityHint,
    tradingSession: "Regular Hours",
    allOrNone: "No",
    profitTaker: {
      attachEnabled: true,
      orderType: "Limit",
      price: profitTakerPrice,
      gainPct: 45,
      quantityNote: profitQtyNote,
    },
    stopLoss: {
      attachEnabled: false,
      underlyingSymbol: chain.symbol,
      underlyingAlertPrice: invalidationPrice !== null && invalidationPrice > 0 ? invalidationPrice : null,
      ruleLabel: "Stop Loss adjunto: OFF (no usar Stop / Trail en la prima)",
      ruleDetail: stopRuleDetail,
    },
    isDelayedData: chain.isDelayedData === true,
    copyableSummary: summaryLines.join("\n"),
  };
}

export function buildSecondCapturePrompt(
  chain: NormalizedOptionsChain,
  evaluation: QuantEvaluationResult
): SecondCapturePrompt | null {
  if (evaluation.verdict === "GREEN") return null;

  const reasonCodes = new Set(evaluation.reasons.map((r) => r.code));
  const horizonRule = HORIZON_DTE_RULES[evaluation.horizon];
  const highIv =
    reasonCodes.has("HIGH_IV_CRUSH_RISK") || reasonCodes.has("LOW_DTE_HIGH_IV");

  let targetDteMin = Math.max(horizonRule.idealMinDte, chain.dteDays + 7);
  let targetDteMax = Math.max(horizonRule.idealMaxDte, targetDteMin + 14);

  if (highIv) {
    targetDteMin = Math.max(30, targetDteMin);
    targetDteMax = Math.max(45, targetDteMin + 15);
  } else if (evaluation.horizon === "SWING") {
    targetDteMin = 21;
    targetDteMax = 35;
  } else if (evaluation.horizon === "SHORT") {
    targetDteMin = 14;
    targetDteMax = 21;
  } else {
    targetDteMin = 7;
    targetDteMax = 14;
  }

  const targetDteLabel = `${targetDteMin}–${targetDteMax} DTE`;

  const reasonSummary = highIv
    ? `La serie actual (${chain.dteDays} DTE) tiene volatilidad inflada; una fecha más lejana amortigua el IV Crush y reduce la quema diaria de Theta.`
    : reasonCodes.has("ILLIQUID_SPREAD") || reasonCodes.has("MODERATE_SPREAD")
      ? `El vencimiento actual (${chain.dteDays} DTE) muestra spread Bid/Ask abierto; busca el vencimiento mensual estándar en ${targetDteLabel} con mayor liquidez.`
      : `Con ${chain.dteDays} DTE, Theta consume demasiado rápido tu prima para el horizonte elegido. Un vencimiento de ${targetDteLabel} reduce drásticamente el desgaste diario.`;

  const ibkrInstruction = `En IBKR cambia la pestaña de vencimiento de ${chain.symbol} a una fecha entre ${targetDteMin} y ${targetDteMax} días, copia la captura y presiona Ctrl+V aquí para comparar con datos reales.`;

  return {
    symbol: chain.symbol,
    currentDte: chain.dteDays,
    targetDteMin,
    targetDteMax,
    targetDteLabel,
    reasonSummary,
    ibkrInstruction,
  };
}

function diffMetric(prev: number | null, curr: number | null, digits = 2): ChainComparisonMetric {
  return {
    previous: prev,
    current: curr,
    delta: prev !== null && curr !== null ? roundTo(curr - prev, digits) : null,
  };
}

export function compareChainSnapshots(
  previous: { chain: NormalizedOptionsChain; evaluation: QuantEvaluationResult },
  current: { chain: NormalizedOptionsChain; evaluation: QuantEvaluationResult }
): ChainComparisonSummary {
  const prevOpt = previous.evaluation.optimalContract;
  const currOpt = current.evaluation.optimalContract;

  const verdictRankDelta =
    VERDICT_RANK[current.evaluation.verdict] - VERDICT_RANK[previous.evaluation.verdict];
  const dteDelta = current.chain.dteDays - previous.chain.dteDays;

  const midPrice = diffMetric(prevOpt?.limitOrderPrice ?? null, currOpt?.limitOrderPrice ?? null, 2);
  const dailyThetaBurnPct = diffMetric(
    prevOpt?.dailyThetaBurnPct ?? null,
    currOpt?.dailyThetaBurnPct ?? null,
    2
  );
  const thetaDeltaNorm100 = diffMetric(
    prevOpt?.thetaDeltaNorm100 ?? null,
    currOpt?.thetaDeltaNorm100 ?? null,
    3
  );
  const spreadPct = diffMetric(prevOpt?.spreadPct ?? null, currOpt?.spreadPct ?? null, 2);
  const ivSeriesPct = diffMetric(
    previous.chain.ivSeriesPct ?? previous.chain.ivGeneralPct,
    current.chain.ivSeriesPct ?? current.chain.ivGeneralPct,
    1
  );

  let overallStatus: "improved" | "mixed" | "worse" = "mixed";
  if (
    verdictRankDelta > 0 ||
    (verdictRankDelta === 0 &&
      dailyThetaBurnPct.delta !== null &&
      dailyThetaBurnPct.delta < -0.5)
  ) {
    overallStatus = "improved";
  } else if (
    verdictRankDelta < 0 ||
    (verdictRankDelta === 0 &&
      dailyThetaBurnPct.delta !== null &&
      dailyThetaBurnPct.delta > 0.5)
  ) {
    overallStatus = "worse";
  }

  const sameSymbol = previous.chain.symbol === current.chain.symbol;
  const headline =
    overallStatus === "improved"
      ? `La 2.ª captura (${current.chain.dteDays} DTE) mejora tu estructura frente a ${previous.chain.dteDays} DTE.`
      : overallStatus === "worse"
        ? `La 1.ª captura (${previous.chain.dteDays} DTE) tenía mejores números que esta nueva serie (${current.chain.dteDays} DTE).`
        : `Ambas capturas (${previous.chain.dteDays} DTE vs ${current.chain.dteDays} DTE) muestran condiciones mixtas — revisa Theta y Spread.`;

  return {
    sameSymbol,
    previousSymbol: previous.chain.symbol,
    currentSymbol: current.chain.symbol,
    previousDte: previous.chain.dteDays,
    currentDte: current.chain.dteDays,
    dteDelta,
    previousVerdict: previous.evaluation.verdict,
    currentVerdict: current.evaluation.verdict,
    verdictRankDelta,
    midPrice,
    dailyThetaBurnPct,
    thetaDeltaNorm100,
    spreadPct,
    ivSeriesPct,
    overallStatus,
    headline,
  };
}
