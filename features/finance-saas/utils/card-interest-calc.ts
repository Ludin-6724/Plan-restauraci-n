export type CardSlipScenario = "late_payment" | "minimum_only";

export const CARD_CALC_DEFAULTS = {
  minBalanceGtq: 1500,
  maxBalanceGtq: 25000,
  stepGtq: 500,
  initialBalanceGtq: 5000,
  monthlyRatePct: 3.8,
  lateFeeGtq: 175,
} as const;

export interface CardInterestEstimate {
  balanceGtq: number;
  scenario: CardSlipScenario;
  interestGtq: number;
  lateFeeGtq: number;
  singleEventCostGtq: number;
  annualReferenceGtq: number;
  planPriceGtq: number;
  coverageMultiple: number;
}

/**
 * Transparent reference math for Guatemalan credit card costs (GTQ):
 * - "late_payment": 1 cycle interest (3.8%/mo) + typical Q175 late fee; annual assumes 3 slip-ups/year.
 * - "minimum_only": monthly interest on ~90% carried balance (3.8%/mo); annual assumes 12 months revolving.
 */
export function estimateCardSlipCost({
  balanceGtq,
  scenario,
  planPriceGtq = 100,
  monthlyRatePct = CARD_CALC_DEFAULTS.monthlyRatePct,
  lateFeeGtq = CARD_CALC_DEFAULTS.lateFeeGtq,
}: {
  balanceGtq: number;
  scenario: CardSlipScenario;
  planPriceGtq?: number;
  monthlyRatePct?: number;
  lateFeeGtq?: number;
}): CardInterestEstimate {
  const safeBalance = Math.max(
    CARD_CALC_DEFAULTS.minBalanceGtq,
    Math.min(CARD_CALC_DEFAULTS.maxBalanceGtq, Math.round(balanceGtq))
  );
  const rate = Math.max(0, monthlyRatePct) / 100;
  const safePlanPrice = Math.max(1, Math.round(planPriceGtq));

  if (scenario === "late_payment") {
    const interestGtq = Math.round(safeBalance * rate);
    const fee = Math.max(0, Math.round(lateFeeGtq));
    const singleEventCostGtq = interestGtq + fee;
    return {
      balanceGtq: safeBalance,
      scenario,
      interestGtq,
      lateFeeGtq: fee,
      singleEventCostGtq,
      annualReferenceGtq: singleEventCostGtq * 3,
      planPriceGtq: safePlanPrice,
      coverageMultiple:
        Math.round((singleEventCostGtq / safePlanPrice + Number.EPSILON) * 10) /
        10,
    };
  }

  const carriedBalance = safeBalance * 0.9;
  const interestGtq = Math.round(carriedBalance * rate);
  return {
    balanceGtq: safeBalance,
    scenario,
    interestGtq,
    lateFeeGtq: 0,
    singleEventCostGtq: interestGtq,
    annualReferenceGtq: interestGtq * 12,
    planPriceGtq: safePlanPrice,
    coverageMultiple:
      Math.round((interestGtq / safePlanPrice + Number.EPSILON) * 10) / 10,
  };
}

export function formatWholeGtq(amount: number): string {
  return `Q${Math.round(amount).toLocaleString("en-US")}`;
}
