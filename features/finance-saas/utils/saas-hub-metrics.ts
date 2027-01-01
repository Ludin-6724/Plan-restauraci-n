import type {
  ClientMaintenanceContract,
  ExternalBillingApp,
} from "@/features/client-maintenance/types";
import { evaluateTenantAccess } from "@/features/client-maintenance/utils/maintenance-rules";
import type {
  FinancePaymentProofWithCustomer,
  SaasBillingEventAdminView,
  SaasChurnSummary,
  SaasSubscriberAdminView,
} from "../types";

export type SaasSystemScope = "all" | "colibri" | "direct" | `app:${string}`;
export type SaasSystemKind = "colibri" | "app" | "direct";

export type UnifiedSubscriptionStatus =
  | "active"
  | "trialing"
  | "provisional"
  | "expired"
  | "past_due"
  | "pending_activation"
  | "expired_trial"
  | "suspended"
  | "cancelled";

export type UnifiedPaymentChannel = "card" | "transfer" | "manual";
export type UnifiedPaymentStatus =
  | "paid"
  | "pending"
  | "failed"
  | "rejected"
  | "unclaimed"
  | "technical";

export interface SaasSystemBreakdown {
  scopeKey: Exclude<SaasSystemScope, "all">;
  label: string;
  kind: SaasSystemKind;
  appId: string | null;
  totalClients: number;
  activeCount: number;
  trialingCount: number;
  expiringSoonCount: number;
  attentionCount: number;
  expiredTrialCount: number;
  pastDueCount: number;
  pausedCount: number;
  autoRenewCount: number;
  activeMrrGtq: number;
  collectedGrossGtq: number;
  feesGtq: number;
  collectedNetGtq: number;
  paymentsCount: number;
  cardCollectedGrossGtq: number;
  cardFeesGtq: number;
  cardCollectedNetGtq: number;
  collectionRatePct: number;
  nextDueDate: string | null;
  nextDueClient: string | null;
}

export interface SaasMonthlyTrendSystemSlice {
  scopeKey: Exclude<SaasSystemScope, "all">;
  label: string;
  kind: SaasSystemKind;
  grossGtq: number;
  feesGtq: number;
  netGtq: number;
  paymentsCount: number;
}

export interface SaasMonthlyTrendPoint {
  monthKey: string;
  shortLabel: string;
  longLabel: string;
  totalGrossGtq: number;
  totalFeesGtq: number;
  totalNetGtq: number;
  paymentsCount: number;
  bySystem: SaasMonthlyTrendSystemSlice[];
}

export interface UnifiedSubscriptionItem {
  id: string;
  source: "colibri" | "maintenance";
  scopeKey: Exclude<SaasSystemScope, "all">;
  systemLabel: string;
  clientName: string;
  clientEmail: string;
  subtitle: string;
  status: UnifiedSubscriptionStatus;
  statusLabel: string;
  amount: number;
  currency: string;
  amountGtqNormalized30d: number;
  billingIntervalDays: number;
  autoRenew: boolean;
  cancelAtPeriodEnd: boolean;
  isCourtesy: boolean;
  isExpiringSoon: boolean;
  needsAttention: boolean;
  isPaused: boolean;
  daysRemaining: number | null;
  hoursRemaining: number | null;
  nextDateIsoOrYmd: string | null;
  nextDateLabel: string;
  lastPaymentAt: string | null;
  lastPaymentAmount: number | null;
  lastPaymentNet: number | null;
  lastPaymentInvoiceUrl: string;
  lastPaymentFeeRecorded: boolean;
  lastPaymentEventId: string | null;
  lastPaymentTotalFees: number | null;
  pendingProofsCount: number;
  approvedPaymentsCount: number;
  notes: string;
  createdAt: string;
  urgencyRank: number;
  colibriSubscriber?: SaasSubscriberAdminView;
  maintenanceContract?: ClientMaintenanceContract;
}

export interface UnifiedPaymentItem {
  id: string;
  source: "colibri_proof" | "colibri_card" | "maintenance_card";
  scopeKey: Exclude<SaasSystemScope, "all">;
  systemLabel: string;
  channel: UnifiedPaymentChannel;
  channelLabel: string;
  status: UnifiedPaymentStatus;
  isMonetary: boolean;
  countsAsCollected: boolean;
  monthKeyGt: string;
  dateGtYmd: string;
  createdAt: string;
  customerName: string;
  customerEmail: string;
  reference: string;
  receiptNumber: string;
  cardLabel: string;
  currency: string;
  grossGtq: number;
  gatewayFeeGtq: number;
  felFeeGtq: number;
  totalFeesGtq: number;
  netGtq: number;
  invoiceUrl: string;
  feeRecorded: boolean;
  contractId: string | null;
  errorMessage: string;
  notes: string;
  proof?: FinancePaymentProofWithCustomer;
  billingEvent?: SaasBillingEventAdminView;
}

export interface SaasHubScopedKpis {
  scope: SaasSystemScope;
  selectedMonth: string;
  selectedMonthLabel: string;
  collectedGrossGtq: number;
  totalFeesGtq: number;
  collectedNetGtq: number;
  paymentsCount: number;
  cardCollectedGrossGtq: number;
  cardFeesGtq: number;
  cardCollectedNetGtq: number;
  activeMrrGtq: number;
  collectionRatePct: number;
  activeCount: number;
  autoRenewCount: number;
  trialingCount: number;
  expiringSoonCount: number;
  attentionCount: number;
  pendingProofsCount: number;
  unclaimedEventsCount: number;
  expiredCount: number;
  expiredTrialCount: number;
  pastDueCount: number;
  unreviewedFeedbackCount: number;
  pausedCount: number;
  totalClients: number;
}

export interface SaasHubComputedView {
  selectedMonth: string;
  currentMonthGt: string;
  systems: SaasSystemBreakdown[];
  kpis: SaasHubScopedKpis;
  monthlyTrend: SaasMonthlyTrendPoint[];
  allSubscriptions: UnifiedSubscriptionItem[];
  scopedSubscriptions: UnifiedSubscriptionItem[];
  allPayments: UnifiedPaymentItem[];
  scopedPayments: UnifiedPaymentItem[];
}

const GUATEMALA_TZ = "America/Guatemala";
const MONTH_KEY_RE = /^(\d{4})-(\d{2})$/;
const YMD_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

const MONTHS_ES_LONG = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
] as const;

const MONTHS_ES_SHORT = [
  "ene",
  "feb",
  "mar",
  "abr",
  "may",
  "jun",
  "jul",
  "ago",
  "sep",
  "oct",
  "nov",
  "dic",
] as const;

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Normalizes any Date, ISO timestamp, YYYY-MM-DD, or YYYY-MM string
 * into its `YYYY-MM` calendar month in Guatemala time (`America/Guatemala`, UTC-6).
 */
export function toGuatemalaMonthKey(
  input: string | Date | null | undefined
): string {
  if (!input) return "";
  if (typeof input === "string") {
    const trimmed = input.trim();
    if (MONTH_KEY_RE.test(trimmed)) return trimmed;
    if (YMD_RE.test(trimmed)) return trimmed.slice(0, 7);
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) return "";
    return formatDateToGuatemalaMonthKey(parsed);
  }
  if (Number.isNaN(input.getTime())) return "";
  return formatDateToGuatemalaMonthKey(input);
}

function formatDateToGuatemalaMonthKey(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: GUATEMALA_TZ,
    year: "numeric",
    month: "2-digit",
  }).formatToParts(date);
  const year = parts.find((p) => p.type === "year")?.value ?? "";
  const month = parts.find((p) => p.type === "month")?.value ?? "";
  return year && month ? `${year}-${month}` : "";
}

/**
 * Converts any Date, ISO timestamp, or YYYY-MM-DD into `YYYY-MM-DD` in Guatemala time.
 */
export function toGuatemalaDateYmd(
  input: string | Date | null | undefined
): string {
  if (!input) return "";
  if (typeof input === "string") {
    const trimmed = input.trim();
    if (YMD_RE.test(trimmed)) return trimmed;
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) return "";
    return formatDateToGuatemalaYmd(parsed);
  }
  if (Number.isNaN(input.getTime())) return "";
  return formatDateToGuatemalaYmd(input);
}

function formatDateToGuatemalaYmd(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: GUATEMALA_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const year = parts.find((p) => p.type === "year")?.value ?? "";
  const month = parts.find((p) => p.type === "month")?.value ?? "";
  const day = parts.find((p) => p.type === "day")?.value ?? "";
  return year && month && day ? `${year}-${month}-${day}` : "";
}

/**
 * Formats an ISO timestamp or YYYY-MM-DD string as concise Spanish date in Guatemala time
 * (e.g. `29 dic 2026`). Prevents UTC timestamps after 18:00 GT from showing the next day.
 */
export function formatGuatemalaShortDateEs(
  input: string | null | undefined
): string {
  if (!input) return "—";
  const ymd = toGuatemalaDateYmd(input);
  const match = YMD_RE.exec(ymd);
  if (!match) return input;
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  const monthLabel = MONTHS_ES_SHORT[monthIdx];
  if (!monthLabel) return ymd;
  return `${day} ${monthLabel} ${year}`;
}

export function formatMonthShortEs(monthKey: string): string {
  const match = MONTH_KEY_RE.exec(monthKey.trim());
  if (!match) return monthKey;
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const shortName = MONTHS_ES_SHORT[monthIdx] ?? match[2];
  return `${shortName} ${year}`;
}

export function formatMonthLongEs(monthKey: string): string {
  const match = MONTH_KEY_RE.exec(monthKey.trim());
  if (!match) return monthKey;
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const longName = MONTHS_ES_LONG[monthIdx] ?? match[2];
  return `${longName} ${year}`;
}

export function shiftMonthKey(monthKey: string, deltaMonths: number): string {
  const match = MONTH_KEY_RE.exec(monthKey.trim());
  if (!match) return monthKey;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const d = new Date(Date.UTC(year, month - 1 + deltaMonths, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function buildRecentMonthKeys(
  anchorMonthKey: string,
  count = 6
): string[] {
  const safeCount = Math.max(1, Math.min(24, Math.round(count)));
  const out: string[] = [];
  for (let i = safeCount - 1; i >= 0; i -= 1) {
    out.push(shiftMonthKey(anchorMonthKey, -i));
  }
  return out;
}

function diffDaysFromYmd(targetYmd: string, baseYmd: string): number | null {
  const m1 = YMD_RE.exec(targetYmd);
  const m2 = YMD_RE.exec(baseYmd);
  if (!m1 || !m2) return null;
  const t1 = Date.UTC(Number(m1[1]), Number(m1[2]) - 1, Number(m1[3]));
  const t2 = Date.UTC(Number(m2[1]), Number(m2[2]) - 1, Number(m2[3]));
  return Math.round((t1 - t2) / 86_400_000);
}

function normalizeToGtq(amount: number, currency: string, fxUsdToGtq: number): number {
  if (!Number.isFinite(amount)) return 0;
  return currency.trim().toUpperCase() === "USD"
    ? round2(amount * fxUsdToGtq)
    : round2(amount);
}

function isManualProof(proof: FinancePaymentProofWithCustomer): boolean {
  const ref = (proof.reference_number ?? "").trim().toUpperCase();
  const bank = (proof.bank_name ?? "").trim().toLowerCase();
  return (
    ref.startsWith("MANUAL-") ||
    (proof.ocr_confidence === "manual" &&
      (bank.includes("manual") || bank.includes("efectivo")))
  );
}

export function computeSaasHubView(params: {
  subscribers: ReadonlyArray<SaasSubscriberAdminView>;
  proofs: ReadonlyArray<FinancePaymentProofWithCustomer>;
  billingEvents: ReadonlyArray<SaasBillingEventAdminView>;
  maintenanceContracts: ReadonlyArray<ClientMaintenanceContract>;
  externalApps: ReadonlyArray<ExternalBillingApp>;
  churnSummary?: SaasChurnSummary | null;
  selectedMonth?: string;
  scope?: SaasSystemScope;
  fxUsdToGtq?: number;
  now?: Date;
}): SaasHubComputedView {
  const now = params.now ?? new Date();
  const currentMonthGt = toGuatemalaMonthKey(now);
  const todayGt = toGuatemalaDateYmd(now);
  const selectedMonth =
    params.selectedMonth && MONTH_KEY_RE.test(params.selectedMonth.trim())
      ? params.selectedMonth.trim()
      : currentMonthGt;
  const scope: SaasSystemScope = params.scope ?? "all";
  const fxUsdToGtq =
    params.fxUsdToGtq && Number.isFinite(params.fxUsdToGtq) && params.fxUsdToGtq > 0
      ? params.fxUsdToGtq
      : 7.75;

  const appById = new Map<string, ExternalBillingApp>();
  for (const app of params.externalApps) {
    appById.set(app.id, app);
  }

  const contractById = new Map<string, ClientMaintenanceContract>();
  for (const contract of params.maintenanceContracts) {
    contractById.set(contract.id, contract);
  }

  // 1) Normalize ALL subscriptions (Colibrí Finanzas + Connected SaaS Apps + Direct contracts)
  const allSubscriptions: UnifiedSubscriptionItem[] = [];

  for (const sub of params.subscribers) {
    const isCourtesy =
      Number(sub.price_gtq) === 0 || sub.last_payment_method === "courtesy";
    let status: UnifiedSubscriptionStatus;
    let statusLabel: string;
    let urgencyRank: number;

    if (sub.is_suspended) {
      status = "suspended";
      statusLabel = "Suspendido";
      urgencyRank = 7;
    } else if (sub.effective_tier === "paid") {
      status = "active";
      statusLabel = `Activo · ${sub.days_remaining}d`;
      urgencyRank = sub.expiring_soon ? 2 : 5;
    } else if (sub.effective_tier === "provisional") {
      status = "provisional";
      statusLabel = `Pase 48h · ${sub.hours_remaining}h`;
      urgencyRank = 3;
    } else if (sub.effective_tier === "trial") {
      status = "trialing";
      statusLabel = `Prueba · ${sub.days_remaining}d`;
      urgencyRank = sub.expiring_soon ? 2 : 4;
    } else {
      status = "expired";
      statusLabel = "Vencido";
      urgencyRank = 1;
    }

    if (sub.pending_proofs_count > 0 && !sub.is_suspended) {
      urgencyRank = 0;
    }

    const monthlyMrrGtq =
      !sub.is_suspended && sub.effective_tier === "paid"
        ? round2(Number(sub.price_gtq ?? 0))
        : 0;

    allSubscriptions.push({
      id: `colibri:${sub.user_id}`,
      source: "colibri",
      scopeKey: "colibri",
      systemLabel: "Colibrí Finanzas",
      clientName: sub.customer_name || "Sin nombre",
      clientEmail: sub.customer_email || "",
      subtitle: sub.customer_email || "Sin correo",
      status,
      statusLabel,
      amount: round2(Number(sub.price_gtq ?? 0)),
      currency: "GTQ",
      amountGtqNormalized30d: monthlyMrrGtq,
      billingIntervalDays: 30,
      autoRenew: Boolean(sub.auto_renew),
      cancelAtPeriodEnd: Boolean(sub.cancel_at_period_end),
      isCourtesy,
      isExpiringSoon: Boolean(sub.expiring_soon),
      needsAttention:
        !sub.is_suspended &&
        (sub.effective_tier === "expired" || sub.pending_proofs_count > 0),
      isPaused: sub.is_suspended,
      daysRemaining: sub.is_suspended ? null : sub.days_remaining,
      hoursRemaining: sub.is_suspended ? null : sub.hours_remaining,
      nextDateIsoOrYmd: sub.is_suspended ? null : sub.access_until,
      nextDateLabel: sub.is_suspended ? "Pausado" : "Vence",
      lastPaymentAt: sub.last_payment_at ?? null,
      lastPaymentAmount: sub.last_payment_at ? Number(sub.price_gtq ?? 0) : null,
      lastPaymentNet: null,
      lastPaymentInvoiceUrl: "",
      lastPaymentFeeRecorded: false,
      lastPaymentEventId: null,
      lastPaymentTotalFees: null,
      pendingProofsCount: sub.pending_proofs_count,
      approvedPaymentsCount: sub.approved_proofs_count,
      notes: sub.admin_notes || "",
      createdAt: sub.created_at,
      urgencyRank,
      colibriSubscriber: sub,
    });
  }

  for (const contract of params.maintenanceContracts) {
    const parentApp = contract.app_id ? appById.get(contract.app_id) ?? null : null;
    const scopeKey: Exclude<SaasSystemScope, "all"> = parentApp
      ? `app:${parentApp.id}`
      : "direct";
    const systemLabel = parentApp?.display_name || "Contratos directos";

    const access = evaluateTenantAccess({
      status: contract.status,
      trialEndsAt: contract.trial_ends_at,
      now,
    });
    const isExpiredTrial =
      contract.status === "trialing" &&
      access.effectiveStatus === "pending_activation";

    let daysRemaining: number | null = null;
    if (access.effectiveStatus === "trialing" && contract.trial_ends_at) {
      const diffMs = Date.parse(contract.trial_ends_at) - now.getTime();
      daysRemaining = Number.isFinite(diffMs)
        ? Math.max(1, Math.ceil(diffMs / 86_400_000))
        : null;
    } else if (access.effectiveStatus === "active" && contract.next_due_date) {
      daysRemaining = diffDaysFromYmd(contract.next_due_date, todayGt);
    }

    let status: UnifiedSubscriptionStatus;
    let statusLabel: string;
    let urgencyRank: number;

    if (access.effectiveStatus === "past_due") {
      status = "past_due";
      statusLabel = "Atrasado";
      urgencyRank = 0;
    } else if (isExpiredTrial) {
      status = "expired_trial";
      statusLabel = "Prueba vencida";
      urgencyRank = 1;
    } else if (access.effectiveStatus === "pending_activation") {
      status = "pending_activation";
      statusLabel = "Pendiente de activar";
      urgencyRank = 2;
    } else if (access.effectiveStatus === "trialing") {
      status = "trialing";
      statusLabel =
        daysRemaining !== null ? `Prueba · ${daysRemaining}d` : "En prueba";
      urgencyRank = daysRemaining !== null && daysRemaining <= 3 ? 2 : 4;
    } else if (access.effectiveStatus === "active") {
      status = "active";
      statusLabel = "Activo";
      urgencyRank = 5;
    } else {
      status = "cancelled";
      statusLabel = "Cancelado";
      urgencyRank = 8;
    }

    const amountGtq = normalizeToGtq(contract.amount, contract.currency, fxUsdToGtq);
    const normalizedMrrGtq =
      access.effectiveStatus === "active"
        ? round2(amountGtq * (30 / Math.max(1, contract.billing_interval_days)))
        : 0;
    const isExpiringSoon =
      access.effectiveStatus === "trialing" &&
      daysRemaining !== null &&
      daysRemaining <= 3;

    const latest = contract.latest_payment ?? null;
    const nextDateIsoOrYmd =
      access.effectiveStatus === "cancelled"
        ? null
        : access.effectiveStatus === "trialing"
          ? contract.trial_ends_at || contract.next_due_date || null
          : contract.next_due_date || null;

    allSubscriptions.push({
      id: `maint:${contract.id}`,
      source: "maintenance",
      scopeKey,
      systemLabel,
      clientName: contract.client_name,
      clientEmail: contract.client_email || "",
      subtitle: [
        contract.project_name && contract.project_name !== systemLabel
          ? contract.project_name
          : "",
        contract.external_tenant_id ? `Tenant #${contract.external_tenant_id}` : "",
        contract.client_email || "",
      ]
        .filter(Boolean)
        .join(" · "),
      status,
      statusLabel,
      amount: round2(contract.amount),
      currency: contract.currency,
      amountGtqNormalized30d: normalizedMrrGtq,
      billingIntervalDays: contract.billing_interval_days,
      autoRenew: Boolean(contract.provider_subscription_id && access.effectiveStatus === "active"),
      cancelAtPeriodEnd: false,
      isCourtesy: false,
      isExpiringSoon,
      needsAttention:
        status === "past_due" ||
        status === "expired_trial" ||
        status === "pending_activation",
      isPaused: status === "cancelled",
      daysRemaining,
      hoursRemaining: null,
      nextDateIsoOrYmd,
      nextDateLabel:
        status === "trialing"
          ? "Fin prueba"
          : status === "expired_trial"
            ? "Prueba venció"
            : "Próximo cobro",
      lastPaymentAt: latest?.paid_at ?? contract.last_payment_at,
      lastPaymentAmount: latest?.gross_amount ?? contract.last_payment_amount,
      lastPaymentNet: latest?.net_amount ?? null,
      lastPaymentInvoiceUrl: latest?.invoice_url ?? "",
      lastPaymentFeeRecorded: Boolean(latest?.fee_recorded),
      lastPaymentEventId: latest?.event_id ?? null,
      lastPaymentTotalFees: latest?.total_fees ?? null,
      pendingProofsCount: 0,
      approvedPaymentsCount: contract.last_payment_at ? 1 : 0,
      notes: contract.notes || "",
      createdAt: contract.created_at,
      urgencyRank,
      maintenanceContract: contract,
    });
  }

  allSubscriptions.sort((a, b) => {
    const rankDiff = a.urgencyRank - b.urgencyRank;
    if (rankDiff !== 0) return rankDiff;
    return Date.parse(b.createdAt) - Date.parse(a.createdAt);
  });

  // 2) Normalize ALL payments (Transfer proofs, Manual payments, Recurrente card events across all systems)
  const allPayments: UnifiedPaymentItem[] = [];

  for (const p of params.proofs) {
    const manual = isManualProof(p);
    const channel: UnifiedPaymentChannel = manual ? "manual" : "transfer";
    const stamp =
      p.status === "approved" ? p.reviewed_at || p.created_at : p.created_at;
    const monthKeyGt = toGuatemalaMonthKey(stamp);
    const dateGtYmd = toGuatemalaDateYmd(stamp);
    const grossGtq = round2(Number(p.amount_gtq || 0));

    allPayments.push({
      id: `proof:${p.id}`,
      source: "colibri_proof",
      scopeKey: "colibri",
      systemLabel: "Colibrí Finanzas",
      channel,
      channelLabel: manual
        ? `Manual · ${p.bank_name || "Directo"}`
        : `Transferencia · ${p.bank_name || "Banco"}`,
      status:
        p.status === "approved"
          ? "paid"
          : p.status === "rejected"
            ? "rejected"
            : "pending",
      isMonetary: true,
      countsAsCollected: p.status === "approved" && grossGtq > 0,
      monthKeyGt,
      dateGtYmd,
      createdAt: stamp,
      customerName: p.customer_name || p.customer_email || "Cliente",
      customerEmail: p.customer_email || "",
      reference: `Boleta #${p.reference_number}`,
      receiptNumber: p.receipt_number || "",
      cardLabel: "",
      currency: "GTQ",
      grossGtq,
      gatewayFeeGtq: 0,
      felFeeGtq: 0,
      totalFeesGtq: 0,
      netGtq: grossGtq,
      invoiceUrl: p.tax_invoice_url || "",
      feeRecorded: true,
      contractId: null,
      errorMessage: "",
      notes: p.notes || "",
      proof: p,
    });
  }

  const seenMaintenanceIntents = new Set<string>();
  for (const ev of params.billingEvents) {
    const isMaint = ev.source_scope === "maintenance";
    if (isMaint) {
      const intentKey = (ev.provider_intent_id || "").trim();
      if (intentKey) {
        if (seenMaintenanceIntents.has(intentKey)) continue;
        seenMaintenanceIntents.add(intentKey);
      }
    }

    const contract = ev.contract_id
      ? contractById.get(ev.contract_id) ?? null
      : null;
    const appId = isMaint
      ? ev.source_app_id || contract?.app_id || null
      : null;
    const parentApp = appId ? appById.get(appId) ?? null : null;

    const scopeKey: Exclude<SaasSystemScope, "all"> = isMaint
      ? parentApp
        ? `app:${parentApp.id}`
        : "direct"
      : "colibri";
    const systemLabel = isMaint
      ? parentApp?.display_name || ev.source_app_label || "Contratos directos"
      : "Colibrí Finanzas";

    const evType = (ev.event_type || "").toLowerCase();
    const isSucceeded =
      (ev.status === "processed" ||
        ev.status === "claimed" ||
        ev.status === "unclaimed") &&
      (evType.includes("succeeded") || evType === "checkout.completed");
    const isFailed = ev.status === "failed" || evType.includes("failed");
    const isMonetary = isSucceeded || isFailed;

    const status: UnifiedPaymentStatus =
      ev.status === "unclaimed"
        ? "unclaimed"
        : isSucceeded
          ? "paid"
          : isFailed
            ? "failed"
            : "technical";

    const grossGtq =
      ev.amount_gtq !== null && ev.amount_gtq !== undefined
        ? round2(Number(ev.amount_gtq))
        : 0;
    const gatewayFeeGtq = round2(Number(ev.gateway_fee_gtq ?? 0));
    const felFeeGtq = round2(Number(ev.fel_fee_gtq ?? 0));
    const totalFeesGtq =
      ev.total_fees_gtq !== null && ev.total_fees_gtq !== undefined
        ? round2(Number(ev.total_fees_gtq))
        : round2(gatewayFeeGtq + felFeeGtq);
    const netGtq =
      isSucceeded && grossGtq > 0
        ? ev.net_amount_gtq !== null && ev.net_amount_gtq !== undefined
          ? round2(Number(ev.net_amount_gtq))
          : round2(Math.max(0, grossGtq - totalFeesGtq))
        : 0;

    const monthKeyGt = toGuatemalaMonthKey(ev.created_at);
    const dateGtYmd = toGuatemalaDateYmd(ev.created_at);

    allPayments.push({
      id: `${isMaint ? "maint_ev" : "card_ev"}:${ev.id}`,
      source: isMaint ? "maintenance_card" : "colibri_card",
      scopeKey,
      systemLabel,
      channel: "card",
      channelLabel: ev.card_label
        ? `Tarjeta · ${ev.card_label}`
        : "Tarjeta (Recurrente)",
      status,
      isMonetary,
      countsAsCollected: isSucceeded && grossGtq > 0,
      monthKeyGt,
      dateGtYmd,
      createdAt: ev.created_at,
      customerName: ev.customer_name || ev.customer_email || "Cliente",
      customerEmail: ev.customer_email || "",
      reference: ev.provider_event_id || ev.id,
      receiptNumber: ev.receipt_number || "",
      cardLabel: ev.card_label || "",
      currency: ev.currency || "GTQ",
      grossGtq,
      gatewayFeeGtq,
      felFeeGtq,
      totalFeesGtq,
      netGtq,
      invoiceUrl: ev.tax_invoice_url || "",
      feeRecorded: Boolean(ev.fee_recorded),
      contractId: ev.contract_id ?? null,
      errorMessage: ev.error_message || "",
      notes: "",
      billingEvent: ev,
    });
  }

  allPayments.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  // 3) Build ordered list of systems (Colibrí + Connected Apps + Direct contracts if present)
  const systemDefs: Array<{
    scopeKey: Exclude<SaasSystemScope, "all">;
    label: string;
    kind: SaasSystemKind;
    appId: string | null;
  }> = [
    {
      scopeKey: "colibri",
      label: "Colibrí Finanzas",
      kind: "colibri",
      appId: null,
    },
  ];

  const sortedApps = [...params.externalApps].sort((a, b) => {
    if (a.active !== b.active) return a.active ? -1 : 1;
    return a.display_name.localeCompare(b.display_name, "es");
  });
  for (const app of sortedApps) {
    systemDefs.push({
      scopeKey: `app:${app.id}`,
      label: app.display_name,
      kind: "app",
      appId: app.id,
    });
  }

  const hasDirect =
    allSubscriptions.some((s) => s.scopeKey === "direct") ||
    allPayments.some((p) => p.scopeKey === "direct");
  if (hasDirect) {
    systemDefs.push({
      scopeKey: "direct",
      label: "Contratos directos",
      kind: "direct",
      appId: null,
    });
  }

  // 4) Compute per-system breakdown for `selectedMonth`
  const systems: SaasSystemBreakdown[] = systemDefs.map((def) => {
    const subs = allSubscriptions.filter((s) => s.scopeKey === def.scopeKey);
    const monthPayments = allPayments.filter(
      (p) =>
        p.scopeKey === def.scopeKey &&
        p.countsAsCollected &&
        p.monthKeyGt === selectedMonth
    );

    let activeCount = 0;
    let trialingCount = 0;
    let expiringSoonCount = 0;
    let attentionCount = 0;
    let expiredTrialCount = 0;
    let pastDueCount = 0;
    let pausedCount = 0;
    let autoRenewCount = 0;
    let activeMrrGtq = 0;
    let nextDueDate: string | null = null;
    let nextDueClient: string | null = null;

    for (const s of subs) {
      if (s.isPaused) {
        pausedCount += 1;
        continue;
      }
      if (s.status === "active") {
        activeCount += 1;
        activeMrrGtq += s.amountGtqNormalized30d;
        if (s.autoRenew) autoRenewCount += 1;
      } else if (s.status === "trialing" || s.status === "provisional") {
        trialingCount += 1;
      }
      if (s.isExpiringSoon) expiringSoonCount += 1;
      if (s.status === "expired_trial") expiredTrialCount += 1;
      if (s.status === "past_due") pastDueCount += 1;
      if (s.needsAttention) attentionCount += 1;

      if (s.nextDateIsoOrYmd && (s.status === "active" || s.status === "trialing")) {
        const ymd = toGuatemalaDateYmd(s.nextDateIsoOrYmd);
        if (ymd && ymd >= todayGt && (!nextDueDate || ymd < nextDueDate)) {
          nextDueDate = ymd;
          nextDueClient = s.clientName;
        }
      }
    }

    // Add Colibrí-level pending items to Colibrí's attention badge
    if (def.scopeKey === "colibri") {
      const unclaimedColibri = allPayments.filter(
        (p) => p.scopeKey === "colibri" && p.status === "unclaimed"
      ).length;
      const unreviewedChurn = params.churnSummary?.unreviewedCount ?? 0;
      attentionCount += unclaimedColibri + unreviewedChurn;
    }

    let collectedGrossGtq = 0;
    let feesGtq = 0;
    let collectedNetGtq = 0;
    let cardCollectedGrossGtq = 0;
    let cardFeesGtq = 0;
    let cardCollectedNetGtq = 0;

    for (const pay of monthPayments) {
      collectedGrossGtq += pay.grossGtq;
      feesGtq += pay.totalFeesGtq;
      collectedNetGtq += pay.netGtq;
      if (pay.channel === "card") {
        cardCollectedGrossGtq += pay.grossGtq;
        cardFeesGtq += pay.totalFeesGtq;
        cardCollectedNetGtq += pay.netGtq;
      }
    }

    activeMrrGtq = round2(activeMrrGtq);
    collectedGrossGtq = round2(collectedGrossGtq);
    feesGtq = round2(feesGtq);
    collectedNetGtq = round2(collectedNetGtq);
    cardCollectedGrossGtq = round2(cardCollectedGrossGtq);
    cardFeesGtq = round2(cardFeesGtq);
    cardCollectedNetGtq = round2(cardCollectedNetGtq);

    const collectionRatePct =
      activeMrrGtq > 0
        ? Math.round((collectedGrossGtq / activeMrrGtq) * 100)
        : collectedGrossGtq > 0
          ? 100
          : 0;

    return {
      scopeKey: def.scopeKey,
      label: def.label,
      kind: def.kind,
      appId: def.appId,
      totalClients: subs.length,
      activeCount,
      trialingCount,
      expiringSoonCount,
      attentionCount,
      expiredTrialCount,
      pastDueCount,
      pausedCount,
      autoRenewCount,
      activeMrrGtq,
      collectedGrossGtq,
      feesGtq,
      collectedNetGtq,
      paymentsCount: monthPayments.length,
      cardCollectedGrossGtq,
      cardFeesGtq,
      cardCollectedNetGtq,
      collectionRatePct,
      nextDueDate,
      nextDueClient,
    };
  });

  // 5) Compute 6-month historical trend (respecting `scope`)
  const recentMonths = buildRecentMonthKeys(selectedMonth, 6);
  const monthlyTrend: SaasMonthlyTrendPoint[] = recentMonths.map((mk) => {
    const bySystem: SaasMonthlyTrendSystemSlice[] = [];
    let totalGrossGtq = 0;
    let totalFeesGtq = 0;
    let totalNetGtq = 0;
    let paymentsCount = 0;

    for (const def of systemDefs) {
      if (scope !== "all" && def.scopeKey !== scope) continue;
      let gross = 0;
      let fees = 0;
      let net = 0;
      let count = 0;
      for (const p of allPayments) {
        if (
          p.countsAsCollected &&
          p.monthKeyGt === mk &&
          p.scopeKey === def.scopeKey
        ) {
          gross += p.grossGtq;
          fees += p.totalFeesGtq;
          net += p.netGtq;
          count += 1;
        }
      }
      gross = round2(gross);
      fees = round2(fees);
      net = round2(net);
      totalGrossGtq = round2(totalGrossGtq + gross);
      totalFeesGtq = round2(totalFeesGtq + fees);
      totalNetGtq = round2(totalNetGtq + net);
      paymentsCount += count;

      bySystem.push({
        scopeKey: def.scopeKey,
        label: def.label,
        kind: def.kind,
        grossGtq: gross,
        feesGtq: fees,
        netGtq: net,
        paymentsCount: count,
      });
    }

    return {
      monthKey: mk,
      shortLabel: formatMonthShortEs(mk),
      longLabel: formatMonthLongEs(mk),
      totalGrossGtq,
      totalFeesGtq,
      totalNetGtq,
      paymentsCount,
      bySystem,
    };
  });

  // 6) Scoped lists & headline KPIs
  const scopedSubscriptions =
    scope === "all"
      ? allSubscriptions
      : allSubscriptions.filter((s) => s.scopeKey === scope);

  const scopedPayments =
    scope === "all"
      ? allPayments
      : allPayments.filter((p) => p.scopeKey === scope);

  const scopedSystems =
    scope === "all" ? systems : systems.filter((s) => s.scopeKey === scope);

  const collectedGrossGtq = round2(
    scopedSystems.reduce((sum, s) => sum + s.collectedGrossGtq, 0)
  );
  const totalFeesGtq = round2(
    scopedSystems.reduce((sum, s) => sum + s.feesGtq, 0)
  );
  const collectedNetGtq = round2(
    scopedSystems.reduce((sum, s) => sum + s.collectedNetGtq, 0)
  );
  const cardCollectedGrossGtq = round2(
    scopedSystems.reduce((sum, s) => sum + s.cardCollectedGrossGtq, 0)
  );
  const cardFeesGtq = round2(
    scopedSystems.reduce((sum, s) => sum + s.cardFeesGtq, 0)
  );
  const cardCollectedNetGtq = round2(
    scopedSystems.reduce((sum, s) => sum + s.cardCollectedNetGtq, 0)
  );
  const paymentsCount = scopedSystems.reduce((sum, s) => sum + s.paymentsCount, 0);
  const activeMrrGtq = round2(
    scopedSystems.reduce((sum, s) => sum + s.activeMrrGtq, 0)
  );
  const collectionRatePct =
    activeMrrGtq > 0
      ? Math.round((collectedGrossGtq / activeMrrGtq) * 100)
      : collectedGrossGtq > 0
        ? 100
        : 0;

  const pendingProofsCount = scopedPayments.filter(
    (p) => p.source === "colibri_proof" && p.status === "pending"
  ).length;
  const unclaimedEventsCount = scopedPayments.filter(
    (p) => p.status === "unclaimed"
  ).length;
  const expiredCount = scopedSubscriptions.filter(
    (s) => s.status === "expired"
  ).length;
  const expiredTrialCount = scopedSubscriptions.filter(
    (s) => s.status === "expired_trial"
  ).length;
  const pastDueCount = scopedSubscriptions.filter(
    (s) => s.status === "past_due"
  ).length;
  const pendingActivationCount = scopedSubscriptions.filter(
    (s) => s.status === "pending_activation"
  ).length;
  const unreviewedFeedbackCount =
    scope === "all" || scope === "colibri"
      ? params.churnSummary?.unreviewedCount ?? 0
      : 0;

  const attentionCount =
    pendingProofsCount +
    unclaimedEventsCount +
    expiredCount +
    expiredTrialCount +
    pastDueCount +
    pendingActivationCount +
    unreviewedFeedbackCount;

  const kpis: SaasHubScopedKpis = {
    scope,
    selectedMonth,
    selectedMonthLabel: formatMonthShortEs(selectedMonth),
    collectedGrossGtq,
    totalFeesGtq,
    collectedNetGtq,
    paymentsCount,
    cardCollectedGrossGtq,
    cardFeesGtq,
    cardCollectedNetGtq,
    activeMrrGtq,
    collectionRatePct,
    activeCount: scopedSystems.reduce((sum, s) => sum + s.activeCount, 0),
    autoRenewCount: scopedSystems.reduce((sum, s) => sum + s.autoRenewCount, 0),
    trialingCount: scopedSystems.reduce((sum, s) => sum + s.trialingCount, 0),
    expiringSoonCount: scopedSystems.reduce(
      (sum, s) => sum + s.expiringSoonCount,
      0
    ),
    attentionCount,
    pendingProofsCount,
    unclaimedEventsCount,
    expiredCount,
    expiredTrialCount,
    pastDueCount,
    unreviewedFeedbackCount,
    pausedCount: scopedSystems.reduce((sum, s) => sum + s.pausedCount, 0),
    totalClients: scopedSubscriptions.length,
  };

  return {
    selectedMonth,
    currentMonthGt,
    systems,
    kpis,
    monthlyTrend,
    allSubscriptions,
    scopedSubscriptions,
    allPayments,
    scopedPayments,
  };
}
