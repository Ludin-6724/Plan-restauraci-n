import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_FALLBACK_VISION_MODEL,
  DEFAULT_PRIMARY_VISION_MODEL,
  extractOptionsChainFromImage,
  resolveVisionConfig,
  type VisionModelRunner,
} from "../vision-extractor";
import type { OptionsChainWire } from "../../schemas/vision-schema";

const VALID_WIRE: OptionsChainWire = {
  broker_layout: "IBKR_DESKTOP",
  symbol: "SPY",
  underlying_price: 727.44,
  vwap: 719.7113,
  expiration_label: "Jan15'27",
  expiration_date: "2027-01-15",
  dte_days: 28,
  iv_general_pct: 14.7,
  iv_series_pct: 14.7,
  iv_rank_52w: 21,
  iv_percentile_52w: 57,
  is_delayed_data: false,
  extraction_confidence: "high",
  ocr_notes: [],
  rows: [
    {
      strike: 728,
      call: { bid: 12.77, ask: 12.86, last: 12.63, delta: 0.534, theta: -0.263, gamma: 0.013, vega: 0.801 },
      put: { bid: 11.46, ask: 11.56, last: 11.78, delta: -0.477, theta: -0.18, gamma: 0.014, vega: 0.799 },
    },
    {
      strike: 727,
      call: { bid: 13.35, ask: 13.49, last: 13.31, delta: 0.547, theta: -0.266, gamma: 0.013, vega: 0.798 },
      put: { bid: 11.06, ask: 11.14, last: 11.48, delta: -0.464, theta: -0.181, gamma: 0.014, vega: 0.797 },
    },
  ],
};

describe("vision-extractor — Google Cloud direct (gemini-helium -> gemini-4-neon)", () => {
  const prevGoogleKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  const prevPrimary = process.env.GOOGLE_VISION_MODEL;
  const prevFallback = process.env.GOOGLE_VISION_FALLBACK_MODEL;

  beforeEach(() => {
    process.env.GOOGLE_GENERATIVE_AI_API_KEY = "test-google-key";
    delete process.env.GOOGLE_VISION_MODEL;
    delete process.env.GOOGLE_VISION_FALLBACK_MODEL;
  });

  afterEach(() => {
    if (prevGoogleKey === undefined) delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    else process.env.GOOGLE_GENERATIVE_AI_API_KEY = prevGoogleKey;
    if (prevPrimary === undefined) delete process.env.GOOGLE_VISION_MODEL;
    else process.env.GOOGLE_VISION_MODEL = prevPrimary;
    if (prevFallback === undefined) delete process.env.GOOGLE_VISION_FALLBACK_MODEL;
    else process.env.GOOGLE_VISION_FALLBACK_MODEL = prevFallback;
  });

  it("selects google-direct transport when GOOGLE_GENERATIVE_AI_API_KEY is set", () => {
    const cfg = resolveVisionConfig();
    expect(cfg.transport).toBe("google-direct");
    expect(cfg.primary).toBe(DEFAULT_PRIMARY_VISION_MODEL);
    expect(cfg.fallback).toBe(DEFAULT_FALLBACK_VISION_MODEL);
  });

  it("uses gemini-helium directly in a single pass when extraction is coherent", async () => {
    const runner = vi.fn<VisionModelRunner>(async ({ model }) => ({
      output: VALID_WIRE,
      resolvedModelId: model,
    }));

    const res = await extractOptionsChainFromImage({
      imageBuffer: Buffer.from("fake-png"),
      mediaType: "image/png",
      userId: "user-1",
      runner,
    });

    expect(runner).toHaveBeenCalledTimes(1);
    expect(runner.mock.calls[0][0].transport).toBe("google-direct");
    expect(runner.mock.calls[0][0].model).toBe(DEFAULT_PRIMARY_VISION_MODEL);
    expect(runner.mock.calls[0][0].reasoningEffort).toBe("minimal");
    expect(res.modelUsed).toBe(DEFAULT_PRIMARY_VISION_MODEL);
    expect(res.usedFallbackModel).toBe(false);
    expect(res.chain.symbol).toBe("SPY");
    expect(res.chain.rows[0].strike).toBe(727);
  });

  it("falls back to gemini-4-neon when primary reports low OCR confidence", async () => {
    const runner = vi.fn<VisionModelRunner>(async ({ model }) => {
      if (model === DEFAULT_PRIMARY_VISION_MODEL) {
        return {
          output: { ...VALID_WIRE, extraction_confidence: "low", ocr_notes: ["Blurry crop"] },
          resolvedModelId: model,
        };
      }
      return { output: VALID_WIRE, resolvedModelId: model };
    });

    const res = await extractOptionsChainFromImage({
      imageBuffer: Buffer.from("fake-png"),
      mediaType: "image/png",
      userId: "user-1",
      runner,
    });

    expect(runner).toHaveBeenCalledTimes(2);
    expect(runner.mock.calls[1][0].model).toBe(DEFAULT_FALLBACK_VISION_MODEL);
    expect(runner.mock.calls[1][0].reasoningEffort).toBe("low");
    expect(res.modelUsed).toBe(DEFAULT_FALLBACK_VISION_MODEL);
    expect(res.usedFallbackModel).toBe(true);
  });

  it("falls back to gemini-4-neon when primary inverts Call/Put Delta signs", async () => {
    const invertedCalls: OptionsChainWire = {
      ...VALID_WIRE,
      rows: VALID_WIRE.rows.map((r) => ({
        ...r,
        call: r.call ? { ...r.call, delta: -Math.abs(r.call.delta) } : null,
      })),
    };

    const runner = vi.fn<VisionModelRunner>(async ({ model }) => ({
      output: model === DEFAULT_PRIMARY_VISION_MODEL ? invertedCalls : VALID_WIRE,
      resolvedModelId: model,
    }));

    const res = await extractOptionsChainFromImage({
      imageBuffer: Buffer.from("fake-png"),
      mediaType: "image/png",
      userId: "user-1",
      runner,
    });

    expect(runner).toHaveBeenCalledTimes(2);
    expect(res.usedFallbackModel).toBe(true);
    expect(res.fallbackReason).toContain("Call/Put column misalignment");
    expect(res.chain.rows[0].call?.delta).toBeGreaterThan(0);
  });

  it("falls back to gemini-4-neon when primary throws a schema or provider error", async () => {
    const runner = vi.fn<VisionModelRunner>(async ({ model }) => {
      if (model === DEFAULT_PRIMARY_VISION_MODEL) {
        throw new Error("Schema validation failed on primary pass");
      }
      return { output: VALID_WIRE, resolvedModelId: model };
    });

    const res = await extractOptionsChainFromImage({
      imageBuffer: Buffer.from("fake-png"),
      mediaType: "image/png",
      userId: "user-1",
      runner,
    });

    expect(runner).toHaveBeenCalledTimes(2);
    expect(res.modelUsed).toBe(DEFAULT_FALLBACK_VISION_MODEL);
    expect(res.usedFallbackModel).toBe(true);
    expect(res.fallbackReason).toContain("primary_error");
  });

  it("propagates is_delayed_data=true from OCR schema to normalized chain", async () => {
    const runner = vi.fn<VisionModelRunner>(async ({ model }) => ({
      output: { ...VALID_WIRE, is_delayed_data: true },
      resolvedModelId: model,
    }));

    const res = await extractOptionsChainFromImage({
      imageBuffer: Buffer.from("fake-png"),
      mediaType: "image/png",
      userId: "user-1",
      runner,
    });

    expect(res.chain.isDelayedData).toBe(true);
  });
});
