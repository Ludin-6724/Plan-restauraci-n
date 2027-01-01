import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { getConfiguredOwnerEmail } from "@/lib/auth/owner";
import { resolveRecurrenteHoldingAccount } from "@/features/finance/engine/sat-tax-summary";
import {
  createFinanceReceivable,
  deleteFinanceReceivable,
  getFinanceReceivableById,
  getOrCreateRecurrenteHoldingAccount,
  getOrInitFinancePreferences,
  listFinanceAccounts,
  recordFinanceReceivableCollection,
} from "@/features/finance/services/finance-repository";
import {
  listRecordedFeeEventIdsForOwner,
  recordRecurrentePaymentFeesForOwner,
} from "@/features/finance/services/recurrente-fee-ledger";
import {
  cancelRecurrenteSubscriptionAtPeriodEnd,
  createRecurrenteMaintenanceCheckout,
  type ParsedRecurrenteWebhookEvent,
} from "@/features/finance-saas/services/recurrente-client";
import type {
  ClientMaintenanceContract,
  ClientMaintenanceCurrency,
  ClientMaintenanceEvent,
  ClientMaintenanceEventKind,
  ClientMaintenancePublicStatus,
  MaintenanceRecurrenteAccountSnapshot,
} from "../types";
import {
  computeNextDueDate,
  evaluatePaidAmount,
  isMaintenanceEvent,
  MAINTENANCE_WEBHOOK_PURPOSE,
  nextContractStatus,
  normalizeAllowedOrigin,
  normalizeSafeInvoiceUrl,
  todayInGuatemala,
  validateReturnUrl,
} from "../utils/maintenance-rules";
import {
  notifyOwnerMaintenanceCancelled,
  notifyOwnerMaintenanceFailed,
  notifyOwnerMaintenancePayment,
} from "./maintenance-notifications";
import {
  claimMaintenanceEvent,
  deleteMaintenanceContractRow,
  findMaintenanceContractByEmail,
  findMaintenanceContractById,
  findMaintenanceContractBySubscriptionId,
  findMaintenanceContractByToken,
  findMaintenanceEventById,
  generatePublicToken,
  hasProcessedSuccessForIntent,
  insertMaintenanceContract,
  listConfirmedMaintenanceEventsForContracts,
  listMaintenanceContractsByOwner,
  listMaintenanceEventsByContract,
  markMaintenanceEventFailed,
  markMaintenanceEventIgnored,
  markMaintenanceEventProcessed,
  updateMaintenanceContract,
} from "./maintenance-repository";

export interface MaintenanceWebhookResult {
  deduplicated: boolean;
  handled: boolean;
  contractId: string | null;
  reason?: string;
}

export interface MaintenanceWebhookDeps {
  isProduction: () => boolean;
  allowTestWebhooks: () => boolean;
  now: () => Date;
  ownerEmail: () => string | null;
  findContractById: typeof findMaintenanceContractById;
  findContractBySubscriptionId: typeof findMaintenanceContractBySubscriptionId;
  findContractByEmail: typeof findMaintenanceContractByEmail;
  claimEvent: typeof claimMaintenanceEvent;
  hasProcessedSuccessForIntent: typeof hasProcessedSuccessForIntent;
  markProcessed: typeof markMaintenanceEventProcessed;
  markIgnored: typeof markMaintenanceEventIgnored;
  markFailed: typeof markMaintenanceEventFailed;
  updateContract: typeof updateMaintenanceContract;
  resolveHoldingAccountId: (ownerUserId: string) => Promise<{
    holdingAccountId: string | null;
    recurrenteInvoiceMode: string;
  }>;
  getReceivable: (
    userId: string,
    receivableId: string
  ) => Promise<{ id: string; status: string; received_amount?: number } | null>;
  deleteReceivable?: (userId: string, receivableId: string) => Promise<unknown>;
  createReceivable: (
    userId: string,
    input: {
      client_name: string;
      project_title: string;
      category: "retainer";
      currency: string;
      original_amount: number;
      expected_date: string;
      reminder_days_before?: number[];
      is_invoiced?: boolean;
      invoice_source?: "development";
      notes?: string;
    }
  ) => Promise<{ id: string }>;
  collectReceivable: (
    userId: string,
    receivableId: string,
    input: {
      amount: number;
      currency: string;
      tx_date: string;
      to_account_id: string | null;
      notes: string;
      is_invoiced: boolean;
      invoice_source: "development" | "";
      invoice_reference: string;
      source: "RECURRING";
    }
  ) => Promise<{ transaction: { id: string } }>;
  recordFees?: typeof recordRecurrentePaymentFeesForOwner;
  notifyPayment: typeof notifyOwnerMaintenancePayment;
  notifyFailed: typeof notifyOwnerMaintenanceFailed;
  notifyCancelled: typeof notifyOwnerMaintenanceCancelled;
}

async function defaultResolveHoldingAccountId(ownerUserId: string): Promise<{
  holdingAccountId: string | null;
  recurrenteInvoiceMode: string;
}> {
  const [ownerPrefs, ownerAccounts] = await Promise.all([
    getOrInitFinancePreferences(ownerUserId),
    listFinanceAccounts(ownerUserId),
  ]);

  let targetHolding = resolveRecurrenteHoldingAccount(
    ownerAccounts,
    ownerPrefs.recurrente_holding_account_id
  );
  if (!targetHolding) {
    const ensured = await getOrCreateRecurrenteHoldingAccount(ownerUserId);
    targetHolding = ensured.account;
  }

  return {
    holdingAccountId: targetHolding?.id ?? null,
    recurrenteInvoiceMode: ownerPrefs.recurrente_invoice_mode ?? "all_card_charges",
  };
}

const defaultDeps: MaintenanceWebhookDeps = {
  isProduction: () =>
    process.env.VERCEL_ENV === "production" ||
    (process.env.NODE_ENV === "production" && !process.env.VERCEL_ENV),
  allowTestWebhooks: () =>
    (process.env.RECURRENTE_ALLOW_TEST_WEBHOOKS ?? "").trim().toLowerCase() ===
    "true",
  now: () => new Date(),
  ownerEmail: () => getConfiguredOwnerEmail(),
  findContractById: findMaintenanceContractById,
  findContractBySubscriptionId: findMaintenanceContractBySubscriptionId,
  findContractByEmail: findMaintenanceContractByEmail,
  claimEvent: claimMaintenanceEvent,
  hasProcessedSuccessForIntent,
  markProcessed: markMaintenanceEventProcessed,
  markIgnored: markMaintenanceEventIgnored,
  markFailed: markMaintenanceEventFailed,
  updateContract: updateMaintenanceContract,
  resolveHoldingAccountId: defaultResolveHoldingAccountId,
  getReceivable: getFinanceReceivableById,
  deleteReceivable: deleteFinanceReceivable,
  createReceivable: createFinanceReceivable,
  collectReceivable: recordFinanceReceivableCollection,
  recordFees: recordRecurrentePaymentFeesForOwner,
  notifyPayment: notifyOwnerMaintenancePayment,
  notifyFailed: notifyOwnerMaintenanceFailed,
  notifyCancelled: notifyOwnerMaintenanceCancelled,
};

function mapNormalizedKindToMaintenanceKind(
  kind: ParsedRecurrenteWebhookEvent["normalizedKind"]
): ClientMaintenanceEventKind {
  switch (kind) {
    case "payment_succeeded":
    case "payment_failed":
    case "subscription_created":
    case "subscription_cancelled":
      return kind;
    default:
      return "ignored";
  }
}

/**
 * Determines whether an incoming verified Recurrente webhook event should be
 * handled by the client-maintenance processor instead of the Colibrí SaaS flow.
 */
export async function isMaintenanceRoutedEvent(
  event: ParsedRecurrenteWebhookEvent,
  lookupBySubscriptionId: (
    subId: string
  ) => Promise<ClientMaintenanceContract | null> = findMaintenanceContractBySubscriptionId
): Promise<boolean> {
  if (
    event.metadataPurpose === MAINTENANCE_WEBHOOK_PURPOSE ||
    Boolean(event.maintenanceContractId)
  ) {
    return true;
  }
  // Fast path: events explicitly tagged for a Colibrí SaaS user are never maintenance
  if (event.userId || event.metadataPurpose === "update_card") {
    return false;
  }
  if (!event.providerSubscriptionId) {
    return false;
  }
  const matched = await lookupBySubscriptionId(event.providerSubscriptionId);
  return isMaintenanceEvent(event, Boolean(matched));
}

/**
 * Processes a verified Recurrente webhook event for a client maintenance contract.
 * Unlike the SaaS handler, ledger/receivable errors are NEVER swallowed:
 * any failure marks the event as `failed` and rethrows so the route returns HTTP 500
 * and Recurrente automatically retries delivery.
 */
export async function processMaintenanceWebhookEvent(
  event: ParsedRecurrenteWebhookEvent,
  overrides?: Partial<MaintenanceWebhookDeps>
): Promise<MaintenanceWebhookResult> {
  const deps: MaintenanceWebhookDeps = { ...defaultDeps, ...overrides };
  const kind = mapNormalizedKindToMaintenanceKind(event.normalizedKind);

  if (kind === "ignored") {
    return {
      deduplicated: false,
      handled: false,
      contractId: null,
      reason: "unsupported_event_type",
    };
  }

  // Block sandbox/test events in production unless explicitly enabled
  if (deps.isProduction() && !deps.allowTestWebhooks() && event.liveMode === false) {
    return {
      deduplicated: false,
      handled: false,
      contractId: null,
      reason: "test_event_in_production",
    };
  }

  // Resolve target contract: contract_id -> provider_subscription_id -> client_email
  let contract: ClientMaintenanceContract | null = null;
  if (event.maintenanceContractId) {
    contract = await deps.findContractById(event.maintenanceContractId);
  }
  if (!contract && event.providerSubscriptionId) {
    contract = await deps.findContractBySubscriptionId(
      event.providerSubscriptionId
    );
  }
  if (!contract && event.customerEmail) {
    contract = await deps.findContractByEmail(event.customerEmail);
  }

  const invoiceUrl = normalizeSafeInvoiceUrl(event.taxInvoiceUrl);
  const claim = await deps.claimEvent({
    contract_id: contract?.id ?? null,
    provider_event_id: event.eventId,
    provider_intent_id: event.providerIntentId,
    event_type: event.eventType,
    kind,
    amount: event.amountGtq,
    currency: event.currency || contract?.currency || "GTQ",
    invoice_url: invoiceUrl,
    payload: event.rawPayload,
  });

  if (claim.action === "deduplicated") {
    return {
      deduplicated: true,
      handled: false,
      contractId: contract?.id ?? null,
      reason: claim.reason ?? `already_${claim.existingStatus}`,
    };
  }

  if (!contract) {
    await deps.markIgnored(event.eventId, {
      contractId: null,
      reason: "contract_not_found",
    });
    return {
      deduplicated: false,
      handled: false,
      contractId: null,
      reason: "contract_not_found",
    };
  }

  const now = deps.now();
  const todayGt = todayInGuatemala(now);

  try {
    if (kind === "subscription_created") {
      await deps.updateContract(contract.id, {
        provider_subscription_id:
          event.providerSubscriptionId || contract.provider_subscription_id,
        provider_customer_id:
          event.providerCustomerId || contract.provider_customer_id,
      });
      await deps.markProcessed(event.eventId, {
        contractId: contract.id,
        invoiceUrl,
      });
      return {
        deduplicated: false,
        handled: true,
        contractId: contract.id,
        reason: "subscription_linked",
      };
    }

    if (kind === "payment_failed") {
      const nextFailures = contract.consecutive_failures + 1;
      await deps.updateContract(contract.id, {
        status: nextContractStatus(contract.status, "payment_failed"),
        consecutive_failures: nextFailures,
        provider_subscription_id:
          event.providerSubscriptionId || contract.provider_subscription_id,
        provider_customer_id:
          event.providerCustomerId || contract.provider_customer_id,
      });
      await deps.markProcessed(event.eventId, {
        contractId: contract.id,
        invoiceUrl,
      });

      await deps
        .notifyFailed({
          ownerId: contract.owner_user_id,
          ownerEmail: deps.ownerEmail(),
          clientName: contract.client_name,
          projectName: contract.project_name,
          amount: event.amountGtq ?? contract.amount,
          currency: event.currency || contract.currency,
          consecutiveFailures: nextFailures,
          eventId: event.eventId,
        })
        .catch(() => undefined);

      return {
        deduplicated: false,
        handled: true,
        contractId: contract.id,
        reason: "payment_failed_recorded",
      };
    }

    if (kind === "subscription_cancelled") {
      // Clean up any uncollected future renewal receivable so cancelled contracts
      // never inflate the owner's Finanzas -> Por cobrar totals.
      let clearedReceivable = false;
      if (contract.current_receivable_id && deps.deleteReceivable) {
        const rec = await deps
          .getReceivable(contract.owner_user_id, contract.current_receivable_id)
          .catch(() => null);
        if (rec && rec.status === "pending" && Number(rec.received_amount ?? 0) === 0) {
          await deps
            .deleteReceivable(contract.owner_user_id, rec.id)
            .catch(() => undefined);
          clearedReceivable = true;
        }
      }
      await deps.updateContract(contract.id, {
        status: nextContractStatus(contract.status, "subscription_cancelled"),
        cancelled_at: now.toISOString(),
        ...(clearedReceivable ? { current_receivable_id: null } : {}),
      });
      await deps.markProcessed(event.eventId, {
        contractId: contract.id,
        invoiceUrl,
      });

      await deps
        .notifyCancelled({
          ownerId: contract.owner_user_id,
          ownerEmail: deps.ownerEmail(),
          clientName: contract.client_name,
          projectName: contract.project_name,
          eventId: event.eventId,
        })
        .catch(() => undefined);

      return {
        deduplicated: false,
        handled: true,
        contractId: contract.id,
        reason: "subscription_cancelled",
      };
    }

    // kind === "payment_succeeded"
    if (
      event.providerIntentId &&
      (await deps.hasProcessedSuccessForIntent(
        event.providerIntentId,
        event.eventId
      ))
    ) {
      await deps.markIgnored(event.eventId, {
        contractId: contract.id,
        reason: "duplicate_intent",
      });
      return {
        deduplicated: true,
        handled: false,
        contractId: contract.id,
        reason: "duplicate_intent",
      };
    }

    const paidAmount =
      event.amountGtq !== null && event.amountGtq > 0
        ? event.amountGtq
        : contract.amount;
    const paidCurrency = (event.currency || contract.currency || "GTQ").toUpperCase();
    const amountEval = evaluatePaidAmount(event.amountGtq, contract.amount);
    const underpaidWarning = amountEval === "under";

    const { holdingAccountId, recurrenteInvoiceMode } =
      await deps.resolveHoldingAccountId(contract.owner_user_id);

    const isInvoiced = contract.is_invoiced
      ? recurrenteInvoiceMode === "only_with_fel"
        ? Boolean(invoiceUrl)
        : true
      : false;

    const noteParts = [
      `Cobro mantenimiento (Recurrente) · ${contract.project_name} · Evento ${event.eventId}`,
    ];
    if (underpaidWarning) {
      noteParts.push(
        `[Aviso: monto recibido ${paidAmount} menor al contrato ${contract.amount}]`
      );
    }
    const notes = noteParts.join(" ");

    // 1) Ensure current receivable exists and is collectable
    let targetReceivableId = contract.current_receivable_id;
    const currentRec = targetReceivableId
      ? await deps.getReceivable(contract.owner_user_id, targetReceivableId)
      : null;

    if (
      !currentRec ||
      currentRec.status === "collected" ||
      currentRec.status === "cancelled"
    ) {
      const created = await deps.createReceivable(contract.owner_user_id, {
        client_name: contract.client_name.slice(0, 120),
        project_title: `Mantenimiento · ${contract.project_name}`.slice(0, 160),
        category: "retainer",
        currency: paidCurrency,
        original_amount: paidAmount,
        expected_date: todayGt,
        is_invoiced: isInvoiced,
        invoice_source: "development",
        notes,
      });
      targetReceivableId = created.id;
    }

    // 2) Record gross SAT-invoiced income transaction linked to the receivable + Cuenta Recurrente
    const collected = await deps.collectReceivable(
      contract.owner_user_id,
      targetReceivableId!,
      {
        amount: paidAmount,
        currency: paidCurrency,
        tx_date: todayGt,
        to_account_id: holdingAccountId,
        notes,
        is_invoiced: isInvoiced,
        invoice_source: isInvoiced ? "development" : "",
        invoice_reference: invoiceUrl,
        source: "RECURRING",
      }
    );

    // 2b) Automatically deduct Recurrente gateway & INFILE FEL fees from Cuenta Recurrente
    //     so the holding balance reflects the exact net withdrawable cash while preserving
    //     the gross SAT income above for 5% Pequeño Contribuyente reporting.
    const hasFees =
      (event.gatewayFeeGtq !== null && event.gatewayFeeGtq > 0) ||
      (event.felFeeGtq !== null && event.felFeeGtq > 0);
    if (hasFees && deps.recordFees) {
      await deps.recordFees({
        ownerUserId: contract.owner_user_id,
        eventId: claim.eventRowId || event.eventId,
        gatewayFee: event.gatewayFeeGtq,
        felFee: event.felFeeGtq,
        currency: paidCurrency,
        txDate: todayGt,
        holdingAccountId,
        clientLabel: contract.client_name,
        receiptNumber: event.receiptNumber,
        source: "RECURRING",
      });
    }

    // 3) Schedule the next cycle's receivable (+intervalDays)
    const nextDueDate = computeNextDueDate({
      isFirstPayment: !contract.last_payment_at,
      paymentYmd: todayGt,
      previousDueYmd: contract.next_due_date,
      intervalDays: contract.billing_interval_days,
    });

    const nextRec = await deps.createReceivable(contract.owner_user_id, {
      client_name: contract.client_name.slice(0, 120),
      project_title: `Mantenimiento · ${contract.project_name}`.slice(0, 160),
      category: "retainer",
      currency: contract.currency,
      original_amount: contract.amount,
      expected_date: nextDueDate,
      reminder_days_before: [2, 0],
      is_invoiced: contract.is_invoiced,
      invoice_source: "development",
      notes: `Próximo cobro automático cada ${contract.billing_interval_days} días · ${contract.project_name}`,
    });

    // 4) Update contract state
    await deps.updateContract(contract.id, {
      status: nextContractStatus(contract.status, "payment_succeeded"),
      next_due_date: nextDueDate,
      current_receivable_id: nextRec.id,
      last_payment_at: now.toISOString(),
      last_payment_amount: paidAmount,
      consecutive_failures: 0,
      provider_subscription_id:
        event.providerSubscriptionId || contract.provider_subscription_id,
      provider_customer_id:
        event.providerCustomerId || contract.provider_customer_id,
    });

    // 5) Mark event processed (unique partial index on provider_intent_id protects against race)
    await deps.markProcessed(event.eventId, {
      contractId: contract.id,
      transactionId: collected.transaction.id,
      receivableId: targetReceivableId,
      invoiceUrl,
      note: underpaidWarning ? "underpaid_warning" : "",
    });

    // 6) Non-fatal owner notification
    await deps
      .notifyPayment({
        ownerId: contract.owner_user_id,
        ownerEmail: deps.ownerEmail(),
        clientName: contract.client_name,
        projectName: contract.project_name,
        amount: paidAmount,
        currency: paidCurrency,
        nextDueDate,
        eventId: event.eventId,
        underpaidWarning,
      })
      .catch(() => undefined);

    return {
      deduplicated: false,
      handled: true,
      contractId: contract.id,
      reason: underpaidWarning ? "payment_recorded_underpaid" : "payment_recorded",
    };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unknown maintenance webhook error";
    await deps
      .markFailed(event.eventId, {
        contractId: contract.id,
        errorMessage: message,
      })
      .catch(() => undefined);
    throw err;
  }
}

export async function createMaintenanceContractForOwner(
  ownerUserId: string,
  input: {
    client_name: string;
    project_name: string;
    client_email?: string;
    client_phone?: string;
    client_nit?: string;
    amount: number;
    billing_interval_days: number;
    currency: ClientMaintenanceCurrency;
    is_invoiced: boolean;
    next_due_date?: string;
    allowed_return_origin: string;
    notes?: string;
  }
): Promise<{
  contract: ClientMaintenanceContract;
  plainToken: string;
}> {
  const allowLocalHttp = process.env.NODE_ENV !== "production";
  const normalizedOrigin = normalizeAllowedOrigin(input.allowed_return_origin, {
    allowLocalHttp,
  });
  if (!normalizedOrigin) {
    throw new Error(
      "El origen permitido del cliente debe ser una URL HTTPS válida (ej. https://app-cliente.vercel.app)."
    );
  }

  const nextDue = input.next_due_date || todayInGuatemala();
  const { plainToken, tokenHash } = generatePublicToken();

  // Create the initial receivable so it immediately appears in Finanzas -> Cobrar
  const initialReceivable = await createFinanceReceivable(ownerUserId, {
    client_name: input.client_name.trim().slice(0, 120),
    project_title: `Mantenimiento · ${input.project_name.trim()}`.slice(0, 160),
    category: "retainer",
    currency: input.currency,
    original_amount: input.amount,
    expected_date: nextDue,
    reminder_days_before: [2, 0],
    is_invoiced: input.is_invoiced,
    invoice_source: "development",
    notes:
      input.notes?.trim() ||
      `Mantenimiento recurrente cada ${input.billing_interval_days} días · ${input.project_name.trim()}`,
  });

  const contract = await insertMaintenanceContract({
    owner_user_id: ownerUserId,
    client_name: input.client_name.trim(),
    project_name: input.project_name.trim(),
    client_email: (input.client_email ?? "").trim().toLowerCase(),
    client_phone: (input.client_phone ?? "").trim(),
    client_nit: (input.client_nit ?? "").trim().toUpperCase() || "CF",
    amount: Math.round(input.amount * 100) / 100,
    billing_interval_days: Math.round(input.billing_interval_days),
    currency: input.currency,
    is_invoiced: input.is_invoiced,
    next_due_date: nextDue,
    current_receivable_id: initialReceivable.id,
    allowed_return_origin: normalizedOrigin,
    public_token_hash: tokenHash,
    notes: (input.notes ?? "").trim(),
  });

  return { contract, plainToken };
}

export async function updateMaintenanceContractForOwner(
  ownerUserId: string,
  contractId: string,
  input: {
    action?: "update" | "cancel";
    client_name?: string;
    project_name?: string;
    client_email?: string;
    client_phone?: string;
    client_nit?: string;
    amount?: number;
    billing_interval_days?: number;
    currency?: ClientMaintenanceCurrency;
    is_invoiced?: boolean;
    next_due_date?: string;
    allowed_return_origin?: string;
    notes?: string;
  }
): Promise<{
  contract: ClientMaintenanceContract;
  recurrenteCancelMode?: "period_end" | "immediate" | "none";
}> {
  const existing = await findMaintenanceContractById(contractId);
  if (!existing || existing.owner_user_id !== ownerUserId) {
    throw new Error("No se encontró el contrato de mantenimiento.");
  }

  if (input.action === "cancel") {
    let recurrenteCancelMode: "period_end" | "immediate" | "none" = "none";
    if (existing.provider_subscription_id) {
      const res = await cancelRecurrenteSubscriptionAtPeriodEnd(
        existing.provider_subscription_id
      );
      recurrenteCancelMode = res.mode;
    }
    let clearedReceivable = false;
    if (existing.current_receivable_id) {
      const rec = await getFinanceReceivableById(
        ownerUserId,
        existing.current_receivable_id
      ).catch(() => null);
      if (rec && rec.status === "pending" && Number(rec.received_amount ?? 0) === 0) {
        await deleteFinanceReceivable(ownerUserId, rec.id).catch(() => undefined);
        clearedReceivable = true;
      }
    }
    const updated = await updateMaintenanceContract(contractId, {
      status: "cancelled",
      cancelled_at: new Date().toISOString(),
      ...(clearedReceivable ? { current_receivable_id: null } : {}),
    });
    return { contract: updated, recurrenteCancelMode };
  }

  const patch: Parameters<typeof updateMaintenanceContract>[1] = {};
  if (input.client_name !== undefined) patch.client_name = input.client_name.trim();
  if (input.project_name !== undefined) patch.project_name = input.project_name.trim();
  if (input.client_email !== undefined) {
    patch.client_email = input.client_email.trim().toLowerCase();
  }
  if (input.client_phone !== undefined) {
    patch.client_phone = input.client_phone.trim();
  }
  if (input.client_nit !== undefined) {
    patch.client_nit = input.client_nit.trim().toUpperCase() || "CF";
  }
  if (input.amount !== undefined) {
    patch.amount = Math.round(input.amount * 100) / 100;
  }
  if (input.billing_interval_days !== undefined) {
    patch.billing_interval_days = Math.round(input.billing_interval_days);
  }
  if (input.currency !== undefined) patch.currency = input.currency;
  if (input.is_invoiced !== undefined) patch.is_invoiced = input.is_invoiced;
  if (input.next_due_date !== undefined) patch.next_due_date = input.next_due_date;
  if (input.notes !== undefined) patch.notes = input.notes.trim();
  if (input.allowed_return_origin !== undefined) {
    const normalized = normalizeAllowedOrigin(input.allowed_return_origin, {
      allowLocalHttp: process.env.NODE_ENV !== "production",
    });
    if (!normalized) {
      throw new Error(
        "El origen permitido del cliente debe ser una URL HTTPS válida."
      );
    }
    patch.allowed_return_origin = normalized;
  }

  const updated = await updateMaintenanceContract(contractId, patch);
  return { contract: updated };
}

export async function rotateMaintenanceContractTokenForOwner(
  ownerUserId: string,
  contractId: string
): Promise<{
  contract: ClientMaintenanceContract;
  plainToken: string;
}> {
  const existing = await findMaintenanceContractById(contractId);
  if (!existing || existing.owner_user_id !== ownerUserId) {
    throw new Error("No se encontró el contrato de mantenimiento.");
  }

  const { plainToken, tokenHash } = generatePublicToken();
  const updated = await updateMaintenanceContract(contractId, {
    public_token_hash: tokenHash,
  });
  return { contract: updated, plainToken };
}

export interface DeleteMaintenanceContractDeps {
  findContractById: typeof findMaintenanceContractById;
  getReceivable: (
    userId: string,
    receivableId: string
  ) => Promise<{ id: string; status: string; received_amount: number } | null>;
  deleteReceivable: (userId: string, receivableId: string) => Promise<unknown>;
  deleteContractRow: typeof deleteMaintenanceContractRow;
}

const defaultDeleteDeps: DeleteMaintenanceContractDeps = {
  findContractById: findMaintenanceContractById,
  getReceivable: getFinanceReceivableById,
  deleteReceivable: deleteFinanceReceivable,
  deleteContractRow: deleteMaintenanceContractRow,
};

/**
 * Guarded deletion for a cancelled or unpaid pending contract.
 * Blocks deleting active/past_due contracts so live Recurrente billing is never orphaned.
 * Optionally removes its uncollected initial receivable (status=pending, received_amount=0).
 */
export async function deleteMaintenanceContractForOwner(
  ownerUserId: string,
  contractId: string,
  options?: { deletePendingReceivable?: boolean },
  overrides?: Partial<DeleteMaintenanceContractDeps>
): Promise<{
  deletedContractId: string;
  deletedPendingReceivable: boolean;
}> {
  const deps: DeleteMaintenanceContractDeps = {
    ...defaultDeleteDeps,
    ...overrides,
  };
  const existing = await deps.findContractById(contractId);
  if (!existing || existing.owner_user_id !== ownerUserId) {
    throw new Error("No se encontró el contrato de mantenimiento.");
  }

  if (existing.status === "active" || existing.status === "past_due") {
    throw new Error(
      "Primero cancela este contrato antes de eliminarlo para detener los cobros en Recurrente."
    );
  }
  if (existing.status === "trialing" && existing.provider_subscription_id) {
    throw new Error(
      "Este contrato tiene una suscripción vinculada en Recurrente. Cancélalo primero."
    );
  }
  if (
    existing.status === "pending_activation" &&
    existing.last_payment_at !== null
  ) {
    throw new Error(
      "Este contrato ya registró pagos. Cancélalo primero antes de eliminarlo."
    );
  }

  let deletedPendingReceivable = false;
  const shouldDeleteRec = options?.deletePendingReceivable ?? true;
  if (shouldDeleteRec && existing.current_receivable_id) {
    const rec = await deps.getReceivable(
      ownerUserId,
      existing.current_receivable_id
    );
    if (rec && rec.status === "pending" && Number(rec.received_amount ?? 0) === 0) {
      await deps.deleteReceivable(ownerUserId, rec.id);
      deletedPendingReceivable = true;
    }
  }

  await deps.deleteContractRow(existing.id);
  return {
    deletedContractId: existing.id,
    deletedPendingReceivable,
  };
}

export async function getPublicMaintenanceStatusByToken(
  rawToken: string
): Promise<ClientMaintenancePublicStatus | null> {
  const contract = await findMaintenanceContractByToken(rawToken);
  if (!contract) return null;
  return {
    client_name: contract.client_name,
    project_name: contract.project_name,
    status: contract.status,
    amount: contract.amount,
    billing_interval_days: contract.billing_interval_days,
    currency: contract.currency,
    next_due_date: contract.next_due_date,
    last_payment_at: contract.last_payment_at,
  };
}

export async function createPublicMaintenanceCheckoutByToken(
  rawToken: string,
  params: {
    successUrl: string;
    cancelUrl: string;
  }
): Promise<
  | { ok: true; checkoutUrl: string; checkoutId: string }
  | { ok: false; status: number; error: string }
> {
  const contract = await findMaintenanceContractByToken(rawToken);
  if (!contract) {
    return { ok: false, status: 401, error: "Unauthorized." };
  }

  if (contract.status === "active") {
    return {
      ok: false,
      status: 409,
      error: "La suscripción de mantenimiento ya está activa.",
    };
  }
  if (contract.status === "cancelled") {
    return {
      ok: false,
      status: 409,
      error: "Este contrato de mantenimiento está cancelado.",
    };
  }

  const allowLocalHttp = process.env.NODE_ENV !== "production";
  const validSuccess = validateReturnUrl(
    params.successUrl,
    contract.allowed_return_origin,
    { allowLocalHttp }
  );
  if (!validSuccess.ok) {
    return { ok: false, status: 400, error: validSuccess.reason };
  }
  const validCancel = validateReturnUrl(
    params.cancelUrl,
    contract.allowed_return_origin,
    { allowLocalHttp }
  );
  if (!validCancel.ok) {
    return { ok: false, status: 400, error: validCancel.reason };
  }

  const checkout = await createRecurrenteMaintenanceCheckout({
    contractId: contract.id,
    clientName: contract.client_name,
    clientEmail: contract.client_email,
    projectName: contract.project_name,
    amount: contract.amount,
    currency: contract.currency,
    intervalDays: contract.billing_interval_days,
    successUrl: validSuccess.url,
    cancelUrl: validCancel.url,
  });

  return {
    ok: true,
    checkoutUrl: checkout.checkoutUrl,
    checkoutId: checkout.checkoutId,
  };
}

export { listRecordedFeeEventIdsForOwner };

export async function enrichMaintenanceContractsForOwner(
  ownerUserId: string,
  contracts: ClientMaintenanceContract[]
): Promise<{
  contracts: ClientMaintenanceContract[];
  recurrenteAccount: MaintenanceRecurrenteAccountSnapshot | null;
}> {
  const contractIds = contracts.map((c) => c.id);
  const receivableIds = Array.from(
    new Set(
      contracts
        .map((c) => c.current_receivable_id)
        .filter((id): id is string => Boolean(id))
    )
  );
  const admin = createAdminClient();

  const [events, feeEventIds, ownerPrefs, ownerAccounts, receivablesRes] =
    await Promise.all([
      listConfirmedMaintenanceEventsForContracts(contractIds, 200),
      listRecordedFeeEventIdsForOwner(ownerUserId),
      getOrInitFinancePreferences(ownerUserId),
      listFinanceAccounts(ownerUserId),
      receivableIds.length > 0
        ? admin
            .from("finance_receivables")
            .select("id, status")
            .eq("user_id", ownerUserId)
            .in("id", receivableIds)
        : Promise.resolve({ data: [] as Array<{ id: string; status: string }> }),
    ]);

  const holdingAcc = resolveRecurrenteHoldingAccount(
    ownerAccounts,
    ownerPrefs.recurrente_holding_account_id
  );
  const recurrenteAccount: MaintenanceRecurrenteAccountSnapshot | null = holdingAcc
    ? {
        id: holdingAcc.id,
        name: holdingAcc.name,
        current_balance: Number(holdingAcc.current_balance ?? 0),
        currency: holdingAcc.currency || "GTQ",
      }
    : null;

  const receivableStatusById = new Map<string, string>();
  for (const r of (receivablesRes.data ?? []) as Array<{ id?: string; status?: string }>) {
    if (r.id && r.status) receivableStatusById.set(String(r.id), String(r.status));
  }

  // Latest confirmed event per contract (events are ordered created_at DESC)
  const latestEventByContract = new Map<string, ClientMaintenanceEvent>();
  for (const ev of events) {
    if (ev.contract_id && !latestEventByContract.has(ev.contract_id)) {
      latestEventByContract.set(ev.contract_id, ev);
    }
  }

  const enriched = contracts.map((c) => {
    const latest = latestEventByContract.get(c.id) ?? null;
    const gross = latest?.amount ?? c.last_payment_amount ?? c.amount;
    const totalFees = latest?.total_fees ?? null;
    const net =
      totalFees !== null
        ? Math.round(Math.max(0, gross - totalFees) * 100) / 100
        : gross;

    return {
      ...c,
      current_receivable_status: c.current_receivable_id
        ? (receivableStatusById.get(c.current_receivable_id) ?? null)
        : null,
      latest_payment: latest
        ? {
            event_id: latest.id,
            paid_at: latest.processed_at || latest.created_at,
            gross_amount: gross,
            currency: latest.currency || c.currency,
            gateway_fee: latest.gateway_fee ?? null,
            fel_fee: latest.fel_fee ?? null,
            total_fees: totalFees,
            net_amount: net,
            invoice_url: latest.invoice_url || "",
            receipt_number: latest.receipt_number || "",
            card_label: latest.card_label || "",
            transaction_id: latest.transaction_id,
            receivable_id: latest.receivable_id,
            fee_recorded: feeEventIds.has(latest.id),
          }
        : null,
    };
  });

  return { contracts: enriched, recurrenteAccount };
}

export async function listEnrichedMaintenanceEventsForOwner(
  ownerUserId: string,
  contractId: string,
  limit = 50
): Promise<ClientMaintenanceEvent[]> {
  const [events, feeEventIds] = await Promise.all([
    listMaintenanceEventsByContract(contractId, limit),
    listRecordedFeeEventIdsForOwner(ownerUserId),
  ]);
  return events.map((ev) => ({
    ...ev,
    fee_recorded: feeEventIds.has(ev.id),
  }));
}

/**
 * Idempotently records Recurrente gateway + INFILE FEL fees from a confirmed maintenance
 * payment as an `impuestos_comisiones` expense against `Cuenta Recurrente` (leaving the
 * gross SAT-invoiced income intact for Guatemala 5% Pequeño Contribuyente reporting).
 */
export async function recordMaintenanceEventFeesForOwner(
  ownerUserId: string,
  contractId: string,
  eventId: string
): Promise<{
  alreadyRecorded: boolean;
  totalFees: number;
  currency: string;
  transactionId: string | null;
}> {
  const contract = await findMaintenanceContractById(contractId);
  if (!contract || contract.owner_user_id !== ownerUserId) {
    throw new Error("No se encontró el contrato de mantenimiento.");
  }

  const event = await findMaintenanceEventById(eventId);
  if (
    !event ||
    event.contract_id !== contract.id ||
    event.kind !== "payment_succeeded" ||
    event.status !== "processed"
  ) {
    throw new Error("No se encontró un cobro confirmado válido para registrar comisiones.");
  }

  const totalFees = event.total_fees ?? 0;
  if (totalFees <= 0) {
    throw new Error("Este cobro no reporta comisiones de Recurrente ni FEL INFILE.");
  }

  const { holdingAccountId } = await defaultResolveHoldingAccountId(ownerUserId);
  const txDate =
    (event.processed_at || event.created_at || "").slice(0, 10) || todayInGuatemala();

  const feeRes = await recordRecurrentePaymentFeesForOwner({
    ownerUserId,
    eventId: event.id,
    gatewayFee: event.gateway_fee ?? null,
    felFee: event.fel_fee ?? null,
    currency: event.currency || contract.currency || "GTQ",
    txDate,
    holdingAccountId,
    clientLabel: contract.client_name,
    receiptNumber: event.receipt_number,
    source: "MANUAL",
  });

  return {
    alreadyRecorded: feeRes.alreadyRecorded,
    totalFees: feeRes.totalFees,
    currency: feeRes.currency,
    transactionId: feeRes.transactionIds[0] ?? null,
  };
}

export {
  findMaintenanceContractById,
  listMaintenanceContractsByOwner,
  listMaintenanceEventsByContract,
};
