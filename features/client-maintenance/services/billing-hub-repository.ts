import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import type {
  ClientMaintenanceContract,
  ClientMaintenanceCurrency,
  ExternalBillingApp,
  ExternalBillingAppRow,
} from "../types";
import { findMaintenanceContractById } from "./maintenance-repository";

export function generateAppApiKey(): { plainKey: string; keyHash: string } {
  const plainKey = `bapp_${randomBytes(32).toString("base64url")}`;
  const keyHash = hashAppApiKey(plainKey);
  return { plainKey, keyHash };
}

export function hashAppApiKey(rawKey: string): string {
  return createHash("sha256").update(rawKey.trim()).digest("hex");
}

function mapAppRow(row: Record<string, unknown>): ExternalBillingAppRow {
  const rawCurrency = String(row.default_currency ?? "GTQ").toUpperCase();
  const default_currency: ClientMaintenanceCurrency =
    rawCurrency === "USD" ? "USD" : "GTQ";

  return {
    id: String(row.id),
    owner_user_id: String(row.owner_user_id),
    slug: String(row.slug ?? ""),
    display_name: String(row.display_name ?? ""),
    default_amount: Number(row.default_amount ?? 250),
    default_interval_days: Number(row.default_interval_days ?? 30),
    default_currency,
    trial_days: Number(row.trial_days ?? 14),
    is_invoiced: Boolean(row.is_invoiced ?? true),
    allowed_return_origin: String(row.allowed_return_origin ?? ""),
    api_key_hash: String(row.api_key_hash ?? ""),
    active: Boolean(row.active ?? true),
    created_at: String(row.created_at ?? ""),
    updated_at: String(row.updated_at ?? ""),
  };
}

export function stripAppSecrets(row: ExternalBillingAppRow): ExternalBillingApp {
  const { api_key_hash: _hash, ...pub } = row;
  void _hash;
  return pub;
}

export async function listExternalBillingAppsByOwner(
  ownerUserId: string
): Promise<ExternalBillingApp[]> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("external_billing_apps")
    .select("*")
    .eq("owner_user_id", ownerUserId)
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(`Could not load external billing apps: ${error.message}`);
  }
  return (data ?? []).map((r) =>
    stripAppSecrets(mapAppRow(r as Record<string, unknown>))
  );
}

export async function findExternalBillingAppById(
  appId: string
): Promise<ExternalBillingApp | null> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("external_billing_apps")
    .select("*")
    .eq("id", appId)
    .maybeSingle();

  if (error || !data) return null;
  return stripAppSecrets(mapAppRow(data as Record<string, unknown>));
}

/**
 * Authenticates an external SaaS app's server-to-server Bearer API key (`bapp_...`)
 * using SHA-256 lookup + constant-time comparison. Inactive apps return null.
 */
export async function findActiveExternalBillingAppByKey(
  rawKey: string
): Promise<ExternalBillingApp | null> {
  const trimmed = rawKey.trim();
  if (trimmed.length < 16 || trimmed.length > 200) return null;

  const candidateHash = hashAppApiKey(trimmed);
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("external_billing_apps")
    .select("*")
    .eq("api_key_hash", candidateHash)
    .eq("active", true)
    .maybeSingle();

  if (error || !data) return null;
  const row = mapAppRow(data as Record<string, unknown>);

  const expectedBuf = Buffer.from(row.api_key_hash, "utf8");
  const candidateBuf = Buffer.from(candidateHash, "utf8");
  if (
    expectedBuf.length !== candidateBuf.length ||
    !timingSafeEqual(expectedBuf, candidateBuf)
  ) {
    return null;
  }

  return stripAppSecrets(row);
}

export async function insertExternalBillingApp(input: {
  owner_user_id: string;
  slug: string;
  display_name: string;
  default_amount: number;
  default_interval_days: number;
  default_currency: ClientMaintenanceCurrency;
  trial_days: number;
  is_invoiced: boolean;
  allowed_return_origin: string;
  api_key_hash: string;
}): Promise<ExternalBillingApp> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("external_billing_apps")
    .insert(input)
    .select("*")
    .single();

  if (error || !data) {
    if (error?.code === "23505") {
      throw new Error("Ya existe una app conectada con ese slug.");
    }
    throw new Error(
      `Could not create external billing app: ${error?.message ?? "unknown"}`
    );
  }
  return stripAppSecrets(mapAppRow(data as Record<string, unknown>));
}

export async function updateExternalBillingApp(
  appId: string,
  patch: Partial<{
    display_name: string;
    default_amount: number;
    default_interval_days: number;
    default_currency: ClientMaintenanceCurrency;
    trial_days: number;
    is_invoiced: boolean;
    allowed_return_origin: string;
    api_key_hash: string;
    active: boolean;
  }>
): Promise<ExternalBillingApp> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("external_billing_apps")
    .update(patch)
    .eq("id", appId)
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(
      `Could not update external billing app: ${error?.message ?? "unknown"}`
    );
  }
  return stripAppSecrets(mapAppRow(data as Record<string, unknown>));
}

export async function findContractByAppAndTenant(
  appId: string,
  externalTenantId: string
): Promise<ClientMaintenanceContract | null> {
  const cleanTenant = externalTenantId.trim();
  if (!cleanTenant) return null;
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("client_maintenance_contracts")
    .select("id")
    .eq("app_id", appId)
    .eq("external_tenant_id", cleanTenant)
    .maybeSingle();

  if (error || !data?.id) return null;
  return findMaintenanceContractById(String(data.id));
}

export async function countNonCancelledContractsByApp(
  appId: string
): Promise<number> {
  const admin = createAdminClient();
  const { count, error } = await admin
    .from("client_maintenance_contracts")
    .select("id", { count: "exact", head: true })
    .eq("app_id", appId)
    .neq("status", "cancelled");

  if (error) {
    throw new Error(`Could not count app contracts: ${error.message}`);
  }
  return count ?? 0;
}

export async function deleteExternalBillingAppRow(appId: string): Promise<void> {
  const admin = createAdminClient();
  const { error } = await admin
    .from("external_billing_apps")
    .delete()
    .eq("id", appId);

  if (error) {
    throw new Error(`Could not delete external billing app: ${error.message}`);
  }
}
