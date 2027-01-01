import "server-only";
import { randomUUID } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  getConfiguredOwnerEmail,
  isBosqueOwnerEmail,
  resolveOwnerUserId,
} from "@/lib/auth/owner";
import {
  createFinanceReceivable,
  deleteFinanceReceivable,
  getFinanceReceivableById,
  getOrCreateRecurrenteHoldingAccount,
  getOrInitFinancePreferences,
  listFinanceAccounts,
  recordFinanceReceivableCollection,
} from "@/features/finance/services/finance-repository";
import {
  listRecordedFeeEventIdsForOwner,
  recordRecurrentePaymentFeesForOwner,
} from "@/features/finance/services/recurrente-fee-ledger";
import { resolveRecurrenteHoldingAccount } from "@/features/finance/engine/sat-tax-summary";
import { isSmtpConfigured } from "@/lib/email/mailer";
import { isWebPushConfigured } from "@/lib/push/web-push";
import {
  DEFAULT_FOUNDER_PRICE_GTQ,
  PAID_PERIOD_DAYS,
  PLAN_AI_LIMITS,
  PROVISIONAL_PASS_HOURS,
  TRIAL_DURATION_DAYS,
  type AiQuotaUsageSnapshot,
  type FinanceCancellationFeedback,
  type FinancePaymentProof,
  type FinancePaymentProofWithCustomer,
  type FinanceSaasBillingProvider,
  type FinanceSaasPlanCode,
  type FinanceSaasStatus,
  type FinanceSubscription,
  type PaymentProofConfidence,
  type PaymentProofStatus,
  type SaasBankTransferDetails,
  type SaasBillingEventAdminView,
  type SaasBillingEventStatus,
  type SaasCancelEventKind,
  type SaasCancelReasonCode,
  type SaasCancellationFeedbackAdminView,
  type SaasChurnSummary,
  type SaasCustomerBillingRecord,
  type SaasDashboardSummary,
  type SaasFollowupStatus,
  type SaasSessionPayload,
  type SaasSubscriberAdminView,
  type SaasSubscriberMonthlyUsage,
  type SaasSystemHealthStatus,
  type SaasWouldReturn,
} from "../types";
import {
  evaluateSubscriptionAccess,
  isInternalDemoEmail,
} from "../utils/access-rules";
import {
  computeAiBudgetUsagePct,
  convertAiUsdToGtq,
  DEFAULT_USD_TO_GTQ_RATE,
  getGuatemalaDayStartIso,
  getGuatemalaMonthBoundaries,
  resolveSubscriberMonthlyBudgetGtq,
  resolveSubscriberUsageWindow,
  type SubscriberUsageWindow,
} from "../utils/ai-quota-alerts";
import { computeTransferReferenceHash } from "../utils/receipt-hash";
import {
  computeSaasSubscriberMetrics,
  isPaymentAmountShort,
  validateSuspendedSubscriberDeletion,
} from "../utils/saas-admin-metrics";
import { toGuatemalaMonthKey } from "../utils/saas-hub-metrics";
import {
  buildSaasReceiptNumber,
  normalizeSafeInvoiceUrl,
} from "../utils/saas-csv";
import {
  notifyCustomerAutoRenewCancelled,
  notifyCustomerCardPaymentFailed,
  notifyCustomerPaymentApproved,
  notifyCustomerPaymentRejected,
  notifyOwnerCardPayment,
  notifyOwnerNewProof,
  notifyOwnerNewSignup,
  notifyOwnerSubscriptionCancelled,
  notifyOwnerUnclaimedCardPayment,
} from "./saas-notifications";
import {
  cancelRecurrenteSubscriptionAtPeriodEnd,
  createRecurrenteCardSetupCheckout,
  extractRecurrentePaymentMeta,
  fetchRecurrenteIntentInvoiceUrl,
  isRecurrenteConfigured,
  updateRecurrenteSubscriptionPaymentMethod,
  validateRecurrenteEventSecurity,
  type ParsedRecurrenteWebhookEvent,
} from "./recurrente-client";
import { computeMaintenanceSummary } from "@/features/client-maintenance/utils/maintenance-rules";
import type {
  ClientMaintenanceContract,
  ClientMaintenanceEvent,
  ExternalBillingApp,
} from "@/features/client-maintenance/types";
import {
  listConfirmedMaintenanceEventsForContracts,
  listMaintenanceContractsByOwner,
} from "@/features/client-maintenance/services/maintenance-repository";
import { listExternalBillingAppsByOwner } from "@/features/client-maintenance/services/billing-hub-repository";
import { listSatInvoicesBySaasUser } from "@/features/sat-invoices/services/sat-invoices-repository";
import { buildInvoiceDownloadUrl } from "@/features/sat-invoices/utils/sat-invoice-rules";
import { resolveFinanceOrigin } from "@/lib/pwa/app-surface";

const SAAS_PROOF_BUCKET = "saas-payment-proofs";

function todayInGuatemala(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Guatemala",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "01";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function addDaysYmd(base: Date, days: number): string {
  const d = new Date(base.getTime() + days * 86_400_000);
  return todayInGuatemala(d);
}

function mapSubscription(row: Record<string, unknown>): FinanceSubscription {
  const rawProvider = String(row.billing_provider ?? "bank_transfer");
  const billingProvider: FinanceSaasBillingProvider =
    rawProvider === "recurrente" ||
    rawProvider === "stripe" ||
    rawProvider === "manual"
      ? rawProvider
      : "bank_transfer";

  return {
    user_id: String(row.user_id),
    plan_code: String(row.plan_code ?? "trial") as FinanceSaasPlanCode,
    status: String(row.status ?? "trialing") as FinanceSaasStatus,
    price_gtq: Number(row.price_gtq ?? DEFAULT_FOUNDER_PRICE_GTQ),
    trial_ends_at: String(row.trial_ends_at),
    current_period_end:
      typeof row.current_period_end === "string" ? row.current_period_end : null,
    provisional_until:
      typeof row.provisional_until === "string" ? row.provisional_until : null,
    monthly_chat_limit: Number(row.monthly_chat_limit ?? PLAN_AI_LIMITS.trial.chat),
    monthly_ocr_limit: Number(row.monthly_ocr_limit ?? PLAN_AI_LIMITS.trial.ocr),
    monthly_coach_limit: Number(row.monthly_coach_limit ?? PLAN_AI_LIMITS.trial.coach),
    monthly_ai_budget_gtq:
      row.monthly_ai_budget_gtq !== null &&
      row.monthly_ai_budget_gtq !== undefined &&
      Number.isFinite(Number(row.monthly_ai_budget_gtq))
        ? Number(row.monthly_ai_budget_gtq)
        : null,
    customer_email: String(row.customer_email ?? ""),
    customer_name: String(row.customer_name ?? ""),
    customer_phone: String(row.customer_phone ?? ""),
    customer_nit: String(row.customer_nit ?? "CF") || "CF",
    owner_receivable_id:
      typeof row.owner_receivable_id === "string" ? row.owner_receivable_id : null,
    billing_provider: billingProvider,
    provider_customer_id: String(row.provider_customer_id ?? ""),
    provider_subscription_id: String(row.provider_subscription_id ?? ""),
    auto_renew: Boolean(row.auto_renew ?? false),
    cancel_at_period_end: Boolean(row.cancel_at_period_end ?? false),
    cancelled_at:
      typeof row.cancelled_at === "string" ? row.cancelled_at : null,
    last_cancel_reason: String(row.last_cancel_reason ?? ""),
    last_payment_at:
      typeof row.last_payment_at === "string" ? row.last_payment_at : null,
    last_payment_method: String(row.last_payment_method ?? ""),
    admin_notes: String(row.admin_notes ?? ""),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

function mapProof(row: Record<string, unknown>): FinancePaymentProof {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    bank_name: String(row.bank_name ?? ""),
    amount_gtq: Number(row.amount_gtq ?? 0),
    transfer_date: typeof row.transfer_date === "string" ? row.transfer_date : null,
    reference_number: String(row.reference_number ?? ""),
    normalized_reference_hash: String(row.normalized_reference_hash ?? ""),
    ocr_confidence: String(row.ocr_confidence ?? "medium") as PaymentProofConfidence,
    ocr_summary: String(row.ocr_summary ?? ""),
    receipt_storage_path: String(row.receipt_storage_path ?? ""),
    destination_hint: String(row.destination_hint ?? ""),
    amount_mismatch: Boolean(row.amount_mismatch ?? false),
    tax_invoice_url: String(row.tax_invoice_url ?? ""),
    receipt_number: String(row.receipt_number ?? ""),
    status: String(row.status ?? "pending") as PaymentProofStatus,
    reviewed_at: typeof row.reviewed_at === "string" ? row.reviewed_at : null,
    notes: String(row.notes ?? ""),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

function mapCancellationFeedback(
  row: Record<string, unknown>
): FinanceCancellationFeedback {
  const rawBilling = String(row.billing_method ?? "trial");
  const billingMethod: FinanceCancellationFeedback["billing_method"] =
    rawBilling === "card" ||
    rawBilling === "transfer" ||
    rawBilling === "courtesy" ||
    rawBilling === "other"
      ? rawBilling
      : "trial";

  return {
    id: String(row.id),
    user_id: String(row.user_id),
    event_kind: String(row.event_kind ?? "card_cancel") as SaasCancelEventKind,
    reason_code: String(row.reason_code ?? "skipped") as SaasCancelReasonCode,
    reason_detail: String(row.reason_detail ?? ""),
    would_return: String(row.would_return ?? "") as SaasWouldReturn,
    plan_code: String(row.plan_code ?? "trial"),
    effective_tier: String(row.effective_tier ?? "trial"),
    billing_method: billingMethod,
    price_gtq: Number(row.price_gtq ?? 0),
    tenure_days: Number(row.tenure_days ?? 0),
    accounts_count: Number(row.accounts_count ?? 0),
    transactions_count: Number(row.transactions_count ?? 0),
    monthly_chat_used: Number(row.monthly_chat_used ?? 0),
    monthly_ocr_used: Number(row.monthly_ocr_used ?? 0),
    monthly_coach_used: Number(row.monthly_coach_used ?? 0),
    access_until:
      typeof row.access_until === "string" ? row.access_until : null,
    owner_followup_status: String(
      row.owner_followup_status ?? "new"
    ) as SaasFollowupStatus,
    owner_followup_note: String(row.owner_followup_note ?? ""),
    owner_followed_up_at:
      typeof row.owner_followed_up_at === "string"
        ? row.owner_followed_up_at
        : null,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

export function getMonthBoundariesUtc(now: Date = new Date()): {
  monthKey: string;
  monthStartIso: string;
  resetsAtIso: string;
} {
  return getGuatemalaMonthBoundaries(now);
}

export const ONBOARDING_FREE_ACTION_PREFIX = "ONBOARDING_FREE:";

export function summarizeBillableMonthlyAiUsage(
  rows: ReadonlyArray<{
    feature_source?: string | null;
    conversation_action?: string | null;
    total_tokens?: number | string | null;
    estimated_cost_usd?: number | string | null;
  }>
): {
  chatUsed: number;
  ocrUsed: number;
  coachUsed: number;
  totalTokens: number;
  estimatedCostUsd: number;
} {
  let chatUsed = 0;
  let ocrUsed = 0;
  let coachUsed = 0;
  let totalTokens = 0;
  let estimatedCostUsd = 0;
  let exemptedChat = 0;
  let exemptedOcr = 0;

  for (const row of rows) {
    const src = row.feature_source ?? "colibri_chat";
    const isOnboardingFree = Boolean(
      row.conversation_action?.startsWith(ONBOARDING_FREE_ACTION_PREFIX)
    );
    const rowTokens = Math.max(0, Number(row.total_tokens ?? 0) || 0);
    const rowCost = Math.max(0, Number(row.estimated_cost_usd ?? 0) || 0);

    if (src === "colibri_chat") {
      if (isOnboardingFree && exemptedChat < 1) {
        exemptedChat += 1;
        continue;
      }
      chatUsed += 1;
      totalTokens += rowTokens;
      estimatedCostUsd += rowCost;
    } else if (src === "finance_statement_ocr") {
      if (isOnboardingFree && exemptedOcr < 1) {
        exemptedOcr += 1;
        continue;
      }
      ocrUsed += 1;
      totalTokens += rowTokens;
      estimatedCostUsd += rowCost;
    } else if (src === "finance_stewardship_coach") {
      coachUsed += 1;
      totalTokens += rowTokens;
      estimatedCostUsd += rowCost;
    }
  }

  return {
    chatUsed,
    ocrUsed,
    coachUsed,
    totalTokens: Math.round(totalTokens),
    estimatedCostUsd: Math.round(estimatedCostUsd * 1_000_000) / 1_000_000,
  };
}

export function countBillableMonthlyAiUsage(
  rows: ReadonlyArray<{
    feature_source?: string | null;
    conversation_action?: string | null;
  }>
): { chatUsed: number; ocrUsed: number; coachUsed: number } {
  const { chatUsed, ocrUsed, coachUsed } = summarizeBillableMonthlyAiUsage(rows);
  return { chatUsed, ocrUsed, coachUsed };
}

const OWNER_FX_CACHE_TTL_MS = 5 * 60_000;
let cachedOwnerFx: { rate: number; expiresAt: number } | null = null;

/**
 * Returns the owner's configured USD -> GTQ exchange rate (cached 5 min, defaults to 7.75).
 */
export async function getOwnerUsdToGtqRate(): Promise<number> {
  if (cachedOwnerFx && cachedOwnerFx.expiresAt > Date.now()) {
    return cachedOwnerFx.rate;
  }
  try {
    const ownerId = await resolveOwnerUserId();
    if (!ownerId) return DEFAULT_USD_TO_GTQ_RATE;
    const prefs = await getOrInitFinancePreferences(ownerId);
    const rate = Number(prefs?.fx_rates?.USD ?? DEFAULT_USD_TO_GTQ_RATE);
    const safeRate =
      Number.isFinite(rate) && rate > 0 ? rate : DEFAULT_USD_TO_GTQ_RATE;
    cachedOwnerFx = {
      rate: safeRate,
      expiresAt: Date.now() + OWNER_FX_CACHE_TTL_MS,
    };
    return safeRate;
  } catch {
    return DEFAULT_USD_TO_GTQ_RATE;
  }
}

export async function getMonthlyAiUsageCounts(
  userId: string,
  now: Date = new Date(),
  windowOverride?: SubscriberUsageWindow
): Promise<{
  monthKey: string;
  cycleKey: string;
  resetsAt: string;
  chatUsed: number;
  ocrUsed: number;
  coachUsed: number;
  totalTokens: number;
  estimatedCostUsd: number;
  dailyTotalCount: number;
}> {
  const cal = getGuatemalaMonthBoundaries(now);
  const windowStartIso = windowOverride?.windowStartIso ?? cal.monthStartIso;
  const resetsAtIso = windowOverride?.resetsAtIso ?? cal.resetsAtIso;
  const cycleKey = windowOverride?.cycleKey ?? cal.monthKey;
  const startOfDayIso = getGuatemalaDayStartIso(now);
  const admin = createAdminClient();
  const { data } = await admin
    .from("ai_usage_logs")
    .select(
      "created_at, status, feature_source, conversation_action, total_tokens, estimated_cost_usd"
    )
    .eq("user_id", userId)
    .gte("created_at", windowStartIso)
    .lt("created_at", resetsAtIso)
    .limit(2000);

  const rows = (data ?? []) as Array<{
    created_at?: string | null;
    status?: string | null;
    feature_source?: string | null;
    conversation_action?: string | null;
    total_tokens?: number | string | null;
    estimated_cost_usd?: number | string | null;
  }>;

  const okRows = rows.filter((r) => r.status === "ok");
  const { chatUsed, ocrUsed, coachUsed, totalTokens, estimatedCostUsd } =
    summarizeBillableMonthlyAiUsage(okRows);

  let dailyTotalCount = 0;
  for (let i = 0; i < rows.length; i += 1) {
    const ts = rows[i]?.created_at;
    if (typeof ts === "string" && ts >= startOfDayIso) {
      dailyTotalCount += 1;
    }
  }

  return {
    monthKey: cycleKey,
    cycleKey,
    resetsAt: resetsAtIso,
    chatUsed,
    ocrUsed,
    coachUsed,
    totalTokens,
    estimatedCostUsd,
    dailyTotalCount,
  };
}

const BANK_DETAILS_CACHE_TTL_MS = 60_000;
let cachedBankDetails: {
  ownerId: string;
  value: SaasBankTransferDetails;
  expiresAt: number;
} | null = null;

export async function getSaasBankTransferDetails(
  explicitOwnerId?: string | null
): Promise<SaasBankTransferDetails> {
  const envBank = (process.env.FINANCE_SAAS_BANK_NAME ?? "").trim();
  const envType = (process.env.FINANCE_SAAS_BANK_TYPE ?? "Monetaria").trim();
  const envNumber = (process.env.FINANCE_SAAS_BANK_ACCOUNT ?? "").trim();
  const envHolder = (process.env.FINANCE_SAAS_BANK_HOLDER ?? "").trim();
  const envPriceRaw = Number(process.env.FINANCE_SAAS_FOUNDER_PRICE_GTQ);
  const envPrice =
    Number.isFinite(envPriceRaw) && envPriceRaw > 0
      ? envPriceRaw
      : DEFAULT_FOUNDER_PRICE_GTQ;
  const envCardPriceRaw = Number(process.env.FINANCE_SAAS_CARD_PRICE_GTQ);
  const envCardPrice =
    Number.isFinite(envCardPriceRaw) && envCardPriceRaw > 0
      ? envCardPriceRaw
      : envPrice;
  const cardCheckoutEnabled = isRecurrenteConfigured();

  const ownerId = explicitOwnerId ?? (await resolveOwnerUserId());
  if (!ownerId) {
    return {
      bankName: envBank,
      accountType: envType,
      accountNumber: envNumber,
      accountHolder: envHolder,
      founderPriceGtq: envPrice,
      cardPriceGtq: envCardPrice,
      cardCheckoutEnabled,
      isConfigured: Boolean(envBank && envNumber && envHolder),
    };
  }

  if (
    cachedBankDetails &&
    cachedBankDetails.ownerId === ownerId &&
    cachedBankDetails.expiresAt > Date.now()
  ) {
    return cachedBankDetails.value;
  }

  try {
    const admin = createAdminClient();
    const { data } = await admin
      .from("finance_preferences")
      .select(
        "saas_bank_name, saas_bank_account_type, saas_bank_account_number, saas_bank_account_holder, saas_founder_price_gtq, saas_card_price_gtq"
      )
      .eq("user_id", ownerId)
      .maybeSingle();

    const bankName = String(data?.saas_bank_name ?? "").trim() || envBank;
    const accountType =
      String(data?.saas_bank_account_type ?? "").trim() || envType || "Monetaria";
    const accountNumber = String(data?.saas_bank_account_number ?? "").trim() || envNumber;
    const accountHolder = String(data?.saas_bank_account_holder ?? "").trim() || envHolder;
    const dbPrice = Number(data?.saas_founder_price_gtq ?? 0);
    const founderPriceGtq =
      Number.isFinite(dbPrice) && dbPrice > 0 ? dbPrice : envPrice;
    const dbCardPrice = Number(data?.saas_card_price_gtq ?? 0);
    const cardPriceGtq =
      Number.isFinite(dbCardPrice) && dbCardPrice > 0 ? dbCardPrice : founderPriceGtq;

    const resolved: SaasBankTransferDetails = {
      bankName,
      accountType,
      accountNumber,
      accountHolder,
      founderPriceGtq,
      cardPriceGtq,
      cardCheckoutEnabled,
      isConfigured: Boolean(bankName && accountNumber && accountHolder),
    };
    cachedBankDetails = {
      ownerId,
      value: resolved,
      expiresAt: Date.now() + BANK_DETAILS_CACHE_TTL_MS,
    };
    return resolved;
  } catch {
    return {
      bankName: envBank,
      accountType: envType,
      accountNumber: envNumber,
      accountHolder: envHolder,
      founderPriceGtq: envPrice,
      cardPriceGtq: envCardPrice,
      cardCheckoutEnabled,
      isConfigured: Boolean(envBank && envNumber && envHolder),
    };
  }
}

export async function updateOwnerSaasBankDetails(
  ownerUserId: string,
  input: {
    bankName: string;
    accountType: string;
    accountNumber: string;
    accountHolder: string;
    founderPriceGtq: number;
    cardPriceGtq?: number;
  }
): Promise<SaasBankTransferDetails> {
  await getOrInitFinancePreferences(ownerUserId);
  const admin = createAdminClient();
  const payload: Record<string, unknown> = {
    saas_bank_name: input.bankName.trim().slice(0, 120),
    saas_bank_account_type: input.accountType.trim().slice(0, 60) || "Monetaria",
    saas_bank_account_number: input.accountNumber.trim().slice(0, 80),
    saas_bank_account_holder: input.accountHolder.trim().slice(0, 120),
    saas_founder_price_gtq: Math.max(0, Math.round(input.founderPriceGtq * 100) / 100),
  };
  if (typeof input.cardPriceGtq === "number" && Number.isFinite(input.cardPriceGtq)) {
    payload.saas_card_price_gtq = Math.max(0, Math.round(input.cardPriceGtq * 100) / 100);
  }
  const { error } = await admin
    .from("finance_preferences")
    .update(payload)
    .eq("user_id", ownerUserId);

  if (error) {
    throw new Error(`No se pudieron guardar los datos bancarios: ${error.message}`);
  }
  cachedBankDetails = null;
  return getSaasBankTransferDetails(ownerUserId);
}

export async function getFinanceSubscriptionByUserId(
  userId: string
): Promise<FinanceSubscription | null> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("finance_subscriptions")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();

  if (error || !data) return null;
  return mapSubscription(data as Record<string, unknown>);
}

/**
 * Idempotently provisions a new SaaS customer's 14-day trial subscription,
 * creates a `finance_receivables` entry on the owner's account, and sends
 * a Web Push alert to the owner on first arrival.
 */
export async function ensureCustomerSubscriptionAndLead(user: {
  id: string;
  email?: string | null;
  displayName?: string | null;
}): Promise<FinanceSubscription> {
  const existing = await getFinanceSubscriptionByUserId(user.id);
  const cleanEmail = (user.email ?? "").trim().toLowerCase();
  const derivedName =
    (user.displayName ?? "").trim() ||
    (cleanEmail ? cleanEmail.split("@")[0]! : "Cliente Colibrí");

  const admin = createAdminClient();

  if (existing) {
    let resolved = existing;
    if (
      (!existing.customer_email && cleanEmail) ||
      (!existing.customer_name && derivedName)
    ) {
      const { data: patched } = await admin
        .from("finance_subscriptions")
        .update({
          customer_email: existing.customer_email || cleanEmail,
          customer_name: existing.customer_name || derivedName,
        })
        .eq("user_id", user.id)
        .select("*")
        .maybeSingle();
      if (patched) resolved = mapSubscription(patched as Record<string, unknown>);
    }
    return claimUnclaimedCardPaymentsForSubscriber(resolved);
  }

  const now = new Date();
  const trialEndsAt = new Date(now.getTime() + TRIAL_DURATION_DAYS * 86_400_000);
  const ownerId = await resolveOwnerUserId();
  const bankDetails = await getSaasBankTransferDetails(ownerId);
  const founderPrice = bankDetails.founderPriceGtq || DEFAULT_FOUNDER_PRICE_GTQ;

  // Insert idempotently to prevent races across simultaneous first-load requests
  const { data: insertedRow, error: insertError } = await admin
    .from("finance_subscriptions")
    .upsert(
      {
        user_id: user.id,
        plan_code: "trial",
        status: "trialing",
        price_gtq: founderPrice,
        trial_ends_at: trialEndsAt.toISOString(),
        monthly_chat_limit: PLAN_AI_LIMITS.trial.chat,
        monthly_ocr_limit: PLAN_AI_LIMITS.trial.ocr,
        monthly_coach_limit: PLAN_AI_LIMITS.trial.coach,
        customer_email: cleanEmail,
        customer_name: derivedName.slice(0, 160),
      },
      { onConflict: "user_id", ignoreDuplicates: true }
    )
    .select("*")
    .maybeSingle();

  if (insertError) {
    throw new Error(`No se pudo inicializar la suscripción: ${insertError.message}`);
  }

  // If another concurrent request inserted first, fetch and return without duplicating owner receivable
  if (!insertedRow) {
    const refetched = await getFinanceSubscriptionByUserId(user.id);
    if (!refetched) {
      throw new Error("No se pudo leer la suscripción recién creada.");
    }
    return refetched;
  }

  let sub = mapSubscription(insertedRow as Record<string, unknown>);

  // Free trials and internal demo accounts must NOT create owner `finance_receivables`
  // so Por cobrar always reflects real committed/active subscriptions.
  // Notify the owner on real signups so leads remain visible in the Hub SaaS.
  if (ownerId && ownerId !== user.id && !isInternalDemoEmail(cleanEmail)) {
    try {
      const expectedDate = addDaysYmd(now, TRIAL_DURATION_DAYS);
      await notifyOwnerNewSignup({
        ownerId,
        ownerEmail: getConfiguredOwnerEmail(),
        customerId: user.id,
        customerName: derivedName,
        customerEmail: cleanEmail,
        priceGtq: founderPrice,
        expectedDate,
      });
    } catch (leadErr) {
      console.warn(
        "[finance-saas] signup push notification skipped:",
        leadErr instanceof Error ? leadErr.message : "unknown"
      );
    }
  }

  // Auto-claim any pre-signup verified card payment matching this customer's email
  sub = await claimUnclaimedCardPaymentsForSubscriber(sub);

  return sub;
}

async function cleanupUncollectedOwnerReceivableSafe(
  ownerUserId: string | null,
  receivableId: string | null
): Promise<boolean> {
  if (!ownerUserId || !receivableId) return false;
  try {
    const rec = await getFinanceReceivableById(ownerUserId, receivableId);
    if (rec && rec.status === "pending" && Number(rec.received_amount ?? 0) === 0) {
      await deleteFinanceReceivable(ownerUserId, rec.id);
      return true;
    }
  } catch (err) {
    console.warn(
      "[finance-saas] cleanup pending renewal receivable skipped:",
      err instanceof Error ? err.message : "unknown"
    );
  }
  return false;
}

async function scheduleNextColibriRenewalReceivableSafe(params: {
  ownerUserId: string;
  sub: FinanceSubscription;
  nextDueYmd: string;
  amountGtq: number;
  isInvoiced: boolean;
  projectTitle: string;
  notes: string;
}): Promise<string | null> {
  if (
    isInternalDemoEmail(params.sub.customer_email) ||
    !Number.isFinite(params.amountGtq) ||
    params.amountGtq <= 0
  ) {
    return null;
  }
  const customerLabel =
    params.sub.customer_name || params.sub.customer_email || "Cliente SaaS";
  try {
    const nextRec = await createFinanceReceivable(params.ownerUserId, {
      client_name: customerLabel.slice(0, 120),
      project_title: params.projectTitle.slice(0, 160),
      category: "retainer",
      currency: "GTQ",
      original_amount: Math.round(params.amountGtq * 100) / 100,
      expected_date: params.nextDueYmd,
      reminder_days_before: [2, 0],
      is_invoiced: params.isInvoiced,
      invoice_source: params.isInvoiced ? "subscription" : undefined,
      notes: params.notes,
    });
    return nextRec.id;
  } catch (err) {
    console.warn(
      "[finance-saas] schedule next renewal receivable skipped:",
      err instanceof Error ? err.message : "unknown"
    );
    return null;
  }
}

async function recordOwnerCardIncomeSafe(params: {
  sub: FinanceSubscription;
  paidGtq: number;
  eventId: string;
  feeEventId?: string;
  todayGt: string;
  nextDueYmd?: string;
  invoiceUrl?: string;
  gatewayFeeGtq?: number | null;
  felFeeGtq?: number | null;
  receiptNumber?: string;
}): Promise<{ ownerId: string | null; nextReceivableId: string | null }> {
  const ownerId = await resolveOwnerUserId();
  if (!ownerId || ownerId === params.sub.user_id) {
    return { ownerId, nextReceivableId: null };
  }

  let nextReceivableId: string | null = null;
  try {
    const [ownerPrefs, ownerAccounts] = await Promise.all([
      getOrInitFinancePreferences(ownerId),
      listFinanceAccounts(ownerId),
    ]);

    // Route card subscription income to dedicated Cuenta Recurrente holding account
    // so bank account balances are not inflated before the user withdraws funds.
    let targetHolding = resolveRecurrenteHoldingAccount(
      ownerAccounts,
      ownerPrefs.recurrente_holding_account_id
    );
    if (!targetHolding) {
      const ensured = await getOrCreateRecurrenteHoldingAccount(ownerId);
      targetHolding = ensured.account;
    }

    const invoiceRef = (params.invoiceUrl ?? "").trim();
    const isInvoiced =
      ownerPrefs.recurrente_invoice_mode === "only_with_fel"
        ? Boolean(invoiceRef)
        : true;

    const customerLabel =
      params.sub.customer_name || params.sub.customer_email || "Cliente SaaS";
    const notes = `Cobro automático tarjeta (Recurrente) · Evento ${params.eventId} (${params.sub.customer_email})`;

    let targetRecId = params.sub.owner_receivable_id;
    let rec = targetRecId
      ? await getFinanceReceivableById(ownerId, targetRecId)
      : null;
    if (!rec || rec.status === "collected") {
      rec = await createFinanceReceivable(ownerId, {
        client_name: customerLabel.slice(0, 120),
        project_title: "Suscripción Colibrí Finanzas (Tarjeta auto)",
        category: "retainer",
        currency: "GTQ",
        original_amount: params.paidGtq,
        expected_date: params.todayGt,
        is_invoiced: isInvoiced,
        invoice_source: "subscription",
        notes,
      });
      targetRecId = rec.id;
    }
    if (targetRecId) {
      await recordFinanceReceivableCollection(ownerId, targetRecId, {
        amount: params.paidGtq,
        currency: "GTQ",
        tx_date: params.todayGt,
        to_account_id: targetHolding?.id ?? null,
        is_invoiced: isInvoiced,
        invoice_source: "subscription",
        invoice_reference: invoiceRef,
        notes,
        source: "RECURRING",
      });
    }

    // Automatically deduct Recurrente gateway & FEL INFILE fees so Cuenta Recurrente
    // matches the exact net balance while preserving SAT gross income above.
    if (
      (params.gatewayFeeGtq && params.gatewayFeeGtq > 0) ||
      (params.felFeeGtq && params.felFeeGtq > 0)
    ) {
      await recordRecurrentePaymentFeesForOwner({
        ownerUserId: ownerId,
        eventId: params.feeEventId || params.eventId,
        gatewayFee: params.gatewayFeeGtq ?? null,
        felFee: params.felFeeGtq ?? null,
        currency: "GTQ",
        txDate: params.todayGt,
        holdingAccountId: targetHolding?.id ?? null,
        clientLabel: customerLabel,
        receiptNumber: params.receiptNumber,
        source: "RECURRING",
      });
    }

    // Schedule next month's automatic renewal receivable so active subscribers
    // stay visible in Finanzas -> Por cobrar for their next billing date.
    if (params.nextDueYmd) {
      const renewalAmount =
        params.sub.price_gtq > 0 ? params.sub.price_gtq : params.paidGtq;
      nextReceivableId = await scheduleNextColibriRenewalReceivableSafe({
        ownerUserId: ownerId,
        sub: params.sub,
        nextDueYmd: params.nextDueYmd,
        amountGtq: renewalAmount,
        isInvoiced: true,
        projectTitle: "Renovación Colibrí Finanzas (Tarjeta auto)",
        notes: `Próximo cobro automático cada 30 días · Colibrí Finanzas (${params.sub.customer_email})`,
      });
    }
  } catch (finErr) {
    console.warn(
      "[recurrente-webhook] owner income recording skipped:",
      finErr instanceof Error ? finErr.message : "unknown"
    );
  }
  return { ownerId, nextReceivableId };
}

/**
 * Auto-claims verified pre-signup Recurrente payments (`status = 'unclaimed'`)
 * when the customer signs in with the same email address used in a direct payment link.
 */
async function claimUnclaimedCardPaymentsForSubscriber(
  sub: FinanceSubscription
): Promise<FinanceSubscription> {
  const email = (sub.customer_email ?? "").trim().toLowerCase();
  if (!email) return sub;

  const admin = createAdminClient();
  const { data: unclaimedRows } = await admin
    .from("finance_billing_events")
    .select("*")
    .eq("provider", "recurrente")
    .eq("status", "unclaimed")
    .ilike("customer_email", email)
    .order("created_at", { ascending: true })
    .limit(5);

  if (!unclaimedRows || unclaimedRows.length === 0) return sub;

  let currentSub = sub;
  const now = new Date();
  const todayGt = todayInGuatemala(now);

  for (const raw of unclaimedRows as Array<Record<string, unknown>>) {
    const eventRowId = String(raw.id);
    const providerEventId = String(raw.provider_event_id ?? eventRowId);
    const paidGtq = Number(raw.amount_gtq ?? currentSub.price_gtq ?? DEFAULT_FOUNDER_PRICE_GTQ);
    const provSubId = String(raw.provider_subscription_id ?? "");
    const provCusId = String(raw.provider_customer_id ?? "");

    // Atomically claim the row (prevents concurrent login double-claims)
    const { data: claimed } = await admin
      .from("finance_billing_events")
      .update({
        status: "claimed",
        user_id: currentSub.user_id,
        claimed_by_user_id: currentSub.user_id,
        claimed_at: now.toISOString(),
      })
      .eq("id", eventRowId)
      .eq("status", "unclaimed")
      .select("id")
      .maybeSingle();

    if (!claimed) continue;

    const currentEndMs = currentSub.current_period_end
      ? Date.parse(currentSub.current_period_end)
      : 0;
    const anchorMs = Math.max(now.getTime(), Number.isFinite(currentEndMs) ? currentEndMs : 0);
    const nextPeriodEnd = new Date(anchorMs + PAID_PERIOD_DAYS * 86_400_000);
    const nextDueYmd = todayInGuatemala(nextPeriodEnd);

    const rawPayloadObj =
      raw.payload && typeof raw.payload === "object" && !Array.isArray(raw.payload)
        ? (raw.payload as Record<string, unknown>)
        : null;
    const rawMeta = extractRecurrentePaymentMeta(rawPayloadObj);

    const { nextReceivableId } = await recordOwnerCardIncomeSafe({
      sub: currentSub,
      paidGtq,
      eventId: providerEventId,
      feeEventId: eventRowId,
      todayGt,
      nextDueYmd,
      invoiceUrl: String(raw.tax_invoice_url ?? ""),
      gatewayFeeGtq: rawMeta.gatewayFeeGtq,
      felFeeGtq: rawMeta.felFeeGtq,
      receiptNumber: String(raw.receipt_number ?? "") || rawMeta.receiptNumber,
    });

    const { data: updated } = await admin
      .from("finance_subscriptions")
      .update({
        plan_code: currentSub.plan_code === "standard" ? "standard" : "founder",
        status: "active",
        current_period_end: nextPeriodEnd.toISOString(),
        provisional_until: null,
        monthly_chat_limit: PLAN_AI_LIMITS.paid.chat,
        monthly_ocr_limit: PLAN_AI_LIMITS.paid.ocr,
        monthly_coach_limit: PLAN_AI_LIMITS.paid.coach,
        billing_provider: "recurrente",
        provider_customer_id: provCusId || currentSub.provider_customer_id || "",
        provider_subscription_id: provSubId || currentSub.provider_subscription_id || "",
        auto_renew: true,
        cancel_at_period_end: false,
        last_payment_at: now.toISOString(),
        last_payment_method: "card",
        owner_receivable_id: nextReceivableId,
      })
      .eq("user_id", currentSub.user_id)
      .select("*")
      .maybeSingle();

    if (updated) {
      currentSub = mapSubscription(updated as Record<string, unknown>);
      await notifyCustomerPaymentApproved({
        userId: currentSub.user_id,
        customerEmail: currentSub.customer_email,
        customerName: currentSub.customer_name,
        nextDueYmd,
        methodLabel: "Tarjeta automática (Recurrente)",
        tagKey: providerEventId,
      });
    }
  }

  return currentSub;
}

export async function getSaasSessionPayload(user: {
  id: string;
  email?: string | null;
  displayName?: string | null;
}): Promise<SaasSessionPayload> {
  const email = (user.email ?? "").trim().toLowerCase();
  const displayName =
    (user.displayName ?? "").trim() || (email ? email.split("@")[0]! : "");
  const isOwner = isBosqueOwnerEmail(email, { allowWhenUnconfigured: true });

  if (isOwner) {
    const admin = createAdminClient();
    const [bankDetails, proofsRes, unclaimedRes] = await Promise.all([
      getSaasBankTransferDetails(user.id),
      admin
        .from("finance_payment_proofs")
        .select("id", { count: "exact", head: true })
        .eq("status", "pending"),
      admin
        .from("finance_billing_events")
        .select("id", { count: "exact", head: true })
        .eq("status", "unclaimed"),
    ]);

    return {
      isOwner: true,
      userEmail: email,
      userName: displayName,
      subscription: null,
      access: null,
      quota: null,
      bankDetails,
      pendingProofsCount: proofsRes.count ?? 0,
      unclaimedPaymentsCount: unclaimedRes.count ?? 0,
    };
  }

  const now = new Date();
  const [bankDetails, sub, fxUsdToGtq] = await Promise.all([
    resolveOwnerUserId().then((ownerId) => getSaasBankTransferDetails(ownerId)),
    ensureCustomerSubscriptionAndLead({
      id: user.id,
      email,
      displayName,
    }),
    getOwnerUsdToGtqRate(),
  ]);
  const access = evaluateSubscriptionAccess(sub, now);
  const usageWindow = resolveSubscriberUsageWindow(sub, access, now);
  const usage = await getMonthlyAiUsageCounts(user.id, now, usageWindow);
  const budgetGtq =
    access.monthlyBudgetGtq ??
    resolveSubscriberMonthlyBudgetGtq(access.effectiveTier, sub.monthly_ai_budget_gtq);
  const estimatedCostGtq = convertAiUsdToGtq(usage.estimatedCostUsd, fxUsdToGtq);
  const { usagePct, remainingPct } =
    budgetGtq > 0
      ? computeAiBudgetUsagePct(estimatedCostGtq, budgetGtq)
      : { usagePct: 0, remainingPct: 100 };

  // Customer payload exposes ONLY unified percentage (never GTQ/USD costs or token counts).
  const quota: AiQuotaUsageSnapshot = {
    monthKey: usage.monthKey,
    resetsAt: usage.resetsAt,
    chatUsed: usage.chatUsed,
    chatLimit: access.limits.chat,
    ocrUsed: usage.ocrUsed,
    ocrLimit: access.limits.ocr,
    coachUsed: usage.coachUsed,
    coachLimit: access.limits.coach,
    usagePct,
    remainingPct,
  };

  return {
    isOwner: false,
    userEmail: email,
    userName: displayName,
    subscription: sub,
    access,
    quota,
    bankDetails,
    pendingProofsCount: 0,
  };
}

export class DuplicatePaymentReferenceError extends Error {
  constructor(message = "Este número de boleta ya fue registrado anteriormente.") {
    super(message);
    this.name = "DuplicatePaymentReferenceError";
  }
}

async function uploadTransferProofImage(params: {
  userId: string;
  base64Data: string;
  mimeType: "image/png" | "image/jpeg" | "image/webp";
}): Promise<string> {
  const ext =
    params.mimeType === "image/png"
      ? "png"
      : params.mimeType === "image/webp"
        ? "webp"
        : "jpg";
  const storagePath = `${params.userId}/${Date.now()}-${randomUUID()}.${ext}`;
  try {
    const admin = createAdminClient();
    const bytes = Buffer.from(params.base64Data, "base64");
    const { error } = await admin.storage
      .from(SAAS_PROOF_BUCKET)
      .upload(storagePath, bytes, {
        contentType: params.mimeType,
        upsert: false,
      });
    if (error) {
      console.warn("[finance-saas] receipt upload skipped:", error.message);
      return "";
    }
    return storagePath;
  } catch (err) {
    console.warn(
      "[finance-saas] receipt upload error:",
      err instanceof Error ? err.message : "unknown"
    );
    return "";
  }
}

export async function submitTransferProofForUser(params: {
  user: { id: string; email?: string | null; displayName?: string | null };
  bankName: string;
  amountGtq: number;
  transferDate: string | null;
  referenceNumber: string;
  ocrConfidence: PaymentProofConfidence;
  ocrSummary: string;
  destinationHint?: string;
  image?: {
    base64Data: string;
    mimeType: "image/png" | "image/jpeg" | "image/webp";
  } | null;
  notes?: string;
}): Promise<{
  proof: FinancePaymentProof;
  subscription: FinanceSubscription;
}> {
  const cleanRef = params.referenceNumber.trim();
  if (cleanRef.length < 2) {
    throw new Error("Indica un número de boleta o referencia válido.");
  }
  const amount = Math.round(params.amountGtq * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("El monto transferido en Quetzales debe ser mayor a cero.");
  }

  const sub = await ensureCustomerSubscriptionAndLead(params.user);
  const hash = computeTransferReferenceHash({
    bankName: params.bankName,
    referenceNumber: cleanRef,
    amountGtq: amount,
  });

  const expectedPrice = sub.price_gtq || DEFAULT_FOUNDER_PRICE_GTQ;
  const amountMismatch = isPaymentAmountShort(amount, expectedPrice);
  const receiptStoragePath = params.image
    ? await uploadTransferProofImage({
        userId: params.user.id,
        base64Data: params.image.base64Data,
        mimeType: params.image.mimeType,
      })
    : "";

  const admin = createAdminClient();
  const { data: proofRow, error: proofErr } = await admin
    .from("finance_payment_proofs")
    .insert({
      user_id: params.user.id,
      bank_name: params.bankName.trim().slice(0, 120) || "Transferencia bancaria",
      amount_gtq: amount,
      transfer_date: params.transferDate,
      reference_number: cleanRef.slice(0, 120),
      normalized_reference_hash: hash,
      ocr_confidence: params.ocrConfidence,
      ocr_summary: params.ocrSummary.trim().slice(0, 500),
      receipt_storage_path: receiptStoragePath,
      destination_hint: (params.destinationHint ?? "").trim().slice(0, 160),
      amount_mismatch: amountMismatch,
      status: "pending",
      notes: (params.notes ?? "").trim().slice(0, 500),
    })
    .select("*")
    .single();

  if (proofErr || !proofRow) {
    if (receiptStoragePath) {
      await admin.storage
        .from(SAAS_PROOF_BUCKET)
        .remove([receiptStoragePath])
        .catch(() => undefined);
    }
    if (proofErr?.code === "23505") {
      throw new DuplicatePaymentReferenceError(
        "Este número de boleta ya fue enviado anteriormente. Si crees que es un error, contacta a soporte."
      );
    }
    throw new Error(
      `No se pudo registrar el comprobante: ${proofErr?.message ?? "error"}`
    );
  }

  const now = new Date();
  const provisionalUntil = new Date(
    now.getTime() + PROVISIONAL_PASS_HOURS * 3_600_000
  ).toISOString();

  const { data: updatedSubRow, error: subErr } = await admin
    .from("finance_subscriptions")
    .update({
      status: "pending_verification",
      provisional_until: provisionalUntil,
      monthly_chat_limit: Math.max(
        sub.monthly_chat_limit,
        PLAN_AI_LIMITS.provisional.chat
      ),
      monthly_ocr_limit: Math.max(
        sub.monthly_ocr_limit,
        PLAN_AI_LIMITS.provisional.ocr
      ),
      monthly_coach_limit: Math.max(
        sub.monthly_coach_limit,
        PLAN_AI_LIMITS.provisional.coach
      ),
    })
    .eq("user_id", params.user.id)
    .select("*")
    .single();

  if (subErr || !updatedSubRow) {
    throw new Error(
      `Comprobante registrado, pero falló el pase provisional: ${subErr?.message ?? "error"}`
    );
  }

  const proof = mapProof(proofRow as Record<string, unknown>);
  const updatedSub = mapSubscription(updatedSubRow as Record<string, unknown>);

  // Notify owner via Web Push + Email
  const ownerId = await resolveOwnerUserId();
  if (ownerId !== params.user.id) {
    const label = updatedSub.customer_name || updatedSub.customer_email || "Cliente";
    await notifyOwnerNewProof({
      ownerId,
      ownerEmail: getConfiguredOwnerEmail(),
      proofId: proof.id,
      customerName: label,
      customerEmail: updatedSub.customer_email,
      bankName: proof.bank_name,
      amountGtq: proof.amount_gtq,
      referenceNumber: proof.reference_number,
      amountMismatch,
    });
  }

  return { proof, subscription: updatedSub };
}

export async function listCustomerPaymentProofs(
  userId: string
): Promise<FinancePaymentProof[]> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("finance_payment_proofs")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(20);

  if (error) {
    throw new Error(`No se pudieron cargar tus comprobantes: ${error.message}`);
  }
  return ((data ?? []) as Array<Record<string, unknown>>).map(mapProof);
}

export async function listOwnerSaasDashboard(
  ownerUserId: string,
  options?: { month?: string }
): Promise<{
  selectedMonth: string;
  fxUsdToGtq: number;
  proofs: FinancePaymentProofWithCustomer[];
  subscribers: SaasSubscriberAdminView[];
  billingEvents: SaasBillingEventAdminView[];
  maintenanceContracts: ClientMaintenanceContract[];
  externalApps: ExternalBillingApp[];
  cancellationFeedback: SaasCancellationFeedbackAdminView[];
  churnSummary: SaasChurnSummary;
  summary: SaasDashboardSummary;
  bankDetails: SaasBankTransferDetails;
  health: SaasSystemHealthStatus;
}> {
  const admin = createAdminClient();
  const now = new Date();
  const selectedMonth =
    options?.month && /^\d{4}-\d{2}$/.test(options.month.trim())
      ? options.month.trim()
      : toGuatemalaMonthKey(now);
  const { monthStartIso, resetsAtIso } =
    getGuatemalaMonthBoundaries(selectedMonth);

  const [
    proofsRes,
    subsRes,
    eventsRes,
    feedbackRes,
    bankDetails,
    maintContracts,
    maintApps,
    ownerPrefs,
    ownerAccounts,
    feeEventIds,
  ] = await Promise.all([
    admin
      .from("finance_payment_proofs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(250),
    admin
      .from("finance_subscriptions")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(250),
    admin
      .from("finance_billing_events")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(250),
    admin
      .from("finance_cancellation_feedback")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(120),
    getSaasBankTransferDetails(ownerUserId),
    listMaintenanceContractsByOwner(ownerUserId).catch(() => []),
    listExternalBillingAppsByOwner(ownerUserId).catch(() => []),
    getOrInitFinancePreferences(ownerUserId).catch(() => null),
    listFinanceAccounts(ownerUserId).catch(() => []),
    listRecordedFeeEventIdsForOwner(ownerUserId).catch(() => new Set<string>()),
  ]);

  const maintEvents = await listConfirmedMaintenanceEventsForContracts(
    maintContracts.map((c) => c.id),
    250
  ).catch(() => []);

  if (proofsRes.error) {
    throw new Error(`No se pudieron cargar comprobantes: ${proofsRes.error.message}`);
  }
  if (subsRes.error) {
    throw new Error(`No se pudieron cargar suscriptores: ${subsRes.error.message}`);
  }
  if (eventsRes.error) {
    throw new Error(`No se pudieron cargar eventos de cobro: ${eventsRes.error.message}`);
  }
  if (feedbackRes.error && feedbackRes.error.code !== "42P01") {
    throw new Error(
      `No se pudo cargar feedback de cancelaciones: ${feedbackRes.error.message}`
    );
  }

  const allSubscribers = ((subsRes.data ?? []) as Array<Record<string, unknown>>).map(
    mapSubscription
  );
  // Exclude internal demo accounts (`@colibri-finanzas.local`) so Hub KPIs, MRR,
  // and subscriber directories always reflect real customers only.
  const demoUserIds = new Set(
    allSubscribers
      .filter((s) => isInternalDemoEmail(s.customer_email))
      .map((s) => s.user_id)
  );
  const rawSubscribers = allSubscribers.filter((s) => !demoUserIds.has(s.user_id));
  const rawProofs = ((proofsRes.data ?? []) as Array<Record<string, unknown>>)
    .map(mapProof)
    .filter((p) => !demoUserIds.has(p.user_id));
  const rawFeedback = (
    (feedbackRes.data ?? []) as Array<Record<string, unknown>>
  )
    .map(mapCancellationFeedback)
    .filter((fb) => !demoUserIds.has(fb.user_id));

  const subIds = rawSubscribers.map((s) => s.user_id);
  const receiptPaths = [
    ...new Set(
      rawProofs
        .map((p) => (p.receipt_storage_path ?? "").trim())
        .filter((p) => p.length > 0)
    ),
  ];

  const fxUsd = Number(ownerPrefs?.fx_rates?.USD ?? DEFAULT_USD_TO_GTQ_RATE);
  const isCurrentMonthView = selectedMonth === toGuatemalaMonthKey(now);

  // When viewing the active current month, measure each subscriber against their real
  // active billing/trial cycle (e.g. last_payment_at -> current_period_end) so upgrading
  // from trial immediately starts fresh at 0% and matches `Mi Plan` + `quota-guard` 1:1.
  // For historical months, query that Guatemala calendar month's actual spend.
  const evalByUser = new Map<string, ReturnType<typeof evaluateSubscriptionAccess>>();
  const windowByUser = new Map<string, SubscriberUsageWindow>();
  let minQueryStartIso = monthStartIso;

  for (const sub of rawSubscribers) {
    const evalAccess = evaluateSubscriptionAccess(sub, now);
    evalByUser.set(sub.user_id, evalAccess);
    const win: SubscriberUsageWindow = isCurrentMonthView
      ? resolveSubscriberUsageWindow(sub, evalAccess, now)
      : {
          mode: "calendar_month",
          cycleKey: selectedMonth,
          windowStartIso: monthStartIso,
          resetsAtIso,
        };
    windowByUser.set(sub.user_id, win);
    if (win.windowStartIso < minQueryStartIso) {
      minQueryStartIso = win.windowStartIso;
    }
  }

  // Single batched query for AI usage + signed receipt URLs in parallel (zero N+1)
  const [usageRes, signedRes] = await Promise.all([
    subIds.length > 0
      ? (() => {
          let q = admin
            .from("ai_usage_logs")
            .select(
              "user_id, created_at, feature_source, conversation_action, total_tokens, estimated_cost_usd"
            )
            .in("user_id", subIds)
            .eq("status", "ok")
            .gte("created_at", minQueryStartIso)
            .limit(5000);
          if (!isCurrentMonthView) {
            q = q.lt("created_at", resetsAtIso);
          }
          return q;
        })()
      : Promise.resolve({
          data: [] as Array<{
            user_id?: string;
            created_at?: string | null;
            feature_source?: string;
            conversation_action?: string | null;
            total_tokens?: number | string | null;
            estimated_cost_usd?: number | string | null;
          }>,
        }),
    receiptPaths.length > 0
      ? admin.storage
          .from(SAAS_PROOF_BUCKET)
          .createSignedUrls(receiptPaths, 900)
          .catch(() => ({ data: null }))
      : Promise.resolve({ data: null }),
  ]);

  const rowsByUser = new Map<
    string,
    Array<{
      feature_source?: string | null;
      conversation_action?: string | null;
      total_tokens?: number | string | null;
      estimated_cost_usd?: number | string | null;
    }>
  >();
  for (const row of (usageRes.data ?? []) as Array<{
    user_id?: string;
    created_at?: string | null;
    feature_source?: string | null;
    conversation_action?: string | null;
    total_tokens?: number | string | null;
    estimated_cost_usd?: number | string | null;
  }>) {
    const uid = row.user_id ? String(row.user_id) : "";
    if (!uid) continue;
    const win = windowByUser.get(uid);
    const createdAt = typeof row.created_at === "string" ? row.created_at : "";
    if (win && createdAt) {
      if (createdAt < win.windowStartIso || createdAt >= win.resetsAtIso) {
        continue;
      }
    }
    const list = rowsByUser.get(uid) ?? [];
    list.push(row);
    rowsByUser.set(uid, list);
  }

  const usageByUser = new Map<string, SaasSubscriberMonthlyUsage>();
  for (const sub of rawSubscribers) {
    const rows = rowsByUser.get(sub.user_id) ?? [];
    const summary = summarizeBillableMonthlyAiUsage(rows);
    const evalAccess =
      evalByUser.get(sub.user_id) ?? evaluateSubscriptionAccess(sub, now);
    const budgetGtq = resolveSubscriberMonthlyBudgetGtq(
      evalAccess.effectiveTier,
      sub.monthly_ai_budget_gtq
    );
    const estimatedCostGtq = convertAiUsdToGtq(summary.estimatedCostUsd, fxUsd);
    const { usagePct } =
      budgetGtq > 0
        ? computeAiBudgetUsagePct(estimatedCostGtq, budgetGtq)
        : { usagePct: 0 };
    usageByUser.set(sub.user_id, {
      chatUsed: summary.chatUsed,
      ocrUsed: summary.ocrUsed,
      coachUsed: summary.coachUsed,
      totalTokens: summary.totalTokens,
      estimatedCostUsd: summary.estimatedCostUsd,
      estimatedCostGtq,
      budgetGtq,
      usagePct,
    });
  }

  const signedUrlByPath = new Map<string, string>();
  const signedList = (signedRes as { data?: Array<{ path?: string | null; signedUrl?: string }> | null })
    .data;
  if (Array.isArray(signedList)) {
    for (const item of signedList) {
      if (item.path && item.signedUrl) {
        signedUrlByPath.set(item.path, item.signedUrl);
      }
    }
  }

  const subByUser = new Map(rawSubscribers.map((s) => [s.user_id, s]));
  const proofs: FinancePaymentProofWithCustomer[] = rawProofs.map((p) => {
    const s = subByUser.get(p.user_id);
    const storagePath = (p.receipt_storage_path ?? "").trim();
    return {
      ...p,
      customer_name: s?.customer_name || s?.customer_email || "Cliente",
      customer_email: s?.customer_email || "",
      subscription_status: s?.status ?? null,
      subscription_plan: s?.plan_code ?? null,
      expected_price_gtq: s?.price_gtq ?? bankDetails.founderPriceGtq,
      signed_receipt_url: storagePath ? signedUrlByPath.get(storagePath) ?? null : null,
    };
  });

  const colibriBillingEvents: SaasBillingEventAdminView[] = (
    (eventsRes.data ?? []) as Array<Record<string, unknown>>
  )
    .filter((row) => {
      const uid = typeof row.user_id === "string" ? row.user_id : null;
      if (uid && demoUserIds.has(uid)) return false;
      if (isInternalDemoEmail(String(row.customer_email ?? ""))) return false;
      return true;
    })
    .map((row) => {
    const uid = typeof row.user_id === "string" ? row.user_id : null;
    const sub = uid ? subByUser.get(uid) : undefined;
    const payloadObj =
      row.payload && typeof row.payload === "object" && !Array.isArray(row.payload)
        ? (row.payload as Record<string, unknown>)
        : null;
    const meta = extractRecurrentePaymentMeta(payloadObj);
    const amountGtq =
      row.amount_gtq !== null && row.amount_gtq !== undefined
        ? Number(row.amount_gtq)
        : null;
    const netGtq =
      amountGtq !== null && meta.totalFeesGtq !== null
        ? Math.round(Math.max(0, amountGtq - meta.totalFeesGtq) * 100) / 100
        : amountGtq;
    return {
      id: String(row.id),
      provider: row.provider === "stripe" ? "stripe" : "recurrente",
      provider_event_id: String(row.provider_event_id ?? ""),
      provider_intent_id: String(row.provider_intent_id ?? ""),
      event_type: String(row.event_type ?? ""),
      user_id: uid,
      customer_email: String(row.customer_email ?? sub?.customer_email ?? ""),
      customer_name: sub?.customer_name || sub?.customer_email || "",
      provider_subscription_id: String(row.provider_subscription_id ?? ""),
      provider_customer_id: String(row.provider_customer_id ?? ""),
      amount_gtq: amountGtq,
      currency: String(row.currency ?? "GTQ"),
      status: String(row.status ?? "received") as SaasBillingEventStatus,
      tax_invoice_url: String(row.tax_invoice_url ?? ""),
      receipt_number: String(row.receipt_number ?? "") || meta.receiptNumber,
      error_message: String(row.error_message ?? ""),
      claimed_by_user_id:
        typeof row.claimed_by_user_id === "string" ? row.claimed_by_user_id : null,
      claimed_at: typeof row.claimed_at === "string" ? row.claimed_at : null,
      created_at: String(row.created_at),
      source_scope: "colibri",
      source_app_label: "Colibrí Finanzas",
      contract_id: null,
      gateway_fee_gtq: meta.gatewayFeeGtq,
      fel_fee_gtq: meta.felFeeGtq,
      total_fees_gtq: meta.totalFeesGtq,
      net_amount_gtq: netGtq,
      card_label: meta.cardLabel,
      fee_recorded:
        feeEventIds.has(String(row.id)) ||
        feeEventIds.has(String(row.provider_event_id ?? "")),
    };
  });

  const cancellationFeedback: SaasCancellationFeedbackAdminView[] = rawFeedback.map(
    (fb) => {
      const sub = subByUser.get(fb.user_id);
      return {
        ...fb,
        customer_name: sub?.customer_name || sub?.customer_email || "Cliente",
        customer_email: sub?.customer_email || "",
      };
    }
  );

  const {
    subscriberViews,
    summary: baseSummary,
    churnSummary,
  } = computeSaasSubscriberMetrics({
    subscribers: rawSubscribers,
    proofs: rawProofs,
    billingEvents: colibriBillingEvents,
    cancellationFeedback: rawFeedback,
    usageByUser,
    monthKey: selectedMonth,
    now,
  });

  // Consolidate connected SaaS Apps / Maintenance contracts & Recurrente events
  // using America/Guatemala calendar month boundaries (never UTC month boundaries)
  const contractById = new Map(maintContracts.map((c) => [c.id, c]));
  const appById = new Map(maintApps.map((a) => [a.id, a]));
  const maintSummary = computeMaintenanceSummary(maintContracts, now);

  let maintenanceCollectedThisMonthGtq = 0;
  let totalFeesThisMonthGtq = 0;

  for (const ev of colibriBillingEvents) {
    const isPaid =
      (ev.status === "processed" || ev.status === "claimed" || ev.status === "unclaimed") &&
      (ev.event_type.includes("succeeded") || ev.event_type === "checkout.completed");
    if (
      isPaid &&
      toGuatemalaMonthKey(ev.created_at) === selectedMonth &&
      ev.total_fees_gtq
    ) {
      totalFeesThisMonthGtq += ev.total_fees_gtq;
    }
  }

  const latestEventByContract = new Map<string, ClientMaintenanceEvent>();
  const maintBillingEvents: SaasBillingEventAdminView[] = [];
  const seenMaintIntents = new Set<string>();
  for (const ev of maintEvents) {
    const intentKey = (ev.provider_intent_id || "").trim();
    if (intentKey && seenMaintIntents.has(intentKey)) continue;
    if (intentKey) seenMaintIntents.add(intentKey);

    if (ev.contract_id && !latestEventByContract.has(ev.contract_id)) {
      latestEventByContract.set(ev.contract_id, ev);
    }

    const contract = ev.contract_id ? contractById.get(ev.contract_id) : undefined;
    const app = contract?.app_id ? appById.get(contract.app_id) : undefined;
    const amount = ev.amount ?? contract?.amount ?? 0;
    const amountGtq =
      (ev.currency || contract?.currency || "GTQ").toUpperCase() === "USD"
        ? Math.round(amount * fxUsd * 100) / 100
        : amount;

    const eventStamp = ev.processed_at || ev.created_at;
    if (toGuatemalaMonthKey(eventStamp) === selectedMonth) {
      maintenanceCollectedThisMonthGtq += amountGtq;
      if (ev.total_fees) totalFeesThisMonthGtq += ev.total_fees;
    }

    maintBillingEvents.push({
      id: ev.id,
      provider: "recurrente",
      provider_event_id: ev.provider_event_id,
      provider_intent_id: ev.provider_intent_id,
      event_type: ev.event_type,
      user_id: null,
      customer_email: contract?.client_email ?? "",
      customer_name: contract?.client_name ?? "Cliente mantenimiento",
      provider_subscription_id: contract?.provider_subscription_id ?? "",
      provider_customer_id: contract?.provider_customer_id ?? "",
      amount_gtq: amountGtq,
      currency: ev.currency || contract?.currency || "GTQ",
      status: "processed",
      tax_invoice_url: ev.invoice_url || "",
      receipt_number: ev.receipt_number || "",
      error_message: ev.error_message || "",
      claimed_by_user_id: null,
      claimed_at: null,
      created_at: eventStamp,
      source_scope: "maintenance",
      source_app_id: contract?.app_id ?? null,
      source_app_label: app?.display_name || contract?.project_name || "Contratos directos",
      contract_id: ev.contract_id,
      gateway_fee_gtq: ev.gateway_fee ?? null,
      fel_fee_gtq: ev.fel_fee ?? null,
      total_fees_gtq: ev.total_fees ?? null,
      net_amount_gtq: ev.net_amount ?? amountGtq,
      card_label: ev.card_label || "",
      fee_recorded: feeEventIds.has(ev.id),
    });
  }

  const enrichedMaintContracts: ClientMaintenanceContract[] = maintContracts.map(
    (c) => {
      const latest = latestEventByContract.get(c.id) ?? null;
      const gross = latest?.amount ?? c.last_payment_amount ?? c.amount;
      const totalFees = latest?.total_fees ?? null;
      const net =
        totalFees !== null
          ? Math.round(Math.max(0, gross - totalFees) * 100) / 100
          : gross;
      return {
        ...c,
        latest_payment: latest
          ? {
              event_id: latest.id,
              paid_at: latest.processed_at || latest.created_at,
              gross_amount: gross,
              currency: latest.currency || c.currency,
              gateway_fee: latest.gateway_fee ?? null,
              fel_fee: latest.fel_fee ?? null,
              total_fees: totalFees,
              net_amount: net,
              invoice_url: latest.invoice_url || "",
              receipt_number: latest.receipt_number || "",
              card_label: latest.card_label || "",
              transaction_id: latest.transaction_id,
              receivable_id: latest.receivable_id,
              fee_recorded: feeEventIds.has(latest.id),
            }
          : null,
      };
    }
  );

  const billingEvents: SaasBillingEventAdminView[] = [
    ...colibriBillingEvents,
    ...maintBillingEvents,
  ].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));

  const holdingAcc = resolveRecurrenteHoldingAccount(
    ownerAccounts,
    ownerPrefs?.recurrente_holding_account_id ?? null
  );

  const maintenanceMrrGtq =
    Math.round(
      (maintSummary.recurring30dGtq + maintSummary.recurring30dUsd * fxUsd) * 100
    ) / 100;
  maintenanceCollectedThisMonthGtq =
    Math.round(maintenanceCollectedThisMonthGtq * 100) / 100;
  totalFeesThisMonthGtq = Math.round(totalFeesThisMonthGtq * 100) / 100;
  const totalCollectedThisMonthGtq =
    Math.round(
      (baseSummary.collectedThisMonthGtq + maintenanceCollectedThisMonthGtq) * 100
    ) / 100;
  const totalNetCollectedThisMonthGtq =
    Math.round(
      Math.max(0, totalCollectedThisMonthGtq - totalFeesThisMonthGtq) * 100
    ) / 100;

  const summary: SaasDashboardSummary = {
    ...baseSummary,
    selectedMonth,
    maintenanceActiveCount: maintSummary.activeCount,
    maintenanceTrialingCount: maintSummary.trialingCount,
    maintenanceExpiredTrialCount: maintSummary.expiredTrialCount ?? 0,
    maintenancePendingCount: maintSummary.pendingCount,
    maintenancePastDueCount: maintSummary.pastDueCount,
    maintenanceMrrGtq,
    maintenanceCollectedThisMonthGtq,
    totalActiveMrrGtq:
      Math.round((baseSummary.activeMrrGtq + maintenanceMrrGtq) * 100) / 100,
    totalCollectedThisMonthGtq,
    totalFeesThisMonthGtq,
    totalNetCollectedThisMonthGtq,
    recurrenteAccount: holdingAcc
      ? {
          id: holdingAcc.id,
          name: holdingAcc.name,
          currentBalance: Number(holdingAcc.current_balance ?? 0),
          currency: holdingAcc.currency || "GTQ",
        }
      : null,
  };

  const health: SaasSystemHealthStatus = {
    recurrenteConfigured: Boolean((process.env.RECURRENTE_SECRET_KEY ?? "").trim()),
    webhookConfigured: Boolean((process.env.RECURRENTE_WEBHOOK_SECRET ?? "").trim()),
    bankConfigured: Boolean(bankDetails.isConfigured),
    smtpConfigured: isSmtpConfigured(),
    webPushConfigured: isWebPushConfigured(),
    ownerEmailConfigured: Boolean(getConfiguredOwnerEmail()),
  };

  return {
    selectedMonth,
    fxUsdToGtq: fxUsd,
    proofs,
    subscribers: subscriberViews,
    billingEvents,
    maintenanceContracts: enrichedMaintContracts,
    externalApps: maintApps,
    cancellationFeedback,
    churnSummary,
    summary,
    bankDetails,
    health,
  };
}

export async function reviewPaymentProofAsOwner(params: {
  ownerUserId: string;
  proofId: string;
  decision: "approve" | "reject";
  toAccountId?: string | null;
  notes?: string;
}): Promise<{
  proof: FinancePaymentProof;
  subscription: FinanceSubscription;
  recordedIncomeAmountGtq: number | null;
}> {
  const admin = createAdminClient();
  const { data: rawProof, error: findErr } = await admin
    .from("finance_payment_proofs")
    .select("*")
    .eq("id", params.proofId)
    .maybeSingle();

  if (findErr || !rawProof) {
    throw new Error("No se encontró el comprobante solicitado.");
  }

  const existingProof = mapProof(rawProof as Record<string, unknown>);
  if (existingProof.status !== "pending") {
    throw new Error("Este comprobante ya fue revisado anteriormente.");
  }

  const sub = await getFinanceSubscriptionByUserId(existingProof.user_id);
  if (!sub) {
    throw new Error("No se encontró la suscripción asociada al comprobante.");
  }

  const now = new Date();
  const todayGt = todayInGuatemala(now);
  const reviewNote = (params.notes ?? "").trim().slice(0, 500);

  if (params.decision === "reject") {
    const { data: rejProof, error: rejErr } = await admin
      .from("finance_payment_proofs")
      .update({
        status: "rejected",
        reviewed_at: now.toISOString(),
        notes: reviewNote || existingProof.notes,
      })
      .eq("id", existingProof.id)
      .select("*")
      .single();

    if (rejErr || !rejProof) {
      throw new Error(`No se pudo rechazar el comprobante: ${rejErr?.message ?? "error"}`);
    }

    const trialStillValid = Date.parse(sub.trial_ends_at) > now.getTime();
    const paidStillValid =
      sub.current_period_end !== null &&
      Date.parse(sub.current_period_end) > now.getTime();

    const revertedStatus: FinanceSaasStatus = paidStillValid
      ? "active"
      : trialStillValid
        ? "trialing"
        : "past_due";

    const { data: updatedSubRow, error: subErr } = await admin
      .from("finance_subscriptions")
      .update({
        status: revertedStatus,
        provisional_until: null,
      })
      .eq("user_id", sub.user_id)
      .select("*")
      .single();

    if (subErr || !updatedSubRow) {
      throw new Error(`No se pudo actualizar la suscripción: ${subErr?.message ?? "error"}`);
    }

    await notifyCustomerPaymentRejected({
      userId: sub.user_id,
      customerEmail: sub.customer_email,
      customerName: sub.customer_name,
      referenceNumber: existingProof.reference_number,
      reason: reviewNote,
      proofId: existingProof.id,
    });

    return {
      proof: mapProof(rejProof as Record<string, unknown>),
      subscription: mapSubscription(updatedSubRow as Record<string, unknown>),
      recordedIncomeAmountGtq: null,
    };
  }

  // APPROVE: activate 30 days, collect receivable -> income in owner's /finanzas, create next month receivable
  const currentEndMs = sub.current_period_end ? Date.parse(sub.current_period_end) : 0;
  const anchorMs = Math.max(now.getTime(), Number.isFinite(currentEndMs) ? currentEndMs : 0);
  const nextPeriodEnd = new Date(anchorMs + PAID_PERIOD_DAYS * 86_400_000);
  const nextDueYmd = todayInGuatemala(nextPeriodEnd);

  const receiptNumber =
    existingProof.receipt_number || buildSaasReceiptNumber(now, existingProof.id);

  const { data: appProof, error: appErr } = await admin
    .from("finance_payment_proofs")
    .update({
      status: "approved",
      reviewed_at: now.toISOString(),
      receipt_number: receiptNumber,
      notes: reviewNote || existingProof.notes,
    })
    .eq("id", existingProof.id)
    .select("*")
    .single();

  if (appErr || !appProof) {
    throw new Error(`No se pudo aprobar el comprobante: ${appErr?.message ?? "error"}`);
  }

  // Record income in owner's /finanzas using existing double-entry receivable collection
  let nextReceivableId: string | null = sub.owner_receivable_id;
  const customerLabel = sub.customer_name || sub.customer_email || "Cliente SaaS";
  const collectNotes = `Suscripción Colibrí Finanzas · ${existingProof.bank_name} · Boleta #${existingProof.reference_number} (${sub.customer_email})`;

  try {
    let targetReceivableId = sub.owner_receivable_id;
    let receivableToCollect = targetReceivableId
      ? await getFinanceReceivableById(params.ownerUserId, targetReceivableId)
      : null;

    if (!receivableToCollect || receivableToCollect.status === "collected") {
      receivableToCollect = await createFinanceReceivable(params.ownerUserId, {
        client_name: customerLabel.slice(0, 120),
        project_title: "Suscripción Colibrí Finanzas (Fundador)",
        category: "retainer",
        currency: "GTQ",
        original_amount: existingProof.amount_gtq,
        expected_date: todayGt,
        notes: collectNotes,
      });
      targetReceivableId = receivableToCollect.id;
    }

    if (targetReceivableId) {
      await recordFinanceReceivableCollection(params.ownerUserId, targetReceivableId, {
        amount: existingProof.amount_gtq,
        currency: "GTQ",
        tx_date: todayGt,
        to_account_id: params.toAccountId ?? null,
        notes: collectNotes,
        source: "MANUAL",
      });
    }

    // Create next 30-day renewal receivable automatically for professional tracking
    nextReceivableId = await scheduleNextColibriRenewalReceivableSafe({
      ownerUserId: params.ownerUserId,
      sub,
      nextDueYmd,
      amountGtq: sub.price_gtq || DEFAULT_FOUNDER_PRICE_GTQ,
      isInvoiced: false,
      projectTitle: "Renovación Colibrí Finanzas (Fundador)",
      notes: `Renovación mensual SaaS · Correo: ${sub.customer_email}`,
    });
  } catch (finErr) {
    console.warn(
      "[finance-saas] owner receivable collection skipped:",
      finErr instanceof Error ? finErr.message : "unknown"
    );
  }

  const { data: activeSubRow, error: activeSubErr } = await admin
    .from("finance_subscriptions")
    .update({
      plan_code: sub.plan_code === "standard" ? "standard" : "founder",
      status: "active",
      current_period_end: nextPeriodEnd.toISOString(),
      provisional_until: null,
      monthly_chat_limit: PLAN_AI_LIMITS.paid.chat,
      monthly_ocr_limit: PLAN_AI_LIMITS.paid.ocr,
      monthly_coach_limit: PLAN_AI_LIMITS.paid.coach,
      owner_receivable_id: nextReceivableId,
      billing_provider: "bank_transfer",
      last_payment_at: now.toISOString(),
      last_payment_method: "bank_transfer",
    })
    .eq("user_id", sub.user_id)
    .select("*")
    .single();

  if (activeSubErr || !activeSubRow) {
    throw new Error(
      `Pago aprobado, pero falló la activación de suscripción: ${activeSubErr?.message ?? "error"}`
    );
  }

  await notifyCustomerPaymentApproved({
    userId: sub.user_id,
    customerEmail: sub.customer_email,
    customerName: sub.customer_name,
    nextDueYmd,
    methodLabel: `Transferencia (${existingProof.bank_name})`,
    tagKey: existingProof.id,
    amountGtq: existingProof.amount_gtq,
    receiptNumber,
    taxInvoiceUrl: existingProof.tax_invoice_url || null,
  });

  return {
    proof: mapProof(appProof as Record<string, unknown>),
    subscription: mapSubscription(activeSubRow as Record<string, unknown>),
    recordedIncomeAmountGtq: existingProof.amount_gtq,
  };
}

export async function manageSubscriberAsOwner(params: {
  ownerUserId: string;
  targetUserId: string;
  action:
    | "grant_days"
    | "grant_courtesy"
    | "extend_trial"
    | "suspend"
    | "reactivate"
    | "cancel_auto_renew"
    | "update_details";
  days?: number;
  recordIncome?: boolean;
  isInvoiced?: boolean;
  amountGtq?: number;
  toAccountId?: string | null;
  priceGtq?: number;
  planCode?: FinanceSaasPlanCode;
  adminNotes?: string;
  customerPhone?: string;
  customerNit?: string;
  currentPeriodEnd?: string | null;
  trialEndsAt?: string | null;
  monthlyChatLimit?: number;
  monthlyOcrLimit?: number;
  monthlyCoachLimit?: number;
  monthlyAiBudgetGtq?: number | null;
}): Promise<{
  subscription: FinanceSubscription;
  recordedIncomeAmountGtq: number | null;
}> {
  const sub = await getFinanceSubscriptionByUserId(params.targetUserId);
  if (!sub) {
    throw new Error("No se encontró la suscripción del cliente.");
  }

  const admin = createAdminClient();
  const now = new Date();
  const todayGt = todayInGuatemala(now);
  let recordedIncomeAmountGtq: number | null = null;

  if (params.action === "extend_trial") {
    const addDays = Math.max(1, Math.min(90, Math.round(params.days ?? 7)));
    const baseMs = Math.max(now.getTime(), Date.parse(sub.trial_ends_at) || 0);
    const nextTrialEnd = new Date(baseMs + addDays * 86_400_000).toISOString();

    const { data, error } = await admin
      .from("finance_subscriptions")
      .update({
        status: sub.status === "active" ? "active" : "trialing",
        plan_code: sub.plan_code === "suspended" ? "trial" : sub.plan_code,
        trial_ends_at: nextTrialEnd,
        admin_notes:
          params.adminNotes !== undefined ? params.adminNotes.slice(0, 600) : sub.admin_notes,
      })
      .eq("user_id", sub.user_id)
      .select("*")
      .single();

    if (error || !data) {
      throw new Error(`No se pudo extender la prueba: ${error?.message ?? "error"}`);
    }
    return {
      subscription: mapSubscription(data as Record<string, unknown>),
      recordedIncomeAmountGtq: null,
    };
  }

  if (params.action === "suspend") {
    await cleanupUncollectedOwnerReceivableSafe(
      params.ownerUserId,
      sub.owner_receivable_id
    );
    const { data, error } = await admin
      .from("finance_subscriptions")
      .update({
        plan_code: "suspended",
        status: "cancelled",
        auto_renew: false,
        provisional_until: null,
        owner_receivable_id: null,
        admin_notes:
          params.adminNotes !== undefined ? params.adminNotes.slice(0, 600) : sub.admin_notes,
      })
      .eq("user_id", sub.user_id)
      .select("*")
      .single();

    if (error || !data) {
      throw new Error(`No se pudo suspender el acceso: ${error?.message ?? "error"}`);
    }
    return {
      subscription: mapSubscription(data as Record<string, unknown>),
      recordedIncomeAmountGtq: null,
    };
  }

  if (params.action === "reactivate") {
    const periodValid =
      sub.current_period_end !== null && Date.parse(sub.current_period_end) > now.getTime();
    const trialValid = Date.parse(sub.trial_ends_at) > now.getTime();
    const restoredStatus: FinanceSaasStatus = periodValid
      ? "active"
      : trialValid
        ? "trialing"
        : "past_due";

    const { data, error } = await admin
      .from("finance_subscriptions")
      .update({
        plan_code: periodValid ? "founder" : "trial",
        status: restoredStatus,
      })
      .eq("user_id", sub.user_id)
      .select("*")
      .single();

    if (error || !data) {
      throw new Error(`No se pudo reactivar la cuenta: ${error?.message ?? "error"}`);
    }
    return {
      subscription: mapSubscription(data as Record<string, unknown>),
      recordedIncomeAmountGtq: null,
    };
  }

  if (params.action === "cancel_auto_renew") {
    const res = await cancelCustomerAutoRenew(sub.user_id, undefined, {
      eventKind: "admin_cancel",
      notifyOwner: false,
    });
    return {
      subscription: res.subscription,
      recordedIncomeAmountGtq: null,
    };
  }

  if (params.action === "grant_courtesy") {
    const addDays = Math.max(1, Math.min(365, Math.round(params.days ?? PAID_PERIOD_DAYS)));
    const currentEndMs = sub.current_period_end ? Date.parse(sub.current_period_end) : 0;
    const anchorMs = Math.max(now.getTime(), Number.isFinite(currentEndMs) ? currentEndMs : 0);
    const nextPeriodEnd = new Date(anchorMs + addDays * 86_400_000);
    const nextDueYmd = todayInGuatemala(nextPeriodEnd);

    const { data, error } = await admin
      .from("finance_subscriptions")
      .update({
        plan_code: sub.plan_code === "standard" ? "standard" : "founder",
        status: "active",
        price_gtq:
          typeof params.priceGtq === "number" && params.priceGtq >= 0
            ? Math.round(params.priceGtq * 100) / 100
            : sub.price_gtq,
        current_period_end: nextPeriodEnd.toISOString(),
        provisional_until: null,
        monthly_chat_limit: Math.max(sub.monthly_chat_limit, PLAN_AI_LIMITS.paid.chat),
        monthly_ocr_limit: Math.max(sub.monthly_ocr_limit, PLAN_AI_LIMITS.paid.ocr),
        monthly_coach_limit: Math.max(sub.monthly_coach_limit, PLAN_AI_LIMITS.paid.coach),
        billing_provider: sub.auto_renew ? sub.billing_provider : "manual",
        last_payment_at: now.toISOString(),
        last_payment_method: "courtesy",
        admin_notes:
          params.adminNotes !== undefined
            ? params.adminNotes.trim().slice(0, 600)
            : sub.admin_notes,
      })
      .eq("user_id", sub.user_id)
      .select("*")
      .single();

    if (error || !data) {
      throw new Error(`No se pudo activar la cortesía: ${error?.message ?? "error"}`);
    }

    await notifyCustomerPaymentApproved({
      userId: sub.user_id,
      customerEmail: sub.customer_email,
      customerName: sub.customer_name,
      nextDueYmd,
      methodLabel: "Cortesía / Acceso especial",
      tagKey: `courtesy-${sub.user_id}-${todayGt}`,
    });

    return {
      subscription: mapSubscription(data as Record<string, unknown>),
      recordedIncomeAmountGtq: null,
    };
  }

  if (params.action === "update_details") {
    const patch: Record<string, unknown> = {};
    if (typeof params.priceGtq === "number" && Number.isFinite(params.priceGtq) && params.priceGtq >= 0) {
      patch.price_gtq = Math.round(params.priceGtq * 100) / 100;
    }
    if (params.planCode) {
      patch.plan_code = params.planCode;
    }
    if (params.adminNotes !== undefined) {
      patch.admin_notes = params.adminNotes.trim().slice(0, 600);
    }
    if (params.customerPhone !== undefined) {
      patch.customer_phone = params.customerPhone.trim().slice(0, 32);
    }
    if (params.customerNit !== undefined) {
      patch.customer_nit =
        params.customerNit.trim().toUpperCase().slice(0, 32) || "CF";
    }
    if (params.currentPeriodEnd !== undefined) {
      if (params.currentPeriodEnd === null || params.currentPeriodEnd === "") {
        patch.current_period_end = null;
      } else {
        const parsedMs = Date.parse(params.currentPeriodEnd);
        if (Number.isFinite(parsedMs)) {
          patch.current_period_end = new Date(parsedMs).toISOString();
          if (parsedMs > now.getTime() && sub.plan_code !== "suspended") {
            patch.status = "active";
            if (sub.plan_code === "trial") patch.plan_code = "founder";
          }
        }
      }
    }
    if (params.trialEndsAt !== undefined && params.trialEndsAt) {
      const parsedMs = Date.parse(params.trialEndsAt);
      if (Number.isFinite(parsedMs)) {
        patch.trial_ends_at = new Date(parsedMs).toISOString();
      }
    }
    if (
      typeof params.monthlyChatLimit === "number" &&
      Number.isFinite(params.monthlyChatLimit) &&
      params.monthlyChatLimit >= 0
    ) {
      patch.monthly_chat_limit = Math.min(5000, Math.round(params.monthlyChatLimit));
    }
    if (
      typeof params.monthlyOcrLimit === "number" &&
      Number.isFinite(params.monthlyOcrLimit) &&
      params.monthlyOcrLimit >= 0
    ) {
      patch.monthly_ocr_limit = Math.min(1000, Math.round(params.monthlyOcrLimit));
    }
    if (
      typeof params.monthlyCoachLimit === "number" &&
      Number.isFinite(params.monthlyCoachLimit) &&
      params.monthlyCoachLimit >= 0
    ) {
      patch.monthly_coach_limit = Math.min(500, Math.round(params.monthlyCoachLimit));
    }
    if (params.monthlyAiBudgetGtq !== undefined) {
      if (params.monthlyAiBudgetGtq === null) {
        patch.monthly_ai_budget_gtq = null;
      } else if (
        typeof params.monthlyAiBudgetGtq === "number" &&
        Number.isFinite(params.monthlyAiBudgetGtq) &&
        params.monthlyAiBudgetGtq >= 0.5 &&
        params.monthlyAiBudgetGtq <= 500
      ) {
        patch.monthly_ai_budget_gtq =
          Math.round(params.monthlyAiBudgetGtq * 100) / 100;
      }
    }

    if (Object.keys(patch).length === 0) {
      return { subscription: sub, recordedIncomeAmountGtq: null };
    }

    const { data, error } = await admin
      .from("finance_subscriptions")
      .update(patch)
      .eq("user_id", sub.user_id)
      .select("*")
      .single();
    if (error || !data) {
      throw new Error(`No se pudo actualizar el cliente: ${error?.message ?? "error"}`);
    }
    return {
      subscription: mapSubscription(data as Record<string, unknown>),
      recordedIncomeAmountGtq: null,
    };
  }

  // grant_days: manually activate or extend paid subscription (e.g. cash/WhatsApp payment)
  const addDays = Math.max(1, Math.min(365, Math.round(params.days ?? PAID_PERIOD_DAYS)));
  const currentEndMs = sub.current_period_end ? Date.parse(sub.current_period_end) : 0;
  const anchorMs = Math.max(now.getTime(), Number.isFinite(currentEndMs) ? currentEndMs : 0);
  const nextPeriodEnd = new Date(anchorMs + addDays * 86_400_000);
  const nextDueYmd = todayInGuatemala(nextPeriodEnd);
  const chargeAmount =
    typeof params.amountGtq === "number" && params.amountGtq > 0
      ? Math.round(params.amountGtq * 100) / 100
      : sub.price_gtq || DEFAULT_FOUNDER_PRICE_GTQ;

  let nextReceivableId = sub.owner_receivable_id;
  if (params.recordIncome && chargeAmount > 0) {
    const customerLabel = sub.customer_name || sub.customer_email || "Cliente SaaS";
    const notes = `Activación manual Colibrí Finanzas (${addDays}d) · ${sub.customer_email}`;
    try {
      let targetRecId = sub.owner_receivable_id;
      let rec = targetRecId
        ? await getFinanceReceivableById(params.ownerUserId, targetRecId)
        : null;
      if (!rec || rec.status === "collected") {
        rec = await createFinanceReceivable(params.ownerUserId, {
          client_name: customerLabel.slice(0, 120),
          project_title: "Suscripción Colibrí Finanzas (Manual)",
          category: "retainer",
          currency: "GTQ",
          original_amount: chargeAmount,
          expected_date: todayGt,
          notes,
        });
        targetRecId = rec.id;
      }
      if (targetRecId) {
        await recordFinanceReceivableCollection(params.ownerUserId, targetRecId, {
          amount: chargeAmount,
          currency: "GTQ",
          tx_date: todayGt,
          to_account_id: params.toAccountId ?? null,
          notes,
          is_invoiced: Boolean(params.isInvoiced),
          invoice_source: params.isInvoiced ? "subscription" : undefined,
          source: "MANUAL",
        });
        recordedIncomeAmountGtq = chargeAmount;
      }
      nextReceivableId = await scheduleNextColibriRenewalReceivableSafe({
        ownerUserId: params.ownerUserId,
        sub,
        nextDueYmd,
        amountGtq: sub.price_gtq || DEFAULT_FOUNDER_PRICE_GTQ,
        isInvoiced: Boolean(params.isInvoiced),
        projectTitle: "Renovación Colibrí Finanzas (Fundador)",
        notes: `Renovación mensual SaaS · Correo: ${sub.customer_email}`,
      });
    } catch (finErr) {
      console.warn(
        "[finance-saas] manual grant income skipped:",
        finErr instanceof Error ? finErr.message : "unknown"
      );
    }

    // Record an approved manual payment entry in finance_payment_proofs so the
    // Hub's monthly collected totals, payment ledger, customer history, and CSV
    // stay 100% consistent with owner finance income.
    try {
      let accountLabel = "Pago manual";
      if (params.toAccountId) {
        const { data: accRow } = await admin
          .from("finance_accounts")
          .select("name")
          .eq("id", params.toAccountId)
          .eq("user_id", params.ownerUserId)
          .maybeSingle();
        if (accRow && typeof accRow.name === "string" && accRow.name.trim()) {
          accountLabel = `Manual · ${accRow.name.trim()}`.slice(0, 120);
        }
      }
      const manualSeed = randomUUID();
      const manualRef = `MANUAL-${todayGt.replace(/-/g, "")}-${manualSeed
        .replace(/-/g, "")
        .slice(0, 6)
        .toUpperCase()}`;
      const manualHash = computeTransferReferenceHash({
        bankName: accountLabel,
        referenceNumber: manualRef,
        amountGtq: chargeAmount,
      });
      const receiptNumber = buildSaasReceiptNumber(now, manualSeed);

      await admin.from("finance_payment_proofs").insert({
        user_id: sub.user_id,
        bank_name: accountLabel,
        amount_gtq: chargeAmount,
        transfer_date: todayGt,
        reference_number: manualRef,
        normalized_reference_hash: manualHash,
        ocr_confidence: "manual",
        ocr_summary: `Activación manual (${addDays}d) registrada por el propietario`,
        receipt_number: receiptNumber,
        status: "approved",
        reviewed_at: now.toISOString(),
        notes: (params.adminNotes ?? "").trim().slice(0, 500) || notes.slice(0, 500),
      });
    } catch (proofErr) {
      console.warn(
        "[finance-saas] manual grant proof mirror skipped:",
        proofErr instanceof Error ? proofErr.message : "unknown"
      );
    }
  }

  const { data, error } = await admin
    .from("finance_subscriptions")
    .update({
      plan_code: sub.plan_code === "standard" ? "standard" : "founder",
      status: "active",
      current_period_end: nextPeriodEnd.toISOString(),
      provisional_until: null,
      monthly_chat_limit: PLAN_AI_LIMITS.paid.chat,
      monthly_ocr_limit: PLAN_AI_LIMITS.paid.ocr,
      monthly_coach_limit: PLAN_AI_LIMITS.paid.coach,
      owner_receivable_id: nextReceivableId,
      billing_provider: sub.auto_renew ? sub.billing_provider : "manual",
      last_payment_at: now.toISOString(),
      last_payment_method: "manual",
      admin_notes:
        params.adminNotes !== undefined ? params.adminNotes.slice(0, 600) : sub.admin_notes,
    })
    .eq("user_id", sub.user_id)
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(`No se pudo activar la suscripción: ${error?.message ?? "error"}`);
  }

  await notifyCustomerPaymentApproved({
    userId: sub.user_id,
    customerEmail: sub.customer_email,
    customerName: sub.customer_name,
    nextDueYmd,
    methodLabel: "Activación directa",
    tagKey: `manual-${sub.user_id}-${todayGt}`,
  });

  return {
    subscription: mapSubscription(data as Record<string, unknown>),
    recordedIncomeAmountGtq,
  };
}

/**
 * Permanently deletes a suspended subscriber's Supabase Auth account (cascading user-owned tables),
 * cleans up uploaded receipt proof files and uncollected lead receivables, while preserving
 * `finance_billing_events` (via ON DELETE SET NULL) for SAT/Recurrente accounting auditability.
 */
export async function deleteSuspendedSubscriberAsOwner(params: {
  ownerUserId: string;
  targetUserId: string;
  confirmEmail?: string;
}): Promise<{
  deletedUserId: string;
  deletedEmail: string;
  cleanedStorageFiles: number;
  removedPendingReceivable: boolean;
}> {
  const sub = await getFinanceSubscriptionByUserId(params.targetUserId);
  if (!sub) {
    throw new Error("No se encontró la suscripción del cliente.");
  }

  const admin = createAdminClient();
  const { data: proofRows, error: proofsError } = await admin
    .from("finance_payment_proofs")
    .select("id, status, receipt_storage_path")
    .eq("user_id", sub.user_id)
    .limit(200);

  if (proofsError) {
    throw new Error(
      `No se pudieron verificar los comprobantes del cliente: ${proofsError.message}`
    );
  }

  const proofs = (proofRows ?? []) as Array<{
    id?: string;
    status?: string;
    receipt_storage_path?: string | null;
  }>;
  const pendingProofsCount = proofs.filter((p) => p.status === "pending").length;

  const eligibility = validateSuspendedSubscriberDeletion({
    subscription: sub,
    ownerUserId: params.ownerUserId,
    ownerEmail: getConfiguredOwnerEmail(),
    pendingProofsCount,
  });
  if (!eligibility.allowed) {
    throw new Error(eligibility.reason);
  }

  const cleanConfirm = (params.confirmEmail ?? "").trim().toLowerCase();
  const cleanSubEmail = (sub.customer_email ?? "").trim().toLowerCase();
  if (cleanConfirm && cleanSubEmail && cleanConfirm !== cleanSubEmail) {
    throw new Error(
      "El correo de confirmación no coincide con el cliente seleccionado."
    );
  }

  // 1) Best-effort cleanup of uploaded transfer receipt images in Storage
  const storagePaths = [
    ...new Set(
      proofs
        .map((p) => (p.receipt_storage_path ?? "").trim())
        .filter((p) => p.length > 0)
    ),
  ];
  let cleanedStorageFiles = 0;
  if (storagePaths.length > 0) {
    try {
      const { error: rmErr } = await admin.storage
        .from(SAAS_PROOF_BUCKET)
        .remove(storagePaths);
      if (!rmErr) cleanedStorageFiles = storagePaths.length;
    } catch {
      // non-fatal storage cleanup
    }
  }

  // 2) Remove owner's lead receivable ONLY if still completely uncollected
  let removedPendingReceivable = false;
  if (sub.owner_receivable_id) {
    try {
      const rec = await getFinanceReceivableById(
        params.ownerUserId,
        sub.owner_receivable_id
      );
      if (rec && rec.status !== "collected" && Number(rec.received_amount ?? 0) === 0) {
        await deleteFinanceReceivable(params.ownerUserId, rec.id);
        removedPendingReceivable = true;
      }
    } catch {
      // non-fatal receivable cleanup
    }
  }

  // 3) Permanently delete auth user (Postgres ON DELETE CASCADE cleans user tables;
  //    finance_billing_events keeps audit records with user_id = NULL)
  const { error: deleteAuthErr } = await admin.auth.admin.deleteUser(sub.user_id);
  if (deleteAuthErr) {
    throw new Error(
      `No se pudo eliminar la cuenta del usuario: ${deleteAuthErr.message}`
    );
  }

  return {
    deletedUserId: sub.user_id,
    deletedEmail: sub.customer_email,
    cleanedStorageFiles,
    removedPendingReceivable,
  };
}

/**
 * Idempotently processes a verified Recurrente webhook event (`payment_succeeded`,
 * `payment_failed`, or `subscription_cancelled`), updating subscription status,
 * recording owner income on success, and notifying both customer and owner.
 */
export async function processRecurrenteWebhookEvent(
  event: ParsedRecurrenteWebhookEvent
): Promise<{
  deduplicated: boolean;
  handled: boolean;
  userId: string | null;
  reason?: string;
}> {
  const admin = createAdminClient();
  const bankDetails = await getSaasBankTransferDetails();
  const minPlanGtq = Math.min(
    bankDetails.founderPriceGtq || DEFAULT_FOUNDER_PRICE_GTQ,
    bankDetails.cardPriceGtq || bankDetails.founderPriceGtq || DEFAULT_FOUNDER_PRICE_GTQ
  );

  // Enforce SaaS security gates before mutating any state:
  // 1) Block live_mode=false in production unless explicitly opted in
  // 2) Ignore unrelated products on a shared Recurrente account
  // 3) Reject underpaid payment events below plan minimum
  const isProduction =
    process.env.VERCEL_ENV === "production" ||
    (process.env.NODE_ENV === "production" && !process.env.VERCEL_ENV);
  const allowTestWebhooks =
    (process.env.RECURRENTE_ALLOW_TEST_WEBHOOKS ?? "").trim().toLowerCase() === "true";

  const security = validateRecurrenteEventSecurity({
    event,
    isProduction,
    allowTestWebhooks,
    expectedPriceId: process.env.RECURRENTE_PLAN_PRICE_ID,
    expectedProductId: process.env.RECURRENTE_PRODUCT_ID,
    minExpectedAmountGtq: minPlanGtq,
  });

  if (!security.allowed) {
    return {
      deduplicated: false,
      handled: false,
      userId: null,
      reason: security.reason,
    };
  }

  // Resolve target subscription by user_id -> provider_subscription_id -> customer_email
  let sub: FinanceSubscription | null = null;
  if (event.userId) {
    sub = await getFinanceSubscriptionByUserId(event.userId);
  }
  if (!sub && event.providerSubscriptionId) {
    const { data } = await admin
      .from("finance_subscriptions")
      .select("*")
      .eq("provider_subscription_id", event.providerSubscriptionId)
      .maybeSingle();
    if (data) sub = mapSubscription(data as Record<string, unknown>);
  }
  if (!sub && event.customerEmail) {
    const { data } = await admin
      .from("finance_subscriptions")
      .select("*")
      .eq("customer_email", event.customerEmail)
      .maybeSingle();
    if (data) sub = mapSubscription(data as Record<string, unknown>);
  }

  // Idempotency lock: insert provider + provider_event_id first
  const initialStatus =
    !sub && event.normalizedKind === "payment_succeeded" ? "unclaimed" : "received";
  const nowInsert = new Date();
  const receiptNumber =
    event.normalizedKind === "payment_succeeded"
      ? buildSaasReceiptNumber(nowInsert, event.eventId)
      : "";
  const initialInvoiceUrl = normalizeSafeInvoiceUrl(event.taxInvoiceUrl);

  const { data: insertedBillingEvent, error: insertErr } = await admin
    .from("finance_billing_events")
    .insert({
      provider: "recurrente",
      provider_event_id: event.eventId,
      provider_intent_id: event.providerIntentId,
      event_type: event.eventType,
      user_id: sub?.user_id ?? null,
      customer_email: event.customerEmail ?? "",
      provider_subscription_id: event.providerSubscriptionId,
      provider_customer_id: event.providerCustomerId,
      amount_gtq: event.amountGtq,
      currency: event.currency || "GTQ",
      status: initialStatus,
      tax_invoice_url: initialInvoiceUrl,
      receipt_number: receiptNumber,
      payload: event.rawPayload,
    })
    .select("id")
    .maybeSingle();

  if (insertErr) {
    if (insertErr.code === "23505") {
      if (initialInvoiceUrl && event.providerIntentId) {
        await admin
          .from("finance_billing_events")
          .update({ tax_invoice_url: initialInvoiceUrl })
          .eq("provider", "recurrente")
          .eq("provider_intent_id", event.providerIntentId)
          .eq("tax_invoice_url", "")
          .then(
            () => undefined,
            () => undefined
          );
      }
      return {
        deduplicated: true,
        handled: false,
        userId: sub?.user_id ?? null,
        reason: "duplicate_event_or_intent",
      };
    }
    throw new Error(`No se pudo registrar el evento de webhook: ${insertErr.message}`);
  }

  // Pre-signup payment from static link: keep as `unclaimed` & alert owner immediately
  if (!sub && event.normalizedKind === "payment_succeeded") {
    const ownerId = await resolveOwnerUserId();
    await notifyOwnerUnclaimedCardPayment({
      ownerId,
      ownerEmail: getConfiguredOwnerEmail(),
      customerEmail: event.customerEmail || "",
      amountGtq: event.amountGtq ?? minPlanGtq,
      eventId: event.eventId,
    });
    return {
      deduplicated: false,
      handled: true,
      userId: null,
      reason: "unclaimed_payment_saved",
    };
  }

  if (!sub) {
    await admin
      .from("finance_billing_events")
      .update({
        status: "ignored",
        error_message: "subscriber_not_found",
      })
      .eq("provider", "recurrente")
      .eq("provider_event_id", event.eventId);
    return { deduplicated: false, handled: false, userId: null };
  }

  const now = new Date();
  const todayGt = todayInGuatemala(now);

  try {
    if (event.normalizedKind === "subscription_created") {
      await admin
        .from("finance_subscriptions")
        .update({
          billing_provider: "recurrente",
          provider_customer_id: event.providerCustomerId || sub.provider_customer_id || "",
          provider_subscription_id:
            event.providerSubscriptionId || sub.provider_subscription_id || "",
          auto_renew: true,
          cancel_at_period_end: false,
        })
        .eq("user_id", sub.user_id);
    } else if (event.normalizedKind === "setup_succeeded") {
      const targetSubId =
        event.providerSubscriptionId || sub.provider_subscription_id || "";
      if (targetSubId && event.paymentMethodId) {
        await updateRecurrenteSubscriptionPaymentMethod(
          targetSubId,
          event.paymentMethodId
        );
      }
      await admin
        .from("finance_subscriptions")
        .update({
          provider_customer_id: event.providerCustomerId || sub.provider_customer_id || "",
        })
        .eq("user_id", sub.user_id);
    } else if (event.normalizedKind === "payment_succeeded") {
      const currentEndMs = sub.current_period_end ? Date.parse(sub.current_period_end) : 0;
      const anchorMs = Math.max(now.getTime(), Number.isFinite(currentEndMs) ? currentEndMs : 0);
      const nextPeriodEnd = new Date(anchorMs + PAID_PERIOD_DAYS * 86_400_000);
      const nextDueYmd = todayInGuatemala(nextPeriodEnd);
      const paidGtq = event.amountGtq && event.amountGtq > 0 ? event.amountGtq : sub.price_gtq;

      let resolvedInvoiceUrl = initialInvoiceUrl;
      if (!resolvedInvoiceUrl && (event.providerIntentId || event.eventId)) {
        const lookupIds = Array.from(
          new Set(
            [event.providerIntentId, event.eventId].filter((id) =>
              /^(pa_|pi_|in_)/i.test(id)
            )
          )
        );
        for (const candidateId of lookupIds) {
          const fetchedUrl = await fetchRecurrenteIntentInvoiceUrl(candidateId);
          if (fetchedUrl) {
            resolvedInvoiceUrl = fetchedUrl;
            break;
          }
        }
        if (resolvedInvoiceUrl) {
          await admin
            .from("finance_billing_events")
            .update({ tax_invoice_url: resolvedInvoiceUrl })
            .eq("provider", "recurrente")
            .eq("provider_event_id", event.eventId);
        }
      }

      const { ownerId, nextReceivableId } = await recordOwnerCardIncomeSafe({
        sub,
        paidGtq,
        eventId: event.eventId,
        feeEventId: insertedBillingEvent?.id
          ? String(insertedBillingEvent.id)
          : event.eventId,
        todayGt,
        nextDueYmd,
        invoiceUrl: resolvedInvoiceUrl,
        gatewayFeeGtq: event.gatewayFeeGtq,
        felFeeGtq: event.felFeeGtq,
        receiptNumber: event.receiptNumber || receiptNumber,
      });

      await admin
        .from("finance_subscriptions")
        .update({
          plan_code: sub.plan_code === "standard" ? "standard" : "founder",
          status: "active",
          current_period_end: nextPeriodEnd.toISOString(),
          provisional_until: null,
          monthly_chat_limit: PLAN_AI_LIMITS.paid.chat,
          monthly_ocr_limit: PLAN_AI_LIMITS.paid.ocr,
          monthly_coach_limit: PLAN_AI_LIMITS.paid.coach,
          billing_provider: "recurrente",
          provider_customer_id: event.providerCustomerId || sub.provider_customer_id || "",
          provider_subscription_id:
            event.providerSubscriptionId || sub.provider_subscription_id || "",
          auto_renew: true,
          cancel_at_period_end: false,
          last_payment_at: now.toISOString(),
          last_payment_method: "card",
          owner_receivable_id: nextReceivableId,
        })
        .eq("user_id", sub.user_id);

      await Promise.all([
        notifyCustomerPaymentApproved({
          userId: sub.user_id,
          customerEmail: sub.customer_email,
          customerName: sub.customer_name,
          nextDueYmd,
          methodLabel: "Tarjeta automática (Recurrente)",
          tagKey: event.eventId,
          amountGtq: paidGtq,
          receiptNumber,
          taxInvoiceUrl: resolvedInvoiceUrl || null,
        }),
        notifyOwnerCardPayment({
          ownerId,
          ownerEmail: getConfiguredOwnerEmail(),
          customerName: sub.customer_name || sub.customer_email || "Cliente",
          customerEmail: sub.customer_email,
          amountGtq: paidGtq,
          nextDueYmd,
          eventId: event.eventId,
        }),
      ]);
    } else if (event.normalizedKind === "payment_failed") {
      const periodStillValid =
        sub.current_period_end !== null && Date.parse(sub.current_period_end) > now.getTime();
      await admin
        .from("finance_subscriptions")
        .update({
          status: periodStillValid ? "active" : "past_due",
          billing_provider: "recurrente",
        })
        .eq("user_id", sub.user_id);

      await notifyCustomerCardPaymentFailed({
        userId: sub.user_id,
        customerEmail: sub.customer_email,
        customerName: sub.customer_name,
        amountGtq: event.amountGtq ?? sub.price_gtq,
        eventId: event.eventId,
      });
    } else if (event.normalizedKind === "subscription_cancelled") {
      const nowIso = new Date().toISOString();
      const ownerId = await resolveOwnerUserId();
      await cleanupUncollectedOwnerReceivableSafe(ownerId, sub.owner_receivable_id);
      await admin
        .from("finance_subscriptions")
        .update({
          auto_renew: false,
          cancel_at_period_end: true,
          cancelled_at: sub.cancelled_at ?? nowIso,
          owner_receivable_id: null,
        })
        .eq("user_id", sub.user_id);

      // If this cancellation did not come from our in-app cancel modal in the last 10 min,
      // log a `webhook_cancel` feedback record and alert the founder so external churn is visible.
      try {
        const tenMinAgoIso = new Date(Date.now() - 10 * 60_000).toISOString();
        const { count } = await admin
          .from("finance_cancellation_feedback")
          .select("id", { count: "exact", head: true })
          .eq("user_id", sub.user_id)
          .in("event_kind", ["card_cancel", "admin_cancel", "webhook_cancel"])
          .gte("created_at", tenMinAgoIso);
        if (!count || count === 0) {
          await recordCancellationFeedback({
            sub,
            eventKind: "webhook_cancel",
            reasonCode: "skipped",
            reasonDetail: "",
            wouldReturn: "",
            notifyOwner: true,
          });
        }
      } catch {
        // Never fail Recurrente webhook processing because of feedback logging
      }
    }

    await admin
      .from("finance_billing_events")
      .update({ status: "processed" })
      .eq("provider", "recurrente")
      .eq("provider_event_id", event.eventId);

    return { deduplicated: false, handled: true, userId: sub.user_id };
  } catch (err) {
    await admin
      .from("finance_billing_events")
      .update({
        status: "failed",
        error_message: err instanceof Error ? err.message.slice(0, 400) : "unknown",
      })
      .eq("provider", "recurrente")
      .eq("provider_event_id", event.eventId);
    throw err;
  }
}

async function captureSubscriberBehaviorSnapshot(
  userId: string,
  sub: FinanceSubscription,
  now: Date = new Date()
): Promise<{
  effectiveTier: string;
  billingMethod: FinanceCancellationFeedback["billing_method"];
  tenureDays: number;
  accountsCount: number;
  transactionsCount: number;
  monthlyChatUsed: number;
  monthlyOcrUsed: number;
  monthlyCoachUsed: number;
  accessUntil: string | null;
}> {
  const admin = createAdminClient();
  const { monthStartIso, resetsAtIso } = getGuatemalaMonthBoundaries(now);
  const evalAccess = evaluateSubscriptionAccess(sub, now);

  const createdMs = Date.parse(sub.created_at);
  const tenureDays = Number.isFinite(createdMs)
    ? Math.max(0, Math.floor((now.getTime() - createdMs) / 86_400_000))
    : 0;

  let billingMethod: FinanceCancellationFeedback["billing_method"] = "trial";
  if (sub.auto_renew || sub.billing_provider === "recurrente" || sub.billing_provider === "stripe") {
    billingMethod = "card";
  } else if (sub.last_payment_method === "courtesy" || Number(sub.price_gtq) === 0) {
    billingMethod = "courtesy";
  } else if (sub.plan_code !== "trial" || sub.last_payment_at) {
    billingMethod = "transfer";
  }

  const [accRes, txRes, usageRes] = await Promise.all([
    admin
      .from("finance_accounts")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("is_archived", false),
    admin
      .from("finance_transactions")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId),
    admin
      .from("ai_usage_logs")
      .select("feature_source, conversation_action")
      .eq("user_id", userId)
      .eq("status", "ok")
      .gte("created_at", monthStartIso)
      .lt("created_at", resetsAtIso)
      .limit(1000),
  ]);

  const {
    chatUsed: monthlyChatUsed,
    ocrUsed: monthlyOcrUsed,
    coachUsed: monthlyCoachUsed,
  } = countBillableMonthlyAiUsage(
    (usageRes.data ?? []) as Array<{
      feature_source?: string | null;
      conversation_action?: string | null;
    }>
  );

  return {
    effectiveTier: evalAccess.effectiveTier,
    billingMethod,
    tenureDays,
    accountsCount: accRes.count ?? 0,
    transactionsCount: txRes.count ?? 0,
    monthlyChatUsed,
    monthlyOcrUsed,
    monthlyCoachUsed,
    accessUntil: evalAccess.accessUntil,
  };
}

async function recordCancellationFeedback(params: {
  sub: FinanceSubscription;
  eventKind: SaasCancelEventKind;
  reasonCode: SaasCancelReasonCode;
  reasonDetail: string;
  wouldReturn: SaasWouldReturn;
  notifyOwner: boolean;
  dedupeWindowHours?: number;
}): Promise<FinanceCancellationFeedback | null> {
  const admin = createAdminClient();
  const now = new Date();
  const snapshot = await captureSubscriberBehaviorSnapshot(
    params.sub.user_id,
    params.sub,
    now
  );

  const cleanDetail = params.reasonDetail.trim().slice(0, 1000);
  const payload = {
    user_id: params.sub.user_id,
    event_kind: params.eventKind,
    reason_code: params.reasonCode,
    reason_detail: cleanDetail,
    would_return: params.wouldReturn,
    plan_code: params.sub.plan_code,
    effective_tier: snapshot.effectiveTier,
    billing_method: snapshot.billingMethod,
    price_gtq: Number(params.sub.price_gtq ?? DEFAULT_FOUNDER_PRICE_GTQ),
    tenure_days: snapshot.tenureDays,
    accounts_count: snapshot.accountsCount,
    transactions_count: snapshot.transactionsCount,
    monthly_chat_used: snapshot.monthlyChatUsed,
    monthly_ocr_used: snapshot.monthlyOcrUsed,
    monthly_coach_used: snapshot.monthlyCoachUsed,
    access_until: snapshot.accessUntil,
  };

  let savedRow: Record<string, unknown> | null = null;

  if (params.dedupeWindowHours && params.dedupeWindowHours > 0) {
    const windowIso = new Date(
      now.getTime() - params.dedupeWindowHours * 3_600_000
    ).toISOString();
    const { data: existing } = await admin
      .from("finance_cancellation_feedback")
      .select("id")
      .eq("user_id", params.sub.user_id)
      .eq("event_kind", params.eventKind)
      .gte("created_at", windowIso)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (existing?.id) {
      const { data: updatedRow, error: updateErr } = await admin
        .from("finance_cancellation_feedback")
        .update({
          reason_code: payload.reason_code,
          reason_detail: payload.reason_detail,
          would_return: payload.would_return,
          owner_followup_status: "new",
        })
        .eq("id", existing.id)
        .select("*")
        .single();
      if (!updateErr && updatedRow) {
        savedRow = updatedRow as Record<string, unknown>;
      }
    }
  }

  if (!savedRow) {
    const { data: insertedRow, error: insertErr } = await admin
      .from("finance_cancellation_feedback")
      .insert(payload)
      .select("*")
      .single();
    if (insertErr || !insertedRow) {
      return null;
    }
    savedRow = insertedRow as Record<string, unknown>;
  }

  const mapped = mapCancellationFeedback(savedRow);

  if (params.notifyOwner) {
    const ownerId = await resolveOwnerUserId();
    const ownerEmail = getConfiguredOwnerEmail();
    const accessUntilYmd = snapshot.accessUntil
      ? snapshot.accessUntil.slice(0, 10)
      : null;

    await notifyOwnerSubscriptionCancelled({
      ownerId,
      ownerEmail,
      feedbackId: mapped.id,
      eventKind: mapped.event_kind,
      customerName: params.sub.customer_name,
      customerEmail: params.sub.customer_email,
      reasonCode: mapped.reason_code,
      reasonDetail: mapped.reason_detail,
      wouldReturn: mapped.would_return,
      priceGtq: mapped.price_gtq,
      tenureDays: mapped.tenure_days,
      accountsCount: mapped.accounts_count,
      transactionsCount: mapped.transactions_count,
      monthlyChatUsed: mapped.monthly_chat_used,
      monthlyOcrUsed: mapped.monthly_ocr_used,
      accessUntilYmd,
    }).catch(() => undefined);
  }

  return mapped;
}

/**
 * Self-service cancellation of automatic card renewal (keeps already-paid days intact),
 * capturing optional exit feedback and alerting both customer and founder.
 */
export async function cancelCustomerAutoRenew(
  userId: string,
  feedback?: {
    reasonCode?: SaasCancelReasonCode;
    reasonDetail?: string;
    wouldReturn?: SaasWouldReturn;
  },
  options?: {
    eventKind?: SaasCancelEventKind;
    notifyOwner?: boolean;
  }
): Promise<{
  subscription: FinanceSubscription;
  accessUntilYmd: string | null;
  feedbackId: string | null;
}> {
  const sub = await getFinanceSubscriptionByUserId(userId);
  if (!sub) {
    throw new Error("No se encontró una suscripción activa para tu cuenta.");
  }

  if (sub.provider_subscription_id && isRecurrenteConfigured()) {
    await cancelRecurrenteSubscriptionAtPeriodEnd(sub.provider_subscription_id);
  }

  const nowIso = new Date().toISOString();
  const reasonCode: SaasCancelReasonCode = feedback?.reasonCode ?? "skipped";
  const reasonDetail = (feedback?.reasonDetail ?? "").trim().slice(0, 1000);
  const wouldReturn: SaasWouldReturn = feedback?.wouldReturn ?? "";

  const ownerId = await resolveOwnerUserId();
  await cleanupUncollectedOwnerReceivableSafe(ownerId, sub.owner_receivable_id);

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("finance_subscriptions")
    .update({
      auto_renew: false,
      cancel_at_period_end: true,
      cancelled_at: nowIso,
      last_cancel_reason: reasonCode === "skipped" ? "" : reasonCode,
      owner_receivable_id: null,
    })
    .eq("user_id", sub.user_id)
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(
      `No se pudo actualizar tu estado de renovación: ${error?.message ?? "error"}`
    );
  }

  const updated = mapSubscription(data as Record<string, unknown>);
  const accessUntilYmd = updated.current_period_end
    ? updated.current_period_end.slice(0, 10)
    : null;

  const [feedbackResult] = await Promise.allSettled([
    recordCancellationFeedback({
      sub,
      eventKind: options?.eventKind ?? "card_cancel",
      reasonCode,
      reasonDetail,
      wouldReturn,
      notifyOwner: options?.notifyOwner ?? true,
    }),
    notifyCustomerAutoRenewCancelled({
      userId: updated.user_id,
      customerEmail: updated.customer_email,
      customerName: updated.customer_name,
      accessUntilYmd,
    }),
  ]);

  const savedFeedback =
    feedbackResult.status === "fulfilled" ? feedbackResult.value : null;

  return {
    subscription: updated,
    accessUntilYmd,
    feedbackId: savedFeedback?.id ?? null,
  };
}

/**
 * Optional exit-survey feedback for non-auto-renew users (trial, bank transfer, or expired)
 * so the founder also learns from silent churn without touching Recurrente.
 */
export async function submitCustomerExitFeedback(params: {
  userId: string;
  reasonCode: Exclude<SaasCancelReasonCode, "skipped">;
  reasonDetail: string;
  wouldReturn: SaasWouldReturn;
}): Promise<{ feedback: FinanceCancellationFeedback }> {
  const sub = await getFinanceSubscriptionByUserId(params.userId);
  if (!sub) {
    throw new Error("No se encontró una suscripción asociada a tu cuenta.");
  }

  const evalAccess = evaluateSubscriptionAccess(sub);
  const eventKind: SaasCancelEventKind =
    evalAccess.effectiveTier === "trial" || sub.plan_code === "trial"
      ? "trial_exit"
      : "transfer_non_renewal";

  const admin = createAdminClient();
  await admin
    .from("finance_subscriptions")
    .update({
      last_cancel_reason: params.reasonCode,
    })
    .eq("user_id", sub.user_id);

  const saved = await recordCancellationFeedback({
    sub,
    eventKind,
    reasonCode: params.reasonCode,
    reasonDetail: params.reasonDetail,
    wouldReturn: params.wouldReturn,
    notifyOwner: true,
    dedupeWindowHours: 24,
  });

  if (!saved) {
    throw new Error("No se pudo guardar tu comentario. Intenta nuevamente.");
  }

  return { feedback: saved };
}

/**
 * Owner action: updates founder follow-up status and private learning note on a feedback item.
 */
export async function updateCancellationFollowupAsOwner(params: {
  feedbackId: string;
  status: SaasFollowupStatus;
  note: string;
}): Promise<{ feedback: FinanceCancellationFeedback }> {
  const admin = createAdminClient();
  const cleanNote = params.note.trim().slice(0, 500);
  const followedUpAt =
    params.status === "new" ? null : new Date().toISOString();

  const { data, error } = await admin
    .from("finance_cancellation_feedback")
    .update({
      owner_followup_status: params.status,
      owner_followup_note: cleanNote,
      owner_followed_up_at: followedUpAt,
    })
    .eq("id", params.feedbackId)
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(
      `No se pudo actualizar el seguimiento: ${error?.message ?? "registro no encontrado"}`
    );
  }

  return { feedback: mapCancellationFeedback(data as Record<string, unknown>) };
}

/**
 * Starts a PCI-safe Recurrente setup checkout so the customer can replace their card.
 */
export async function startCustomerCardUpdate(params: {
  userId: string;
  origin: string;
}): Promise<{ checkoutUrl: string }> {
  const sub = await getFinanceSubscriptionByUserId(params.userId);
  if (!sub) {
    throw new Error("No se encontró una suscripción asociada a tu cuenta.");
  }
  const res = await createRecurrenteCardSetupCheckout({
    userId: sub.user_id,
    customerEmail: sub.customer_email,
    providerCustomerId: sub.provider_customer_id || undefined,
    successUrl: `${params.origin}/pago/exito`,
    cancelUrl: `${params.origin}/pago/cancelado`,
  });
  return { checkoutUrl: res.checkoutUrl };
}

/**
 * Returns the set of user IDs eligible for automated finance cron jobs
 * (always includes the owner + any subscriber with active/trial/provisional access).
 */
export async function getEligibleFinanceCronUserIds(
  candidateUserIds: Iterable<string>
): Promise<Set<string>> {
  const candidates = [...new Set(candidateUserIds)];
  const eligible = new Set<string>();
  if (candidates.length === 0) return eligible;

  const ownerId = await resolveOwnerUserId();
  if (ownerId && candidates.includes(ownerId)) {
    eligible.add(ownerId);
  }

  const nonOwnerIds = candidates.filter((id) => id !== ownerId);
  if (nonOwnerIds.length === 0) return eligible;

  const admin = createAdminClient();
  const { data } = await admin
    .from("finance_subscriptions")
    .select("*")
    .in("user_id", nonOwnerIds);

  const now = new Date();
  for (const raw of (data ?? []) as Array<Record<string, unknown>>) {
    const sub = mapSubscription(raw);
    const evalRes = evaluateSubscriptionAccess(sub, now);
    if (evalRes.hasAiAccess) {
      eligible.add(sub.user_id);
    }
  }

  return eligible;
}

/**
 * Owner action: manually assigns an `unclaimed` Recurrente card payment
 * (e.g. customer paid via direct link with a different email) to a registered subscriber.
 */
export async function claimUnclaimedEventAsOwner(params: {
  ownerUserId: string;
  billingEventId: string;
  targetUserId: string;
  toAccountId?: string | null;
}): Promise<{
  subscription: FinanceSubscription;
  recordedIncomeAmountGtq: number;
}> {
  const admin = createAdminClient();
  const sub = await getFinanceSubscriptionByUserId(params.targetUserId);
  if (!sub) {
    throw new Error("No se encontró el suscriptor seleccionado.");
  }

  const now = new Date();
  const todayGt = todayInGuatemala(now);

  const { data: claimedRow, error: claimErr } = await admin
    .from("finance_billing_events")
    .update({
      status: "claimed",
      user_id: sub.user_id,
      claimed_by_user_id: sub.user_id,
      claimed_at: now.toISOString(),
    })
    .eq("id", params.billingEventId)
    .eq("status", "unclaimed")
    .select("*")
    .maybeSingle();

  if (claimErr || !claimedRow) {
    throw new Error("Este pago ya fue asignado anteriormente o no existe.");
  }

  const row = claimedRow as Record<string, unknown>;
  const paidGtq =
    row.amount_gtq !== null && Number(row.amount_gtq) > 0
      ? Number(row.amount_gtq)
      : sub.price_gtq || DEFAULT_FOUNDER_PRICE_GTQ;
  const provEventId = String(row.provider_event_id ?? params.billingEventId);
  const provSubId = String(row.provider_subscription_id ?? "");
  const provCusId = String(row.provider_customer_id ?? "");
  const receiptNumber =
    String(row.receipt_number ?? "") || buildSaasReceiptNumber(now, provEventId);
  const taxInvoiceUrl = String(row.tax_invoice_url ?? "");

  if (!row.receipt_number) {
    await admin
      .from("finance_billing_events")
      .update({ receipt_number: receiptNumber })
      .eq("id", params.billingEventId);
  }

  const currentEndMs = sub.current_period_end ? Date.parse(sub.current_period_end) : 0;
  const anchorMs = Math.max(now.getTime(), Number.isFinite(currentEndMs) ? currentEndMs : 0);
  const nextPeriodEnd = new Date(anchorMs + PAID_PERIOD_DAYS * 86_400_000);
  const nextDueYmd = todayInGuatemala(nextPeriodEnd);

  let nextReceivableId: string | null = null;
  try {
    const ownerPrefs = await getOrInitFinancePreferences(params.ownerUserId);
    const holdingAccountId =
      params.toAccountId ??
      (await getOrCreateRecurrenteHoldingAccount(params.ownerUserId)).account.id;
    const isInvoiced =
      ownerPrefs.recurrente_invoice_mode === "only_with_fel"
        ? Boolean(taxInvoiceUrl)
        : true;
    const customerLabel = sub.customer_name || sub.customer_email || "Cliente SaaS";
    const notes = `Cobro tarjeta Recurrente vinculado manualmente · Evento ${provEventId} (${sub.customer_email})`;
    const rec = await createFinanceReceivable(params.ownerUserId, {
      client_name: customerLabel.slice(0, 120),
      project_title: "Suscripción Colibrí Finanzas (Tarjeta)",
      category: "retainer",
      currency: "GTQ",
      original_amount: paidGtq,
      expected_date: todayGt,
      is_invoiced: isInvoiced,
      invoice_source: "subscription",
      notes,
    });
    await recordFinanceReceivableCollection(params.ownerUserId, rec.id, {
      amount: paidGtq,
      currency: "GTQ",
      tx_date: todayGt,
      to_account_id: holdingAccountId,
      is_invoiced: isInvoiced,
      invoice_source: "subscription",
      invoice_reference: taxInvoiceUrl,
      notes,
      source: "MANUAL",
    });

    const payloadObj =
      row.payload && typeof row.payload === "object" && !Array.isArray(row.payload)
        ? (row.payload as Record<string, unknown>)
        : null;
    const claimedMeta = extractRecurrentePaymentMeta(payloadObj);
    if (claimedMeta.gatewayFeeGtq || claimedMeta.felFeeGtq) {
      await recordRecurrentePaymentFeesForOwner({
        ownerUserId: params.ownerUserId,
        eventId: params.billingEventId,
        gatewayFee: claimedMeta.gatewayFeeGtq,
        felFee: claimedMeta.felFeeGtq,
        currency: "GTQ",
        txDate: todayGt,
        holdingAccountId,
        clientLabel: customerLabel,
        receiptNumber: receiptNumber || claimedMeta.receiptNumber,
        source: "MANUAL",
      });
    }

    nextReceivableId = await scheduleNextColibriRenewalReceivableSafe({
      ownerUserId: params.ownerUserId,
      sub,
      nextDueYmd,
      amountGtq: sub.price_gtq > 0 ? sub.price_gtq : paidGtq,
      isInvoiced: true,
      projectTitle: "Renovación Colibrí Finanzas (Tarjeta auto)",
      notes: `Próximo cobro automático cada 30 días · Colibrí Finanzas (${sub.customer_email})`,
    });
  } catch (finErr) {
    console.warn(
      "[finance-saas] owner manual claim income skipped:",
      finErr instanceof Error ? finErr.message : "unknown"
    );
  }

  const { data: updatedSubRow, error: subErr } = await admin
    .from("finance_subscriptions")
    .update({
      plan_code: sub.plan_code === "standard" ? "standard" : "founder",
      status: "active",
      current_period_end: nextPeriodEnd.toISOString(),
      provisional_until: null,
      monthly_chat_limit: Math.max(sub.monthly_chat_limit, PLAN_AI_LIMITS.paid.chat),
      monthly_ocr_limit: Math.max(sub.monthly_ocr_limit, PLAN_AI_LIMITS.paid.ocr),
      monthly_coach_limit: Math.max(sub.monthly_coach_limit, PLAN_AI_LIMITS.paid.coach),
      billing_provider: "recurrente",
      provider_customer_id: provCusId || sub.provider_customer_id || "",
      provider_subscription_id: provSubId || sub.provider_subscription_id || "",
      auto_renew: true,
      cancel_at_period_end: false,
      last_payment_at: now.toISOString(),
      last_payment_method: "card",
      owner_receivable_id: nextReceivableId,
    })
    .eq("user_id", sub.user_id)
    .select("*")
    .single();

  if (subErr || !updatedSubRow) {
    throw new Error(
      `Pago vinculado, pero falló la activación de suscripción: ${subErr?.message ?? "error"}`
    );
  }

  await notifyCustomerPaymentApproved({
    userId: sub.user_id,
    customerEmail: sub.customer_email,
    customerName: sub.customer_name,
    nextDueYmd,
    methodLabel: "Tarjeta automática (Recurrente)",
    tagKey: `owner-claim-${provEventId}`,
    amountGtq: paidGtq,
    receiptNumber,
    taxInvoiceUrl: taxInvoiceUrl || null,
  });

  return {
    subscription: mapSubscription(updatedSubRow as Record<string, unknown>),
    recordedIncomeAmountGtq: paidGtq,
  };
}

/**
 * Owner action: attaches a SAT FEL PDF URL or syncs `tax_invoice_url` from Recurrente
 * for a billing event or an approved transfer proof.
 */
export async function attachOrSyncInvoiceAsOwner(params: {
  source: "card" | "transfer";
  recordId: string;
  taxInvoiceUrl?: string;
  syncFromRecurrente?: boolean;
}): Promise<{ taxInvoiceUrl: string }> {
  const admin = createAdminClient();

  if (params.source === "transfer") {
    const cleanUrl = normalizeSafeInvoiceUrl(params.taxInvoiceUrl);
    if (params.taxInvoiceUrl && params.taxInvoiceUrl.trim() && !cleanUrl) {
      throw new Error("Ingresa una URL válida de factura (https://…).");
    }
    const { data, error } = await admin
      .from("finance_payment_proofs")
      .update({ tax_invoice_url: cleanUrl })
      .eq("id", params.recordId)
      .select("id")
      .maybeSingle();
    if (error || !data) {
      throw new Error("No se encontró el comprobante para adjuntar la factura.");
    }
    return { taxInvoiceUrl: cleanUrl };
  }

  // Card billing event
  const { data: existing, error: readErr } = await admin
    .from("finance_billing_events")
    .select("id, provider_intent_id, provider_event_id, tax_invoice_url")
    .eq("id", params.recordId)
    .maybeSingle();

  if (readErr || !existing) {
    throw new Error("No se encontró el evento de cobro solicitado.");
  }

  const row = existing as Record<string, unknown>;
  let finalUrl = normalizeSafeInvoiceUrl(params.taxInvoiceUrl);

  if (params.syncFromRecurrente) {
    const intentId =
      String(row.provider_intent_id ?? "").trim() ||
      String(row.provider_event_id ?? "").trim();
    const fetched = await fetchRecurrenteIntentInvoiceUrl(intentId);
    if (!fetched) {
      throw new Error(
        "Recurrente aún no reporta una factura FEL para este cobro (verifica si FEL está activo en Recurrente o adjunta el enlace manualmente)."
      );
    }
    finalUrl = fetched;
  } else if (params.taxInvoiceUrl && params.taxInvoiceUrl.trim() && !finalUrl) {
    throw new Error("Ingresa una URL válida de factura (https://…).");
  }

  const { error: updErr } = await admin
    .from("finance_billing_events")
    .update({ tax_invoice_url: finalUrl })
    .eq("id", params.recordId);

  if (updErr) {
    throw new Error(`No se pudo guardar la URL de factura: ${updErr.message}`);
  }

  return { taxInvoiceUrl: finalUrl };
}

/**
 * Unified billing history for the logged-in customer (`Mi Plan -> Facturación y comprobantes`),
 * merging both Recurrente card charges and bank transfer proofs, with lazy FEL URL sync.
 */
export async function listCustomerBillingHistory(
  userId: string
): Promise<SaasCustomerBillingRecord[]> {
  const admin = createAdminClient();
  const [proofsRes, eventsRes, satInvoices] = await Promise.all([
    admin
      .from("finance_payment_proofs")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(24),
    admin
      .from("finance_billing_events")
      .select("*")
      .eq("user_id", userId)
      .in("status", ["processed", "claimed", "failed"])
      .order("created_at", { ascending: false })
      .limit(24),
    listSatInvoicesBySaasUser(userId),
  ]);

  const rawProofs = ((proofsRes.data ?? []) as Array<Record<string, unknown>>).map(
    mapProof
  );
  const rawEvents = (eventsRes.data ?? []) as Array<Record<string, unknown>>;

  // Lazy FEL sync for up to 2 recent card payments missing `tax_invoice_url`
  const syncCandidates = rawEvents
    .filter(
      (ev) =>
        (ev.status === "processed" || ev.status === "claimed") &&
        !String(ev.tax_invoice_url ?? "").trim() &&
        String(ev.provider_intent_id ?? "").trim().length > 0 &&
        (String(ev.event_type ?? "").includes("succeeded") ||
          String(ev.event_type ?? "") === "checkout.completed")
    )
    .slice(0, 2);

  if (syncCandidates.length > 0 && isRecurrenteConfigured()) {
    await Promise.all(
      syncCandidates.map(async (ev) => {
        const intentId = String(ev.provider_intent_id ?? "").trim();
        const url = await fetchRecurrenteIntentInvoiceUrl(intentId);
        if (url) {
          ev.tax_invoice_url = url;
          await admin
            .from("finance_billing_events")
            .update({ tax_invoice_url: url })
            .eq("id", String(ev.id));
        }
      })
    );
  }

  const records: SaasCustomerBillingRecord[] = [];

  for (const p of rawProofs) {
    const createdDate = new Date(p.created_at);
    records.push({
      id: p.id,
      source: "transfer",
      receiptNumber:
        p.receipt_number ||
        (p.status === "approved"
          ? buildSaasReceiptNumber(
              Number.isFinite(createdDate.getTime()) ? createdDate : new Date(),
              p.id
            )
          : ""),
      reference: `Boleta #${p.reference_number}`,
      methodLabel: p.bank_name ? `Transferencia · ${p.bank_name}` : "Transferencia bancaria",
      amountGtq: p.amount_gtq,
      currency: "GTQ",
      status:
        p.status === "approved"
          ? "paid"
          : p.status === "rejected"
            ? "rejected"
            : "pending",
      createdAt: p.created_at,
      taxInvoiceUrl: p.tax_invoice_url ? p.tax_invoice_url : null,
      notes: p.notes || "",
    });
  }

  for (const ev of rawEvents) {
    const evType = String(ev.event_type ?? "").toLowerCase();
    const isSucceeded =
      (ev.status === "processed" || ev.status === "claimed") &&
      (evType.includes("succeeded") || evType === "checkout.completed");
    const isFailed = ev.status === "failed" || evType.includes("failed");
    if (!isSucceeded && !isFailed) continue;

    const createdAt = String(ev.created_at);
    const createdDate = new Date(createdAt);
    const provEventId = String(ev.provider_event_id ?? ev.id);
    records.push({
      id: String(ev.id),
      source: "card",
      receiptNumber:
        String(ev.receipt_number ?? "") ||
        (isSucceeded
          ? buildSaasReceiptNumber(
              Number.isFinite(createdDate.getTime()) ? createdDate : new Date(),
              provEventId
            )
          : ""),
      reference: provEventId,
      methodLabel: "Tarjeta automática (Recurrente)",
      amountGtq: Number(ev.amount_gtq ?? DEFAULT_FOUNDER_PRICE_GTQ),
      currency: String(ev.currency ?? "GTQ"),
      status: isSucceeded ? "paid" : "failed",
      createdAt,
      taxInvoiceUrl: String(ev.tax_invoice_url ?? "").trim() || null,
      notes: isFailed
        ? String(ev.error_message ?? "") || "Cobro con tarjeta rechazado por el banco."
        : "",
    });
  }

  // Merge uploaded SAT FEL invoices (fills any missing links and exposes manual/admin-uploaded PDFs)
  const origin = resolveFinanceOrigin();
  const seenRecordIds = new Set(records.map((r) => r.id));
  for (const inv of satInvoices) {
    const dlUrl =
      inv.storage_path || inv.external_url
        ? buildInvoiceDownloadUrl(origin, inv.share_token)
        : null;
    if (inv.source_record_id && seenRecordIds.has(inv.source_record_id)) {
      const match = records.find((r) => r.id === inv.source_record_id);
      if (match && !match.taxInvoiceUrl && dlUrl) {
        match.taxInvoiceUrl = dlUrl;
      }
      continue;
    }
    records.push({
      id: inv.id,
      source: "transfer",
      receiptNumber: inv.dte_number || `FEL-${inv.period_month}`,
      reference: inv.dte_number
        ? `DTE ${inv.dte_number}`
        : inv.project_label || "Factura SAT (FEL)",
      methodLabel: "Factura SAT (FEL)",
      amountGtq: inv.amount,
      currency: inv.currency,
      status: "paid",
      createdAt: `${inv.issue_date}T12:00:00.000Z`,
      taxInvoiceUrl: dlUrl,
      notes: inv.notes || "",
    });
  }

  records.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return records;
}
