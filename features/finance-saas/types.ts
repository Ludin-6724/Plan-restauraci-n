export const FINANCE_SAAS_PLAN_CODES = [
  "trial",
  "founder",
  "standard",
  "suspended",
] as const;
export type FinanceSaasPlanCode = (typeof FINANCE_SAAS_PLAN_CODES)[number];

export const FINANCE_SAAS_STATUSES = [
  "trialing",
  "pending_verification",
  "active",
  "past_due",
  "cancelled",
] as const;
export type FinanceSaasStatus = (typeof FINANCE_SAAS_STATUSES)[number];

export const FINANCE_SAAS_BILLING_PROVIDERS = [
  "bank_transfer",
  "recurrente",
  "stripe",
  "manual",
] as const;
export type FinanceSaasBillingProvider =
  (typeof FINANCE_SAAS_BILLING_PROVIDERS)[number];

export const PAYMENT_PROOF_STATUSES = ["pending", "approved", "rejected"] as const;
export type PaymentProofStatus = (typeof PAYMENT_PROOF_STATUSES)[number];

export const PAYMENT_PROOF_CONFIDENCES = ["high", "medium", "low", "manual"] as const;
export type PaymentProofConfidence = (typeof PAYMENT_PROOF_CONFIDENCES)[number];

export const SAAS_CANCEL_EVENT_KINDS = [
  "card_cancel",
  "transfer_non_renewal",
  "trial_exit",
  "webhook_cancel",
  "admin_cancel",
] as const;
export type SaasCancelEventKind = (typeof SAAS_CANCEL_EVENT_KINDS)[number];

export const SAAS_CANCEL_REASON_CODES = [
  "too_expensive",
  "not_using_enough",
  "missing_feature",
  "hard_to_use",
  "technical_issue",
  "prefer_manual_or_other_app",
  "temporary_pause",
  "other",
  "skipped",
] as const;
export type SaasCancelReasonCode = (typeof SAAS_CANCEL_REASON_CODES)[number];

export const SAAS_WOULD_RETURN_OPTIONS = ["", "yes", "maybe", "no"] as const;
export type SaasWouldReturn = (typeof SAAS_WOULD_RETURN_OPTIONS)[number];

export const SAAS_FOLLOWUP_STATUSES = [
  "new",
  "contacted",
  "recovered",
  "closed",
] as const;
export type SaasFollowupStatus = (typeof SAAS_FOLLOWUP_STATUSES)[number];

export interface SaasCancelReasonOption {
  code: Exclude<SaasCancelReasonCode, "skipped">;
  label: string;
  placeholder: string;
  contextualTip?: string;
}

export const SAAS_CANCEL_REASONS: ReadonlyArray<SaasCancelReasonOption> = [
  {
    code: "too_expensive",
    label: "El precio es alto para mi presupuesto actual",
    placeholder: "¿Qué rango de precio o modalidad te funcionaría mejor? (opcional)",
    contextualTip:
      "Recuerda que al cancelar tus datos y el registro manual siguen siendo tuyos gratis, y puedes reactivar mes a mes cuando quieras (incluso por transferencia sin cobro automático).",
  },
  {
    code: "not_using_enough",
    label: "No la uso lo suficiente / no creé el hábito",
    placeholder: "¿Qué te habría ayudado a usarla en tu día a día? (opcional)",
    contextualTip:
      "Si el problema fue falta de tiempo, puedes dictar gastos por voz en 5 segundos o tomar foto del ticket desde el botón rápido.",
  },
  {
    code: "missing_feature",
    label: "Me faltó una función importante",
    placeholder: "¿Qué función o reporte te habría hecho quedarte? (opcional)",
  },
  {
    code: "hard_to_use",
    label: "Me costó configurarla o entenderla",
    placeholder: "¿En qué pantalla o paso sentiste fricción? (opcional)",
    contextualTip:
      "Si quieres, podemos ayudarte a dejar tus cuentas y tarjetas listas en 5 minutos por WhatsApp o con el asistente guiado.",
  },
  {
    code: "technical_issue",
    label: "Tuve errores o fallos (voz, OCR, cámara o cobro)",
    placeholder: "Cuéntanos brevemente qué falló para corregirlo con prioridad (opcional)",
    contextualTip:
      "Lamentamos el inconveniente. Tu reporte llega directo al creador de Colibrí para corregirlo hoy mismo.",
  },
  {
    code: "prefer_manual_or_other_app",
    label: "Prefiero Excel, otra app o llevarlo manual",
    placeholder: "¿Qué hace mejor esa herramienta que te gustaría ver aquí? (opcional)",
  },
  {
    code: "temporary_pause",
    label: "Solo quiero pausar por un tiempo",
    placeholder: "¿Algo que quieras que tengamos listo cuando vuelvas? (opcional)",
    contextualTip:
      "Tu historial, cuentas y tarjetas quedan intactos. Cuando decidas volver, retomas justo donde te quedaste.",
  },
  {
    code: "other",
    label: "Otro motivo",
    placeholder: "Cuéntanos brevemente tu motivo o sugerencia (opcional)",
  },
];

export const SAAS_CANCEL_REASON_LABELS: Record<SaasCancelReasonCode, string> = {
  too_expensive: "Precio alto",
  not_using_enough: "Poco uso / hábito",
  missing_feature: "Faltó función",
  hard_to_use: "Difícil de configurar",
  technical_issue: "Error técnico",
  prefer_manual_or_other_app: "Otra app / Excel",
  temporary_pause: "Pausa temporal",
  other: "Otro motivo",
  skipped: "Sin especificar",
};

export const TRIAL_DURATION_DAYS = 14;
export const PROVISIONAL_PASS_HOURS = 48;
export const PAID_PERIOD_DAYS = 30;
export const DEFAULT_FOUNDER_PRICE_GTQ = 100;

export const PLAN_AI_LIMITS = {
  trial: { chat: 30, ocr: 5, coach: 4 },
  provisional: { chat: 40, ocr: 6, coach: 4 },
  paid: { chat: 150, ocr: 20, coach: 10 },
} as const;

/**
 * Default monthly Gemini AI cost budgets in GTQ per tier.
 * At Q7.75/USD on gemini-3.5-flash-lite, Q5.00 (~US$0.65, 5% of Q100/mo)
 * covers ~210 avg chats (~142 heavy P90 chats) while capping AI COGS at 5%.
 */
export const PLAN_AI_BUDGET_GTQ = {
  trial: 1.0,
  provisional: 1.5,
  paid: 5.0,
} as const;

export interface FinanceSubscription {
  user_id: string;
  plan_code: FinanceSaasPlanCode;
  status: FinanceSaasStatus;
  price_gtq: number;
  trial_ends_at: string;
  current_period_end: string | null;
  provisional_until: string | null;
  monthly_chat_limit: number;
  monthly_ocr_limit: number;
  monthly_coach_limit: number;
  monthly_ai_budget_gtq?: number | null;
  customer_email: string;
  customer_name: string;
  customer_phone?: string;
  customer_nit?: string;
  owner_receivable_id: string | null;
  billing_provider?: FinanceSaasBillingProvider;
  provider_customer_id?: string;
  provider_subscription_id?: string;
  auto_renew?: boolean;
  cancel_at_period_end?: boolean;
  cancelled_at?: string | null;
  last_cancel_reason?: string;
  last_payment_at?: string | null;
  last_payment_method?: string;
  admin_notes?: string;
  created_at: string;
  updated_at: string;
}

export interface FinancePaymentProof {
  id: string;
  user_id: string;
  bank_name: string;
  amount_gtq: number;
  transfer_date: string | null;
  reference_number: string;
  normalized_reference_hash: string;
  ocr_confidence: PaymentProofConfidence;
  ocr_summary: string;
  receipt_storage_path?: string;
  destination_hint?: string;
  amount_mismatch?: boolean;
  tax_invoice_url?: string;
  receipt_number?: string;
  status: PaymentProofStatus;
  reviewed_at: string | null;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface FinancePaymentProofWithCustomer extends FinancePaymentProof {
  customer_name: string;
  customer_email: string;
  subscription_status: FinanceSaasStatus | null;
  subscription_plan: FinanceSaasPlanCode | null;
  signed_receipt_url?: string | null;
  expected_price_gtq?: number;
}

export interface SaasSubscriberMonthlyUsage {
  chatUsed: number;
  ocrUsed: number;
  coachUsed: number;
  totalTokens?: number;
  estimatedCostUsd?: number;
  estimatedCostGtq?: number;
  budgetGtq?: number;
  usagePct?: number;
}

export interface SaasSubscriberAdminView extends FinanceSubscription {
  effective_tier: "trial" | "provisional" | "paid" | "expired";
  is_suspended: boolean;
  has_ai_access: boolean;
  days_remaining: number;
  hours_remaining: number;
  access_until: string | null;
  expiring_soon: boolean;
  monthly_usage: SaasSubscriberMonthlyUsage;
  pending_proofs_count: number;
  approved_proofs_count: number;
}

export type SaasBillingEventStatus =
  | "received"
  | "processed"
  | "ignored"
  | "failed"
  | "unclaimed"
  | "claimed";

export interface SaasBillingEventAdminView {
  id: string;
  provider: "recurrente" | "stripe";
  provider_event_id: string;
  provider_intent_id: string;
  event_type: string;
  user_id: string | null;
  customer_email: string;
  customer_name: string;
  provider_subscription_id: string;
  provider_customer_id: string;
  amount_gtq: number | null;
  currency: string;
  status: SaasBillingEventStatus;
  tax_invoice_url: string;
  receipt_number: string;
  error_message: string;
  claimed_by_user_id: string | null;
  claimed_at: string | null;
  created_at: string;
  source_scope?: "colibri" | "maintenance";
  source_app_id?: string | null;
  source_app_label?: string;
  contract_id?: string | null;
  gateway_fee_gtq?: number | null;
  fel_fee_gtq?: number | null;
  total_fees_gtq?: number | null;
  net_amount_gtq?: number | null;
  card_label?: string;
  fee_recorded?: boolean;
}

export interface SaasSystemHealthStatus {
  recurrenteConfigured: boolean;
  webhookConfigured: boolean;
  bankConfigured: boolean;
  smtpConfigured: boolean;
  webPushConfigured: boolean;
  ownerEmailConfigured: boolean;
}

export interface SaasCustomerBillingRecord {
  id: string;
  source: "card" | "transfer";
  receiptNumber: string;
  reference: string;
  methodLabel: string;
  amountGtq: number;
  currency: string;
  status: "paid" | "pending" | "rejected" | "failed";
  createdAt: string;
  taxInvoiceUrl: string | null;
  notes: string;
}

export interface FinanceCancellationFeedback {
  id: string;
  user_id: string;
  event_kind: SaasCancelEventKind;
  reason_code: SaasCancelReasonCode;
  reason_detail: string;
  would_return: SaasWouldReturn;
  plan_code: string;
  effective_tier: string;
  billing_method: "card" | "transfer" | "trial" | "courtesy" | "other";
  price_gtq: number;
  tenure_days: number;
  accounts_count: number;
  transactions_count: number;
  monthly_chat_used: number;
  monthly_ocr_used: number;
  monthly_coach_used: number;
  access_until: string | null;
  owner_followup_status: SaasFollowupStatus;
  owner_followup_note: string;
  owner_followed_up_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface SaasCancellationFeedbackAdminView extends FinanceCancellationFeedback {
  customer_name: string;
  customer_email: string;
}

export interface SaasChurnReasonBucket {
  reasonCode: SaasCancelReasonCode;
  label: string;
  count: number;
  percentage: number;
}

export interface SaasChurnSummary {
  totalResponses: number;
  cancellationsLast30d: number;
  unreviewedCount: number;
  avgTenureDays: number;
  onboardingChurnCount: number;
  onboardingChurnPct: number;
  winBackCandidatesCount: number;
  reasonBreakdown: SaasChurnReasonBucket[];
}

export interface SaasRecurrenteAccountSnapshot {
  id: string;
  name: string;
  currentBalance: number;
  currency: string;
}

export interface SaasDashboardSummary {
  totalSubscribers: number;
  activePaidCount: number;
  autoRenewCardCount: number;
  cancellingAtPeriodEndCount: number;
  trialingCount: number;
  provisionalCount: number;
  expiringSoonCount: number;
  expiredCount: number;
  suspendedCount: number;
  pendingProofsCount: number;
  unclaimedPaymentsCount: number;
  failedPaymentsCount30d: number;
  cancellationsLast30dCount: number;
  unreviewedFeedbackCount: number;
  activeMrrGtq: number;
  collectedThisMonthGtq: number;
  maintenanceActiveCount?: number;
  maintenanceTrialingCount?: number;
  maintenanceExpiredTrialCount?: number;
  maintenancePendingCount?: number;
  maintenancePastDueCount?: number;
  maintenanceMrrGtq?: number;
  maintenanceCollectedThisMonthGtq?: number;
  totalActiveMrrGtq?: number;
  totalCollectedThisMonthGtq?: number;
  totalFeesThisMonthGtq?: number;
  totalNetCollectedThisMonthGtq?: number;
  selectedMonth?: string;
  recurrenteAccount?: SaasRecurrenteAccountSnapshot | null;
}

export interface SaasBankTransferDetails {
  bankName: string;
  accountType: string;
  accountNumber: string;
  accountHolder: string;
  founderPriceGtq: number;
  cardPriceGtq?: number;
  cardCheckoutEnabled?: boolean;
  isConfigured: boolean;
}

export interface AiQuotaUsageSnapshot {
  monthKey: string;
  resetsAt: string;
  chatUsed: number;
  chatLimit: number;
  ocrUsed: number;
  ocrLimit: number;
  coachUsed: number;
  coachLimit: number;
  /** Unified percentage (0..100) of monthly AI capacity consumed. Never exposes internal costs. */
  usagePct?: number;
  /** Remaining percentage (0..100) of monthly AI capacity. */
  remainingPct?: number;
}

export interface SubscriptionAccessEvaluation {
  hasAiAccess: boolean;
  effectiveTier: "trial" | "provisional" | "paid" | "expired";
  daysRemaining: number;
  hoursRemaining: number;
  accessUntil: string | null;
  limits: {
    chat: number;
    ocr: number;
    coach: number;
  };
  monthlyBudgetGtq?: number;
  reason: string | null;
}

export interface SaasSessionPayload {
  isOwner: boolean;
  userEmail: string;
  userName: string;
  subscription: FinanceSubscription | null;
  access: SubscriptionAccessEvaluation | null;
  quota: AiQuotaUsageSnapshot | null;
  bankDetails: SaasBankTransferDetails;
  pendingProofsCount: number;
  unclaimedPaymentsCount?: number;
}
