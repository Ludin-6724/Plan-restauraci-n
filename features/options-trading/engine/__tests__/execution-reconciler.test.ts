import { describe, expect, it } from "vitest";
import {
  reconcileExecutionWithTrade,
  type ReconcileTradeContext,
} from "../execution-reconciler";
import type { ExtractedExecutionFill } from "../../types";

const BASE_TRADE: ReconcileTradeContext = {
  symbol: "AAPL",
  direction: "BULLISH",
  strategyType: "LONG_CALL",
  longStrike: 260,
  shortStrike: null,
  expirationDate: "2027-01-15",
  entryLimitMid: 4.2,
  underlyingPriceAtEntry: 258.5,
  invalidationUnderlyingPrice: 255.5,
  contractsRecommended: 2,
  contractsOpened: 0,
  maxRiskUsd: 400,
  estimatedRiskPerContractUsd: 180,
  entryGreeks: {
    delta: 0.54,
    theta: -0.09,
    gamma: 0.02,
    vega: 0.31,
    ivSeriesPct: 26.4,
    ivPercentile52w: 32,
    breakevenPrice: 264.2,
    midPrice: 4.2,
    spreadAbs: 0.06,
  },
  sizingMode: "stop_estimated",
  maxContractsHardLimit: 10,
};

const BASE_EXTRACTED: ExtractedExecutionFill = {
  screenshotType: "ORDER_CONFIRMATION",
  symbol: "AAPL",
  optionType: "CALL",
  strike: 260,
  shortStrike: null,
  expirationLabel: "JAN15'27",
  expirationDate: "2027-01-15",
  action: "BUY",
  quantity: 2,
  avgFillPrice: 4.2,
  currentMarkPrice: null,
  bid: null,
  ask: null,
  underlyingPrice: 258.6,
  commissionUsd: 1.32,
  orderType: "LMT",
  delta: null,
  theta: null,
  ivPct: null,
  unrealizedPnlUsd: null,
  fillTimestampLabel: "2026-12-18 10:05:12",
  extractionConfidence: "high",
  ocrNotes: [],
  normalizationWarnings: [],
};

describe("reconcileExecutionWithTrade", () => {
  it("passes cleanly with zero warnings on an exact Limit fill match", () => {
    const res = reconcileExecutionWithTrade({
      trade: BASE_TRADE,
      extracted: BASE_EXTRACTED,
    });

    expect(res.hasBlockingMismatch).toBe(false);
    expect(res.isSymbolMatch).toBe(true);
    expect(res.isStrikeMatch).toBe(true);
    expect(res.isSideMatch).toBe(true);
    expect(res.isExpirationMatch).toBe(true);
    expect(res.resolvedFillPrice).toBe(4.2);
    expect(res.resolvedContracts).toBe(2);
    expect(res.slippagePerShare).toBe(0);
    expect(res.slippageTotalUsd).toBe(0);
    expect(res.updatedPartialTarget45).toBe(6.09);
    expect(res.warnings).toHaveLength(0);
  });

  it("flags high slippage, Market orders, and recalculates profit-taker targets from real fill", () => {
    const res = reconcileExecutionWithTrade({
      trade: BASE_TRADE,
      extracted: {
        ...BASE_EXTRACTED,
        avgFillPrice: 4.6,
        orderType: "MKT",
      },
    });

    expect(res.resolvedFillPrice).toBe(4.6);
    expect(res.slippagePerShare).toBe(0.4);
    expect(res.slippagePct).toBeCloseTo(9.52, 1);
    expect(res.slippageTotalUsd).toBe(80);
    expect(res.updatedPartialTarget40).toBe(6.44);
    expect(res.updatedPartialTarget45).toBe(6.67);
    expect(res.updatedPartialTarget50).toBe(6.9);
    const codes = res.warnings.map((w) => w.code);
    expect(codes).toContain("MARKET_ORDER_USED");
    expect(codes).toContain("CHASED_ASK_SLIPPAGE");
  });

  it("flags blocking mismatch on wrong symbol and warnings on wrong strike/side/expiration", () => {
    const res = reconcileExecutionWithTrade({
      trade: BASE_TRADE,
      extracted: {
        ...BASE_EXTRACTED,
        symbol: "MSFT",
        optionType: "PUT",
        strike: 265,
        expirationDate: "2027-02-19",
      },
    });

    expect(res.hasBlockingMismatch).toBe(true);
    expect(res.isSymbolMatch).toBe(false);
    expect(res.isSideMatch).toBe(false);
    expect(res.isStrikeMatch).toBe(false);
    expect(res.isExpirationMatch).toBe(false);
    const codes = res.warnings.map((w) => w.code);
    expect(codes).toEqual(
      expect.arrayContaining([
        "SYMBOL_MISMATCH",
        "SIDE_MISMATCH",
        "STRIKE_MISMATCH",
        "EXPIRATION_MISMATCH",
      ])
    );
  });

  it("flags oversized fill when filled contracts exceed maxRiskUsd", () => {
    const res = reconcileExecutionWithTrade({
      trade: BASE_TRADE,
      extracted: {
        ...BASE_EXTRACTED,
        quantity: 5,
      },
    });

    expect(res.exceedsMaxRisk).toBe(true);
    expect(res.warnings.some((w) => w.code === "OVERSIZED_FILL")).toBe(true);
  });
});
