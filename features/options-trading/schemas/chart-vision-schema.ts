import { z } from "zod";
import type { CardonaCandlePattern, ChartCandleFacts, ChartFacts, ChartSlot } from "../types";
import { HANGER_MIN_WICK_TO_BODY } from "../engine/cardona-playbook";

/**
 * Layer 1: JSON-Schema-safe Zod contract for AI SDK `Output.object()`.
 * STRICT SEPARATION: only observable chart facts. No setups, grades, or advice.
 */
const MaRelationWire = z.enum(["ABOVE", "BELOW", "CROSSING", "NOT_VISIBLE"]);
const PriceMaRelationWire = z.enum(["ABOVE", "BELOW", "TOUCHING", "NOT_VISIBLE"]);

const CandleWireSchema = z.object({
  color: z.enum(["GREEN", "RED", "NEUTRAL"]).describe("Candle body color."),
  open: z.number().nullable().describe("Open price if readable (crosshair/legend), else null."),
  high: z.number().nullable().describe("High price if readable, else null."),
  low: z.number().nullable().describe("Low price if readable, else null."),
  close: z.number().nullable().describe("Close price if readable, else null."),
  volume: z
    .number()
    .nullable()
    .describe("Volume of this candle as a plain number (2.3M -> 2300000) if readable, else null."),
  upper_wick_to_body: z
    .number()
    .nullable()
    .describe("Upper wick length divided by body length, estimated visually (e.g. 2.5). Null if unclear."),
  lower_wick_to_body: z
    .number()
    .nullable()
    .describe("Lower wick length divided by body length, estimated visually. Null if unclear."),
});

export const ChartWireSchema = z.object({
  symbol: z.string().min(1).max(16).describe("Ticker shown on the chart, uppercase (e.g. SPY)."),
  timeframe: z
    .enum(["W1", "D1", "H4", "H1", "M30", "M15", "M5", "UNKNOWN"])
    .describe("Candle interval label visible on the chart (1H -> H1, 1D/D -> D1, 1W -> W1)."),
  last_close: z.number().nullable().describe("Close of the last candle if readable, else null."),
  sma20: z.number().nullable().describe("Value of the 20-period moving average if its label is visible."),
  sma40: z.number().nullable().describe("Value of the 40-period moving average if its label is visible."),
  sma100: z.number().nullable().describe("Value of the 100-period moving average if visible."),
  sma200: z.number().nullable().describe("Value of the 200-period moving average if visible."),
  sma20_vs_sma40: MaRelationWire.describe(
    "Position of the 20 average relative to the 40 average on the last candles."
  ),
  sma100_vs_sma200: MaRelationWire.describe(
    "Position of the 100 average relative to the 200 average on the last candles."
  ),
  price_vs_sma20: PriceMaRelationWire.describe("Last candle close relative to the 20 average."),
  price_vs_sma40: PriceMaRelationWire.describe("Last candle close relative to the 40 average."),
  price_vs_sma100: PriceMaRelationWire.describe("Last candle close relative to the 100 average."),
  price_vs_sma200: PriceMaRelationWire.describe("Last candle close relative to the 200 average."),
  far_from_sma40: z
    .boolean()
    .nullable()
    .describe(
      "True if the last close is clearly separated from the 40 average (a visible gap of several candle ranges), false if close to it, null if the 40 average is not visible."
    ),
  last_candle: CandleWireSchema.describe("Right-most candle."),
  previous_candle: CandleWireSchema.describe("Candle immediately before the right-most candle."),
  last_candle_still_forming: z
    .boolean()
    .nullable()
    .describe("True if the right-most candle is visibly still forming (live bar), null if unknown."),
  candle_pattern: z
    .enum(["HAMMER", "HANGER", "RED_ENGULFING", "STRONG_RED", "STRONG_GREEN", "DOJI", "NONE"])
    .describe(
      "Shape of the last one or two candles only (not a recommendation). HAMMER = small green body near the top with lower wick >= 2x body. HANGER = small red body near the bottom with upper wick >= 2x body. RED_ENGULFING = red body that closes below the body of the previous candle."
    ),
  green_streak_before_last: z
    .number()
    .int()
    .describe("Number of consecutive green candles immediately before the last candle(s)."),
  red_streak_before_last: z
    .number()
    .int()
    .describe("Number of consecutive red candles immediately before the last candle(s)."),
  volume_vs_previous_ratio: z
    .number()
    .nullable()
    .describe("Last candle volume bar height divided by previous volume bar height (e.g. 2.0)."),
  volume_vs_average: z
    .enum(["HIGH", "NORMAL", "LOW", "NOT_VISIBLE"])
    .describe("Last volume bar compared with the recent bars."),
  trend_structure: z
    .enum(["HH_HL", "LH_LL", "RANGE", "UNCLEAR"])
    .describe("Swing structure of the visible candles: higher highs/lows, lower highs/lows, range."),
  near_ceiling: z
    .boolean()
    .nullable()
    .describe("True if price is at a visible ceiling formed by prior highs or a channel top."),
  near_floor: z
    .boolean()
    .nullable()
    .describe("True if price is at a visible floor formed by prior lows or a channel bottom."),
  ceiling_price: z.number().nullable().describe("Approximate price of that ceiling, if readable."),
  floor_price: z.number().nullable().describe("Approximate price of that floor, if readable."),
  closed_above_ceiling: z
    .boolean()
    .nullable()
    .describe("True if the last candle body closed above the ceiling connecting prior highs."),
  gap: z
    .enum(["GAP_UP", "GAP_DOWN", "NONE", "NOT_VISIBLE"])
    .describe("Opening gap on the most recent session versus the prior close."),
  gap_floor_price: z
    .number()
    .nullable()
    .describe("Price of the gap floor (prior session close / gap edge) if readable."),
  closed_below_gap_floor: z
    .boolean()
    .nullable()
    .describe("True if a red candle body closed below the gap floor."),
  red_candles_broke_sma200: z
    .boolean()
    .nullable()
    .describe("True if recent red candles closed below the 200 average. Null if 200 not visible."),
  bollinger_position: z
    .enum(["ABOVE_UPPER", "AT_UPPER", "INSIDE", "AT_LOWER", "BELOW_LOWER", "NOT_VISIBLE"])
    .describe("Last candle relative to Bollinger Bands, only if bands are drawn."),
  mfi_value: z
    .number()
    .nullable()
    .describe(
      "Money Flow Index value (0-100) for the LAST candle only. Emit null if crosshair_on_older_bar is true or MFI panel is not visible."
    ),
  crosshair_on_older_bar: z
    .boolean()
    .nullable()
    .describe(
      "True if a dashed vertical crosshair line is placed on an older candle to the left of the right-most candle (meaning header MA/OHLC/MFI numbers are stale). False if no crosshair or crosshair is on the right-most candle."
    ),
  recent_hanger_within_5_bars: z
    .boolean()
    .nullable()
    .describe(
      "True if ANY of the right-most 5 candles is a Hanger / shooting-star rejection candle (small body in the lower half with a prominent upper wick >= 1.8x the body, especially rejecting a moving average or ceiling)."
    ),
  extraction_confidence: z
    .enum(["high", "medium", "low"])
    .describe("Clarity of the chart. 'low' if averages are unlabeled or candles are too small."),
  ocr_notes: z
    .array(z.string())
    .describe("Factual notes (e.g. '40 average not labeled'). Never give trading advice."),
});

export type ChartWire = z.infer<typeof ChartWireSchema>;

export const ChartBatchWireSchema = z.object({
  charts: z
    .array(
      ChartWireSchema.extend({
        slot: z
          .enum(["SIGNAL", "CONTEXT", "MARKET"])
          .describe("Exact slot tag provided immediately before this chart image."),
      })
    )
    .min(1)
    .max(3)
    .describe("One transcribed object per provided chart image, matching every provided slot."),
});

export type ChartBatchWire = z.infer<typeof ChartBatchWireSchema>;

export interface ChartAuditResult {
  ok: boolean;
  shouldFallback: boolean;
  issues: string[];
  facts: ChartFacts | null;
}

function finiteOrNull(n: number | null | undefined, opts?: { positive?: boolean }): number | null {
  if (n === null || n === undefined || !Number.isFinite(n)) return null;
  if (opts?.positive && n <= 0) return null;
  return n;
}

function normalizeCandle(c: z.infer<typeof CandleWireSchema>, issues: string[], label: string): ChartCandleFacts {
  const high = finiteOrNull(c.high, { positive: true });
  const low = finiteOrNull(c.low, { positive: true });
  if (high !== null && low !== null && high < low) {
    issues.push(`${label}: high (${high}) is below low (${low}).`);
  }
  const wick = (v: number | null) => {
    const n = finiteOrNull(v);
    return n === null ? null : Math.max(0, Math.min(50, n));
  };
  return {
    color: c.color,
    open: finiteOrNull(c.open, { positive: true }),
    high: high !== null && low !== null && high < low ? null : high,
    low: high !== null && low !== null && high < low ? null : low,
    close: finiteOrNull(c.close, { positive: true }),
    volume: finiteOrNull(c.volume, { positive: true }),
    upperWickToBody: wick(c.upper_wick_to_body),
    lowerWickToBody: wick(c.lower_wick_to_body),
  };
}

/**
 * Layer 2: deterministic sanitizer + coherence audit. Flags hallucinations
 * (impossible candles, MFI out of range, averages far from price) so the extractor
 * can retry with the fallback model.
 */
export function normalizeAndAuditChartWire(raw: unknown, slot: ChartSlot): ChartAuditResult {
  const parsed = ChartWireSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      shouldFallback: true,
      issues: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`),
      facts: null,
    };
  }

  const w = parsed.data;
  const issues: string[] = [];
  const notes = w.ocr_notes.map((n) => n.trim()).filter(Boolean);
  const symbol = w.symbol.trim().toUpperCase().replace(/[^A-Z0-9.\-^]/g, "");
  if (!symbol) issues.push("Missing ticker symbol.");

  const rawLastCandle = normalizeCandle(w.last_candle, issues, "last_candle");
  const previousCandle = normalizeCandle(w.previous_candle, issues, "previous_candle");
  const crosshairStale = w.crosshair_on_older_bar === true;

  // Guard against stale header values when the mouse crosshair rests on an older candle
  const lastCandle: ChartCandleFacts = crosshairStale
    ? { ...rawLastCandle, open: null, high: null, low: null, close: null, volume: null }
    : rawLastCandle;

  const lastClose = finiteOrNull(w.last_close, { positive: true }) ?? lastCandle.close;

  const mfiRaw = crosshairStale ? null : finiteOrNull(w.mfi_value);
  let mfiValue: number | null = mfiRaw;
  if (mfiRaw !== null && (mfiRaw < 0 || mfiRaw > 100)) {
    issues.push(`MFI out of range (${mfiRaw}).`);
    mfiValue = null;
  }

  const averages = crosshairStale
    ? { sma20: null, sma40: null, sma100: null, sma200: null }
    : {
        sma20: finiteOrNull(w.sma20, { positive: true }),
        sma40: finiteOrNull(w.sma40, { positive: true }),
        sma100: finiteOrNull(w.sma100, { positive: true }),
        sma200: finiteOrNull(w.sma200, { positive: true }),
      };

  if (crosshairStale) {
    notes.unshift(
      "El cursor (crosshair) estaba sobre una vela anterior: se descartaron los números viejos del encabezado (medias/MFI/OHLC) y se usó la posición visual en el borde derecho. Mueve el mouse fuera del gráfico antes de capturar."
    );
  }

  if (lastClose !== null) {
    for (const [key, value] of Object.entries(averages)) {
      if (value !== null && Math.abs(value - lastClose) / lastClose > 0.6) {
        issues.push(`Decimal shift suspected: ${key}=${value} vs close ${lastClose}.`);
        averages[key as keyof typeof averages] = null;
      }
    }
  }

  if (w.timeframe === "UNKNOWN") {
    issues.push("Chart timeframe label not readable.");
  }

  // Deterministic pattern reinforcement: if wick geometry clearly forms a Hanger but enum was left NONE
  const candleLooksLikeHanger = (c: ChartCandleFacts) =>
    c.color !== "GREEN" &&
    c.upperWickToBody !== null &&
    c.upperWickToBody >= HANGER_MIN_WICK_TO_BODY &&
    (c.lowerWickToBody === null || c.lowerWickToBody < c.upperWickToBody);

  let candlePattern: CardonaCandlePattern = w.candle_pattern;
  if (
    candlePattern === "NONE" &&
    (candleLooksLikeHanger(lastCandle) || candleLooksLikeHanger(previousCandle))
  ) {
    candlePattern = "HANGER";
  }

  const recentHangerWithin5Bars: boolean | null =
    candlePattern === "HANGER" || w.recent_hanger_within_5_bars === true
      ? true
      : (w.recent_hanger_within_5_bars ?? null);

  const facts: ChartFacts = {
    slot,
    symbol,
    timeframe: w.timeframe,
    lastClose,
    ...averages,
    sma20VsSma40: w.sma20_vs_sma40,
    sma100VsSma200: w.sma100_vs_sma200,
    priceVsSma20: w.price_vs_sma20,
    priceVsSma40: w.price_vs_sma40,
    priceVsSma100: w.price_vs_sma100,
    priceVsSma200: w.price_vs_sma200,
    farFromSma40: w.far_from_sma40,
    lastCandle,
    previousCandle,
    lastCandleStillForming: w.last_candle_still_forming,
    candlePattern,
    greenStreakBeforeLast: Math.max(0, Math.min(30, w.green_streak_before_last)),
    redStreakBeforeLast: Math.max(0, Math.min(30, w.red_streak_before_last)),
    volumeVsPreviousRatio: (() => {
      const r = finiteOrNull(w.volume_vs_previous_ratio, { positive: true });
      return r === null ? null : Math.min(20, r);
    })(),
    volumeVsAverage: w.volume_vs_average,
    trendStructure: w.trend_structure,
    nearCeiling: w.near_ceiling,
    nearFloor: w.near_floor,
    ceilingPrice: finiteOrNull(w.ceiling_price, { positive: true }),
    floorPrice: finiteOrNull(w.floor_price, { positive: true }),
    closedAboveCeiling: w.closed_above_ceiling,
    gap: w.gap,
    gapFloorPrice: finiteOrNull(w.gap_floor_price, { positive: true }),
    closedBelowGapFloor: w.closed_below_gap_floor,
    redCandlesBrokeSma200: w.red_candles_broke_sma200,
    bollingerPosition: w.bollinger_position,
    mfiValue,
    crosshairOnOlderBar: w.crosshair_on_older_bar ?? null,
    recentHangerWithin5Bars,
    extractionConfidence: w.extraction_confidence,
    ocrNotes: notes,
  };

  const shouldFallback = issues.length > 0 || w.extraction_confidence === "low";
  return { ok: issues.length === 0, shouldFallback, issues, facts };
}

/** Validates user-confirmed facts coming back from the checklist (same domain type). */
const CandleFactsSchema = z.object({
  color: z.enum(["GREEN", "RED", "NEUTRAL"]),
  open: z.number().nullable(),
  high: z.number().nullable(),
  low: z.number().nullable(),
  close: z.number().nullable(),
  volume: z.number().nullable(),
  upperWickToBody: z.number().min(0).max(50).nullable(),
  lowerWickToBody: z.number().min(0).max(50).nullable(),
});

export const ChartFactsSchema: z.ZodType<ChartFacts> = z.object({
  slot: z.enum(["SIGNAL", "CONTEXT", "MARKET"]),
  symbol: z.string().min(1).max(16),
  timeframe: z.enum(["W1", "D1", "H4", "H1", "M30", "M15", "M5", "UNKNOWN"]),
  lastClose: z.number().positive().nullable(),
  sma20: z.number().positive().nullable(),
  sma40: z.number().positive().nullable(),
  sma100: z.number().positive().nullable(),
  sma200: z.number().positive().nullable(),
  sma20VsSma40: MaRelationWire,
  sma100VsSma200: MaRelationWire,
  priceVsSma20: PriceMaRelationWire,
  priceVsSma40: PriceMaRelationWire,
  priceVsSma100: PriceMaRelationWire,
  priceVsSma200: PriceMaRelationWire,
  farFromSma40: z.boolean().nullable(),
  lastCandle: CandleFactsSchema,
  previousCandle: CandleFactsSchema,
  lastCandleStillForming: z.boolean().nullable(),
  candlePattern: z.enum([
    "HAMMER",
    "HANGER",
    "RED_ENGULFING",
    "STRONG_RED",
    "STRONG_GREEN",
    "DOJI",
    "NONE",
  ]),
  greenStreakBeforeLast: z.number().int().min(0).max(30),
  redStreakBeforeLast: z.number().int().min(0).max(30),
  volumeVsPreviousRatio: z.number().positive().max(20).nullable(),
  volumeVsAverage: z.enum(["HIGH", "NORMAL", "LOW", "NOT_VISIBLE"]),
  trendStructure: z.enum(["HH_HL", "LH_LL", "RANGE", "UNCLEAR"]),
  nearCeiling: z.boolean().nullable(),
  nearFloor: z.boolean().nullable(),
  ceilingPrice: z.number().positive().nullable(),
  floorPrice: z.number().positive().nullable(),
  closedAboveCeiling: z.boolean().nullable(),
  gap: z.enum(["GAP_UP", "GAP_DOWN", "NONE", "NOT_VISIBLE"]),
  gapFloorPrice: z.number().positive().nullable(),
  closedBelowGapFloor: z.boolean().nullable(),
  redCandlesBrokeSma200: z.boolean().nullable(),
  bollingerPosition: z.enum(["ABOVE_UPPER", "AT_UPPER", "INSIDE", "AT_LOWER", "BELOW_LOWER", "NOT_VISIBLE"]),
  mfiValue: z.number().min(0).max(100).nullable(),
  crosshairOnOlderBar: z.boolean().nullable().optional(),
  recentHangerWithin5Bars: z.boolean().nullable().optional(),
  extractionConfidence: z.enum(["high", "medium", "low"]),
  ocrNotes: z.array(z.string().max(300)).max(20),
});
