import { describe, expect, it } from "vitest";
import {
  buildBalanceComposition,
  buildMonthlyCashflowSeries,
  getTrendWindowStartDate,
} from "../finance-charts";

describe("finance-charts deterministic engine", () => {
  it("computes the 6-month window start date across year boundaries", () => {
    expect(getTrendWindowStartDate("2027-01", 6)).toBe("2026-08-01");
    expect(getTrendWindowStartDate("2026-12", 6)).toBe("2026-07-01");
    expect(getTrendWindowStartDate("2026-03", 6)).toBe("2025-10-01");
  });

  it("builds a zero-filled 6-month cashflow series separating income, expenses, account-backed investment expenses, and debt payments", () => {
    const series = buildMonthlyCashflowSeries({
      endMonth: "2027-01",
      monthsCount: 6,
      transactions: [
        // Outside window -> ignored
        { tx_date: "2026-07-15", tx_type: "income", amount_in_base: 9999, account_id: "a1" },
        // Aug 2026
        { tx_date: "2026-08-05", tx_type: "income", amount_in_base: 5000, account_id: "a1" },
        { tx_date: "2026-08-10", tx_type: "expense", amount_in_base: 1800, account_id: "a1" },
        // Dec 2026
        { tx_date: "2026-12-02", tx_type: "income", amount_in_base: 3200, account_id: "a1" },
        { tx_date: "2026-12-10", tx_type: "investment_yield", amount_in_base: 450, account_id: "a1" },
        { tx_date: "2026-12-15", tx_type: "expense", amount_in_base: 2100.5, account_id: "a1" },
        // Account-backed machine expense -> counts as monthly cash expense
        { tx_date: "2026-12-18", tx_type: "investment_expense", amount_in_base: 100, account_id: "a1" },
        // Unlinked investment expense -> does not hit monthly cash outflow
        { tx_date: "2026-12-19", tx_type: "investment_expense", amount_in_base: 250, account_id: null },
        // Debt & card payments tracked separately from operating expenses
        { tx_date: "2026-12-20", tx_type: "card_payment", amount_in_base: 645, account_id: "a1" },
        { tx_date: "2026-12-21", tx_type: "debt_payment", amount_in_base: 300, account_id: "a1" },
        // Jan 2027
        { tx_date: "2027-01-03", tx_type: "expense", amount_in_base: 75, account_id: "a1" },
      ],
    });

    expect(series.map((p) => p.month)).toEqual([
      "2026-08",
      "2026-09",
      "2026-10",
      "2026-11",
      "2026-12",
      "2027-01",
    ]);
    expect(series.map((p) => p.label)).toEqual(["Ago", "Sep", "Oct", "Nov", "Dic", "Ene"]);

    // Aug 2026
    expect(series[0]).toMatchObject({
      incomeInBase: 5000,
      expenseInBase: 1800,
      debtPaymentsInBase: 0,
      netInBase: 3200,
    });

    // Empty months remain cleanly zero-filled
    expect(series[1]).toMatchObject({
      incomeInBase: 0,
      expenseInBase: 0,
      debtPaymentsInBase: 0,
      netInBase: 0,
    });

    // Dec 2026
    expect(series[4]).toMatchObject({
      incomeInBase: 3650,
      expenseInBase: 2200.5,
      debtPaymentsInBase: 945,
      netInBase: 1449.5,
    });

    // Jan 2027
    expect(series[5]).toMatchObject({
      incomeInBase: 0,
      expenseInBase: 75,
      netInBase: -75,
    });
  });

  it("computes balanced asset vs. liability composition percentages safely", () => {
    const comp = buildBalanceComposition({
      liquidAssetsInBase: 500,
      totalInvestmentsValueInBase: 1500,
      openTradingPremiumInBase: 0,
      totalCardDebtInBase: 6000,
      totalGeneralDebtInBase: 4000,
    });

    expect(comp.totalAssetsInBase).toBe(2000);
    expect(comp.totalLiabilitiesInBase).toBe(10000);
    expect(comp.netWorthInBase).toBe(-8000);
    expect(comp.liquidShareOfAssetsPct).toBe(25);
    expect(comp.investmentsShareOfAssetsPct).toBe(75);
    expect(comp.cardsShareOfDebtPct).toBe(60);
    expect(comp.generalShareOfDebtPct).toBe(40);
    expect(comp.assetsBarPct).toBe(20);
    expect(comp.liabilitiesBarPct).toBe(100);

    const empty = buildBalanceComposition({
      liquidAssetsInBase: 0,
      totalInvestmentsValueInBase: 0,
      totalCardDebtInBase: 0,
      totalGeneralDebtInBase: 0,
    });
    expect(empty.assetsBarPct).toBe(0);
    expect(empty.liabilitiesBarPct).toBe(0);
    expect(empty.netWorthInBase).toBe(0);
  });
});
