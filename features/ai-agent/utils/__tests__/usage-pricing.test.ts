import { afterEach, describe, expect, it } from "vitest";
import {
  computeCreditBudgetSummary,
  estimateCacheSavingsUsd,
  estimateGeminiCostUsd,
  formatLocalCurrency,
  normalizeAiSdkTokenUsage,
  normalizeGeminiTokenUsage,
} from "../usage-pricing";
import {
  canViewAiUsagePanel,
  isAiUsageAdminAllowlistConfigured,
} from "../usage-access";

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
    expect(estimateGeminiCostUsd(usage, "gemini-3.1-flash-lite")).toBe(0.00295);

    // Cache savings on 3.5-flash-lite: 8000 * (0.30 - 0.03) / 1M = 0.00216
    expect(estimateCacheSavingsUsd(usage, "gemini-3.5-flash-lite")).toBe(0.00216);
  });

  it("normalizes Vercel AI SDK usage metadata and resolves options vision tariffs", () => {
    const sdkUsage = normalizeAiSdkTokenUsage({
      inputTokens: 4_000,
      outputTokens: 600,
      totalTokens: 4_600,
      inputTokenDetails: { cacheReadTokens: 1_000 },
      outputTokenDetails: { textTokens: 450, reasoningTokens: 150 },
    });

    expect(sdkUsage).toEqual({
      promptTokens: 4_000,
      cachedTokens: 1_000,
      candidatesTokens: 450,
      thoughtsTokens: 150,
      totalTokens: 4_600,
    });

    // gemini-helium: uncached 3000 * 0.50/1M = 0.0015; cached 1000 * 0.05/1M = 0.00005; output 600 * 3.0/1M = 0.0018 -> 0.00335
    expect(estimateGeminiCostUsd(sdkUsage, "google/gemini-helium")).toBe(0.00335);

    // gemini-4-neon: uncached 3000 * 3.00/1M = 0.009; cached 1000 * 0.30/1M = 0.0003; output 600 * 15/1M = 0.009 -> 0.0183
    expect(estimateGeminiCostUsd(sdkUsage, "gemini-4-neon")).toBe(0.0183);

    // gemini-3.8-flash: uncached 3000 * 0.75/1M = 0.00225; cached 1000 * 0.075/1M = 0.000075; output 600 * 3.75/1M = 0.00225 -> 0.004575
    expect(estimateGeminiCostUsd(sdkUsage, "gemini-3.8-flash")).toBe(0.004575);
  });

  it("computes credit budget summary, remaining months projection, and local currency formatting", () => {
    const summary = computeCreditBudgetSummary({
      budgetUsd: 100,
      spentSinceStartUsd: 25,
      spentLast30dUsd: 5,
      usdToLocalRate: 7.7,
    });

    expect(summary.remainingUsd).toBe(75);
    expect(summary.usedPct).toBe(25);
    expect(summary.projectedMonthsRemaining).toBe(15);
    expect(summary.projectedDaysRemaining).toBe(450);
    expect(summary.burnRateDailyUsd).toBeCloseTo(5 / 30, 5);
    expect(summary.remainingLocal).toBe(577.5);
    expect(formatLocalCurrency(1.5, 7.7, "GTQ")).toBe("Q11.55");
    expect(formatLocalCurrency(0.012, 1, "USD")).toBe("$0.012");
  });

  it("allows authenticated personal access when AI_USAGE_ADMIN_EMAILS is unset and strictly enforces allowlist when configured", () => {
    delete process.env.AI_USAGE_ADMIN_EMAILS;
    expect(isAiUsageAdminAllowlistConfigured()).toBe(false);
    expect(canViewAiUsagePanel("owner@example.com")).toBe(true);
    expect(canViewAiUsagePanel(null)).toBe(false);

    process.env.AI_USAGE_ADMIN_EMAILS = "Admin@Bosque.dev, operator@bosque.dev ";
    expect(isAiUsageAdminAllowlistConfigured()).toBe(true);
    expect(canViewAiUsagePanel("admin@bosque.dev")).toBe(true);
    expect(canViewAiUsagePanel("OPERATOR@bosque.dev")).toBe(true);
    expect(canViewAiUsagePanel("regular@bosque.dev")).toBe(false);
    expect(canViewAiUsagePanel(null)).toBe(false);
  });
});
