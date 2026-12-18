import { describe, expect, it } from "vitest";
import {
  buildIbkrOrderTicket,
  buildSecondCapturePrompt,
  compareChainSnapshots,
} from "../ibkr-ticket";
import { evaluateOptionsChain } from "../quant-engine";
import type { NormalizedOptionsChain } from "../../types";

const HEALTHY_AMZN_28DTE: NormalizedOptionsChain = {
  brokerLayout: "IBKR_DESKTOP",
  symbol: "AMZN",
  underlyingPrice: 263.0,
  vwap: 262.1,
  expirationLabel: "JAN 15 '27",
  expirationDate: "2027-01-15",
  dteDays: 28,
  ivGeneralPct: 32.0,
  ivSeriesPct: 32.5,
  ivRank52w: 35,
  ivPercentile52w: 42,
  isDelayedData: true,
  extractionConfidence: "high",
  ocrNotes: [],
  normalizationWarnings: [],
  rows: [
    {
      strike: 262.5,
      call: { bid: 9.7, ask: 9.9, last: 9.8, delta: 0.55, theta: -0.18, gamma: 0.02, vega: 0.31 },
      put: { bid: 8.6, ask: 8.8, last: 8.7, delta: -0.45, theta: -0.15, gamma: 0.02, vega: 0.31 },
    },
    {
      strike: 270.0,
      call: { bid: 6.1, ask: 6.3, last: 6.2, delta: 0.38, theta: -0.16, gamma: 0.018, vega: 0.28 },
      put: { bid: 12.6, ask: 12.9, last: 12.75, delta: -0.62, theta: -0.14, gamma: 0.018, vega: 0.28 },
    },
    {
      strike: 277.5,
      call: { bid: 3.5, ask: 3.7, last: 3.6, delta: 0.24, theta: -0.13, gamma: 0.014, vega: 0.23 },
      put: { bid: 17.8, ask: 18.2, last: 18.0, delta: -0.76, theta: -0.11, gamma: 0.014, vega: 0.23 },
    },
  ],
};

const RISKY_AMZN_4DTE: NormalizedOptionsChain = {
  ...HEALTHY_AMZN_28DTE,
  expirationLabel: "DEC 22 '26",
  expirationDate: "2026-12-22",
  dteDays: 4,
  ivSeriesPct: 74.0,
  ivPercentile52w: 78,
  isDelayedData: true,
  rows: [
    {
      strike: 262.5,
      call: { bid: 5.2, ask: 5.8, last: 5.5, delta: 0.54, theta: -0.82, gamma: 0.05, vega: 0.12 },
      put: { bid: 4.9, ask: 5.5, last: 5.2, delta: -0.46, theta: -0.78, gamma: 0.05, vega: 0.12 },
    },
    {
      strike: 270.0,
      call: { bid: 2.1, ask: 2.5, last: 2.3, delta: 0.28, theta: -0.62, gamma: 0.04, vega: 0.1 },
      put: { bid: 9.2, ask: 9.8, last: 9.5, delta: -0.72, theta: -0.58, gamma: 0.04, vega: 0.1 },
    },
  ],
};

describe("ibkr-ticket — copy-ready IBKR order guide & 2nd capture comparison", () => {
  it("builds a complete SINGLE Limit ticket with +45% Profit Taker, OFF Stop Loss, live sizing, and Delayed Data flag", () => {
    const evaluation = evaluateOptionsChain({
      chain: HEALTHY_AMZN_28DTE,
      direction: "BULLISH",
      horizon: "SWING",
    });

    expect(evaluation.verdict).toBe("GREEN");
    expect(evaluation.executionWarnings.some((w) => w.code === "DELAYED_DATA")).toBe(true);

    const ticket = buildIbkrOrderTicket({
      chain: HEALTHY_AMZN_28DTE,
      evaluation,
      selectedMode: "SINGLE",
      invalidationPrice: 259.5,
      maxRiskUsd: 400,
    });

    expect(ticket).not.toBeNull();
    expect(ticket!.isBlocked).toBe(false);
    expect(ticket!.orderType).toBe("Limit");
    expect(ticket!.limitPrice).toBe(9.8);
    expect(ticket!.profitTaker.attachEnabled).toBe(true);
    expect(ticket!.profitTaker.price).toBe(14.21); // 9.80 * 1.45
    expect(ticket!.stopLoss.attachEnabled).toBe(false);
    expect(ticket!.stopLoss.underlyingAlertPrice).toBe(259.5);
    expect(ticket!.quantity).toBeGreaterThanOrEqual(1);
    expect(ticket!.isDelayedData).toBe(true);
    expect(ticket!.copyableSummary).toContain("Order Type: Limit");
    expect(ticket!.copyableSummary).toContain("Delayed Data");
  });

  it("builds a SPREAD Combo ticket with net debit Limit and +45% Profit Taker", () => {
    const evaluation = evaluateOptionsChain({
      chain: HEALTHY_AMZN_28DTE,
      direction: "BULLISH",
      horizon: "SWING",
    });

    const ticket = buildIbkrOrderTicket({
      chain: HEALTHY_AMZN_28DTE,
      evaluation,
      selectedMode: "SPREAD",
      invalidationPrice: null,
      maxRiskUsd: 300,
    });

    expect(ticket).not.toBeNull();
    expect(ticket!.mode).toBe("SPREAD");
    expect(ticket!.actionLabel).toContain("Combo Vertical");
    expect(ticket!.contractLabel).toContain("BUY AMZN 262.5 Call / SELL 277.5 Call");
    expect(ticket!.limitPrice).toBe(6.2); // 9.80 - 3.60
    expect(ticket!.profitTaker.price).toBe(8.99); // 6.20 * 1.45
    expect(ticket!.quantity).toBeNull();
  });

  it("marks SINGLE ticket as blocked on RED and recommends a 2nd capture with higher DTE", () => {
    const evaluation = evaluateOptionsChain({
      chain: RISKY_AMZN_4DTE,
      direction: "BULLISH",
      horizon: "SWING",
    });

    expect(evaluation.verdict).toBe("RED");

    const ticket = buildIbkrOrderTicket({
      chain: RISKY_AMZN_4DTE,
      evaluation,
      selectedMode: "SINGLE",
      invalidationPrice: 259.0,
      maxRiskUsd: 250,
    });
    expect(ticket?.isBlocked).toBe(true);

    const prompt = buildSecondCapturePrompt(RISKY_AMZN_4DTE, evaluation);
    expect(prompt).not.toBeNull();
    expect(prompt!.targetDteMin).toBeGreaterThanOrEqual(21);
    expect(prompt!.symbol).toBe("AMZN");

    // GREEN chain does not request a 2nd capture
    const greenEval = evaluateOptionsChain({
      chain: HEALTHY_AMZN_28DTE,
      direction: "BULLISH",
      horizon: "SWING",
    });
    expect(buildSecondCapturePrompt(HEALTHY_AMZN_28DTE, greenEval)).toBeNull();
  });

  it("compares 1st capture (4 DTE RED) vs 2nd capture (28 DTE GREEN) and quantifies Theta burn reduction", () => {
    const prevEval = evaluateOptionsChain({
      chain: RISKY_AMZN_4DTE,
      direction: "BULLISH",
      horizon: "SWING",
    });
    const currEval = evaluateOptionsChain({
      chain: HEALTHY_AMZN_28DTE,
      direction: "BULLISH",
      horizon: "SWING",
    });

    const cmp = compareChainSnapshots(
      { chain: RISKY_AMZN_4DTE, evaluation: prevEval },
      { chain: HEALTHY_AMZN_28DTE, evaluation: currEval }
    );

    expect(cmp.sameSymbol).toBe(true);
    expect(cmp.previousVerdict).toBe("RED");
    expect(cmp.currentVerdict).toBe("GREEN");
    expect(cmp.verdictRankDelta).toBe(2);
    expect(cmp.dteDelta).toBe(24);
    expect(cmp.dailyThetaBurnPct.delta!).toBeLessThan(-10);
    expect(cmp.overallStatus).toBe("improved");
  });
});
