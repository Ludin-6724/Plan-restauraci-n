import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { FinancePaymentProof, FinanceSubscription } from "../../types";
import {
  buildWhatsAppRenewalUrl,
  computeSaasSubscriberMetrics,
  isPaymentAmountShort,
} from "../saas-admin-metrics";
import {
  parseRecurrenteWebhookPayload,
  validateRecurrenteEventSecurity,
  verifyRecurrenteWebhookSignature,
} from "../../services/recurrente-client";

function makeSub(overrides: Partial<FinanceSubscription> = {}): FinanceSubscription {
  return {
    user_id: "u-1",
    plan_code: "founder",
    status: "active",
    price_gtq: 49,
    trial_ends_at: "2026-12-10T00:00:00.000Z",
    current_period_end: "2027-01-20T00:00:00.000Z",
    provisional_until: null,
    monthly_chat_limit: 150,
    monthly_ocr_limit: 20,
    monthly_coach_limit: 10,
    customer_email: "ana@ejemplo.com",
    customer_name: "Ana López",
    owner_receivable_id: null,
    billing_provider: "bank_transfer",
    auto_renew: false,
    created_at: "2026-12-01T00:00:00.000Z",
    updated_at: "2026-12-20T00:00:00.000Z",
    ...overrides,
  };
}

function makeProof(overrides: Partial<FinancePaymentProof> = {}): FinancePaymentProof {
  return {
    id: "p-1",
    user_id: "u-1",
    bank_name: "Banco Industrial",
    amount_gtq: 49,
    transfer_date: "2026-12-25",
    reference_number: "994411",
    normalized_reference_hash: "hash-1",
    ocr_confidence: "high",
    ocr_summary: "Transferencia BI Q49.00",
    status: "pending",
    reviewed_at: null,
    notes: "",
    created_at: "2026-12-25T10:00:00.000Z",
    updated_at: "2026-12-25T10:00:00.000Z",
    ...overrides,
  };
}

describe("saas-admin-metrics", () => {
  const now = new Date("2026-12-26T12:00:00.000Z");

  it("does NOT count expired rows marked status='active' as active or MRR", () => {
    const activeValid = makeSub({
      user_id: "u-active",
      status: "active",
      current_period_end: "2027-01-20T00:00:00.000Z",
      price_gtq: 49,
      auto_renew: true,
      billing_provider: "recurrente",
    });
    const staleActiveExpired = makeSub({
      user_id: "u-stale",
      status: "active", // stale DB status from last month!
      current_period_end: "2026-12-20T00:00:00.000Z",
      trial_ends_at: "2026-11-15T00:00:00.000Z",
      price_gtq: 49,
    });
    const expiringTrial = makeSub({
      user_id: "u-trial-soon",
      plan_code: "trial",
      status: "trialing",
      current_period_end: null,
      trial_ends_at: "2026-12-28T12:00:00.000Z", // 2 days left -> expiring_soon
    });

    const { subscriberViews, summary } = computeSaasSubscriberMetrics({
      subscribers: [activeValid, staleActiveExpired, expiringTrial],
      proofs: [makeProof({ user_id: "u-stale", status: "pending" })],
      usageByUser: new Map([
        ["u-active", { chatUsed: 18, ocrUsed: 2, coachUsed: 1 }],
      ]),
      now,
    });

    expect(summary.totalSubscribers).toBe(3);
    expect(summary.activePaidCount).toBe(1);
    expect(summary.autoRenewCardCount).toBe(1);
    expect(summary.activeMrrGtq).toBe(49);
    expect(summary.expiredCount).toBe(1);
    expect(summary.trialingCount).toBe(1);
    expect(summary.expiringSoonCount).toBe(1);
    expect(summary.pendingProofsCount).toBe(1);

    // Pending proof user sorted first for immediate owner action
    expect(subscriberViews[0]?.user_id).toBe("u-stale");
    expect(subscriberViews[0]?.effective_tier).toBe("expired");
    expect(subscriberViews.find((s) => s.user_id === "u-active")?.monthly_usage.chatUsed).toBe(18);
  });

  it("detects short transfer payments and generates personalized WhatsApp links", () => {
    expect(isPaymentAmountShort(40, 49)).toBe(true);
    expect(isPaymentAmountShort(49, 49)).toBe(false);
    expect(isPaymentAmountShort(55, 49)).toBe(false);

    const url = buildWhatsAppRenewalUrl({
      customerName: "Ana López",
      priceGtq: 49,
      effectiveTier: "trial",
      daysRemaining: 2,
      accessUntil: "2026-12-28T00:00:00.000Z",
    });
    expect(url.startsWith("https://wa.me/?text=")).toBe(true);
    expect(decodeURIComponent(url)).toContain("Hola Ana");
    expect(decodeURIComponent(url)).toContain("Q49/mes");
  });
});

describe("Recurrente Svix webhook signature & payload parser", () => {
  const secretRawBytes = Buffer.from("super-secret-recurrente-key-32bytes!", "utf8");
  const whsec = `whsec_${secretRawBytes.toString("base64")}`;

  function signSvix(id: string, ts: string, rawBody: string): string {
    const sig = createHmac("sha256", secretRawBytes)
      .update(`${id}.${ts}.${rawBody}`, "utf8")
      .digest("base64");
    return `v1,${sig}`;
  }

  it("accepts valid Svix HMAC-SHA256 signatures and rejects tampered or expired requests", () => {
    const rawBody = JSON.stringify({
      id: "evt_123",
      event_type: "payment_intent.succeeded",
      amount_in_cents: 4900,
    });
    const ts = "1798340000";
    const id = "msg_abc123";
    const validHeader = signSvix(id, ts, rawBody);

    expect(
      verifyRecurrenteWebhookSignature({
        rawBody,
        svixId: id,
        svixTimestamp: ts,
        svixSignature: validHeader,
        secret: whsec,
        nowSeconds: 1798340060,
      })
    ).toEqual({ valid: true });

    // Tampered payload
    expect(
      verifyRecurrenteWebhookSignature({
        rawBody: rawBody.replace("4900", "100"),
        svixId: id,
        svixTimestamp: ts,
        svixSignature: validHeader,
        secret: whsec,
        nowSeconds: 1798340060,
      }).valid
    ).toBe(false);

    // Expired timestamp (>5 min)
    expect(
      verifyRecurrenteWebhookSignature({
        rawBody,
        svixId: id,
        svixTimestamp: ts,
        svixSignature: validHeader,
        secret: whsec,
        nowSeconds: 1798340900,
      })
    ).toEqual({ valid: false, reason: "timestamp_out_of_tolerance" });
  });

  it("parses payment_intent.succeeded, failed, and subscription.cancelled payloads", () => {
    const succeeded = parseRecurrenteWebhookPayload(
      {
        id: "evt_paid_1",
        event_type: "payment_intent.succeeded",
        amount_in_cents: 5500,
        currency: "gtq",
        subscription_id: "sub_rec_99",
        customer: { id: "cus_1", email: "Cliente@Ejemplo.com" },
        metadata: { colibri_user_id: "user-uuid-1" },
      },
      "msg_fallback"
    );
    expect(succeeded.normalizedKind).toBe("payment_succeeded");
    expect(succeeded.amountGtq).toBe(55);
    expect(succeeded.currency).toBe("GTQ");
    expect(succeeded.userId).toBe("user-uuid-1");
    expect(succeeded.customerEmail).toBe("cliente@ejemplo.com");
    expect(succeeded.providerSubscriptionId).toBe("sub_rec_99");

    const failed = parseRecurrenteWebhookPayload(
      { event_type: "payment_intent.failed", subscription_id: "sub_rec_99" },
      "msg_fail_1"
    );
    expect(failed.normalizedKind).toBe("payment_failed");
    expect(failed.eventId).toBe("msg_fail_1");

    const cancelled = parseRecurrenteWebhookPayload(
      { event_type: "subscription.cancelled", subscription_id: "sub_rec_99" },
      "msg_cancel_1"
    );
    expect(cancelled.normalizedKind).toBe("subscription_cancelled");

    const created = parseRecurrenteWebhookPayload(
      {
        event_type: "subscription.create",
        subscription: { id: "sub_new_77", customer_id: "cus_77" },
        checkout: { metadata: { colibri_user_id: "user-uuid-77" } },
      },
      "msg_create_1"
    );
    expect(created.normalizedKind).toBe("subscription_created");
    expect(created.providerSubscriptionId).toBe("sub_new_77");
    expect(created.userId).toBe("user-uuid-77");

    const setupOk = parseRecurrenteWebhookPayload(
      {
        eventType: "setup_intent.succeeded",
        data: {
          checkout: {
            metadata: { colibri_user_id: "user-uuid-77", purpose: "update_card" },
            payment_method: { id: "pm_new_card_5678", type: "card" },
          },
        },
      },
      "msg_setup_1"
    );
    expect(setupOk.normalizedKind).toBe("setup_succeeded");
    expect(setupOk.paymentMethodId).toBe("pm_new_card_5678");
    expect(setupOk.metadataPurpose).toBe("update_card");
  });

  it("enforces live_mode, multi-product isolation, and minimum plan amount guards", () => {
    const testEvent = parseRecurrenteWebhookPayload(
      {
        event_type: "payment_intent.succeeded",
        live_mode: false,
        amount_in_cents: 4900,
        customer: { email: "test@ejemplo.com" },
      },
      "evt_test_1"
    );

    expect(
      validateRecurrenteEventSecurity({
        event: testEvent,
        isProduction: true,
        allowTestWebhooks: false,
        minExpectedAmountGtq: 49,
      })
    ).toEqual({ allowed: false, action: "reject", reason: "test_event_in_production" });

    expect(
      validateRecurrenteEventSecurity({
        event: testEvent,
        isProduction: true,
        allowTestWebhooks: true,
        minExpectedAmountGtq: 49,
      })
    ).toEqual({ allowed: true, action: "process" });

    // Unrelated viscode product on shared Recurrente account -> ignored cleanly
    const otherProductEvent = parseRecurrenteWebhookPayload(
      {
        event_type: "payment_intent.succeeded",
        live_mode: true,
        product_id: "prod_other_viscode_app",
        amount_in_cents: 15000,
      },
      "evt_other_1"
    );
    expect(
      validateRecurrenteEventSecurity({
        event: otherProductEvent,
        isProduction: true,
        allowTestWebhooks: false,
        expectedProductId: "prod_colibri_finanzas",
        minExpectedAmountGtq: 49,
      })
    ).toEqual({ allowed: false, action: "ignore", reason: "unrelated_product_id" });

    // Underpaid amount below plan price -> rejected
    const underpaidEvent = parseRecurrenteWebhookPayload(
      {
        event_type: "payment_intent.succeeded",
        live_mode: true,
        amount_in_cents: 500,
        metadata: { colibri_user_id: "user-1" },
      },
      "evt_under_1"
    );
    expect(
      validateRecurrenteEventSecurity({
        event: underpaidEvent,
        isProduction: true,
        allowTestWebhooks: false,
        minExpectedAmountGtq: 49,
      })
    ).toEqual({ allowed: false, action: "reject", reason: "amount_below_plan_minimum" });
  });
});
