import { z } from "zod";
import type { CardonaCandlePattern, ChartCandleFacts, ChartFacts, ChartSlot } from "../types";
import { HANGER_MIN_WICK_TO_BODY } from "../engine/cardona-playbook";

/**
 * Layer 1: Compact JSON-Schema-safe Zod contract for AI SDK `Output.object()`.
 * STRICT SEPARATION: only observable chart facts. No setups, grades, or advice.
 *
 * NOTE for Gemini constrained decoding (`structuredOutputs: true`):
 * Avoid `minItems`/`maxItems` on nested object arrays, `minLength`/`maxLength` on strings,
 * `integer` bounds, and verbose `.describe()` prose — they multiply grammar FSM states and
 * trigger "constraint has too many states for serving". All bounds are enforced in Layer 2.
 */
const MaRelationWire = z.enum(["ABOVE", "BELOW", "CROSSING", "NOT_VISIBLE"]);
const PriceMaRelationWire = z.enum(["ABOVE", "BELOW", "TOUCHING", "NOT_VISIBLE"]);

const CandleWireSchema = z.object({
  color: z.enum(["GREEN", "RED", "NEUTRAL"]),
  open: z.number().nullable(),
  high: z.number().nullable(),
  low: z.number().nullable(),
  close: z.number().nullable(),
  volume: z.number().nullable(),
  upper_wick_to_body: z.number().nullable(),
  lower_wick_to_body: z.number().nullable(),
});

export const ChartWireSchema = z.object({
  symbol: z.string(),
  timeframe: z.enum(["W1", "D1", "H4", "H1", "M30", "M15", "M5", "UNKNOWN"]),
  last_close: z.number().nullable(),
  sma20: z.number().nullable(),
  sma40: z.number().nullable(),
  sma100: z.number().nullable(),
  sma200: z.number().nullable(),
  sma20_vs_sma40: MaRelationWire,
  sma100_vs_sma200: MaRelationWire,
  price_vs_sma20: PriceMaRelationWire,
  price_vs_sma40: PriceMaRelationWire,
  price_vs_sma100: PriceMaRelationWire,
  price_vs_sma200: PriceMaRelationWire,
  far_from_sma40: z.boolean().nullable(),
  last_candle: CandleWireSchema,
  previous_candle: CandleWireSchema,
  last_candle_still_forming: z.boolean().nullable(),
  candle_pattern: z.enum([
    "HAMMER",
    "HANGER",
    "RED_ENGULFING",
    "STRONG_RED",
    "STRONG_GREEN",
    "DOJI",
    "NONE",
  ]),
  green_streak_before_last: z.number(),
  red_streak_before_last: z.number(),
  volume_vs_previous_ratio: z.number().nullable(),
  volume_vs_average: z.enum(["HIGH", "NORMAL", "LOW", "NOT_VISIBLE"]),
  trend_structure: z.enum(["HH_HL", "LH_LL", "RANGE", "UNCLEAR"]),
  near_ceiling: z.boolean().nullable(),
  near_floor: z.boolean().nullable(),
  ceiling_price: z.number().nullable(),
  floor_price: z.number().nullable(),
  closed_above_ceiling: z.boolean().nullable(),
  gap: z.enum(["GAP_UP", "GAP_DOWN", "NONE", "NOT_VISIBLE"]),
  gap_floor_price: z.number().nullable(),
  closed_below_gap_floor: z.boolean().nullable(),
  red_candles_broke_sma200: z.boolean().nullable(),
  bollinger_position: z.enum([
    "ABOVE_UPPER",
    "AT_UPPER",
    "INSIDE",
    "AT_LOWER",
    "BELOW_LOWER",
    "NOT_VISIBLE",
  ]),
  mfi_value: z.number().nullable(),
  crosshair_on_older_bar: z.boolean().nullable(),
  recent_hanger_within_5_bars: z.boolean().nullable(),
  extraction_confidence: z.enum(["high", "medium", "low"]),
  ocr_notes: z.array(z.string()),
});

export type ChartWire = z.infer<typeof ChartWireSchema>;

export const ChartBatchWireSchema = z.object({
  charts: z.array(
    ChartWireSchema.extend({
      slot: z.enum(["SIGNAL", "CONTEXT", "MARKET"]),
    })
  ),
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
  const symbol = w.symbol.trim().toUpperCase().replace(/[^A-Z0-9.\-^]/g, "").slice(0, 16);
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
    greenStreakBeforeLast: Math.max(0, Math.min(30, Math.round(w.green_streak_before_last))),
    redStreakBeforeLast: Math.max(0, Math.min(30, Math.round(w.red_streak_before_last))),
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
  bollingerPosition: z.enum([
    "ABOVE_UPPER",
    "AT_UPPER",
    "INSIDE",
    "AT_LOWER",
    "BELOW_LOWER",
    "NOT_VISIBLE",
  ]),
  mfiValue: z.number().min(0).max(100).nullable(),
  crosshairOnOlderBar: z.boolean().nullable().optional(),
  recentHangerWithin5Bars: z.boolean().nullable().optional(),
  extractionConfidence: z.enum(["high", "medium", "low"]),
  ocrNotes: z.array(z.string().max(300)).max(20),
});
