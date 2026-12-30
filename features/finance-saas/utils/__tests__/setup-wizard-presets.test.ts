import { describe, expect, it } from "vitest";
import type {
  FinanceAccount,
  FinanceOverviewPayload,
} from "@/features/finance/types";
import {
  buildSuggestedLiquidAccountName,
  computeWizardLiveSnapshot,
  findMatchingLiquidAccount,
  parseMoneyInput,
} from "../setup-wizard-presets";

function makeAccount(overrides: Partial<FinanceAccount> = {}): FinanceAccount {
  return {
    id: "acc-1",
    user_id: "u-1",
    name: "Ahorros Banrural",
    account_type: "savings",
    institution: "Banrural",
    last4: "",
    currency: "GTQ",
    current_balance: 210,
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
    created_at: "2026-12-29T00:00:00Z",
    updated_at: "2026-12-29T00:00:00Z",
    ...overrides,
  };
}

describe("setup-wizard-presets", () => {
  it("builds clean Guatemalan account names for presets and custom banks", () => {
    expect(
      buildSuggestedLiquidAccountName({
        presetId: "banrural",
        accountType: "savings",
      })
    ).toBe("Ahorros Banrural");
    expect(
      buildSuggestedLiquidAccountName({
        presetId: "bi",
        accountType: "checking",
      })
    ).toBe("Cuenta BI");
    expect(
      buildSuggestedLiquidAccountName({
        presetId: "efectivo",
        accountType: "cash",
      })
    ).toBe("Efectivo");
    expect(
      buildSuggestedLiquidAccountName({
        presetId: "otro",
        accountType: "savings",
        customName: "Cooperativa Micoope",
      })
    ).toBe("Ahorros Cooperativa Micoope");
  });

  it("matches existing liquid accounts case- and accent-insensitively to prevent duplicates", () => {
    const accounts = [
      makeAccount({ id: "a1", name: "Ahorros Banrural", account_type: "savings" }),
      makeAccount({ id: "a2", name: "Efectivo", account_type: "cash", current_balance: 350 }),
    ];

    expect(findMatchingLiquidAccount(accounts, "ahorros banrural")?.id).toBe("a1");
    expect(findMatchingLiquidAccount(accounts, "Efectivo")?.id).toBe("a2");
    expect(findMatchingLiquidAccount(accounts, "Cuenta BI")).toBeNull();
  });

  it("parses decimal money inputs with commas and currency symbols safely", () => {
    expect(parseMoneyInput("210")).toBe(210);
    expect(parseMoneyInput("Q1,250.50")).toBe(1250.5);
    expect(parseMoneyInput("0", { allowZero: true })).toBe(0);
    expect(parseMoneyInput("0", { allowZero: false })).toBeNull();
    expect(parseMoneyInput("-50", { allowZero: true })).toBeNull();
    expect(parseMoneyInput("abc")).toBeNull();
  });

  it("computes live wizard snapshot totals cleanly from FinanceOverview", () => {
    const overview = {
      preferences: { base_currency: "GTQ" },
      accounts: [
        makeAccount({ id: "a1", name: "Ahorros Banrural", current_balance: 210 }),
        makeAccount({ id: "a2", name: "Efectivo", account_type: "cash", current_balance: 350 }),
        makeAccount({ id: "c1", name: "Tarjeta BI", account_type: "credit_card", current_balance: 400 }),
      ],
      debts: [{ id: "d1", status: "active" }],
      recurring: [
        { id: "r1", status: "active", kind: "bill" },
        { id: "r2", status: "active", kind: "income" },
      ],
      summary: {
        liquidAssetsInBase: 560,
        totalCardDebtInBase: 400,
        totalGeneralDebtInBase: 200,
        totalLoanDebtInBase: 0,
        totalDebtInBase: 600,
        projectedFreeLiquidityInBase: 160,
      },
    } as unknown as FinanceOverviewPayload;

    const snap = computeWizardLiveSnapshot(overview);
    expect(snap.liquidTotalInBase).toBe(560);
    expect(snap.totalDebtInBase).toBe(600);
    expect(snap.freeLiquidity30dInBase).toBe(160);
    expect(snap.liquidCount).toBe(2);
    expect(snap.cardCount).toBe(1);
    expect(snap.debtCount).toBe(1);
    expect(snap.recurringCount).toBe(1);
  });
});
