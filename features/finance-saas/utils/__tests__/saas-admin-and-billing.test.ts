import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import type {
  FinancePaymentProof,
  FinanceSubscription,
  SaasBillingEventAdminView,
} from "../../types";
import {
  buildWhatsAppRenewalUrl,
  computeSaasSubscriberMetrics,
  isPaymentAmountShort,
  pickDefaultSaasBankAccountId,
  validateSuspendedSubscriberDeletion,
} from "../saas-admin-metrics";
import {
  buildPaymentsLedgerCsv,
  buildSaasReceiptNumber,
  buildSubscribersCsv,
  escapeCsvCell,
  normalizeSafeInvoiceUrl,
} from "../saas-csv";
import {
  extractRecurrentePaymentMeta,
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

  it("excludes suspended subscribers from expiredCount and sorts them after active and trial users", () => {
    const suspendedSub = makeSub({
      user_id: "u-suspended",
      plan_code: "suspended",
      status: "cancelled",
      current_period_end: null,
      trial_ends_at: "2026-12-01T00:00:00.000Z",
      created_at: "2026-12-26T00:00:00.000Z",
    });
    const trialSub = makeSub({
      user_id: "u-trial",
      plan_code: "trial",
      status: "trialing",
      current_period_end: null,
      trial_ends_at: "2027-01-10T00:00:00.000Z",
      created_at: "2026-12-25T00:00:00.000Z",
    });
    const activeSub = makeSub({
      user_id: "u-paid",
      plan_code: "founder",
      status: "active",
      current_period_end: "2027-01-20T00:00:00.000Z",
      created_at: "2026-12-20T00:00:00.000Z",
    });

    const { subscriberViews, summary } = computeSaasSubscriberMetrics({
      subscribers: [suspendedSub, activeSub, trialSub],
      proofs: [],
      now,
    });

    expect(summary.suspendedCount).toBe(1);
    expect(summary.expiredCount).toBe(0);
    expect(summary.trialingCount).toBe(1);
    expect(summary.activePaidCount).toBe(1);

    // Trial and Active appear before Suspended
    expect(subscriberViews.map((s) => s.user_id)).toEqual([
      "u-trial",
      "u-paid",
      "u-suspended",
    ]);
    expect(subscriberViews[2]?.is_suspended).toBe(true);
  });

  it("enforces all 4 safety guards before permanently deleting a suspended subscriber", () => {
    const baseSub = makeSub({
      user_id: "u-target",
      plan_code: "suspended",
      status: "cancelled",
      customer_email: "prueba@ejemplo.com",
      auto_renew: false,
    });

    // Clean suspended account -> allowed
    expect(
      validateSuspendedSubscriberDeletion({
        subscription: baseSub,
        ownerUserId: "u-owner",
        ownerEmail: "owner@bosque.app",
        pendingProofsCount: 0,
      })
    ).toEqual({ allowed: true });

    // Owner self-delete by user_id -> blocked
    expect(
      validateSuspendedSubscriberDeletion({
        subscription: { ...baseSub, user_id: "u-owner" },
        ownerUserId: "u-owner",
        ownerEmail: "owner@bosque.app",
        pendingProofsCount: 0,
      })
    ).toMatchObject({ allowed: false, code: "cannot_delete_owner" });

    // Owner self-delete by email -> blocked
    expect(
      validateSuspendedSubscriberDeletion({
        subscription: { ...baseSub, customer_email: "OWNER@bosque.app" },
        ownerUserId: "u-owner",
        ownerEmail: "owner@bosque.app",
        pendingProofsCount: 0,
      })
    ).toMatchObject({ allowed: false, code: "cannot_delete_owner" });

    // Non-suspended account -> blocked
    expect(
      validateSuspendedSubscriberDeletion({
        subscription: { ...baseSub, plan_code: "trial" },
        ownerUserId: "u-owner",
        ownerEmail: "owner@bosque.app",
        pendingProofsCount: 0,
      })
    ).toMatchObject({ allowed: false, code: "not_suspended" });

    // Active auto_renew -> blocked
    expect(
      validateSuspendedSubscriberDeletion({
        subscription: { ...baseSub, auto_renew: true },
        ownerUserId: "u-owner",
        ownerEmail: "owner@bosque.app",
        pendingProofsCount: 0,
      })
    ).toMatchObject({ allowed: false, code: "active_auto_renew" });

    // Pending transfer proof -> blocked
    expect(
      validateSuspendedSubscriberDeletion({
        subscription: baseSub,
        ownerUserId: "u-owner",
        ownerEmail: "owner@bosque.app",
        pendingProofsCount: 1,
      })
    ).toMatchObject({ allowed: false, code: "pending_proofs" });
  });

  it("picks the configured transfer bank account instead of Cash or Cuenta Recurrente", () => {
    const accounts = [
      { id: "acc-cash", name: "Efectivo", account_type: "cash", institution: "" },
      {
        id: "acc-rec",
        name: "Cuenta Recurrente",
        account_type: "checking",
        institution: "Recurrente",
      },
      {
        id: "acc-sav",
        name: "Ahorros Banrural",
        account_type: "savings",
        institution: "Banrural",
      },
      {
        id: "acc-bi",
        name: "Monetaria BI",
        account_type: "checking",
        institution: "Banco Industrial",
      },
    ];

    expect(pickDefaultSaasBankAccountId(accounts, "Banco Industrial")).toBe("acc-bi");
    expect(pickDefaultSaasBankAccountId(accounts, "Banrural")).toBe("acc-sav");
    expect(pickDefaultSaasBankAccountId(accounts, "")).toBe("acc-bi");
    expect(
      pickDefaultSaasBankAccountId(
        [
          { id: "acc-cash", name: "Efectivo", account_type: "cash" },
          { id: "acc-rec", name: "Cuenta Recurrente", account_type: "checking", institution: "Recurrente" },
        ],
        ""
      )
    ).toBe("acc-cash");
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

  it("extracts providerIntentId and taxInvoiceUrl from Recurrente payloads", () => {
    const withFel = parseRecurrenteWebhookPayload(
      {
        id: "pa_intent_abc99",
        event_type: "payment_intent.succeeded",
        amount_in_cents: 10000,
        tax_invoice_url: "https://fel.infile.com.gt/dte/12345.pdf",
      },
      "msg_fel_1"
    );
    expect(withFel.providerIntentId).toBe("pa_intent_abc99");
    expect(withFel.taxInvoiceUrl).toBe("https://fel.infile.com.gt/dte/12345.pdf");
  });

  it("maps legacy payment_intent.succeeded and unified intent.succeeded to the same canonical providerIntentId", () => {
    const legacyInitial = parseRecurrenteWebhookPayload(
      {
        id: "pa_9japccyf",
        event_type: "payment_intent.succeeded",
        api_version: "2024-04-24",
        amount_in_cents: 25000,
        payment: { id: "pa_osc2gjh3", paymentable: { id: "su_upgyaipb", type: "Subscription" } },
        checkout: {
          id: "ch_mninatm3zdf72is0",
          latest_intent: { id: "in_7kbuthky", type: "PaymentIntent" },
        },
        tax_invoice_url: "https://app.recurrente.com/f/9A1F350C-B780-42CC-9A00-04E227849FC9",
      },
      "svix_legacy_1"
    );

    const unifiedInitial = parseRecurrenteWebhookPayload(
      {
        id: "in_7kbuthky",
        legacy_id: "pa_9japccyf",
        event_type: "intent.succeeded",
        api_version: "2026-06-01",
        amount_in_cents: 25000,
        payment: { id: "pa_osc2gjh3", paymentable: { id: "su_upgyaipb", type: "Subscription" } },
        checkout: {
          id: "ch_mninatm3zdf72is0",
          latest_intent: { id: "in_7kbuthky", type: "PaymentIntent" },
        },
        tax_invoice_url: "https://app.recurrente.com/f/9A1F350C-B780-42CC-9A00-04E227849FC9",
      },
      "svix_unified_1"
    );

    expect(legacyInitial.providerIntentId).toBe("pa_9japccyf");
    expect(unifiedInitial.providerIntentId).toBe("pa_9japccyf");

    // Recurring renewal without checkout object still collapses to the same canonical key
    // and never collides with the parent subscription payment.id (`pa_osc2gjh3`)
    const legacyRenewal = parseRecurrenteWebhookPayload(
      {
        id: "pa_month2_xyz",
        event_type: "payment_intent.succeeded",
        amount_in_cents: 25000,
        payment: { id: "pa_osc2gjh3", paymentable: { id: "su_upgyaipb", type: "Subscription" } },
      },
      "svix_legacy_2"
    );
    const unifiedRenewal = parseRecurrenteWebhookPayload(
      {
        id: "in_month2_xyz",
        legacy_id: "pa_month2_xyz",
        event_type: "intent.succeeded",
        amount_in_cents: 25000,
        payment: { id: "pa_osc2gjh3", paymentable: { id: "su_upgyaipb", type: "Subscription" } },
      },
      "svix_unified_2"
    );

    expect(legacyRenewal.providerIntentId).toBe("pa_month2_xyz");
    expect(unifiedRenewal.providerIntentId).toBe("pa_month2_xyz");
    expect(legacyRenewal.providerIntentId).not.toBe(legacyInitial.providerIntentId);

    // Unified-only event without legacy_id falls back to its own `in_...` ID
    const unifiedOnly = parseRecurrenteWebhookPayload(
      {
        id: "in_only_999",
        event_type: "intent.succeeded",
        amount_in_cents: 25000,
      },
      "svix_only_1"
    );
    expect(unifiedOnly.providerIntentId).toBe("in_only_999");
  });

  it("extracts Recurrente gateway fee, INFILE FEL fee, receipt, and card label from legacy and unified payloads", () => {
    const legacyMeta = extractRecurrentePaymentMeta({
      id: "pa_9japccyf",
      fee: 1325,
      tax_invoicing_fee: 25,
      receipt_number: "6661-9527",
      checkout: {
        payment_method: {
          card: { network: "visa", last4: "0553" },
        },
      },
    });
    expect(legacyMeta).toEqual({
      gatewayFeeGtq: 13.25,
      felFeeGtq: 0.25,
      totalFeesGtq: 13.5,
      receiptNumber: "6661-9527",
      cardBrand: "Visa",
      cardLast4: "0553",
      cardLabel: "Visa ••••0553",
    });

    const unifiedMeta = extractRecurrentePaymentMeta({
      id: "in_7kbuthky",
      details: { fee: 1325, tax_invoicing_fee: 25 },
      receipt_number: "6661-9527",
      checkout: {
        payment_method: {
          card: { network: "mastercard", last4: "8842" },
        },
      },
    });
    expect(unifiedMeta.gatewayFeeGtq).toBe(13.25);
    expect(unifiedMeta.felFeeGtq).toBe(0.25);
    expect(unifiedMeta.totalFeesGtq).toBe(13.5);
    expect(unifiedMeta.cardLabel).toBe("Mastercard ••••8842");
  });
});

describe("saas-csv, receipts & billing summary", () => {
  it("generates deterministic receipt numbers and validates safe invoice URLs", () => {
    expect(
      buildSaasReceiptNumber(new Date("2026-12-27T00:00:00.000Z"), "evt_abc-123456")
    ).toBe("COL-202612-123456");

    expect(normalizeSafeInvoiceUrl("https://fel.sat.gob.gt/pdf/1")).toBe(
      "https://fel.sat.gob.gt/pdf/1"
    );
    expect(normalizeSafeInvoiceUrl("javascript:alert(1)")).toBe("");
    expect(normalizeSafeInvoiceUrl("not-a-url")).toBe("");
  });

  it("escapes CSV cells and blocks spreadsheet formula injection", () => {
    expect(escapeCsvCell("=CMD|' /C calc'!A0")).toBe("'=CMD|' /C calc'!A0");
    expect(escapeCsvCell("+50255551234")).toBe("'+50255551234");
    expect(escapeCsvCell('Nota con "comillas", y coma')).toBe(
      '"Nota con ""comillas"", y coma"'
    );
  });

  it("computes collectedThisMonthGtq, unclaimedPaymentsCount, courtesy Q0 MRR, and exports CSV", () => {
    const now = new Date("2026-12-27T12:00:00.000Z");
    const courtesy = makeSub({
      user_id: "u-courtesy",
      price_gtq: 0,
      status: "active",
      current_period_end: "2027-01-27T00:00:00.000Z",
    });
    const paid = makeSub({
      user_id: "u-paid",
      price_gtq: 100,
      status: "active",
      auto_renew: true,
      current_period_end: "2027-01-27T00:00:00.000Z",
    });
    const events: SaasBillingEventAdminView[] = [
      {
        id: "ev-1",
        provider: "recurrente",
        provider_event_id: "pa_1",
        provider_intent_id: "pa_1",
        event_type: "payment_intent.succeeded",
        user_id: "u-paid",
        customer_email: "paid@ejemplo.com",
        customer_name: "Cliente Pagado",
        provider_subscription_id: "sub_1",
        provider_customer_id: "cus_1",
        amount_gtq: 100,
        currency: "GTQ",
        status: "processed",
        tax_invoice_url: "https://fel.example.com/1.pdf",
        receipt_number: "COL-202612-000PA1",
        error_message: "",
        claimed_by_user_id: null,
        claimed_at: null,
        created_at: "2026-12-26T15:00:00.000Z",
      },
      {
        id: "ev-2",
        provider: "recurrente",
        provider_event_id: "pa_2",
        provider_intent_id: "pa_2",
        event_type: "payment_intent.succeeded",
        user_id: null,
        customer_email: "otro@ejemplo.com",
        customer_name: "",
        provider_subscription_id: "",
        provider_customer_id: "",
        amount_gtq: 100,
        currency: "GTQ",
        status: "unclaimed",
        tax_invoice_url: "",
        receipt_number: "COL-202612-000PA2",
        error_message: "",
        claimed_by_user_id: null,
        claimed_at: null,
        created_at: "2026-12-27T01:00:00.000Z",
      },
    ];

    const { subscriberViews, summary } = computeSaasSubscriberMetrics({
      subscribers: [courtesy, paid],
      proofs: [
        makeProof({
          id: "p-ok",
          user_id: "u-paid",
          amount_gtq: 100,
          status: "approved",
          reviewed_at: "2026-12-20T12:00:00.000Z",
        }),
      ],
      billingEvents: events,
      now,
    });

    // Courtesy user at Q0 must NOT inflate MRR to Q100
    expect(summary.activeMrrGtq).toBe(100);
    expect(summary.unclaimedPaymentsCount).toBe(1);
    expect(summary.collectedThisMonthGtq).toBe(300);

    const subsCsv = buildSubscribersCsv(subscriberViews);
    expect(subsCsv).toContain("Tarifa mensual (GTQ)");
    expect(subsCsv).toContain("0.00");

    const ledgerCsv = buildPaymentsLedgerCsv({ proofs: [], billingEvents: events });
    expect(ledgerCsv).toContain("COL-202612-000PA1");
    expect(ledgerCsv).toContain("https://fel.example.com/1.pdf");
    expect(ledgerCsv).toContain("Sistema SaaS");
  });

  it("counts late-evening Dec 31 Guatemala payments (UTC Jan 1) inside December GT", () => {
    // 2026-12-31 19:30 Guatemala === 2027-01-01 01:30 UTC
    const now = new Date("2027-01-01T01:30:00.000Z");
    const paid = makeSub({
      user_id: "u-late",
      price_gtq: 100,
      status: "active",
      current_period_end: "2027-01-31T00:00:00.000Z",
    });
    const lateEvent: SaasBillingEventAdminView = {
      id: "ev-late",
      provider: "recurrente",
      provider_event_id: "pa_late",
      provider_intent_id: "pa_late",
      event_type: "payment_intent.succeeded",
      user_id: "u-late",
      customer_email: "late@ejemplo.com",
      customer_name: "Pago Nocturno",
      provider_subscription_id: "sub_late",
      provider_customer_id: "cus_late",
      amount_gtq: 100,
      currency: "GTQ",
      status: "processed",
      tax_invoice_url: "",
      receipt_number: "COL-202612-00LATE",
      error_message: "",
      claimed_by_user_id: null,
      claimed_at: null,
      created_at: "2027-01-01T01:15:00.000Z", // 2026-12-31 19:15 GT
    };

    const { summary } = computeSaasSubscriberMetrics({
      subscribers: [paid],
      proofs: [],
      billingEvents: [lateEvent],
      now,
    });
    expect(summary.collectedThisMonthGtq).toBe(100);
  });
});
