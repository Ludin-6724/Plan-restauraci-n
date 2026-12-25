import { describe, expect, it } from "vitest";
import {
  advanceRecurringDueDate,
  clampDayOfMonth,
  computeCreditCardCycle,
  computeDebtCurrencyBreakdown,
  computeInvestmentMetrics,
  computeWithdrawalSplit,
  convertAmountBetweenCurrencies,
  convertToBaseCurrency,
  inferFinanceCategorySlug,
  normalizeMonthlyAmount,
  paymentDueDateAfterCutOff,
  recommendBestCardForToday,
} from "../billing-cycle";
import type { FinanceAccountWithCycle, FinanceInvestment } from "../../types";

describe("billing-cycle engine", () => {
  it("clamps day 31 safely across February (leap & non-leap) and 30-day months", () => {
    expect(clampDayOfMonth(2026, 2, 31)).toBe("2026-02-28");
    expect(clampDayOfMonth(2028, 2, 31)).toBe("2028-02-29");
    expect(clampDayOfMonth(2026, 4, 31)).toBe("2026-04-30");
    expect(clampDayOfMonth(2026, 12, 31)).toBe("2026-12-31");
  });

  it("handles year rollover when cut-off is in December and payment due day is early January", () => {
    expect(paymentDueDateAfterCutOff("2026-12-15", 5)).toBe("2027-01-05");
    expect(paymentDueDateAfterCutOff("2026-12-05", 25)).toBe("2026-12-25");
  });

  it("computes credit card cycle dates, utilization, urgency, and paid silencing", () => {
    const baseCard = {
      account_type: "credit_card" as const,
      current_balance: 4200,
      credit_limit: 10000,
      statement_balance: 3000,
      cut_off_day: 15,
      payment_due_day: 5,
      last_paid_cycle_key: "",
    };

    const unpaid = computeCreditCardCycle(baseCard, "2027-01-03");
    expect(unpaid).not.toBeNull();
    expect(unpaid!.nextDueDate).toBe("2027-01-05");
    expect(unpaid!.daysUntilDue).toBe(2);
    expect(unpaid!.cycleKey).toBe("2027-01");
    expect(unpaid!.isPaidThisCycle).toBe(false);
    expect(unpaid!.urgency).toBe("urgent_48h");
    expect(unpaid!.utilizationPct).toBe(42);
    expect(unpaid!.amountDueEstimate).toBe(3000);

    const paid = computeCreditCardCycle(
      { ...baseCard, last_paid_cycle_key: "2027-01" },
      "2027-01-03"
    );
    expect(paid!.isPaidThisCycle).toBe(true);
    expect(paid!.urgency).toBe("paid");
  });

  it("recommends the credit card that maximizes interest-free financing days today", () => {
    const today = "2026-12-16";
    // Card A cut yesterday (15th) -> purchase today closes Jan 15 -> paid Feb 5 (~51 days)
    const cardA: FinanceAccountWithCycle = {
      id: "card-a",
      user_id: "u1",
      name: "BAC Visa",
      account_type: "credit_card",
      institution: "BAC",
      last4: "4532",
      currency: "GTQ",
      current_balance: 1000,
      credit_limit: 10000,
      statement_balance: null,
      minimum_payment: null,
      cut_off_day: 15,
      payment_due_day: 5,
      reminder_days_before: [5, 2, 0],
      cut_off_reminder_enabled: true,
      last_paid_cycle_key: "",
      notes: "",
      is_default: false,
      is_active: true,
      created_at: "",
      updated_at: "",
      balanceInBase: 1000,
      cycle: null,
    };
    cardA.cycle = computeCreditCardCycle(cardA, today);

    // Card B cuts in 2 days (18th) -> purchase today closes Dec 18 -> paid Jan 8 (~23 days)
    const cardB: FinanceAccountWithCycle = {
      ...cardA,
      id: "card-b",
      name: "BI Mastercard",
      last4: "8899",
      cut_off_day: 18,
      payment_due_day: 8,
      cycle: null,
    };
    cardB.cycle = computeCreditCardCycle(cardB, today);

    const best = recommendBestCardForToday([cardB, cardA]);
    expect(best?.accountId).toBe("card-a");
    expect(best?.last4).toBe("4532");
    expect(best!.daysOfFinancing).toBeGreaterThan(45);

    // Over-limit card with negative available credit must NEVER be recommended for spending
    const overLimitCardA: FinanceAccountWithCycle = {
      ...cardA,
      available_credit: -890.24,
      secondary_currency: "USD",
      secondary_available_credit: -111.28,
    };
    const bestExcludingOverLimit = recommendBestCardForToday([cardB, overLimitCardA]);
    expect(bestExcludingOverLimit?.accountId).toBe("card-b");
    expect(recommendBestCardForToday([overLimitCardA])).toBeNull();
  });

  it("advances recurring due dates accurately and normalizes cadences to monthly run-rate", () => {
    expect(advanceRecurringDueDate("2026-01-31", "monthly", 31)).toBe("2026-02-28");
    expect(advanceRecurringDueDate("2026-02-28", "monthly", 31)).toBe("2026-03-31");
    expect(advanceRecurringDueDate("2026-12-15", "yearly", 15)).toBe("2027-12-15");

    expect(normalizeMonthlyAmount(1200, "yearly")).toBe(100);
    expect(normalizeMonthlyAmount(300, "quarterly")).toBe(100);
    expect(normalizeMonthlyAmount(100, "monthly")).toBe(100);
  });

  it("converts USD to GTQ base currency and computes investment total return & ROI", () => {
    const conv = convertToBaseCurrency(200, "USD", "GTQ", { USD: 7.75 });
    expect(conv.fxRateToBase).toBe(7.75);
    expect(conv.amountInBase).toBe(1550);

    const inv: FinanceInvestment = {
      id: "inv-1",
      user_id: "u1",
      account_id: null,
      name: "S&P 500",
      ticker: "VOO",
      asset_type: "etf",
      platform: "IBKR",
      currency: "USD",
      quantity: 4,
      avg_cost_unit: 500,
      invested_capital: 2000,
      current_value: 2300,
      realized_gains: 100,
      dividends_received: 50,
      operating_expenses: 0,
      target_allocation_pct: null,
      last_valued_at: "",
      notes: "",
      is_active: true,
      created_at: "",
      updated_at: "",
    };

    const metrics = computeInvestmentMetrics(inv, "GTQ", { USD: 7.75 });
    expect(metrics.unrealizedGain).toBe(300);
    expect(metrics.totalReturn).toBe(450);
    expect(metrics.roiPct).toBe(22.5);
    expect(metrics.currentValueInBase).toBe(17825);
  });

  it("classifies natural Spanish descriptions deterministically", () => {
    expect(inferFinanceCategorySlug("Almuerzo en Pollo Campero", "expense")).toBe("comida");
    expect(inferFinanceCategorySlug("Gasolina Shell", "expense")).toBe("transporte");
    expect(inferFinanceCategorySlug("Pago por proyecto de software", "income")).toBe(
      "trabajo_proyecto"
    );
    expect(inferFinanceCategorySlug("Dividendo trimestral ETF", "investment_yield")).toBe(
      "dividendos_intereses"
    );
    expect(inferFinanceCategorySlug("Pago tarjeta BAC", "card_payment")).toBe("pago_tarjeta");
    expect(inferFinanceCategorySlug("Abono deuda Carlos", "debt_payment")).toBe("cuotas_deudas");
    expect(inferFinanceCategorySlug("Arqueo efectivo", "balance_adjustment")).toBe("ajuste_arqueo");
    expect(inferFinanceCategorySlug("Pérdida semanal opciones", "investment_loss")).toBe(
      "perdida_inversion"
    );
  });

  it("converts amounts cleanly between GTQ, USD, and cross currencies", () => {
    expect(convertAmountBetweenCurrencies(30, "USD", "GTQ", "GTQ", { USD: 7.75 })).toBe(232.5);
    expect(convertAmountBetweenCurrencies(775, "GTQ", "USD", "GTQ", { USD: 7.75 })).toBe(100);
    expect(convertAmountBetweenCurrencies(123.45, "USD", "USD", "GTQ", { USD: 7.75 })).toBe(123.45);
    expect(convertAmountBetweenCurrencies(100, "GTQ", "GTQ", "GTQ", { USD: 7.75 })).toBe(100);
  });

  it("tracks bimonetary Contado/Minimum estimates, minimum paid state, and fresh cut-off capture flag", () => {
    const biCard = {
      account_type: "credit_card" as const,
      current_balance: 1768.16,
      statement_balance: 1270.94,
      minimum_payment: 4.83,
      secondary_currency: "USD",
      secondary_balance: 290.26,
      secondary_statement_balance: 280.15,
      secondary_minimum_payment: 38.36,
      credit_limit: null,
      cut_off_day: 25,
      payment_due_day: 19,
      last_paid_cycle_key: "",
      last_paid_min_cycle_key: "",
      last_statement_captured_at: "2026-11-26T16:00:00.000Z",
    };

    // Day after new cut-off (2026-12-25) -> capture from Nov 26 is stale
    const afterCutOff = computeCreditCardCycle(biCard, "2026-12-26");
    expect(afterCutOff).not.toBeNull();
    expect(afterCutOff!.lastCutOffDate).toBe("2026-12-25");
    expect(afterCutOff!.nextDueDate).toBe("2027-01-19");
    expect(afterCutOff!.cycleKey).toBe("2027-01");
    expect(afterCutOff!.amountDueEstimate).toBe(1270.94);
    expect(afterCutOff!.minimumDueEstimate).toBe(4.83);
    expect(afterCutOff!.secondaryAmountDueEstimate).toBe(280.15);
    expect(afterCutOff!.secondaryMinimumDueEstimate).toBe(38.36);
    expect(afterCutOff!.isPaidThisCycle).toBe(false);
    expect(afterCutOff!.isMinimumPaidThisCycle).toBe(false);
    expect(afterCutOff!.needsFreshStatementCapture).toBe(true);

    // After uploading fresh screenshot on Dec 25 -> no longer stale
    const freshCaptured = computeCreditCardCycle(
      { ...biCard, last_statement_captured_at: "2026-12-25T18:30:00.000Z" },
      "2026-12-26"
    );
    expect(freshCaptured!.needsFreshStatementCapture).toBe(false);

    // After paying Minimum for 2027-01 -> minimum covered, full cycle still open
    const minPaid = computeCreditCardCycle(
      {
        ...biCard,
        last_paid_min_cycle_key: "2027-01",
        last_statement_captured_at: "2026-12-25T18:30:00.000Z",
      },
      "2027-01-15"
    );
    expect(minPaid!.isMinimumPaidThisCycle).toBe(true);
    expect(minPaid!.isPaidThisCycle).toBe(false);

    // After paying Contado for 2027-01 -> fully paid, capture prompt suppressed
    const fullPaid = computeCreditCardCycle(
      { ...biCard, last_paid_cycle_key: "2027-01" },
      "2027-01-15"
    );
    expect(fullPaid!.isPaidThisCycle).toBe(true);
    expect(fullPaid!.isMinimumPaidThisCycle).toBe(true);
    expect(fullPaid!.needsFreshStatementCapture).toBe(false);
  });

  it("aggregates active card (primary + secondary) and general debts by native currency into base GTQ", () => {
    const breakdown = computeDebtCurrencyBreakdown(
      [
        {
          account_type: "credit_card",
          is_active: true,
          currency: "GTQ",
          current_balance: 1768.16,
          secondary_currency: "USD",
          secondary_balance: 290.26,
        },
        {
          account_type: "checking",
          is_active: true,
          currency: "GTQ",
          current_balance: 15000,
          secondary_currency: null,
          secondary_balance: 0,
        },
        {
          account_type: "credit_card",
          is_active: false,
          currency: "USD",
          current_balance: 500,
          secondary_currency: null,
          secondary_balance: 0,
        },
      ],
      [
        { status: "active", currency: "GTQ", remaining_balance: 35500 },
        { status: "active", currency: "USD", remaining_balance: 100 },
        { status: "paid", currency: "GTQ", remaining_balance: 9999 },
      ],
      "GTQ",
      { USD: 7.75 }
    );

    expect(breakdown).toHaveLength(2);
    expect(breakdown[0]).toEqual({
      currency: "GTQ",
      nativeTotal: 37268.16,
      equivalentInBase: 37268.16,
      fxRateToBase: 1,
    });
    expect(breakdown[1]).toEqual({
      currency: "USD",
      nativeTotal: 390.26,
      equivalentInBase: 3024.52,
      fxRateToBase: 7.75,
    });
  });

  it("computes shared bimonetary utilization from signed available_credit or combined GTQ+USD debt", () => {
    const banruralWithAvail = computeCreditCardCycle(
      {
        account_type: "credit_card",
        currency: "GTQ",
        current_balance: 4703.38,
        credit_limit: 6400,
        available_credit: -261.7,
        statement_balance: 4703.38,
        minimum_payment: 645,
        secondary_currency: "USD",
        secondary_balance: 244.79,
        secondary_available_credit: -32.71,
        secondary_statement_balance: 244.79,
        secondary_minimum_payment: 25,
        cut_off_day: 5,
        payment_due_day: 31,
        last_paid_cycle_key: "",
      },
      "2026-12-24",
      { baseCurrency: "GTQ", fxRates: { USD: 7.75 } }
    );
    // (6400 - (-261.70)) / 6400 = 104.089% -> 104.1%
    expect(banruralWithAvail?.utilizationPct).toBe(104.1);

    const banruralWithoutAvail = computeCreditCardCycle(
      {
        account_type: "credit_card",
        currency: "GTQ",
        current_balance: 4703.38,
        credit_limit: 6400,
        available_credit: null,
        statement_balance: 4703.38,
        minimum_payment: 645,
        secondary_currency: "USD",
        secondary_balance: 244.79,
        secondary_available_credit: null,
        secondary_statement_balance: 244.79,
        secondary_minimum_payment: 25,
        cut_off_day: 5,
        payment_due_day: 31,
        last_paid_cycle_key: "",
      },
      "2026-12-24",
      { baseCurrency: "GTQ", fxRates: { USD: 7.75 } }
    );
    // (4703.38 + 244.79 * 7.75 = 6600.50) / 6400 = 103.1%
    expect(banruralWithoutAvail?.utilizationPct).toBe(103.1);
  });

  it("computes USD investment value and compounded gain/loss in GTQ without double counting", () => {
    const baseInv = {
      id: "inv-1",
      user_id: "u-1",
      name: "Portafolio de Inversiones",
      ticker: "",
      asset_type: "other" as const,
      platform: "IBKR",
      currency: "USD",
      account_id: null,
      quantity: 0,
      avg_cost_unit: 0,
      invested_capital: 1000,
      current_value: 1400,
      realized_gains: 0,
      dividends_received: 0,
      operating_expenses: 0,
      target_allocation_pct: null,
      last_valued_at: "2026-12-24T00:00:00Z",
      notes: "",
      is_active: true,
      created_at: "2026-12-24T00:00:00Z",
      updated_at: "2026-12-24T00:00:00Z",
    };

    const afterGain = computeInvestmentMetrics(baseInv, "GTQ", { USD: 7.75 });
    expect(afterGain.totalReturn).toBe(400);
    expect(afterGain.roiPct).toBe(40);
    expect(afterGain.currentValueInBase).toBe(10850);
    expect(afterGain.totalReturnInBase).toBe(3100);

    const afterLoss = computeInvestmentMetrics(
      { ...baseInv, current_value: 1250 },
      "GTQ",
      { USD: 7.75 }
    );
    expect(afterLoss.totalReturn).toBe(250);
    expect(afterLoss.roiPct).toBe(25);
    expect(afterLoss.currentValueInBase).toBe(9687.5);
    expect(afterLoss.totalReturnInBase).toBe(1937.5);
  });

  it("preserves totalReturn invariant on profit-first withdrawals (partial, full, loss, and sale above book)", () => {
    // 1) Invested $1,000 -> grew to $1,400 (+$400). Withdraw $400 profit to bank:
    const withdrawProfit = computeWithdrawalSplit({
      currentValue: 1400,
      investedCapital: 1000,
      withdrawalAmount: 400,
    });
    expect(withdrawProfit.nextCurrentValue).toBe(1000);
    expect(withdrawProfit.nextInvestedCapital).toBe(1000);
    expect(withdrawProfit.realizedDelta).toBe(400);
    expect(withdrawProfit.principalDelta).toBe(0);

    // 2) Withdraw FULL $1,400 -> realized_gains preserves entire +$400 profit!
    const withdrawAll = computeWithdrawalSplit({
      currentValue: 1400,
      investedCapital: 1000,
      withdrawalAmount: 1400,
    });
    expect(withdrawAll.nextCurrentValue).toBe(0);
    expect(withdrawAll.nextInvestedCapital).toBe(0);
    expect(withdrawAll.realizedDelta).toBe(400);
    expect(withdrawAll.principalDelta).toBe(1000);

    // 3) Loss case: invested $1,000 -> dropped to $700, withdraw $700 -> totalReturn remains -$300
    const withdrawLoss = computeWithdrawalSplit({
      currentValue: 700,
      investedCapital: 1000,
      withdrawalAmount: 700,
    });
    expect(withdrawLoss.nextCurrentValue).toBe(0);
    expect(withdrawLoss.nextInvestedCapital).toBe(300);
    expect(withdrawLoss.realizedDelta).toBe(0);

    // 4) Selling physical machine bought for Q5,000 at Q5,800 -> +Q800 realized gain
    const sellAboveBook = computeWithdrawalSplit({
      currentValue: 5000,
      investedCapital: 5000,
      withdrawalAmount: 5800,
    });
    expect(sellAboveBook.nextCurrentValue).toBe(0);
    expect(sellAboveBook.nextInvestedCapital).toBe(0);
    expect(sellAboveBook.realizedDelta).toBe(800);
    expect(sellAboveBook.principalDelta).toBe(5000);
  });

  it("tracks productive asset (machine) net profit, operating expenses, and payback % without double counting", () => {
    const machine: FinanceInvestment = {
      id: "inv-machine-1",
      user_id: "u-1",
      account_id: "cash-1",
      name: "Máquina de café",
      ticker: "",
      asset_type: "equipment",
      platform: "Local",
      currency: "GTQ",
      quantity: 1,
      avg_cost_unit: 5000,
      invested_capital: 5000,
      current_value: 5000,
      realized_gains: 350, // Generated Q350 in cash
      dividends_received: 0,
      operating_expenses: 100, // Spent Q100 on supplies from cash
      target_allocation_pct: null,
      last_valued_at: "2026-12-25T00:00:00Z",
      notes: "",
      is_active: true,
      created_at: "2026-12-25T00:00:00Z",
      updated_at: "2026-12-25T00:00:00Z",
    };

    const m = computeInvestmentMetrics(machine, "GTQ", { USD: 7.75 });
    expect(m.isProductive).toBe(true);
    expect(m.unrealizedGain).toBe(0);
    expect(m.operatingCashflowNet).toBe(250); // 350 - 100
    expect(m.totalReturn).toBe(250);
    expect(m.paybackPct).toBe(5); // 250 / 5000 = 5%
    expect(m.roiPct).toBe(5);
  });
});
