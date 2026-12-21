import { describe, expect, it } from "vitest";
import { parseLocaleNumber } from "../number-normalizer";
import { buildPayoffChartData, singleExpirationReturnPct, spreadExpirationReturnPct } from "../payoff-curve";
import { evaluateOptionsChain, QUANT_THRESHOLDS } from "../quant-engine";
import { computePositionSizing } from "../position-sizing";
import {
  buildDiscardedAuditAlert,
  buildOpenTradeAlerts,
  getNyClock,
  isWithinNyMarketSweepWindow,
  nyWallTimeToUtc,
} from "../market-schedule";
import type { NormalizedOptionsChain } from "../../types";

/**
 * Real fixture transcribed from user's Interactive Brokers Desktop screenshot:
 * SPY Jan15'27 (28 DTE), Spot 727.44, VWAP 719.7113, IV 14.7%, IV Pctl 52w 57%.
 * Intentionally supplied in descending strike order (730 -> 723) matching the screenshot.
 */
const SPY_REAL_CHAIN: NormalizedOptionsChain = {
  brokerLayout: "IBKR_DESKTOP",
  symbol: "SPY",
  underlyingPrice: 727.44,
  vwap: 719.7113,
  expirationLabel: "Jan15'27",
  expirationDate: "2027-01-15",
  dteDays: 28,
  ivGeneralPct: 14.7,
  ivSeriesPct: 14.7,
  ivRank52w: 21,
  ivPercentile52w: 57,
  extractionConfidence: "high",
  ocrNotes: [],
  normalizationWarnings: [],
  rows: [
    {
      strike: 730,
      call: { bid: 11.58, ask: 11.65, last: 11.57, delta: 0.508, theta: -0.259, gamma: 0.013, vega: 0.806 },
      put: { bid: 12.3, ask: 12.38, last: 12.32, delta: -0.505, theta: -0.177, gamma: 0.014, vega: 0.803 },
    },
    {
      strike: 729,
      call: { bid: 12.16, ask: 12.26, last: 12.15, delta: 0.521, theta: -0.26, gamma: 0.013, vega: 0.804 },
      put: { bid: 11.87, ask: 11.95, last: 12.19, delta: -0.491, theta: -0.178, gamma: 0.014, vega: 0.801 },
    },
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
    {
      strike: 726,
      call: { bid: 13.96, ask: 14.14, last: 13.84, delta: 0.559, theta: -0.268, gamma: 0.013, vega: 0.796 },
      put: { bid: 10.68, ask: 10.76, last: 10.75, delta: -0.451, theta: -0.183, gamma: 0.013, vega: 0.795 },
    },
    {
      strike: 725,
      call: { bid: 14.61, ask: 14.75, last: 14.69, delta: 0.572, theta: -0.269, gamma: 0.013, vega: 0.794 },
      put: { bid: 10.31, ask: 10.39, last: 10.29, delta: -0.438, theta: -0.186, gamma: 0.013, vega: 0.794 },
    },
    {
      strike: 724,
      call: { bid: 15.25, ask: 15.44, last: 15.35, delta: 0.584, theta: -0.27, gamma: 0.012, vega: 0.791 },
      put: { bid: 9.95, ask: 10.03, last: 9.97, delta: -0.425, theta: -0.187, gamma: 0.013, vega: 0.791 },
    },
    {
      strike: 723,
      call: { bid: 15.93, ask: 16.11, last: 15.43, delta: 0.596, theta: -0.272, gamma: 0.012, vega: 0.789 },
      put: { bid: 9.62, ask: 9.71, last: 9.9, delta: -0.413, theta: -0.189, gamma: 0.013, vega: 0.789 },
    },
  ],
};

describe("number-normalizer", () => {
  it("normalizes European decimals, US decimals, percentages, and Unicode minus", () => {
    expect(parseLocaleNumber("-5,544")).toBe(-5.544);
    expect(parseLocaleNumber("262,5")).toBe(262.5);
    expect(parseLocaleNumber("14,7 %")).toBe(14.7);
    expect(parseLocaleNumber("1.670,25")).toBe(1670.25);
    expect(parseLocaleNumber("1,670.25")).toBe(1670.25);
    expect(parseLocaleNumber("727.44")).toBe(727.44);
    expect(parseLocaleNumber("\u22120,259")).toBe(-0.259);
    expect(parseLocaleNumber("1.670", { treatSingleDotThreeDigitsAsThousands: true })).toBe(1670);
    expect(parseLocaleNumber("—")).toBeNull();
    expect(parseLocaleNumber("N/A")).toBeNull();
  });
});

describe("quant-engine — real SPY Jan15'27 28 DTE chain", () => {
  it("approves BULLISH SWING as GREEN, avoids false high-price RED block, and emits VWAP warning", () => {
    const res = evaluateOptionsChain({
      chain: SPY_REAL_CHAIN,
      direction: "BULLISH",
      horizon: "SWING",
    });

    expect(res.verdict).toBe("GREEN");
    expect(res.recommendedStrategy).toBe("LONG_CALL");
    expect(res.optimalContract).not.toBeNull();
    expect([727, 728]).toContain(res.optimalContract!.strike);
    expect(res.optimalContract!.thetaDeltaNorm100).toBeLessThan(0.1);
    expect(res.optimalContract!.dailyThetaBurnPct).toBeLessThan(2.5);
    expect(res.optimalContract!.spreadPct).toBeLessThan(1.5);
    expect(res.vwapDistancePct).toBeGreaterThan(1.0);
    expect(res.executionWarnings.some((w) => w.code === "EXTENDED_ABOVE_VWAP")).toBe(true);
    // Ascending sort order preserved regardless of descending input
    expect(res.allCalls[0].strike).toBe(723);
    expect(res.allCalls[res.allCalls.length - 1].strike).toBe(730);
    // Narrow capture warning on spread because screenshot only reaches strike 730 (Delta 0.508)
    expect(res.verticalSpread?.narrowChainWarning).not.toBeNull();
  });

  it("approves BEARISH SWING as GREEN and selects 730 PUT with exact mid $12.34", () => {
    const res = evaluateOptionsChain({
      chain: SPY_REAL_CHAIN,
      direction: "BEARISH",
      horizon: "SWING",
    });

    expect(res.verdict).toBe("GREEN");
    expect(res.recommendedStrategy).toBe("LONG_PUT");
    expect(res.optimalContract?.strike).toBe(730);
    expect(res.optimalContract?.limitOrderPrice).toBe(12.34);
    expect(res.optimalContract?.dailyThetaBurnPct).toBeLessThan(2.0);
  });
});

describe("quant-engine — calibrated ETF vs single-stock thresholds", () => {
  it("approves a healthy single stock (22 DTE, IV 48%, thetaDeltaNorm 0.30%, burn 4.0%) as GREEN", () => {
    const chain: NormalizedOptionsChain = {
      brokerLayout: "IBKR_DESKTOP",
      symbol: "NVDA",
      underlyingPrice: 200,
      vwap: 199.5,
      expirationLabel: "Jan10'27",
      expirationDate: "2027-01-10",
      dteDays: 22,
      ivGeneralPct: 48,
      ivSeriesPct: 48,
      ivRank52w: 35,
      ivPercentile52w: 45,
      extractionConfidence: "high",
      ocrNotes: [],
      normalizationWarnings: [],
      rows: [
        {
          strike: 200,
          call: { bid: 7.9, ask: 8.1, last: 8.0, delta: 0.53, theta: -0.32, gamma: 0.02, vega: 0.16 },
          put: null,
        },
        {
          strike: 215,
          call: { bid: 2.35, ask: 2.45, last: 2.4, delta: 0.25, theta: -0.22, gamma: 0.015, vega: 0.12 },
          put: null,
        },
      ],
    };

    const res = evaluateOptionsChain({ chain, direction: "BULLISH", horizon: "SWING" });
    expect(res.optimalContract!.thetaDeltaNorm100).toBeLessThanOrEqual(
      QUANT_THRESHOLDS.thetaDeltaNormGreenMax
    );
    expect(res.optimalContract!.dailyThetaBurnPct).toBeLessThanOrEqual(
      QUANT_THRESHOLDS.dailyThetaBurnGreenMax
    );
    expect(res.verdict).toBe("GREEN");
  });

  it("triggers AMBER and builds Bull Call Spread automatically when IV Percentile > 65%", () => {
    const chain: NormalizedOptionsChain = {
      brokerLayout: "IBKR_DESKTOP",
      symbol: "AMD",
      underlyingPrice: 100,
      vwap: 99.8,
      expirationLabel: "Jan08'27",
      expirationDate: "2027-01-08",
      dteDays: 21,
      ivGeneralPct: 68,
      ivSeriesPct: 68,
      ivRank52w: 72,
      ivPercentile52w: 78,
      extractionConfidence: "high",
      ocrNotes: [],
      normalizationWarnings: [],
      rows: [
        {
          strike: 100,
          call: { bid: 4.45, ask: 4.55, last: 4.5, delta: 0.54, theta: -0.16, gamma: 0.03, vega: 0.19 },
          put: null,
        },
        {
          strike: 105,
          call: { bid: 2.45, ask: 2.55, last: 2.5, delta: 0.36, theta: -0.14, gamma: 0.025, vega: 0.16 },
          put: null,
        },
        {
          strike: 110,
          call: { bid: 1.55, ask: 1.65, last: 1.6, delta: 0.25, theta: -0.11, gamma: 0.02, vega: 0.13 },
          put: null,
        },
      ],
    };

    const res = evaluateOptionsChain({ chain, direction: "BULLISH", horizon: "SWING" });
    expect(res.verdict).toBe("AMBER");
    expect(res.recommendedStrategy).toBe("BULL_CALL_SPREAD");
    expect(res.reasons.some((r) => r.code === "HIGH_IV_CRUSH_RISK")).toBe(true);
    expect(res.verticalSpread).not.toBeNull();
    expect(res.verticalSpread!.longLeg.strike).toBe(100);
    expect(res.verticalSpread!.shortLeg.strike).toBe(110);
    expect(res.verticalSpread!.netDebitPerShare).toBe(2.9);
    expect(res.verticalSpread!.maxProfitUsd).toBe(710);
    expect(res.verticalSpread!.costReductionPct).toBeCloseTo(35.6, 1);
    expect(res.verticalSpread!.thetaReductionPct).toBeCloseTo(68.8, 1);
    expect(res.verticalSpread!.vegaReductionPct).toBeCloseTo(68.4, 1);
    expect(res.verticalSpread!.narrowChainWarning).toBeNull();
  });

  it("triggers AMBER when thetaDeltaNorm is in (0.35%, 0.75%] or burn is in (4.5%, 10%]", () => {
    const chain: NormalizedOptionsChain = {
      brokerLayout: "IBKR_TWS_CLASSIC",
      symbol: "TSLA",
      underlyingPrice: 200,
      vwap: 200,
      expirationLabel: "Jan15'27",
      expirationDate: "2027-01-15",
      dteDays: 22,
      ivGeneralPct: 58,
      ivSeriesPct: 58,
      ivRank52w: 50,
      ivPercentile52w: 55,
      extractionConfidence: "high",
      ocrNotes: [],
      normalizationWarnings: [],
      rows: [
        {
          strike: 200,
          // thetaDeltaNorm = (0.52 / (0.52 * 200)) * 100 = 0.50% -> AMBER
          // burn = (0.52 / 7.50) * 100 = 6.93% -> AMBER
          call: { bid: 7.4, ask: 7.6, last: 7.5, delta: 0.52, theta: -0.52, gamma: 0.025, vega: 0.14 },
          put: null,
        },
      ],
    };

    const res = evaluateOptionsChain({ chain, direction: "BULLISH", horizon: "SWING" });
    expect(res.verdict).toBe("AMBER");
    expect(res.reasons.some((r) => r.code === "MODERATE_THETA_DRAG")).toBe(true);
    expect(res.reasons.some((r) => r.code === "MODERATE_THETA_BURN")).toBe(true);
    // No OTM strike present -> never fabricates a spread
    expect(res.verticalSpread).toBeNull();
    expect(res.verticalSpreadUnavailableReason).not.toBeNull();
  });

  it("blocks in RED for <= 3 DTE with IV > 70%, > 0.75% theta drag, > 10% burn, or > 10% spread", () => {
    const chain: NormalizedOptionsChain = {
      brokerLayout: "IBKR_DESKTOP",
      symbol: "MSTR",
      underlyingPrice: 150,
      vwap: 150,
      expirationLabel: "Dec20'26",
      expirationDate: "2026-12-20",
      dteDays: 2,
      ivGeneralPct: 88,
      ivSeriesPct: 88,
      ivRank52w: 90,
      ivPercentile52w: 92,
      extractionConfidence: "high",
      ocrNotes: [],
      normalizationWarnings: [],
      rows: [
        {
          strike: 150,
          // spread = 0.60 / 4.30 = 13.95% (>10%)
          // thetaDeltaNorm = (0.95 / (0.50 * 150)) * 100 = 1.267% (>0.75%)
          // dailyThetaBurn = (0.95 / 4.30) * 100 = 22.09% (>10%)
          call: { bid: 4.0, ask: 4.6, last: 4.3, delta: 0.5, theta: -0.95, gamma: 0.06, vega: 0.05 },
          put: null,
        },
      ],
    };

    const res = evaluateOptionsChain({ chain, direction: "BULLISH", horizon: "INTRADAY" });
    expect(res.verdict).toBe("RED");
    expect(res.recommendedStrategy).toBe("BLOCKED");
    const codes = res.reasons.map((r) => r.code);
    expect(codes).toContain("LOW_DTE_HIGH_IV");
    expect(codes).toContain("SEVERE_THETA_DRAG");
    expect(codes).toContain("SEVERE_THETA_BURN");
    expect(codes).toContain("ILLIQUID_SPREAD");
  });

  it("enforces the personal >= 15 DTE floor in RED across all horizons", () => {
    const chain14: NormalizedOptionsChain = {
      ...SPY_REAL_CHAIN,
      dteDays: 14,
    };
    for (const horizon of ["INTRADAY", "SHORT", "SWING"] as const) {
      const res = evaluateOptionsChain({ chain: chain14, direction: "BEARISH", horizon });
      expect(res.verdict).toBe("RED");
      expect(res.recommendedStrategy).toBe("BLOCKED");
      expect(res.reasons.some((r) => r.code === "DTE_INCOMPATIBLE_WITH_HORIZON")).toBe(true);
    }

    const chain15: NormalizedOptionsChain = {
      ...SPY_REAL_CHAIN,
      dteDays: 15,
    };
    const shortOk = evaluateOptionsChain({ chain: chain15, direction: "BEARISH", horizon: "SHORT" });
    expect(shortOk.verdict).toBe("GREEN");
  });

  it("prefers an affordable vertical spread within maxSpreadDebitUsd for small accounts", () => {
    const chain: NormalizedOptionsChain = {
      ...SPY_REAL_CHAIN,
      dteDays: 18,
    };
    const res = evaluateOptionsChain({
      chain,
      direction: "BEARISH",
      horizon: "SHORT",
      maxSpreadDebitUsd: 50,
    });
    expect(res.verticalSpread).not.toBeNull();
    // 730/729 PUT spread debit is 12.34 - 11.91 = $0.43 ($43 <= $50 budget)
    expect(res.verticalSpread!.longLeg.strike).toBe(730);
    expect(res.verticalSpread!.shortLeg.strike).toBe(729);
    expect(res.verticalSpread!.netDebitUsd).toBeLessThanOrEqual(50);
  });
});

describe("position-sizing — invalidation_underlying_price gate", () => {
  it("rejects invalidation on the wrong side of spot", () => {
    const bullBad = computePositionSizing({
      direction: "BULLISH",
      underlyingPrice: 727.44,
      invalidationUnderlyingPrice: 730,
      entryMidPrice: 12.82,
      netDelta: 0.534,
      netGamma: 0.013,
      spreadSlippageBuffer: 0.09,
      maxRiskUsd: 500,
      sizingMode: "stop_estimated",
      maxContractsHardLimit: 10,
    });
    expect(bullBad.valid).toBe(false);

    const bearBad = computePositionSizing({
      direction: "BEARISH",
      underlyingPrice: 727.44,
      invalidationUnderlyingPrice: 720,
      entryMidPrice: 12.34,
      netDelta: -0.505,
      netGamma: 0.014,
      spreadSlippageBuffer: 0.08,
      maxRiskUsd: 500,
      sizingMode: "stop_estimated",
      maxContractsHardLimit: 10,
    });
    expect(bearBad.valid).toBe(false);
  });

  it("caps cheap OTM contract counts to prevent over-leverage and calculates +40%/+50% partial targets", () => {
    const cheapOtm = computePositionSizing({
      direction: "BULLISH",
      underlyingPrice: 100,
      invalidationUnderlyingPrice: 99,
      entryMidPrice: 0.4,
      netDelta: 0.15,
      netGamma: 0.02,
      spreadSlippageBuffer: 0.02,
      maxRiskUsd: 200,
      sizingMode: "stop_estimated",
      maxContractsHardLimit: 100,
    });

    expect(cheapOtm.valid).toBe(true);
    // Overnight cap = floor((200 * 2.5) / 40) = 12, instead of reckless lot explosion
    expect(cheapOtm.recommendedContracts).toBeLessThanOrEqual(12);
    expect(cheapOtm.partialTargetPrice40).toBe(0.56);
    expect(cheapOtm.partialTargetPrice50).toBe(0.6);
  });

  it("disables opening when 1 contract exceeds maxRiskUsd", () => {
    const tooBig = computePositionSizing({
      direction: "BULLISH",
      underlyingPrice: 727.44,
      invalidationUnderlyingPrice: 720,
      entryMidPrice: 12.82,
      netDelta: 0.534,
      netGamma: 0.013,
      spreadSlippageBuffer: 0.09,
      maxRiskUsd: 150,
      sizingMode: "stop_estimated",
      maxContractsHardLimit: 10,
    });
    expect(tooBig.valid).toBe(false);
    expect(tooBig.recommendedContracts).toBe(0);
  });
});

describe("market-schedule — NY market sweep window & alerts", () => {
  it("enforces Mon-Fri 09:30-16:15 America/New_York sweep window", () => {
    // 2026-12-18 is Friday (EST = UTC-5)
    expect(isWithinNyMarketSweepWindow(nyWallTimeToUtc(2026, 12, 18, 9, 15))).toBe(false);
    expect(isWithinNyMarketSweepWindow(nyWallTimeToUtc(2026, 12, 18, 9, 30))).toBe(true);
    expect(isWithinNyMarketSweepWindow(nyWallTimeToUtc(2026, 12, 18, 16, 15))).toBe(true);
    expect(isWithinNyMarketSweepWindow(nyWallTimeToUtc(2026, 12, 18, 16, 30))).toBe(false);
    // Saturday 2026-12-19
    expect(isWithinNyMarketSweepWindow(nyWallTimeToUtc(2026, 12, 19, 11, 0))).toBe(false);
  });

  it("schedules 3 OPEN alerts and skips weekends for < 5 DTE Gamma/Theta red zone", () => {
    const openedAt = nyWallTimeToUtc(2026, 12, 18, 10, 0); // Fri 10:00 ET
    const alerts = buildOpenTradeAlerts({
      tradeId: "trade-1",
      symbol: "SPY",
      strikeLabel: "728C",
      horizon: "SWING",
      dteAtOpen: 28,
      expirationDate: "2027-01-15", // 5 days before = Sun Jan 10 -> rolls back to Fri Jan 8 09:35 ET
      entryPrice: 12.82,
      invalidationUnderlyingPrice: 722.5,
      partialTargetPrice40: 17.95,
      partialTargetPrice50: 19.23,
      openedAt,
    });

    expect(alerts.map((a) => a.alertType)).toEqual([
      "ANTI_THETA_30PCT",
      "PARTIAL_TAKE_PROFIT",
      "GAMMA_THETA_RED_ZONE",
    ]);

    const redZoneNy = getNyClock(new Date(alerts[2].scheduledFor));
    expect(redZoneNy.dateISO).toBe("2027-01-08");
    expect(redZoneNy.hour).toBe(9);
    expect(redZoneNy.minute).toBe(35);
    // Verify enriched Web Push bodies carry exact +45% ($18.59), invalidation ($722.50), and PROHIBIDO rules
    expect(alerts[0].body).toContain("$722.50");
    expect(alerts[0].body).toContain("PROHIBIDO");
    expect(alerts[1].title).toContain("$18.59");
    expect(alerts[1].body).toContain("$18.59");
    expect(alerts[1].body).toContain("$722.50");
    expect(alerts[2].body).toContain("$722.50");
  });

  it("schedules DISCARDED audit at 16:05 ET same day or next Monday if after 16:05 ET Friday", () => {
    const beforeClose = buildDiscardedAuditAlert({
      tradeId: "disc-1",
      symbol: "SPY",
      strikeLabel: "728C",
      discardedAt: nyWallTimeToUtc(2026, 12, 18, 11, 0),
    });
    const sameDayNy = getNyClock(new Date(beforeClose.scheduledFor));
    expect(sameDayNy.dateISO).toBe("2026-12-18");
    expect(sameDayNy.hour).toBe(16);
    expect(sameDayNy.minute).toBe(5);

    const afterCloseFriday = buildDiscardedAuditAlert({
      tradeId: "disc-2",
      symbol: "SPY",
      strikeLabel: "728C",
      discardedAt: nyWallTimeToUtc(2026, 12, 18, 16, 10),
    });
    const nextMondayNy = getNyClock(new Date(afterCloseFriday.scheduledFor));
    expect(nextMondayNy.dateISO).toBe("2026-12-21");
    expect(nextMondayNy.hour).toBe(16);
    expect(nextMondayNy.minute).toBe(5);
  });
});

describe("payoff-curve — deterministic SVG expiration return curves", () => {
  it("computes -100% floor, exact 0% break-even, and spread max return ceiling", () => {
    const bull = evaluateOptionsChain({
      chain: SPY_REAL_CHAIN,
      direction: "BULLISH",
      horizon: "SWING",
    });

    const single = bull.optimalContract!;
    const spread = bull.verticalSpread!;

    expect(
      singleExpirationReturnPct({
        direction: "BULLISH",
        strike: single.strike,
        midPrice: single.midPrice,
        underlyingAtExpiry: single.strike - 5,
      })
    ).toBe(-100);

    expect(
      singleExpirationReturnPct({
        direction: "BULLISH",
        strike: single.strike,
        midPrice: single.midPrice,
        underlyingAtExpiry: single.breakevenPrice,
      })
    ).toBeCloseTo(0, 1);

    const spreadAtCap = spreadExpirationReturnPct({
      direction: "BULLISH",
      longStrike: spread.longLeg.strike,
      shortStrike: spread.shortLeg.strike,
      netDebitPerShare: spread.netDebitPerShare,
      underlyingAtExpiry: spread.shortLeg.strike + 10,
    });
    const expectedCap = ((spread.width - spread.netDebitPerShare) / spread.netDebitPerShare) * 100;
    expect(spreadAtCap).toBeCloseTo(expectedCap, 1);

    const data = buildPayoffChartData({
      direction: "BULLISH",
      underlyingPrice: SPY_REAL_CHAIN.underlyingPrice,
      single,
      spread,
      invalidationPrice: 721,
    });

    expect(data.invalidationPrice).toBe(721);
    expect(data.xMin).toBeLessThan(721);
    expect(data.xMax).toBeGreaterThan(single.breakevenPrice);
    expect(data.spreadMaxReturnPct).toBeCloseTo(expectedCap, 0);
    expect(data.points.length).toBeGreaterThan(50);
  });
});
