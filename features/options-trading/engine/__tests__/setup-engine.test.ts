import { describe, expect, it } from "vitest";
import type { ChartFacts } from "../../types";
import type { OptionsTradeRecord } from "../../services/trading-repository";
import { computeSetupPerformance } from "../../services/trading-repository";
import { evaluateCardonaSetups } from "../setup-engine";
import { MIN_TRADE_DTE } from "../cardona-playbook";

function makeFacts(overrides: Partial<ChartFacts> = {}): ChartFacts {
  return {
    slot: "SIGNAL",
    symbol: "SPY",
    timeframe: "H1",
    lastClose: 590,
    sma20: 584,
    sma40: 575,
    sma100: null,
    sma200: null,
    sma20VsSma40: "ABOVE",
    sma100VsSma200: "NOT_VISIBLE",
    priceVsSma20: "ABOVE",
    priceVsSma40: "ABOVE",
    priceVsSma100: "NOT_VISIBLE",
    priceVsSma200: "NOT_VISIBLE",
    farFromSma40: true,
    lastCandle: {
      color: "RED",
      open: 592,
      high: 598,
      low: 589.5,
      close: 590,
      volume: 24_000_000,
      upperWickToBody: 3.0,
      lowerWickToBody: 0.25,
    },
    previousCandle: {
      color: "GREEN",
      open: 589,
      high: 593,
      low: 588.5,
      close: 592,
      volume: 11_000_000,
      upperWickToBody: 0.3,
      lowerWickToBody: 0.2,
    },
    lastCandleStillForming: false,
    candlePattern: "HANGER",
    greenStreakBeforeLast: 4,
    redStreakBeforeLast: 0,
    volumeVsPreviousRatio: 2.1,
    volumeVsAverage: "HIGH",
    trendStructure: "HH_HL",
    nearCeiling: true,
    nearFloor: false,
    ceilingPrice: 598,
    floorPrice: 572,
    closedAboveCeiling: false,
    gap: "NONE",
    gapFloorPrice: null,
    closedBelowGapFloor: false,
    redCandlesBrokeSma200: null,
    bollingerPosition: "AT_UPPER",
    mfiValue: 84,
    extractionConfidence: "high",
    ocrNotes: [],
    ...overrides,
  };
}

describe("setup-engine — Cardona method", () => {
  it("grades a complete Hanger in zona cara as Grade A PUT with >= 15 DTE and invalidation at candle high", () => {
    const signal = makeFacts();
    const context = makeFacts({
      slot: "CONTEXT",
      timeframe: "D1",
      nearCeiling: true,
      sma100VsSma200: "ABOVE",
      priceVsSma100: "ABOVE",
      priceVsSma200: "ABOVE",
      redCandlesBrokeSma200: false,
    });

    const res = evaluateCardonaSetups({
      facts: [signal, context],
      inputs: { signalCandleClosed: true, eventWithinOptionLife: false },
    });

    expect(res.best).not.toBeNull();
    expect(res.best!.setupId).toBe("HANGER_PUT");
    expect(res.best!.direction).toBe("BEARISH");
    expect(res.best!.grade).toBe("A");
    expect(res.best!.dteRange[0]).toBeGreaterThanOrEqual(MIN_TRADE_DTE);
    expect(res.best!.invalidationUnderlyingPrice).toBe(598);
    expect(res.best!.targetUnderlyingPrice).toBe(575); // PM40
    expect(res.best!.exitPlan.weightedReturnPct).toBe(55);
    expect(res.best!.conditions.some((c) => c.id === "mfi_extreme" && c.status === "MET")).toBe(
      true
    );
    expect(
      res.best!.conditions.some((c) => c.id === "bollinger_extreme" && c.status === "MET")
    ).toBe(true);
  });

  it("blocks EVERY setup when the hourly candle has not closed yet", () => {
    const res = evaluateCardonaSetups({
      facts: [makeFacts()],
      inputs: { signalCandleClosed: false, eventWithinOptionLife: false },
    });

    expect(res.best).toBeNull();
    expect(res.globalBlockers.length).toBeGreaterThan(0);
    expect(res.evaluations.every((e) => e.grade === "NO_SETUP")).toBe(true);
  });

  it("downgrades a Grade A setup to Grade B when a Fed/earnings event falls inside option life", () => {
    const signal = makeFacts();
    const context = makeFacts({ slot: "CONTEXT", timeframe: "D1", nearCeiling: true });

    const res = evaluateCardonaSetups({
      facts: [signal, context],
      inputs: { signalCandleClosed: true, eventWithinOptionLife: true },
    });

    expect(res.best?.setupId).toBe("HANGER_PUT");
    expect(res.best?.grade).toBe("B");
    expect(res.globalWarnings.some((w) => w.includes("Fed"))).toBe(true);
  });

  it("distinguishes First Red 2B (below PM40, clean Grade A) from 2A (uptrend channel, capped at B)", () => {
    const baseFirstRed: Partial<ChartFacts> = {
      candlePattern: "STRONG_RED",
      lastCandle: {
        color: "RED",
        open: 580,
        high: 581,
        low: 575,
        close: 576,
        volume: 25_000_000,
        upperWickToBody: 0.2,
        lowerWickToBody: 0.2,
      },
      previousCandle: {
        color: "RED",
        open: 583,
        high: 584,
        low: 579.5,
        close: 580,
        volume: 12_000_000,
        upperWickToBody: 0.2,
        lowerWickToBody: 0.1,
      },
      lastClose: 576,
      gap: "GAP_UP",
      gapFloorPrice: 578,
      closedBelowGapFloor: true,
      volumeVsPreviousRatio: 2.0,
      volumeVsAverage: "HIGH",
    };

    const clean2B = evaluateCardonaSetups({
      facts: [
        makeFacts({
          ...baseFirstRed,
          sma20VsSma40: "BELOW",
          priceVsSma40: "BELOW",
          sma40: 586,
        }),
        makeFacts({
          slot: "CONTEXT",
          timeframe: "D1",
          trendStructure: "LH_LL",
          sma100VsSma200: "BELOW",
          nearCeiling: false,
          candlePattern: "STRONG_RED",
        }),
      ],
      inputs: { signalCandleClosed: true, eventWithinOptionLife: false },
    });

    expect(clean2B.best?.setupId).toBe("FIRST_RED_PUT");
    expect(clean2B.best?.grade).toBe("A");

    const uptrend2A = evaluateCardonaSetups({
      facts: [
        makeFacts({
          ...baseFirstRed,
          sma20VsSma40: "ABOVE",
          priceVsSma40: "ABOVE",
          priceVsSma20: "ABOVE",
          sma40: 560,
          farFromSma40: true,
        }),
      ],
      inputs: { signalCandleClosed: true, eventWithinOptionLife: false },
    });
    const firstRed2A = uptrend2A.evaluations.find((e) => e.setupId === "FIRST_RED_PUT");
    expect(firstRed2A?.grade).toBe("B");
    expect(firstRed2A?.warnings.some((w) => w.includes("2A"))).toBe(true);
  });

  it("blocks stock CALL setups when SPY daily is far above PM40 and turning red (SPY filter)", () => {
    const nvdaSignal = makeFacts({
      symbol: "NVDA",
      lastClose: 140,
      sma20: 139,
      sma40: 136,
      sma20VsSma40: "ABOVE",
      priceVsSma40: "ABOVE",
      lastCandle: {
        color: "GREEN",
        open: 136.5,
        high: 140.5,
        low: 136,
        close: 140,
        volume: 130_000_000,
        upperWickToBody: 0.1,
        lowerWickToBody: 0.1,
      },
      previousCandle: {
        color: "GREEN",
        open: 136.2,
        high: 136.6,
        low: 134,
        close: 136.5,
        volume: 60_000_000,
        upperWickToBody: 0.2,
        lowerWickToBody: 5.0,
      },
      candlePattern: "HAMMER",
      redStreakBeforeLast: 3,
      greenStreakBeforeLast: 0,
      closedAboveCeiling: true,
      ceilingPrice: 145,
      nearFloor: true,
      nearCeiling: false,
      farFromSma40: false,
    });
    const nvdaContext = makeFacts({
      slot: "CONTEXT",
      symbol: "NVDA",
      timeframe: "D1",
      sma100VsSma200: "ABOVE",
      priceVsSma100: "ABOVE",
      priceVsSma200: "ABOVE",
      redCandlesBrokeSma200: false,
      candlePattern: "STRONG_GREEN",
      lastCandle: { ...nvdaSignal.lastCandle },
    });
    const spyFalling = makeFacts({
      slot: "MARKET",
      symbol: "SPY",
      timeframe: "D1",
      lastClose: 610,
      sma40: 575, // +6.1% > 4%
      priceVsSma40: "ABOVE",
      lastCandle: {
        color: "RED",
        open: 615,
        high: 616,
        low: 609,
        close: 610,
        volume: 80_000_000,
        upperWickToBody: 0.2,
        lowerWickToBody: 0.2,
      },
    });

    const blocked = evaluateCardonaSetups({
      facts: [nvdaSignal, nvdaContext, spyFalling],
      inputs: { signalCandleClosed: true, eventWithinOptionLife: false },
    });
    expect(blocked.marketFilter.status).toBe("BLOCKS_CALLS");
    const callSetups = blocked.evaluations.filter((e) => e.direction === "BULLISH");
    expect(callSetups.every((e) => e.grade === "NO_SETUP")).toBe(true);

    // Same NVDA setup with healthy green SPY -> PM40_PULLBACK_CALL becomes Grade A
    const spyHealthy = makeFacts({
      slot: "MARKET",
      symbol: "SPY",
      timeframe: "D1",
      lastClose: 585,
      sma40: 575, // +1.7% < 4%
      sma100VsSma200: "ABOVE",
      priceVsSma40: "ABOVE",
      lastCandle: {
        color: "GREEN",
        open: 580,
        high: 586,
        low: 579,
        close: 585,
        volume: 70_000_000,
        upperWickToBody: 0.2,
        lowerWickToBody: 0.2,
      },
    });
    const approved = evaluateCardonaSetups({
      facts: [nvdaSignal, nvdaContext, spyHealthy],
      inputs: { signalCandleClosed: true, eventWithinOptionLife: false },
    });
    expect(approved.marketFilter.status).toBe("SUPPORTS_CALLS");
    expect(approved.best?.setupId).toBe("PM40_PULLBACK_CALL");
    expect(approved.best?.grade).toBe("A");
    expect(approved.best?.exitPlan.weightedReturnPct).toBe(67);
  });

  it("blocks CALL setups when daily red candles broke PM200", () => {
    const signal = makeFacts({
      sma20VsSma40: "ABOVE",
      priceVsSma40: "ABOVE",
      lastCandle: {
        color: "GREEN",
        open: 575,
        high: 582,
        low: 574,
        close: 581,
        volume: 30_000_000,
        upperWickToBody: 0.1,
        lowerWickToBody: 0.1,
      },
      candlePattern: "STRONG_GREEN",
      closedAboveCeiling: true,
      redStreakBeforeLast: 2,
    });
    const context = makeFacts({
      slot: "CONTEXT",
      timeframe: "D1",
      sma100VsSma200: "ABOVE",
      redCandlesBrokeSma200: true,
    });
    const res = evaluateCardonaSetups({
      facts: [signal, context],
      inputs: { signalCandleClosed: true, eventWithinOptionLife: false },
    });
    expect(
      res.evaluations.filter((e) => e.direction === "BULLISH").every((e) => e.grade === "NO_SETUP")
    ).toBe(true);
  });

  it("evaluates STRONG_FLOOR_CALL and STRONG_CEILING_PUT on daily context", () => {
    const dailyFloor = makeFacts({
      slot: "CONTEXT",
      timeframe: "D1",
      sma100VsSma200: "ABOVE",
      priceVsSma100: "TOUCHING",
      priceVsSma200: "ABOVE",
      nearFloor: true,
      candlePattern: "HAMMER",
      redStreakBeforeLast: 3,
      volumeVsAverage: "HIGH",
      redCandlesBrokeSma200: false,
      lastCandle: {
        color: "GREEN",
        open: 560,
        high: 562,
        low: 552,
        close: 561,
        volume: 90_000_000,
        upperWickToBody: 0.5,
        lowerWickToBody: 4.0,
      },
    });
    const hourlyConfirm = makeFacts({
      slot: "SIGNAL",
      timeframe: "H1",
      lastCandle: {
        color: "GREEN",
        open: 560,
        high: 563,
        low: 559,
        close: 562.5,
        volume: 25_000_000,
        upperWickToBody: 0.2,
        lowerWickToBody: 0.2,
      },
      candlePattern: "STRONG_GREEN",
      closedAboveCeiling: true,
      farFromSma40: false,
    });

    const floorRes = evaluateCardonaSetups({
      facts: [hourlyConfirm, dailyFloor],
      inputs: { signalCandleClosed: true, eventWithinOptionLife: false },
    });
    const floorEval = floorRes.evaluations.find((e) => e.setupId === "STRONG_FLOOR_CALL");
    expect(floorEval?.grade).toBe("A");

    const dailyCeiling = makeFacts({
      slot: "CONTEXT",
      timeframe: "D1",
      sma100VsSma200: "BELOW",
      priceVsSma100: "BELOW",
      trendStructure: "LH_LL",
      candlePattern: "STRONG_RED",
      volumeVsAverage: "HIGH",
      lastCandle: {
        color: "RED",
        open: 540,
        high: 541,
        low: 532,
        close: 533,
        volume: 95_000_000,
        upperWickToBody: 0.2,
        lowerWickToBody: 0.1,
      },
    });
    const ceilingRes = evaluateCardonaSetups({
      facts: [makeFacts({ farFromSma40: false, candlePattern: "STRONG_RED" }), dailyCeiling],
      inputs: { signalCandleClosed: true, eventWithinOptionLife: false },
    });
    const ceilingEval = ceilingRes.evaluations.find((e) => e.setupId === "STRONG_CEILING_PUT");
    expect(ceilingEval?.grade).toBe("A");
  });

  it("uses 22–35 DTE window for a weekly Hanger signal", () => {
    const weeklyHanger = makeFacts({
      timeframe: "W1",
      lastClose: 600,
      sma40: 560, // +7.1% >= 4%
      priceVsSma40: "ABOVE",
      candlePattern: "HANGER",
    });
    const res = evaluateCardonaSetups({
      facts: [weeklyHanger],
      inputs: { signalCandleClosed: true, eventWithinOptionLife: false },
    });
    expect(res.best?.setupId).toBe("HANGER_PUT");
    expect(res.best?.dteRange).toEqual([22, 35]);
    expect(res.best?.suggestedHorizon).toBe("SWING");
  });

  it("diagnoses BEARISH 3-chart trend and SUPPORTS_PUTS when SPY is below PM40/PM100 (even without PM200 visible)", () => {
    // Reproduces real user NVDA 1H + NVDA D1 + SPY D1 screenshots
    const nvda1h = makeFacts({
      slot: "SIGNAL",
      symbol: "NVDA",
      timeframe: "H1",
      lastClose: 143.9,
      sma40: 126.58,
      sma20VsSma40: "ABOVE",
      priceVsSma40: "ABOVE",
      farFromSma40: true,
      candlePattern: "NONE",
      lastCandle: {
        color: "RED",
        open: 144,
        high: 144.3,
        low: 143.6,
        close: 143.9,
        volume: 8_000_000,
        upperWickToBody: 0.4,
        lowerWickToBody: 0.3,
      },
      nearCeiling: true,
      volumeVsAverage: "LOW",
      volumeVsPreviousRatio: 0.9,
    });
    const nvdaDaily = makeFacts({
      slot: "CONTEXT",
      symbol: "NVDA",
      timeframe: "D1",
      lastClose: 141.12,
      priceVsSma40: "BELOW",
      priceVsSma100: "BELOW",
      sma100VsSma200: "BELOW",
      trendStructure: "LH_LL",
      candlePattern: "NONE",
      farFromSma40: false,
    });
    const spyDaily = makeFacts({
      slot: "MARKET",
      symbol: "SPY",
      timeframe: "D1",
      lastClose: 689.53,
      sma20: 720.1,
      sma40: 733.95,
      sma100: 754.3,
      sma200: null,
      sma20VsSma40: "BELOW",
      priceVsSma40: "BELOW",
      priceVsSma100: "BELOW",
      priceVsSma200: "NOT_VISIBLE",
      trendStructure: "LH_LL",
      candlePattern: "NONE",
    });

    const res = evaluateCardonaSetups({
      facts: [nvda1h, nvdaDaily, spyDaily],
      inputs: { signalCandleClosed: true, eventWithinOptionLife: false },
    });

    expect(res.marketFilter.status).toBe("SUPPORTS_PUTS");
    expect(res.trendDiagnosis).toBeDefined();
    expect(res.trendDiagnosis!.overallBias).toBe("BEARISH");
    expect(res.trendDiagnosis!.preferredSide).toBe("PUT");
    expect(res.trendDiagnosis!.perChart).toHaveLength(3);
    expect(res.trendDiagnosis!.whyNotPut).toContain("PUT");
    expect(res.trendDiagnosis!.whyNotCall).toContain("CALL");
    expect(res.trendDiagnosis!.whatToWaitFor.length).toBeGreaterThan(20);
  });

  it("activates STRONG_CEILING_PUT on bear-market pullback under PM200+PM40 even while lagging PM100 is still above PM200 (capped B when volume is low)", () => {
    const nvda1h = makeFacts({
      slot: "SIGNAL",
      symbol: "NVDA",
      timeframe: "H1",
      lastClose: 141.02,
      sma40: 130.58,
      sma20VsSma40: "ABOVE",
      priceVsSma40: "ABOVE",
      farFromSma40: true,
      nearCeiling: true,
      candlePattern: "NONE",
      volumeVsAverage: "LOW",
      volumeVsPreviousRatio: 0.8,
      lastCandle: {
        color: "RED",
        open: 141.49,
        high: 141.51,
        low: 140.92,
        close: 141.02,
        volume: 1_870_000,
        upperWickToBody: 0.1,
        lowerWickToBody: 0.2,
      },
    });
    const nvdaDailyLowVol = makeFacts({
      slot: "CONTEXT",
      symbol: "NVDA",
      timeframe: "D1",
      lastClose: 140.96,
      sma40: null,
      sma100VsSma200: "ABOVE", // lagging PM100 hasn't crossed below PM200 yet!
      priceVsSma20: "TOUCHING",
      priceVsSma40: "BELOW",
      priceVsSma100: "BELOW",
      priceVsSma200: "BELOW",
      redCandlesBrokeSma200: true,
      trendStructure: "LH_LL",
      candlePattern: "NONE",
      volumeVsAverage: "LOW",
      volumeVsPreviousRatio: 0.6,
      nearCeiling: false,
      farFromSma40: false,
    });

    const lowVolRes = evaluateCardonaSetups({
      facts: [nvda1h, nvdaDailyLowVol],
      inputs: { signalCandleClosed: true, eventWithinOptionLife: false },
    });
    const ceilingLow = lowVolRes.evaluations.find((e) => e.setupId === "STRONG_CEILING_PUT");
    expect(ceilingLow?.grade).toBe("B");
    expect(ceilingLow?.warnings.some((w) => w.toLowerCase().includes("volumen bajo"))).toBe(true);

    // Same setup WITH high selling volume -> promotes cleanly to Grade A
    const highVolRes = evaluateCardonaSetups({
      facts: [
        nvda1h,
        { ...nvdaDailyLowVol, volumeVsAverage: "HIGH", volumeVsPreviousRatio: 2.1 },
      ],
      inputs: { signalCandleClosed: true, eventWithinOptionLife: false },
    });
    const ceilingHigh = highVolRes.evaluations.find((e) => e.setupId === "STRONG_CEILING_PUT");
    expect(ceilingHigh?.grade).toBe("A");
  });

  it("detects Daily Hanger on CONTEXT and caps 5-bar recent Hanger with low volume at Grade B", () => {
    // 1) Daily Hanger on CONTEXT (Cardona 'Hanger del diario')
    const spy1h = makeFacts({
      slot: "SIGNAL",
      symbol: "SPY",
      timeframe: "H1",
      priceVsSma40: "BELOW",
      farFromSma40: false,
      candlePattern: "NONE",
      lastCandle: { ...makeFacts().lastCandle, upperWickToBody: 0.3 },
    });
    const spyDailyHanger = makeFacts({
      slot: "CONTEXT",
      symbol: "SPY",
      timeframe: "D1",
      nearCeiling: true,
      candlePattern: "HANGER",
      volumeVsAverage: "HIGH",
      volumeVsPreviousRatio: 2.0,
      greenStreakBeforeLast: 3,
      redCandlesBrokeSma200: false,
    });
    const dailyRes = evaluateCardonaSetups({
      facts: [spy1h, spyDailyHanger],
      inputs: { signalCandleClosed: true, eventWithinOptionLife: false },
    });
    const hangerDaily = dailyRes.evaluations.find((e) => e.setupId === "HANGER_PUT");
    expect(hangerDaily?.grade).toBe("A");
    expect(hangerDaily?.dteRange).toEqual([15, 21]);

    // 2) Recent Hanger within last 5 hourly bars + low volume -> capped at Grade B
    const recentLowVol = makeFacts({
      candlePattern: "NONE",
      recentHangerWithin5Bars: true,
      volumeVsAverage: "LOW",
      volumeVsPreviousRatio: 0.7,
      lastCandle: { ...makeFacts().lastCandle, upperWickToBody: 0.3 },
    });
    const recentRes = evaluateCardonaSetups({
      facts: [recentLowVol],
      inputs: { signalCandleClosed: true, eventWithinOptionLife: false },
    });
    const hangerRecent = recentRes.evaluations.find((e) => e.setupId === "HANGER_PUT");
    expect(hangerRecent?.grade).toBe("B");
    expect(hangerRecent?.warnings.some((w) => w.toLowerCase().includes("volumen bajo"))).toBe(true);
  });
});

describe("computeSetupPerformance — journal expectancy in R", () => {
  it("computes win rate, avg win/loss R, expectancy R, and flags <20 trades as insufficient sample", () => {
    const mkTrade = (pnl: number, risk: number, setupId: OptionsTradeRecord["setup_id"]) =>
      ({
        status: "CLOSED",
        setup_id: setupId,
        total_planned_risk_usd: risk,
        max_risk_usd: risk,
        realized_pnl_usd: pnl,
      }) as OptionsTradeRecord;

    const trades = [
      mkTrade(50, 25, "HANGER_PUT"), // +2R
      mkTrade(25, 25, "HANGER_PUT"), // +1R
      mkTrade(-25, 25, "HANGER_PUT"), // -1R
      mkTrade(-25, 25, "HANGER_PUT"), // -1R
    ];
    const stats = computeSetupPerformance(trades);
    expect(stats).toHaveLength(1);
    expect(stats[0].setupId).toBe("HANGER_PUT");
    expect(stats[0].winRatePct).toBe(50);
    expect(stats[0].avgWinR).toBe(1.5);
    expect(stats[0].avgLossR).toBe(1);
    // 0.5 * 1.5 - 0.5 * 1.0 = +0.25R
    expect(stats[0].expectancyR).toBe(0.25);
    expect(stats[0].netRealizedPnlUsd).toBe(25);
    expect(stats[0].insufficientSample).toBe(true);
  });
});
