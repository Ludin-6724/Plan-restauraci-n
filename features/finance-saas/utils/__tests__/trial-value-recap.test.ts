import { describe, expect, it } from "vitest";
import {
  buildTrialValueRecap,
  type TrialValueRecapOverviewInput,
} from "../trial-value-recap";

function makeMinimalOverview(
  overrides?: Partial<TrialValueRecapOverviewInput>
): TrialValueRecapOverviewInput {
  return {
    preferences: { base_currency: "GTQ" },
    accounts: [],
    debts: [],
    recurring: [],
    transactions: [],
    summary: { projectedFreeLiquidityInBase: 0 },
    ...overrides,
  };
}

describe("trial-value-recap", () => {
  it("returns null when overview is missing and marks empty accounts as no progress", () => {
    expect(buildTrialValueRecap(null, 12)).toBeNull();

    const emptyRecap = buildTrialValueRecap(makeMinimalOverview(), 12);
    expect(emptyRecap?.hasProgress).toBe(false);
    expect(emptyRecap?.accountsCount).toBe(0);
    expect(emptyRecap?.obligationsCount).toBe(0);
    expect(emptyRecap?.transactionsCount).toBe(0);
  });

  it("summarizes real accounts, obligations, transactions, and free 30d liquidity for trial users", () => {
    const overview = makeMinimalOverview({
      accounts: [
        { account_type: "savings", is_active: true },
        { account_type: "credit_card", is_active: true },
        { account_type: "cash", is_active: false },
      ],
      debts: [{ status: "active" }, { status: "paid" }],
      recurring: [{ status: "active" }, { status: "paused" }],
      transactions: [{ id: "t1" }, { id: "t2" }, { id: "t3" }],
      summary: { projectedFreeLiquidityInBase: 3450.5 },
    });

    const recap = buildTrialValueRecap(overview, 9);
    expect(recap).not.toBeNull();
    expect(recap?.hasProgress).toBe(true);
    expect(recap?.accountsCount).toBe(2);
    expect(recap?.obligationsCount).toBe(3); // 1 credit card + 1 active debt + 1 active recurring
    expect(recap?.transactionsCount).toBe(3);
    expect(recap?.freeLiquidityInBase).toBe(3450.5);
    expect(recap?.freeLiquidityFormatted).toContain("3,450.50");
    expect(recap?.summaryLine).toContain("9 días");
  });

  it("switches messaging cleanly when trial has expired", () => {
    const overview = makeMinimalOverview({
      accounts: [{ account_type: "checking", is_active: true }],
    });

    const expiredRecap = buildTrialValueRecap(overview, 0);
    expect(expiredRecap?.hasProgress).toBe(true);
    expect(expiredRecap?.summaryLine).toContain("modo manual");
  });
});
