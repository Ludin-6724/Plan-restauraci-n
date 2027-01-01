import {
  PAID_PERIOD_DAYS,
  PLAN_AI_BUDGET_GTQ,
  PROVISIONAL_PASS_HOURS,
  type FinanceSubscription,
  type SubscriptionAccessEvaluation,
} from "../types";

export const AI_QUOTA_ALERT_THRESHOLD_PCT = 80;
export const DEFAULT_USD_TO_GTQ_RATE = 7.75;
const GUATEMALA_UTC_OFFSET_HOURS = 6; // America/Guatemala is fixed UTC-6 year-round (no DST)
const GUATEMALA_OFFSET_MS = GUATEMALA_UTC_OFFSET_HOURS * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const MONTH_KEY_RE = /^(\d{4})-(\d{2})$/;

function toGuatemalaYmdFromMs(ms: number): string {
  return new Date(ms - GUATEMALA_OFFSET_MS).toISOString().slice(0, 10);
}

export interface SubscriberUsageWindow {
  mode: "paid_cycle" | "trial_cycle" | "provisional_cycle" | "calendar_month";
  cycleKey: string;
  windowStartIso: string;
  resetsAtIso: string;
}

/**
 * Resolves the exact AI usage & budget window anchored to the subscriber's active
 * billing or trial cycle (preventing trial-to-paid carryover and calendar-flip double budgets).
 *
 * - Paid: anchored at `last_payment_at` (rolled in 30-day slices if multi-month/prepaid)
 *   until `current_period_end`. Paying/renewing immediately resets usage to 0%.
 * - Provisional 48h pass: `[provisional_until - 48h, provisional_until]`.
 * - Trial: full 14-day trial `[created_at, trial_ends_at]`.
 * - Expired: falls back to Guatemala calendar month boundaries.
 */
export function resolveSubscriberUsageWindow(
  sub: Pick<
    FinanceSubscription,
    | "created_at"
    | "trial_ends_at"
    | "last_payment_at"
    | "current_period_end"
    | "provisional_until"
  >,
  access: Pick<SubscriptionAccessEvaluation, "effectiveTier">,
  now: Date = new Date()
): SubscriberUsageWindow {
  const nowMs = now.getTime();
  const sliceMs = PAID_PERIOD_DAYS * DAY_MS;

  if (access.effectiveTier === "paid") {
    const periodEndMs = sub.current_period_end
      ? Date.parse(sub.current_period_end)
      : NaN;
    const lastPayMs = sub.last_payment_at ? Date.parse(sub.last_payment_at) : NaN;
    const createdMs = Date.parse(sub.created_at);

    let baseStartMs: number;
    if (Number.isFinite(lastPayMs) && lastPayMs <= nowMs) {
      baseStartMs = lastPayMs;
    } else if (Number.isFinite(periodEndMs)) {
      baseStartMs = periodEndMs - sliceMs;
      if (Number.isFinite(createdMs) && baseStartMs < createdMs) {
        baseStartMs = createdMs;
      }
    } else if (Number.isFinite(createdMs)) {
      baseStartMs = createdMs;
    } else {
      const cal = getGuatemalaMonthBoundaries(now);
      return {
        mode: "calendar_month",
        cycleKey: cal.monthKey,
        windowStartIso: cal.monthStartIso,
        resetsAtIso: cal.resetsAtIso,
      };
    }

    const elapsedMs = Math.max(0, nowMs - baseStartMs);
    const sliceIndex = Math.floor(elapsedMs / sliceMs);
    const windowStartMs = baseStartMs + sliceIndex * sliceMs;
    const candidateEndMs = windowStartMs + sliceMs;
    const resetsAtMs =
      Number.isFinite(periodEndMs) && periodEndMs > windowStartMs
        ? Math.min(candidateEndMs, periodEndMs)
        : candidateEndMs;

    return {
      mode: "paid_cycle",
      cycleKey: `paid:${toGuatemalaYmdFromMs(windowStartMs)}`,
      windowStartIso: new Date(windowStartMs).toISOString(),
      resetsAtIso: new Date(resetsAtMs).toISOString(),
    };
  }

  if (access.effectiveTier === "provisional") {
    const provEndMs = sub.provisional_until
      ? Date.parse(sub.provisional_until)
      : NaN;
    if (Number.isFinite(provEndMs)) {
      const createdMs = Date.parse(sub.created_at);
      const rawStartMs = provEndMs - PROVISIONAL_PASS_HOURS * 3_600_000;
      const windowStartMs = Number.isFinite(createdMs)
        ? Math.max(createdMs, rawStartMs)
        : rawStartMs;
      return {
        mode: "provisional_cycle",
        cycleKey: `prov:${toGuatemalaYmdFromMs(windowStartMs)}`,
        windowStartIso: new Date(windowStartMs).toISOString(),
        resetsAtIso: new Date(provEndMs).toISOString(),
      };
    }
  }

  if (access.effectiveTier === "trial") {
    const createdMs = Date.parse(sub.created_at);
    const trialEndMs = sub.trial_ends_at ? Date.parse(sub.trial_ends_at) : NaN;
    if (Number.isFinite(createdMs) && Number.isFinite(trialEndMs)) {
      return {
        mode: "trial_cycle",
        cycleKey: `trial:${toGuatemalaYmdFromMs(createdMs)}`,
        windowStartIso: new Date(createdMs).toISOString(),
        resetsAtIso: new Date(trialEndMs).toISOString(),
      };
    }
  }

  const cal = getGuatemalaMonthBoundaries(now);
  return {
    mode: "calendar_month",
    cycleKey: cal.monthKey,
    windowStartIso: cal.monthStartIso,
    resetsAtIso: cal.resetsAtIso,
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Computes exact UTC ISO boundaries for a calendar month in America/Guatemala (UTC-6).
 * Example: `2026-12` -> `2026-12-01T06:00:00.000Z` .. `2027-01-01T06:00:00.000Z`.
 * Prevents premature month resets during the last 6 hours of the month (18:00-23:59 GT).
 */
export function getGuatemalaMonthBoundaries(
  monthKeyOrDate: string | Date = new Date()
): {
  monthKey: string;
  monthStartIso: string;
  resetsAtIso: string;
} {
  let year: number;
  let monthIndex0: number;

  if (typeof monthKeyOrDate === "string") {
    const match = MONTH_KEY_RE.exec(monthKeyOrDate.trim());
    if (match) {
      year = Number(match[1]);
      monthIndex0 = Number(match[2]) - 1;
    } else {
      const parsed = new Date(monthKeyOrDate);
      const gt = new Date(
        (Number.isNaN(parsed.getTime()) ? Date.now() : parsed.getTime()) -
          GUATEMALA_OFFSET_MS
      );
      year = gt.getUTCFullYear();
      monthIndex0 = gt.getUTCMonth();
    }
  } else {
    const gt = new Date(monthKeyOrDate.getTime() - GUATEMALA_OFFSET_MS);
    year = gt.getUTCFullYear();
    monthIndex0 = gt.getUTCMonth();
  }

  const monthStart = new Date(
    Date.UTC(year, monthIndex0, 1, GUATEMALA_UTC_OFFSET_HOURS, 0, 0, 0)
  );
  const nextMonthStart = new Date(
    Date.UTC(year, monthIndex0 + 1, 1, GUATEMALA_UTC_OFFSET_HOURS, 0, 0, 0)
  );
  const monthKey = `${year}-${String(monthIndex0 + 1).padStart(2, "0")}`;

  return {
    monthKey,
    monthStartIso: monthStart.toISOString(),
    resetsAtIso: nextMonthStart.toISOString(),
  };
}

/**
 * Returns the UTC ISO timestamp for 00:00:00 America/Guatemala of `now`'s local day.
 */
export function getGuatemalaDayStartIso(now: Date = new Date()): string {
  const gt = new Date(now.getTime() - GUATEMALA_OFFSET_MS);
  const dayStart = new Date(
    Date.UTC(
      gt.getUTCFullYear(),
      gt.getUTCMonth(),
      gt.getUTCDate(),
      GUATEMALA_UTC_OFFSET_HOURS,
      0,
      0,
      0
    )
  );
  return dayStart.toISOString();
}

/**
 * Resolves a subscriber's effective monthly Gemini AI cost budget in GTQ.
 * - Custom positive override (`monthly_ai_budget_gtq`) takes precedence.
 * - Otherwise defaults to tier cap: Q5.00 paid, Q1.50 provisional, Q1.00 trial, Q0 expired.
 */
export function resolveSubscriberMonthlyBudgetGtq(
  effectiveTier: SubscriptionAccessEvaluation["effectiveTier"],
  customBudgetGtq?: number | null
): number {
  if (effectiveTier === "expired") return 0;
  if (
    typeof customBudgetGtq === "number" &&
    Number.isFinite(customBudgetGtq) &&
    customBudgetGtq > 0
  ) {
    return round2(customBudgetGtq);
  }
  if (effectiveTier === "paid") return PLAN_AI_BUDGET_GTQ.paid;
  if (effectiveTier === "provisional") return PLAN_AI_BUDGET_GTQ.provisional;
  return PLAN_AI_BUDGET_GTQ.trial;
}

/**
 * Converts USD Gemini cost into GTQ using the configured FX rate (default Q7.75/USD).
 */
export function convertAiUsdToGtq(
  costUsd: number,
  fxUsdToGtq: number = DEFAULT_USD_TO_GTQ_RATE
): number {
  if (!Number.isFinite(costUsd) || costUsd <= 0) return 0;
  const safeFx =
    Number.isFinite(fxUsdToGtq) && fxUsdToGtq > 0
      ? fxUsdToGtq
      : DEFAULT_USD_TO_GTQ_RATE;
  return round2(costUsd * safeFx);
}

/**
 * Computes monthly AI budget consumption percentage (0..100).
 * Uses exact integer-scaled comparison for boundary precision.
 */
export function computeAiBudgetUsagePct(
  costGtq: number,
  budgetGtq: number
): {
  usagePct: number;
  remainingPct: number;
  exactPct: number;
} {
  if (!Number.isFinite(budgetGtq) || budgetGtq <= 0) {
    return { usagePct: 100, remainingPct: 0, exactPct: 100 };
  }
  const safeCost = Number.isFinite(costGtq) && costGtq > 0 ? costGtq : 0;
  const rawPct = (safeCost / budgetGtq) * 100;
  const exactPct = Math.min(100, Math.round(rawPct * 10) / 10);
  const usagePct = Math.min(100, Math.round(rawPct));
  return {
    usagePct,
    remainingPct: Math.max(0, 100 - usagePct),
    exactPct,
  };
}

/**
 * Evaluates whether a subscriber crossed the alert threshold (default 80%)
 * of their monthly GTQ Gemini AI budget.
 */
export function evaluateAiBudgetThreshold(params: {
  costGtq: number;
  budgetGtq: number;
  thresholdPct?: number;
}): {
  crossed: boolean;
  usagePct: number;
  exactPct: number;
  remainingGtq: number;
} {
  const threshold = params.thresholdPct ?? AI_QUOTA_ALERT_THRESHOLD_PCT;
  if (!Number.isFinite(params.budgetGtq) || params.budgetGtq <= 0) {
    return { crossed: false, usagePct: 0, exactPct: 0, remainingGtq: 0 };
  }
  const safeCost =
    Number.isFinite(params.costGtq) && params.costGtq > 0 ? params.costGtq : 0;
  const { usagePct, exactPct } = computeAiBudgetUsagePct(
    safeCost,
    params.budgetGtq
  );
  // Compare in cents to avoid floating-point drift at exact boundaries (e.g. Q4.00 / Q5.00 = 80%)
  const costCents = Math.round(safeCost * 100);
  const budgetCents = Math.round(params.budgetGtq * 100);
  const crossed = costCents * 100 >= budgetCents * threshold;
  const remainingGtq = round2(Math.max(0, params.budgetGtq - safeCost));

  return {
    crossed,
    usagePct,
    exactPct,
    remainingGtq,
  };
}

export function formatCompactTokenCount(tokens: number): string {
  const safe = Number.isFinite(tokens) && tokens > 0 ? Math.round(tokens) : 0;
  if (safe >= 1_000_000) return `${(safe / 1_000_000).toFixed(2)}M`;
  if (safe >= 1_000) return `${(safe / 1_000).toFixed(1)}k`;
  return String(safe);
}

/**
 * Formats owner-only 80% subscriber AI consumption alert copy
 * (includes real GTQ/USD cost, token volume, and comparison against plan price).
 */
export function buildOwnerAiQuota80AlertCopy(params: {
  customerName: string;
  monthKey: string;
  usagePct: number;
  costGtq: number;
  budgetGtq: number;
  costUsd: number;
  totalTokens: number;
  chatUsed: number;
  ocrUsed: number;
  coachUsed: number;
  planPriceGtq: number;
  effectiveTier: SubscriptionAccessEvaluation["effectiveTier"];
}): {
  title: string;
  body: string;
  emailLines: string[];
} {
  const who = params.customerName.trim() || "Cliente Colibrí";
  const tierLabel =
    params.effectiveTier === "paid"
      ? `Plan Q${params.planPriceGtq.toFixed(0)}/mes`
      : params.effectiveTier === "provisional"
        ? "Pase provisional 48h"
        : "Prueba gratis";
  const tokLabel = formatCompactTokenCount(params.totalTokens);
  const featureSummary = `${params.chatUsed} chat · ${params.ocrUsed} OCR · ${params.coachUsed} coach`;
  const cycleDisplay = params.monthKey.startsWith("paid:")
    ? `ciclo desde ${params.monthKey.slice(5)}`
    : params.monthKey.startsWith("trial:")
      ? `prueba desde ${params.monthKey.slice(6)}`
      : params.monthKey.startsWith("prov:")
        ? `pase desde ${params.monthKey.slice(5)}`
        : params.monthKey;

  const title = `Consumo IA al ${params.usagePct}% · ${who}`;
  const body = `Lleva Q${params.costGtq.toFixed(2)} de Q${params.budgetGtq.toFixed(2)} (${params.usagePct}%) en ${cycleDisplay} · ${tokLabel} tok (${featureSummary}) · ${tierLabel}.`;

  const emailLines = [
    `${who} alcanzó el ${params.usagePct}% de su presupuesto de Colibrí IA (${cycleDisplay}).`,
    `Costo Gemini acumulado: Q${params.costGtq.toFixed(2)} / Q${params.budgetGtq.toFixed(2)} (US$${params.costUsd.toFixed(4)}) · ${tokLabel} tokens totales.`,
    `Desglose de uso: ${featureSummary} · Suscripción: ${tierLabel}.`,
    "Esta alerta es privada solo para ti. Si deseas darle más capacidad antes de que llegue al 100%, puedes ajustar su tope mensual en /suscriptores.",
  ];

  return { title, body, emailLines };
}

/**
 * Evaluates global Google AI Studio balance alerts (warning at <=20% or <=alertUsd; critical at <=5% or <=$1.00).
 */
export function evaluateAiStudioLowBalance(params: {
  budgetUsd: number | null;
  remainingUsd: number | null;
  lowBalanceAlertUsd: number;
  balanceSyncedAt: string | null;
}): {
  level: "none" | "warning" | "critical";
  thresholdKey: 20 | 5 | null;
  remainingPct: number;
} {
  if (
    !params.balanceSyncedAt ||
    params.budgetUsd === null ||
    params.remainingUsd === null ||
    !Number.isFinite(params.budgetUsd) ||
    params.budgetUsd <= 0 ||
    !Number.isFinite(params.remainingUsd)
  ) {
    return { level: "none", thresholdKey: null, remainingPct: 100 };
  }

  const remainingUsd = Math.max(0, params.remainingUsd);
  const remainingPct = Math.min(
    100,
    Math.max(0, Math.round((remainingUsd / params.budgetUsd) * 100))
  );
  const alertFloor = Math.max(0, Number(params.lowBalanceAlertUsd) || 0);
  const criticalFloor = Math.min(1.0, alertFloor > 0 ? alertFloor / 2 : 1.0);

  if (remainingPct <= 5 || remainingUsd <= criticalFloor) {
    return { level: "critical", thresholdKey: 5, remainingPct };
  }
  if (remainingPct <= 20 || (alertFloor > 0 && remainingUsd <= alertFloor)) {
    return { level: "warning", thresholdKey: 20, remainingPct };
  }
  return { level: "none", thresholdKey: null, remainingPct };
}

/**
 * Detects whether an AI error message or HTTP status indicates a Google AI Studio
 * billing / quota exhaustion failure that warrants an immediate owner sentinel alert.
 */
export function isAiStudioBillingOrQuotaError(params: {
  errorMessage?: string | null;
  errorStatus?: number | null;
}): boolean {
  if (params.errorStatus === 429 || params.errorStatus === 402) return true;
  const msg = (params.errorMessage ?? "").toLowerCase();
  if (!msg) return false;
  return (
    msg.includes("resource_exhausted") ||
    msg.includes("quota") ||
    msg.includes("billing") ||
    msg.includes("insufficient") ||
    msg.includes("exceeded your current quota") ||
    msg.includes("rate limit") ||
    msg.includes("429")
  );
}
