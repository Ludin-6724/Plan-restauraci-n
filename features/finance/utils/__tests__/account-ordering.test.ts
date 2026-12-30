import { describe, expect, it } from "vitest";
import type { FinanceAccountWithCycle } from "../../types";
import {
  filterLiquidAccounts,
  pickHomeQuickAccounts,
  sortCreditCards,
  sortLiquidAccounts,
  summarizeLiquidAccountsByType,
} from "../account-ordering";

function makeAccount(
  overrides: Partial<FinanceAccountWithCycle>
): FinanceAccountWithCycle {
  return {
    id: overrides.id ?? "acc-1",
    user_id: "user-1",
    name: overrides.name ?? "Cuenta",
    account_type: overrides.account_type ?? "checking",
    institution: overrides.institution ?? "BI",
    last4: overrides.last4 ?? "",
    currency: overrides.currency ?? "GTQ",
    current_balance: overrides.current_balance ?? 1000,
    available_credit: overrides.available_credit ?? null,
    credit_limit: overrides.credit_limit ?? null,
    statement_balance: overrides.statement_balance ?? null,
    minimum_payment: overrides.minimum_payment ?? null,
    cut_off_day: overrides.cut_off_day ?? null,
    payment_due_day: overrides.payment_due_day ?? null,
    reminder_days_before: [5, 2, 0],
    cut_off_reminder_enabled: true,
    last_paid_cycle_key: "",
    notes: "",
    is_default: overrides.is_default ?? false,
    is_favorite: overrides.is_favorite ?? false,
    sort_order: overrides.sort_order ?? 0,
    is_active: true,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    cycle: overrides.cycle ?? null,
    balanceInBase:
      overrides.balanceInBase ?? overrides.current_balance ?? 1000,
  };
}

describe("account-ordering utilities", () => {
  it("summarizes checking, savings, and cash totals separately and ignores non-liquid accounts", () => {
    const accounts: FinanceAccountWithCycle[] = [
      makeAccount({ id: "b1", name: "BI Monetaria", account_type: "checking", balanceInBase: 4500.5, is_favorite: true }),
      makeAccount({ id: "b2", name: "BAC Débito", account_type: "checking", balanceInBase: 1200 }),
      makeAccount({ id: "s1", name: "Fondo Emergencia", account_type: "savings", balanceInBase: 8000, is_favorite: true }),
      makeAccount({ id: "c1", name: "Efectivo Cartera", account_type: "cash", balanceInBase: 350.25 }),
      makeAccount({ id: "cc1", name: "Visa BAC", account_type: "credit_card", balanceInBase: 9999 }),
    ];

    const summary = summarizeLiquidAccountsByType(accounts);
    expect(summary.checking).toEqual({ count: 2, totalInBase: 5700.5 });
    expect(summary.savings).toEqual({ count: 1, totalInBase: 8000 });
    expect(summary.cash).toEqual({ count: 1, totalInBase: 350.25 });
    expect(summary.favoritesCount).toBe(2);
    expect(summary.totalCount).toBe(4);
    expect(summary.totalInBase).toBe(14050.75);
  });

  it("filters liquid accounts by type or favorites cleanly", () => {
    const accounts = [
      makeAccount({ id: "b1", account_type: "checking", is_favorite: false }),
      makeAccount({ id: "s1", account_type: "savings", is_favorite: true }),
      makeAccount({ id: "c1", account_type: "cash", is_favorite: true }),
    ];

    expect(filterLiquidAccounts(accounts, "all").map((a) => a.id)).toEqual(["b1", "s1", "c1"]);
    expect(filterLiquidAccounts(accounts, "favorites").map((a) => a.id)).toEqual(["s1", "c1"]);
    expect(filterLiquidAccounts(accounts, "checking").map((a) => a.id)).toEqual(["b1"]);
    expect(filterLiquidAccounts(accounts, "savings").map((a) => a.id)).toEqual(["s1"]);
    expect(filterLiquidAccounts(accounts, "cash").map((a) => a.id)).toEqual(["c1"]);
  });

  it("sorts liquid accounts by favorites, balance, or Spanish alphabetical name", () => {
    const accounts = [
      makeAccount({ id: "a", name: "Zeta Efectivo", account_type: "cash", balanceInBase: 5000 }),
      makeAccount({ id: "b", name: "Ahorro BI", account_type: "savings", balanceInBase: 1200, is_favorite: true, sort_order: 2 }),
      makeAccount({ id: "c", name: "Banco BAC", account_type: "checking", balanceInBase: 800, is_favorite: true, sort_order: 1 }),
      makeAccount({ id: "d", name: "Cuenta Principal", account_type: "checking", balanceInBase: 300, is_default: true }),
    ];

    expect(sortLiquidAccounts(accounts, "favorites").map((a) => a.id)).toEqual([
      "c",
      "b",
      "d",
      "a",
    ]);
    expect(sortLiquidAccounts(accounts, "balance_desc").map((a) => a.id)).toEqual([
      "a",
      "b",
      "c",
      "d",
    ]);
    expect(sortLiquidAccounts(accounts, "name_asc").map((a) => a.id)).toEqual([
      "b",
      "c",
      "d",
      "a",
    ]);
  });

  it("sorts credit cards by favorites, due urgency, debt, and lowest available credit", () => {
    const cards = [
      makeAccount({
        id: "paid-card",
        name: "Tarjeta Pagada",
        account_type: "credit_card",
        balanceInBase: 500,
        available_credit: 9500,
        cycle: {
          nextCutOffDate: "2026-06-15",
          lastCutOffDate: "2026-05-15",
          nextDueDate: "2026-06-02",
          daysUntilCutOff: 14,
          daysUntilDue: 2,
          cycleKey: "2026-06",
          isPaidThisCycle: true,
          isMinimumPaidThisCycle: true,
          needsFreshStatementCapture: false,
          amountDueEstimate: 0,
          minimumDueEstimate: 0,
          secondaryAmountDueEstimate: 0,
          secondaryMinimumDueEstimate: 0,
          utilizationPct: 5,
          urgency: "paid",
          daysOfFinancingIfBuyToday: 40,
        },
      }),
      makeAccount({
        id: "urgent-card",
        name: "BAC Clásica",
        account_type: "credit_card",
        balanceInBase: 3200,
        available_credit: 800,
        cycle: {
          nextCutOffDate: "2026-06-15",
          lastCutOffDate: "2026-05-15",
          nextDueDate: "2026-06-03",
          daysUntilCutOff: 14,
          daysUntilDue: 3,
          cycleKey: "2026-06",
          isPaidThisCycle: false,
          isMinimumPaidThisCycle: false,
          needsFreshStatementCapture: false,
          amountDueEstimate: 3200,
          minimumDueEstimate: 400,
          secondaryAmountDueEstimate: 0,
          secondaryMinimumDueEstimate: 0,
          utilizationPct: 80,
          urgency: "upcoming_5d",
          daysOfFinancingIfBuyToday: 30,
        },
      }),
      makeAccount({
        id: "fav-card",
        name: "BI Oro",
        account_type: "credit_card",
        balanceInBase: 7500,
        available_credit: -120,
        is_favorite: true,
        cycle: {
          nextCutOffDate: "2026-06-20",
          lastCutOffDate: "2026-05-20",
          nextDueDate: "2026-06-10",
          daysUntilCutOff: 19,
          daysUntilDue: 10,
          cycleKey: "2026-06",
          isPaidThisCycle: false,
          isMinimumPaidThisCycle: false,
          needsFreshStatementCapture: false,
          amountDueEstimate: 7500,
          minimumDueEstimate: 900,
          secondaryAmountDueEstimate: 0,
          secondaryMinimumDueEstimate: 0,
          utilizationPct: 102,
          urgency: "safe",
          daysOfFinancingIfBuyToday: 35,
        },
      }),
    ];

    expect(sortCreditCards(cards, "favorites").map((c) => c.id)).toEqual([
      "fav-card",
      "urgent-card",
      "paid-card",
    ]);
    expect(sortCreditCards(cards, "due_soon").map((c) => c.id)).toEqual([
      "urgent-card",
      "fav-card",
      "paid-card",
    ]);
    expect(sortCreditCards(cards, "debt_desc").map((c) => c.id)).toEqual([
      "fav-card",
      "urgent-card",
      "paid-card",
    ]);
    expect(sortCreditCards(cards, "available_asc").map((c) => c.id)).toEqual([
      "fav-card",
      "urgent-card",
      "paid-card",
    ]);
  });

  it("picks top Home quick-access accounts putting favorites first and capping at limit", () => {
    const accounts = [
      makeAccount({ id: "1", name: "Efectivo", account_type: "cash", balanceInBase: 200 }),
      makeAccount({ id: "2", name: "Ahorro", account_type: "savings", balanceInBase: 9000 }),
      makeAccount({ id: "3", name: "BI Diario", account_type: "checking", balanceInBase: 500, is_favorite: true }),
      makeAccount({ id: "4", name: "BAC", account_type: "checking", balanceInBase: 3000 }),
      makeAccount({ id: "5", name: "G&T", account_type: "checking", balanceInBase: 1000 }),
    ];

    expect(pickHomeQuickAccounts(accounts, 3).map((a) => a.id)).toEqual([
      "3",
      "2",
      "4",
    ]);
  });
});
