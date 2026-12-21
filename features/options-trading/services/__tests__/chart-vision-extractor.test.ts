import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { normalizeAndAuditChartWire, type ChartWire } from "../../schemas/chart-vision-schema";
import {
  extractChartFactsFromImage,
  extractChartsBatchFromImages,
  type ChartBatchModelRunner,
  type ChartModelRunner,
} from "../chart-vision-extractor";

const VALID_CHART_WIRE: ChartWire = {
  symbol: "SPY",
  timeframe: "H1",
  last_close: 590.5,
  sma20: 585.0,
  sma40: 576.0,
  sma100: null,
  sma200: null,
  sma20_vs_sma40: "ABOVE",
  sma100_vs_sma200: "NOT_VISIBLE",
  price_vs_sma20: "ABOVE",
  price_vs_sma40: "ABOVE",
  price_vs_sma100: "NOT_VISIBLE",
  price_vs_sma200: "NOT_VISIBLE",
  far_from_sma40: true,
  last_candle: {
    color: "RED",
    open: 592,
    high: 598,
    low: 590,
    close: 590.5,
    volume: 22_000_000,
    upper_wick_to_body: 3.5,
    lower_wick_to_body: 0.3,
  },
  previous_candle: {
    color: "GREEN",
    open: 589,
    high: 592.5,
    low: 588.5,
    close: 592,
    volume: 10_000_000,
    upper_wick_to_body: 0.2,
    lower_wick_to_body: 0.2,
  },
  last_candle_still_forming: false,
  candle_pattern: "HANGER",
  green_streak_before_last: 4,
  red_streak_before_last: 0,
  volume_vs_previous_ratio: 2.2,
  volume_vs_average: "HIGH",
  trend_structure: "HH_HL",
  near_ceiling: true,
  near_floor: false,
  ceiling_price: 598,
  floor_price: 575,
  closed_above_ceiling: false,
  gap: "NONE",
  gap_floor_price: null,
  closed_below_gap_floor: false,
  red_candles_broke_sma200: null,
  bollinger_position: "AT_UPPER",
  mfi_value: 83,
  crosshair_on_older_bar: false,
  recent_hanger_within_5_bars: true,
  extraction_confidence: "high",
  ocr_notes: [],
};

describe("chart-vision-schema audit", () => {
  it("normalizes a clean chart wire without triggering fallback", () => {
    const res = normalizeAndAuditChartWire(VALID_CHART_WIRE, "SIGNAL");
    expect(res.ok).toBe(true);
    expect(res.shouldFallback).toBe(false);
    expect(res.facts?.symbol).toBe("SPY");
    expect(res.facts?.mfiValue).toBe(83);
  });

  it("flags MFI out of range, inverted high/low, decimal shift, and unknown timeframe", () => {
    const bad: ChartWire = {
      ...VALID_CHART_WIRE,
      timeframe: "UNKNOWN",
      mfi_value: 140,
      sma40: 57.6, // 10x decimal shift vs 590.5
      last_candle: { ...VALID_CHART_WIRE.last_candle, high: 580, low: 595 },
    };
    const res = normalizeAndAuditChartWire(bad, "SIGNAL");
    expect(res.ok).toBe(false);
    expect(res.shouldFallback).toBe(true);
    expect(res.issues.length).toBeGreaterThanOrEqual(4);
    expect(res.facts?.mfiValue).toBeNull();
    expect(res.facts?.sma40).toBeNull();
    expect(res.facts?.lastCandle.high).toBeNull();
  });

  it("strips stale header MA/MFI/OHLC values when crosshair_on_older_bar is true without forcing unnecessary fallback", () => {
    const staleCrosshair: ChartWire = {
      ...VALID_CHART_WIRE,
      symbol: "NVDA",
      timeframe: "D1",
      last_close: 140.96,
      sma40: 219.93, // stale header value from weeks ago
      mfi_value: 28.62,
      crosshair_on_older_bar: true,
      recent_hanger_within_5_bars: false,
    };
    const res = normalizeAndAuditChartWire(staleCrosshair, "CONTEXT");
    expect(res.ok).toBe(true);
    expect(res.shouldFallback).toBe(false);
    expect(res.facts?.crosshairOnOlderBar).toBe(true);
    expect(res.facts?.sma40).toBeNull();
    expect(res.facts?.mfiValue).toBeNull();
    expect(res.facts?.lastCandle.high).toBeNull();
    expect(res.facts?.lastClose).toBe(140.96);
    expect(res.facts?.ocrNotes.some((n) => n.toLowerCase().includes("crosshair"))).toBe(true);
  });

  it("deterministically promotes candlePattern to HANGER when wick ratio >= 1.8 even if model emitted NONE", () => {
    const missedHanger: ChartWire = {
      ...VALID_CHART_WIRE,
      candle_pattern: "NONE",
      recent_hanger_within_5_bars: false,
      last_candle: {
        ...VALID_CHART_WIRE.last_candle,
        color: "RED",
        upper_wick_to_body: 2.1,
        lower_wick_to_body: 0.2,
      },
    };
    const res = normalizeAndAuditChartWire(missedHanger, "MARKET");
    expect(res.facts?.candlePattern).toBe("HANGER");
    expect(res.facts?.recentHangerWithin5Bars).toBe(true);
  });
});

describe("chart-vision-extractor fallback orchestration", () => {
  const prevGoogleKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;

  beforeEach(() => {
    process.env.GOOGLE_GENERATIVE_AI_API_KEY = "test-google-key";
  });

  afterEach(() => {
    if (prevGoogleKey === undefined) delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    else process.env.GOOGLE_GENERATIVE_AI_API_KEY = prevGoogleKey;
  });

  it("returns primary pass immediately when audit passes using gemini-4-neon with low reasoning", async () => {
    const runner = vi.fn<ChartModelRunner>().mockResolvedValueOnce({
      output: VALID_CHART_WIRE,
      resolvedModelId: "gemini-4-neon",
    });

    const res = await extractChartFactsFromImage({
      imageBuffer: Buffer.from("fake-png"),
      mediaType: "image/png",
      slot: "SIGNAL",
      userId: "user-1",
      runner,
    });

    expect(runner).toHaveBeenCalledTimes(1);
    expect(runner.mock.calls[0][0].model).toBe("gemini-4-neon");
    expect(runner.mock.calls[0][0].reasoningEffort).toBe("low");
    expect(res.usedFallbackModel).toBe(false);
    expect(res.facts.symbol).toBe("SPY");
  });

  it("retries with gemini-helium when primary pass reports low confidence", async () => {
    const runner = vi
      .fn<ChartModelRunner>()
      .mockResolvedValueOnce({
        output: { ...VALID_CHART_WIRE, extraction_confidence: "low" },
        resolvedModelId: "gemini-4-neon",
      })
      .mockResolvedValueOnce({
        output: VALID_CHART_WIRE,
        resolvedModelId: "gemini-helium",
      });

    const res = await extractChartFactsFromImage({
      imageBuffer: Buffer.from("fake-png"),
      mediaType: "image/png",
      slot: "CONTEXT",
      userId: "user-1",
      runner,
    });

    expect(runner).toHaveBeenCalledTimes(2);
    expect(res.usedFallbackModel).toBe(true);
    expect(res.modelUsed).toBe("gemini-helium");
    expect(res.facts.slot).toBe("CONTEXT");
  });

  it("reads 3 charts in 1 batch call and recovers via gemini-3.8-flash when neon hits limit: 0 and helium hits 503", async () => {
    const batchRunner = vi
      .fn<ChartBatchModelRunner>()
      .mockRejectedValueOnce(new Error("Quota exceeded for metric free_tier_requests, limit: 0, model: gemini-4-neon"))
      .mockRejectedValueOnce(new Error("503 This model is currently experiencing high demand"))
      .mockResolvedValueOnce({
        output: {
          charts: [
            { ...VALID_CHART_WIRE, slot: "SIGNAL" },
            { ...VALID_CHART_WIRE, slot: "CONTEXT", timeframe: "D1" },
            { ...VALID_CHART_WIRE, slot: "MARKET", symbol: "SPY", timeframe: "D1" },
          ],
        },
        resolvedModelId: "gemini-3.8-flash",
      });

    const res = await extractChartsBatchFromImages({
      items: [
        { slot: "SIGNAL", imageBuffer: Buffer.from("a"), mediaType: "image/png" },
        { slot: "CONTEXT", imageBuffer: Buffer.from("b"), mediaType: "image/png" },
        { slot: "MARKET", imageBuffer: Buffer.from("c"), mediaType: "image/png" },
      ],
      userId: "user-1",
      runner: batchRunner,
    });

    expect(batchRunner).toHaveBeenCalledTimes(3);
    expect(res.usedFallbackModel).toBe(true);
    expect(res.modelUsed).toBe("gemini-3.8-flash");
    expect(res.bySlot).toHaveLength(3);
    expect(res.bySlot.map((s) => s.slot)).toEqual(["SIGNAL", "CONTEXT", "MARKET"]);
  });
});
