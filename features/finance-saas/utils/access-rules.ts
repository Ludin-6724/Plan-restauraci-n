import {
  DEFAULT_FOUNDER_PRICE_GTQ,
  PLAN_AI_LIMITS,
  type FinanceSubscription,
  type SubscriptionAccessEvaluation,
} from "../types";
import { resolveSubscriberMonthlyBudgetGtq } from "./ai-quota-alerts";

const INTERNAL_DEMO_EMAIL_DOMAIN = "@colibri-finanzas.local";

/**
 * Pure helper to identify internal demo/video/tour accounts (`@colibri-finanzas.local`)
 * that must NEVER create owner receivables, trigger signup alerts, or inflate SaaS MRR/KPIs.
 */
export function isInternalDemoEmail(
  email: string | null | undefined
): boolean {
  const normalized = (email ?? "").trim().toLowerCase();
  return normalized.endsWith(INTERNAL_DEMO_EMAIL_DOMAIN);
}

/**
 * Pure helper to check whether an authenticated user email matches one or more
 * server-configured Bosque owner emails (supports comma/semicolon-separated strings or arrays).
 * Always fails closed in production when unconfigured.
 */
export function matchesOwnerEmail(
  userEmail: string | null | undefined,
  ownerEmail: string | readonly string[] | null | undefined,
  options?: { allowWhenUnconfigured?: boolean; nodeEnv?: string }
): boolean {
  const rawList = Array.isArray(ownerEmail)
    ? ownerEmail
    : ownerEmail
      ? [ownerEmail]
      : [];
  const normalizedOwners = rawList
    .flatMap((entry) =>
      typeof entry === "string" ? entry.split(/[\s,;]+/) : []
    )
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry.includes("@"));
  const normalizedUser = (userEmail ?? "").trim().toLowerCase();
  const effectiveEnv = options?.nodeEnv ?? process.env.NODE_ENV;

  if (normalizedOwners.length === 0) {
    if (effectiveEnv === "production") return false;
    return Boolean(options?.allowWhenUnconfigured && normalizedUser);
  }
  if (!normalizedUser) return false;
  return normalizedOwners.includes(normalizedUser);
}

/**
 * Evaluates a customer's effective SaaS AI access and limits at `now`.
 * Manual UI access to `/finanzas` always remains readable so customers never lose access to their own ledger.
 */
export function evaluateSubscriptionAccess(
  sub: FinanceSubscription | null,
  now: Date = new Date()
): SubscriptionAccessEvaluation {
  if (!sub) {
    return {
      hasAiAccess: false,
      effectiveTier: "expired",
      daysRemaining: 0,
      hoursRemaining: 0,
      accessUntil: null,
      limits: { chat: 0, ocr: 0, coach: 0 },
      monthlyBudgetGtq: 0,
      reason: "No tienes una suscripción activa de Colibrí Finanzas.",
    };
  }

  if (sub.plan_code === "suspended" || sub.status === "cancelled") {
    return {
      hasAiAccess: false,
      effectiveTier: "expired",
      daysRemaining: 0,
      hoursRemaining: 0,
      accessUntil: null,
      limits: { chat: 0, ocr: 0, coach: 0 },
      monthlyBudgetGtq: 0,
      reason: "Tu acceso de IA está pausado. Sube tu comprobante de transferencia para reactivarlo.",
    };
  }

  const nowMs = now.getTime();
  const periodEndMs = sub.current_period_end ? Date.parse(sub.current_period_end) : NaN;
  const provisionalMs = sub.provisional_until ? Date.parse(sub.provisional_until) : NaN;
  const trialEndMs = sub.trial_ends_at ? Date.parse(sub.trial_ends_at) : NaN;

  // 1) Active paid subscription within valid billing window
  if (
    sub.status === "active" &&
    Number.isFinite(periodEndMs) &&
    periodEndMs > nowMs
  ) {
    const diffMs = periodEndMs - nowMs;
    return {
      hasAiAccess: true,
      effectiveTier: "paid",
      daysRemaining: Math.max(1, Math.ceil(diffMs / 86_400_000)),
      hoursRemaining: Math.max(1, Math.ceil(diffMs / 3_600_000)),
      accessUntil: sub.current_period_end,
      limits: {
        chat: Math.max(sub.monthly_chat_limit, PLAN_AI_LIMITS.paid.chat),
        ocr: Math.max(sub.monthly_ocr_limit, PLAN_AI_LIMITS.paid.ocr),
        coach: Math.max(sub.monthly_coach_limit, PLAN_AI_LIMITS.paid.coach),
      },
      monthlyBudgetGtq: resolveSubscriberMonthlyBudgetGtq(
        "paid",
        sub.monthly_ai_budget_gtq
      ),
      reason: null,
    };
  }

  // 2) Provisional 48h pass after submitting an OCR-validated transfer receipt
  if (
    sub.status === "pending_verification" &&
    Number.isFinite(provisionalMs) &&
    provisionalMs > nowMs
  ) {
    const diffMs = provisionalMs - nowMs;
    return {
      hasAiAccess: true,
      effectiveTier: "provisional",
      daysRemaining: Math.max(1, Math.ceil(diffMs / 86_400_000)),
      hoursRemaining: Math.max(1, Math.ceil(diffMs / 3_600_000)),
      accessUntil: sub.provisional_until,
      limits: {
        chat: Math.max(sub.monthly_chat_limit, PLAN_AI_LIMITS.provisional.chat),
        ocr: Math.max(sub.monthly_ocr_limit, PLAN_AI_LIMITS.provisional.ocr),
        coach: Math.max(sub.monthly_coach_limit, PLAN_AI_LIMITS.provisional.coach),
      },
      monthlyBudgetGtq: resolveSubscriberMonthlyBudgetGtq(
        "provisional",
        sub.monthly_ai_budget_gtq
      ),
      reason: null,
    };
  }

  // 3) Free 14-day trial window (also honors remaining trial if a pending proof elapsed or was rejected)
  if (Number.isFinite(trialEndMs) && trialEndMs > nowMs) {
    const diffMs = trialEndMs - nowMs;
    return {
      hasAiAccess: true,
      effectiveTier: "trial",
      daysRemaining: Math.max(1, Math.ceil(diffMs / 86_400_000)),
      hoursRemaining: Math.max(1, Math.ceil(diffMs / 3_600_000)),
      accessUntil: sub.trial_ends_at,
      limits: {
        chat: sub.monthly_chat_limit || PLAN_AI_LIMITS.trial.chat,
        ocr: sub.monthly_ocr_limit || PLAN_AI_LIMITS.trial.ocr,
        coach: sub.monthly_coach_limit || PLAN_AI_LIMITS.trial.coach,
      },
      monthlyBudgetGtq: resolveSubscriberMonthlyBudgetGtq(
        "trial",
        sub.monthly_ai_budget_gtq
      ),
      reason: null,
    };
  }

  return {
    hasAiAccess: false,
    effectiveTier: "expired",
    daysRemaining: 0,
    hoursRemaining: 0,
    accessUntil: sub.current_period_end || sub.trial_ends_at || null,
    limits: { chat: 0, ocr: 0, coach: 0 },
    monthlyBudgetGtq: 0,
    reason:
      `Tu período de prueba o mensualidad venció. Activa tu Plan Fundador (Q${DEFAULT_FOUNDER_PRICE_GTQ}/mes) con tarjeta o transferencia para reactivar Colibrí IA al instante.`,
  };
}

export type MeteredAiFeature =
  | "colibri_chat"
  | "finance_statement_ocr"
  | "finance_stewardship_coach";

export interface QuotaCheckResult {
  allowed: boolean;
  httpStatus: 200 | 402 | 429;
  errorMessage: string | null;
  used: number;
  limit: number;
  resetsAt: string;
}

/**
 * Pure deterministic quota gate evaluator (unit-testable without DB mocks).
 */
export function evaluateQuotaDecision(params: {
  isOwner: boolean;
  access: SubscriptionAccessEvaluation | null;
  feature: MeteredAiFeature;
  monthlyUsage: {
    chatUsed: number;
    ocrUsed: number;
    coachUsed: number;
    /** Server-computed GTQ cost of billable AI calls in the current Guatemala month. */
    estimatedCostGtq?: number;
  };
  resetsAt: string;
}): QuotaCheckResult {
  if (params.isOwner) {
    return {
      allowed: true,
      httpStatus: 200,
      errorMessage: null,
      used: 0,
      limit: Number.MAX_SAFE_INTEGER,
      resetsAt: params.resetsAt,
    };
  }

  if (!params.access || !params.access.hasAiAccess) {
    return {
      allowed: false,
      httpStatus: 402,
      errorMessage:
        params.access?.reason ||
        "Tu acceso a funciones de IA venció. Activa tu plan por transferencia para continuar.",
      used: 0,
      limit: 0,
      resetsAt: params.resetsAt,
    };
  }

  // Primary enforcement: real monthly GTQ AI cost budget (e.g. Q5.00 paid / Q1.00 trial).
  // Never exposes internal quetzal amounts to customers — only unified capacity percentage.
  const budgetGtq =
    params.access.monthlyBudgetGtq ??
    resolveSubscriberMonthlyBudgetGtq(params.access.effectiveTier);
  if (
    typeof params.monthlyUsage.estimatedCostGtq === "number" &&
    Number.isFinite(params.monthlyUsage.estimatedCostGtq) &&
    budgetGtq > 0
  ) {
    const costCents = Math.round(Math.max(0, params.monthlyUsage.estimatedCostGtq) * 100);
    const budgetCents = Math.round(budgetGtq * 100);
    const usedPct = Math.min(100, Math.round((costCents / budgetCents) * 100));

    if (costCents >= budgetCents) {
      const tierHint =
        params.access.effectiveTier === "trial"
          ? ` Activa tu Plan Fundador (Q${DEFAULT_FOUNDER_PRICE_GTQ}/mes) para ampliar tu capacidad mensual.`
          : ` Tu capacidad se reinicia el ${params.resetsAt.slice(0, 10)}.`;
      return {
        allowed: false,
        httpStatus: 429,
        errorMessage: `Alcanzaste el 100% de tu capacidad mensual de Colibrí IA.${tierHint} Puedes seguir registrando tus movimientos manualmente sin límite.`,
        used: 100,
        limit: 100,
        resetsAt: params.resetsAt,
      };
    }

    return {
      allowed: true,
      httpStatus: 200,
      errorMessage: null,
      used: usedPct,
      limit: 100,
      resetsAt: params.resetsAt,
    };
  }

  const featureMeta =
    params.feature === "colibri_chat"
      ? {
          used: params.monthlyUsage.chatUsed,
          limit: params.access.limits.chat,
          label: "mensajes de Colibrí IA",
        }
      : params.feature === "finance_statement_ocr"
        ? {
            used: params.monthlyUsage.ocrUsed,
            limit: params.access.limits.ocr,
            label: "escaneos OCR bancarios",
          }
        : {
            used: params.monthlyUsage.coachUsed,
            limit: params.access.limits.coach,
            label: "diagnósticos del Coach IA",
          };

  if (featureMeta.used >= featureMeta.limit) {
    const tierHint =
      params.access.effectiveTier === "trial"
        ? ` Activa el plan Fundador (Q${DEFAULT_FOUNDER_PRICE_GTQ}/mes) para ampliar tu cuota mensual.`
        : ` Tu cuota se reinicia el ${params.resetsAt.slice(0, 10)}.`;
    return {
      allowed: false,
      httpStatus: 429,
      errorMessage: `Alcanzaste tu límite mensual de ${featureMeta.limit} ${featureMeta.label}.${tierHint} Puedes seguir registrando tus movimientos manualmente sin restricción.`,
      used: featureMeta.used,
      limit: featureMeta.limit,
      resetsAt: params.resetsAt,
    };
  }

  return {
    allowed: true,
    httpStatus: 200,
    errorMessage: null,
    used: featureMeta.used,
    limit: featureMeta.limit,
    resetsAt: params.resetsAt,
  };
}
