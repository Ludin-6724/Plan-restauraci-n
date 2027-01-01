import type {
  ClientMaintenanceContract,
  ClientMaintenanceEventKind,
  ClientMaintenanceStatus,
  ClientMaintenanceSummary,
} from "../types";

export const MAINTENANCE_WEBHOOK_PURPOSE = "client_maintenance";

const YMD_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const LOCAL_DEV_ORIGIN_RE = /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d{1,5})?$/i;

export interface MaintenanceEventRoutingShape {
  metadataPurpose: string;
  maintenanceContractId: string | null;
  providerSubscriptionId: string;
  userId?: string | null;
}

/**
 * Pure routing check: determines whether a parsed Recurrente webhook event
 * belongs to the client-maintenance flow rather than the Colibrí SaaS flow.
 *
 * The subscription-ID fallback is essential because recurring renewal webhooks
 * from Recurrente may omit the initial checkout metadata.
 */
export function isMaintenanceEvent(
  event: MaintenanceEventRoutingShape,
  hasContractForSubscription: boolean
): boolean {
  if (event.metadataPurpose.trim().toLowerCase() === MAINTENANCE_WEBHOOK_PURPOSE) {
    return true;
  }
  if (Boolean(event.maintenanceContractId && event.maintenanceContractId.trim())) {
    return true;
  }
  if (
    Boolean(event.providerSubscriptionId && event.providerSubscriptionId.trim()) &&
    hasContractForSubscription
  ) {
    return true;
  }
  return false;
}

/**
 * Returns today's YYYY-MM-DD calendar date in Guatemala time (UTC-6, no DST).
 */
export function todayInGuatemala(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Guatemala",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "01";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/**
 * Pure calendar day addition on a YYYY-MM-DD string using UTC math so
 * month lengths, year rollovers, and leap years (e.g. 2028-02-29) stay exact.
 */
export function addDaysToYmd(ymd: string, days: number): string {
  const match = YMD_RE.exec(ymd.trim());
  if (!match) {
    throw new Error(`Invalid YYYY-MM-DD date: "${ymd}"`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const baseMs = Date.UTC(year, month - 1, day);
  const next = new Date(baseMs + Math.round(days) * 86_400_000);
  const y = next.getUTCFullYear();
  const m = String(next.getUTCMonth() + 1).padStart(2, "0");
  const d = String(next.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Computes the next billing due date for a recurring N-day maintenance cycle:
 * - First payment anchors the cycle to `paymentYmd + intervalDays`.
 * - Renewals anchor to `previousDueYmd + intervalDays` so a retried charge paid
 *   a few days late does not drift the billing schedule.
 * - If a renewal occurs more than a full cycle late (so `previousDueYmd + intervalDays <= paymentYmd`),
 *   anchors forward from `paymentYmd + intervalDays` to avoid scheduling an already-past due date.
 */
export function computeNextDueDate(params: {
  isFirstPayment: boolean;
  paymentYmd: string;
  previousDueYmd: string | null | undefined;
  intervalDays: number;
}): string {
  const interval = Math.max(7, Math.min(365, Math.round(params.intervalDays)));
  if (params.isFirstPayment || !params.previousDueYmd || !YMD_RE.test(params.previousDueYmd)) {
    return addDaysToYmd(params.paymentYmd, interval);
  }
  const anchored = addDaysToYmd(params.previousDueYmd, interval);
  if (anchored <= params.paymentYmd) {
    return addDaysToYmd(params.paymentYmd, interval);
  }
  return anchored;
}

export type PaidAmountEvaluation = "exact" | "over" | "under" | "unknown";

/**
 * Compares the amount reported by Recurrente against the contract's expected amount
 * using a 1-cent tolerance for floating point rounding.
 */
export function evaluatePaidAmount(
  paid: number | null | undefined,
  expected: number
): PaidAmountEvaluation {
  if (paid === null || paid === undefined || !Number.isFinite(paid) || paid <= 0) {
    return "unknown";
  }
  const diff = Math.round((paid - expected) * 100) / 100;
  if (Math.abs(diff) <= 0.01) return "exact";
  return diff > 0 ? "over" : "under";
}

/**
 * Computes the next contract status after processing a maintenance webhook event.
 * `subscription_created` intentionally keeps the current status so a contract only
 * flips to `active` once an actual `payment_succeeded` event is confirmed.
 */
export function nextContractStatus(
  current: ClientMaintenanceStatus,
  kind: ClientMaintenanceEventKind
): ClientMaintenanceStatus {
  switch (kind) {
    case "payment_succeeded":
      return "active";
    case "payment_failed":
      return "past_due";
    case "subscription_cancelled":
      return "cancelled";
    case "subscription_created":
    case "ignored":
    default:
      return current;
  }
}

/**
 * Evaluates whether a SaaS tenant should currently be granted full workspace access
 * and resolves the effective status (flipping expired `trialing` to `pending_activation`).
 */
export function evaluateTenantAccess(params: {
  status: ClientMaintenanceStatus;
  trialEndsAt: string | null | undefined;
  now?: Date;
}): {
  effectiveStatus: ClientMaintenanceStatus;
  accessAllowed: boolean;
} {
  const nowMs = (params.now ?? new Date()).getTime();
  if (params.status === "active") {
    return { effectiveStatus: "active", accessAllowed: true };
  }
  if (params.status === "trialing") {
    const endMs = params.trialEndsAt ? Date.parse(params.trialEndsAt) : NaN;
    if (Number.isFinite(endMs) && nowMs < endMs) {
      return { effectiveStatus: "trialing", accessAllowed: true };
    }
    return { effectiveStatus: "pending_activation", accessAllowed: false };
  }
  return { effectiveStatus: params.status, accessAllowed: false };
}

/**
 * Normalizes a URL-safe slug for a connected SaaS app (e.g. "Granja La Bendición" -> "granja-la-bendicion").
 */
export function normalizeAppSlug(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 63);
}

/**
 * Normalizes and validates an allowed client-app return origin (e.g. `https://client-app.vercel.app`).
 * Rejects credentials, paths, query strings, and non-HTTPS schemes (except localhost when opted in).
 */
export function normalizeAllowedOrigin(
  raw: string | null | undefined,
  options?: { allowLocalHttp?: boolean }
): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.username || parsed.password) return null;
    if (parsed.pathname !== "/" && parsed.pathname !== "") return null;
    if (parsed.search || parsed.hash) return null;

    const origin = parsed.origin.toLowerCase();
    if (parsed.protocol === "https:") {
      return origin;
    }
    if (
      options?.allowLocalHttp &&
      parsed.protocol === "http:" &&
      LOCAL_DEV_ORIGIN_RE.test(origin)
    ) {
      return origin;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Validates that a checkout `success_url` or `cancel_url` sent by the client app
 * is a safe HTTPS URL matching the contract's registered `allowed_return_origin`.
 */
export function validateReturnUrl(
  rawUrl: string,
  allowedOrigin: string,
  options?: { allowLocalHttp?: boolean }
): { ok: true; url: string } | { ok: false; reason: string } {
  const normalizedAllowed = normalizeAllowedOrigin(allowedOrigin, options);
  if (!normalizedAllowed) {
    return {
      ok: false,
      reason: "Contract does not have a valid allowed_return_origin configured.",
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, reason: "Return URL is malformed." };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, reason: "Return URL cannot contain credentials." };
  }

  const isHttps = parsed.protocol === "https:";
  const isAllowedLocal =
    Boolean(options?.allowLocalHttp) &&
    parsed.protocol === "http:" &&
    LOCAL_DEV_ORIGIN_RE.test(parsed.origin.toLowerCase());

  if (!isHttps && !isAllowedLocal) {
    return { ok: false, reason: "Return URL must use HTTPS." };
  }

  if (parsed.origin.toLowerCase() !== normalizedAllowed) {
    return {
      ok: false,
      reason: "Return URL origin does not match contract allowed_return_origin.",
    };
  }

  return { ok: true, url: parsed.toString() };
}

/**
 * Keeps only valid HTTPS invoice URLs up to 1000 characters.
 */
export function normalizeSafeInvoiceUrl(raw: string | null | undefined): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed || trimmed.length > 1000) return "";
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return "";
    if (parsed.username || parsed.password) return "";
    return parsed.toString();
  } catch {
    return "";
  }
}

/**
 * Aggregates KPI metrics across an owner's maintenance contracts.
 * Evaluates real-time trial expiration via `evaluateTenantAccess` so expired trials
 * are never falsely counted as active trials.
 * Recurring totals are normalized to a 30-day equivalent (`amount * (30 / billing_interval_days)`).
 */
export function computeMaintenanceSummary(
  contracts: ClientMaintenanceContract[],
  now: Date = new Date()
): ClientMaintenanceSummary {
  let activeCount = 0;
  let trialingCount = 0;
  let expiredTrialCount = 0;
  let pendingCount = 0;
  let pastDueCount = 0;
  let cancelledCount = 0;
  let recurring30dGtq = 0;
  let recurring30dUsd = 0;
  let nextDueDate: string | null = null;
  let nextDueClient: string | null = null;

  for (const c of contracts) {
    const { effectiveStatus } = evaluateTenantAccess({
      status: c.status,
      trialEndsAt: c.trial_ends_at,
      now,
    });
    const isExpiredTrial =
      c.status === "trialing" && effectiveStatus === "pending_activation";

    if (effectiveStatus === "active") {
      activeCount += 1;
      const normalized =
        Math.round(c.amount * (30 / Math.max(1, c.billing_interval_days)) * 100) /
        100;
      if (c.currency === "USD") {
        recurring30dUsd = Math.round((recurring30dUsd + normalized) * 100) / 100;
      } else {
        recurring30dGtq = Math.round((recurring30dGtq + normalized) * 100) / 100;
      }
    } else if (effectiveStatus === "trialing") {
      trialingCount += 1;
    } else if (effectiveStatus === "pending_activation") {
      pendingCount += 1;
      if (isExpiredTrial) expiredTrialCount += 1;
    } else if (effectiveStatus === "past_due") {
      pastDueCount += 1;
    } else if (effectiveStatus === "cancelled") {
      cancelledCount += 1;
    }

    if (effectiveStatus !== "cancelled" && c.next_due_date) {
      if (!nextDueDate || c.next_due_date < nextDueDate) {
        nextDueDate = c.next_due_date;
        nextDueClient = c.client_name;
      }
    }
  }

  return {
    totalContracts: contracts.length,
    activeCount,
    trialingCount,
    expiredTrialCount,
    pendingCount,
    pastDueCount,
    cancelledCount,
    recurring30dGtq,
    recurring30dUsd,
    nextDueDate,
    nextDueClient,
  };
}
