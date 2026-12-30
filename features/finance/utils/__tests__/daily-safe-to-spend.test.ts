import { describe, expect, it } from "vitest";
import type {
  FinanceCategoryAggregate,
  FinanceCategoryRow,
  FinanceTransaction,
} from "../../types";
import {
  computeCategoryBudgetProgress,
  computeCategoryMomComparisons,
  computeDailySafeToSpend,
  computeFrequentExpenseShortcuts,
} from "../daily-safe-to-spend";

function makeTx(overrides: Partial<FinanceTransaction> = {}): FinanceTransaction {
  return {
    id: "tx-1",
    user_id: "u-1",
    tx_type: "expense",
    amount: 50,
    currency: "GTQ",
    fx_rate_to_base: 1,
    amount_in_base: 50,
    tx_date: "2026-12-26",
    account_id: "acc-1",
    counterparty_account_id: null,
    investment_id: null,
    recurring_item_id: null,
    debt_id: null,
    category_slug: "comida",
    merchant: "Almuerzo",
    description: "Almuerzo ejecutivo",
    tags: [],
    source: "MANUAL",
    created_at: "2026-12-26T12:00:00.000Z",
    updated_at: "2026-12-26T12:00:00.000Z",
    ...overrides,
  };
}

describe("computeDailySafeToSpend", () => {
  it("computes remaining daily allowance cleanly for current month including today's spending", () => {
    // Dec has 31 days; on Dec 26 there are 6 days left inclusive (26,27,28,29,30,31)
    // Suppose free liquidity is Q540 after spending Q60 today -> start-of-day was Q600 -> Q100/day, Q40 left today
    const pulse = computeDailySafeToSpend({
      month: "2026-12",
      today: "2026-12-26",
      projectedFreeLiquidityInBase: 540,
      transactions: [
        makeTx({ id: "t1", amount_in_base: 60, amount: 60, tx_date: "2026-12-26" }),
        makeTx({ id: "t2", amount_in_base: 200, amount: 200, tx_date: "2026-12-20" }),
      ],
    });

    expect(pulse.isCurrentMonth).toBe(true);
    expect(pulse.daysRemainingInclusive).toBe(6);
    expect(pulse.spentTodayInBase).toBe(60);
    expect(pulse.dailyAllowanceInBase).toBe(100);
    expect(pulse.remainingTodayInBase).toBe(40);
    expect(pulse.status).toBe("comfortable");
  });

  it("flags negative free liquidity without dividing negative numbers into fake allowances", () => {
    const pulse = computeDailySafeToSpend({
      month: "2026-12",
      today: "2026-12-26",
      projectedFreeLiquidityInBase: -450,
      transactions: [makeTx({ amount_in_base: 35, tx_date: "2026-12-26" })],
    });

    expect(pulse.status).toBe("negative_liquidity");
    expect(pulse.dailyAllowanceInBase).toBe(0);
    expect(pulse.spentTodayInBase).toBe(35);
  });

  it("uses neutral zero_balance status when free liquidity is exactly 0 instead of scary negative_liquidity", () => {
    const pulse = computeDailySafeToSpend({
      month: "2026-12",
      today: "2026-12-29",
      projectedFreeLiquidityInBase: 0,
      transactions: [],
    });

    expect(pulse.status).toBe("zero_balance");
    expect(pulse.dailyAllowanceInBase).toBe(0);
    expect(pulse.remainingTodayInBase).toBe(0);
  });
});

describe("computeCategoryBudgetProgress & MoM comparisons", () => {
  const categories: FinanceCategoryRow[] = [
    {
      id: "c1",
      user_id: "u1",
      slug: "comida",
      name: "Comida y restaurantes",
      kind: "expense",
      monthly_budget: 1500,
      is_archived: false,
    },
    {
      id: "c2",
      user_id: "u1",
      slug: "cafe_antojos",
      name: "Café y antojos",
      kind: "expense",
      monthly_budget: 300,
      is_archived: false,
    },
    {
      id: "c3",
      user_id: "u1",
      slug: "transporte",
      name: "Transporte y gasolina",
      kind: "expense",
      monthly_budget: 800,
      is_archived: false,
    },
  ];

  const expenses: FinanceCategoryAggregate[] = [
    {
      slug: "comida",
      name: "Comida y restaurantes",
      kind: "expense",
      totalInBase: 1275,
      txCount: 14,
      sharePct: 60,
      monthlyBudget: 1500,
    },
    {
      slug: "cafe_antojos",
      name: "Café y antojos",
      kind: "expense",
      totalInBase: 345,
      txCount: 9,
      sharePct: 16,
      monthlyBudget: 300,
    },
  ];

  it("classifies ok (<80%), warning (>=80%), and exceeded (>100%) including zero-spend budgeted categories", () => {
    const progress = computeCategoryBudgetProgress({
      categories,
      expensesByCategory: expenses,
      previousMonthExpenseByCategory: { comida: 1500, cafe_antojos: 200 },
    });

    expect(progress).toHaveLength(3);
    // Sorted by pct desc: cafe_antojos (115% exceeded) -> comida (85% warning) -> transporte (0% ok)
    expect(progress[0]?.slug).toBe("cafe_antojos");
    expect(progress[0]?.status).toBe("exceeded");
    expect(progress[0]?.remainingInBase).toBe(-45);

    expect(progress[1]?.slug).toBe("comida");
    expect(progress[1]?.status).toBe("warning");
    expect(progress[1]?.momDeltaPct).toBe(-15);

    expect(progress[2]?.slug).toBe("transporte");
    expect(progress[2]?.status).toBe("ok");
    expect(progress[2]?.spentInBase).toBe(0);
  });

  it("extracts significant month-over-month category swings", () => {
    const mom = computeCategoryMomComparisons({
      expensesByCategory: expenses,
      previousMonthExpenseByCategory: { comida: 1500, cafe_antojos: 200 },
    });
    expect(mom).toHaveLength(2);
    expect(mom[0]?.slug).toBe("comida");
    expect(mom[0]?.deltaPct).toBe(-15);
    expect(mom[1]?.slug).toBe("cafe_antojos");
    expect(mom[1]?.deltaPct).toBe(73);
  });
});

describe("computeFrequentExpenseShortcuts", () => {
  it("groups repeated merchants for 1-tap zero-AI shortcuts ordered by frequency", () => {
    const txs = [
      makeTx({ id: "1", merchant: "Café Barista", amount: 28, tx_date: "2026-12-20" }),
      makeTx({ id: "2", merchant: "Café Barista", amount: 30, tx_date: "2026-12-25" }),
      makeTx({ id: "3", merchant: "Café Barista", amount: 32, tx_date: "2026-12-26" }),
      makeTx({ id: "4", merchant: "Gasolina Shell", amount: 150, tx_date: "2026-12-22" }),
      makeTx({ id: "5", merchant: "Gasolina Shell", amount: 160, tx_date: "2026-12-26" }),
      makeTx({ id: "6", merchant: "Compra única", amount: 900, tx_date: "2026-12-26" }),
      makeTx({ id: "7", tx_type: "income", merchant: "Salario", amount: 8000 }),
    ];

    const shortcuts = computeFrequentExpenseShortcuts(txs, 4);
    expect(shortcuts).toHaveLength(2);
    expect(shortcuts[0]?.merchant).toBe("Café Barista");
    expect(shortcuts[0]?.amount).toBe(32); // latest amount
    expect(shortcuts[0]?.count).toBe(3);
    expect(shortcuts[1]?.merchant).toBe("Gasolina Shell");
    expect(shortcuts[1]?.amount).toBe(160);
  });
});
