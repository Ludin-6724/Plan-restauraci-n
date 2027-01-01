import { describe, expect, it } from "vitest";
import type {
  ClientMaintenanceContract,
  ExternalBillingApp,
} from "@/features/client-maintenance/types";
import type {
  FinancePaymentProofWithCustomer,
  SaasBillingEventAdminView,
  SaasSubscriberAdminView,
} from "../../types";
import {
  buildRecentMonthKeys,
  computeSaasHubView,
  formatGuatemalaShortDateEs,
  shiftMonthKey,
  toGuatemalaDateYmd,
  toGuatemalaMonthKey,
} from "../saas-hub-metrics";
import {
  buildUnifiedPaymentsCsv,
  buildUnifiedSubscriptionsCsv,
} from "../saas-csv";

const GRANJA_APP: ExternalBillingApp = {
  id: "app-granja-1",
  owner_user_id: "owner-1",
  slug: "granja-la-bendicion",
  display_name: "Granja la Bendición",
  default_amount: 250,
  default_interval_days: 30,
  default_currency: "GTQ",
  trial_days: 14,
  is_invoiced: true,
  allowed_return_origin: "https://granja.vercel.app",
  active: true,
  created_at: "2026-12-20T00:00:00.000Z",
  updated_at: "2026-12-20T00:00:00.000Z",
};

function makeSubscriberView(
  overrides: Partial<SaasSubscriberAdminView> = {}
): SaasSubscriberAdminView {
  return {
    user_id: "u-1",
    plan_code: "founder",
    status: "active",
    price_gtq: 100,
    trial_ends_at: "2027-01-12T22:02:50.000Z",
    current_period_end: "2027-01-30T23:55:46.000Z",
    provisional_until: null,
    monthly_chat_limit: 150,
    monthly_ocr_limit: 20,
    monthly_coach_limit: 10,
    customer_email: "henry@example.com",
    customer_name: "Henry Diaz",
    owner_receivable_id: null,
    billing_provider: "recurrente",
    auto_renew: true,
    cancel_at_period_end: false,
    last_payment_at: "2026-12-31T23:55:46.922Z",
    last_payment_method: "card",
    admin_notes: "",
    created_at: "2026-12-20T00:00:00.000Z",
    updated_at: "2026-12-31T23:55:46.922Z",
    effective_tier: "paid",
    is_suspended: false,
    has_ai_access: true,
    days_remaining: 30,
    hours_remaining: 720,
    access_until: "2027-01-30T23:55:46.000Z",
    expiring_soon: false,
    monthly_usage: { chatUsed: 2, ocrUsed: 0, coachUsed: 0 },
    pending_proofs_count: 0,
    approved_proofs_count: 1,
    ...overrides,
  };
}

function makeContract(
  overrides: Partial<ClientMaintenanceContract> = {}
): ClientMaintenanceContract {
  return {
    id: "c-granja-active",
    owner_user_id: "owner-1",
    app_id: GRANJA_APP.id,
    external_tenant_id: "3",
    client_name: "Granja La Bendición",
    project_name: "Granja la Bendición",
    client_email: "granja@example.com",
    client_phone: "",
    client_nit: "CF",
    amount: 250,
    billing_interval_days: 30,
    currency: "GTQ",
    status: "active",
    is_invoiced: true,
    next_due_date: "2027-01-28",
    trial_ends_at: "2026-12-29T23:37:18.426Z",
    current_receivable_id: "rec-next",
    provider_subscription_id: "su_granja",
    provider_customer_id: "cu_granja",
    allowed_return_origin: "https://granja.vercel.app",
    last_payment_at: "2026-12-30T02:28:45.537Z",
    last_payment_amount: 250,
    consecutive_failures: 0,
    notes: "",
    cancelled_at: null,
    created_at: "2026-12-28T23:37:19.000Z",
    updated_at: "2026-12-30T02:28:45.537Z",
    ...overrides,
  };
}

describe("saas-hub-metrics timezone & multi-SaaS reconciliation", () => {
  it("normalizes Guatemala month boundaries even after 18:00 GT on the last day of the month (UTC next day)", () => {
    // 2026-12-31 18:31:15 Guatemala (UTC-6) === 2027-01-01 00:31:15 UTC
    const dec31EveningGt = new Date("2027-01-01T00:31:15.000Z");

    expect(toGuatemalaMonthKey(dec31EveningGt)).toBe("2026-12");
    expect(toGuatemalaDateYmd(dec31EveningGt)).toBe("2026-12-31");
    // Payment at 2026-12-29 20:28 GT === 2026-12-30 02:28 UTC
    expect(toGuatemalaDateYmd("2026-12-30T02:28:48.181Z")).toBe("2026-12-29");
    expect(formatGuatemalaShortDateEs("2026-12-30T02:28:48.181Z")).toBe(
      "29 dic 2026"
    );
    // Payment at 2026-12-31 20:00 GT === 2027-01-01 02:00 UTC still belongs to 2026-12!
    expect(toGuatemalaMonthKey("2027-01-01T02:00:00.000Z")).toBe("2026-12");

    expect(shiftMonthKey("2026-12", 1)).toBe("2027-01");
    expect(shiftMonthKey("2026-01", -1)).toBe("2025-12");
    expect(buildRecentMonthKeys("2026-12", 6)).toEqual([
      "2026-07",
      "2026-08",
      "2026-09",
      "2026-10",
      "2026-11",
      "2026-12",
    ]);
  });

  it("reconciles Colibrí Q100 + Granja La Bendición Q250 = Q350 gross, Q20.25 fees, Q329.75 net on Dec 31 18:31 GT", () => {
    const now = new Date("2027-01-01T00:31:15.000Z"); // 2026-12-31 18:31:15 GT

    const subscribers: SaasSubscriberAdminView[] = [
      makeSubscriberView({ user_id: "u-henry", customer_name: "Henry Diaz", price_gtq: 100 }),
      makeSubscriberView({
        user_id: "u-ana",
        customer_name: "Ana Morales",
        price_gtq: 100,
        auto_renew: false,
        last_payment_at: null,
      }),
      makeSubscriberView({
        user_id: "u-trial",
        customer_name: "Cristel Sofia",
        plan_code: "trial",
        status: "trialing",
        effective_tier: "trial",
        auto_renew: false,
        last_payment_at: null,
        days_remaining: 14,
      }),
    ];

    const maintenanceContracts: ClientMaintenanceContract[] = [
      makeContract(),
      // Granja Ludin: DB status is stale 'trialing' but trial_ends_at already passed on Dec 29!
      makeContract({
        id: "c-granja-expired-trial",
        external_tenant_id: "2",
        client_name: "Granja Ludin",
        status: "trialing",
        trial_ends_at: "2026-12-29T22:57:34.293Z",
        next_due_date: "2026-12-29",
        last_payment_at: null,
        last_payment_amount: null,
        provider_subscription_id: "",
      }),
    ];

    const billingEvents: SaasBillingEventAdminView[] = [
      // Technical non-monetary event (must NOT inflate payment counts!)
      {
        id: "ev-sub-create",
        provider: "recurrente",
        provider_event_id: "sub_evt_1",
        provider_intent_id: "",
        event_type: "subscription.create",
        user_id: "u-henry",
        customer_email: "henry@example.com",
        customer_name: "Henry Diaz",
        provider_subscription_id: "su_henry",
        provider_customer_id: "cu_henry",
        amount_gtq: null,
        currency: "GTQ",
        status: "processed",
        tax_invoice_url: "",
        receipt_number: "",
        error_message: "",
        claimed_by_user_id: null,
        claimed_at: null,
        created_at: "2026-12-31T23:55:46.942Z",
        source_scope: "colibri",
        source_app_label: "Colibrí Finanzas",
      },
      {
        id: "ev-colibri-paid",
        provider: "recurrente",
        provider_event_id: "pa_henry",
        provider_intent_id: "pa_henry",
        event_type: "payment_intent.succeeded",
        user_id: "u-henry",
        customer_email: "henry@example.com",
        customer_name: "Henry Diaz",
        provider_subscription_id: "su_henry",
        provider_customer_id: "cu_henry",
        amount_gtq: 100,
        currency: "GTQ",
        status: "processed",
        tax_invoice_url: "https://app.recurrente.com/f/colibri-1",
        receipt_number: "2107-5605",
        error_message: "",
        claimed_by_user_id: null,
        claimed_at: null,
        created_at: "2026-12-31T23:55:46.888Z",
        source_scope: "colibri",
        source_app_label: "Colibrí Finanzas",
        gateway_fee_gtq: 6.5,
        fel_fee_gtq: 0.25,
        total_fees_gtq: 6.75,
        net_amount_gtq: 93.25,
        card_label: "Visa ••••1111",
        fee_recorded: true,
      },
      {
        id: "ev-granja-paid",
        provider: "recurrente",
        provider_event_id: "pa_granja",
        provider_intent_id: "pa_granja",
        event_type: "payment_intent.succeeded",
        user_id: null,
        customer_email: "granja@example.com",
        customer_name: "Granja La Bendición",
        provider_subscription_id: "su_granja",
        provider_customer_id: "cu_granja",
        amount_gtq: 250,
        currency: "GTQ",
        status: "processed",
        tax_invoice_url: "https://app.recurrente.com/f/granja-1",
        receipt_number: "6661-9527",
        error_message: "",
        claimed_by_user_id: null,
        claimed_at: null,
        created_at: "2026-12-30T02:28:48.181Z",
        source_scope: "maintenance",
        source_app_id: GRANJA_APP.id,
        source_app_label: "Granja la Bendición",
        contract_id: "c-granja-active",
        gateway_fee_gtq: 13.25,
        fel_fee_gtq: 0.25,
        total_fees_gtq: 13.5,
        net_amount_gtq: 236.5,
        card_label: "Visa ••••0553",
        fee_recorded: true,
      },
    ];

    const allView = computeSaasHubView({
      subscribers,
      proofs: [],
      billingEvents,
      maintenanceContracts,
      externalApps: [GRANJA_APP],
      now,
      scope: "all",
    });

    // Global consolidated December 2026 Guatemala metrics
    expect(allView.selectedMonth).toBe("2026-12");
    expect(allView.kpis.collectedGrossGtq).toBe(350);
    expect(allView.kpis.totalFeesGtq).toBe(20.25);
    expect(allView.kpis.collectedNetGtq).toBe(329.75);
    expect(allView.kpis.paymentsCount).toBe(2); // excludes subscription.create!
    expect(allView.kpis.activeMrrGtq).toBe(450); // 200 Colibrí + 250 Granja
    expect(allView.kpis.collectionRatePct).toBe(78);

    // Real-time trial check: Granja Ludin expired Dec 29 -> NOT trialing, YES attention!
    expect(allView.kpis.trialingCount).toBe(1); // Only Cristel
    expect(allView.kpis.expiredTrialCount).toBe(1); // Granja Ludin
    expect(allView.kpis.attentionCount).toBe(1);

    // Per-system breakdown
    const colibri = allView.systems.find((s) => s.scopeKey === "colibri");
    const granja = allView.systems.find(
      (s) => s.scopeKey === `app:${GRANJA_APP.id}`
    );
    expect(colibri).toMatchObject({
      collectedGrossGtq: 100,
      feesGtq: 6.75,
      collectedNetGtq: 93.25,
      activeMrrGtq: 200,
      collectionRatePct: 50,
      paymentsCount: 1,
    });
    expect(granja).toMatchObject({
      collectedGrossGtq: 250,
      feesGtq: 13.5,
      collectedNetGtq: 236.5,
      activeMrrGtq: 250,
      collectionRatePct: 100,
      paymentsCount: 1,
      trialingCount: 0,
      expiredTrialCount: 1,
      attentionCount: 1,
    });

    // Scoped filtering to Granja la Bendición only
    const granjaView = computeSaasHubView({
      subscribers,
      proofs: [],
      billingEvents,
      maintenanceContracts,
      externalApps: [GRANJA_APP],
      now,
      scope: `app:${GRANJA_APP.id}`,
    });
    expect(granjaView.kpis.collectedGrossGtq).toBe(250);
    expect(granjaView.kpis.collectedNetGtq).toBe(236.5);
    expect(granjaView.scopedSubscriptions).toHaveLength(2);
    expect(granjaView.scopedPayments.filter((p) => p.isMonetary)).toHaveLength(1);

    // Unified CSVs include Sistema SaaS, gross, fees, and net
    const subsCsv = buildUnifiedSubscriptionsCsv(allView.allSubscriptions);
    expect(subsCsv).toContain("Sistema SaaS");
    expect(subsCsv).toContain("Granja la Bendición");
    expect(subsCsv).toContain("Prueba vencida");

    const payCsv = buildUnifiedPaymentsCsv(allView.allPayments);
    expect(payCsv).toContain("Comisiones (GTQ)");
    expect(payCsv).toContain("236.50");
    expect(payCsv).not.toContain("subscription.create");
  });

  it("includes approved manual payment records in collected total with manual channel and zero fees", () => {
    const now = new Date("2027-01-01T00:31:15.000Z"); // 2026-12-31 18:31 GT
    const manualProof: FinancePaymentProofWithCustomer = {
      id: "proof-manual-1",
      user_id: "u-ana",
      bank_name: "Manual · Monetaria BI",
      amount_gtq: 100,
      transfer_date: "2026-12-31",
      reference_number: "MANUAL-20261231-ABC123",
      normalized_reference_hash: "hash-manual-1",
      ocr_confidence: "manual",
      ocr_summary: "Activación manual (30d)",
      receipt_number: "COL-202612-ABC123",
      status: "approved",
      reviewed_at: "2027-01-01T00:10:00.000Z", // 2026-12-31 18:10 GT!
      notes: "Pago en efectivo",
      created_at: "2027-01-01T00:10:00.000Z",
      updated_at: "2027-01-01T00:10:00.000Z",
      customer_name: "Ana Morales",
      customer_email: "ana@example.com",
      subscription_status: "active",
      subscription_plan: "founder",
    };

    const view = computeSaasHubView({
      subscribers: [makeSubscriberView({ user_id: "u-ana", customer_name: "Ana Morales" })],
      proofs: [manualProof],
      billingEvents: [],
      maintenanceContracts: [],
      externalApps: [],
      now,
    });

    expect(view.selectedMonth).toBe("2026-12");
    expect(view.kpis.collectedGrossGtq).toBe(100);
    expect(view.kpis.totalFeesGtq).toBe(0);
    expect(view.kpis.collectedNetGtq).toBe(100);
    expect(view.allPayments[0]?.channel).toBe("manual");
  });
});
