import { afterEach, describe, expect, it } from "vitest";
import {
  computeCreditBudgetSummary,
  estimateCacheSavingsUsd,
  estimateGeminiCostUsd,
  normalizeGeminiTokenUsage,
} from "../usage-pricing";
import { canViewAiUsagePanel } from "../usage-access";

const ORIGINAL_ADMIN_ENV = process.env.AI_USAGE_ADMIN_EMAILS;

afterEach(() => {
  if (ORIGINAL_ADMIN_ENV === undefined) {
    delete process.env.AI_USAGE_ADMIN_EMAILS;
  } else {
    process.env.AI_USAGE_ADMIN_EMAILS = ORIGINAL_ADMIN_ENV;
  }
});

describe("usage-pricing & usage-access", () => {
  it("computes exact cost separating cached vs uncached prompt tokens + thoughts", () => {
    const usage = normalizeGeminiTokenUsage({
      promptTokenCount: 10_000,
      cachedContentTokenCount: 8_000,
      candidatesTokenCount: 1_000,
      thoughtsTokenCount: 500,
    });

    // Uncached: 2000 * 0.30/1M = 0.0006
    // Cached:   8000 * 0.03/1M = 0.00024
    // Output:   1500 * 2.50/1M = 0.00375
    // Total:    0.00459
    expect(estimateGeminiCostUsd(usage, "gemini-3.5-flash-lite")).toBe(0.00459);

    // Fallback model 3.1-flash-lite tariff
    // Uncached: 2000 * 0.25/1M = 0.0005
    // Cached:   8000 * 0.025/1M = 0.0002
    // Output:   1500 * 1.50/1M = 0.00225
    // Total:    0.00295
    expect(estimateGeminiCostUsd(usage, "gemini-3.1-flash-lite")).toBe(0.00295);

    // Cache savings on 3.5-flash-lite: 8000 * (0.30 - 0.03) / 1M = 0.00216
    expect(estimateCacheSavingsUsd(usage, "gemini-3.5-flash-lite")).toBe(0.00216);
  });

  it("computes credit budget summary and remaining months projection", () => {
    const summary = computeCreditBudgetSummary({
      budgetUsd: 100,
      spentSinceStartUsd: 25,
      spentLast30dUsd: 5,
      usdToLocalRate: 7.7,
    });

    expect(summary.remainingUsd).toBe(75);
    expect(summary.usedPct).toBe(25);
    expect(summary.projectedMonthsRemaining).toBe(15);
    expect(summary.remainingLocal).toBe(577.5);
  });

  it("enforces strict operator email allowlist via AI_USAGE_ADMIN_EMAILS", () => {
    delete process.env.AI_USAGE_ADMIN_EMAILS;
    expect(canViewAiUsagePanel("owner@example.com")).toBe(false);

    process.env.AI_USAGE_ADMIN_EMAILS = "Admin@Bosque.dev, operator@bosque.dev ";
    expect(canViewAiUsagePanel("admin@bosque.dev")).toBe(true);
    expect(canViewAiUsagePanel("OPERATOR@bosque.dev")).toBe(true);
    expect(canViewAiUsagePanel("regular@bosque.dev")).toBe(false);
    expect(canViewAiUsagePanel(null)).toBe(false);
  });
});
