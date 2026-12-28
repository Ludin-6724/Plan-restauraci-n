import "server-only";
import { createFinanceReceivable } from "@/features/finance/services/finance-repository";
import { createRecurrenteMaintenanceCheckout } from "@/features/finance-saas/services/recurrente-client";
import type {
  BillingHubTenantStatus,
  ClientMaintenanceContract,
  ClientMaintenanceCurrency,
  ExternalBillingApp,
} from "../types";
import {
  addDaysToYmd,
  evaluateTenantAccess,
  normalizeAllowedOrigin,
  normalizeAppSlug,
  todayInGuatemala,
  validateReturnUrl,
} from "../utils/maintenance-rules";
import {
  countNonCancelledContractsByApp,
  deleteExternalBillingAppRow,
  findActiveExternalBillingAppByKey,
  findContractByAppAndTenant,
  findExternalBillingAppById,
  generateAppApiKey,
  insertExternalBillingApp,
  listExternalBillingAppsByOwner,
  updateExternalBillingApp,
} from "./billing-hub-repository";
import {
  generatePublicToken,
  insertMaintenanceContract,
  updateMaintenanceContract,
} from "./maintenance-repository";

export interface BillingHubServiceDeps {
  now: () => Date;
  allowLocalHttp: () => boolean;
  findContractByAppAndTenant: typeof findContractByAppAndTenant;
  insertContract: typeof insertMaintenanceContract;
  updateContract: typeof updateMaintenanceContract;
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
  createCheckout: typeof createRecurrenteMaintenanceCheckout;
}

const defaultDeps: BillingHubServiceDeps = {
  now: () => new Date(),
  allowLocalHttp: () => process.env.NODE_ENV !== "production",
  findContractByAppAndTenant,
  insertContract: insertMaintenanceContract,
  updateContract: updateMaintenanceContract,
  createReceivable: createFinanceReceivable,
  createCheckout: createRecurrenteMaintenanceCheckout,
};

export function buildBillingHubTenantStatus(
  contract: ClientMaintenanceContract,
  now: Date = new Date()
): BillingHubTenantStatus {
  const { effectiveStatus, accessAllowed } = evaluateTenantAccess({
    status: contract.status,
    trialEndsAt: contract.trial_ends_at,
    now,
  });

  return {
    external_tenant_id: contract.external_tenant_id,
    client_name: contract.client_name,
    project_name: contract.project_name,
    status: effectiveStatus,
    amount: contract.amount,
    billing_interval_days: contract.billing_interval_days,
    currency: contract.currency,
    next_due_date: contract.next_due_date,
    trial_ends_at: contract.trial_ends_at,
    last_payment_at: contract.last_payment_at,
    access_allowed: accessAllowed,
  };
}

export async function createExternalBillingAppForOwner(
  ownerUserId: string,
  input: {
    display_name: string;
    slug?: string;
    default_amount: number;
    default_interval_days: number;
    default_currency: ClientMaintenanceCurrency;
    trial_days: number;
    is_invoiced: boolean;
    allowed_return_origin: string;
  }
): Promise<{ app: ExternalBillingApp; plainApiKey: string }> {
  const allowLocalHttp = process.env.NODE_ENV !== "production";
  const normalizedOrigin = normalizeAllowedOrigin(input.allowed_return_origin, {
    allowLocalHttp,
  });
  if (!normalizedOrigin) {
    throw new Error(
      "El origen permitido debe ser una URL HTTPS válida (ej. https://tu-saas.vercel.app)."
    );
  }

  const slug = normalizeAppSlug(input.slug?.trim() || input.display_name);
  if (slug.length < 2) {
    throw new Error("El identificador (slug) de la app debe tener al menos 2 caracteres.");
  }

  const { plainKey, keyHash } = generateAppApiKey();
  const app = await insertExternalBillingApp({
    owner_user_id: ownerUserId,
    slug,
    display_name: input.display_name.trim(),
    default_amount: Math.round(input.default_amount * 100) / 100,
    default_interval_days: Math.round(input.default_interval_days),
    default_currency: input.default_currency,
    trial_days: Math.max(0, Math.min(60, Math.round(input.trial_days))),
    is_invoiced: input.is_invoiced,
    allowed_return_origin: normalizedOrigin,
    api_key_hash: keyHash,
  });

  return { app, plainApiKey: plainKey };
}

export async function updateExternalBillingAppForOwner(
  ownerUserId: string,
  appId: string,
  input: {
    display_name?: string;
    default_amount?: number;
    default_interval_days?: number;
    default_currency?: ClientMaintenanceCurrency;
    trial_days?: number;
    is_invoiced?: boolean;
    allowed_return_origin?: string;
    active?: boolean;
  }
): Promise<ExternalBillingApp> {
  const existing = await findExternalBillingAppById(appId);
  if (!existing || existing.owner_user_id !== ownerUserId) {
    throw new Error("No se encontró la app conectada.");
  }

  const patch: Parameters<typeof updateExternalBillingApp>[1] = {};
  if (input.display_name !== undefined) {
    patch.display_name = input.display_name.trim();
  }
  if (input.default_amount !== undefined) {
    patch.default_amount = Math.round(input.default_amount * 100) / 100;
  }
  if (input.default_interval_days !== undefined) {
    patch.default_interval_days = Math.round(input.default_interval_days);
  }
  if (input.default_currency !== undefined) {
    patch.default_currency = input.default_currency;
  }
  if (input.trial_days !== undefined) {
    patch.trial_days = Math.max(0, Math.min(60, Math.round(input.trial_days)));
  }
  if (input.is_invoiced !== undefined) patch.is_invoiced = input.is_invoiced;
  if (input.active !== undefined) patch.active = input.active;
  if (input.allowed_return_origin !== undefined) {
    const normalized = normalizeAllowedOrigin(input.allowed_return_origin, {
      allowLocalHttp: process.env.NODE_ENV !== "production",
    });
    if (!normalized) {
      throw new Error("El origen permitido debe ser una URL HTTPS válida.");
    }
    patch.allowed_return_origin = normalized;
  }

  return updateExternalBillingApp(appId, patch);
}

export async function rotateExternalBillingAppKeyForOwner(
  ownerUserId: string,
  appId: string
): Promise<{ app: ExternalBillingApp; plainApiKey: string }> {
  const existing = await findExternalBillingAppById(appId);
  if (!existing || existing.owner_user_id !== ownerUserId) {
    throw new Error("No se encontró la app conectada.");
  }

  const { plainKey, keyHash } = generateAppApiKey();
  const app = await updateExternalBillingApp(appId, { api_key_hash: keyHash });
  return { app, plainApiKey: plainKey };
}

export async function deleteExternalBillingAppForOwner(
  ownerUserId: string,
  appId: string
): Promise<{ deletedAppId: string }> {
  const existing = await findExternalBillingAppById(appId);
  if (!existing || existing.owner_user_id !== ownerUserId) {
    throw new Error("No se encontró la app conectada.");
  }
  if (existing.active) {
    throw new Error(
      "Desactiva la app desde «Editar» antes de poder eliminarla."
    );
  }
  const activeTenants = await countNonCancelledContractsByApp(existing.id);
  if (activeTenants > 0) {
    throw new Error(
      `Esta app todavía tiene ${activeTenants} contrato(s) activos o pendientes. Cancélalos o elimínalos primero.`
    );
  }
  await deleteExternalBillingAppRow(existing.id);
  return { deletedAppId: existing.id };
}

/**
 * Idempotently provisions (or updates metadata for) a SaaS tenant under a connected app.
 * Creates an initial receivable dated at trial end (or today if trial_days = 0).
 */
export async function ensureTenantForApp(
  app: ExternalBillingApp,
  input: {
    external_tenant_id: string;
    client_name: string;
    client_email?: string;
    start_trial?: boolean;
  },
  overrides?: Partial<BillingHubServiceDeps>
): Promise<{
  contract: ClientMaintenanceContract;
  status: BillingHubTenantStatus;
  created: boolean;
}> {
  const deps: BillingHubServiceDeps = { ...defaultDeps, ...overrides };
  const tenantId = input.external_tenant_id.trim();
  const now = deps.now();

  const existing = await deps.findContractByAppAndTenant(app.id, tenantId);
  if (existing) {
    const nextName = input.client_name.trim();
    const nextEmail = (input.client_email ?? "").trim().toLowerCase();
    let updated = existing;

    if (
      (nextName && nextName !== existing.client_name) ||
      (nextEmail && nextEmail !== existing.client_email)
    ) {
      updated = await deps.updateContract(existing.id, {
        ...(nextName ? { client_name: nextName } : {}),
        ...(nextEmail ? { client_email: nextEmail } : {}),
      });
    }

    return {
      contract: updated,
      status: buildBillingHubTenantStatus(updated, now),
      created: false,
    };
  }

  const todayGt = todayInGuatemala(now);
  const trialDays = input.start_trial === false ? 0 : Math.max(0, app.trial_days);
  const initialStatus = trialDays > 0 ? "trialing" : "pending_activation";
  const trialEndsAt =
    trialDays > 0
      ? new Date(now.getTime() + trialDays * 86_400_000).toISOString()
      : null;
  const nextDueDate =
    trialDays > 0 ? addDaysToYmd(todayGt, trialDays) : todayGt;

  const clientName = input.client_name.trim().slice(0, 120);
  const projectTitle = `${app.display_name} · ${clientName}`.slice(0, 160);
  const clientEmail = (input.client_email ?? "").trim().toLowerCase();

  const receivable = await deps.createReceivable(app.owner_user_id, {
    client_name: clientName,
    project_title: projectTitle,
    category: "retainer",
    currency: app.default_currency,
    original_amount: app.default_amount,
    expected_date: nextDueDate,
    reminder_days_before: [2, 0],
    is_invoiced: app.is_invoiced,
    invoice_source: "development",
    notes: `SaaS ${app.display_name} (Tenant ${tenantId}) · ${trialDays > 0 ? `Prueba ${trialDays}d` : "Activación inicial"}`,
  });

  const { tokenHash } = generatePublicToken();
  try {
    const contract = await deps.insertContract({
      owner_user_id: app.owner_user_id,
      app_id: app.id,
      external_tenant_id: tenantId,
      client_name: clientName,
      project_name: app.display_name,
      client_email: clientEmail,
      amount: app.default_amount,
      billing_interval_days: app.default_interval_days,
      currency: app.default_currency,
      status: initialStatus,
      is_invoiced: app.is_invoiced,
      next_due_date: nextDueDate,
      trial_ends_at: trialEndsAt,
      current_receivable_id: receivable.id,
      allowed_return_origin: app.allowed_return_origin,
      public_token_hash: tokenHash,
      notes: `Tenant ${tenantId} · ${app.slug}`,
    });

    return {
      contract,
      status: buildBillingHubTenantStatus(contract, now),
      created: true,
    };
  } catch (err) {
    // Handle race condition if two requests tried to provision the same tenant simultaneously
    const winner = await deps.findContractByAppAndTenant(app.id, tenantId);
    if (winner) {
      return {
        contract: winner,
        status: buildBillingHubTenantStatus(winner, now),
        created: false,
      };
    }
    throw err;
  }
}

export async function getTenantStatusForApp(
  app: ExternalBillingApp,
  externalTenantId: string,
  overrides?: Partial<BillingHubServiceDeps>
): Promise<BillingHubTenantStatus | null> {
  const deps: BillingHubServiceDeps = { ...defaultDeps, ...overrides };
  const contract = await deps.findContractByAppAndTenant(
    app.id,
    externalTenantId.trim()
  );
  if (!contract) return null;
  return buildBillingHubTenantStatus(contract, deps.now());
}

export async function createTenantCheckoutForApp(
  app: ExternalBillingApp,
  externalTenantId: string,
  input: {
    successUrl: string;
    cancelUrl: string;
    clientName?: string;
    clientEmail?: string;
  },
  overrides?: Partial<BillingHubServiceDeps>
): Promise<
  | { ok: true; checkoutUrl: string; checkoutId: string }
  | { ok: false; status: number; error: string }
> {
  const deps: BillingHubServiceDeps = { ...defaultDeps, ...overrides };
  const tenantId = externalTenantId.trim();

  let contract = await deps.findContractByAppAndTenant(app.id, tenantId);
  if (!contract && input.clientName?.trim()) {
    const ensured = await ensureTenantForApp(
      app,
      {
        external_tenant_id: tenantId,
        client_name: input.clientName.trim(),
        client_email: input.clientEmail,
      },
      deps
    );
    contract = ensured.contract;
  }

  if (!contract) {
    return {
      ok: false,
      status: 404,
      error: "Tenant no encontrado. Provisiona primero con /tenants/ensure.",
    };
  }

  if (contract.status === "active") {
    return {
      ok: false,
      status: 409,
      error: "La suscripción de esta cuenta ya está activa.",
    };
  }
  if (contract.status === "cancelled") {
    return {
      ok: false,
      status: 409,
      error: "Esta suscripción fue cancelada.",
    };
  }

  const allowLocalHttp = deps.allowLocalHttp();
  const validSuccess = validateReturnUrl(
    input.successUrl,
    app.allowed_return_origin,
    { allowLocalHttp }
  );
  if (!validSuccess.ok) {
    return { ok: false, status: 400, error: validSuccess.reason };
  }
  const validCancel = validateReturnUrl(
    input.cancelUrl,
    app.allowed_return_origin,
    { allowLocalHttp }
  );
  if (!validCancel.ok) {
    return { ok: false, status: 400, error: validCancel.reason };
  }

  const checkout = await deps.createCheckout({
    contractId: contract.id,
    clientName: contract.client_name,
    clientEmail: contract.client_email,
    projectName: `${app.display_name} · ${contract.client_name}`,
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

export {
  findActiveExternalBillingAppByKey,
  listExternalBillingAppsByOwner,
};
