import { describe, expect, it } from "vitest";
import { evaluateTradeHealth, type EvaluateTradeHealthInput } from "../trade-health";
import { computeElapsedNyMarketMinutes } from "../market-schedule";

const BASE_OPEN_TRADE: EvaluateTradeHealthInput = {
  symbol: "AAPL",
  direction: "BULLISH",
  horizon: "SWING",
  strategyType: "LONG_CALL",
  longStrike: 260,
  shortStrike: null,
  entryPrice: 4.0,
  contractsOpened: 2,
  partialTakenAt: null,
  partialContractsClosed: 0,
  partialExitPrice: null,
  stopMovedToBreakeven: false,
  openedAt: "2026-12-16T15:00:00.000Z", // Wed 10:00 ET
  expirationDate: "2027-01-15",
  dteAtDecision: 30,
  underlyingPriceAtEntry: 258.0,
  invalidationUnderlyingPrice: 252.0,
  partialTargetPrice40: 5.6,
  partialTargetPrice50: 6.0,
  entryGreeks: {
    delta: 0.55,
    theta: -0.08,
    gamma: 0.02,
    vega: 0.3,
    ivSeriesPct: 24.5,
    ivPercentile52w: 35,
    breakevenPrice: 264.0,
    midPrice: 4.0,
    spreadAbs: 0.05,
  },
  currentOptionPrice: 4.4,
  currentUnderlyingPrice: 259.0,
  now: new Date("2026-12-16T17:00:00.000Z"), // Wed 12:00 ET (+120 min elapsed)
};

describe("computeElapsedNyMarketMinutes", () => {
  it("counts exact regular-session minutes across overnight boundary", () => {
    // Wed 15:00 ET (20:00Z) to Thu 10:30 ET (15:30Z) = 60 min Wed + 60 min Thu = 120 min
    const mins = computeElapsedNyMarketMinutes(
      new Date("2026-12-16T20:00:00.000Z"),
      new Date("2026-12-17T15:30:00.000Z")
    );
    expect(mins).toBe(120);
  });
});

describe("evaluateTradeHealth", () => {
  it("triggers EXIT_STOP_HIT immediately when BULLISH underlying breaches invalidation", () => {
    const res = evaluateTradeHealth({
      ...BASE_OPEN_TRADE,
      currentOptionPrice: 2.3,
      currentUnderlyingPrice: 251.8,
    });

    expect(res.action).toBe("EXIT_STOP_HIT");
    expect(res.severity).toBe("RED");
    expect(res.isStillProfitableForward).toBe(false);
    expect(res.metrics.isStopBreached).toBe(true);
    expect(res.metrics.unrealizedPnlUsd).toBe(-340);
  });

  it("triggers TAKE_PARTIAL_NOW when option hits >= +40% before partial is taken", () => {
    const res = evaluateTradeHealth({
      ...BASE_OPEN_TRADE,
      currentOptionPrice: 5.8, // +45%
      currentUnderlyingPrice: 262.0,
    });

    expect(res.action).toBe("TAKE_PARTIAL_NOW");
    expect(res.severity).toBe("GREEN");
    expect(res.isStillProfitableForward).toBe(true);
    expect(res.metrics.unrealizedPnlPct).toBe(45);
    expect(res.metrics.unrealizedPnlUsd).toBe(360);
  });

  it("triggers EXIT_OR_ROLL_RED_ZONE when remaining DTE drops to <= 2", () => {
    const res = evaluateTradeHealth({
      ...BASE_OPEN_TRADE,
      expirationDate: "2026-12-18",
      currentOptionPrice: 4.1,
      currentUnderlyingPrice: 258.5,
      now: new Date("2026-12-17T16:00:00.000Z"),
    });

    expect(res.action).toBe("EXIT_OR_ROLL_RED_ZONE");
    expect(res.severity).toBe("RED");
    expect(res.isStillProfitableForward).toBe(false);
    expect(res.metrics.remainingDte).toBeLessThanOrEqual(2);
  });

  it("triggers EXIT_ANTI_THETA when >=100% of market-time budget passed and trade is flat", () => {
    // INTRADAY anti-theta limit = 54 market minutes; elapsed = 120 min
    const res = evaluateTradeHealth({
      ...BASE_OPEN_TRADE,
      horizon: "INTRADAY",
      currentOptionPrice: 4.05, // +1.25% flat
      currentUnderlyingPrice: 258.1,
    });

    expect(res.action).toBe("EXIT_ANTI_THETA");
    expect(res.severity).toBe("RED");
    expect(res.isStillProfitableForward).toBe(false);
    expect(res.metrics.antiThetaElapsedPct).toBeGreaterThanOrEqual(100);
  });

  it("returns HOLD_ON_PLAN when thesis, stop, time budget, and forward R/R are healthy", () => {
    const res = evaluateTradeHealth({
      ...BASE_OPEN_TRADE,
      currentOptionPrice: 4.2,
      currentUnderlyingPrice: 258.5,
      invalidationUnderlyingPrice: 256.5, // tight stop -> healthy forward R/R
    });

    expect(res.action).toBe("HOLD_ON_PLAN");
    expect(res.severity).toBe("GREEN");
    expect(res.isStillProfitableForward).toBe(true);
    expect(res.metrics.forwardRewardToRisk).toBeGreaterThanOrEqual(1);
  });

  it("triggers TRAIL_OR_PROTECT for profitable runner after partial already taken", () => {
    const res = evaluateTradeHealth({
      ...BASE_OPEN_TRADE,
      partialTakenAt: "2026-12-16T16:00:00.000Z",
      partialContractsClosed: 1,
      partialExitPrice: 5.8,
      stopMovedToBreakeven: true,
      currentOptionPrice: 6.2, // +55%
      currentUnderlyingPrice: 263.5,
    });

    expect(res.action).toBe("TRAIL_OR_PROTECT");
    expect(res.severity).toBe("GREEN");
    expect(res.metrics.remainingContracts).toBe(1);
    expect(res.metrics.realizedPartialPnlUsd).toBe(180);
    expect(res.metrics.totalCombinedPnlUsd).toBe(400);
  });
});
