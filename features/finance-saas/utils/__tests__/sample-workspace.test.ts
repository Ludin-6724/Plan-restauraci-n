import { describe, expect, it, vi } from "vitest";
import { computeDailySafeToSpend } from "@/features/finance/utils/daily-safe-to-spend";
import {
  classifyRecurringCycleStatus,
  summarizeRecurringPayables,
} from "@/features/finance/utils/recurring-cycle-status";
import {
  buildSampleFinanceOverview,
  disableSamplePreview,
  enableSamplePreview,
  getSamplePreviewActive,
  getSamplePreviewServer,
  subscribeSamplePreview,
} from "../sample-workspace";

describe("sample-workspace", () => {
  it("builds a rich, internally consistent GTQ sample overview covering all tour hubs", () => {
    const sample = buildSampleFinanceOverview("GTQ", "2026-12-15");

    expect(sample.preferences.base_currency).toBe("GTQ");
    expect(sample.month).toBe("2026-12");
    expect(sample.today).toBe("2026-12-15");

    const liquid = sample.accounts.filter((a) => a.account_type !== "credit_card");
    const cards = sample.accounts.filter((a) => a.account_type === "credit_card");
    expect(liquid.length).toBeGreaterThanOrEqual(2);
    expect(liquid.every((a) => a.is_favorite && Boolean(a.color_key))).toBe(true);
    expect(cards).toHaveLength(1);
    expect(cards[0]?.secondary_currency).toBe("USD");
    expect(cards[0]?.cycle).not.toBeNull();

    // Recurring payables cover overdue, upcoming/due_soon, and paid_current in current cycle
    const ctx = { month: sample.month, today: sample.today };
    const states = sample.recurring.map(
      (r) => classifyRecurringCycleStatus(r, ctx).state
    );
    expect(states).toContain("overdue");
    expect(
      states.includes("due_soon") || states.includes("upcoming")
    ).toBe(true);
    expect(states).toContain("paid_current");

    const recSummary = summarizeRecurringPayables(sample.recurring, ctx);
    expect(recSummary.overdueCount).toBeGreaterThanOrEqual(1);
    expect(recSummary.paidCount).toBeGreaterThanOrEqual(1);
    expect(recSummary.pendingNext30dInBase).toBeGreaterThan(0);

    // Daily Safe-to-Spend works seamlessly on the sample payload
    const pulse = computeDailySafeToSpend({
      month: sample.month,
      today: sample.today,
      projectedFreeLiquidityInBase: sample.summary.projectedFreeLiquidityInBase,
      transactions: sample.transactions,
    });
    expect(pulse.dailyAllowanceInBase).toBeGreaterThan(0);
    expect(pulse.remainingTodayInBase).toBeGreaterThan(0);
    expect(pulse.spentTodayInBase).toBeGreaterThan(0);

    expect(sample.debts.length).toBeGreaterThanOrEqual(1);
    expect((sample.receivables ?? []).length).toBeGreaterThanOrEqual(1);
    expect(sample.investments.length).toBeGreaterThanOrEqual(1);
    expect(sample.monthlyTrend).toHaveLength(6);
    expect(sample.summary.liquidAssetsInBase).toBeGreaterThan(0);
    expect(sample.summary.projectedFreeLiquidityInBase).toBeGreaterThan(0);
  });

  it("scales cleanly to USD base currency without NaN or broken totals", () => {
    const usd = buildSampleFinanceOverview("USD", "2026-12-15");
    expect(usd.preferences.base_currency).toBe("USD");
    expect(usd.summary.liquidAssetsInBase).toBeGreaterThan(500);
    expect(usd.summary.liquidAssetsInBase).toBeLessThan(2000);
    expect(usd.accounts.every((a) => a.currency === "USD")).toBe(true);
  });

  it("manages in-memory preview subscription cleanly and stays false on SSR", () => {
    expect(getSamplePreviewServer()).toBe(false);
    disableSamplePreview();
    expect(getSamplePreviewActive()).toBe(false);

    const listener = vi.fn();
    const unsub = subscribeSamplePreview(listener);

    enableSamplePreview();
    expect(getSamplePreviewActive()).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);

    // Idempotent enable does not double-emit
    enableSamplePreview();
    expect(listener).toHaveBeenCalledTimes(1);

    disableSamplePreview();
    expect(getSamplePreviewActive()).toBe(false);
    expect(listener).toHaveBeenCalledTimes(2);

    unsub();
  });
});
