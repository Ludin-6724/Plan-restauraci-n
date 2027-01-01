import { describe, expect, it } from "vitest";
import type { UnifiedSubscriptionItem } from "../saas-hub-metrics";
import {
  buildSubscriberAiUsageChart,
  buildSubscriberPortfolioDonut,
  computeCycleTimelineProgress,
} from "../saas-subscriber-charts";

function makeItem(
  overrides: Partial<UnifiedSubscriptionItem> = {}
): UnifiedSubscriptionItem {
  return {
    id: "colibri:u1",
    source: "colibri",
    scopeKey: "colibri",
    systemLabel: "Colibrí Finanzas",
    clientName: "Henry Diaz",
    clientEmail: "henry@example.com",
    subtitle: "henry@example.com",
    status: "active",
    statusLabel: "Activo · 30d",
    amount: 100,
    currency: "GTQ",
    amountGtqNormalized30d: 100,
    billingIntervalDays: 30,
    autoRenew: true,
    cancelAtPeriodEnd: false,
    isCourtesy: false,
    isExpiringSoon: false,
    needsAttention: false,
    isPaused: false,
    daysRemaining: 30,
    hoursRemaining: 720,
    nextDateIsoOrYmd: "2027-01-30T23:55:46.922Z",
    nextDateLabel: "Vence",
    lastPaymentAt: "2026-12-31T23:55:46.922Z",
    lastPaymentAmount: 100,
    lastPaymentNet: 93.25,
    lastPaymentInvoiceUrl: "",
    lastPaymentFeeRecorded: true,
    lastPaymentEventId: null,
    lastPaymentTotalFees: 6.75,
    pendingProofsCount: 0,
    approvedPaymentsCount: 1,
    notes: "",
    createdAt: "2026-12-29T22:02:51.185Z",
    urgencyRank: 50,
    colibriSubscriber: {
      user_id: "u1",
      plan_code: "founder",
      status: "active",
      price_gtq: 100,
      trial_ends_at: "2027-01-12T22:02:50.899Z",
      current_period_end: "2027-01-30T23:55:46.922Z",
      provisional_until: null,
      monthly_chat_limit: 150,
      monthly_ocr_limit: 20,
      monthly_coach_limit: 10,
      monthly_ai_budget_gtq: null,
      customer_email: "henry@example.com",
      customer_name: "Henry Diaz",
      owner_receivable_id: null,
      created_at: "2026-12-29T22:02:51.185Z",
      updated_at: "2026-12-31T23:55:46.922Z",
      effective_tier: "paid",
      is_suspended: false,
      has_ai_access: true,
      days_remaining: 30,
      hours_remaining: 720,
      access_until: "2027-01-30T23:55:46.922Z",
      expiring_soon: false,
      monthly_usage: {
        chatUsed: 1,
        ocrUsed: 0,
        coachUsed: 0,
        totalTokens: 10_357,
        estimatedCostUsd: 0.002852,
        estimatedCostGtq: 0.02,
        budgetGtq: 5,
        usagePct: 0,
      },
      pending_proofs_count: 0,
      approved_proofs_count: 1,
    },
    ...overrides,
  };
}

describe("saas-subscriber-charts data builders", () => {
  it("partitions subscriptions into mutually exclusive portfolio donut slices summing to total clients", () => {
    const items = [
      makeItem({ id: "1", status: "active", amountGtqNormalized30d: 100 }),
      makeItem({
        id: "2",
        source: "maintenance",
        scopeKey: "app:granja",
        systemLabel: "Granja la Bendición",
        status: "active",
        amountGtqNormalized30d: 250,
        colibriSubscriber: undefined,
      }),
      makeItem({ id: "3", status: "trialing", amountGtqNormalized30d: 100 }),
      makeItem({
        id: "4",
        status: "expired_trial",
        needsAttention: true,
        amountGtqNormalized30d: 250,
        colibriSubscriber: undefined,
      }),
      makeItem({ id: "5", status: "suspended", isPaused: true }),
    ];

    const donut = buildSubscriberPortfolioDonut(items);
    expect(donut.totalClients).toBe(5);
    expect(donut.totalActiveMrrGtq).toBe(350);
    expect(donut.slices.reduce((sum, s) => sum + s.count, 0)).toBe(5);
    expect(donut.slices.find((s) => s.key === "active")).toMatchObject({
      count: 2,
      pct: 40,
      mrrGtq: 350,
    });
    expect(donut.slices.find((s) => s.key === "trial")?.count).toBe(1);
    expect(donut.slices.find((s) => s.key === "attention")?.count).toBe(1);
    expect(donut.slices.find((s) => s.key === "paused")?.count).toBe(1);
  });

  it("ranks Colibrí AI usage descending, flags >=80%, and computes aggregate AI share of MRR", () => {
    const lowPaid = makeItem({ id: "low" });
    const highTrial = makeItem({
      id: "high",
      clientName: "Eisy Daniela",
      status: "trialing",
      colibriSubscriber: {
        ...makeItem().colibriSubscriber!,
        user_id: "u-eisy",
        effective_tier: "trial",
        monthly_usage: {
          chatUsed: 25,
          ocrUsed: 1,
          coachUsed: 1,
          totalTokens: 210_000,
          estimatedCostUsd: 0.11,
          estimatedCostGtq: 0.85,
          budgetGtq: 1,
          usagePct: 85,
        },
      },
    });
    const paused = makeItem({
      id: "paused",
      isPaused: true,
      colibriSubscriber: {
        ...makeItem().colibriSubscriber!,
        user_id: "u-paused",
        is_suspended: true,
      },
    });

    const chart = buildSubscriberAiUsageChart([lowPaid, highTrial, paused]);
    expect(chart.bars).toHaveLength(2);
    expect(chart.bars[0]?.userId).toBe("u-eisy");
    expect(chart.bars[0]?.isHigh).toBe(true);
    expect(chart.bars[1]?.userId).toBe("u1");
    expect(chart.nearLimitCount).toBe(1);
    expect(chart.paidCount).toBe(1);
    expect(chart.trialCount).toBe(1);
    expect(chart.totalAiCostGtq).toBe(0.87);
    expect(chart.totalColibriMrrGtq).toBe(100);
    expect(chart.aiCostShareOfMrrPct).toBe(0.9);

    // Under normal usage (<80%), paid subscribers sort above free trials and external apps are counted separately
    const normalTrial = makeItem({
      id: "normal-trial",
      clientName: "Eisy Daniela",
      status: "trialing",
      colibriSubscriber: {
        ...makeItem().colibriSubscriber!,
        user_id: "u-eisy-normal",
        effective_tier: "trial",
        monthly_usage: {
          chatUsed: 8,
          ocrUsed: 0,
          coachUsed: 1,
          totalTokens: 69_340,
          estimatedCostUsd: 0.023,
          estimatedCostGtq: 0.18,
          budgetGtq: 1,
          usagePct: 18,
        },
      },
    });
    const externalApp = makeItem({
      id: "granja",
      source: "maintenance",
      scopeKey: "app:granja",
      systemLabel: "Granja la Bendición",
      status: "active",
      amountGtqNormalized30d: 250,
      colibriSubscriber: undefined,
    });

    const allNormal = buildSubscriberAiUsageChart([normalTrial, lowPaid, externalApp]);
    expect(allNormal.bars.map((b) => b.userId)).toEqual(["u1", "u-eisy-normal"]);
    expect(allNormal.nonAiSystemsCount).toBe(1);

    const paidOnly = buildSubscriberAiUsageChart([normalTrial, lowPaid, externalApp], {
      tierFilter: "paid",
    });
    expect(paidOnly.bars.map((b) => b.userId)).toEqual(["u1"]);

    const trialOnly = buildSubscriberAiUsageChart([normalTrial, lowPaid, externalApp], {
      tierFilter: "trial",
    });
    expect(trialOnly.bars.map((b) => b.userId)).toEqual(["u-eisy-normal"]);
  });

  it("computes cycle timeline progress accurately for paid, expiring trial, expired, and paused items", () => {
    const paidFresh = computeCycleTimelineProgress(
      makeItem({ status: "active", daysRemaining: 30, billingIntervalDays: 30 })
    );
    expect(paidFresh.tone).toBe("success");
    expect(paidFresh.leftLabel).toContain("día 1 de 30");

    const trialExpiring = computeCycleTimelineProgress(
      makeItem({ status: "trialing", daysRemaining: 2 })
    );
    expect(trialExpiring.tone).toBe("warning");
    expect(trialExpiring.rightLabel).toBe("2d restantes");

    const expired = computeCycleTimelineProgress(
      makeItem({ status: "expired_trial" })
    );
    expect(expired.tone).toBe("danger");
    expect(expired.elapsedPct).toBe(100);

    const paused = computeCycleTimelineProgress(makeItem({ isPaused: true }));
    expect(paused.showBar).toBe(false);
  });
});
