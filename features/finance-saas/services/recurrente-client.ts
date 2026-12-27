import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

const RECURRENTE_API_BASE = "https://app.recurrente.com/api";
const DEFAULT_TIMESTAMP_TOLERANCE_SECONDS = 300; // 5 minutes

export interface RecurrenteCheckoutResult {
  checkoutId: string;
  checkoutUrl: string;
}

export interface ParsedRecurrenteWebhookEvent {
  eventId: string;
  eventType: string;
  normalizedKind:
    | "payment_succeeded"
    | "payment_failed"
    | "subscription_cancelled"
    | "ignored";
  userId: string | null;
  customerEmail: string | null;
  providerCustomerId: string;
  providerSubscriptionId: string;
  amountGtq: number | null;
  currency: string;
  rawPayload: Record<string, unknown>;
}

export function isRecurrenteConfigured(): boolean {
  const pub = (process.env.RECURRENTE_PUBLIC_KEY ?? "").trim();
  const sec = (process.env.RECURRENTE_SECRET_KEY ?? "").trim();
  const webhook = (process.env.RECURRENTE_WEBHOOK_SECRET ?? "").trim();
  return Boolean(pub && sec && webhook);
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

  // Header can hold space-delimited versioned signatures like "v1,<b64> v1,<b64>"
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

function readNestedString(obj: unknown, paths: string[][]): string | null {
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
    if (typeof cur === "string" && cur.trim()) return cur.trim();
  }
  return null;
}

function readNestedNumber(obj: unknown, paths: string[][]): number | null {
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
    if (typeof cur === "number" && Number.isFinite(cur)) return cur;
    if (typeof cur === "string" && cur.trim() !== "" && Number.isFinite(Number(cur))) {
      return Number(cur);
    }
  }
  return null;
}

/**
 * Pure parser for Recurrente webhook payloads across checkout, payment_intent, and subscription events.
 */
export function parseRecurrenteWebhookPayload(
  payload: Record<string, unknown>,
  fallbackEventId: string
): ParsedRecurrenteWebhookEvent {
  const eventType =
    readNestedString(payload, [["event_type"], ["type"], ["event"]])?.toLowerCase() ??
    "unknown";

  const eventId =
    readNestedString(payload, [["id"], ["event_id"]]) || fallbackEventId;

  const userId = readNestedString(payload, [
    ["metadata", "colibri_user_id"],
    ["checkout", "metadata", "colibri_user_id"],
    ["subscription", "metadata", "colibri_user_id"],
    ["payment_intent", "metadata", "colibri_user_id"],
    ["data", "metadata", "colibri_user_id"],
  ]);

  const customerEmail =
    readNestedString(payload, [
      ["customer", "email"],
      ["user", "email"],
      ["checkout", "user", "email"],
      ["checkout", "customer", "email"],
      ["subscription", "customer", "email"],
      ["metadata", "customer_email"],
      ["customer_email"],
    ])?.toLowerCase() ?? null;

  const providerCustomerId =
    readNestedString(payload, [
      ["customer_id"],
      ["customer", "id"],
      ["user", "id"],
      ["checkout", "user_id"],
      ["subscription", "customer_id"],
    ]) ?? "";

  const providerSubscriptionId =
    readNestedString(payload, [
      ["subscription_id"],
      ["subscription", "id"],
      ["checkout", "subscription_id"],
      ["payment_intent", "subscription_id"],
    ]) ?? "";

  const amountInCents = readNestedNumber(payload, [
    ["amount_in_cents"],
    ["payment_intent", "amount_in_cents"],
    ["checkout", "amount_in_cents"],
    ["subscription", "amount_in_cents"],
    ["total_in_cents"],
  ]);
  const directAmount = readNestedNumber(payload, [
    ["amount"],
    ["payment_intent", "amount"],
    ["total"],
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
    ]) ?? "GTQ"
  ).toUpperCase();

  let normalizedKind: ParsedRecurrenteWebhookEvent["normalizedKind"] = "ignored";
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
    eventType === "subscription.cancelled" ||
    eventType === "subscription.canceled" ||
    eventType === "subscription.deleted"
  ) {
    normalizedKind = "subscription_cancelled";
  }

  return {
    eventId,
    eventType,
    normalizedKind,
    userId,
    customerEmail,
    providerCustomerId,
    providerSubscriptionId,
    amountGtq,
    currency,
    rawPayload: payload,
  };
}

/**
 * Creates a hosted Recurrente subscription checkout session for Colibrí Finanzas.
 * Supports either a pre-configured `RECURRENTE_PLAN_PRICE_ID` (recommended in Recurrente Dashboard)
 * or an inline recurring item payload in GTQ.
 */
export async function createRecurrenteSubscriptionCheckout(params: {
  userId: string;
  customerEmail: string;
  customerName: string;
  amountGtq: number;
  successUrl: string;
  cancelUrl: string;
}): Promise<RecurrenteCheckoutResult> {
  const publicKey = (process.env.RECURRENTE_PUBLIC_KEY ?? "").trim();
  const secretKey = (process.env.RECURRENTE_SECRET_KEY ?? "").trim();
  if (!publicKey || !secretKey) {
    throw new Error(
      "El pago automático con tarjeta aún no está habilitado. Usa transferencia bancaria local (0% comisión)."
    );
  }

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
    headers: {
      "Content-Type": "application/json",
      "X-PUBLIC-KEY": publicKey,
      "X-SECRET-KEY": secretKey,
    },
    body: JSON.stringify({
      items,
      success_url: params.successUrl,
      cancel_url: params.cancelUrl,
      user_id: undefined,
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
