import { describe, expect, it } from "vitest";
import {
  buildWeeklyCloseBrief,
  formatWeeklyCloseContextBlock,
} from "../weekly-close-brief";
import type { FinanceOverviewPayload } from "../../types";

function makeMinimalOverview(): Pick<
  FinanceOverviewPayload,
  "today" | "preferences" | "accounts" | "recurring" | "receivables" | "upcomingObligations"
> {
  return {
    today: "2026-12-28",
    preferences: {
      user_id: "u1",
      base_currency: "GTQ",
      fx_rates: { USD: 7.75 },
      default_expense_account_id: null,
      reminder_hour_local: "08:30",
      default_card_reminder_days: [5, 2, 0],
      default_sub_reminder_days: [1, 0],
      sync_due_dates_to_calendar: true,
      weekly_digest_enabled: true,
      weekly_digest_day: 1,
      monthly_essential_expenses: 5000,
      giving_pct: 10,
      emergency_fund_months: 3,
      created_at: "2026-12-01T00:00:00Z",
      updated_at: "2026-12-01T00:00:00Z",
    },
    accounts: [
      {
        id: "acc-cash",
        user_id: "u1",
        name: "Efectivo",
        account_type: "cash",
        institution: "",
        last4: "",
        currency: "GTQ",
        current_balance: 350,
        available_credit: null,
        secondary_currency: null,
        secondary_balance: 0,
        secondary_available_credit: null,
        secondary_statement_balance: null,
        secondary_minimum_payment: null,
        credit_limit: null,
        statement_balance: null,
        minimum_payment: null,
        monthly_interest_rate_pct: null,
        cut_off_day: null,
        payment_due_day: null,
        reminder_days_before: [],
        cut_off_reminder_enabled: false,
        last_paid_cycle_key: "",
        last_paid_min_cycle_key: "",
        last_statement_captured_at: null,
        notes: "",
        is_default: true,
        is_active: true,
        created_at: "2026-12-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
        balanceInBase: 350,
        cycle: null,
      },
      {
        id: "acc-bank",
        user_id: "u1",
        name: "Ahorros Banrural",
        account_type: "savings",
        institution: "Banrural",
        last4: "",
        currency: "GTQ",
        current_balance: 1200,
        available_credit: null,
        secondary_currency: null,
        secondary_balance: 0,
        secondary_available_credit: null,
        secondary_statement_balance: null,
        secondary_minimum_payment: null,
        credit_limit: null,
        statement_balance: null,
        minimum_payment: null,
        monthly_interest_rate_pct: null,
        cut_off_day: null,
        payment_due_day: null,
        reminder_days_before: [],
        cut_off_reminder_enabled: false,
        last_paid_cycle_key: "",
        last_paid_min_cycle_key: "",
        last_statement_captured_at: null,
        notes: "",
        is_default: false,
        is_active: true,
        created_at: "2026-12-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
        balanceInBase: 1200,
        cycle: null,
      },
    ],
    recurring: [
      {
        id: "rec-luz",
        user_id: "u1",
        account_id: null,
        kind: "bill",
        name: "Energía eléctrica",
        amount: null,
        amount_mode: "variable",
        last_paid_amount: 420,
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
        created_at: "2026-12-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
        isVariable: true,
        effectiveAmount: 420,
        isEstimated: true,
        daysUntilDue: 4,
        monthlyNormalizedInBase: 420,
        amountInBase: 420,
        accountLabel: null,
      },
      {
        id: "rec-far",
        user_id: "u1",
        account_id: null,
        kind: "bill",
        name: "Agua lejana",
        amount: null,
        amount_mode: "variable",
        last_paid_amount: null,
        currency: "GTQ",
        category_slug: "vivienda",
        frequency: "monthly",
        billing_day: 20,
        next_due_date: "2027-01-20",
        reminder_days_before: [1, 0],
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
        isEstimated: true,
        daysUntilDue: 23,
        monthlyNormalizedInBase: 0,
        amountInBase: 0,
        accountLabel: null,
      },
    ],
    receivables: [
      {
        id: "recbl-1",
        user_id: "u1",
        client_name: "Clínica Central",
        project_title: "App web",
        category: "project",
        currency: "GTQ",
        original_amount: 3500,
        received_amount: 1000,
        remaining_amount: 2500,
        expected_date: "2026-12-30",
        status: "partial",
        reminder_days_before: [2, 0],
        notes: "",
        collected_at: null,
        created_at: "2026-12-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
        remainingInBase: 2500,
        originalInBase: 3500,
        receivedInBase: 1000,
        progressPct: 28.6,
        daysUntilExpected: 2,
      },
      {
        id: "recbl-overdue",
        user_id: "u1",
        client_name: "Taller Norte",
        project_title: "Landing",
        category: "project",
        currency: "USD",
        original_amount: 200,
        received_amount: 0,
        remaining_amount: 200,
        expected_date: "2026-12-25",
        status: "pending",
        reminder_days_before: [2, 0],
        notes: "",
        collected_at: null,
        created_at: "2026-12-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
        remainingInBase: 1550,
        originalInBase: 1550,
        receivedInBase: 0,
        progressPct: 0,
        daysUntilExpected: -3,
      },
    ],
    upcomingObligations: [
      {
        id: "card-1",
        kind: "card_payment",
        title: "Banrural Sueña Visa",
        subtitle: "Vence día 31",
        dueDate: "2026-12-31",
        daysUntil: 3,
        amount: 4700,
        currency: "GTQ",
        amountInBase: 5475,
        secondaryAmount: 100,
        secondaryCurrency: "USD",
        minimumAmount: 650,
        secondaryMinimumAmount: 20,
        isMinimumPaid: false,
        urgency: "upcoming_5d",
        isPaid: false,
        targetId: "card-id-1",
        cycleKey: "2026-12",
      },
      {
        id: "rec-1",
        kind: "recurring_due",
        title: "Internet",
        subtitle: "Fijo",
        dueDate: "2027-01-02",
        daysUntil: 5,
        amount: 180,
        currency: "GTQ",
        amountInBase: 180,
        urgency: "upcoming_5d",
        isPaid: false,
        targetId: "rec-net",
        cycleKey: null,
      },
    ],
  };
}

describe("weekly-close-brief engine", () => {
  it("collects all 4 weekly close buckets accurately with mixed GTQ/USD obligations and receivables", () => {
    const overview = makeMinimalOverview();
    const brief = buildWeeklyCloseBrief(overview);

    // 1) Upcoming 7d totals: Q4,700 + Q180 = Q4,880 + $100 (Q775) = Q5,655 contado
    expect(brief.upcoming7d.itemCount).toBe(2);
    expect(brief.upcoming7d.contado.totalInBase).toBe(5655);
    // Minimum scenario: Q650 + Q180 = Q830 + $20 (Q155) = Q985
    expect(brief.upcoming7d.minimum.totalInBase).toBe(985);

    // 2) Only variable bills due within 7 days
    expect(brief.pendingVariableBills7d).toHaveLength(1);
    expect(brief.pendingVariableBills7d[0]!.name).toBe("Energía eléctrica");
    expect(brief.pendingVariableBills7d[0]!.referenceAmount).toBe(420);

    // 3) Liquid accounts to reconcile
    expect(brief.liquidAccounts).toHaveLength(2);
    expect(brief.liquidAccounts.map((a) => a.label)).toEqual([
      "Efectivo",
      "Ahorros Banrural",
    ]);

    // 4) Receivables due within 7d sorted overdue-first
    expect(brief.pendingReceivables7d).toHaveLength(2);
    expect(brief.pendingReceivables7d[0]!.clientName).toBe("Taller Norte");
    expect(brief.pendingReceivables7d[0]!.daysUntilExpected).toBe(-3);
    expect(brief.pendingReceivables7d[1]!.clientName).toBe("Clínica Central");
  });

  it("formats a compact FINANCE_WEEKLY_CLOSE prompt block with all 4 sections", () => {
    const block = formatWeeklyCloseContextBlock(makeMinimalOverview());

    expect(block).toContain("FINANCE_WEEKLY_CLOSE (checklist 2 min al 2026-12-28):");
    expect(block).toContain("1) PAGOS_7D");
    expect(block).toContain("CONTADO=[");
    expect(block).toContain("SOLO_MINIMO=[");
    expect(block).toContain("2) VARIABLES_7D_POR_CONFIRMAR: Energía eléctrica");
    expect(block).toContain("3) CUENTAS_LIQUIDAS_A_CUADRAR: Efectivo=");
    expect(block).toContain("4) COBROS_ESPERADOS_7D: Taller Norte");
    expect(block).toContain("atrasado 3d");
  });
});
