import { describe, expect, it } from "vitest";
import type { FinanceInvestment } from "../../types";
import { computeInvestmentMetrics } from "../billing-cycle";
import {
  computeMonthlyYieldFromAnnualRate,
  computePortfolioMonthlyCashflowSummary,
  enrichInvestmentWithMonthlyCashflow,
  type InvestmentCashflowTxInput,
} from "../investment-cashflow";

function makeInvestment(
  overrides: Partial<FinanceInvestment> = {}
): FinanceInvestment {
  return {
    id: "inv-1",
    user_id: "u-1",
    account_id: "acc-bi",
    name: "Máquina de café",
    ticker: "",
    asset_type: "equipment",
    platform: "Local",
    currency: "GTQ",
    quantity: 1,
    avg_cost_unit: 0,
    invested_capital: 10000,
    current_value: 10000,
    realized_gains: 2700,
    dividends_received: 0,
    operating_expenses: 500,
    expected_monthly_yield: 1500,
    yield_payout_day: 28,
    target_allocation_pct: null,
    last_valued_at: "2026-12-27T00:00:00.000Z",
    notes: "",
    is_active: true,
    created_at: "2026-11-01T00:00:00.000Z",
    updated_at: "2026-12-27T00:00:00.000Z",
    ...overrides,
  };
}

describe("investment-cashflow", () => {
  const fxRates = { USD: 7.75 };

  it("computes per-investment monthly net cashflow and ignores personal expenses spent from the same bank account", () => {
    const baseInv = computeInvestmentMetrics(makeInvestment(), "GTQ", fxRates);

    const txs: InvestmentCashflowTxInput[] = [
      // November: +1200 yield, -200 operating expense => +1000 net
      {
        tx_date: "2026-11-28",
        tx_type: "investment_yield",
        amount: 1200,
        currency: "GTQ",
        amount_in_base: 1200,
        account_id: "acc-bi",
        investment_id: "inv-1",
      },
      {
        tx_date: "2026-11-29",
        tx_type: "investment_expense",
        amount: 200,
        currency: "GTQ",
        amount_in_base: 200,
        account_id: "acc-bi",
        investment_id: "inv-1",
      },
      // December: +1500 yield, -300 operating expense => +1200 net
      {
        tx_date: "2026-12-20",
        tx_type: "investment_yield",
        amount: 1500,
        currency: "GTQ",
        amount_in_base: 1500,
        account_id: "acc-bi",
        investment_id: "inv-1",
      },
      {
        tx_date: "2026-12-22",
        tx_type: "investment_expense",
        amount: 300,
        currency: "GTQ",
        amount_in_base: 300,
        account_id: "acc-bi",
        investment_id: "inv-1",
      },
      // Personal groceries/rent spent from the SAME bank account (investment_id = null) -> MUST NOT reduce investment cashflow!
      {
        tx_date: "2026-12-23",
        tx_type: "expense",
        amount: 1200,
        currency: "GTQ",
        amount_in_base: 1200,
        account_id: "acc-bi",
        investment_id: null,
      },
    ];

    const enriched = enrichInvestmentWithMonthlyCashflow({
      investment: baseInv,
      transactions: txs,
      selectedMonth: "2026-12",
      baseCurrency: "GTQ",
      fxRates,
    });

    expect(enriched.monthGrossYield).toBe(1500);
    expect(enriched.monthExpensesAndLosses).toBe(300);
    expect(enriched.monthNetCashflow).toBe(1200);
    expect(enriched.monthPaidToAccounts).toBe(1500);
    // Created in 2026-11 -> active over 2 months (Nov + Dec): (1000 + 1200) / 2 = 1100
    expect(enriched.activeMonthsCount).toBe(2);
    expect(enriched.avgMonthlyNet).toBe(1100);
    // Cumulative net = 2700 - 500 = 2200 -> remaining to payback = 7800 / 1100 = 7.1 months
    expect(enriched.remainingToPayback).toBe(7800);
    expect(enriched.estimatedPaybackMonths).toBe(7.1);
    expect(enriched.monthlyYieldOnCostPct).toBe(11);
    expect(enriched.monthlyHistory).toHaveLength(6);
    expect(enriched.monthlyHistory[4]?.netCashflow).toBe(1000);
    expect(enriched.monthlyHistory[5]?.netCashflow).toBe(1200);
  });

  it("does not dilute a brand-new 1-month-old investment across 6 empty past months", () => {
    const newInv = computeInvestmentMetrics(
      makeInvestment({
        id: "inv-new",
        created_at: "2026-12-05T00:00:00.000Z",
        realized_gains: 800,
        operating_expenses: 0,
      }),
      "GTQ",
      fxRates
    );

    const enriched = enrichInvestmentWithMonthlyCashflow({
      investment: newInv,
      transactions: [
        {
          tx_date: "2026-12-15",
          tx_type: "investment_yield",
          amount: 800,
          currency: "GTQ",
          amount_in_base: 800,
          account_id: "acc-bi",
          investment_id: "inv-new",
        },
      ],
      selectedMonth: "2026-12",
      baseCurrency: "GTQ",
      fxRates,
    });

    expect(enriched.activeMonthsCount).toBe(1);
    expect(enriched.avgMonthlyNet).toBe(800);
  });

  it("falls back to expected_monthly_yield for payback ETA when no history exists yet, and aggregates USD + GTQ portfolio summary", () => {
    const usdBond = computeInvestmentMetrics(
      makeInvestment({
        id: "inv-usd",
        name: "Certificado USD",
        asset_type: "fixed_income",
        currency: "USD",
        invested_capital: 2000,
        current_value: 2000,
        realized_gains: 0,
        operating_expenses: 0,
        expected_monthly_yield: 100,
      }),
      "GTQ",
      fxRates
    );

    const enrichedUsd = enrichInvestmentWithMonthlyCashflow({
      investment: usdBond,
      transactions: [],
      selectedMonth: "2026-12",
      baseCurrency: "GTQ",
      fxRates,
    });

    expect(enrichedUsd.activeMonthsCount).toBe(0);
    expect(enrichedUsd.estimatedPaybackMonths).toBe(20);
    expect(enrichedUsd.expectedMonthlyYieldInBase).toBe(775);

    const gtqRecovered = computeInvestmentMetrics(
      makeInvestment({
        id: "inv-rec",
        invested_capital: 5000,
        realized_gains: 6000,
        operating_expenses: 500,
        expected_monthly_yield: 500,
      }),
      "GTQ",
      fxRates
    );
    const enrichedGtq = enrichInvestmentWithMonthlyCashflow({
      investment: gtqRecovered,
      transactions: [
        {
          tx_date: "2026-12-10",
          tx_type: "investment_yield",
          amount: 500,
          currency: "GTQ",
          amount_in_base: 500,
          account_id: "acc-bi",
          investment_id: "inv-rec",
        },
      ],
      selectedMonth: "2026-12",
      baseCurrency: "GTQ",
      fxRates,
    });
    expect(enrichedGtq.remainingToPayback).toBe(0);
    expect(enrichedGtq.estimatedPaybackMonths).toBe(0);

    const summary = computePortfolioMonthlyCashflowSummary([
      enrichedUsd,
      enrichedGtq,
    ]);
    expect(summary.portfolioMonthNetCashflowInBase).toBe(500);
    expect(summary.portfolioMonthPaidToAccountsInBase).toBe(500);
    expect(summary.portfolioExpectedMonthlyCashflowInBase).toBe(1275);
    expect(summary.portfolioCumulativeCashflowNetInBase).toBe(5500);
  });

  it("computes monthly yield accurately from an annual percentage rate", () => {
    expect(computeMonthlyYieldFromAnnualRate(50000, 7)).toBe(291.67);
    expect(computeMonthlyYieldFromAnnualRate(12000, 12)).toBe(120);
    expect(computeMonthlyYieldFromAnnualRate(0, 8)).toBe(0);
    expect(computeMonthlyYieldFromAnnualRate(10000, -5)).toBe(0);
  });
});
