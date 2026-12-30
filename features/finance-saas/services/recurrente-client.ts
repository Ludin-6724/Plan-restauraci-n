import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

const RECURRENTE_API_BASE = "https://app.recurrente.com/api";
const DEFAULT_TIMESTAMP_TOLERANCE_SECONDS = 300; // 5 minutes

export interface RecurrenteCheckoutResult {
  checkoutId: string;
  checkoutUrl: string;
}

export type RecurrenteNormalizedEventKind =
  | "payment_succeeded"
  | "payment_failed"
  | "subscription_created"
  | "subscription_cancelled"
  | "setup_succeeded"
  | "ignored";

export interface RecurrentePaymentMeta {
  gatewayFeeGtq: number | null;
  felFeeGtq: number | null;
  totalFeesGtq: number | null;
  receiptNumber: string;
  cardBrand: string;
  cardLast4: string;
  cardLabel: string;
}

export interface ParsedRecurrenteWebhookEvent {
  eventId: string;
  eventType: string;
  normalizedKind: RecurrenteNormalizedEventKind;
  liveMode: boolean | null;
  userId: string | null;
  maintenanceContractId: string | null;
  checkoutId: string;
  customerEmail: string | null;
  providerCustomerId: string;
  providerSubscriptionId: string;
  providerIntentId: string;
  taxInvoiceUrl: string;
  paymentMethodId: string;
  productId: string;
  priceId: string;
  metadataPurpose: string;
  amountGtq: number | null;
  currency: string;
  gatewayFeeGtq: number | null;
  felFeeGtq: number | null;
  receiptNumber: string;
  cardLabel: string;
  rawPayload: Record<string, unknown>;
}

export interface RecurrenteEventSecurityResult {
  allowed: boolean;
  action: "process" | "ignore" | "reject";
  reason?: string;
}

export function isRecurrenteConfigured(): boolean {
  const sec = (process.env.RECURRENTE_SECRET_KEY ?? "").trim();
  const webhook = (process.env.RECURRENTE_WEBHOOK_SECRET ?? "").trim();
  return Boolean(sec && webhook);
}

/**
 * Verifies a Recurrente / Svix webhook signature using HMAC-SHA256 in constant time.
 * Spec: signed_content = `${svix-id}.${svix-timestamp}.${rawBody}` signed with base64-decoded secret (after `whsec_` prefix).
 */
export function verifyRecurrenteWebhookSignature(params: {
  rawBody: string;
  svixId: string | null;
  svixTimestamp: string | null;
  svixSignature: string | null;
  secret: string;
  nowSeconds?: number;
  toleranceSeconds?: number;
}): { valid: boolean; reason?: string } {
  const svixId = (params.svixId ?? "").trim();
  const svixTimestamp = (params.svixTimestamp ?? "").trim();
  const svixSignature = (params.svixSignature ?? "").trim();
  const secret = (params.secret ?? "").trim();

  if (!svixId || !svixTimestamp || !svixSignature) {
    return { valid: false, reason: "missing_svix_headers" };
  }
  if (!secret) {
    return { valid: false, reason: "missing_webhook_secret" };
  }

  const tsSeconds = Number(svixTimestamp);
  if (!Number.isFinite(tsSeconds)) {
    return { valid: false, reason: "invalid_timestamp" };
  }

  const nowSec = params.nowSeconds ?? Math.floor(Date.now() / 1000);
  const tolerance = params.toleranceSeconds ?? DEFAULT_TIMESTAMP_TOLERANCE_SECONDS;
  if (Math.abs(nowSec - tsSeconds) > tolerance) {
    return { valid: false, reason: "timestamp_out_of_tolerance" };
  }

  const rawSecret = secret.startsWith("whsec_") ? secret.slice("whsec_".length) : secret;
  let secretBytes: Buffer;
  try {
    secretBytes = Buffer.from(rawSecret, "base64");
  } catch {
    return { valid: false, reason: "invalid_secret_encoding" };
  }
  if (secretBytes.length === 0) {
    return { valid: false, reason: "empty_secret_bytes" };
  }

  const signedContent = `${svixId}.${svixTimestamp}.${params.rawBody}`;
  const expectedBase64 = createHmac("sha256", secretBytes)
    .update(signedContent, "utf8")
    .digest("base64");
  const expectedBuf = Buffer.from(expectedBase64, "utf8");

  const candidates = svixSignature
    .split(/\s+/)
    .map((part) => part.trim())
    .filter(Boolean);

  for (const part of candidates) {
    const commaIdx = part.indexOf(",");
    if (commaIdx <= 0) continue;
    const version = part.slice(0, commaIdx);
    const sig = part.slice(commaIdx + 1);
    if (version !== "v1" || !sig) continue;
    const sigBuf = Buffer.from(sig, "utf8");
    if (sigBuf.length === expectedBuf.length && timingSafeEqual(sigBuf, expectedBuf)) {
      return { valid: true };
    }
  }

  return { valid: false, reason: "signature_mismatch" };
}

function readNestedValue(obj: unknown, paths: string[][]): unknown {
  for (const path of paths) {
    let cur: unknown = obj;
    for (const key of path) {
      if (cur && typeof cur === "object" && key in (cur as Record<string, unknown>)) {
        cur = (cur as Record<string, unknown>)[key];
      } else {
        cur = undefined;
        break;
      }
    }
    if (cur !== undefined && cur !== null) return cur;
  }
  return undefined;
}

function readNestedString(obj: unknown, paths: string[][]): string | null {
  for (const path of paths) {
    const val = readNestedValue(obj, [path]);
    if (typeof val === "string" && val.trim()) return val.trim();
  }
  return null;
}

function readNestedNumber(obj: unknown, paths: string[][]): number | null {
  for (const path of paths) {
    const val = readNestedValue(obj, [path]);
    if (typeof val === "number" && Number.isFinite(val)) return val;
    if (typeof val === "string" && val.trim() !== "" && Number.isFinite(Number(val))) {
      return Number(val);
    }
  }
  return null;
}

function readNestedBoolean(obj: unknown, paths: string[][]): boolean | null {
  for (const path of paths) {
    const val = readNestedValue(obj, [path]);
    if (typeof val === "boolean") return val;
  }
  return null;
}

function formatCardBrandLabel(raw: string): string {
  const clean = raw.trim().toLowerCase();
  if (!clean) return "";
  if (clean === "visa") return "Visa";
  if (clean === "mastercard" || clean === "master_card") return "Mastercard";
  if (clean === "amex" || clean === "american_express") return "Amex";
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

/**
 * Pure extractor for Recurrente gateway fees (`fee`), INFILE FEL certification fees
 * (`tax_invoicing_fee`), receipt number, and masked card info from either legacy (`2024-04-24`)
 * or unified (`2026-06-01`) webhook JSON payloads.
 */
export function extractRecurrentePaymentMeta(
  payload: Record<string, unknown> | null | undefined
): RecurrentePaymentMeta {
  if (!payload || typeof payload !== "object") {
    return {
      gatewayFeeGtq: null,
      felFeeGtq: null,
      totalFeesGtq: null,
      receiptNumber: "",
      cardBrand: "",
      cardLast4: "",
      cardLabel: "",
    };
  }

  const feeCents = readNestedNumber(payload, [
    ["fee"],
    ["details", "fee"],
    ["payment", "fees"],
    ["data", "fee"],
    ["data", "details", "fee"],
  ]);
  const felCents = readNestedNumber(payload, [
    ["tax_invoicing_fee"],
    ["details", "tax_invoicing_fee"],
    ["data", "tax_invoicing_fee"],
    ["data", "details", "tax_invoicing_fee"],
  ]);

  const gatewayFeeGtq =
    feeCents !== null && feeCents > 0 ? Math.round(feeCents) / 100 : null;
  const felFeeGtq =
    felCents !== null && felCents > 0 ? Math.round(felCents) / 100 : null;
  const sumFees = (gatewayFeeGtq ?? 0) + (felFeeGtq ?? 0);
  const totalFeesGtq = sumFees > 0 ? Math.round(sumFees * 100) / 100 : null;

  const receiptNumber =
    readNestedString(payload, [
      ["receipt_number"],
      ["data", "receipt_number"],
    ]) ?? "";

  const rawBrand =
    readNestedString(payload, [
      ["checkout", "payment_method", "card", "network"],
      ["payment_method", "card", "network"],
      ["data", "checkout", "payment_method", "card", "network"],
      ["data", "payment_method", "card", "network"],
    ]) ?? "";
  const cardBrand = formatCardBrandLabel(rawBrand);

  const cardLast4 = (
    readNestedString(payload, [
      ["checkout", "payment_method", "card", "last4"],
      ["payment_method", "card", "last4"],
      ["data", "checkout", "payment_method", "card", "last4"],
      ["data", "payment_method", "card", "last4"],
    ]) ?? ""
  )
    .replace(/\D/g, "")
    .slice(-4);

  const cardLabel =
    cardBrand && cardLast4
      ? `${cardBrand} ••••${cardLast4}`
      : cardLast4
        ? `Tarjeta ••••${cardLast4}`
        : cardBrand;

  return {
    gatewayFeeGtq,
    felFeeGtq,
    totalFeesGtq,
    receiptNumber,
    cardBrand,
    cardLast4,
    cardLabel,
  };
}

/**
 * Pure parser for Recurrente webhook payloads across checkout, payment_intent,
 * setup_intent, and subscription lifecycle events.
 */
export function parseRecurrenteWebhookPayload(
  payload: Record<string, unknown>,
  fallbackEventId: string
): ParsedRecurrenteWebhookEvent {
  const eventType =
    readNestedString(payload, [
      ["event_type"],
      ["eventType"],
      ["type"],
      ["event"],
    ])?.toLowerCase() ?? "unknown";

  const eventId =
    readNestedString(payload, [["id"], ["event_id"], ["data", "id"]]) ||
    fallbackEventId;

  const liveMode = readNestedBoolean(payload, [
    ["live_mode"],
    ["liveMode"],
    ["data", "live_mode"],
  ]);

  const userId = readNestedString(payload, [
    ["metadata", "colibri_user_id"],
    ["checkout", "metadata", "colibri_user_id"],
    ["subscription", "metadata", "colibri_user_id"],
    ["payment_intent", "metadata", "colibri_user_id"],
    ["data", "metadata", "colibri_user_id"],
    ["data", "checkout", "metadata", "colibri_user_id"],
  ]);

  const maintenanceContractId = readNestedString(payload, [
    ["metadata", "contract_id"],
    ["checkout", "metadata", "contract_id"],
    ["subscription", "metadata", "contract_id"],
    ["payment_intent", "metadata", "contract_id"],
    ["data", "metadata", "contract_id"],
    ["data", "checkout", "metadata", "contract_id"],
    ["data", "subscription", "metadata", "contract_id"],
  ]);

  const checkoutId =
    readNestedString(payload, [
      ["checkout_id"],
      ["checkout", "id"],
      ["data", "checkout_id"],
      ["data", "checkout", "id"],
    ]) ?? "";

  const metadataPurpose = (
    readNestedString(payload, [
      ["metadata", "purpose"],
      ["checkout", "metadata", "purpose"],
      ["subscription", "metadata", "purpose"],
      ["payment_intent", "metadata", "purpose"],
      ["data", "checkout", "metadata", "purpose"],
      ["data", "subscription", "metadata", "purpose"],
      ["data", "metadata", "purpose"],
    ]) ?? ""
  ).toLowerCase();

  const customerEmail =
    readNestedString(payload, [
      ["customer", "email"],
      ["user", "email"],
      ["checkout", "user", "email"],
      ["checkout", "customer", "email"],
      ["subscription", "customer", "email"],
      ["data", "customer", "email"],
      ["data", "checkout", "customer", "email"],
      ["metadata", "customer_email"],
      ["checkout", "metadata", "customer_email"],
      ["customer_email"],
    ])?.toLowerCase() ?? null;

  const providerCustomerId =
    readNestedString(payload, [
      ["customer_id"],
      ["customer", "id"],
      ["user_id"],
      ["user", "id"],
      ["checkout", "user_id"],
      ["subscription", "customer_id"],
      ["data", "customer", "id"],
    ]) ?? "";

  const providerSubscriptionId =
    readNestedString(payload, [
      ["subscription_id"],
      ["subscription", "id"],
      ["checkout", "subscription_id"],
      ["payment_intent", "subscription_id"],
      ["data", "subscription_id"],
      ["data", "subscription", "id"],
    ]) ?? "";

  const legacyIntentId = readNestedString(payload, [
    ["legacy_id"],
    ["data", "legacy_id"],
  ]);
  const nestedIntentId = readNestedString(payload, [
    ["payment_intent", "id"],
    ["intent", "id"],
    ["payment_intent_id"],
    ["intent_id"],
    ["data", "payment_intent", "id"],
    ["data", "intent", "id"],
  ]);
  const topLevelIntentId = /^(pa_|pi_|in_)/i.test(eventId) ? eventId : "";
  const checkoutLatestIntentId = readNestedString(payload, [
    ["checkout", "latest_intent", "id"],
    ["data", "checkout", "latest_intent", "id"],
  ]);

  // Prefer `legacy_id` so unified `intent.*` (`in_...`) and legacy `payment_intent.*` (`pa_...`)
  // collapse to the exact same canonical key on both initial checkouts and recurring renewals.
  const providerIntentId =
    legacyIntentId ||
    nestedIntentId ||
    topLevelIntentId ||
    checkoutLatestIntentId ||
    "";

  const taxInvoiceUrl =
    readNestedString(payload, [
      ["tax_invoice_url"],
      ["payment_intent", "tax_invoice_url"],
      ["intent", "tax_invoice_url"],
      ["checkout", "tax_invoice_url"],
      ["data", "tax_invoice_url"],
      ["data", "payment_intent", "tax_invoice_url"],
      ["invoice_url"],
      ["receipt_url"],
    ]) ?? "";

  const paymentMethodId =
    readNestedString(payload, [
      ["payment_method_id"],
      ["payment_method", "id"],
      ["checkout", "payment_method", "id"],
      ["data", "checkout", "payment_method", "id"],
      ["data", "payment_method", "id"],
    ]) ?? "";

  const productId =
    readNestedString(payload, [
      ["product_id"],
      ["product", "id"],
      ["checkout", "product_id"],
      ["subscription", "product_id"],
      ["data", "product_id"],
    ]) ?? "";

  const priceId =
    readNestedString(payload, [
      ["price_id"],
      ["price", "id"],
      ["checkout", "price_id"],
      ["subscription", "price_id"],
      ["data", "price_id"],
    ]) ?? "";

  const amountInCents = readNestedNumber(payload, [
    ["amount_in_cents"],
    ["payment_intent", "amount_in_cents"],
    ["checkout", "amount_in_cents"],
    ["subscription", "amount_in_cents"],
    ["total_in_cents"],
    ["data", "amount_in_cents"],
  ]);
  const directAmount = readNestedNumber(payload, [
    ["amount"],
    ["payment_intent", "amount"],
    ["total"],
    ["data", "amount"],
  ]);
  const amountGtq =
    amountInCents !== null && amountInCents > 0
      ? Math.round(amountInCents) / 100
      : directAmount !== null && directAmount > 0
        ? Math.round(directAmount * 100) / 100
        : null;

  const currency = (
    readNestedString(payload, [
      ["currency"],
      ["payment_intent", "currency"],
      ["checkout", "currency"],
      ["data", "currency"],
    ]) ?? "GTQ"
  ).toUpperCase();

  let normalizedKind: RecurrenteNormalizedEventKind = "ignored";
  if (
    eventType === "payment_intent.succeeded" ||
    eventType === "intent.succeeded" ||
    eventType === "subscription.payment_succeeded" ||
    eventType === "checkout.completed"
  ) {
    normalizedKind = "payment_succeeded";
  } else if (
    eventType === "payment_intent.failed" ||
    eventType === "intent.failed" ||
    eventType === "subscription.payment_failed" ||
    eventType === "subscription.past_due"
  ) {
    normalizedKind = "payment_failed";
  } else if (
    eventType === "subscription.create" ||
    eventType === "subscription.created"
  ) {
    normalizedKind = "subscription_created";
  } else if (
    eventType === "subscription.cancelled" ||
    eventType === "subscription.canceled" ||
    eventType === "subscription.cancel" ||
    eventType === "subscription.deleted"
  ) {
    normalizedKind = "subscription_cancelled";
  } else if (eventType === "setup_intent.succeeded") {
    normalizedKind = "setup_succeeded";
  }

  const paymentMeta = extractRecurrentePaymentMeta(payload);

  return {
    eventId,
    eventType,
    normalizedKind,
    liveMode,
    userId,
    maintenanceContractId,
    checkoutId,
    customerEmail,
    providerCustomerId,
    providerSubscriptionId,
    providerIntentId,
    taxInvoiceUrl,
    paymentMethodId,
    productId,
    priceId,
    metadataPurpose,
    amountGtq,
    currency,
    gatewayFeeGtq: paymentMeta.gatewayFeeGtq,
    felFeeGtq: paymentMeta.felFeeGtq,
    receiptNumber: paymentMeta.receiptNumber,
    cardLabel: paymentMeta.cardLabel,
    rawPayload: payload,
  };
}

/**
 * Pure SaaS security gate for verified Recurrente webhooks:
 * 1) Blocks sandbox (`live_mode: false`) events in production unless explicitly opted in.
 * 2) Filters out events from unrelated products on a shared Recurrente account (e.g. other `viscode` products).
 * 3) Rejects underpaid `payment_succeeded` events below the configured minimum plan price.
 */
export function validateRecurrenteEventSecurity(params: {
  event: ParsedRecurrenteWebhookEvent;
  isProduction: boolean;
  allowTestWebhooks: boolean;
  expectedPriceId?: string | null;
  expectedProductId?: string | null;
  minExpectedAmountGtq?: number;
}): RecurrenteEventSecurityResult {
  const { event, isProduction, allowTestWebhooks } = params;

  if (event.normalizedKind === "ignored") {
    return { allowed: false, action: "ignore", reason: "unsupported_event_type" };
  }

  // 1) Prevent sandbox/test events from activating real production subscriptions
  if (isProduction && !allowTestWebhooks && event.liveMode === false) {
    return { allowed: false, action: "reject", reason: "test_event_in_production" };
  }

  // 2) Multi-product isolation (if owner uses the same Recurrente account for other projects)
  const expProd = (params.expectedProductId ?? "").trim();
  const expPrice = (params.expectedPriceId ?? "").trim();
  const isTaggedForColibri = Boolean(event.userId || event.metadataPurpose === "update_card");

  if (!isTaggedForColibri) {
    if (expProd && event.productId && event.productId !== expProd) {
      return { allowed: false, action: "ignore", reason: "unrelated_product_id" };
    }
    if (expPrice && event.priceId && event.priceId !== expPrice) {
      return { allowed: false, action: "ignore", reason: "unrelated_price_id" };
    }
  }

  // 3) Minimum amount validation on successful payments (anti-tampering)
  const minAmt = params.minExpectedAmountGtq ?? 0;
  if (
    event.normalizedKind === "payment_succeeded" &&
    minAmt > 0 &&
    event.amountGtq !== null &&
    event.amountGtq + 0.01 < minAmt
  ) {
    return { allowed: false, action: "reject", reason: "amount_below_plan_minimum" };
  }

  return { allowed: true, action: "process" };
}

function getRecurrenteAuthHeaders(): Record<string, string> {
  const publicKey = (process.env.RECURRENTE_PUBLIC_KEY ?? "").trim();
  const secretKey = (process.env.RECURRENTE_SECRET_KEY ?? "").trim();
  if (!secretKey) {
    throw new Error(
      "El pago automático con tarjeta aún no está habilitado. Usa transferencia bancaria local (0% comisión)."
    );
  }
  return {
    "Content-Type": "application/json",
    "X-SECRET-KEY": secretKey,
    ...(publicKey ? { "X-PUBLIC-KEY": publicKey } : {}),
  };
}

/**
 * Creates a hosted Recurrente subscription checkout session for Colibrí Finanzas.
 * Always injects `metadata.colibri_user_id` so the webhook maps deterministically to the logged-in user.
 */
export async function createRecurrenteSubscriptionCheckout(params: {
  userId: string;
  customerEmail: string;
  customerName: string;
  amountGtq: number;
  successUrl: string;
  cancelUrl: string;
}): Promise<RecurrenteCheckoutResult> {
  const headers = getRecurrenteAuthHeaders();
  const preconfiguredPriceId = (process.env.RECURRENTE_PLAN_PRICE_ID ?? "").trim();
  const amountInCents = Math.max(100, Math.round(params.amountGtq * 100));

  const items = preconfiguredPriceId
    ? [{ price_id: preconfiguredPriceId, quantity: 1 }]
    : [
        {
          name: "Colibrí Finanzas · Plan Fundador (Mensual)",
          currency: "GTQ",
          amount_in_cents: amountInCents,
          charge_type: "recurring",
          billing_interval: "month",
          billing_interval_count: 1,
          quantity: 1,
        },
      ];

  const response = await fetch(`${RECURRENTE_API_BASE}/checkouts`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      items,
      success_url: params.successUrl,
      cancel_url: params.cancelUrl,
      metadata: {
        colibri_user_id: params.userId,
        customer_email: params.customerEmail,
        customer_name: params.customerName,
        plan_code: "founder",
      },
    }),
  });

  const body = (await response.json().catch(() => null)) as {
    id?: string;
    checkout_url?: string;
    url?: string;
    error?: string;
    message?: string;
  } | null;

  if (!response.ok) {
    throw new Error(
      body?.error ||
        body?.message ||
        `No se pudo crear el checkout con tarjeta (HTTP ${response.status}).`
    );
  }

  const checkoutUrl = body?.checkout_url || body?.url || "";
  if (!checkoutUrl) {
    throw new Error("Recurrente no devolvió un enlace de checkout válido.");
  }

  return {
    checkoutId: body?.id || "",
    checkoutUrl,
  };
}

/**
 * Creates a hosted Recurrente recurring checkout session for an external client's
 * maintenance contract (inline item, no pre-created Recurrente product required).
 * Injects `metadata.purpose = "client_maintenance"` and `metadata.contract_id`
 * so the shared webhook routes events deterministically to the maintenance ledger.
 */
export async function createRecurrenteMaintenanceCheckout(params: {
  contractId: string;
  clientName: string;
  clientEmail: string;
  projectName: string;
  amount: number;
  currency: "GTQ" | "USD";
  intervalDays: number;
  successUrl: string;
  cancelUrl: string;
}): Promise<RecurrenteCheckoutResult> {
  const headers = getRecurrenteAuthHeaders();
  const amountInCents = Math.max(100, Math.round(params.amount * 100));
  const intervalDays = Math.max(7, Math.min(365, Math.round(params.intervalDays)));
  const itemName =
    `Mantenimiento ${params.projectName} (cada ${intervalDays} días)`.slice(0, 120);

  const response = await fetch(`${RECURRENTE_API_BASE}/checkouts`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      items: [
        {
          name: itemName,
          currency: params.currency,
          amount_in_cents: amountInCents,
          charge_type: "recurring",
          billing_interval: "day",
          billing_interval_count: intervalDays,
          quantity: 1,
        },
      ],
      success_url: params.successUrl,
      cancel_url: params.cancelUrl,
      metadata: {
        purpose: "client_maintenance",
        contract_id: params.contractId,
        customer_email: params.clientEmail,
        customer_name: params.clientName,
        project_name: params.projectName,
      },
    }),
  });

  const body = (await response.json().catch(() => null)) as {
    id?: string;
    checkout_url?: string;
    url?: string;
    error?: string;
    message?: string;
  } | null;

  if (!response.ok) {
    throw new Error(
      body?.error ||
        body?.message ||
        `No se pudo crear el checkout de mantenimiento en Recurrente (HTTP ${response.status}).`
    );
  }

  const checkoutUrl = body?.checkout_url || body?.url || "";
  if (!checkoutUrl) {
    throw new Error("Recurrente no devolvió un enlace de checkout válido.");
  }

  return {
    checkoutId: body?.id || "",
    checkoutUrl,
  };
}

/**
 * Schedules cancellation at the end of the current paid period in Recurrente
 * (falls back to DELETE if PUT cancel_at_period_end is unavailable on the account version).
 */
export async function cancelRecurrenteSubscriptionAtPeriodEnd(
  subscriptionId: string
): Promise<{ mode: "period_end" | "immediate" }> {
  const cleanId = subscriptionId.trim();
  if (!cleanId) {
    throw new Error("No existe una suscripción de tarjeta vinculada.");
  }
  const headers = getRecurrenteAuthHeaders();

  const putRes = await fetch(
    `${RECURRENTE_API_BASE}/subscriptions/${encodeURIComponent(cleanId)}`,
    {
      method: "PUT",
      headers,
      body: JSON.stringify({ cancel_at_period_end: true }),
    }
  );
  if (putRes.ok) {
    return { mode: "period_end" };
  }

  // Fallback to immediate cancel endpoint if account only supports DELETE
  const delRes = await fetch(
    `${RECURRENTE_API_BASE}/subscriptions/${encodeURIComponent(cleanId)}`,
    {
      method: "DELETE",
      headers,
    }
  );
  if (delRes.ok) {
    return { mode: "immediate" };
  }

  const errBody = (await delRes.json().catch(() => null)) as {
    error?: string;
    message?: string;
  } | null;
  throw new Error(
    errBody?.error ||
      errBody?.message ||
      `No se pudo cancelar la suscripción en Recurrente (HTTP ${delRes.status}).`
  );
}

/**
 * Creates a PCI-safe Recurrente setup checkout (`mode: "setup"`) so a subscriber
 * can tokenize a new card without exposing card details to our servers.
 */
export async function createRecurrenteCardSetupCheckout(params: {
  userId: string;
  customerEmail: string;
  providerCustomerId?: string;
  successUrl: string;
  cancelUrl: string;
}): Promise<RecurrenteCheckoutResult> {
  const headers = getRecurrenteAuthHeaders();

  const response = await fetch(`${RECURRENTE_API_BASE}/checkouts`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      mode: "setup",
      ...(params.providerCustomerId ? { user_id: params.providerCustomerId } : {}),
      success_url: params.successUrl,
      cancel_url: params.cancelUrl,
      metadata: {
        colibri_user_id: params.userId,
        customer_email: params.customerEmail,
        purpose: "update_card",
      },
    }),
  });

  const body = (await response.json().catch(() => null)) as {
    id?: string;
    checkout_url?: string;
    url?: string;
    error?: string;
    message?: string;
  } | null;

  if (!response.ok) {
    throw new Error(
      body?.error ||
        body?.message ||
        `No se pudo iniciar la actualización de tarjeta (HTTP ${response.status}).`
    );
  }

  const checkoutUrl = body?.checkout_url || body?.url || "";
  if (!checkoutUrl) {
    throw new Error("Recurrente no devolvió un enlace válido para actualizar tarjeta.");
  }

  return {
    checkoutId: body?.id || "",
    checkoutUrl,
  };
}

/**
 * Attaches a newly tokenized `payment_method_id` to an existing Recurrente subscription.
 */
export async function updateRecurrenteSubscriptionPaymentMethod(
  subscriptionId: string,
  paymentMethodId: string
): Promise<void> {
  const cleanSub = subscriptionId.trim();
  const cleanPm = paymentMethodId.trim();
  if (!cleanSub || !cleanPm) return;

  const headers = getRecurrenteAuthHeaders();
  const res = await fetch(
    `${RECURRENTE_API_BASE}/subscriptions/${encodeURIComponent(cleanSub)}`,
    {
      method: "PUT",
      headers,
      body: JSON.stringify({ payment_method_id: cleanPm }),
    }
  );
  if (!res.ok) {
    const errBody = (await res.json().catch(() => null)) as {
      error?: string;
      message?: string;
    } | null;
    throw new Error(
      errBody?.error ||
        errBody?.message ||
        `No se pudo vincular la nueva tarjeta en Recurrente (HTTP ${res.status}).`
    );
  }
}

/**
 * Fetches `tax_invoice_url` (Guatemala SAT FEL PDF) from Recurrente for a payment intent.
 * Recurrente certifies FEL asynchronously (~1-2s after payment), so webhook payloads can
 * initially carry `tax_invoice_url: null`.
 */
export async function fetchRecurrenteIntentInvoiceUrl(
  intentId: string
): Promise<string | null> {
  const cleanId = intentId.trim();
  if (!cleanId || !isRecurrenteConfigured()) return null;

  try {
    const headers = getRecurrenteAuthHeaders();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(
      `${RECURRENTE_API_BASE}/intents/${encodeURIComponent(cleanId)}`,
      {
        method: "GET",
        headers,
        signal: controller.signal,
        cache: "no-store",
      }
    ).finally(() => clearTimeout(timer));

    if (!res.ok) return null;
    const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return null;

    const url = readNestedString(body, [
      ["tax_invoice_url"],
      ["payment_intent", "tax_invoice_url"],
      ["data", "tax_invoice_url"],
      ["invoice_url"],
      ["receipt_url"],
    ]);
    if (!url) return null;
    try {
      const parsed = new URL(url);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        return parsed.toString().slice(0, 500);
      }
    } catch {
      return null;
    }
    return null;
  } catch {
    return null;
  }
}
