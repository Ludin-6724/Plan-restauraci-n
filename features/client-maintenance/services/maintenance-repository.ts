import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import type {
  ClientMaintenanceContract,
  ClientMaintenanceContractRow,
  ClientMaintenanceCurrency,
  ClientMaintenanceEvent,
  ClientMaintenanceEventKind,
  ClientMaintenanceEventStatus,
  ClientMaintenanceStatus,
} from "../types";

const STALE_RECEIVED_MS = 5 * 60 * 1000; // 5 minutes

export function generatePublicToken(): { plainToken: string; tokenHash: string } {
  const plainToken = `bm_${randomBytes(32).toString("base64url")}`;
  const tokenHash = hashPublicToken(plainToken);
  return { plainToken, tokenHash };
}

export function hashPublicToken(rawToken: string): string {
  return createHash("sha256").update(rawToken.trim()).digest("hex");
}

function mapContractRow(row: Record<string, unknown>): ClientMaintenanceContractRow {
  const rawCurrency = String(row.currency ?? "GTQ").toUpperCase();
  const currency: ClientMaintenanceCurrency = rawCurrency === "USD" ? "USD" : "GTQ";
  const rawStatus = String(row.status ?? "pending_activation");
  const status: ClientMaintenanceStatus =
    rawStatus === "trialing" ||
    rawStatus === "active" ||
    rawStatus === "past_due" ||
    rawStatus === "cancelled"
      ? rawStatus
      : "pending_activation";

  return {
    id: String(row.id),
    owner_user_id: String(row.owner_user_id),
    app_id: typeof row.app_id === "string" ? row.app_id : null,
    external_tenant_id: String(row.external_tenant_id ?? ""),
    client_name: String(row.client_name ?? ""),
    project_name: String(row.project_name ?? ""),
    client_email: String(row.client_email ?? ""),
    client_phone: String(row.client_phone ?? ""),
    client_nit: String(row.client_nit ?? "CF") || "CF",
    amount: Number(row.amount ?? 250),
    billing_interval_days: Number(row.billing_interval_days ?? 30),
    currency,
    status,
    is_invoiced: Boolean(row.is_invoiced ?? true),
    next_due_date: String(row.next_due_date ?? ""),
    trial_ends_at:
      typeof row.trial_ends_at === "string" ? row.trial_ends_at : null,
    current_receivable_id:
      typeof row.current_receivable_id === "string"
        ? row.current_receivable_id
        : null,
    provider_subscription_id: String(row.provider_subscription_id ?? ""),
    provider_customer_id: String(row.provider_customer_id ?? ""),
    allowed_return_origin: String(row.allowed_return_origin ?? ""),
    public_token_hash: String(row.public_token_hash ?? ""),
    last_payment_at:
      typeof row.last_payment_at === "string" ? row.last_payment_at : null,
    last_payment_amount:
      row.last_payment_amount !== null && row.last_payment_amount !== undefined
        ? Number(row.last_payment_amount)
        : null,
    consecutive_failures: Number(row.consecutive_failures ?? 0),
    notes: String(row.notes ?? ""),
    cancelled_at:
      typeof row.cancelled_at === "string" ? row.cancelled_at : null,
    created_at: String(row.created_at ?? ""),
    updated_at: String(row.updated_at ?? ""),
  };
}

export function stripContractSecrets(
  row: ClientMaintenanceContractRow
): ClientMaintenanceContract {
  const { public_token_hash: _hash, ...pub } = row;
  void _hash;
  return pub;
}

function mapEventRow(row: Record<string, unknown>): ClientMaintenanceEvent {
  const rawKind = String(row.kind ?? "ignored");
  const kind: ClientMaintenanceEventKind =
    rawKind === "payment_succeeded" ||
    rawKind === "payment_failed" ||
    rawKind === "subscription_created" ||
    rawKind === "subscription_cancelled"
      ? rawKind
      : "ignored";

  const rawStatus = String(row.status ?? "received");
  const status: ClientMaintenanceEventStatus =
    rawStatus === "processed" ||
    rawStatus === "ignored" ||
    rawStatus === "failed"
      ? rawStatus
      : "received";

  return {
    id: String(row.id),
    contract_id: typeof row.contract_id === "string" ? row.contract_id : null,
    provider_event_id: String(row.provider_event_id ?? ""),
    provider_intent_id: String(row.provider_intent_id ?? ""),
    event_type: String(row.event_type ?? ""),
    kind,
    status,
    amount:
      row.amount !== null && row.amount !== undefined
        ? Number(row.amount)
        : null,
    currency: String(row.currency ?? "GTQ"),
    transaction_id:
      typeof row.transaction_id === "string" ? row.transaction_id : null,
    receivable_id:
      typeof row.receivable_id === "string" ? row.receivable_id : null,
    invoice_url: String(row.invoice_url ?? ""),
    error_message: String(row.error_message ?? ""),
    created_at: String(row.created_at ?? ""),
    processed_at:
      typeof row.processed_at === "string" ? row.processed_at : null,
  };
}

export async function listMaintenanceContractsByOwner(
  ownerUserId: string
): Promise<ClientMaintenanceContract[]> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("client_maintenance_contracts")
    .select("*")
    .eq("owner_user_id", ownerUserId)
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(`Could not load maintenance contracts: ${error.message}`);
  }
  return (data ?? []).map((r) =>
    stripContractSecrets(mapContractRow(r as Record<string, unknown>))
  );
}

export async function findMaintenanceContractById(
  contractId: string
): Promise<ClientMaintenanceContract | null> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("client_maintenance_contracts")
    .select("*")
    .eq("id", contractId)
    .maybeSingle();

  if (error || !data) return null;
  return stripContractSecrets(mapContractRow(data as Record<string, unknown>));
}

export async function findMaintenanceContractBySubscriptionId(
  subscriptionId: string
): Promise<ClientMaintenanceContract | null> {
  const clean = subscriptionId.trim();
  if (!clean) return null;
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("client_maintenance_contracts")
    .select("*")
    .eq("provider_subscription_id", clean)
    .maybeSingle();

  if (error || !data) return null;
  return stripContractSecrets(mapContractRow(data as Record<string, unknown>));
}

export async function findMaintenanceContractByEmail(
  email: string
): Promise<ClientMaintenanceContract | null> {
  const clean = email.trim().toLowerCase();
  if (!clean) return null;
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("client_maintenance_contracts")
    .select("*")
    .ilike("client_email", clean)
    .neq("status", "cancelled")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error || !data) return null;
  return stripContractSecrets(mapContractRow(data as Record<string, unknown>));
}

/**
 * Authenticates a client-app bearer token by hashing it with SHA-256,
 * looking up the contract by hash, and confirming equality in constant time.
 */
export async function findMaintenanceContractByToken(
  rawToken: string
): Promise<ClientMaintenanceContract | null> {
  const trimmed = rawToken.trim();
  if (trimmed.length < 16 || trimmed.length > 200) return null;

  const candidateHash = hashPublicToken(trimmed);
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("client_maintenance_contracts")
    .select("*")
    .eq("public_token_hash", candidateHash)
    .maybeSingle();

  if (error || !data) return null;
  const row = mapContractRow(data as Record<string, unknown>);

  const expectedBuf = Buffer.from(row.public_token_hash, "utf8");
  const candidateBuf = Buffer.from(candidateHash, "utf8");
  if (
    expectedBuf.length !== candidateBuf.length ||
    !timingSafeEqual(expectedBuf, candidateBuf)
  ) {
    return null;
  }

  return stripContractSecrets(row);
}

export async function insertMaintenanceContract(input: {
  owner_user_id: string;
  app_id?: string | null;
  external_tenant_id?: string;
  client_name: string;
  project_name: string;
  client_email: string;
  client_phone?: string;
  client_nit?: string;
  amount: number;
  billing_interval_days: number;
  currency: ClientMaintenanceCurrency;
  status?: ClientMaintenanceStatus;
  is_invoiced: boolean;
  next_due_date: string;
  trial_ends_at?: string | null;
  current_receivable_id: string | null;
  allowed_return_origin: string;
  public_token_hash: string;
  notes: string;
}): Promise<ClientMaintenanceContract> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("client_maintenance_contracts")
    .insert(input)
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(
      `Could not create maintenance contract: ${error?.message ?? "unknown"}`
    );
  }
  return stripContractSecrets(mapContractRow(data as Record<string, unknown>));
}

export async function updateMaintenanceContract(
  contractId: string,
  patch: Partial<{
    client_name: string;
    project_name: string;
    client_email: string;
    client_phone: string;
    client_nit: string;
    amount: number;
    billing_interval_days: number;
    currency: ClientMaintenanceCurrency;
    status: ClientMaintenanceStatus;
    is_invoiced: boolean;
    next_due_date: string;
    trial_ends_at: string | null;
    current_receivable_id: string | null;
    provider_subscription_id: string;
    provider_customer_id: string;
    allowed_return_origin: string;
    public_token_hash: string;
    last_payment_at: string | null;
    last_payment_amount: number | null;
    consecutive_failures: number;
    notes: string;
    cancelled_at: string | null;
  }>
): Promise<ClientMaintenanceContract> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("client_maintenance_contracts")
    .update(patch)
    .eq("id", contractId)
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(
      `Could not update maintenance contract: ${error?.message ?? "unknown"}`
    );
  }
  return stripContractSecrets(mapContractRow(data as Record<string, unknown>));
}

export async function deleteMaintenanceContractRow(
  contractId: string
): Promise<void> {
  const admin = createAdminClient();
  const { error } = await admin
    .from("client_maintenance_contracts")
    .delete()
    .eq("id", contractId);

  if (error) {
    throw new Error(`Could not delete maintenance contract: ${error.message}`);
  }
}

export async function listMaintenanceEventsByContract(
  contractId: string,
  limit = 40
): Promise<ClientMaintenanceEvent[]> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("client_maintenance_events")
    .select(
      "id, contract_id, provider_event_id, provider_intent_id, event_type, kind, status, amount, currency, transaction_id, receivable_id, invoice_url, error_message, created_at, processed_at"
    )
    .eq("contract_id", contractId)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    throw new Error(`Could not load maintenance events: ${error.message}`);
  }
  return (data ?? []).map((r) => mapEventRow(r as Record<string, unknown>));
}

export type ClaimEventResult =
  | { action: "claimed" }
  | { action: "reprocess" }
  | { action: "deduplicated"; existingStatus: ClientMaintenanceEventStatus };

/**
 * Idempotently claims a Recurrente webhook event by `provider_event_id`.
 * - Fresh insert -> `claimed`
 * - Duplicate with `processed` or `ignored` -> `deduplicated`
 * - Duplicate with `failed`, or stale `received` (>5 min) -> atomically reset to `received` and `reprocess`
 * - Duplicate with fresh `received` -> `deduplicated` (another invocation is in-flight)
 */
export async function claimMaintenanceEvent(input: {
  contract_id: string | null;
  provider_event_id: string;
  provider_intent_id: string;
  event_type: string;
  kind: ClientMaintenanceEventKind;
  amount: number | null;
  currency: string;
  invoice_url: string;
  payload: Record<string, unknown>;
}): Promise<ClaimEventResult> {
  const admin = createAdminClient();
  const { error: insertErr } = await admin
    .from("client_maintenance_events")
    .insert({
      contract_id: input.contract_id,
      provider_event_id: input.provider_event_id,
      provider_intent_id: input.provider_intent_id,
      event_type: input.event_type,
      kind: input.kind,
      status: "received",
      amount: input.amount,
      currency: input.currency || "GTQ",
      invoice_url: input.invoice_url,
      payload: input.payload,
    });

  if (!insertErr) {
    return { action: "claimed" };
  }

  if (insertErr.code !== "23505") {
    throw new Error(
      `Could not insert maintenance webhook event: ${insertErr.message}`
    );
  }

  const { data: existing, error: fetchErr } = await admin
    .from("client_maintenance_events")
    .select("id, status, created_at")
    .eq("provider_event_id", input.provider_event_id)
    .maybeSingle();

  if (fetchErr || !existing) {
    throw new Error(
      `Could not inspect existing maintenance event: ${fetchErr?.message ?? "not found"}`
    );
  }

  const existingStatus = String(
    existing.status ?? "received"
  ) as ClientMaintenanceEventStatus;

  if (existingStatus === "processed" || existingStatus === "ignored") {
    return { action: "deduplicated", existingStatus };
  }

  const createdMs = Date.parse(String(existing.created_at ?? ""));
  const isStaleReceived =
    existingStatus === "received" &&
    Number.isFinite(createdMs) &&
    Date.now() - createdMs > STALE_RECEIVED_MS;

  if (existingStatus === "failed" || isStaleReceived) {
    const { data: reclaimed, error: reclaimErr } = await admin
      .from("client_maintenance_events")
      .update({
        contract_id: input.contract_id,
        status: "received",
        error_message: "",
        processed_at: null,
      })
      .eq("provider_event_id", input.provider_event_id)
      .eq("status", existingStatus)
      .select("id")
      .maybeSingle();

    if (reclaimErr) {
      throw new Error(
        `Could not reclaim failed maintenance event: ${reclaimErr.message}`
      );
    }
    if (reclaimed) {
      return { action: "reprocess" };
    }
  }

  return { action: "deduplicated", existingStatus };
}

export async function hasProcessedSuccessForIntent(
  providerIntentId: string,
  excludeEventId: string
): Promise<boolean> {
  const clean = providerIntentId.trim();
  if (!clean) return false;
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("client_maintenance_events")
    .select("id, provider_event_id")
    .eq("provider_intent_id", clean)
    .eq("kind", "payment_succeeded")
    .eq("status", "processed")
    .neq("provider_event_id", excludeEventId)
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error(
      `Could not check intent deduplication: ${error.message}`
    );
  }
  return Boolean(data);
}

export async function markMaintenanceEventProcessed(
  providerEventId: string,
  patch: {
    contractId: string | null;
    transactionId?: string | null;
    receivableId?: string | null;
    invoiceUrl?: string;
    note?: string;
  }
): Promise<void> {
  const admin = createAdminClient();
  const { error } = await admin
    .from("client_maintenance_events")
    .update({
      contract_id: patch.contractId,
      status: "processed",
      transaction_id: patch.transactionId ?? null,
      receivable_id: patch.receivableId ?? null,
      invoice_url: patch.invoiceUrl ?? "",
      error_message: (patch.note ?? "").slice(0, 1000),
      processed_at: new Date().toISOString(),
    })
    .eq("provider_event_id", providerEventId);

  if (error) {
    throw new Error(
      `Could not mark maintenance event processed: ${error.message}`
    );
  }
}

export async function markMaintenanceEventIgnored(
  providerEventId: string,
  patch: {
    contractId: string | null;
    reason: string;
  }
): Promise<void> {
  const admin = createAdminClient();
  await admin
    .from("client_maintenance_events")
    .update({
      contract_id: patch.contractId,
      status: "ignored",
      error_message: patch.reason.slice(0, 1000),
      processed_at: new Date().toISOString(),
    })
    .eq("provider_event_id", providerEventId);
}

export async function markMaintenanceEventFailed(
  providerEventId: string,
  patch: {
    contractId: string | null;
    errorMessage: string;
  }
): Promise<void> {
  const admin = createAdminClient();
  await admin
    .from("client_maintenance_events")
    .update({
      contract_id: patch.contractId,
      status: "failed",
      error_message: patch.errorMessage.slice(0, 1000),
      processed_at: null,
    })
    .eq("provider_event_id", providerEventId);
}
