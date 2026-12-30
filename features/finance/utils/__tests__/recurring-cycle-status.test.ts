import { describe, expect, it } from "vitest";
import type {
  FinanceRecurringWithMetrics,
  FinanceTransaction,
} from "../../types";
import {
  classifyRecurringCycleStatus,
  findUnlinkedMatchingTransaction,
  shouldAdvanceDueDateOnLink,
  summarizeRecurringPayables,
} from "../recurring-cycle-status";

function makeRecurring(
  overrides: Partial<FinanceRecurringWithMetrics> = {}
): FinanceRecurringWithMetrics {
  return {
    id: "rec-1",
    user_id: "user-1",
    account_id: "acc-1",
    kind: "bill",
    name: "Agua potable",
    amount: 75,
    amount_mode: "fixed",
    last_paid_amount: null,
    currency: "GTQ",
    category_slug: "servicios",
    frequency: "monthly",
    billing_day: 1,
    next_due_date: "2027-01-01",
    reminder_days_before: [3, 1, 0],
    auto_log: false,
    total_installments: null,
    paid_installments: 0,
    last_paid_date: null,
    notes: "",
    status: "active",
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
    isVariable: false,
    effectiveAmount: 75,
    isEstimated: false,
    daysUntilDue: 2,
    monthlyNormalizedInBase: 75,
    amountInBase: 75,
    accountLabel: "Ahorros Banrural",
    recentPayments: [],
    ...overrides,
  };
}

function makeTx(
  overrides: Partial<FinanceTransaction> = {}
): FinanceTransaction {
  return {
    id: "tx-1",
    user_id: "user-1",
    account_id: "acc-1",
    counterparty_account_id: null,
    investment_id: null,
    recurring_item_id: null,
    debt_id: null,
    receivable_id: null,
    category_slug: "suscripciones",
    tx_type: "expense",
    amount: 786.09,
    currency: "GTQ",
    fx_rate_to_base: 1,
    amount_in_base: 786.09,
    tx_date: "2026-12-29",
    merchant: "Antigravity",
    description: "Suscripción mensual",
    tags: [],
    source: "MANUAL",
    is_invoiced: false,
    invoice_source: "",
    created_at: "2026-12-29T10:00:00Z",
    updated_at: "2026-12-29T10:00:00Z",
    ...overrides,
  };
}

describe("classifyRecurringCycleStatus", () => {
  const ctx = { today: "2026-12-30", month: "2026-12" };

  it("marks paused items as paused", () => {
    const item = makeRecurring({ status: "paused", daysUntilDue: -3 });
    expect(classifyRecurringCycleStatus(item, ctx).state).toBe("paused");
  });

  it("marks active items with negative daysUntilDue as overdue", () => {
    const item = makeRecurring({ daysUntilDue: -2, next_due_date: "2026-12-28" });
    expect(classifyRecurringCycleStatus(item, ctx).state).toBe("overdue");
  });

  it("marks bills due within 7 days as due_soon while still surfacing last_paid_date", () => {
    const item = makeRecurring({
      daysUntilDue: 2,
      next_due_date: "2027-01-01",
      last_paid_date: "2026-12-01",
      last_paid_amount: 75,
    });
    const res = classifyRecurringCycleStatus(item, ctx);
    expect(res.state).toBe("due_soon");
    expect(res.latestPaidDate).toBe("2026-12-01");
    expect(res.latestPaidAmount).toBe(75);
  });

  it("marks items paid this month with next due > 7d away as paid_current", () => {
    const item = makeRecurring({
      name: "Antigravity",
      currency: "USD",
      amount: 100,
      next_due_date: "2027-01-26",
      daysUntilDue: 27,
      last_paid_date: "2026-12-29",
      last_paid_amount: 101.43,
      recentPayments: [
        {
          id: "tx-anti",
          tx_date: "2026-12-29",
          amount: 786.09,
          currency: "GTQ",
          amount_in_base: 786.09,
          account_id: "acc-1",
          account_label: "Ahorros Banrural",
          description: "Antigravity",
        },
      ],
    });
    const res = classifyRecurringCycleStatus(item, ctx);
    expect(res.state).toBe("paid_current");
    expect(res.isPaidInSelectedMonth).toBe(true);
    expect(res.latestPaidAmount).toBe(786.09);
    expect(res.latestPaidCurrency).toBe("GTQ");
  });

  it("marks unpaid items due > 7d away as upcoming", () => {
    const item = makeRecurring({
      name: "Servicio de Telefono",
      next_due_date: "2027-02-01",
      daysUntilDue: 33,
      last_paid_date: null,
    });
    expect(classifyRecurringCycleStatus(item, ctx).state).toBe("upcoming");
  });
});

describe("summarizeRecurringPayables", () => {
  const ctx = { today: "2026-12-30", month: "2026-12" };

  it("aggregates paid vs pending counts, variable count, and completion pct", () => {
    const items: FinanceRecurringWithMetrics[] = [
      makeRecurring({
        id: "1",
        name: "Agua potable",
        amount: 75,
        amountInBase: 75,
        monthlyNormalizedInBase: 75,
        daysUntilDue: 2,
      }),
      makeRecurring({
        id: "2",
        name: "Energía eléctrica",
        amount: null,
        amount_mode: "variable",
        isVariable: true,
        effectiveAmount: 0,
        amountInBase: 0,
        monthlyNormalizedInBase: 0,
        daysUntilDue: 2,
      }),
      makeRecurring({
        id: "3",
        name: "Antigravity",
        amount: 100,
        currency: "USD",
        amountInBase: 775,
        monthlyNormalizedInBase: 775,
        daysUntilDue: 27,
        last_paid_date: "2026-12-29",
        recentPayments: [
          {
            id: "tx-anti",
            tx_date: "2026-12-29",
            amount: 786.09,
            currency: "GTQ",
            amount_in_base: 786.09,
            account_id: "acc-1",
            account_label: "Ahorros Banrural",
            description: "Antigravity",
          },
        ],
      }),
      makeRecurring({
        id: "4",
        name: "Pausada",
        status: "paused",
      }),
    ];

    const summary = summarizeRecurringPayables(items, ctx);
    expect(summary.totalActiveCount).toBe(3);
    expect(summary.pausedCount).toBe(1);
    expect(summary.paidCount).toBe(1);
    expect(summary.pendingCount).toBe(2);
    expect(summary.variablePendingCount).toBe(1);
    expect(summary.paidThisMonthInBase).toBe(786.09);
    expect(summary.pendingNext30dInBase).toBe(75);
    expect(summary.completionPct).toBe(33);
  });
});

describe("findUnlinkedMatchingTransaction & shouldAdvanceDueDateOnLink", () => {
  it("detects unlinked Movimientos transaction by merchant name", () => {
    const item = makeRecurring({
      id: "rec-anti",
      name: "Antigravity",
      daysUntilDue: 27,
      next_due_date: "2027-01-26",
    });
    const tx = makeTx({ merchant: "Antigravity", tx_date: "2026-12-29" });
    const match = findUnlinkedMatchingTransaction(item, [tx], "2026-12");
    expect(match?.id).toBe("tx-1");
  });

  it("ignores transactions already linked to a recurring item", () => {
    const item = makeRecurring({ id: "rec-anti", name: "Antigravity" });
    const tx = makeTx({ recurring_item_id: "rec-anti" });
    expect(findUnlinkedMatchingTransaction(item, [tx], "2026-12")).toBeNull();
  });

  it("does not advance next_due_date when linked tx is for a bill already moved to next month", () => {
    expect(
      shouldAdvanceDueDateOnLink("2026-12-29", "2027-01-26", "monthly")
    ).toBe(false);
    expect(
      shouldAdvanceDueDateOnLink("2026-12-29", "2027-01-01", "monthly")
    ).toBe(true);
    expect(
      shouldAdvanceDueDateOnLink("2026-12-29", "2026-12-26", "monthly")
    ).toBe(true);
  });
});
