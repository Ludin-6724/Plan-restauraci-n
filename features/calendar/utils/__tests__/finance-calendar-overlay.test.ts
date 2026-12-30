import { describe, expect, it } from "vitest";
import type { FinanceOverviewPayload } from "@/features/finance/types";
import type { CalendarEvent } from "../../types";
import {
  buildFinanceCalendarItems,
  mergeCalendarWithFinanceOverlay,
  summarizeCalendarMonth,
} from "../finance-calendar-overlay";

function makeOverviewFixture(): FinanceOverviewPayload {
  return {
    month: "2026-12",
    today: "2026-12-29",
    preferences: {
      user_id: "user-1",
      base_currency: "GTQ",
      fx_rates: { USD: 7.75 },
      default_expense_account_id: null,
      reminder_hour_local: "08:30",
      default_card_reminder_days: [5, 2, 0],
      default_sub_reminder_days: [1, 0],
      sync_due_dates_to_calendar: true,
      weekly_digest_enabled: true,
      weekly_digest_day: 1,
      monthly_essential_expenses: 2500,
      emergency_fund_months: 3,
      giving_pct: 0,
      stewardship_enabled: true,
      sat_tax_enabled: false,
      sat_tax_regime: "pequeno_contribuyente",
      sat_tax_rate_pct: 5,
      sat_reminder_days: [25, 28, 31],
      recurrente_holding_account_id: null,
      recurrente_invoice_mode: "all_card_charges",
    },
    accounts: [
      {
        id: "card-1",
        user_id: "user-1",
        name: "Visa BI",
        account_type: "credit_card",
        institution: "Banco Industrial",
        last4: "3383",
        currency: "GTQ",
        current_balance: 1200,
        available_credit: 5000,
        secondary_currency: "USD",
        secondary_balance: 50,
        secondary_available_credit: null,
        secondary_statement_balance: 50,
        secondary_minimum_payment: 15,
        credit_limit: 8000,
        statement_balance: 1200,
        minimum_payment: 200,
        monthly_interest_rate_pct: 3.5,
        cut_off_day: 15,
        payment_due_day: 5,
        reminder_days_before: [5, 2, 0],
        cut_off_reminder_enabled: true,
        last_paid_cycle_key: "",
        last_paid_min_cycle_key: "",
        last_statement_captured_at: null,
        notes: "",
        is_default: false,
        is_active: true,
        created_at: "2026-12-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
        balanceInBase: 1587.5,
        cycle: null,
      },
    ],
    categories: [],
    transactions: [],
    recurring: [
      {
        id: "rec-1",
        user_id: "user-1",
        account_id: null,
        kind: "bill",
        name: "Internet",
        amount: 295,
        amount_mode: "fixed",
        last_paid_amount: null,
        currency: "GTQ",
        category_slug: "vivienda",
        frequency: "monthly",
        billing_day: 10,
        next_due_date: "2027-01-10",
        reminder_days_before: [1, 0],
        auto_log: false,
        total_installments: null,
        paid_installments: 0,
        last_paid_date: null,
        notes: "",
        status: "active",
        created_at: "2026-12-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
        isVariable: false,
        effectiveAmount: 295,
        isEstimated: false,
        daysUntilDue: 12,
        monthlyNormalizedInBase: 295,
        amountInBase: 295,
        accountLabel: null,
      },
    ],
    investments: [],
    debts: [
      {
        id: "debt-1",
        user_id: "user-1",
        creditor: "Carlos",
        title: "Préstamo personal",
        category: "person",
        currency: "GTQ",
        original_amount: 1000,
        remaining_balance: 500,
        due_date: "2027-01-20",
        monthly_payment: null,
        reminder_days_before: [2, 0],
        status: "active",
        notes: "",
        paid_at: null,
        created_at: "2026-12-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
        remainingInBase: 500,
        originalInBase: 1000,
        paidAmount: 500,
        progressPct: 50,
        daysUntilDue: 22,
      },
    ],
    receivables: [
      {
        id: "rcv-1",
        user_id: "user-1",
        client_name: "Granja La Bendición",
        project_title: "Mensualidad",
        category: "project",
        currency: "GTQ",
        original_amount: 250,
        received_amount: 0,
        remaining_amount: 250,
        expected_date: "2027-01-28",
        status: "pending",
        reminder_days_before: [1, 0],
        notes: "",
        collected_at: null,
        created_at: "2026-12-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
        remainingInBase: 250,
        originalInBase: 250,
        receivedInBase: 0,
        progressPct: 0,
        daysUntilExpected: 30,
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
    summary: {} as FinanceOverviewPayload["summary"],
    expensesByCategory: [],
    incomeByCategory: [],
  };
}

describe("finance-calendar-overlay", () => {
  it("projects card cut-offs, dual-currency card payments, recurring bills, debts, and receivables across multiple months", () => {
    const overview = makeOverviewFixture();
    const projected = buildFinanceCalendarItems(overview, "2027-01-01", "2027-02-28");

    const janCardDue = projected.find(
      (i) => i.meta.kind === "card_due" && i.meta.dueDateYmd === "2027-01-05"
    );
    expect(janCardDue).toBeDefined();
    expect(janCardDue!.meta.amountLabel).toContain("Q1,200.00");
    expect(janCardDue!.meta.amountLabel).toContain("$50.00");
    expect(janCardDue!.meta.targetTab).toBe("tarjetas");

    const febCardCutoff = projected.find(
      (i) => i.meta.kind === "card_cutoff" && i.meta.dueDateYmd === "2027-02-15"
    );
    expect(febCardCutoff).toBeDefined();

    const janInternet = projected.find(
      (i) => i.meta.kind === "recurring_bill" && i.meta.dueDateYmd === "2027-01-10"
    );
    const febInternet = projected.find(
      (i) => i.meta.kind === "recurring_bill" && i.meta.dueDateYmd === "2027-02-10"
    );
    expect(janInternet?.meta.amountLabel).toBe("Q295.00");
    expect(febInternet?.meta.amountLabel).toBe("Q295.00");

    const debt = projected.find((i) => i.meta.kind === "debt_due");
    expect(debt?.meta.dueDateYmd).toBe("2027-01-20");
    expect(debt?.meta.targetTab).toBe("deudas");

    const receivable = projected.find((i) => i.meta.kind === "receivable");
    expect(receivable?.meta.dueDateYmd).toBe("2027-01-28");
    expect(receivable?.meta.isIncome).toBe(true);
    expect(receivable?.meta.targetTab).toBe("cobrar");
  });

  it("suppresses static fin:* mirror rows and summarizes monthly payments, collections, and personal events accurately", () => {
    const overview = makeOverviewFixture();
    const projected = buildFinanceCalendarItems(overview, "2027-01-01", "2027-01-31");

    const personalAndMirror: CalendarEvent[] = [
      {
        id: "mirror-1",
        user_id: "user-1",
        title: "Pago Internet",
        starts_at: "2027-01-10T06:00:00.000Z",
        ends_at: "2027-01-10T23:59:00.000Z",
        all_day: true,
        category: "finanzas",
        location: "/finanzas",
        notes: "",
        status: "CONFIRMED",
        reminder_minutes_before: null,
        remind_at: null,
        reminder_status: "NONE",
        reminded_at: null,
        recurrence_group_id: null,
        source: "AGENT",
        source_ref: "fin:rec:rec-1",
        created_at: "2026-12-29T00:00:00Z",
        updated_at: "2026-12-29T00:00:00Z",
      },
      {
        id: "pers-1",
        user_id: "user-1",
        title: "Cita con contador",
        starts_at: "2027-01-12T16:00:00.000Z",
        ends_at: "2027-01-12T17:00:00.000Z",
        all_day: false,
        category: "personal",
        location: "",
        notes: "",
        status: "CONFIRMED",
        reminder_minutes_before: 15,
        remind_at: "2027-01-12T15:45:00.000Z",
        reminder_status: "PENDING",
        reminded_at: null,
        recurrence_group_id: null,
        source: "MANUAL",
        source_ref: null,
        created_at: "2026-12-29T00:00:00Z",
        updated_at: "2026-12-29T00:00:00Z",
      },
    ];

    const { mergedEvents, financeMetaByEventId } = mergeCalendarWithFinanceOverlay(
      personalAndMirror,
      projected
    );

    // Mirror row dropped, personal event kept alongside live projections
    expect(mergedEvents.some((e) => e.id === "mirror-1")).toBe(false);
    expect(mergedEvents.some((e) => e.id === "pers-1")).toBe(true);

    const summary = summarizeCalendarMonth(
      mergedEvents,
      financeMetaByEventId,
      "2027-01",
      "GTQ"
    );
    expect(summary.personalEventCount).toBe(1);
    expect(summary.collectionCount).toBe(1);
    expect(summary.collectionTotalInBase).toBe(250);
    // Card (1200 + 50 * 7.75 = 1587.50) + Internet (295) + Debt (500) = 2382.50
    expect(summary.paymentCount).toBe(3);
    expect(summary.paymentTotalInBase).toBe(2382.5);
  });
});
