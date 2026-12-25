import { describe, expect, it } from "vitest";
import {
  buildIncomeAutopilotPlan,
  computeAutopilotSelectionSummary,
} from "../income-autopilot";
import type { FinanceOverviewPayload } from "../../types";

function makeOverviewFixture(): FinanceOverviewPayload {
  return {
    month: "2026-12",
    today: "2026-12-25",
    preferences: {
      user_id: "u1",
      base_currency: "GTQ",
      fx_rates: { USD: 7.75 },
      default_expense_account_id: "acc-cash",
      reminder_hour_local: "08:30",
      default_card_reminder_days: [5, 2, 0],
      default_sub_reminder_days: [1, 0],
      sync_due_dates_to_calendar: true,
      monthly_essential_expenses: 2500,
      emergency_fund_months: 3,
      giving_pct: 10,
      stewardship_enabled: true,
    },
    accounts: [
      {
        id: "acc-cash",
        user_id: "u1",
        name: "Ahorros Banrural",
        account_type: "savings",
        institution: "Banrural",
        last4: "",
        currency: "GTQ",
        current_balance: 300,
        credit_limit: null,
        statement_balance: null,
        minimum_payment: null,
        cut_off_day: null,
        payment_due_day: null,
        reminder_days_before: [],
        cut_off_reminder_enabled: false,
        last_paid_cycle_key: "",
        notes: "",
        is_default: true,
        is_active: true,
        created_at: "",
        updated_at: "",
        cycle: null,
        balanceInBase: 300,
      },
      {
        id: "card-banrural",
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
        secondary_available_credit: -32.71,
        secondary_statement_balance: 244.79,
        secondary_minimum_payment: 25,
        credit_limit: 6400,
        statement_balance: 4703.38,
        minimum_payment: 645,
        cut_off_day: 5,
        payment_due_day: 31,
        reminder_days_before: [5, 2, 0],
        cut_off_reminder_enabled: true,
        last_paid_cycle_key: "",
        last_paid_min_cycle_key: "",
        notes: "",
        is_default: false,
        is_active: true,
        created_at: "",
        updated_at: "",
        balanceInBase: 6600.5,
        cycle: {
          nextCutOffDate: "2027-01-05",
          lastCutOffDate: "2026-12-05",
          nextDueDate: "2026-12-31",
          daysUntilCutOff: 11,
          daysUntilDue: 6,
          cycleKey: "2026-12",
          isPaidThisCycle: false,
          isMinimumPaidThisCycle: false,
          needsFreshStatementCapture: false,
          amountDueEstimate: 4703.38,
          minimumDueEstimate: 645,
          secondaryAmountDueEstimate: 244.79,
          secondaryMinimumDueEstimate: 25,
          utilizationPct: 104.1,
          urgency: "safe",
          daysOfFinancingIfBuyToday: 37,
        },
      },
    ],
    categories: [],
    transactions: [],
    recurring: [
      {
        id: "rec-agua",
        user_id: "u1",
        account_id: null,
        kind: "bill",
        name: "Agua potable",
        amount: 75,
        amount_mode: "fixed",
        last_paid_amount: null,
        currency: "GTQ",
        category_slug: "vivienda",
        frequency: "monthly",
        billing_day: 1,
        next_due_date: "2027-01-01",
        reminder_days_before: [1, 0],
        auto_log: false,
        total_installments: null,
        paid_installments: 0,
        last_paid_date: null,
        notes: "",
        status: "active",
        created_at: "",
        updated_at: "",
        isVariable: false,
        effectiveAmount: 75,
        isEstimated: false,
        daysUntilDue: 7,
        monthlyNormalizedInBase: 75,
        amountInBase: 75,
        accountLabel: null,
      },
      {
        id: "rec-luz",
        user_id: "u1",
        account_id: null,
        kind: "bill",
        name: "Energía eléctrica",
        amount: 350,
        amount_mode: "variable",
        last_paid_amount: 350,
        currency: "GTQ",
        category_slug: "vivienda",
        frequency: "monthly",
        billing_day: 1,
        next_due_date: "2027-01-01",
        reminder_days_before: [1, 0],
        auto_log: false,
        total_installments: null,
        paid_installments: 0,
        last_paid_date: null,
        notes: "",
        status: "active",
        created_at: "",
        updated_at: "",
        isVariable: true,
        effectiveAmount: 350,
        isEstimated: true,
        daysUntilDue: 7,
        monthlyNormalizedInBase: 350,
        amountInBase: 350,
        accountLabel: null,
      },
    ],
    investments: [],
    debts: [
      {
        id: "debt-david",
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
        daysUntilDue: 311,
      },
    ],
    tradingBridge: {
      openTradesCount: 0,
      openPremiumUsd: 0,
      openPremiumInBase: 0,
      monthRealizedPnlUsd: 0,
      monthRealizedPnlInBase: 0,
      allTimeRealizedPnlUsd: 0,
      allTimeRealizedPnlInBase: 0,
    },
    upcomingObligations: [],
    bestCardToday: null,
    summary: {
      monthIncomeInBase: 0,
      monthExpenseInBase: 0,
      monthInvestmentYieldInBase: 0,
      monthNetCashflowInBase: 0,
      monthDebtPaymentsInBase: 0,
      monthRealCashflowInBase: 0,
      liquidAssetsInBase: 300,
      totalCardDebtInBase: 6600.5,
      totalLoanDebtInBase: 0,
      totalGeneralDebtInBase: 900,
      totalDebtInBase: 7500.5,
      totalCardContadoInBase: 6600.5,
      totalCardMinimumInBase: 838.75,
      debtByCurrency: [],
      totalInvestmentsValueInBase: 0,
      totalInvestmentsCostInBase: 0,
      totalInvestmentsReturnInBase: 0,
      monthlyRecurringExpensesInBase: 425,
      monthlyRecurringIncomeInBase: 0,
      upcomingUnpaid30dInBase: 7025.5,
      projectedFreeLiquidityInBase: -6725.5,
      netWorthInBase: -7200.5,
    },
    expensesByCategory: [],
    incomeByCategory: [],
  };
}

describe("income-autopilot deterministic engine", () => {
  it("separates executable payment steps from reserve-only buckets and keeps variable recurring bills as reserves", () => {
    const overview = makeOverviewFixture();
    const plan = buildIncomeAutopilotPlan({
      overview,
      incomeAmountInBase: 3500,
      sourceAccountId: "acc-cash",
      includeGiving: true,
    });

    expect(plan.incomingAmountInBase).toBe(3500);
    expect(plan.sourceAccountId).toBe("acc-cash");
    expect(plan.totalExecutableInBase + plan.totalReservedInBase).toBeCloseTo(
      plan.totalAllocatedInBase,
      2
    );

    const bucketsExec = plan.executableSteps.map((s) => s.bucket);
    const bucketsReserve = plan.reserveSteps.map((s) => s.bucket);

    // Executable: giving (350), card minimum (838.75), fixed Agua (75), David installment (100), card contado remainder
    expect(bucketsExec).toContain("giving");
    expect(bucketsExec).toContain("card_minimum");
    expect(bucketsExec).toContain("person_installment");

    // Fixed recurring Agua is executable; variable Energía eléctrica stays reserved
    expect(plan.executableSteps.some((s) => s.targetId === "rec-agua")).toBe(true);
    expect(plan.reserveSteps.some((s) => s.targetId === "rec-luz")).toBe(true);
    expect(bucketsReserve).toContain("essential_reserve");

    const minStep = plan.executableSteps.find((s) => s.bucket === "card_minimum");
    expect(minStep?.allocatedInBase).toBe(838.75);
    expect(minStep?.cardPaymentTier).toBe("minimum");
  });

  it("omits giving step when includeGiving is false", () => {
    const overview = makeOverviewFixture();
    const plan = buildIncomeAutopilotPlan({
      overview,
      incomeAmountInBase: 2000,
      includeGiving: false,
    });

    expect(plan.givingPctApplied).toBe(0);
    expect(plan.executableSteps.some((s) => s.bucket === "giving")).toBe(false);
  });

  it("computes live checkbox selection totals accurately", () => {
    const summary = computeAutopilotSelectionSummary(
      [
        { selected: true, amountInBase: 350 },
        { selected: true, amountInBase: 838.75 },
        { selected: false, amountInBase: 1000 },
      ],
      3500
    );

    expect(summary.selectedCount).toBe(2);
    expect(summary.selectedTotalInBase).toBe(1188.75);
    expect(summary.remainingInAccountInBase).toBe(2311.25);
    expect(summary.exceedsIncoming).toBe(false);

    const over = computeAutopilotSelectionSummary(
      [{ selected: true, amountInBase: 4000 }],
      3500
    );
    expect(over.exceedsIncoming).toBe(true);
    expect(over.remainingInAccountInBase).toBe(-500);
  });
});
