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

export const PAYMENT_PROOF_STATUSES = ["pending", "approved", "rejected"] as const;
export type PaymentProofStatus = (typeof PAYMENT_PROOF_STATUSES)[number];

export const PAYMENT_PROOF_CONFIDENCES = ["high", "medium", "low", "manual"] as const;
export type PaymentProofConfidence = (typeof PAYMENT_PROOF_CONFIDENCES)[number];

export const TRIAL_DURATION_DAYS = 14;
export const PROVISIONAL_PASS_HOURS = 48;
export const PAID_PERIOD_DAYS = 30;
export const DEFAULT_FOUNDER_PRICE_GTQ = 49;

export const PLAN_AI_LIMITS = {
  trial: { chat: 30, ocr: 5, coach: 4 },
  provisional: { chat: 40, ocr: 6, coach: 4 },
  paid: { chat: 150, ocr: 20, coach: 10 },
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
  customer_email: string;
  customer_name: string;
  owner_receivable_id: string | null;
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
}

export interface SaasBankTransferDetails {
  bankName: string;
  accountType: string;
  accountNumber: string;
  accountHolder: string;
  founderPriceGtq: number;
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
}
