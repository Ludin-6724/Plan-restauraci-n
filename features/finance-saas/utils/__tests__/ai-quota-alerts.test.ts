import { describe, expect, it } from "vitest";
import type { FinanceSubscription } from "../../types";
import {
  evaluateQuotaDecision,
  evaluateSubscriptionAccess,
} from "../access-rules";
import {
  buildOwnerAiQuota80AlertCopy,
  computeAiBudgetUsagePct,
  convertAiUsdToGtq,
  evaluateAiBudgetThreshold,
  evaluateAiStudioLowBalance,
  formatCompactTokenCount,
  getGuatemalaDayStartIso,
  getGuatemalaMonthBoundaries,
  isAiStudioBillingOrQuotaError,
  resolveSubscriberMonthlyBudgetGtq,
  resolveSubscriberUsageWindow,
} from "../ai-quota-alerts";

function makePaidSub(
  overrides: Partial<FinanceSubscription> = {}
): FinanceSubscription {
  return {
    user_id: "sub-1",
    plan_code: "founder",
    status: "active",
    price_gtq: 100,
    trial_ends_at: "2026-12-20T00:00:00.000Z",
    current_period_end: "2027-01-30T23:59:59.000Z",
    provisional_until: null,
    monthly_chat_limit: 150,
    monthly_ocr_limit: 20,
    monthly_coach_limit: 10,
    monthly_ai_budget_gtq: null,
    customer_email: "henry@example.com",
    customer_name: "Henry Diaz",
    owner_receivable_id: null,
    created_at: "2026-12-01T12:00:00.000Z",
    updated_at: "2026-12-31T12:00:00.000Z",
    ...overrides,
  };
}

describe("getGuatemalaMonthBoundaries & getGuatemalaDayStartIso", () => {
  it("keeps Dec 31 19:15 GT (2027-01-01T01:15Z) inside 2026-12 instead of resetting early in UTC", () => {
    const dec31EveningGt = new Date("2027-01-01T01:15:00.000Z");
    const bounds = getGuatemalaMonthBoundaries(dec31EveningGt);
    expect(bounds.monthKey).toBe("2026-12");
    expect(bounds.monthStartIso).toBe("2026-12-01T06:00:00.000Z");
    expect(bounds.resetsAtIso).toBe("2027-01-01T06:00:00.000Z");
    expect(getGuatemalaDayStartIso(dec31EveningGt)).toBe(
      "2026-12-31T06:00:00.000Z"
    );
  });

  it("rolls over to 2027-01 at 00:01 GT (2027-01-01T06:01Z)", () => {
    const jan1MidnightGt = new Date("2027-01-01T06:01:00.000Z");
    const bounds = getGuatemalaMonthBoundaries(jan1MidnightGt);
    expect(bounds.monthKey).toBe("2027-01");
    expect(bounds.monthStartIso).toBe("2027-01-01T06:00:00.000Z");
    expect(bounds.resetsAtIso).toBe("2027-02-01T06:00:00.000Z");
  });

  it("accepts explicit YYYY-MM month keys for Hub period navigation", () => {
    expect(getGuatemalaMonthBoundaries("2026-11")).toEqual({
      monthKey: "2026-11",
      monthStartIso: "2026-11-01T06:00:00.000Z",
      resetsAtIso: "2026-12-01T06:00:00.000Z",
    });
  });
});

describe("GTQ cost-budget AI quotas (Q5.00 paid / Q1.00 trial) & 80% owner alert", () => {
  it("resolves tier default budgets and honors custom per-subscriber overrides", () => {
    expect(resolveSubscriberMonthlyBudgetGtq("paid", null)).toBe(5);
    expect(resolveSubscriberMonthlyBudgetGtq("trial", null)).toBe(1);
    expect(resolveSubscriberMonthlyBudgetGtq("provisional", null)).toBe(1.5);
    expect(resolveSubscriberMonthlyBudgetGtq("expired", 10)).toBe(0);
    expect(resolveSubscriberMonthlyBudgetGtq("paid", 12.5)).toBe(12.5);
  });

  it("converts USD cost to GTQ and computes exact percentage and 80% threshold", () => {
    // Henry's Dec 2026 real spend: US$0.10539 * 7.75 = Q0.82 -> 16% of Q5.00
    const henryGtq = convertAiUsdToGtq(0.10539, 7.75);
    expect(henryGtq).toBe(0.82);
    expect(computeAiBudgetUsagePct(henryGtq, 5)).toEqual({
      usagePct: 16,
      remainingPct: 84,
      exactPct: 16.4,
    });

    // Just under 80% -> does NOT fire
    expect(
      evaluateAiBudgetThreshold({ costGtq: 3.99, budgetGtq: 5.0 }).crossed
    ).toBe(false);
    // Exact 80% (Q4.00 / Q5.00) -> FIRES
    expect(
      evaluateAiBudgetThreshold({ costGtq: 4.0, budgetGtq: 5.0 })
    ).toMatchObject({ crossed: true, usagePct: 80, remainingGtq: 1 });
    // Trial exact 80% (Q0.80 / Q1.00) -> FIRES
    expect(
      evaluateAiBudgetThreshold({ costGtq: 0.8, budgetGtq: 1.0 }).crossed
    ).toBe(true);
    expect(
      evaluateAiBudgetThreshold({ costGtq: 0.79, budgetGtq: 1.0 }).crossed
    ).toBe(false);
  });

  it("enforces Q5.00 cost budget in evaluateQuotaDecision without leaking internal costs in error copy", () => {
    const now = new Date("2026-12-31T20:00:00.000Z");
    const access = evaluateSubscriptionAccess(makePaidSub(), now);
    expect(access.monthlyBudgetGtq).toBe(5);

    // Allowed at Q3.80 even if > 150 short chats
    const allowed = evaluateQuotaDecision({
      isOwner: false,
      access,
      feature: "colibri_chat",
      monthlyUsage: {
        chatUsed: 180,
        ocrUsed: 0,
        coachUsed: 0,
        estimatedCostGtq: 3.8,
      },
      resetsAt: "2027-01-01T06:00:00.000Z",
    });
    expect(allowed.allowed).toBe(true);
    expect(allowed.used).toBe(76);

    // Blocked at Q5.00 (100%) with non-cost message
    const blocked = evaluateQuotaDecision({
      isOwner: false,
      access,
      feature: "colibri_chat",
      monthlyUsage: {
        chatUsed: 210,
        ocrUsed: 2,
        coachUsed: 1,
        estimatedCostGtq: 5.0,
      },
      resetsAt: "2027-01-01T06:00:00.000Z",
    });
    expect(blocked.allowed).toBe(false);
    expect(blocked.httpStatus).toBe(429);
    expect(blocked.errorMessage).toContain("100%");
    expect(blocked.errorMessage).not.toContain("Q5");
    expect(blocked.errorMessage).not.toContain("USD");
  });

  it("formats compact tokens and owner-only 80% alert copy accurately", () => {
    expect(formatCompactTokenCount(319_503)).toBe("319.5k");
    expect(formatCompactTokenCount(1_250_000)).toBe("1.25M");

    const copy = buildOwnerAiQuota80AlertCopy({
      customerName: "Henry Diaz",
      monthKey: "2026-12",
      usagePct: 82,
      costGtq: 4.1,
      budgetGtq: 5,
      costUsd: 0.529,
      totalTokens: 1_240_000,
      chatUsed: 170,
      ocrUsed: 4,
      coachUsed: 2,
      planPriceGtq: 100,
      effectiveTier: "paid",
    });
    expect(copy.title).toContain("82%");
    expect(copy.title).toContain("Henry Diaz");
    expect(copy.body).toContain("Q4.10 de Q5.00");
    expect(copy.body).toContain("1.24M tok");
  });
});

describe("Google AI Studio low-balance & outage sentinel helpers", () => {
  it("triggers warning at <=20% or <=alertFloor, critical at <=5% or <=$1, and none when unconfigured", () => {
    expect(
      evaluateAiStudioLowBalance({
        budgetUsd: 20,
        remainingUsd: 1,
        lowBalanceAlertUsd: 2,
        balanceSyncedAt: null,
      }).level
    ).toBe("none");

    expect(
      evaluateAiStudioLowBalance({
        budgetUsd: 20,
        remainingUsd: 12,
        lowBalanceAlertUsd: 2,
        balanceSyncedAt: "2026-12-31T20:00:00.000Z",
      }).level
    ).toBe("none");

    expect(
      evaluateAiStudioLowBalance({
        budgetUsd: 20,
        remainingUsd: 3.8,
        lowBalanceAlertUsd: 2,
        balanceSyncedAt: "2026-12-31T20:00:00.000Z",
      })
    ).toEqual({ level: "warning", thresholdKey: 20, remainingPct: 19 });

    expect(
      evaluateAiStudioLowBalance({
        budgetUsd: 20,
        remainingUsd: 0.9,
        lowBalanceAlertUsd: 2,
        balanceSyncedAt: "2026-12-31T20:00:00.000Z",
      })
    ).toEqual({ level: "critical", thresholdKey: 5, remainingPct: 5 });
  });

  it("detects Gemini billing and quota exhaustion errors", () => {
    expect(isAiStudioBillingOrQuotaError({ errorStatus: 429 })).toBe(true);
    expect(
      isAiStudioBillingOrQuotaError({
        errorMessage: "RESOURCE_EXHAUSTED: You exceeded your current quota",
      })
    ).toBe(true);
    expect(
      isAiStudioBillingOrQuotaError({ errorMessage: "Network timeout" })
    ).toBe(false);
  });
});

describe("resolveSubscriberUsageWindow (billing-cycle anchoring)", () => {
  it("anchors paid subscribers at last_payment_at -> current_period_end so trial calls never carry over (Henry regression)", () => {
    const henry = makePaidSub({
      created_at: "2026-12-29T22:02:51.185Z",
      trial_ends_at: "2027-01-12T22:02:50.899Z",
      last_payment_at: "2026-12-31T23:55:46.922Z",
      current_period_end: "2027-01-30T23:55:46.922Z",
    });
    const now = new Date("2027-01-01T02:05:00.000Z"); // Dec 31 20:05 GT
    const win = resolveSubscriberUsageWindow(
      henry,
      { effectiveTier: "paid" },
      now
    );

    expect(win).toEqual({
      mode: "paid_cycle",
      cycleKey: "paid:2026-12-31",
      windowStartIso: "2026-12-31T23:55:46.922Z",
      resetsAtIso: "2027-01-30T23:55:46.922Z",
    });

    // Trial call at 22:14Z is EXCLUDED; post-payment call at 23:56Z is INCLUDED
    expect("2026-12-31T22:14:22.366Z" >= win.windowStartIso).toBe(false);
    expect("2026-12-31T23:56:57.401Z" >= win.windowStartIso).toBe(true);
  });

  it("keeps mid-month payers inside one 30-day cycle across the 1st of the month (no double budget)", () => {
    const midMonth = makePaidSub({
      last_payment_at: "2027-01-15T18:00:00.000Z",
      current_period_end: "2027-02-14T18:00:00.000Z",
    });
    const feb2 = new Date("2027-02-02T15:00:00.000Z");
    const win = resolveSubscriberUsageWindow(
      midMonth,
      { effectiveTier: "paid" },
      feb2
    );
    expect(win.cycleKey).toBe("paid:2027-01-15");
    expect(win.windowStartIso).toBe("2027-01-15T18:00:00.000Z");
    expect(win.resetsAtIso).toBe("2027-02-14T18:00:00.000Z");
  });

  it("advances multi-month prepaid/courtesy grants into 30-day slices", () => {
    const prepaid = makePaidSub({
      last_payment_at: "2027-01-01T18:00:00.000Z",
      current_period_end: "2027-03-02T18:00:00.000Z", // 60 days
    });
    const day35 = new Date("2027-02-05T18:00:00.000Z");
    const win = resolveSubscriberUsageWindow(
      prepaid,
      { effectiveTier: "paid" },
      day35
    );
    expect(win.cycleKey).toBe("paid:2027-01-31");
    expect(win.windowStartIso).toBe("2027-01-31T18:00:00.000Z");
    expect(win.resetsAtIso).toBe("2027-03-02T18:00:00.000Z");
  });

  it("keeps 14-day trials continuous across calendar month-end (Dec 28 -> Jan 11)", () => {
    const trialSub = makePaidSub({
      plan_code: "trial",
      status: "trialing",
      created_at: "2026-12-28T00:48:06.653Z",
      trial_ends_at: "2027-01-11T00:48:06.325Z",
      last_payment_at: null,
      current_period_end: null,
    });
    const jan2 = new Date("2027-01-02T16:00:00.000Z");
    const win = resolveSubscriberUsageWindow(
      trialSub,
      { effectiveTier: "trial" },
      jan2
    );
    expect(win).toEqual({
      mode: "trial_cycle",
      cycleKey: "trial:2026-12-27",
      windowStartIso: "2026-12-28T00:48:06.653Z",
      resetsAtIso: "2027-01-11T00:48:06.325Z",
    });
  });

  it("bounds 48h provisional passes to [provisional_until - 48h, provisional_until]", () => {
    const provSub = makePaidSub({
      status: "pending_verification",
      created_at: "2026-12-10T12:00:00.000Z",
      provisional_until: "2027-01-02T18:00:00.000Z",
    });
    const win = resolveSubscriberUsageWindow(
      provSub,
      { effectiveTier: "provisional" },
      new Date("2027-01-01T12:00:00.000Z")
    );
    expect(win).toEqual({
      mode: "provisional_cycle",
      cycleKey: "prov:2026-12-31",
      windowStartIso: "2026-12-31T18:00:00.000Z",
      resetsAtIso: "2027-01-02T18:00:00.000Z",
    });
  });
});
