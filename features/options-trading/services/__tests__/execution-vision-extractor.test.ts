import { describe, expect, it } from "vitest";
import {
  extractExecutionFillFromImage,
  type ExecutionVisionModelRunner,
} from "../execution-vision-extractor";
import type { ExecutionFillWire } from "../../schemas/execution-vision-schema";

const VALID_FILL_WIRE: ExecutionFillWire = {
  screenshot_type: "ORDER_CONFIRMATION",
  symbol: "aapl",
  option_type: "CALL",
  strike: 260,
  short_strike: null,
  expiration_label: "JAN15'27",
  expiration_date: "2027-01-15",
  action: "BUY",
  quantity: 2,
  avg_fill_price: 4.25,
  current_mark_price: null,
  bid: 4.2,
  ask: 4.3,
  underlying_price: 258.5,
  commission_usd: 1.32,
  order_type: "LMT",
  delta: 0.54,
  theta: -0.09,
  iv_pct: 25.1,
  unrealized_pnl_usd: null,
  fill_timestamp_label: "2026-12-18 10:15:00",
  extraction_confidence: "high",
  ocr_notes: [],
};

describe("extractExecutionFillFromImage", () => {
  it("extracts cleanly on primary pass without invoking fallback", async () => {
    let calls = 0;
    const runner: ExecutionVisionModelRunner = async ({ model }) => {
      calls += 1;
      return { output: VALID_FILL_WIRE, resolvedModelId: model };
    };

    const res = await extractExecutionFillFromImage({
      imageBuffer: Buffer.from("fake-png"),
      mediaType: "image/png",
      userId: "user-1",
      mode: "FILL",
      contractHint: "AAPL 260 CALL",
      runner,
    });

    expect(calls).toBe(1);
    expect(res.usedFallbackModel).toBe(false);
    expect(res.extracted.symbol).toBe("AAPL");
    expect(res.extracted.avgFillPrice).toBe(4.25);
    expect(res.extracted.quantity).toBe(2);
    expect(res.extracted.commissionUsd).toBe(1.32);
  });

  it("falls back automatically to secondary model when primary misses fill price or reports low confidence", async () => {
    let calls = 0;
    const runner: ExecutionVisionModelRunner = async ({ model }) => {
      calls += 1;
      if (calls === 1) {
        return {
          output: {
            ...VALID_FILL_WIRE,
            avg_fill_price: null,
            current_mark_price: null,
            bid: null,
            ask: null,
            extraction_confidence: "low",
          },
          resolvedModelId: model,
        };
      }
      return { output: VALID_FILL_WIRE, resolvedModelId: model };
    };

    const res = await extractExecutionFillFromImage({
      imageBuffer: Buffer.from("fake-png"),
      mediaType: "image/png",
      userId: "user-1",
      mode: "FILL",
      runner,
    });

    expect(calls).toBe(2);
    expect(res.usedFallbackModel).toBe(true);
    expect(res.extracted.avgFillPrice).toBe(4.25);
    expect(res.fallbackReason).toContain("incomplete_or_low_confidence");
  });

  it("derives currentMarkPrice from Bid/Ask mid in QUOTE mode when last price is absent", async () => {
    const runner: ExecutionVisionModelRunner = async ({ model }) => ({
      output: {
        ...VALID_FILL_WIRE,
        screenshot_type: "OPTION_QUOTE",
        avg_fill_price: null,
        current_mark_price: null,
        bid: 5.0,
        ask: 5.2,
      },
      resolvedModelId: model,
    });

    const res = await extractExecutionFillFromImage({
      imageBuffer: Buffer.from("fake-png"),
      mediaType: "image/png",
      userId: "user-1",
      mode: "QUOTE",
      runner,
    });

    expect(res.usedFallbackModel).toBe(false);
    expect(res.extracted.currentMarkPrice).toBe(5.1);
  });
});
