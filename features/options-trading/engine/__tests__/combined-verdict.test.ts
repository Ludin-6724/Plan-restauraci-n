import { describe, expect, it } from "vitest";
import type {
  ComputedContractMetrics,
  QuantEvaluationResult,
  SetupEvaluation,
  VerticalSpreadSuggestion,
} from "../../types";
import { buildCombinedVerdict, isTradeableAction } from "../combined-verdict";
import { buildStagedExitPlan } from "../cardona-playbook";

function makeSetup(overrides: Partial<SetupEvaluation> = {}): SetupEvaluation {
  return {
    setupId: "HANGER_PUT",
    label: "Hanger en techo (put)",
    direction: "BEARISH",
    grade: "A",
    score: 0.85,
    conditions: [],
    blockers: [],
    warnings: [],
    suggestedHorizon: "SHORT",
    dteRange: [15, 21],
    expectedMove: "2–5 días",
    targetUnderlyingPrice: 575,
    invalidationUnderlyingPrice: 598,
    exitPlan: buildStagedExitPlan("BEARISH"),
    ...overrides,
  };
}

function makeContract(midPrice: number): ComputedContractMetrics {
  return {
    optionType: "PUT",
    strike: 590,
    bid: midPrice - 0.02,
    ask: midPrice + 0.02,
    last: midPrice,
    delta: -0.5,
    theta: -0.08,
    gamma: 0.02,
    vega: 0.25,
    isQuotable: true,
    midPrice,
    limitOrderPrice: midPrice,
    spreadAbs: 0.04,
    spreadPct: 1,
    intrinsicValue: 0,
    extrinsicValue: midPrice,
    thetaDeltaRatioRaw: 0.16,
    thetaDeltaNorm100: 0.03,
    dailyThetaBurnPct: 2,
    breakevenPrice: 590 - midPrice,
    breakevenMovePct: 1,
    thetaShareOf1dMovePct: 5,
  };
}

function makeSpread(debitUsd: number): VerticalSpreadSuggestion {
  const debitPerShare = debitUsd / 100;
  return {
    strategyType: "BEAR_PUT_SPREAD",
    longLeg: makeContract(5),
    shortLeg: makeContract(5 - debitPerShare),
    width: 1,
    netDebitPerShare: debitPerShare,
    netDebitUsd: debitUsd,
    maxProfitPerShare: 1 - debitPerShare,
    maxProfitUsd: 100 - debitUsd,
    rewardToRiskRatio: (100 - debitUsd) / debitUsd,
    netDelta: -0.1,
    netTheta: -0.01,
    netVega: 0.02,
    netGamma: 0.002,
    combinedSpreadAbs: 0.06,
    breakevenPrice: 590 - debitPerShare,
    costReductionPct: 90,
    thetaReductionPct: 85,
    vegaReductionPct: 90,
    narrowChainWarning: null,
  };
}

function makeEval(
  verdict: QuantEvaluationResult["verdict"],
  opts: { singlePrice?: number; spreadUsd?: number | null; direction?: "BULLISH" | "BEARISH" } = {}
): QuantEvaluationResult {
  const direction = opts.direction ?? "BEARISH";
  return {
    engineVersion: "1.2.0",
    direction,
    horizon: "SHORT",
    verdict,
    recommendedStrategy:
      verdict === "RED" ? "BLOCKED" : verdict === "AMBER" ? "BEAR_PUT_SPREAD" : "LONG_PUT",
    reasons: [],
    executionWarnings: [],
    vwapDistancePct: 0,
    expected1dMovePct: 1,
    optimalContract: makeContract(opts.singlePrice ?? 0.2),
    verticalSpread: opts.spreadUsd === null ? null : makeSpread(opts.spreadUsd ?? 20),
    verticalSpreadUnavailableReason: opts.spreadUsd === null ? "No OTM strikes" : null,
    allCalls: [],
    allPuts: [],
  };
}

describe("combined-verdict — Chart x Chain x Risk matrix", () => {
  it("blocks when no chart analysis exists (a perfect chain without setup is NOT a trade)", () => {
    const res = buildCombinedVerdict({
      setup: null,
      hasChartAnalysis: false,
      evaluation: makeEval("GREEN"),
      chainDteDays: 18,
      maxRiskPerTradeUsd: 25,
    });
    expect(res.action).toBe("NO_TRADE");
    expect(isTradeableAction(res.action)).toBe(false);
  });

  it("handles the 3x3 matrix: A+GREEN=TRADE, A+AMBER=SPREAD_ONLY, B+GREEN=HALF_RISK_SPREAD, B+AMBER=PAPER_ONLY, C/RED=NO_TRADE", () => {
    // A + GREEN with affordable single ($20 <= $25)
    const aGreen = buildCombinedVerdict({
      setup: makeSetup({ grade: "A" }),
      hasChartAnalysis: true,
      evaluation: makeEval("GREEN", { singlePrice: 0.2, spreadUsd: 15 }),
      chainDteDays: 18,
      maxRiskPerTradeUsd: 25,
    });
    expect(aGreen.action).toBe("TRADE");
    expect(aGreen.effectiveMaxRiskUsd).toBe(25);
    expect(aGreen.requireSpread).toBe(false);

    // A + AMBER -> SPREAD_ONLY
    const aAmber = buildCombinedVerdict({
      setup: makeSetup({ grade: "A" }),
      hasChartAnalysis: true,
      evaluation: makeEval("AMBER", { singlePrice: 0.2, spreadUsd: 20 }),
      chainDteDays: 18,
      maxRiskPerTradeUsd: 25,
    });
    expect(aAmber.action).toBe("TRADE_SPREAD_ONLY");
    expect(aAmber.requireSpread).toBe(true);

    // B + GREEN -> HALF_RISK_SPREAD ($25 -> $12.50)
    const bGreen = buildCombinedVerdict({
      setup: makeSetup({ grade: "B" }),
      hasChartAnalysis: true,
      evaluation: makeEval("GREEN", { singlePrice: 0.2, spreadUsd: 12 }),
      chainDteDays: 18,
      maxRiskPerTradeUsd: 25,
    });
    expect(bGreen.action).toBe("TRADE_HALF_RISK_SPREAD");
    expect(bGreen.riskMultiplier).toBe(0.5);
    expect(bGreen.effectiveMaxRiskUsd).toBe(12.5);

    // B + AMBER -> PAPER_ONLY
    const bAmber = buildCombinedVerdict({
      setup: makeSetup({ grade: "B" }),
      hasChartAnalysis: true,
      evaluation: makeEval("AMBER", { spreadUsd: 12 }),
      chainDteDays: 18,
      maxRiskPerTradeUsd: 25,
    });
    expect(bAmber.action).toBe("PAPER_ONLY");
    expect(isTradeableAction(bAmber.action)).toBe(false);

    // C + GREEN -> NO_TRADE
    const cGreen = buildCombinedVerdict({
      setup: makeSetup({ grade: "C" }),
      hasChartAnalysis: true,
      evaluation: makeEval("GREEN"),
      chainDteDays: 18,
      maxRiskPerTradeUsd: 25,
    });
    expect(cGreen.action).toBe("NO_TRADE");

    // A + RED -> NO_TRADE
    const aRed = buildCombinedVerdict({
      setup: makeSetup({ grade: "A" }),
      hasChartAnalysis: true,
      evaluation: makeEval("RED"),
      chainDteDays: 18,
      maxRiskPerTradeUsd: 25,
    });
    expect(aRed.action).toBe("NO_TRADE");
  });

  it("forces SPREAD_ONLY when single option exceeds small-account risk, and NO_TRADE when even spread exceeds it", () => {
    const forcedSpread = buildCombinedVerdict({
      setup: makeSetup({ grade: "A" }),
      hasChartAnalysis: true,
      evaluation: makeEval("GREEN", { singlePrice: 4.5, spreadUsd: 24 }), // single=$450, spread=$24 <= $25
      chainDteDays: 18,
      maxRiskPerTradeUsd: 25,
    });
    expect(forcedSpread.action).toBe("TRADE_SPREAD_ONLY");
    expect(forcedSpread.requireSpread).toBe(true);

    const tooExpensive = buildCombinedVerdict({
      setup: makeSetup({ grade: "A" }),
      hasChartAnalysis: true,
      evaluation: makeEval("GREEN", { singlePrice: 4.5, spreadUsd: 60 }), // spread=$60 > $25
      chainDteDays: 18,
      maxRiskPerTradeUsd: 25,
    });
    expect(tooExpensive.action).toBe("NO_TRADE");
  });

  it("blocks DTE < 15, DTE below weekly signal clock, direction mismatch, and symbol mismatch", () => {
    const shortDte = buildCombinedVerdict({
      setup: makeSetup({ grade: "A" }),
      hasChartAnalysis: true,
      evaluation: makeEval("GREEN"),
      chainDteDays: 14,
      maxRiskPerTradeUsd: 25,
    });
    expect(shortDte.action).toBe("NO_TRADE");

    const weeklyClockTooShort = buildCombinedVerdict({
      setup: makeSetup({ grade: "A", dteRange: [22, 35], expectedMove: "2–4 semanas" }),
      hasChartAnalysis: true,
      evaluation: makeEval("GREEN"),
      chainDteDays: 16,
      maxRiskPerTradeUsd: 25,
    });
    expect(weeklyClockTooShort.action).toBe("NO_TRADE");

    const wrongDir = buildCombinedVerdict({
      setup: makeSetup({ grade: "A", direction: "BEARISH" }),
      hasChartAnalysis: true,
      evaluation: makeEval("GREEN", { direction: "BULLISH" }),
      chainDteDays: 18,
      maxRiskPerTradeUsd: 25,
    });
    expect(wrongDir.action).toBe("NO_TRADE");

    const wrongSymbol = buildCombinedVerdict({
      setup: makeSetup({ grade: "A" }),
      hasChartAnalysis: true,
      evaluation: makeEval("GREEN"),
      chainDteDays: 18,
      maxRiskPerTradeUsd: 25,
      chartSymbol: "SPY",
      chainSymbol: "QQQ",
    });
    expect(wrongSymbol.action).toBe("NO_TRADE");
  });
});
