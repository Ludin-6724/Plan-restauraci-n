import { describe, expect, it } from "vitest";
import {
  CARD_CALC_DEFAULTS,
  estimateCardSlipCost,
  formatWholeGtq,
} from "../card-interest-calc";

describe("card-interest-calc", () => {
  it("estimates single late payment cost (3.8% interest + Q175 late fee) accurately", () => {
    const res = estimateCardSlipCost({
      balanceGtq: 5000,
      scenario: "late_payment",
      planPriceGtq: 100,
    });
    expect(res.interestGtq).toBe(190);
    expect(res.lateFeeGtq).toBe(175);
    expect(res.singleEventCostGtq).toBe(365);
    expect(res.annualReferenceGtq).toBe(1095);
    expect(res.coverageMultiple).toBe(3.7);
  });

  it("estimates minimum-only carried balance monthly & yearly interest accurately", () => {
    const res = estimateCardSlipCost({
      balanceGtq: 10000,
      scenario: "minimum_only",
      planPriceGtq: 100,
    });
    expect(res.lateFeeGtq).toBe(0);
    expect(res.interestGtq).toBe(342);
    expect(res.singleEventCostGtq).toBe(342);
    expect(res.annualReferenceGtq).toBe(4104);
    expect(res.coverageMultiple).toBe(3.4);
  });

  it("clamps balance within bounds and formats GTQ cleanly", () => {
    const low = estimateCardSlipCost({
      balanceGtq: 100,
      scenario: "late_payment",
    });
    expect(low.balanceGtq).toBe(CARD_CALC_DEFAULTS.minBalanceGtq);
    expect(formatWholeGtq(4104)).toBe("Q4,104");
  });
});
