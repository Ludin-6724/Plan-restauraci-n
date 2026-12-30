import { describe, expect, it } from "vitest";
import type { FinanceOverviewPayload } from "@/features/finance/types";
import {
  formatDeterministicFinanceReply,
  matchDeterministicFinanceQuery,
} from "../finance-query-fast-path";

function makeMockOverview(
  overrides?: Partial<FinanceOverviewPayload>
): FinanceOverviewPayload {
  return {
    month: "2026-12",
    today: "2026-12-30",
    preferences: {
      user_id: "u1",
      base_currency: "GTQ",
      fx_rates: { USD: 7.75 },
      default_expense_account_id: "acc-1",
      reminder_hour_local: "08:00",
      default_card_reminder_days: [5, 2, 0],
      default_sub_reminder_days: [3, 0],
      sync_due_dates_to_calendar: true,
      weekly_digest_day: 0,
      emergency_fund_months: 6,
    },
    accounts: [
      {
        id: "acc-1",
        user_id: "u1",
        name: "Monetaria BI",
        account_type: "checking",
        institution: "Banco Industrial",
        last4: "1234",
        currency: "GTQ",
        current_balance: 8500,
        secondary_currency: null,
        secondary_balance: 0,
        secondary_statement_balance: null,
        secondary_minimum_payment: null,
        credit_limit: null,
        available_credit: null,
        statement_balance: null,
        minimum_payment: null,
        monthly_interest_rate_pct: null,
        cut_off_day: null,
        payment_due_day: null,
        reminder_days_before: [],
        cut_off_reminder_enabled: false,
        last_paid_cycle_key: "",
        last_statement_captured_at: null,
        is_default: true,
        is_active: true,
        is_favorite: true,
        color_key: undefined,
        notes: "",
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-12-30T00:00:00Z",
        cycle: null,
        balanceInBase: 8500,
      },
    ],
    categories: [
      {
        id: "cat-1",
        user_id: "u1",
        slug: "alimentacion",
        name: "Alimentación",
        kind: "expense",
        monthly_budget: 2500,
        is_archived: false,
      },
    ],
    transactions: [
      {
        id: "tx-1",
        user_id: "u1",
        tx_type: "expense",
        amount: 600,
        currency: "GTQ",
        fx_rate_to_base: 1,
        amount_in_base: 600,
        tx_date: "2026-12-10",
        account_id: "acc-1",
        counterparty_account_id: null,
        investment_id: null,
        recurring_item_id: null,
        debt_id: null,
        category_slug: "alimentacion",
        merchant: "Super",
        description: "Mercado",
        tags: [],
        source: "MANUAL",
        created_at: "2026-12-10T00:00:00Z",
        updated_at: "2026-12-10T00:00:00Z",
      },
      {
        id: "tx-2",
        user_id: "u1",
        tx_type: "expense",
        amount: 400,
        currency: "GTQ",
        fx_rate_to_base: 1,
        amount_in_base: 400,
        tx_date: "2026-12-18",
        account_id: "acc-1",
        counterparty_account_id: null,
        investment_id: null,
        recurring_item_id: null,
        debt_id: null,
        category_slug: "transporte",
        merchant: "Gasolina",
        description: "",
        tags: [],
        source: "MANUAL",
        created_at: "2026-12-18T00:00:00Z",
        updated_at: "2026-12-18T00:00:00Z",
      },
    ],
    recurring: [],
    investments: [],
    debts: [],
    tradingBridge: {
      openTradesCount: 0,
      openPremiumUsd: 0,
      openPremiumInBase: 0,
      monthRealizedPnlUsd: 0,
      monthRealizedPnlInBase: 0,
      allTimeRealizedPnlUsd: 0,
      allTimeRealizedPnlInBase: 0,
    },
    upcomingObligations: [
      {
        id: "ob-1",
        kind: "card_payment",
        title: "Visa BAC ••4421",
        subtitle: "Pago contado",
        dueDate: "2027-01-02",
        daysUntil: 3,
        amount: 1850,
        currency: "GTQ",
        amountInBase: 1850,
        secondaryAmount: 45,
        secondaryCurrency: "USD",
        minimumAmount: 300,
        urgency: "upcoming_5d",
        isPaid: false,
        targetId: "card-1",
        cycleKey: "2026-12",
      },
    ],
    bestCardToday: {
      accountId: "card-1",
      name: "Visa BAC",
      last4: "4421",
      daysOfFinancing: 44,
      nextCutOffDate: "2027-01-22",
    },
    summary: {
      monthIncomeInBase: 12000,
      monthExpenseInBase: 1000,
      monthInvestmentYieldInBase: 0,
      monthNetCashflowInBase: 11000,
      monthDebtPaymentsInBase: 0,
      monthRealCashflowInBase: 11000,
      liquidAssetsInBase: 8500,
      totalCardDebtInBase: 2200,
      totalLoanDebtInBase: 0,
      totalGeneralDebtInBase: 0,
      totalDebtInBase: 2200,
      totalCardContadoInBase: 1850,
      totalCardMinimumInBase: 300,
      debtByCurrency: [],
      totalInvestmentsValueInBase: 0,
      totalInvestmentsCostInBase: 0,
      totalInvestmentsReturnInBase: 0,
      monthlyRecurringExpensesInBase: 0,
      monthlyRecurringIncomeInBase: 0,
      monthlyFixedRecurringInBase: 0,
      monthlyVariableEstimateInBase: 0,
      upcomingUnpaid30dInBase: 1850,
      projectedFreeLiquidityInBase: 6650,
      netWorthInBase: 6300,
    },
    expensesByCategory: [],
    incomeByCategory: [],
    ...overrides,
  };
}

describe("finance-query-fast-path", () => {
  it("matches the 4 unambiguous read-only financial queries", () => {
    expect(matchDeterministicFinanceQuery("¿Qué tarjeta o pago vence pronto?")).toBe(
      "UPCOMING_PAYMENTS"
    );
    expect(matchDeterministicFinanceQuery("¿Qué tarjeta vence pronto y cuánto debo?")).toBe(
      "UPCOMING_PAYMENTS"
    );
    expect(matchDeterministicFinanceQuery("¿Cuánto llevo gastado este mes?")).toBe(
      "MONTH_SPENDING"
    );
    expect(
      matchDeterministicFinanceQuery("¿Cuánto llevo gastado este mes por categoría?")
    ).toBe("MONTH_SPENDING");
    expect(matchDeterministicFinanceQuery("¿Con qué tarjeta me conviene comprar hoy?")).toBe(
      "BEST_CARD_TODAY"
    );
    expect(matchDeterministicFinanceQuery("¿Cuánto tengo en mis cuentas?")).toBe(
      "LIQUID_BALANCES"
    );
  });

  it("defers to Gemini on writes, historical periods, category filters, or mixed domains", () => {
    expect(matchDeterministicFinanceQuery("Gasté Q45 en café hoy")).toBeNull();
    expect(matchDeterministicFinanceQuery("Pagué la tarjeta BAC Q500")).toBeNull();
    expect(matchDeterministicFinanceQuery("¿Cuánto gasté en noviembre?")).toBeNull();
    expect(matchDeterministicFinanceQuery("¿Cuánto gasté el mes pasado?")).toBeNull();
    expect(matchDeterministicFinanceQuery("¿Cuánto llevo gastado en café este mes?")).toBeNull();
    expect(matchDeterministicFinanceQuery("¿Qué reuniones tengo mañana y cuánto debo?")).toBeNull();
  });

  it("formats accurate, ledger-consistent Markdown replies for all 4 intents", () => {
    const overview = makeMockOverview();

    const upcoming = formatDeterministicFinanceReply("UPCOMING_PAYMENTS", overview);
    expect(upcoming).toContain("Visa BAC ••4421");
    expect(upcoming).toContain("3 días");
    expect(upcoming).toContain("$45.00");

    const spending = formatDeterministicFinanceReply("MONTH_SPENDING", overview);
    expect(spending).toContain("Alimentación");
    expect(spending).toContain("60%");

    const bestCard = formatDeterministicFinanceReply("BEST_CARD_TODAY", overview);
    expect(bestCard).toContain("Visa BAC ••4421");
    expect(bestCard).toContain("44 días");

    const balances = formatDeterministicFinanceReply("LIQUID_BALANCES", overview);
    expect(balances).toContain("Monetaria BI");
    expect(balances).toContain("8,500");
  });
});
