import type {
  EntryGreeksSnapshot,
  TradeDirection,
  TradeHealthAction,
  TradeHealthEvaluation,
  TradeHorizon,
  TrafficVerdict,
} from "../types";
import { computeElapsedNyMarketMinutes, getAntiThetaMarketMinutes } from "./market-schedule";
import { roundTo, roundToTick } from "./number-normalizer";

export interface EvaluateTradeHealthInput {
  symbol: string;
  direction: TradeDirection;
  horizon: TradeHorizon;
  strategyType: "LONG_CALL" | "LONG_PUT" | "BULL_CALL_SPREAD" | "BEAR_PUT_SPREAD";
  longStrike: number;
  shortStrike: number | null;
  entryPrice: number;
  contractsOpened: number;
  partialTakenAt: string | null;
  partialContractsClosed: number;
  partialExitPrice: number | null;
  stopMovedToBreakeven: boolean;
  openedAt: string | null;
  expirationDate: string | null;
  dteAtDecision: number;
  underlyingPriceAtEntry: number;
  invalidationUnderlyingPrice: number | null;
  partialTargetPrice40: number | null;
  partialTargetPrice50: number | null;
  entryGreeks: EntryGreeksSnapshot | null;
  currentOptionPrice: number;
  currentUnderlyingPrice?: number | null;
  currentDelta?: number | null;
  currentTheta?: number | null;
  now?: Date;
}

function computeRemainingDte(params: {
  expirationDate: string | null;
  openedAt: string | null;
  dteAtDecision: number;
  now: Date;
}): number {
  const { expirationDate, openedAt, dteAtDecision, now } = params;
  if (expirationDate && /^\d{4}-\d{2}-\d{2}$/.test(expirationDate)) {
    const [y, m, d] = expirationDate.split("-").map(Number);
    const expUtc = Date.UTC(y, m - 1, d, 20, 0, 0); // ~16:00 ET market close
    const diffDays = Math.ceil((expUtc - now.getTime()) / (24 * 60 * 60 * 1000));
    return Math.max(0, diffDays);
  }
  if (openedAt) {
    const elapsedDays = Math.floor((now.getTime() - new Date(openedAt).getTime()) / (24 * 60 * 60 * 1000));
    return Math.max(0, dteAtDecision - Math.max(0, elapsedDays));
  }
  return Math.max(0, dteAtDecision);
}

/**
 * Pure deterministic live trade profitability & risk evaluator.
 * Evaluates a trade forward-looking from the CURRENT price (preventing sunk-cost fallacy)
 * across hard invalidation stop, DTE Red Zone, Anti-Theta 30% clock, partial targets,
 * daily Theta burn acceleration, and forward Reward/Risk asymmetry.
 */
export function evaluateTradeHealth(input: EvaluateTradeHealthInput): TradeHealthEvaluation {
  const now = input.now ?? new Date();
  const entryPrice = Math.max(0.01, input.entryPrice);
  const currentOptionPrice = Math.max(0, input.currentOptionPrice);
  const contractsOpened = Math.max(1, input.contractsOpened);
  const partialClosed = Math.min(contractsOpened, Math.max(0, input.partialContractsClosed));
  const remainingContracts = Math.max(1, contractsOpened - partialClosed);

  const unrealizedPnlPerShare = roundTo(currentOptionPrice - entryPrice, 4);
  const unrealizedPnlPct = roundTo((unrealizedPnlPerShare / entryPrice) * 100, 2);
  const unrealizedPnlUsd = roundTo(unrealizedPnlPerShare * 100 * remainingContracts, 2);

  const realizedPartialPnlUsd =
    input.partialTakenAt && partialClosed > 0 && input.partialExitPrice !== null
      ? roundTo((input.partialExitPrice - entryPrice) * 100 * partialClosed, 2)
      : 0;
  const totalCombinedPnlUsd = roundTo(unrealizedPnlUsd + realizedPartialPnlUsd, 2);

  const partialTargetPrice40 =
    input.partialTargetPrice40 && input.partialTargetPrice40 > 0
      ? input.partialTargetPrice40
      : roundToTick(entryPrice * 1.4, 0.01);
  const partialTargetPrice45 = roundToTick(entryPrice * 1.45, 0.01);
  const partialTargetPrice50 =
    input.partialTargetPrice50 && input.partialTargetPrice50 > 0
      ? input.partialTargetPrice50
      : roundToTick(entryPrice * 1.5, 0.01);

  const targetGainNeeded = Math.max(0.01, partialTargetPrice45 - entryPrice);
  const progressToPartial45Pct = roundTo(
    ((currentOptionPrice - entryPrice) / targetGainNeeded) * 100,
    1
  );
  const upsideToTarget45Usd = roundTo(
    Math.max(0, (partialTargetPrice45 - currentOptionPrice) * 100 * remainingContracts),
    2
  );

  // Stop breach & distance calculation
  const currentUnderlyingPrice =
    input.currentUnderlyingPrice !== undefined &&
    input.currentUnderlyingPrice !== null &&
    input.currentUnderlyingPrice > 0
      ? input.currentUnderlyingPrice
      : null;

  const inv =
    input.invalidationUnderlyingPrice !== null && input.invalidationUnderlyingPrice > 0
      ? input.invalidationUnderlyingPrice
      : null;

  let isStopBreached = false;
  let distanceToStopPct: number | null = null;
  if (inv !== null && currentUnderlyingPrice !== null) {
    if (input.direction === "BULLISH") {
      isStopBreached = currentUnderlyingPrice <= inv;
      distanceToStopPct = roundTo(((currentUnderlyingPrice - inv) / currentUnderlyingPrice) * 100, 2);
    } else {
      isStopBreached = currentUnderlyingPrice >= inv;
      distanceToStopPct = roundTo(((inv - currentUnderlyingPrice) / currentUnderlyingPrice) * 100, 2);
    }
  }
  // If partial was already taken and stop was moved to breakeven, dropping back to/below entry triggers stop
  const breakevenStopTriggered =
    input.stopMovedToBreakeven && Boolean(input.partialTakenAt) && currentOptionPrice <= entryPrice;
  if (breakevenStopTriggered) {
    isStopBreached = true;
  }

  // Forward downside to invalidation from current price
  const effectiveDelta =
    input.currentDelta !== undefined && input.currentDelta !== null && Math.abs(input.currentDelta) > 0.01
      ? Math.abs(input.currentDelta)
      : input.entryGreeks && Math.abs(input.entryGreeks.delta) > 0.01
        ? Math.abs(input.entryGreeks.delta)
        : 0.55;

  const currentPositionValueUsd = roundTo(currentOptionPrice * 100 * remainingContracts, 2);
  let estimatedDownsideToStopUsd: number;
  if (inv !== null && currentUnderlyingPrice !== null && !isStopBreached) {
    const moveToStop = Math.abs(currentUnderlyingPrice - inv);
    const estOptionDrop = Math.min(currentOptionPrice, moveToStop * effectiveDelta);
    estimatedDownsideToStopUsd = roundTo(
      Math.max(estOptionDrop * 100 * remainingContracts, currentPositionValueUsd * 0.2),
      2
    );
  } else if (input.stopMovedToBreakeven && currentOptionPrice > entryPrice) {
    estimatedDownsideToStopUsd = roundTo((currentOptionPrice - entryPrice) * 100 * remainingContracts, 2);
  } else {
    // Fallback when underlying price is omitted: conservative 35% remaining option value at risk
    estimatedDownsideToStopUsd = roundTo(currentPositionValueUsd * 0.35, 2);
  }

  // For post-partial runners, compare upside to +85% runner target vs downside to breakeven/stop
  const forwardTargetPrice = input.partialTakenAt
    ? roundToTick(entryPrice * 1.85, 0.01)
    : partialTargetPrice45;
  const forwardUpsideUsd = Math.max(0, (forwardTargetPrice - currentOptionPrice) * 100 * remainingContracts);
  const forwardRewardToRisk =
    estimatedDownsideToStopUsd > 0 && !isStopBreached
      ? roundTo(forwardUpsideUsd / estimatedDownsideToStopUsd, 2)
      : 0;

  // Time & Theta decay metrics
  const remainingDte = computeRemainingDte({
    expirationDate: input.expirationDate,
    openedAt: input.openedAt,
    dteAtDecision: input.dteAtDecision,
    now,
  });

  const antiThetaLimitMinutes = getAntiThetaMarketMinutes(input.horizon);
  const elapsedMarketMinutes = input.openedAt
    ? computeElapsedNyMarketMinutes(new Date(input.openedAt), now)
    : 0;
  const antiThetaElapsedPct = roundTo((elapsedMarketMinutes / antiThetaLimitMinutes) * 100, 1);

  const effectiveTheta =
    input.currentTheta !== undefined && input.currentTheta !== null
      ? input.currentTheta
      : input.entryGreeks?.theta ?? null;
  const currentDailyThetaBurnPct =
    effectiveTheta !== null && currentOptionPrice > 0
      ? roundTo((Math.abs(effectiveTheta) / currentOptionPrice) * 100, 2)
      : null;

  const isSpread =
    input.strategyType === "BULL_CALL_SPREAD" || input.strategyType === "BEAR_PUT_SPREAD";
  const breakevenPrice =
    input.entryGreeks?.breakevenPrice ??
    (input.direction === "BULLISH"
      ? roundTo(input.longStrike + entryPrice, 2)
      : roundTo(input.longStrike - entryPrice, 2));
  const distanceToBreakevenPct =
    currentUnderlyingPrice !== null && breakevenPrice > 0
      ? input.direction === "BULLISH"
        ? roundTo(((breakevenPrice - currentUnderlyingPrice) / currentUnderlyingPrice) * 100, 2)
        : roundTo(((currentUnderlyingPrice - breakevenPrice) / currentUnderlyingPrice) * 100, 2)
      : null;

  const reasons: string[] = [];
  let action: TradeHealthAction;
  let severity: TrafficVerdict;
  let isStillProfitableForward: boolean;
  let headline: string;
  let deterministicSummary: string;

  if (isStopBreached) {
    action = "EXIT_STOP_HIT";
    severity = "RED";
    isStillProfitableForward = false;
    headline = breakevenStopTriggered
      ? "CERRAR YA · Stop en Breakeven alcanzado"
      : `CERRAR YA · Invalidación en ${input.symbol} ($${inv?.toFixed(2)}) rota`;
    deterministicSummary = breakevenStopTriggered
      ? `La prima volvió a tu entrada ($${entryPrice.toFixed(2)}) con el stop en Breakeven activo. Cierra los ${remainingContracts} contrato(s) restantes con orden Límite.`
      : `${input.symbol} ($${currentUnderlyingPrice?.toFixed(2)}) rompió tu nivel de invalidación ($${inv?.toFixed(2)}). La tesis murió: sal inmediatamente sin esperanza ni promediar.`;
    reasons.push(deterministicSummary);
  } else if (remainingDte <= 2 || (remainingDte < 5 && unrealizedPnlPct < 15)) {
    action = "EXIT_OR_ROLL_RED_ZONE";
    severity = "RED";
    isStillProfitableForward = false;
    headline = `CERRAR O ROLAR HOY · Zona Roja (${remainingDte} DTE)`;
    deterministicSummary = `Quedan solo ${remainingDte} DTE. La aceleración Gamma/Theta destruye el valor extrínseco día a día (PnL actual ${unrealizedPnlPct >= 0 ? "+" : ""}${unrealizedPnlPct.toFixed(1)}%). No mantengas este vencimiento.`;
    reasons.push(deterministicSummary);
  } else if (antiThetaElapsedPct >= 100 && unrealizedPnlPct < 10 && !input.partialTakenAt) {
    action = "EXIT_ANTI_THETA";
    severity = "RED";
    isStillProfitableForward = false;
    headline = `SALIR POR TIEMPO · Regla Anti-Theta superada (${antiThetaElapsedPct.toFixed(0)}%)`;
    deterministicSummary = `Ya consumiste ${antiThetaElapsedPct.toFixed(0)}% del presupuesto de tiempo (${elapsedMarketMinutes}/${antiThetaLimitMinutes} min de mercado) y el contrato sigue en ${unrealizedPnlPct >= 0 ? "+" : ""}${unrealizedPnlPct.toFixed(1)}%. El activo no despegó: sal y preserva capital.`;
    reasons.push(deterministicSummary);
  } else if (!input.partialTakenAt && unrealizedPnlPct >= 40) {
    action = "TAKE_PARTIAL_NOW";
    severity = "GREEN";
    isStillProfitableForward = true;
    headline = `TOMAR PARCIAL 50% AHORA (+${unrealizedPnlPct.toFixed(1)}%)`;
    deterministicSummary = `El contrato ($${currentOptionPrice.toFixed(2)}) alcanzó tu zona objetivo +40/+50% ($${partialTargetPrice40.toFixed(2)}–$${partialTargetPrice50.toFixed(2)}). Cierra la mitad con orden Límite y sube tu stop a entrada ($${entryPrice.toFixed(2)}).`;
    reasons.push(
      `Ganancia abierta de +$${unrealizedPnlUsd.toFixed(2)} (+${unrealizedPnlPct.toFixed(1)}%).`
    );
    reasons.push(
      `Tomar el parcial asegura ganancias y convierte el resto en una posición protegida.`
    );
  } else if (
    (input.partialTakenAt && unrealizedPnlPct >= 25) ||
    (!input.partialTakenAt && unrealizedPnlPct >= 28 && (forwardRewardToRisk ?? 99) < 0.7)
  ) {
    action = "TRAIL_OR_PROTECT";
    severity = "GREEN";
    isStillProfitableForward = true;
    headline = `PROTEGER GANANCIA (+${unrealizedPnlPct.toFixed(1)}%) · Ajustar salida`;
    deterministicSummary = input.partialTakenAt
      ? `Ya aseguraste parcial y vas +${unrealizedPnlPct.toFixed(1)}% en el resto. Sube tu alerta de trailing sobre ${input.symbol} o deja orden Límite escalonada para no devolver ganancia.`
      : `Vas +${unrealizedPnlPct.toFixed(1)}% cerca del objetivo ($${partialTargetPrice45.toFixed(2)}), pero el R/R restante ya es estrecho (${forwardRewardToRisk?.toFixed(2)}x). Considera asegurar parcial o ajustar protección.`;
    reasons.push(
      `PnL abierto: +$${unrealizedPnlUsd.toFixed(2)} (+${unrealizedPnlPct.toFixed(1)}%), R/R hacia adelante ${forwardRewardToRisk?.toFixed(2) ?? "—"}x.`
    );
  } else {
    const cautionTriggers: string[] = [];
    if (remainingDte < 5) {
      cautionTriggers.push(`Zona Roja próxima (${remainingDte} DTE): cierra pronto para no regalar prima a Theta.`);
    }
    if (antiThetaElapsedPct >= 70 && unrealizedPnlPct < 15) {
      cautionTriggers.push(
        `Reloj Anti-Theta al ${antiThetaElapsedPct.toFixed(0)}% sin despegue claro (${unrealizedPnlPct >= 0 ? "+" : ""}${unrealizedPnlPct.toFixed(1)}%).`
      );
    }
    if (currentDailyThetaBurnPct !== null && currentDailyThetaBurnPct > 8) {
      cautionTriggers.push(
        `Quema diaria de Theta elevada sobre el precio actual (${currentDailyThetaBurnPct.toFixed(1)}%/día).`
      );
    }
    if (forwardRewardToRisk !== null && forwardRewardToRisk < 0.85 && unrealizedPnlPct < 20) {
      cautionTriggers.push(
        `Relación Beneficio/Riesgo hacia adelante desfavorable (${forwardRewardToRisk.toFixed(2)}x desde $${currentOptionPrice.toFixed(2)}).`
      );
    }
    if (unrealizedPnlPct <= -25) {
      cautionTriggers.push(
        `Drawdown de ${unrealizedPnlPct.toFixed(1)}% ($${unrealizedPnlUsd.toFixed(2)}). Vigila de cerca tu invalidación en ${input.symbol}${inv ? ` ($${inv.toFixed(2)})` : ""} y NO promedies a la baja.`
      );
    }

    if (cautionTriggers.length > 0) {
      action = "HOLD_WITH_CAUTION";
      severity = "AMBER";
      isStillProfitableForward = (forwardRewardToRisk ?? 0) >= 0.85 && remainingDte >= 5;
      headline = `PRECAUCIÓN · Ventaja reduciéndose (${unrealizedPnlPct >= 0 ? "+" : ""}${unrealizedPnlPct.toFixed(1)}%)`;
      deterministicSummary = `Aún no toca stop, pero las condiciones matemáticas se están apretando. Evalúa reducir o salir si ${input.symbol} no reacciona pronto.`;
      reasons.push(...cautionTriggers);
    } else {
      action = "HOLD_ON_PLAN";
      severity = "GREEN";
      isStillProfitableForward = true;
      headline = `MANTENER SEGÚN PLAN (${unrealizedPnlPct >= 0 ? "+" : ""}${unrealizedPnlPct.toFixed(1)}%)`;
      deterministicSummary = `Tesis vigente, ${remainingDte} DTE saludables, reloj Anti-Theta al ${antiThetaElapsedPct.toFixed(0)}% y R/R hacia adelante de ${forwardRewardToRisk?.toFixed(2) ?? "—"}x${isSpread ? " (Vertical Spread protegido)" : ""}. Sigue el plan sin microgestionar.`;
      reasons.push(
        `Stop intacto${inv ? ` (${input.symbol} $${inv.toFixed(2)})` : ""}, objetivo parcial en $${partialTargetPrice45.toFixed(2)} (+45%).`
      );
      if (currentDailyThetaBurnPct !== null) {
        reasons.push(`Desgaste diario actual estimado: ${currentDailyThetaBurnPct.toFixed(1)}%/día.`);
      }
    }
  }

  const twsRuleChecklist: string[] = [
    action === "EXIT_STOP_HIT" || action === "EXIT_ANTI_THETA" || action === "EXIT_OR_ROLL_RED_ZONE"
      ? `Cerrar ${remainingContracts} contrato(s) con orden Limit en el Mid actual (~$${currentOptionPrice.toFixed(2)}) — nunca usar Market.`
      : action === "TAKE_PARTIAL_NOW"
        ? `Vender ${Math.max(1, Math.floor(remainingContracts / 2))} de ${remainingContracts} contrato(s) con Limit en ~$${currentOptionPrice.toFixed(2)} y subir stop a entrada ($${entryPrice.toFixed(2)}).`
        : `Mantener orden Limit Profit Taker en $${partialTargetPrice45.toFixed(2)} y vigilar alerta de ${input.symbol}${inv ? ` en $${inv.toFixed(2)}` : ""}.`,
    "PROHIBIDO comprar más contratos para promediar a la baja.",
    inv
      ? `PROHIBIDO mover el stop técnico de ${input.symbol} ($${inv.toFixed(2)}) en tu contra.`
      : "Define y respeta siempre tu nivel de invalidación sobre el activo subyacente.",
  ];

  return {
    action,
    severity,
    isStillProfitableForward,
    headline,
    deterministicSummary,
    reasons,
    twsRuleChecklist,
    metrics: {
      entryPrice: roundTo(entryPrice, 4),
      currentOptionPrice: roundTo(currentOptionPrice, 4),
      contractsOpened,
      remainingContracts,
      unrealizedPnlPerShare,
      unrealizedPnlPct,
      unrealizedPnlUsd,
      realizedPartialPnlUsd,
      totalCombinedPnlUsd,
      partialTargetPrice40,
      partialTargetPrice45,
      partialTargetPrice50,
      progressToPartial45Pct,
      upsideToTarget45Usd,
      invalidationUnderlyingPrice: inv,
      currentUnderlyingPrice,
      isStopBreached,
      distanceToStopPct,
      estimatedDownsideToStopUsd,
      forwardRewardToRisk,
      remainingDte,
      elapsedMarketMinutes,
      antiThetaLimitMinutes,
      antiThetaElapsedPct,
      effectiveTheta,
      currentDailyThetaBurnPct,
      breakevenPrice,
      distanceToBreakevenPct,
    },
  };
}
