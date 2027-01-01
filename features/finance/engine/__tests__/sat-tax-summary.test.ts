import { describe, expect, it } from "vitest";
import {
  computeSatMonthlySummary,
  evaluateSatReminderTriggersForDate,
  formatPeriodMonthLabelEs,
  getPreviousPeriodMonth,
  resolveEffectiveReminderDaysForMonth,
  resolveRecurrenteHoldingAccount,
} from "../sat-tax-summary";

describe("sat-tax-summary engine", () => {
  it("computes invoiced-only SAT revenue across developments and subscriptions, excluding uninvoiced income and Recurrente transfers", () => {
    const summary = computeSatMonthlySummary({
      periodMonth: "2026-12",
      taxRatePct: 5,
      baseCurrency: "GTQ",
      fxRates: { USD: 7.75 },
      transactions: [
        // Invoiced development in GTQ
        {
          tx_type: "income",
          tx_date: "2026-12-05",
          amount: 3500,
          currency: "GTQ",
          amount_in_base: 3500,
          is_invoiced: true,
          invoice_source: "development",
        },
        // Invoiced Recurrente card subscriptions
        {
          tx_type: "income",
          tx_date: "2026-12-10",
          amount: 100,
          currency: "GTQ",
          amount_in_base: 100,
          is_invoiced: true,
          invoice_source: "subscription",
        },
        {
          tx_type: "income",
          tx_date: "2026-12-14",
          amount: 100,
          currency: "GTQ",
          amount_in_base: 100,
          is_invoiced: true,
          invoice_source: "subscription",
        },
        // Invoiced development in USD ($100 -> Q775)
        {
          tx_type: "income",
          tx_date: "2026-12-18",
          amount: 100,
          currency: "USD",
          amount_in_base: 775,
          is_invoiced: true,
          invoice_source: "development",
        },
        // Uninvoiced personal reimbursement -> MUST BE EXCLUDED from SAT tax base
        {
          tx_type: "income",
          tx_date: "2026-12-19",
          amount: 900,
          currency: "GTQ",
          amount_in_base: 900,
          is_invoiced: false,
          invoice_source: "",
        },
        // Recurrente -> Bank withdrawal transfer -> MUST NEVER double-count
        {
          tx_type: "transfer",
          tx_date: "2026-12-26",
          amount: 200,
          currency: "GTQ",
          amount_in_base: 200,
          is_invoiced: true,
          invoice_source: "subscription",
        },
        // Different month -> ignored
        {
          tx_type: "income",
          tx_date: "2026-11-28",
          amount: 5000,
          currency: "GTQ",
          amount_in_base: 5000,
          is_invoiced: true,
          invoice_source: "development",
        },
      ],
    });

    expect(summary.periodLabel).toBe("Diciembre 2026");
    expect(summary.invoicedDevelopmentsGtq).toBe(4275);
    expect(summary.invoicedSubscriptionsGtq).toBe(200);
    expect(summary.invoicedOtherGtq).toBe(0);
    expect(summary.totalInvoicedGtq).toBe(4475);
    expect(summary.uninvoicedIncomeGtq).toBe(900);
    expect(summary.invoicedTxCount).toBe(4);
    expect(summary.estimatedTaxGtq).toBe(223.75); // 5% of Q4,475
    expect(summary.status).toBe("pending");
  });

  it("clamps end-of-month reminder days accurately for 28-, 29-, 30-, and 31-day months", () => {
    expect(resolveEffectiveReminderDaysForMonth(2026, 2, [25, 28, 31])).toEqual([
      25, 28,
    ]);
    expect(resolveEffectiveReminderDaysForMonth(2028, 2, [25, 28, 31])).toEqual([
      25, 28, 29,
    ]);
    expect(resolveEffectiveReminderDaysForMonth(2026, 4, [25, 28, 31])).toEqual([
      25, 28, 30,
    ]);
    expect(resolveEffectiveReminderDaysForMonth(2026, 12, [25, 28, 31])).toEqual([
      25, 28, 31,
    ]);

    // Default last-day-only cadence ([31]) avoids premature SAT form rectifications
    expect(resolveEffectiveReminderDaysForMonth(2026, 2)).toEqual([28]);
    expect(resolveEffectiveReminderDaysForMonth(2028, 2)).toEqual([29]);
    expect(resolveEffectiveReminderDaysForMonth(2026, 4)).toEqual([30]);
    expect(resolveEffectiveReminderDaysForMonth(2026, 12)).toEqual([31]);
  });

  it("does not fire on days 25 or 28 under default last-day-only cadence ([31]), and fires on the exact last day", () => {
    expect(
      evaluateSatReminderTriggersForDate({
        localDate: "2026-12-25",
        configuredDays: [31],
        currentMonthStatus: "pending",
        previousMonthStatus: "paid",
        previousMonthHasInvoicedOrEnabled: true,
      })
    ).toEqual([]);
    expect(
      evaluateSatReminderTriggersForDate({
        localDate: "2026-12-28",
        configuredDays: [31],
        currentMonthStatus: "pending",
        previousMonthStatus: "paid",
        previousMonthHasInvoicedOrEnabled: true,
      })
    ).toEqual([]);
    expect(
      evaluateSatReminderTriggersForDate({
        localDate: "2026-04-30",
        configuredDays: [31],
        currentMonthStatus: "pending",
        previousMonthStatus: "paid",
        previousMonthHasInvoicedOrEnabled: true,
      })
    ).toEqual([
      {
        kind: "month_end_closing",
        periodMonth: "2026-04",
        triggerDay: 30,
        daysLeftInMonth: 0,
      },
    ]);
  });

  it("evaluates end-of-month closing reminders and start-of-month previous-period pending alerts", () => {
    // Dec 28 with pending current month -> fires closing reminder
    expect(
      evaluateSatReminderTriggersForDate({
        localDate: "2026-12-28",
        configuredDays: [25, 28, 31],
        currentMonthStatus: "pending",
        previousMonthStatus: "paid",
        previousMonthHasInvoicedOrEnabled: true,
      })
    ).toEqual([
      {
        kind: "month_end_closing",
        periodMonth: "2026-12",
        triggerDay: 28,
        daysLeftInMonth: 3,
      },
    ]);

    // Once marked declared/paid -> stops reminding for that month
    expect(
      evaluateSatReminderTriggersForDate({
        localDate: "2026-12-31",
        configuredDays: [25, 28, 31],
        currentMonthStatus: "paid",
        previousMonthStatus: "paid",
        previousMonthHasInvoicedOrEnabled: true,
      })
    ).toEqual([]);

    // Jan 1 with December still pending -> fires previous_month_pending
    expect(
      evaluateSatReminderTriggersForDate({
        localDate: "2027-01-01",
        configuredDays: [25, 28, 31],
        currentMonthStatus: "pending",
        previousMonthStatus: "pending",
        previousMonthHasInvoicedOrEnabled: true,
      })
    ).toEqual([
      {
        kind: "previous_month_pending",
        periodMonth: "2026-12",
        triggerDay: 1,
        daysLeftInMonth: 0,
      },
    ]);

    expect(getPreviousPeriodMonth("2027-01")).toBe("2026-12");
    expect(formatPeriodMonthLabelEs("2027-01")).toBe("Enero 2027");
  });

  it("resolves the dedicated Recurrente holding account by explicit preference or institution name", () => {
    const accounts = [
      {
        id: "acc-bi",
        name: "Cuenta BI",
        institution: "Banco Industrial",
        account_type: "checking" as const,
        currency: "GTQ",
        current_balance: 5000,
        is_active: true,
      },
      {
        id: "acc-rec",
        name: "Cuenta Recurrente",
        institution: "Recurrente",
        account_type: "checking" as const,
        currency: "GTQ",
        current_balance: 600,
        is_active: true,
      },
    ];

    expect(resolveRecurrenteHoldingAccount(accounts, "acc-rec")?.id).toBe("acc-rec");
    expect(resolveRecurrenteHoldingAccount(accounts, null)?.id).toBe("acc-rec");
    expect(resolveRecurrenteHoldingAccount([accounts[0]!], null)).toBeNull();
  });
});
