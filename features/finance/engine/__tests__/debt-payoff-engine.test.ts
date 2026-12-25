import { describe, expect, it } from "vitest";
import {
  DEFAULT_ESTIMATED_CARD_MONTHLY_RATE_PCT,
  computeCardMonthlyInterestCost,
  simulateDebtPayoffPlan,
} from "../debt-payoff-engine";
import type {
  FinanceAccountWithCycle,
  FinanceDebtWithMetrics,
} from "../../types";

function makeCard(overrides: Partial<FinanceAccountWithCycle>): FinanceAccountWithCycle {
  return {
    id: "card-1",
    user_id: "u1",
    name: "Banrural Sueña Visa",
    account_type: "credit_card",
    institution: "Banrural",
    last4: "",
    currency: "GTQ",
    current_balance: 4703.38,
    available_credit: -261.7,
    secondary_currency: "USD",
    secondary_balance: 244.79,
    secondary_statement_balance: 244.79,
    secondary_minimum_payment: 25,
    credit_limit: 6400,
    statement_balance: 4703.38,
    minimum_payment: 645,
    monthly_interest_rate_pct: null,
    cut_off_day: 5,
    payment_due_day: 31,
    reminder_days_before: [5, 2, 0],
    cut_off_reminder_enabled: true,
    last_paid_cycle_key: "",
    notes: "",
    is_default: false,
    is_active: true,
    created_at: "",
    updated_at: "",
    balanceInBase: 6600.5,
    cycle: null,
    ...overrides,
  };
}

function makeDebt(overrides: Partial<FinanceDebtWithMetrics>): FinanceDebtWithMetrics {
  return {
    id: "debt-1",
    user_id: "u1",
    creditor: "David Duarte",
    title: "Tele Samsung",
    category: "person",
    currency: "GTQ",
    original_amount: 1000,
    remaining_balance: 900,
    due_date: "2027-11-01",
    monthly_payment: 100,
    reminder_days_before: [3, 0],
    status: "active",
    notes: "",
    paid_at: null,
    created_at: "",
    updated_at: "",
    remainingInBase: 900,
    originalInBase: 1000,
    paidAmount: 100,
    progressPct: 10,
    daysUntilDue: 300,
    ...overrides,
  };
}

describe("debt-payoff-engine deterministic simulator", () => {
  it("estimates monthly interest bleed using default 4%/month when unset and exact rate when configured", () => {
    const estimated = computeCardMonthlyInterestCost(makeCard({ balanceInBase: 6600.5 }));
    expect(estimated.isRateEstimated).toBe(true);
    expect(estimated.monthlyRatePct).toBe(DEFAULT_ESTIMATED_CARD_MONTHLY_RATE_PCT);
    expect(estimated.monthlyInterestInBase).toBe(264.02);

    const exact = computeCardMonthlyInterestCost(
      makeCard({ balanceInBase: 5000, monthly_interest_rate_pct: 3.5 })
    );
    expect(exact.isRateEstimated).toBe(false);
    expect(exact.monthlyRatePct).toBe(3.5);
    expect(exact.monthlyInterestInBase).toBe(175);
    expect(exact.annualizedInterestInBase).toBe(2100);
  });

  it("shows measurable interest savings and earlier payoff dates when adding extra monthly cash", () => {
    const cards = [
      makeCard({ id: "c-banrural", name: "Banrural", balanceInBase: 6600.5, minimum_payment: 645, secondary_minimum_payment: 25, monthly_interest_rate_pct: 4.5 }),
      makeCard({ id: "c-bi", name: "BI Visa", balanceInBase: 4000, minimum_payment: 300, secondary_currency: null, secondary_balance: 0, secondary_minimum_payment: null, monthly_interest_rate_pct: 3.5 }),
    ];
    const debts = [
      makeDebt({ id: "d-david", creditor: "David", remainingInBase: 900, monthly_payment: 100 }),
      makeDebt({ id: "d-romeo", creditor: "Romeo", remainingInBase: 6000, monthly_payment: 600 }),
    ];

    const avalanche = simulateDebtPayoffPlan({
      accounts: cards,
      debts,
      extraMonthlyInBase: 1500,
      strategy: "avalanche",
      today: "2026-12-25",
      baseCurrency: "GTQ",
      fxRates: { USD: 7.75 },
    });

    const snowball = simulateDebtPayoffPlan({
      accounts: cards,
      debts,
      extraMonthlyInBase: 1500,
      strategy: "snowball",
      today: "2026-12-25",
      baseCurrency: "GTQ",
      fxRates: { USD: 7.75 },
    });

    expect(avalanche.totalStartingDebtInBase).toBe(17500.5);
    expect(avalanche.cardFreeMonths).not.toBeNull();
    expect(avalanche.debtFreeMonths).not.toBeNull();
    expect(avalanche.interestSavedInBase).toBeGreaterThan(0);
    expect(avalanche.monthsSaved).toBeGreaterThan(0);
    // Avalanche pays less or equal total interest than Snowball by targeting highest APR cards first
    expect(avalanche.totalInterestPaidInBase).toBeLessThanOrEqual(
      snowball.totalInterestPaidInBase
    );
    // Curve starts at full balance and ends at 0
    expect(avalanche.curve[0]!.acceleratedRemainingInBase).toBe(17500.5);
    expect(avalanche.curve[avalanche.curve.length - 1]!.acceleratedRemainingInBase).toBe(0);
  });

  it("returns instant debt-free result when there are no active debts", () => {
    const sim = simulateDebtPayoffPlan({
      accounts: [],
      debts: [],
      extraMonthlyInBase: 500,
      strategy: "avalanche",
      today: "2026-12-25",
      baseCurrency: "GTQ",
      fxRates: { USD: 7.75 },
    });

    expect(sim.totalStartingDebtInBase).toBe(0);
    expect(sim.cardFreeMonths).toBe(0);
    expect(sim.debtFreeMonths).toBe(0);
    expect(sim.totalInterestPaidInBase).toBe(0);
  });
});
