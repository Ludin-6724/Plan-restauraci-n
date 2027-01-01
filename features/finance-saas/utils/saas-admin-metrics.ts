import {
  DEFAULT_FOUNDER_PRICE_GTQ,
  SAAS_CANCEL_REASON_LABELS,
  type FinanceCancellationFeedback,
  type FinancePaymentProof,
  type FinanceSubscription,
  type SaasBillingEventAdminView,
  type SaasCancelReasonCode,
  type SaasChurnReasonBucket,
  type SaasChurnSummary,
  type SaasDashboardSummary,
  type SaasSubscriberAdminView,
  type SaasSubscriberMonthlyUsage,
} from "../types";
import { evaluateSubscriptionAccess, matchesOwnerEmail } from "./access-rules";
import { toGuatemalaMonthKey } from "./saas-hub-metrics";

export const EXPIRING_SOON_DAYS = 3;

export type SuspendedDeletionEligibility =
  | { allowed: true }
  | {
      allowed: false;
      code:
        | "not_suspended"
        | "cannot_delete_owner"
        | "active_auto_renew"
        | "pending_proofs";
      reason: string;
    };

/**
 * Pure server-side eligibility guard for permanently deleting a suspended subscriber account.
 */
export function validateSuspendedSubscriberDeletion(params: {
  subscription: Pick<
    FinanceSubscription,
    "user_id" | "plan_code" | "customer_email" | "auto_renew"
  >;
  ownerUserId: string;
  ownerEmail?: string | null;
  pendingProofsCount: number;
}): SuspendedDeletionEligibility {
  if (
    params.subscription.user_id === params.ownerUserId ||
    matchesOwnerEmail(params.subscription.customer_email, params.ownerEmail)
  ) {
    return {
      allowed: false,
      code: "cannot_delete_owner",
      reason: "No puedes eliminar la cuenta del propietario.",
    };
  }

  if (params.subscription.plan_code !== "suspended") {
    return {
      allowed: false,
      code: "not_suspended",
      reason:
        "Solo se pueden eliminar cuentas en estado Suspendido. Pausa el acceso primero.",
    };
  }

  if (params.subscription.auto_renew) {
    return {
      allowed: false,
      code: "active_auto_renew",
      reason:
        "Este cliente aún tiene cobro automático con tarjeta activo. Cancela la tarjeta en Recurrente antes de eliminar la cuenta.",
    };
  }

  if (params.pendingProofsCount > 0) {
    return {
      allowed: false,
      code: "pending_proofs",
      reason:
        "Este cliente tiene boletas de transferencia pendientes de revisión. Resuélvelas antes de eliminar la cuenta.",
    };
  }

  return { allowed: true };
}

/**
 * Picks the smartest default liquid account for manual/transfer SaaS deposits:
 * prefers the owner's configured transfer bank (e.g. Monetaria BI) over Cash or Cuenta Recurrente.
 */
export function pickDefaultSaasBankAccountId(
  accounts: ReadonlyArray<{
    id: string;
    name: string;
    account_type: string;
    institution?: string | null;
    is_active?: boolean;
  }>,
  preferredBankName?: string | null
): string {
  const active = accounts.filter((a) => a.is_active !== false);
  if (active.length === 0) return "";

  const isRecurrente = (a: { name: string; institution?: string | null }) => {
    const haystack = `${a.name} ${a.institution ?? ""}`.toLowerCase();
    return haystack.includes("recurrente");
  };

  const nonRecurrente = active.filter((a) => !isRecurrente(a));
  const cleanBank = (preferredBankName ?? "").trim().toLowerCase();

  if (cleanBank) {
    const tokens = cleanBank
      .split(/\s+/)
      .filter((t) => t.length >= 2 && t !== "banco" && t !== "de");
    const bankMatch = nonRecurrente.find((a) => {
      if (a.account_type !== "checking" && a.account_type !== "savings") {
        return false;
      }
      const haystack = `${a.name} ${a.institution ?? ""}`.toLowerCase();
      if (haystack.includes(cleanBank)) return true;
      return tokens.length > 0 && tokens.some((t) => haystack.includes(t));
    });
    if (bankMatch) return bankMatch.id;
  }

  const checking = nonRecurrente.find((a) => a.account_type === "checking");
  if (checking) return checking.id;

  const nonCash = nonRecurrente.find((a) => a.account_type !== "cash");
  if (nonCash) return nonCash.id;

  return nonRecurrente[0]?.id ?? active[0]?.id ?? "";
}

export function isPaymentAmountShort(
  paidGtq: number,
  expectedPriceGtq: number
): boolean {
  if (!Number.isFinite(paidGtq) || !Number.isFinite(expectedPriceGtq)) return false;
  if (expectedPriceGtq <= 0) return false;
  return paidGtq + 0.01 < expectedPriceGtq;
}

/**
 * Pure computation of churn learning insights from exit/cancellation feedback records.
 * Separates early onboarding drop-off (< 5 transactions or 0 accounts) from retention churn.
 */
export function computeSaasChurnInsights(
  feedback: ReadonlyArray<Pick<
    FinanceCancellationFeedback,
    | "reason_code"
    | "tenure_days"
    | "accounts_count"
    | "transactions_count"
    | "would_return"
    | "owner_followup_status"
    | "created_at"
  >>,
  now: Date = new Date()
): SaasChurnSummary {
  const totalResponses = feedback.length;
  const thirtyDaysAgoMs = now.getTime() - 30 * 86_400_000;

  let cancellationsLast30d = 0;
  let unreviewedCount = 0;
  let tenureSum = 0;
  let onboardingChurnCount = 0;
  let winBackCandidatesCount = 0;

  const reasonCounts = new Map<SaasCancelReasonCode, number>();

  for (const row of feedback) {
    if (Date.parse(row.created_at) >= thirtyDaysAgoMs) {
      cancellationsLast30d += 1;
    }
    if (row.owner_followup_status === "new") {
      unreviewedCount += 1;
    }
    tenureSum += Math.max(0, Number(row.tenure_days ?? 0));
    if (
      Number(row.transactions_count ?? 0) < 5 ||
      Number(row.accounts_count ?? 0) === 0
    ) {
      onboardingChurnCount += 1;
    }
    if (row.would_return === "yes" || row.would_return === "maybe") {
      winBackCandidatesCount += 1;
    }

    const code = (row.reason_code || "skipped") as SaasCancelReasonCode;
    reasonCounts.set(code, (reasonCounts.get(code) ?? 0) + 1);
  }

  const reasonBreakdown: SaasChurnReasonBucket[] = [...reasonCounts.entries()]
    .map(([reasonCode, count]) => ({
      reasonCode,
      label: SAAS_CANCEL_REASON_LABELS[reasonCode] ?? reasonCode,
      count,
      percentage:
        totalResponses > 0 ? Math.round((count / totalResponses) * 100) : 0,
    }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

  return {
    totalResponses,
    cancellationsLast30d,
    unreviewedCount,
    avgTenureDays:
      totalResponses > 0 ? Math.round(tenureSum / totalResponses) : 0,
    onboardingChurnCount,
    onboardingChurnPct:
      totalResponses > 0
        ? Math.round((onboardingChurnCount / totalResponses) * 100)
        : 0,
    winBackCandidatesCount,
    reasonBreakdown,
  };
}

/**
 * Pure computation of real-time SaaS subscriber health and MRR metrics.
 * Always evaluates access against `now` (never trusts stale `status = 'active'` rows).
 */
export function computeSaasSubscriberMetrics(params: {
  subscribers: FinanceSubscription[];
  proofs: FinancePaymentProof[];
  billingEvents?: SaasBillingEventAdminView[];
  cancellationFeedback?: FinanceCancellationFeedback[];
  usageByUser?: Map<string, SaasSubscriberMonthlyUsage>;
  monthKey?: string;
  now?: Date;
}): {
  subscriberViews: SaasSubscriberAdminView[];
  summary: SaasDashboardSummary;
  churnSummary: SaasChurnSummary;
} {
  const now = params.now ?? new Date();
  const usageMap = params.usageByUser ?? new Map<string, SaasSubscriberMonthlyUsage>();
  const billingEvents = params.billingEvents ?? [];
  const cancellationFeedback = params.cancellationFeedback ?? [];
  const churnSummary = computeSaasChurnInsights(cancellationFeedback, now);

  const currentMonthKey = params.monthKey?.trim() || toGuatemalaMonthKey(now);
  const thirtyDaysAgoMs = now.getTime() - 30 * 86_400_000;

  const pendingByUser = new Map<string, number>();
  const approvedByUser = new Map<string, number>();
  let totalPendingProofs = 0;
  let collectedThisMonthGtq = 0;

  for (const p of params.proofs) {
    if (p.status === "pending") {
      totalPendingProofs += 1;
      pendingByUser.set(p.user_id, (pendingByUser.get(p.user_id) ?? 0) + 1);
    } else if (p.status === "approved") {
      approvedByUser.set(p.user_id, (approvedByUser.get(p.user_id) ?? 0) + 1);
      const stamp = p.reviewed_at || p.created_at;
      if (stamp && toGuatemalaMonthKey(stamp) === currentMonthKey) {
        collectedThisMonthGtq += Number(p.amount_gtq || 0);
      }
    }
  }

  let unclaimedPaymentsCount = 0;
  let failedPaymentsCount30d = 0;
  for (const ev of billingEvents) {
    if (ev.status === "unclaimed") {
      unclaimedPaymentsCount += 1;
    }
    const isSucceededCard =
      (ev.status === "processed" || ev.status === "claimed" || ev.status === "unclaimed") &&
      (ev.event_type.includes("succeeded") || ev.event_type === "checkout.completed");
    if (isSucceededCard && ev.amount_gtq && ev.amount_gtq > 0) {
      if (ev.user_id && (ev.status === "processed" || ev.status === "claimed")) {
        approvedByUser.set(ev.user_id, (approvedByUser.get(ev.user_id) ?? 0) + 1);
      }
      if (toGuatemalaMonthKey(ev.created_at) === currentMonthKey) {
        collectedThisMonthGtq += Number(ev.amount_gtq);
      }
    }
    if (
      (ev.status === "failed" || ev.event_type.includes("failed")) &&
      Date.parse(ev.created_at) >= thirtyDaysAgoMs
    ) {
      failedPaymentsCount30d += 1;
    }
  }

  let activePaidCount = 0;
  let autoRenewCardCount = 0;
  let cancellingAtPeriodEndCount = 0;
  let trialingCount = 0;
  let provisionalCount = 0;
  let expiringSoonCount = 0;
  let expiredCount = 0;
  let suspendedCount = 0;
  let activeMrrGtq = 0;

  const subscriberViews: SaasSubscriberAdminView[] = params.subscribers.map((sub) => {
    const isSuspended = sub.plan_code === "suspended";
    const evalAccess = evaluateSubscriptionAccess(sub, now);
    const expiringSoon =
      !isSuspended &&
      evalAccess.hasAiAccess &&
      evalAccess.daysRemaining <= EXPIRING_SOON_DAYS &&
      !sub.auto_renew;

    if (isSuspended) {
      suspendedCount += 1;
    } else if (evalAccess.effectiveTier === "paid") {
      activePaidCount += 1;
      activeMrrGtq += Number(sub.price_gtq ?? DEFAULT_FOUNDER_PRICE_GTQ);
      if (sub.auto_renew) autoRenewCardCount += 1;
      if (!sub.auto_renew && sub.cancel_at_period_end) {
        cancellingAtPeriodEndCount += 1;
      }
    } else if (evalAccess.effectiveTier === "provisional") {
      provisionalCount += 1;
    } else if (evalAccess.effectiveTier === "trial") {
      trialingCount += 1;
    } else {
      expiredCount += 1;
    }

    if (expiringSoon) {
      expiringSoonCount += 1;
    }

    return {
      ...sub,
      effective_tier: evalAccess.effectiveTier,
      is_suspended: isSuspended,
      has_ai_access: evalAccess.hasAiAccess,
      days_remaining: evalAccess.daysRemaining,
      hours_remaining: evalAccess.hoursRemaining,
      access_until: evalAccess.accessUntil,
      expiring_soon: expiringSoon,
      monthly_usage: usageMap.get(sub.user_id) ?? {
        chatUsed: 0,
        ocrUsed: 0,
        coachUsed: 0,
      },
      pending_proofs_count: pendingByUser.get(sub.user_id) ?? 0,
      approved_proofs_count: approvedByUser.get(sub.user_id) ?? 0,
    };
  });

  // Sort by operational urgency: pending proofs -> expiring soon -> expired -> provisional -> trial -> paid -> suspended
  const tierPriority = (s: SaasSubscriberAdminView): number => {
    if (s.pending_proofs_count > 0) return 0;
    if (s.is_suspended) return 6;
    if (s.expiring_soon) return 1;
    if (s.effective_tier === "expired") return 2;
    if (s.effective_tier === "provisional") return 3;
    if (s.effective_tier === "trial") return 4;
    return 5;
  };

  subscriberViews.sort((a, b) => {
    const diff = tierPriority(a) - tierPriority(b);
    if (diff !== 0) return diff;
    return Date.parse(b.created_at) - Date.parse(a.created_at);
  });

  return {
    subscriberViews,
    churnSummary,
    summary: {
      totalSubscribers: subscriberViews.length,
      activePaidCount,
      autoRenewCardCount,
      cancellingAtPeriodEndCount,
      trialingCount,
      provisionalCount,
      expiringSoonCount,
      expiredCount,
      suspendedCount,
      pendingProofsCount: totalPendingProofs,
      unclaimedPaymentsCount,
      failedPaymentsCount30d,
      cancellationsLast30dCount: churnSummary.cancellationsLast30d,
      unreviewedFeedbackCount: churnSummary.unreviewedCount,
      activeMrrGtq: Math.round(activeMrrGtq * 100) / 100,
      collectedThisMonthGtq: Math.round(collectedThisMonthGtq * 100) / 100,
    },
  };
}

/**
 * Builds a clean WhatsApp share link with a pre-filled follow-up message for the customer.
 */
export function buildWhatsAppRenewalUrl(params: {
  customerName: string;
  priceGtq: number;
  effectiveTier: "trial" | "provisional" | "paid" | "expired";
  daysRemaining: number;
  accessUntil: string | null;
  appUrl?: string;
}): string {
  const firstName = (params.customerName || "hola").trim().split(/\s+/)[0] || "hola";
  const price = Math.round(params.priceGtq || DEFAULT_FOUNDER_PRICE_GTQ);
  const datePart = params.accessUntil ? params.accessUntil.slice(0, 10) : "";
  const urlHint = params.appUrl ? ` Puedes activarlo directo aquí: ${params.appUrl}` : "";

  let text: string;
  if (params.effectiveTier === "expired") {
    text = `Hola ${firstName}, te saludo de Colibrí Finanzas. Tu acceso de IA venció recientemente (tus datos siguen seguros). Si quieres reactivar tu Plan Fundador (Q${price}/mes) por transferencia o tarjeta, con gusto te ayudo.${urlHint}`;
  } else if (params.effectiveTier === "trial") {
    const whenText =
      params.daysRemaining <= 1
        ? "vence hoy"
        : `vence en ${params.daysRemaining} días${datePart ? ` (${datePart})` : ""}`;
    text = `Hola ${firstName}, ¿cómo te ha ido usando Colibrí Finanzas? Te recuerdo que tu prueba gratis ${whenText}. Si deseas mantener voz y OCR activos con Plan Fundador (Q${price}/mes), puedes subir tu boleta o activar tarjeta desde "Mi Plan".${urlHint}`;
  } else if (params.effectiveTier === "provisional") {
    text = `Hola ${firstName}, recibimos tu comprobante en Colibrí Finanzas y lo estamos verificando. En breve te confirmamos tu activación por 30 días.`;
  } else {
    const whenText = datePart ? ` el ${datePart}` : ` en ${params.daysRemaining} días`;
    text = `Hola ${firstName}, gracias por usar Colibrí Finanzas. Tu mensualidad (Q${price}/mes) se renueva${whenText}. Puedes subir tu transferencia o activar cobro automático con tarjeta desde "Mi Plan".${urlHint}`;
  }

  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/**
 * Builds an empathetic, non-pushy founder WhatsApp follow-up link tailored to the
 * customer's chosen cancellation / exit reason.
 */
export function buildWhatsAppCancellationFollowupUrl(params: {
  customerName: string;
  reasonCode: SaasCancelReasonCode;
}): string {
  const firstName = (params.customerName || "hola").trim().split(/\s+/)[0] || "hola";

  let text: string;
  switch (params.reasonCode) {
    case "technical_issue":
      text = `Hola ${firstName}, soy el creador de Colibrí Finanzas. Vi que nos reportaste un fallo técnico al cancelar — lamento mucho esa experiencia. ¿Me cuentas qué pasó para corregirlo cuanto antes?`;
      break;
    case "hard_to_use":
      text = `Hola ${firstName}, soy el creador de Colibrí Finanzas. Muchas gracias por tu comentario sobre la configuración. Si en algún momento te sirve, con gusto te ayudo en 5 minutos a dejar tus cuentas y tarjetas listas, sin compromiso.`;
      break;
    case "missing_feature":
      text = `Hola ${firstName}, gracias por compartirnos qué función te faltó en Colibrí Finanzas. Lo estoy anotando directo en nuestra hoja de ruta — si quieres contarme un poco más de cómo la usarías, me ayudaría muchísimo.`;
      break;
    case "too_expensive":
      text = `Hola ${firstName}, gracias por probar Colibrí Finanzas y por tu sinceridad con el presupuesto. Recuerda que tus datos y el registro manual siguen siendo tuyos sin costo. ¡Gracias por tu tiempo!`;
      break;
    case "temporary_pause":
      text = `Hola ${firstName}, gracias por avisarnos que pausas Colibrí Finanzas por un tiempo. Todo tu historial queda intacto para cuando decidas regresar. ¡Mucho éxito!`;
      break;
    default:
      text = `Hola ${firstName}, soy el creador de Colibrí Finanzas. Muchas gracias por haber probado la app y por tu comentario al salir — me ayuda muchísimo a mejorarla. Tus datos siguen seguros cuando los necesites.`;
      break;
  }

  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
