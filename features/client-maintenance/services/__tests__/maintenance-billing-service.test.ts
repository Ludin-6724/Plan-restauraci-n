import { describe, expect, it, vi } from "vitest";
import { parseRecurrenteWebhookPayload } from "@/features/finance-saas/services/recurrente-client";
import type { ClientMaintenanceContract } from "../../types";
import {
  deleteMaintenanceContractForOwner,
  isMaintenanceRoutedEvent,
  processMaintenanceWebhookEvent,
  type MaintenanceWebhookDeps,
} from "../maintenance-billing-service";

function makeContract(
  overrides: Partial<ClientMaintenanceContract> = {}
): ClientMaintenanceContract {
  return {
    id: "11111111-2222-3333-4444-555555555555",
    owner_user_id: "owner-uuid",
    app_id: null,
    external_tenant_id: "",
    client_name: "Clínica Demo",
    project_name: "Portal Citas",
    client_email: "admin@clinica.gt",
    client_phone: "",
    client_nit: "CF",
    amount: 250,
    billing_interval_days: 30,
    currency: "GTQ",
    status: "pending_activation",
    is_invoiced: true,
    next_due_date: "2026-12-28",
    trial_ends_at: null,
    current_receivable_id: "rec-initial",
    provider_subscription_id: "",
    provider_customer_id: "",
    allowed_return_origin: "https://clinica.vercel.app",
    last_payment_at: null,
    last_payment_amount: null,
    consecutive_failures: 0,
    notes: "",
    cancelled_at: null,
    created_at: "2026-12-28T16:00:00.000Z",
    updated_at: "2026-12-28T16:00:00.000Z",
    ...overrides,
  };
}

function makeDeps(
  overrides: Partial<MaintenanceWebhookDeps> = {}
): MaintenanceWebhookDeps {
  return {
    isProduction: () => true,
    allowTestWebhooks: () => false,
    now: () => new Date("2026-12-28T20:00:00.000Z"), // 2026-12-28 14:00 Guatemala
    ownerEmail: () => "owner@bosque.gt",
    findContractById: vi.fn(async () => makeContract()),
    findContractBySubscriptionId: vi.fn(async () => null),
    findContractByEmail: vi.fn(async () => null),
    claimEvent: vi.fn(async () => ({ action: "claimed" as const })),
    hasProcessedSuccessForIntent: vi.fn(async () => false),
    markProcessed: vi.fn(async () => undefined),
    markIgnored: vi.fn(async () => undefined),
    markFailed: vi.fn(async () => undefined),
    updateContract: vi.fn(async (_id, patch) =>
      makeContract(patch as Partial<ClientMaintenanceContract>)
    ),
    resolveHoldingAccountId: vi.fn(async () => ({
      holdingAccountId: "acc-recurrente",
      recurrenteInvoiceMode: "all_card_charges",
    })),
    getReceivable: vi.fn(async () => ({ id: "rec-initial", status: "pending" })),
    createReceivable: vi.fn(async () => ({ id: "rec-next-30d" })),
    collectReceivable: vi.fn(async () => ({
      transaction: { id: "tx-income-1" },
    })),
    recordFees: vi.fn(async () => ({
      alreadyRecorded: false,
      totalFees: 0,
      gatewayRecorded: false,
      felRecorded: false,
      currency: "GTQ",
      transactionIds: [],
    })),
    notifyPayment: vi.fn(async () => undefined),
    notifyFailed: vi.fn(async () => undefined),
    notifyCancelled: vi.fn(async () => undefined),
    ...overrides,
  };
}

describe("isMaintenanceRoutedEvent", () => {
  it("routes by metadata without hitting DB, skips SaaS events without hitting DB", async () => {
    const lookup = vi.fn(async () => null);

    const maint = parseRecurrenteWebhookPayload(
      {
        id: "e1",
        event_type: "payment_intent.succeeded",
        metadata: { purpose: "client_maintenance", contract_id: "c-1" },
      },
      "fb"
    );
    expect(await isMaintenanceRoutedEvent(maint, lookup)).toBe(true);
    expect(lookup).not.toHaveBeenCalled();

    const saas = parseRecurrenteWebhookPayload(
      {
        id: "e2",
        event_type: "payment_intent.succeeded",
        metadata: { colibri_user_id: "u-saas" },
        subscription_id: "sub_saas",
      },
      "fb"
    );
    expect(await isMaintenanceRoutedEvent(saas, lookup)).toBe(false);
    expect(lookup).not.toHaveBeenCalled();
  });

  it("falls back to subscription lookup for recurring renewals without metadata", async () => {
    const lookup = vi.fn(async () => makeContract());
    const renewal = parseRecurrenteWebhookPayload(
      {
        id: "e3",
        event_type: "subscription.payment_succeeded",
        subscription_id: "sub_maint_99",
      },
      "fb"
    );
    expect(await isMaintenanceRoutedEvent(renewal, lookup)).toBe(true);
    expect(lookup).toHaveBeenCalledWith("sub_maint_99");
  });
});

describe("processMaintenanceWebhookEvent", () => {
  it("records income, collects receivable, creates next +30d receivable, and updates contract", async () => {
    const deps = makeDeps();
    const event = parseRecurrenteWebhookPayload(
      {
        id: "evt_ok_1",
        event_type: "payment_intent.succeeded",
        live_mode: true,
        amount_in_cents: 25000,
        currency: "GTQ",
        tax_invoice_url: "https://fel.recurrente.com/doc/123",
        subscription: { id: "sub_rec_1" },
        customer: { id: "cus_rec_1", email: "admin@clinica.gt" },
        payment_intent: { id: "pi_100" },
        checkout: {
          metadata: {
            purpose: "client_maintenance",
            contract_id: "11111111-2222-3333-4444-555555555555",
          },
        },
      },
      "fb"
    );

    const res = await processMaintenanceWebhookEvent(event, deps);

    expect(res).toEqual({
      deduplicated: false,
      handled: true,
      contractId: "11111111-2222-3333-4444-555555555555",
      reason: "payment_recorded",
    });

    expect(deps.collectReceivable).toHaveBeenCalledWith(
      "owner-uuid",
      "rec-initial",
      expect.objectContaining({
        amount: 250,
        currency: "GTQ",
        tx_date: "2026-12-28",
        to_account_id: "acc-recurrente",
        is_invoiced: true,
        invoice_source: "development",
        invoice_reference: "https://fel.recurrente.com/doc/123",
        source: "RECURRING",
      })
    );

    expect(deps.createReceivable).toHaveBeenCalledWith(
      "owner-uuid",
      expect.objectContaining({
        category: "retainer",
        original_amount: 250,
        expected_date: "2027-01-27",
      })
    );

    expect(deps.updateContract).toHaveBeenCalledWith(
      "11111111-2222-3333-4444-555555555555",
      expect.objectContaining({
        status: "active",
        next_due_date: "2027-01-27",
        current_receivable_id: "rec-next-30d",
        provider_subscription_id: "sub_rec_1",
        provider_customer_id: "cus_rec_1",
        consecutive_failures: 0,
      })
    );

    expect(deps.markProcessed).toHaveBeenCalledWith(
      "evt_ok_1",
      expect.objectContaining({
        transactionId: "tx-income-1",
        receivableId: "rec-initial",
      })
    );
    expect(deps.notifyPayment).toHaveBeenCalledTimes(1);
  });

  it("deduplicates checkout.completed + payment_intent.succeeded sharing the same intent", async () => {
    const processedIntents = new Set<string>();
    const deps = makeDeps({
      hasProcessedSuccessForIntent: vi.fn(async (intentId) =>
        processedIntents.has(intentId)
      ),
      markProcessed: vi.fn(async () => {
        processedIntents.add("pi_shared_1");
      }),
    });

    const first = parseRecurrenteWebhookPayload(
      {
        id: "evt_checkout_1",
        event_type: "checkout.completed",
        live_mode: true,
        amount_in_cents: 25000,
        payment_intent: { id: "pi_shared_1" },
        metadata: {
          purpose: "client_maintenance",
          contract_id: "11111111-2222-3333-4444-555555555555",
        },
      },
      "fb1"
    );

    const second = parseRecurrenteWebhookPayload(
      {
        id: "evt_intent_2",
        event_type: "payment_intent.succeeded",
        live_mode: true,
        amount_in_cents: 25000,
        payment_intent: { id: "pi_shared_1" },
        metadata: {
          purpose: "client_maintenance",
          contract_id: "11111111-2222-3333-4444-555555555555",
        },
      },
      "fb2"
    );

    const r1 = await processMaintenanceWebhookEvent(first, deps);
    const r2 = await processMaintenanceWebhookEvent(second, deps);

    expect(r1.handled).toBe(true);
    expect(r2).toEqual({
      deduplicated: true,
      handled: false,
      contractId: "11111111-2222-3333-4444-555555555555",
      reason: "duplicate_intent",
    });
    expect(deps.collectReceivable).toHaveBeenCalledTimes(1);
    expect(deps.markIgnored).toHaveBeenCalledWith("evt_intent_2", {
      contractId: "11111111-2222-3333-4444-555555555555",
      reason: "duplicate_intent",
    });
  });

  it("atomically deduplicates concurrent legacy payment_intent.succeeded + unified intent.succeeded sharing legacy_id", async () => {
    const claimedIntents = new Set<string>();
    const deps = makeDeps({
      claimEvent: vi.fn(async (input) => {
        const key = `${input.kind}:${input.provider_intent_id}`;
        if (input.provider_intent_id && claimedIntents.has(key)) {
          return {
            action: "deduplicated" as const,
            existingStatus: "received" as const,
            reason: "duplicate_intent" as const,
          };
        }
        if (input.provider_intent_id) claimedIntents.add(key);
        return { action: "claimed" as const };
      }),
    });

    const legacyEvent = parseRecurrenteWebhookPayload(
      {
        id: "pa_9japccyf",
        event_type: "payment_intent.succeeded",
        live_mode: true,
        amount_in_cents: 25000,
        subscription: { id: "su_upgyaipb" },
        checkout: {
          latest_intent: { id: "in_7kbuthky" },
          metadata: {
            purpose: "client_maintenance",
            contract_id: "11111111-2222-3333-4444-555555555555",
          },
        },
        tax_invoice_url: "https://app.recurrente.com/f/9A1F350C-B780-42CC-9A00-04E227849FC9",
      },
      "svix_1"
    );

    const unifiedEvent = parseRecurrenteWebhookPayload(
      {
        id: "in_7kbuthky",
        legacy_id: "pa_9japccyf",
        event_type: "intent.succeeded",
        live_mode: true,
        amount_in_cents: 25000,
        subscription: { id: "su_upgyaipb" },
        checkout: {
          latest_intent: { id: "in_7kbuthky" },
          metadata: {
            purpose: "client_maintenance",
            contract_id: "11111111-2222-3333-4444-555555555555",
          },
        },
        tax_invoice_url: "https://app.recurrente.com/f/9A1F350C-B780-42CC-9A00-04E227849FC9",
      },
      "svix_2"
    );

    expect(legacyEvent.providerIntentId).toBe("pa_9japccyf");
    expect(unifiedEvent.providerIntentId).toBe("pa_9japccyf");

    const [r1, r2] = await Promise.all([
      processMaintenanceWebhookEvent(legacyEvent, deps),
      processMaintenanceWebhookEvent(unifiedEvent, deps),
    ]);

    expect(r1.handled).toBe(true);
    expect(r2).toEqual({
      deduplicated: true,
      handled: false,
      contractId: "11111111-2222-3333-4444-555555555555",
      reason: "duplicate_intent",
    });
    expect(deps.collectReceivable).toHaveBeenCalledTimes(1);
    expect(deps.createReceivable).toHaveBeenCalledTimes(1);
    expect(deps.notifyPayment).toHaveBeenCalledTimes(1);
  });

  it("atomically deduplicates dual payment_intent.failed + intent.failed so consecutive_failures increments once", async () => {
    const claimedIntents = new Set<string>();
    const deps = makeDeps({
      findContractById: vi.fn(async () =>
        makeContract({ status: "active", consecutive_failures: 0 })
      ),
      claimEvent: vi.fn(async (input) => {
        const key = `${input.kind}:${input.provider_intent_id}`;
        if (input.provider_intent_id && claimedIntents.has(key)) {
          return {
            action: "deduplicated" as const,
            existingStatus: "processed" as const,
            reason: "duplicate_intent" as const,
          };
        }
        if (input.provider_intent_id) claimedIntents.add(key);
        return { action: "claimed" as const };
      }),
    });

    const legacyFail = parseRecurrenteWebhookPayload(
      {
        id: "pa_fail_55",
        event_type: "payment_intent.failed",
        live_mode: true,
        amount_in_cents: 25000,
        metadata: {
          purpose: "client_maintenance",
          contract_id: "11111111-2222-3333-4444-555555555555",
        },
      },
      "svix_fail_1"
    );
    const unifiedFail = parseRecurrenteWebhookPayload(
      {
        id: "in_fail_55",
        legacy_id: "pa_fail_55",
        event_type: "intent.failed",
        live_mode: true,
        amount_in_cents: 25000,
        metadata: {
          purpose: "client_maintenance",
          contract_id: "11111111-2222-3333-4444-555555555555",
        },
      },
      "svix_fail_2"
    );

    const r1 = await processMaintenanceWebhookEvent(legacyFail, deps);
    const r2 = await processMaintenanceWebhookEvent(unifiedFail, deps);

    expect(r1.handled).toBe(true);
    expect(r2.deduplicated).toBe(true);
    expect(r2.reason).toBe("duplicate_intent");
    expect(deps.updateContract).toHaveBeenCalledTimes(1);
    expect(deps.notifyFailed).toHaveBeenCalledTimes(1);
  });

  it("marks event failed and rethrows on ledger error, then succeeds on retry", async () => {
    let failOnce = true;
    let eventStatus: "none" | "failed" | "processed" = "none";

    const deps = makeDeps({
      claimEvent: vi.fn(async () => {
        if (eventStatus === "none") return { action: "claimed" as const };
        if (eventStatus === "failed") return { action: "reprocess" as const };
        return { action: "deduplicated" as const, existingStatus: "processed" as const };
      }),
      collectReceivable: vi.fn(async () => {
        if (failOnce) {
          failOnce = false;
          throw new Error("DB transient timeout");
        }
        return { transaction: { id: "tx-retry-ok" } };
      }),
      markFailed: vi.fn(async () => {
        eventStatus = "failed";
      }),
      markProcessed: vi.fn(async () => {
        eventStatus = "processed";
      }),
    });

    const event = parseRecurrenteWebhookPayload(
      {
        id: "evt_retry_1",
        event_type: "payment_intent.succeeded",
        live_mode: true,
        amount_in_cents: 25000,
        payment_intent: { id: "pi_retry_1" },
        metadata: {
          purpose: "client_maintenance",
          contract_id: "11111111-2222-3333-4444-555555555555",
        },
      },
      "fb"
    );

    await expect(processMaintenanceWebhookEvent(event, deps)).rejects.toThrow(
      "DB transient timeout"
    );
    expect(deps.markFailed).toHaveBeenCalledWith("evt_retry_1", {
      contractId: "11111111-2222-3333-4444-555555555555",
      errorMessage: "DB transient timeout",
    });

    const retryRes = await processMaintenanceWebhookEvent(event, deps);
    expect(retryRes.handled).toBe(true);
    expect(retryRes.deduplicated).toBe(false);

    const thirdRes = await processMaintenanceWebhookEvent(event, deps);
    expect(thirdRes.deduplicated).toBe(true);
    expect(deps.collectReceivable).toHaveBeenCalledTimes(2); // 1 failed + 1 succeeded
  });

  it("handles payment_failed by marking past_due and alerting owner", async () => {
    const deps = makeDeps({
      findContractById: vi.fn(async () =>
        makeContract({ status: "active", consecutive_failures: 1 })
      ),
    });
    const event = parseRecurrenteWebhookPayload(
      {
        id: "evt_fail_1",
        event_type: "payment_intent.failed",
        live_mode: true,
        amount_in_cents: 25000,
        metadata: {
          purpose: "client_maintenance",
          contract_id: "11111111-2222-3333-4444-555555555555",
        },
      },
      "fb"
    );

    const res = await processMaintenanceWebhookEvent(event, deps);
    expect(res.handled).toBe(true);
    expect(res.reason).toBe("payment_failed_recorded");
    expect(deps.updateContract).toHaveBeenCalledWith(
      "11111111-2222-3333-4444-555555555555",
      expect.objectContaining({
        status: "past_due",
        consecutive_failures: 2,
      })
    );
    expect(deps.collectReceivable).not.toHaveBeenCalled();
    expect(deps.notifyFailed).toHaveBeenCalledTimes(1);
  });

  it("blocks sandbox events in production unless explicitly allowed", async () => {
    const deps = makeDeps({
      isProduction: () => true,
      allowTestWebhooks: () => false,
    });
    const sandboxEvent = parseRecurrenteWebhookPayload(
      {
        id: "evt_test_1",
        event_type: "payment_intent.succeeded",
        live_mode: false,
        amount_in_cents: 25000,
        metadata: {
          purpose: "client_maintenance",
          contract_id: "11111111-2222-3333-4444-555555555555",
        },
      },
      "fb"
    );

    const res = await processMaintenanceWebhookEvent(sandboxEvent, deps);
    expect(res.handled).toBe(false);
    expect(res.reason).toBe("test_event_in_production");
    expect(deps.claimEvent).not.toHaveBeenCalled();
  });

  it("flags underpaid payments while still recording the actual collected amount", async () => {
    const deps = makeDeps();
    const event = parseRecurrenteWebhookPayload(
      {
        id: "evt_under_1",
        event_type: "payment_intent.succeeded",
        live_mode: true,
        amount_in_cents: 20000, // Q200 vs Q250 contract
        payment_intent: { id: "pi_under_1" },
        metadata: {
          purpose: "client_maintenance",
          contract_id: "11111111-2222-3333-4444-555555555555",
        },
      },
      "fb"
    );

    const res = await processMaintenanceWebhookEvent(event, deps);
    expect(res.reason).toBe("payment_recorded_underpaid");
    expect(deps.collectReceivable).toHaveBeenCalledWith(
      "owner-uuid",
      "rec-initial",
      expect.objectContaining({ amount: 200 })
    );
    expect(deps.notifyPayment).toHaveBeenCalledWith(
      expect.objectContaining({ underpaidWarning: true, amount: 200 })
    );
  });
});

describe("deleteMaintenanceContractForOwner (guarded delete)", () => {
  it("blocks deleting an active or past_due contract", async () => {
    const deleteContractRow = vi.fn(async () => undefined);
    await expect(
      deleteMaintenanceContractForOwner(
        "owner-uuid",
        "11111111-2222-3333-4444-555555555555",
        { deletePendingReceivable: true },
        {
          findContractById: vi.fn(async () => makeContract({ status: "active" })),
          getReceivable: vi.fn(async () => null),
          deleteReceivable: vi.fn(async () => undefined),
          deleteContractRow,
        }
      )
    ).rejects.toThrow("Primero cancela este contrato");
    expect(deleteContractRow).not.toHaveBeenCalled();
  });

  it("deletes a cancelled contract and cleans up its uncollected pending receivable", async () => {
    const deleteReceivable = vi.fn(async () => undefined);
    const deleteContractRow = vi.fn(async () => undefined);

    const res = await deleteMaintenanceContractForOwner(
      "owner-uuid",
      "11111111-2222-3333-4444-555555555555",
      { deletePendingReceivable: true },
      {
        findContractById: vi.fn(async () =>
          makeContract({ status: "cancelled", current_receivable_id: "rec-samy" })
        ),
        getReceivable: vi.fn(async () => ({
          id: "rec-samy",
          status: "pending",
          received_amount: 0,
        })),
        deleteReceivable,
        deleteContractRow,
      }
    );

    expect(res).toEqual({
      deletedContractId: "11111111-2222-3333-4444-555555555555",
      deletedPendingReceivable: true,
    });
    expect(deleteReceivable).toHaveBeenCalledWith("owner-uuid", "rec-samy");
    expect(deleteContractRow).toHaveBeenCalledWith(
      "11111111-2222-3333-4444-555555555555"
    );
  });

  it("preserves already collected/partial receivables when deleting a cancelled contract", async () => {
    const deleteReceivable = vi.fn(async () => undefined);
    const deleteContractRow = vi.fn(async () => undefined);

    const res = await deleteMaintenanceContractForOwner(
      "owner-uuid",
      "11111111-2222-3333-4444-555555555555",
      { deletePendingReceivable: true },
      {
        findContractById: vi.fn(async () =>
          makeContract({ status: "cancelled", current_receivable_id: "rec-paid" })
        ),
        getReceivable: vi.fn(async () => ({
          id: "rec-paid",
          status: "collected",
          received_amount: 250,
        })),
        deleteReceivable,
        deleteContractRow,
      }
    );

    expect(res.deletedPendingReceivable).toBe(false);
    expect(deleteReceivable).not.toHaveBeenCalled();
    expect(deleteContractRow).toHaveBeenCalledTimes(1);
  });

  it("automatically deducts Recurrente gateway and FEL INFILE fees on payment_succeeded", async () => {
    const recordFees = vi.fn(async () => ({
      alreadyRecorded: false,
      totalFees: 13.5,
      gatewayRecorded: true,
      felRecorded: true,
      currency: "GTQ",
      transactionIds: ["tx-fee-gateway", "tx-fee-fel"],
    }));

    const deps = makeDeps({
      claimEvent: vi.fn(async () => ({
        action: "claimed" as const,
        eventRowId: "ev-row-uuid-1",
      })),
      recordFees,
    });

    const event = parseRecurrenteWebhookPayload(
      {
        id: "pa_fee_test_1",
        event_type: "payment_intent.succeeded",
        live_mode: true,
        amount_in_cents: 25000,
        currency: "GTQ",
        fee: 1325,
        tax_invoicing_fee: 25,
        receipt_number: "6661-9527",
        metadata: {
          purpose: "client_maintenance",
          contract_id: "11111111-2222-3333-4444-555555555555",
        },
      },
      "fb-fee-1"
    );

    const res = await processMaintenanceWebhookEvent(event, deps);
    expect(res.handled).toBe(true);
    expect(recordFees).toHaveBeenCalledTimes(1);
    expect(recordFees).toHaveBeenCalledWith({
      ownerUserId: "owner-uuid",
      eventId: "ev-row-uuid-1",
      gatewayFee: 13.25,
      felFee: 0.25,
      currency: "GTQ",
      txDate: "2026-12-28",
      holdingAccountId: "acc-recurrente",
      clientLabel: "Clínica Demo",
      receiptNumber: "6661-9527",
      source: "RECURRING",
    });
  });

  it("cleans up uncollected future renewal receivable when subscription_cancelled arrives", async () => {
    const deleteReceivable = vi.fn(async () => undefined);
    const deps = makeDeps({
      findContractById: vi.fn(async () =>
        makeContract({
          status: "active",
          current_receivable_id: "rec-next-cycle",
        })
      ),
      getReceivable: vi.fn(async () => ({
        id: "rec-next-cycle",
        status: "pending",
        received_amount: 0,
      })),
      deleteReceivable,
    });

    const cancelEvent = parseRecurrenteWebhookPayload(
      {
        id: "evt_cancel_1",
        event_type: "subscription.cancelled",
        live_mode: true,
        metadata: {
          purpose: "client_maintenance",
          contract_id: "11111111-2222-3333-4444-555555555555",
        },
      },
      "fb-cancel-1"
    );

    const res = await processMaintenanceWebhookEvent(cancelEvent, deps);
    expect(res.handled).toBe(true);
    expect(res.reason).toBe("subscription_cancelled");
    expect(deleteReceivable).toHaveBeenCalledWith("owner-uuid", "rec-next-cycle");
    expect(deps.updateContract).toHaveBeenCalledWith(
      "11111111-2222-3333-4444-555555555555",
      expect.objectContaining({
        status: "cancelled",
        current_receivable_id: null,
      })
    );
  });

  it("creates+collects current payment and schedules next +30d renewal when a trial tenant pays for the first time (current_receivable_id = null)", async () => {
    let createCall = 0;
    const deps = makeDeps({
      findContractById: vi.fn(async () =>
        makeContract({
          status: "trialing",
          current_receivable_id: null,
          last_payment_at: null,
        })
      ),
      createReceivable: vi.fn(async () => {
        createCall += 1;
        return { id: createCall === 1 ? "rec-paid-now" : "rec-next-month" };
      }),
    });

    const firstPay = parseRecurrenteWebhookPayload(
      {
        id: "evt_trial_first_pay",
        event_type: "payment_intent.succeeded",
        live_mode: true,
        amount_in_cents: 25000,
        currency: "GTQ",
        payment_intent: { id: "pi_trial_first" },
        metadata: {
          purpose: "client_maintenance",
          contract_id: "11111111-2222-3333-4444-555555555555",
        },
      },
      "fb-trial-1"
    );

    const res = await processMaintenanceWebhookEvent(firstPay, deps);
    expect(res.handled).toBe(true);
    expect(deps.createReceivable).toHaveBeenCalledTimes(2);
    expect(deps.collectReceivable).toHaveBeenCalledWith(
      "owner-uuid",
      "rec-paid-now",
      expect.objectContaining({ amount: 250 })
    );
    expect(deps.updateContract).toHaveBeenCalledWith(
      "11111111-2222-3333-4444-555555555555",
      expect.objectContaining({
        status: "active",
        current_receivable_id: "rec-next-month",
        next_due_date: "2027-01-27",
      })
    );
  });
});
