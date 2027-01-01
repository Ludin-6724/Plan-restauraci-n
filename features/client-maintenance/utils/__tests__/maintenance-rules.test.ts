import { describe, expect, it } from "vitest";
import { parseRecurrenteWebhookPayload } from "@/features/finance-saas/services/recurrente-client";
import type { ClientMaintenanceContract } from "../../types";
import {
  addDaysToYmd,
  computeMaintenanceSummary,
  computeNextDueDate,
  evaluatePaidAmount,
  isMaintenanceEvent,
  nextContractStatus,
  normalizeAllowedOrigin,
  validateReturnUrl,
} from "../maintenance-rules";

function makeContract(
  overrides: Partial<ClientMaintenanceContract> = {}
): ClientMaintenanceContract {
  return {
    id: "c-1",
    owner_user_id: "owner-1",
    app_id: null,
    external_tenant_id: "",
    client_name: "Cliente Demo",
    project_name: "App Demo",
    client_email: "cliente@demo.com",
    client_phone: "",
    client_nit: "CF",
    amount: 250,
    billing_interval_days: 30,
    currency: "GTQ",
    status: "active",
    is_invoiced: true,
    next_due_date: "2027-01-27",
    trial_ends_at: null,
    current_receivable_id: "rec-1",
    provider_subscription_id: "sub_123",
    provider_customer_id: "cus_123",
    allowed_return_origin: "https://cliente.vercel.app",
    last_payment_at: "2026-12-28T20:00:00.000Z",
    last_payment_amount: 250,
    consecutive_failures: 0,
    notes: "",
    cancelled_at: null,
    created_at: "2026-12-28T18:00:00.000Z",
    updated_at: "2026-12-28T20:00:00.000Z",
    ...overrides,
  };
}

describe("maintenance webhook payload parsing & routing", () => {
  it("parses maintenance metadata and checkoutId from Recurrente payloads", () => {
    const parsed = parseRecurrenteWebhookPayload(
      {
        id: "evt_maint_1",
        event_type: "payment_intent.succeeded",
        live_mode: true,
        amount_in_cents: 25000,
        currency: "GTQ",
        checkout: {
          id: "chk_abc",
          metadata: {
            purpose: "client_maintenance",
            contract_id: "11111111-2222-3333-4444-555555555555",
          },
        },
        subscription: { id: "sub_maint_1" },
        payment_intent: { id: "pi_maint_1" },
      },
      "fallback"
    );

    expect(parsed.metadataPurpose).toBe("client_maintenance");
    expect(parsed.maintenanceContractId).toBe(
      "11111111-2222-3333-4444-555555555555"
    );
    expect(parsed.checkoutId).toBe("chk_abc");
    expect(parsed.amountGtq).toBe(250);
    expect(parsed.providerIntentId).toBe("pi_maint_1");
    expect(isMaintenanceEvent(parsed, false)).toBe(true);
  });

  it("routes renewal events by subscription ID even when checkout metadata is absent", () => {
    const renewal = parseRecurrenteWebhookPayload(
      {
        id: "evt_renew_1",
        event_type: "subscription.payment_succeeded",
        subscription_id: "sub_maint_1",
        amount_in_cents: 25000,
      },
      "fallback"
    );

    expect(renewal.metadataPurpose).toBe("");
    expect(renewal.maintenanceContractId).toBeNull();
    expect(isMaintenanceEvent(renewal, true)).toBe(true);
    expect(isMaintenanceEvent(renewal, false)).toBe(false);
  });

  it("does NOT route Colibrí SaaS events into maintenance", () => {
    const saasEvent = parseRecurrenteWebhookPayload(
      {
        id: "evt_saas_1",
        event_type: "payment_intent.succeeded",
        amount_in_cents: 10000,
        metadata: { colibri_user_id: "user-saas-1" },
        subscription_id: "sub_saas_99",
      },
      "fallback"
    );
    const updateCardEvent = parseRecurrenteWebhookPayload(
      {
        id: "evt_setup_1",
        event_type: "setup_intent.succeeded",
        metadata: { purpose: "update_card", colibri_user_id: "user-saas-1" },
      },
      "fallback"
    );

    expect(isMaintenanceEvent(saasEvent, false)).toBe(false);
    expect(isMaintenanceEvent(updateCardEvent, false)).toBe(false);
  });
});

describe("computeNextDueDate & addDaysToYmd (30-day cycle)", () => {
  it("anchors first payment on payment date + 30 across year rollover", () => {
    expect(
      computeNextDueDate({
        isFirstPayment: true,
        paymentYmd: "2026-12-28",
        previousDueYmd: "2026-12-28",
        intervalDays: 30,
      })
    ).toBe("2027-01-27");
  });

  it("keeps renewal anchored to previous due date even when a retry pays late", () => {
    expect(
      computeNextDueDate({
        isFirstPayment: false,
        paymentYmd: "2027-01-31", // 4 days late
        previousDueYmd: "2027-01-27",
        intervalDays: 30,
      })
    ).toBe("2027-02-26");
  });

  it("advances from payment date if reactivated more than a full cycle late", () => {
    expect(
      computeNextDueDate({
        isFirstPayment: false,
        paymentYmd: "2027-03-10",
        previousDueYmd: "2027-01-27",
        intervalDays: 30,
      })
    ).toBe("2027-04-09");
  });

  it("handles leap year February 2028 accurately", () => {
    expect(addDaysToYmd("2028-02-01", 30)).toBe("2028-03-02");
    expect(addDaysToYmd("2027-02-01", 30)).toBe("2027-03-03");
  });
});

describe("evaluatePaidAmount & nextContractStatus", () => {
  it("evaluates exact, over, under, and unknown amounts", () => {
    expect(evaluatePaidAmount(250, 250)).toBe("exact");
    expect(evaluatePaidAmount(250.005, 250)).toBe("exact");
    expect(evaluatePaidAmount(300, 250)).toBe("over");
    expect(evaluatePaidAmount(200, 250)).toBe("under");
    expect(evaluatePaidAmount(null, 250)).toBe("unknown");
  });

  it("transitions statuses without flipping pending_activation on subscription_created", () => {
    expect(nextContractStatus("pending_activation", "subscription_created")).toBe(
      "pending_activation"
    );
    expect(nextContractStatus("pending_activation", "payment_succeeded")).toBe(
      "active"
    );
    expect(nextContractStatus("active", "payment_failed")).toBe("past_due");
    expect(nextContractStatus("past_due", "payment_succeeded")).toBe("active");
    expect(nextContractStatus("active", "subscription_cancelled")).toBe(
      "cancelled"
    );
  });
});

describe("return URL & allowed origin validation", () => {
  it("normalizes HTTPS origins and rejects paths, HTTP, and credentials", () => {
    expect(normalizeAllowedOrigin("https://App-Client.vercel.app")).toBe(
      "https://app-client.vercel.app"
    );
    expect(normalizeAllowedOrigin("https://app-client.vercel.app/")).toBe(
      "https://app-client.vercel.app"
    );
    expect(normalizeAllowedOrigin("https://app-client.vercel.app/pago")).toBeNull();
    expect(normalizeAllowedOrigin("http://app-client.vercel.app")).toBeNull();
    expect(normalizeAllowedOrigin("https://user:pass@app-client.vercel.app")).toBeNull();
    expect(
      normalizeAllowedOrigin("http://localhost:3001", { allowLocalHttp: true })
    ).toBe("http://localhost:3001");
  });

  it("validates checkout success/cancel URLs strictly against contract origin", () => {
    const ok = validateReturnUrl(
      "https://cliente.vercel.app/mantenimiento/exito?paid=1",
      "https://cliente.vercel.app"
    );
    expect(ok).toEqual({
      ok: true,
      url: "https://cliente.vercel.app/mantenimiento/exito?paid=1",
    });

    const wrongOrigin = validateReturnUrl(
      "https://evil.example.com/phish",
      "https://cliente.vercel.app"
    );
    expect(wrongOrigin.ok).toBe(false);

    const httpUrl = validateReturnUrl(
      "http://cliente.vercel.app/exito",
      "https://cliente.vercel.app"
    );
    expect(httpUrl.ok).toBe(false);
  });
});

describe("computeMaintenanceSummary", () => {
  it("computes counts, 30-day normalized recurring totals, real-time expired trials, and earliest due date", () => {
    const now = new Date("2026-12-31T23:00:00.000Z");
    const summary = computeMaintenanceSummary(
      [
        makeContract({ id: "c1", amount: 250, billing_interval_days: 30, currency: "GTQ", status: "active", next_due_date: "2027-01-27", client_name: "Cliente A" }),
        makeContract({ id: "c2", amount: 50, billing_interval_days: 30, currency: "USD", status: "active", next_due_date: "2027-01-15", client_name: "Cliente B" }),
        makeContract({ id: "c3", amount: 300, billing_interval_days: 30, currency: "GTQ", status: "past_due", next_due_date: "2027-01-05", client_name: "Cliente C" }),
        makeContract({ id: "c4", amount: 250, billing_interval_days: 30, currency: "GTQ", status: "cancelled", next_due_date: "2026-12-01", client_name: "Cliente D" }),
        makeContract({
          id: "c5",
          amount: 250,
          billing_interval_days: 30,
          currency: "GTQ",
          status: "trialing",
          trial_ends_at: "2026-12-29T22:57:34.000Z", // expired 2 days ago
          next_due_date: "2026-12-29",
          client_name: "Granja Ludin",
        }),
        makeContract({
          id: "c6",
          amount: 250,
          billing_interval_days: 30,
          currency: "GTQ",
          status: "trialing",
          trial_ends_at: "2027-01-10T00:00:00.000Z", // still active trial
          next_due_date: "2027-01-10",
          client_name: "Cliente Trial Vigente",
        }),
      ],
      now
    );

    expect(summary.totalContracts).toBe(6);
    expect(summary.activeCount).toBe(2);
    expect(summary.trialingCount).toBe(1);
    expect(summary.expiredTrialCount).toBe(1);
    expect(summary.pendingCount).toBe(1);
    expect(summary.pastDueCount).toBe(1);
    expect(summary.cancelledCount).toBe(1);
    expect(summary.recurring30dGtq).toBe(250);
    expect(summary.recurring30dUsd).toBe(50);
    expect(summary.nextDueDate).toBe("2026-12-29");
    expect(summary.nextDueClient).toBe("Granja Ludin");
  });
});
