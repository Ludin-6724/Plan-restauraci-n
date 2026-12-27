import { describe, expect, it } from "vitest";
import {
  buildWhatsAppCancellationFollowupUrl,
  computeSaasChurnInsights,
  computeSaasSubscriberMetrics,
} from "../saas-admin-metrics";
import { buildCancellationFeedbackCsv } from "../saas-csv";
import {
  cancelSubscriptionBodySchema,
  exitFeedbackBodySchema,
  updateCancellationFollowupSchema,
} from "../cancellation-schema";
import type {
  FinanceCancellationFeedback,
  FinanceSubscription,
  SaasCancellationFeedbackAdminView,
} from "../../types";

function makeFeedback(
  overrides: Partial<FinanceCancellationFeedback> = {}
): FinanceCancellationFeedback {
  return {
    id: "fb-1",
    user_id: "user-1",
    event_kind: "card_cancel",
    reason_code: "hard_to_use",
    reason_detail: "Me costó configurar mi tarjeta bimoneda.",
    would_return: "maybe",
    plan_code: "founder",
    effective_tier: "paid",
    billing_method: "card",
    price_gtq: 100,
    tenure_days: 12,
    accounts_count: 1,
    transactions_count: 2,
    monthly_chat_used: 3,
    monthly_ocr_used: 1,
    monthly_coach_used: 0,
    access_until: "2027-01-15T00:00:00.000Z",
    owner_followup_status: "new",
    owner_followup_note: "",
    owner_followed_up_at: null,
    created_at: "2026-12-26T14:00:00.000Z",
    updated_at: "2026-12-26T14:00:00.000Z",
    ...overrides,
  };
}

function makeSub(
  overrides: Partial<FinanceSubscription> = {}
): FinanceSubscription {
  return {
    user_id: "user-1",
    plan_code: "founder",
    status: "active",
    price_gtq: 100,
    trial_ends_at: "2026-12-01T00:00:00.000Z",
    current_period_end: "2027-01-20T00:00:00.000Z",
    provisional_until: null,
    monthly_chat_limit: 150,
    monthly_ocr_limit: 20,
    monthly_coach_limit: 10,
    customer_email: "ana@ejemplo.com",
    customer_name: "Ana Pérez",
    owner_receivable_id: null,
    auto_renew: false,
    cancel_at_period_end: true,
    cancelled_at: "2026-12-26T14:00:00.000Z",
    last_cancel_reason: "hard_to_use",
    created_at: "2026-11-15T00:00:00.000Z",
    updated_at: "2026-12-26T14:00:00.000Z",
    ...overrides,
  };
}

describe("cancellation feedback analytics & schemas", () => {
  it("validates cancel, exit feedback, and owner followup schemas", () => {
    // Empty POST body remains 100% backward-compatible for /api/saas/subscription/cancel
    expect(cancelSubscriptionBodySchema.parse({})).toEqual({
      reasonCode: "skipped",
      reasonDetail: "",
      wouldReturn: "",
    });

    expect(
      cancelSubscriptionBodySchema.parse({
        reasonCode: "missing_feature",
        reasonDetail: "  Exportar a Excel por categoría  ",
        wouldReturn: "yes",
      })
    ).toEqual({
      reasonCode: "missing_feature",
      reasonDetail: "Exportar a Excel por categoría",
      wouldReturn: "yes",
    });

    // Rejects unknown reason codes and oversized detail text
    expect(
      cancelSubscriptionBodySchema.safeParse({ reasonCode: "invalid_reason" }).success
    ).toBe(false);
    expect(
      cancelSubscriptionBodySchema.safeParse({
        reasonCode: "other",
        reasonDetail: "x".repeat(1001),
      }).success
    ).toBe(false);

    // Exit feedback requires an explicit non-skipped reason
    expect(
      exitFeedbackBodySchema.safeParse({ reasonCode: "skipped" }).success
    ).toBe(false);
    expect(
      exitFeedbackBodySchema.safeParse({
        reasonCode: "too_expensive",
        wouldReturn: "maybe",
      }).success
    ).toBe(true);

    expect(
      updateCancellationFollowupSchema.parse({
        status: "contacted",
        note: "Envié mensaje por WhatsApp",
      })
    ).toEqual({
      status: "contacted",
      note: "Envié mensaje por WhatsApp",
    });
  });

  it("computes churn breakdown, onboarding friction share, win-back count, and 30d window", () => {
    const now = new Date("2026-12-27T12:00:00.000Z");
    const entries: FinanceCancellationFeedback[] = [
      makeFeedback({
        id: "fb-1",
        reason_code: "hard_to_use",
        tenure_days: 10,
        accounts_count: 1,
        transactions_count: 2, // onboarding churn (< 5 tx)
        would_return: "yes",
        owner_followup_status: "new",
        created_at: "2026-12-26T12:00:00.000Z",
      }),
      makeFeedback({
        id: "fb-2",
        reason_code: "hard_to_use",
        tenure_days: 5,
        accounts_count: 0, // onboarding churn (0 accounts)
        transactions_count: 0,
        would_return: "maybe",
        owner_followup_status: "new",
        created_at: "2026-12-20T12:00:00.000Z",
      }),
      makeFeedback({
        id: "fb-3",
        reason_code: "too_expensive",
        tenure_days: 75,
        accounts_count: 4,
        transactions_count: 68, // retention churn (active user)
        would_return: "no",
        owner_followup_status: "contacted",
        created_at: "2026-10-15T12:00:00.000Z", // > 30 days ago
      }),
    ];

    const insights = computeSaasChurnInsights(entries, now);
    expect(insights.totalResponses).toBe(3);
    expect(insights.cancellationsLast30d).toBe(2);
    expect(insights.unreviewedCount).toBe(2);
    expect(insights.avgTenureDays).toBe(30); // (10 + 5 + 75) / 3
    expect(insights.onboardingChurnCount).toBe(2);
    expect(insights.onboardingChurnPct).toBe(67);
    expect(insights.winBackCandidatesCount).toBe(2);
    expect(insights.reasonBreakdown).toEqual([
      {
        reasonCode: "hard_to_use",
        label: "Difícil de configurar",
        count: 2,
        percentage: 67,
      },
      {
        reasonCode: "too_expensive",
        label: "Precio alto",
        count: 1,
        percentage: 33,
      },
    ]);

    const { summary } = computeSaasSubscriberMetrics({
      subscribers: [makeSub()],
      proofs: [],
      cancellationFeedback: entries,
      now,
    });
    expect(summary.cancellingAtPeriodEndCount).toBe(1);
    expect(summary.cancellationsLast30dCount).toBe(2);
    expect(summary.unreviewedFeedbackCount).toBe(2);
  });

  it("builds empathetic reason-specific WhatsApp follow-up URLs and safe CSV export", () => {
    const techUrl = buildWhatsAppCancellationFollowupUrl({
      customerName: "Carlos López",
      reasonCode: "technical_issue",
    });
    expect(techUrl.startsWith("https://wa.me/?text=")).toBe(true);
    expect(decodeURIComponent(techUrl)).toContain("Carlos");
    expect(decodeURIComponent(techUrl)).toContain("fallo técnico");

    const setupUrl = buildWhatsAppCancellationFollowupUrl({
      customerName: "María",
      reasonCode: "hard_to_use",
    });
    expect(decodeURIComponent(setupUrl)).toContain("5 minutos");

    const adminEntry: SaasCancellationFeedbackAdminView = {
      ...makeFeedback({
        reason_code: "missing_feature",
        reason_detail: "=SUM(A1:A2) falta gráfica anual",
        would_return: "yes",
        owner_followup_note: "Priorizar en enero",
      }),
      customer_name: "Ana Pérez",
      customer_email: "ana@ejemplo.com",
    };

    const csv = buildCancellationFeedbackCsv([adminEntry]);
    expect(csv).toContain("Motivo");
    expect(csv).toContain("Faltó función");
    expect(csv).toContain("'=SUM(A1:A2) falta gráfica anual");
    expect(csv).toContain("Priorizar en enero");
  });
});
