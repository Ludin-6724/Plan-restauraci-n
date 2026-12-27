import { describe, expect, it } from "vitest";
import {
  STEWARDSHIP_STAGES,
  computeStewardshipSnapshot,
  evaluateSpendDecision,
  getStewardshipStageForAudience,
  getStewardshipStageOrder,
  simulateIncomeAllocation,
} from "../stewardship-engine";
import { computeCreditCardCycle } from "../billing-cycle";
import type {
  FinanceAccountWithCycle,
  FinanceDebtWithMetrics,
  FinanceOverviewPayload,
} from "../../types";

function makeBaseOverview(overrides?: Partial<FinanceOverviewPayload>): FinanceOverviewPayload {
  const today = "2026-12-24";
  const biCardBase: FinanceAccountWithCycle = {
    id: "card-bi-3383",
    user_id: "u1",
    name: "Banco Industrial Visa",
    account_type: "credit_card",
    institution: "Banco Industrial",
    last4: "3383",
    currency: "GTQ",
    current_balance: 1768.16,
    available_credit: -890.24,
    secondary_currency: "USD",
    secondary_balance: 290.26,
    secondary_available_credit: -111.28,
    secondary_statement_balance: 280.15,
    secondary_minimum_payment: 38.36,
    credit_limit: null,
    statement_balance: 1270.94,
    minimum_payment: 4.83,
    cut_off_day: 25,
    payment_due_day: 19,
    reminder_days_before: [5, 2, 0],
    cut_off_reminder_enabled: true,
    last_paid_cycle_key: "",
    last_paid_min_cycle_key: "",
    last_statement_captured_at: "2026-12-24T18:00:00Z",
    notes: "",
    is_default: false,
    is_active: true,
    created_at: "",
    updated_at: "",
    balanceInBase: 4017.68,
    cycle: null,
  };
  biCardBase.cycle = computeCreditCardCycle(biCardBase, today);

  const debts: FinanceDebtWithMetrics[] = [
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
      daysUntilDue: 312,
    },
    {
      id: "debt-eisy",
      user_id: "u1",
      creditor: "Eisy Cabrera",
      title: "Personal",
      category: "person",
      currency: "GTQ",
      original_amount: 2000,
      remaining_balance: 2000,
      due_date: "2027-06-23",
      monthly_payment: null,
      reminder_days_before: [3, 0],
      status: "active",
      notes: "",
      paid_at: null,
      created_at: "",
      updated_at: "",
      remainingInBase: 2000,
      originalInBase: 2000,
      paidAmount: 0,
      progressPct: 0,
      daysUntilDue: 181,
    },
  ];

  const base: FinanceOverviewPayload = {
    month: "2026-12",
    today,
    preferences: {
      user_id: "u1",
      base_currency: "GTQ",
      fx_rates: { USD: 7.75 },
      default_expense_account_id: null,
      reminder_hour_local: "08:30",
      default_card_reminder_days: [5, 2, 0],
      default_sub_reminder_days: [2, 0],
      sync_due_dates_to_calendar: true,
      monthly_essential_expenses: 2500,
      emergency_fund_months: 3,
      giving_pct: 10,
      stewardship_enabled: true,
    },
    accounts: [biCardBase],
    categories: [],
    transactions: [],
    recurring: [],
    investments: [],
    debts,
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
      liquidAssetsInBase: 0,
      totalCardDebtInBase: 4017.68,
      totalLoanDebtInBase: 0,
      totalGeneralDebtInBase: 2900,
      totalDebtInBase: 6917.68,
      totalCardContadoInBase: 3442.1,
      totalCardMinimumInBase: 302.12,
      debtByCurrency: [
        { currency: "GTQ", nativeTotal: 4668.16, equivalentInBase: 4668.16, fxRateToBase: 1 },
        { currency: "USD", nativeTotal: 290.26, equivalentInBase: 2249.52, fxRateToBase: 7.75 },
      ],
      totalInvestmentsValueInBase: 0,
      totalInvestmentsCostInBase: 0,
      totalInvestmentsReturnInBase: 0,
      monthlyRecurringExpensesInBase: 0,
      monthlyRecurringIncomeInBase: 0,
      upcomingUnpaid30dInBase: 3442.1,
      projectedFreeLiquidityInBase: -3442.1,
      netWorthInBase: -6917.68,
    },
    expensesByCategory: [],
    incomeByCategory: [],
  };

  return {
    ...base,
    ...overrides,
    summary: {
      ...base.summary,
      ...(overrides?.summary ?? {}),
    },
    preferences: {
      ...base.preferences,
      ...(overrides?.preferences ?? {}),
    },
  };
}

describe("stewardship-engine", () => {
  it("classifies Stage 1 Crisis Stabilization when capital is zero or cards are over-limit, keeping investing locked to Paper Trading", () => {
    const overview = makeBaseOverview();
    const snap = computeStewardshipSnapshot(overview);

    expect(snap.stage.code).toBe("CRISIS_STABILIZATION");
    expect(snap.stage.stageNumber).toBe(1);
    expect(snap.hasOverLimitCards).toBe(true);
    expect(snap.investingGate.etfStocksUnlocked).toBe(false);
    expect(snap.investingGate.optionsRealCapitalUnlocked).toBe(false);
    expect(snap.investingGate.paperTradingRecommended).toBe(true);
    expect(snap.priorityQueue[0]?.bucket).toBe("card_minimum");
    expect(snap.priorityQueue[0]?.amountInBase).toBe(302.12);
  });

  it("progresses cleanly through Stages 2 -> 6 and unlocks 10% real options cap only after zero debt + emergency fund + base investments", () => {
    const base = makeBaseOverview();
    const nonOverLimitCard = {
      ...base.accounts[0]!,
      available_credit: 2000,
      secondary_available_credit: 200,
    };

    const stage2 = computeStewardshipSnapshot(
      makeBaseOverview({
        accounts: [nonOverLimitCard],
        summary: { ...base.summary, liquidAssetsInBase: 2000 },
      })
    );
    expect(stage2.stage.code).toBe("CARD_ELIMINATION");

    const stage3 = computeStewardshipSnapshot(
      makeBaseOverview({
        accounts: [],
        summary: {
          ...base.summary,
          liquidAssetsInBase: 2000,
          totalCardDebtInBase: 0,
          totalDebtInBase: 2900,
        },
      })
    );
    expect(stage3.stage.code).toBe("PEOPLE_DEBTS");

    const stage4 = computeStewardshipSnapshot(
      makeBaseOverview({
        accounts: [],
        debts: [],
        summary: {
          ...base.summary,
          liquidAssetsInBase: 4000,
          totalCardDebtInBase: 0,
          totalGeneralDebtInBase: 0,
          totalDebtInBase: 0,
        },
      })
    );
    expect(stage4.stage.code).toBe("EMERGENCY_BUFFER");
    expect(stage4.investingGate.etfStocksUnlocked).toBe(false);

    const stage5 = computeStewardshipSnapshot(
      makeBaseOverview({
        accounts: [],
        debts: [],
        summary: {
          ...base.summary,
          liquidAssetsInBase: 9000,
          totalCardDebtInBase: 0,
          totalGeneralDebtInBase: 0,
          totalDebtInBase: 0,
          totalInvestmentsValueInBase: 0,
        },
      })
    );
    expect(stage5.stage.code).toBe("WEALTH_BUILDING");
    expect(stage5.investingGate.etfStocksUnlocked).toBe(true);
    expect(stage5.investingGate.optionsRealCapitalUnlocked).toBe(false);

    const stage6 = computeStewardshipSnapshot(
      makeBaseOverview({
        accounts: [],
        debts: [],
        summary: {
          ...base.summary,
          liquidAssetsInBase: 17500, // 10,000 above 7,500 emergency target
          totalCardDebtInBase: 0,
          totalGeneralDebtInBase: 0,
          totalDebtInBase: 0,
          totalInvestmentsValueInBase: 5000,
        },
      })
    );
    expect(stage6.stage.code).toBe("OPTIONS_TRADING_READY");
    expect(stage6.investingGate.optionsRealCapitalUnlocked).toBe(true);
    expect(stage6.investingGate.suggestedRealOptionsCapInBase).toBe(1000); // 10% of Q10,000 surplus
  });

  it("allocates incoming project income in strict waterfall order without double-allocating or exceeding total", () => {
    const overview = makeBaseOverview();

    const plan2500 = simulateIncomeAllocation(overview, 2500, { isNewIncome: true });
    expect(plan2500.totalAllocatedInBase).toBe(2500);
    expect(plan2500.unallocatedRemainderInBase).toBe(0);
    expect(plan2500.steps[0]?.bucket).toBe("giving");
    expect(plan2500.steps[0]?.allocatedInBase).toBe(250); // 10%
    expect(plan2500.steps.some((s) => s.bucket === "essential_reserve")).toBe(true);
    expect(
      plan2500.steps.find((s) => s.bucket === "card_minimum")?.allocatedInBase
    ).toBe(302.12);
    expect(
      plan2500.steps.find((s) => s.bucket === "person_installment")?.allocatedInBase
    ).toBe(100);

    // Large windfall clears cards, people debts, emergency fund, then splits surplus 90% ETF / 10% Options
    const planWindfall = simulateIncomeAllocation(overview, 30000, {
      isNewIncome: true,
      givingPctOverride: 10,
    });
    expect(planWindfall.totalAllocatedInBase).toBe(30000);
    expect(planWindfall.steps.some((s) => s.bucket === "emergency_fund")).toBe(true);
    expect(planWindfall.steps.some((s) => s.bucket === "etf_stocks")).toBe(true);
    expect(planWindfall.steps.some((s) => s.bucket === "options_capital")).toBe(true);
  });

  it("enforces deterministic Spend Guard verdicts across zero-cash, tight-productive, and safe-margin scenarios", () => {
    const noCash = evaluateSpendDecision(makeBaseOverview(), 150, {
      isBusinessProductive: false,
    });
    expect(noCash.verdict).toBe("NO_RECOMENDADO");

    const base = makeBaseOverview();
    const tightProductive = evaluateSpendDecision(
      makeBaseOverview({
        summary: { ...base.summary, liquidAssetsInBase: 800 },
      }),
      200,
      { isBusinessProductive: true }
    );
    expect(tightProductive.verdict).toBe("SOLO_SI_GENERA_INGRESO");

    const comfortable = evaluateSpendDecision(
      makeBaseOverview({
        accounts: [],
        debts: [],
        summary: {
          ...base.summary,
          liquidAssetsInBase: 10000,
          totalCardDebtInBase: 0,
          totalGeneralDebtInBase: 0,
          totalDebtInBase: 0,
        },
      }),
      200,
      { isBusinessProductive: false }
    );
    expect(comfortable.verdict).toBe("APROBADO_CON_CAUTELA");
  });

  it("handles unestimated variable recurring reminders safely without NaN or zero-amount allocation steps", () => {
    const base = makeBaseOverview();
    const overviewWithVariableBill = makeBaseOverview({
      recurring: [
        {
          id: "rec-var-1",
          user_id: "user-1",
          account_id: null,
          kind: "bill",
          name: "Energía eléctrica",
          amount: null,
          amount_mode: "variable",
          last_paid_amount: null,
          currency: "GTQ",
          category_slug: "vivienda",
          frequency: "monthly",
          billing_day: 15,
          next_due_date: "2026-12-28",
          reminder_days_before: [2, 0],
          auto_log: false,
          total_installments: null,
          paid_installments: 0,
          last_paid_date: null,
          notes: "",
          status: "active",
          created_at: "2026-12-01T00:00:00Z",
          updated_at: "2026-12-01T00:00:00Z",
          isVariable: true,
          effectiveAmount: 0,
          isEstimated: false,
          daysUntilDue: 4,
          monthlyNormalizedInBase: 0,
          amountInBase: 0,
          accountLabel: null,
        },
      ],
      summary: {
        ...base.summary,
        liquidAssetsInBase: 3000,
      },
    });

    const snap = computeStewardshipSnapshot(overviewWithVariableBill);
    expect(Number.isFinite(snap.obligations14dInBase)).toBe(true);
    const varPriority = snap.priorityQueue.find((p) => p.targetId === "rec-var-1");
    expect(varPriority?.label).toContain("Servicio variable");
    expect(varPriority?.reason).toContain("pendiente de monto");

    const alloc = simulateIncomeAllocation(overviewWithVariableBill, 2000, {
      isNewIncome: true,
    });
    expect(alloc.steps.some((s) => s.targetId === "rec-var-1")).toBe(false);
    expect(alloc.totalAllocatedInBase).toBe(2000);
  });

  it("adapts stewardship stage copy for SaaS customers without leaking options-trading jargon", () => {
    const ownerStage6 = getStewardshipStageForAudience(
      STEWARDSHIP_STAGES.OPTIONS_TRADING_READY,
      false
    );
    const saasStage6 = getStewardshipStageForAudience(
      STEWARDSHIP_STAGES.OPTIONS_TRADING_READY,
      true
    );

    expect(ownerStage6.title).toContain("Opciones");
    expect(saasStage6.title).not.toMatch(/trading|opciones|derivados|ibkr/i);
    expect(saasStage6.goalSummary).not.toMatch(/trading|opciones|derivados|ibkr/i);
    expect(getStewardshipStageOrder(true)).toHaveLength(6);
    expect(
      getStewardshipStageOrder(true).every(
        (st) =>
          !/trading|opciones|derivados|ibkr/i.test(
            `${st.title} ${st.shortTitle} ${st.goalSummary}`
          )
      )
    ).toBe(true);

    const saasOverview = makeBaseOverview({
      preferences: {
        ...makeBaseOverview().preferences,
        giving_pct: 5,
      },
      accounts: [],
      debts: [],
      summary: {
        ...makeBaseOverview().summary,
        liquidAssetsInBase: 25000,
        totalCardDebtInBase: 0,
        totalGeneralDebtInBase: 0,
        totalDebtInBase: 0,
        totalInvestmentsValueInBase: 10000,
      },
    });
    const saasSnap = computeStewardshipSnapshot(saasOverview, { isSaasCustomer: true });
    expect(saasSnap.nextStageMilestone).not.toMatch(/trading|opciones/i);
    expect(saasSnap.investingGate.gateMessage).not.toMatch(/trading|opciones|paper/i);

    const saasAlloc = simulateIncomeAllocation(saasOverview, 10000, {
      isNewIncome: true,
      isSaasCustomer: true,
    });
    expect(
      saasAlloc.steps.every(
        (step) => !/trading|opciones|diezmo/i.test(`${step.label} ${step.impactNote}`)
      )
    ).toBe(true);
  });
});
