import "server-only";
import { metric } from "@vercel/functions";
import { isBosqueOwnerEmail } from "@/lib/auth/owner";
import type { AgentContextScope } from "@/features/ai-agent/utils/context-scope";
import type { BosqueOperationType } from "@/features/ai-agent/types/bosque-operations";
import {
  evaluateQuotaDecision,
  evaluateSubscriptionAccess,
  type MeteredAiFeature,
} from "@/features/finance-saas/utils/access-rules";
import {
  ensureCustomerSubscriptionAndLead,
  getMonthlyAiUsageCounts,
  getOwnerUsdToGtqRate,
} from "@/features/finance-saas/services/saas-service";
import {
  convertAiUsdToGtq,
  resolveSubscriberUsageWindow,
} from "@/features/finance-saas/utils/ai-quota-alerts";
import { claimOnboardingQuotaExemption } from "@/features/finance/services/finance-repository";

export const FINANCE_SAAS_ALLOWED_OPERATIONS = new Set<BosqueOperationType>([
  "FINANCE_TX",
  "FINANCE_ACCOUNT",
  "FINANCE_RECURRING",
  "FINANCE_INVESTMENT",
  "FINANCE_DEBT",
  "FINANCE_RECEIVABLE",
  "CALENDAR_EVENT",
  "MEMORY_SAVE",
  "PUSH_PREFS_UPDATE",
]);

export function isFinanceSaasAllowedOperation(opType: BosqueOperationType): boolean {
  return FINANCE_SAAS_ALLOWED_OPERATIONS.has(opType);
}

/**
 * Strictly scoped agent hydration context for non-owner Colibrí Finanzas customers:
 * never loads Bosque personal modules (trading, routines, journal, panic, palabra, calendar, partner).
 */
export const FINANCE_ONLY_AGENT_SCOPE: AgentContextScope = {
  trading: false,
  routines: false,
  activity: false,
  reflection: false,
  calendar: false,
  responsibilities: false,
  palabra: false,
  partner: false,
  settings: false,
  progress: false,
  spend: false,
  finance: true,
  compactOverview: false,
};

export class AiQuotaError extends Error {
  status: 402 | 429;
  used: number;
  limit: number;
  resetsAt: string;

  constructor(params: {
    message: string;
    status: 402 | 429;
    used: number;
    limit: number;
    resetsAt: string;
  }) {
    super(params.message);
    this.name = "AiQuotaError";
    this.status = params.status;
    this.used = params.used;
    this.limit = params.limit;
    this.resetsAt = params.resetsAt;
  }
}

/**
 * Server-side AI quota & subscription access gate invoked before every Gemini API call.
 * - Owner (`BOSQUE_OWNER_EMAIL`) always bypasses customer quota caps.
 * - SaaS customers are checked against `finance_subscriptions` + monthly `ai_usage_logs` counts.
 */
export async function assertAiQuota(params: {
  userId: string;
  email?: string | null;
  displayName?: string | null;
  feature: MeteredAiFeature;
  source?: "default" | "onboarding";
}): Promise<{
  isOwner: boolean;
  onboardingExempt: boolean;
  dailyTotalCount?: number;
}> {
  const isOwner = isBosqueOwnerEmail(params.email, { allowWhenUnconfigured: true });
  if (isOwner) {
    return { isOwner: true, onboardingExempt: false };
  }

  const sub = await ensureCustomerSubscriptionAndLead({
    id: params.userId,
    email: params.email,
    displayName: params.displayName,
  });

  const now = new Date();
  const access = evaluateSubscriptionAccess(sub, now);

  if (
    access.hasAiAccess &&
    params.source === "onboarding" &&
    (params.feature === "colibri_chat" || params.feature === "finance_statement_ocr")
  ) {
    const claimed = await claimOnboardingQuotaExemption(
      params.userId,
      params.feature === "finance_statement_ocr" ? "ocr" : "chat"
    );
    if (claimed) {
      metric("finance.onboarding.free_capture", 1, {
        feature: params.feature,
        outcome: "claimed",
      });
      return { isOwner: false, onboardingExempt: true };
    }
  }

  const usageWindow = resolveSubscriberUsageWindow(sub, access, now);
  const [usage, fxUsdToGtq] = await Promise.all([
    getMonthlyAiUsageCounts(params.userId, now, usageWindow),
    getOwnerUsdToGtqRate(),
  ]);
  const estimatedCostGtq = convertAiUsdToGtq(usage.estimatedCostUsd, fxUsdToGtq);

  const decision = evaluateQuotaDecision({
    isOwner: false,
    access,
    feature: params.feature,
    monthlyUsage: {
      chatUsed: usage.chatUsed,
      ocrUsed: usage.ocrUsed,
      coachUsed: usage.coachUsed,
      estimatedCostGtq,
    },
    resetsAt: usage.resetsAt,
  });

  if (!decision.allowed) {
    throw new AiQuotaError({
      message:
        decision.errorMessage ??
        "Alcanzaste tu cuota mensual de IA. Puedes continuar usando el registro manual.",
      status: decision.httpStatus === 402 ? 402 : 429,
      used: decision.used,
      limit: decision.limit,
      resetsAt: decision.resetsAt,
    });
  }

  return {
    isOwner: false,
    onboardingExempt: false,
    dailyTotalCount: usage.dailyTotalCount,
  };
}
