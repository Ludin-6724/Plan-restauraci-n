import type {
  ComputedContractMetrics,
  TradeDirection,
  VerticalSpreadSuggestion,
} from "../types";
import { roundTo } from "./number-normalizer";

export const PAYOFF_Y_MIN = -100;
export const PAYOFF_Y_MAX = 150;

export interface PayoffCurvePoint {
  price: number;
  singleReturnPct: number;
  singleClampedPct: number;
  spreadReturnPct: number | null;
  spreadClampedPct: number | null;
}

export interface PayoffChartData {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  underlyingPrice: number;
  singleBreakEven: number;
  spreadBreakEven: number | null;
  spreadMaxReturnPct: number | null;
  spreadCapStartPrice: number | null;
  invalidationPrice: number | null;
  points: PayoffCurvePoint[];
}

export function singleExpirationReturnPct(params: {
  direction: TradeDirection;
  strike: number;
  midPrice: number;
  underlyingAtExpiry: number;
}): number {
  const { direction, strike, midPrice, underlyingAtExpiry } = params;
  if (midPrice <= 0) return -100;
  const intrinsic =
    direction === "BULLISH"
      ? Math.max(0, underlyingAtExpiry - strike)
      : Math.max(0, strike - underlyingAtExpiry);
  return roundTo(((intrinsic - midPrice) / midPrice) * 100, 2);
}

export function spreadExpirationReturnPct(params: {
  direction: TradeDirection;
  longStrike: number;
  shortStrike: number;
  netDebitPerShare: number;
  underlyingAtExpiry: number;
}): number {
  const { direction, longStrike, shortStrike, netDebitPerShare, underlyingAtExpiry } = params;
  if (netDebitPerShare <= 0) return -100;
  const width = Math.abs(shortStrike - longStrike);
  const intrinsic =
    direction === "BULLISH"
      ? Math.min(width, Math.max(0, underlyingAtExpiry - longStrike))
      : Math.min(width, Math.max(0, longStrike - underlyingAtExpiry));
  return roundTo(((intrinsic - netDebitPerShare) / netDebitPerShare) * 100, 2);
}

function clampY(val: number): number {
  return Math.max(PAYOFF_Y_MIN, Math.min(PAYOFF_Y_MAX, val));
}

/**
 * Generates deterministic expiration payoff curves (% return on debit, -100% to +150% viewport)
 * comparing Simple Long Option vs. Vertical Debit Spread across underlying prices around Spot.
 */
export function buildPayoffChartData(params: {
  direction: TradeDirection;
  underlyingPrice: number;
  single: ComputedContractMetrics;
  spread: VerticalSpreadSuggestion | null;
  invalidationPrice?: number | null;
}): PayoffChartData {
  const { direction, underlyingPrice, single, spread } = params;

  const validInvalidation =
    typeof params.invalidationPrice === "number" &&
    Number.isFinite(params.invalidationPrice) &&
    params.invalidationPrice > 0 &&
    ((direction === "BULLISH" && params.invalidationPrice < underlyingPrice) ||
      (direction === "BEARISH" && params.invalidationPrice > underlyingPrice))
      ? params.invalidationPrice
      : null;

  const singleBreakEven = single.breakevenPrice;
  const spreadBreakEven = spread ? spread.breakevenPrice : null;
  const spreadMaxReturnPct =
    spread && spread.netDebitPerShare > 0
      ? roundTo(((spread.width - spread.netDebitPerShare) / spread.netDebitPerShare) * 100, 1)
      : null;
  const spreadCapStartPrice = spread ? spread.shortLeg.strike : null;

  // Frame key landmarks cleanly: Spot, Strike, Break-evens, Spread short strike, Invalidation, and +100% single point
  const single100PctPrice =
    direction === "BULLISH"
      ? single.strike + single.midPrice * 2
      : Math.max(0.01, single.strike - single.midPrice * 2);

  const landmarks = [
    underlyingPrice,
    single.strike,
    singleBreakEven,
    single100PctPrice,
    ...(spread ? [spread.longLeg.strike, spread.shortLeg.strike, spread.breakevenPrice] : []),
    ...(validInvalidation !== null ? [validInvalidation] : []),
  ];

  const minLandmark = Math.min(...landmarks);
  const maxLandmark = Math.max(...landmarks);
  const minSpan = underlyingPrice * 0.06; // at least +-3% around spot
  const rawSpan = Math.max(minSpan, maxLandmark - minLandmark);
  const pad = rawSpan * 0.16;

  const xMin = roundTo(Math.max(0.01, Math.min(minLandmark - pad, underlyingPrice - minSpan * 0.45)), 2);
  const xMax = roundTo(Math.max(maxLandmark + pad, underlyingPrice + minSpan * 0.45), 2);

  // Build exact sample grid including every landmark so kinks and break-evens are razor-sharp
  const sampleSet = new Set<number>();
  const steps = 60;
  for (let i = 0; i <= steps; i++) {
    sampleSet.add(roundTo(xMin + ((xMax - xMin) * i) / steps, 4));
  }
  for (const lm of landmarks) {
    if (lm >= xMin && lm <= xMax) sampleSet.add(roundTo(lm, 4));
  }

  const sortedPrices = [...sampleSet].sort((a, b) => a - b);

  const points: PayoffCurvePoint[] = sortedPrices.map((price) => {
    const sRet = singleExpirationReturnPct({
      direction,
      strike: single.strike,
      midPrice: single.midPrice,
      underlyingAtExpiry: price,
    });
    const spRet = spread
      ? spreadExpirationReturnPct({
          direction,
          longStrike: spread.longLeg.strike,
          shortStrike: spread.shortLeg.strike,
          netDebitPerShare: spread.netDebitPerShare,
          underlyingAtExpiry: price,
        })
      : null;

    return {
      price,
      singleReturnPct: sRet,
      singleClampedPct: clampY(sRet),
      spreadReturnPct: spRet,
      spreadClampedPct: spRet !== null ? clampY(spRet) : null,
    };
  });

  return {
    xMin,
    xMax,
    yMin: PAYOFF_Y_MIN,
    yMax: PAYOFF_Y_MAX,
    underlyingPrice,
    singleBreakEven,
    spreadBreakEven,
    spreadMaxReturnPct,
    spreadCapStartPrice,
    invalidationPrice: validInvalidation,
    points,
  };
}
