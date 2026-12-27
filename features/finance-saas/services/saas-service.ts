import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { isBosqueOwnerEmail, resolveOwnerUserId } from "@/lib/auth/owner";
import { isWebPushConfigured, sendPushToUser } from "@/lib/push/web-push";
import {
  createFinanceReceivable,
  getFinanceReceivableById,
  getOrInitFinancePreferences,
  recordFinanceReceivableCollection,
} from "@/features/finance/services/finance-repository";
import { formatMoney } from "@/features/finance/types";
import {
  DEFAULT_FOUNDER_PRICE_GTQ,
  PAID_PERIOD_DAYS,
  PLAN_AI_LIMITS,
  PROVISIONAL_PASS_HOURS,
  TRIAL_DURATION_DAYS,
  type AiQuotaUsageSnapshot,
  type FinancePaymentProof,
  type FinancePaymentProofWithCustomer,
  type FinanceSaasPlanCode,
  type FinanceSaasStatus,
  type FinanceSubscription,
  type PaymentProofConfidence,
  type PaymentProofStatus,
  type SaasBankTransferDetails,
  type SaasSessionPayload,
} from "../types";
import { evaluateSubscriptionAccess } from "../utils/access-rules";
import { computeTransferReferenceHash } from "../utils/receipt-hash";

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
    customer_email: String(row.customer_email ?? ""),
    customer_name: String(row.customer_name ?? ""),
    owner_receivable_id:
      typeof row.owner_receivable_id === "string" ? row.owner_receivable_id : null,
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
    status: String(row.status ?? "pending") as PaymentProofStatus,
    reviewed_at: typeof row.reviewed_at === "string" ? row.reviewed_at : null,
    notes: String(row.notes ?? ""),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

export function getMonthBoundariesUtc(now: Date = new Date()): {
  monthKey: string;
  monthStartIso: string;
  resetsAtIso: string;
} {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  const monthStart = new Date(Date.UTC(year, month, 1, 0, 0, 0, 0));
  const nextMonthStart = new Date(Date.UTC(year, month + 1, 1, 0, 0, 0, 0));
  const monthKey = `${year}-${String(month + 1).padStart(2, "0")}`;
  return {
    monthKey,
    monthStartIso: monthStart.toISOString(),
    resetsAtIso: nextMonthStart.toISOString(),
  };
}

export async function getMonthlyAiUsageCounts(
  userId: string,
  now: Date = new Date()
): Promise<{
  monthKey: string;
  resetsAt: string;
  chatUsed: number;
  ocrUsed: number;
  coachUsed: number;
}> {
  const { monthKey, monthStartIso, resetsAtIso } = getMonthBoundariesUtc(now);
  const admin = createAdminClient();
  const { data } = await admin
    .from("ai_usage_logs")
    .select("feature_source")
    .eq("user_id", userId)
    .eq("status", "ok")
    .gte("created_at", monthStartIso)
    .limit(2000);

  let chatUsed = 0;
  let ocrUsed = 0;
  let coachUsed = 0;
  for (const row of (data ?? []) as Array<{ feature_source?: string }>) {
    const src = row.feature_source ?? "colibri_chat";
    if (src === "colibri_chat") chatUsed += 1;
    else if (src === "finance_statement_ocr") ocrUsed += 1;
    else if (src === "finance_stewardship_coach") coachUsed += 1;
  }

  return { monthKey, resetsAt: resetsAtIso, chatUsed, ocrUsed, coachUsed };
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

  const ownerId = explicitOwnerId ?? (await resolveOwnerUserId());
  if (!ownerId) {
    return {
      bankName: envBank,
      accountType: envType,
      accountNumber: envNumber,
      accountHolder: envHolder,
      founderPriceGtq: envPrice,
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
        "saas_bank_name, saas_bank_account_type, saas_bank_account_number, saas_bank_account_holder, saas_founder_price_gtq"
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

    const resolved: SaasBankTransferDetails = {
      bankName,
      accountType,
      accountNumber,
      accountHolder,
      founderPriceGtq,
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
  }
): Promise<SaasBankTransferDetails> {
  await getOrInitFinancePreferences(ownerUserId);
  const admin = createAdminClient();
  const { error } = await admin
    .from("finance_preferences")
    .update({
      saas_bank_name: input.bankName.trim().slice(0, 120),
      saas_bank_account_type: input.accountType.trim().slice(0, 60) || "Monetaria",
      saas_bank_account_number: input.accountNumber.trim().slice(0, 80),
      saas_bank_account_holder: input.accountHolder.trim().slice(0, 120),
      saas_founder_price_gtq: Math.max(0, Math.round(input.founderPriceGtq * 100) / 100),
    })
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
      if (patched) return mapSubscription(patched as Record<string, unknown>);
    }
    return existing;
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

  // Auto-register lead as receivable in owner's Por cobrar + notify owner via Web Push
  if (ownerId && ownerId !== user.id && !sub.owner_receivable_id) {
    try {
      const expectedDate = addDaysYmd(now, TRIAL_DURATION_DAYS);
      const receivable = await createFinanceReceivable(ownerId, {
        client_name: derivedName.slice(0, 120),
        project_title: "Suscripción Colibrí Finanzas (Fundador)",
        category: "retainer",
        currency: "GTQ",
        original_amount: founderPrice,
        expected_date: expectedDate,
        reminder_days_before: [2, 0],
        notes: `Nuevo registro SaaS · Correo: ${cleanEmail || "sin correo"} · Prueba 14 días (vence ${expectedDate})`,
      });

      const { data: linked } = await admin
        .from("finance_subscriptions")
        .update({ owner_receivable_id: receivable.id })
        .eq("user_id", user.id)
        .select("*")
        .maybeSingle();
      if (linked) sub = mapSubscription(linked as Record<string, unknown>);

      if (isWebPushConfigured()) {
        await sendPushToUser(ownerId, {
          title: "Nuevo registro en Colibrí Finanzas",
          body: `${derivedName} (${cleanEmail || "sin correo"}) inició prueba 14d · Por cobrar ${formatMoney(founderPrice, "GTQ")} el ${expectedDate}.`,
          url: "/finanzas?tab=cobrar",
          tag: `saas-signup-${user.id}`,
          urgency: "normal",
          actionLabel: "Ver Por cobrar",
        }).catch(() => undefined);
      }
    } catch (leadErr) {
      console.warn(
        "[finance-saas] auto receivable/push skipped:",
        leadErr instanceof Error ? leadErr.message : "unknown"
      );
    }
  }

  return sub;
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
    const [bankDetails, proofsRes] = await Promise.all([
      getSaasBankTransferDetails(user.id),
      admin
        .from("finance_payment_proofs")
        .select("id", { count: "exact", head: true })
        .eq("status", "pending"),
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
    };
  }

  const now = new Date();
  const [bankDetails, sub, usage] = await Promise.all([
    resolveOwnerUserId().then((ownerId) => getSaasBankTransferDetails(ownerId)),
    ensureCustomerSubscriptionAndLead({
      id: user.id,
      email,
      displayName,
    }),
    getMonthlyAiUsageCounts(user.id, now),
  ]);
  const access = evaluateSubscriptionAccess(sub, now);
  const quota: AiQuotaUsageSnapshot = {
    monthKey: usage.monthKey,
    resetsAt: usage.resetsAt,
    chatUsed: usage.chatUsed,
    chatLimit: access.limits.chat,
    ocrUsed: usage.ocrUsed,
    ocrLimit: access.limits.ocr,
    coachUsed: usage.coachUsed,
    coachLimit: access.limits.coach,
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

export async function submitTransferProofForUser(params: {
  user: { id: string; email?: string | null; displayName?: string | null };
  bankName: string;
  amountGtq: number;
  transferDate: string | null;
  referenceNumber: string;
  ocrConfidence: PaymentProofConfidence;
  ocrSummary: string;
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
      status: "pending",
      notes: (params.notes ?? "").trim().slice(0, 500),
    })
    .select("*")
    .single();

  if (proofErr || !proofRow) {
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

  // Notify owner via Web Push
  const ownerId = await resolveOwnerUserId();
  if (ownerId && ownerId !== params.user.id && isWebPushConfigured()) {
    const label = updatedSub.customer_name || updatedSub.customer_email || "Cliente";
    await sendPushToUser(ownerId, {
      title: "Pago SaaS por confirmar",
      body: `${label} envió comprobante ${proof.bank_name} por ${formatMoney(proof.amount_gtq, "GTQ")} (Boleta #${proof.reference_number}).`,
      url: "/finanzas?tab=cobrar",
      tag: `saas-proof-${proof.id}`,
      urgency: "high",
      actionLabel: "Confirmar pago",
    }).catch(() => undefined);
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

export async function listOwnerSaasDashboard(ownerUserId: string): Promise<{
  proofs: FinancePaymentProofWithCustomer[];
  subscribers: FinanceSubscription[];
  bankDetails: SaasBankTransferDetails;
}> {
  const admin = createAdminClient();
  const [proofsRes, subsRes, bankDetails] = await Promise.all([
    admin
      .from("finance_payment_proofs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(40),
    admin
      .from("finance_subscriptions")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100),
    getSaasBankTransferDetails(ownerUserId),
  ]);

  if (proofsRes.error) {
    throw new Error(`No se pudieron cargar comprobantes: ${proofsRes.error.message}`);
  }
  if (subsRes.error) {
    throw new Error(`No se pudieron cargar suscriptores: ${subsRes.error.message}`);
  }

  const subscribers = ((subsRes.data ?? []) as Array<Record<string, unknown>>).map(
    mapSubscription
  );
  const subByUser = new Map(subscribers.map((s) => [s.user_id, s]));

  const proofs: FinancePaymentProofWithCustomer[] = (
    (proofsRes.data ?? []) as Array<Record<string, unknown>>
  ).map((raw) => {
    const p = mapProof(raw);
    const s = subByUser.get(p.user_id);
    return {
      ...p,
      customer_name: s?.customer_name || s?.customer_email || "Cliente",
      customer_email: s?.customer_email || "",
      subscription_status: s?.status ?? null,
      subscription_plan: s?.plan_code ?? null,
    };
  });

  return { proofs, subscribers, bankDetails };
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

    if (isWebPushConfigured()) {
      await sendPushToUser(sub.user_id, {
        title: "Revisa tu comprobante de pago",
        body:
          reviewNote ||
          `No pudimos confirmar la boleta #${existingProof.reference_number}. Sube una captura más clara o verifica el depósito.`,
        url: "/finanzas",
        tag: `saas-proof-reject-${existingProof.id}`,
        urgency: "normal",
        actionLabel: "Ver estado",
      }).catch(() => undefined);
    }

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

  const { data: appProof, error: appErr } = await admin
    .from("finance_payment_proofs")
    .update({
      status: "approved",
      reviewed_at: now.toISOString(),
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
    const nextRec = await createFinanceReceivable(params.ownerUserId, {
      client_name: customerLabel.slice(0, 120),
      project_title: "Renovación Colibrí Finanzas (Fundador)",
      category: "retainer",
      currency: "GTQ",
      original_amount: sub.price_gtq || DEFAULT_FOUNDER_PRICE_GTQ,
      expected_date: nextDueYmd,
      reminder_days_before: [2, 0],
      notes: `Renovación mensual SaaS · Correo: ${sub.customer_email}`,
    });
    nextReceivableId = nextRec.id;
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
    })
    .eq("user_id", sub.user_id)
    .select("*")
    .single();

  if (activeSubErr || !activeSubRow) {
    throw new Error(
      `Pago aprobado, pero falló la activación de suscripción: ${activeSubErr?.message ?? "error"}`
    );
  }

  if (isWebPushConfigured()) {
    await sendPushToUser(sub.user_id, {
      title: "Pago confirmado · Colibrí Finanzas",
      body: `Tu plan está activo hasta el ${nextDueYmd} con cuota completa de Colibrí IA.`,
      url: "/finanzas",
      tag: `saas-proof-approved-${existingProof.id}`,
      urgency: "normal",
      actionLabel: "Abrir Finanzas",
    }).catch(() => undefined);
  }

  return {
    proof: mapProof(appProof as Record<string, unknown>),
    subscription: mapSubscription(activeSubRow as Record<string, unknown>),
    recordedIncomeAmountGtq: existingProof.amount_gtq,
  };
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
