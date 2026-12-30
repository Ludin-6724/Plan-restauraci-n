import { randomUUID } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveOwnerUserId } from "@/lib/auth/owner";
import { hasValidImageMagicBytes } from "@/lib/security/image-validation";
import {
  extensionForInvoiceMime,
  validateInvoiceUploadFile,
  type AllowedSatInvoiceMime,
} from "@/features/sat-invoices/utils/sat-invoice-rules";
import { upsertCalendarEventBySourceRef } from "@/features/calendar/services/calendar-repository";
import { normalizeAccountColorKey } from "../utils/account-colors";
import { shouldAdvanceDueDateOnLink } from "../utils/recurring-cycle-status";
import {
  buildReconcileTransactionSpec,
  type AccountReconcileReasonCode,
} from "../utils/reconcile-rules";
import {
  DEFAULT_FINANCE_CATEGORIES,
  FINANCE_INVOICE_SOURCES,
  ONBOARDING_GOALS,
  formatAccountDisplayName,
  formatMoney,
  getFinanceCategoryLabel,
  isProductiveAssetType,
  normalizeCurrencyCode,
  type FinanceAccount,
  type FinanceAccountType,
  type FinanceAccountWithCycle,
  type FinanceCategoryAggregate,
  type FinanceCategoryRow,
  type FinanceCoachBriefing,
  type FinanceCoachReport,
  type FinanceDebt,
  type FinanceDebtCategory,
  type FinanceDebtStatus,
  type FinanceDebtWithMetrics,
  type FinanceInvoiceSource,
  type FinanceReceivable,
  type FinanceReceivableCategory,
  type FinanceReceivableStatus,
  type FinanceReceivableWithMetrics,
  type FinanceInvestment,
  type FinanceInvestmentAssetType,
  type FinanceInvestmentWithMetrics,
  type FinanceOverviewPayload,
  type FinancePreferences,
  type OnboardingGoal,
  type FinanceRecurringAmountMode,
  type FinanceRecurringFrequency,
  type FinanceRecurringItem,
  type FinanceRecurringKind,
  type FinanceRecurringPaymentRecord,
  type FinanceRecurringStatus,
  type FinanceRecurringWithMetrics,
  type FinanceSatDeclaration,
  type FinanceSatOverview,
  type FinanceSavingsGoal,
  type FinanceSavingsGoalStatus,
  type FinanceSavingsGoalWithMetrics,
  type FinanceTransaction,
  type FinanceTxSource,
  type FinanceTxType,
  type FinanceUpcomingObligation,
  type RecurrenteInvoiceMode,
  type SatDeclarationStatus,
  type SatTaxRegime,
  type StewardshipSnapshot,
  type StewardshipStageCode,
  type TradingBridgeSummary,
} from "../types";
import {
  computePortfolioMonthlyCashflowSummary,
  enrichInvestmentWithMonthlyCashflow,
} from "../engine/investment-cashflow";
import {
  computeSatMonthlySummary,
  formatPeriodMonthLabelEs,
  getPreviousPeriodMonth,
  resolveRecurrenteHoldingAccount,
} from "../engine/sat-tax-summary";
import {
  advanceRecurringDueDate,
  computeCreditCardCycle,
  computeDebtCurrencyBreakdown,
  computeInvestmentMetrics,
  computeWithdrawalSplit,
  convertAmountBetweenCurrencies,
  convertToBaseCurrency,
  diffDaysYmd,
  inferFinanceCategorySlug,
  nextMonthlyDayOccurrence,
  normalizeMonthlyAmount,
  recommendBestCardForToday,
  round2,
  shiftYearMonth,
} from "../engine/billing-cycle";
import {
  buildMonthlyCashflowSeries,
  getTrendWindowStartDate,
} from "../engine/finance-charts";

function num(v: unknown, fallback = 0): number {
  if (v === null || v === undefined || v === "") return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function nullableNum(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function numArray(v: unknown, fallback: number[]): number[] {
  if (!Array.isArray(v)) return fallback;
  const cleaned = v
    .map((x) => Math.round(Number(x)))
    .filter((x) => Number.isFinite(x) && x >= 0 && x <= 30);
  return cleaned.length > 0 ? [...new Set(cleaned)].sort((a, b) => b - a) : fallback;
}

function normalizeInvoiceSource(raw: unknown): FinanceInvoiceSource {
  const s = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  return (FINANCE_INVOICE_SOURCES as readonly string[]).includes(s)
    ? (s as FinanceInvoiceSource)
    : "";
}

function dayOfMonthArray(v: unknown, fallback: number[]): number[] {
  if (!Array.isArray(v)) return fallback;
  const cleaned = v
    .map((x) => Math.round(Number(x)))
    .filter((x) => Number.isFinite(x) && x >= 1 && x <= 31);
  return cleaned.length > 0 ? [...new Set(cleaned)].sort((a, b) => a - b) : fallback;
}

function mapPreferences(userId: string, row: Record<string, unknown> | null): FinancePreferences {
  const rawRates = (row?.fx_rates ?? { USD: 7.75 }) as Record<string, unknown>;
  const fxRates: Record<string, number> = {};
  for (const [k, v] of Object.entries(rawRates)) {
    const n = Number(v);
    if (Number.isFinite(n) && n > 0) {
      fxRates[k.trim().toUpperCase()] = n;
    }
  }
  if (!fxRates.USD) fxRates.USD = 7.75;

  const rawRegime = String(row?.sat_tax_regime ?? "pequeno_contribuyente");
  const satTaxRegime: SatTaxRegime =
    rawRegime === "regimen_general" ||
    rawRegime === "opcional_simplificado" ||
    rawRegime === "custom"
      ? rawRegime
      : "pequeno_contribuyente";
  const rawInvoiceMode = String(row?.recurrente_invoice_mode ?? "all_card_charges");
  const recurrenteInvoiceMode: RecurrenteInvoiceMode =
    rawInvoiceMode === "only_with_fel" ? "only_with_fel" : "all_card_charges";
  const rawGoal = row?.onboarding_goal ? String(row.onboarding_goal).trim() : "";
  const onboardingGoal: OnboardingGoal | null = (
    ONBOARDING_GOALS as readonly string[]
  ).includes(rawGoal)
    ? (rawGoal as OnboardingGoal)
    : null;
  const rawTourVersion = nullableNum(row?.onboarding_tour_version);
  const onboardingTourVersion =
    rawTourVersion !== null && rawTourVersion >= 1 ? Math.round(rawTourVersion) : null;

  return {
    user_id: userId,
    base_currency: normalizeCurrencyCode(String(row?.base_currency ?? "GTQ"), "GTQ"),
    fx_rates: fxRates,
    default_expense_account_id: row?.default_expense_account_id
      ? String(row.default_expense_account_id)
      : null,
    reminder_hour_local: String(row?.reminder_hour_local ?? "08:30"),
    default_card_reminder_days: numArray(row?.default_card_reminder_days, [5, 2, 0]),
    default_sub_reminder_days: numArray(row?.default_sub_reminder_days, [1, 0]),
    sync_due_dates_to_calendar:
      row?.sync_due_dates_to_calendar !== undefined
        ? Boolean(row.sync_due_dates_to_calendar)
        : true,
    weekly_digest_enabled:
      row?.weekly_digest_enabled !== undefined
        ? Boolean(row.weekly_digest_enabled)
        : true,
    weekly_digest_day: row?.weekly_digest_day === 0 ? 0 : 1,
    monthly_essential_expenses: round2(
      Math.max(0, num(row?.monthly_essential_expenses, 2500))
    ),
    emergency_fund_months: Math.max(
      1,
      Math.min(24, Math.round(num(row?.emergency_fund_months, 3)))
    ),
    giving_pct: round2(Math.max(0, Math.min(50, num(row?.giving_pct, 10)))),
    stewardship_enabled:
      row?.stewardship_enabled !== undefined
        ? Boolean(row.stewardship_enabled)
        : true,
    sat_tax_enabled: Boolean(row?.sat_tax_enabled ?? false),
    sat_tax_regime: satTaxRegime,
    sat_tax_rate_pct: round2(
      Math.max(0, Math.min(50, num(row?.sat_tax_rate_pct, 5)))
    ),
    sat_reminder_days: dayOfMonthArray(row?.sat_reminder_days, [25, 28, 31]),
    recurrente_holding_account_id: row?.recurrente_holding_account_id
      ? String(row.recurrente_holding_account_id)
      : null,
    recurrente_invoice_mode: recurrenteInvoiceMode,
    onboarding_tour_version: onboardingTourVersion,
    onboarding_tour_completed_at: row?.onboarding_tour_completed_at
      ? String(row.onboarding_tour_completed_at)
      : null,
    onboarding_goal: onboardingGoal,
    onboarding_free_chat_used_at: row?.onboarding_free_chat_used_at
      ? String(row.onboarding_free_chat_used_at)
      : null,
    onboarding_free_ocr_used_at: row?.onboarding_free_ocr_used_at
      ? String(row.onboarding_free_ocr_used_at)
      : null,
    created_at: row?.created_at ? String(row.created_at) : undefined,
    updated_at: row?.updated_at ? String(row.updated_at) : undefined,
  };
}

function mapAccount(row: Record<string, unknown>): FinanceAccount {
  const secCurRaw = row.secondary_currency ? String(row.secondary_currency).trim() : "";
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    name: String(row.name),
    account_type: row.account_type as FinanceAccountType,
    institution: String(row.institution ?? ""),
    last4: String(row.last4 ?? ""),
    currency: normalizeCurrencyCode(String(row.currency ?? "GTQ"), "GTQ"),
    current_balance: round2(num(row.current_balance)),
    available_credit: nullableNum(row.available_credit),
    secondary_currency: secCurRaw ? normalizeCurrencyCode(secCurRaw, "USD") : null,
    secondary_balance: round2(num(row.secondary_balance)),
    secondary_available_credit: nullableNum(row.secondary_available_credit),
    secondary_statement_balance: nullableNum(row.secondary_statement_balance),
    secondary_minimum_payment: nullableNum(row.secondary_minimum_payment),
    credit_limit: nullableNum(row.credit_limit),
    statement_balance: nullableNum(row.statement_balance),
    minimum_payment: nullableNum(row.minimum_payment),
    monthly_interest_rate_pct: nullableNum(row.monthly_interest_rate_pct),
    cut_off_day: nullableNum(row.cut_off_day),
    payment_due_day: nullableNum(row.payment_due_day),
    reminder_days_before: numArray(row.reminder_days_before, [5, 2, 0]),
    cut_off_reminder_enabled: Boolean(row.cut_off_reminder_enabled ?? true),
    last_paid_cycle_key: String(row.last_paid_cycle_key ?? ""),
    last_paid_min_cycle_key: String(row.last_paid_min_cycle_key ?? ""),
    last_statement_captured_at: row.last_statement_captured_at
      ? String(row.last_statement_captured_at)
      : null,
    notes: String(row.notes ?? ""),
    is_default: Boolean(row.is_default),
    is_favorite: Boolean(row.is_favorite),
    sort_order: Math.max(0, Math.round(num(row.sort_order, 0))),
    color_key: normalizeAccountColorKey(row.color_key),
    is_active: row.is_active !== false,
    created_at: String(row.created_at ?? ""),
    updated_at: String(row.updated_at ?? ""),
  };
}

function mapCategory(row: Record<string, unknown>): FinanceCategoryRow {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    slug: String(row.slug),
    name: String(row.name),
    kind: row.kind as FinanceCategoryRow["kind"],
    monthly_budget: nullableNum(row.monthly_budget),
    is_archived: Boolean(row.is_archived),
  };
}

function mapInvestment(row: Record<string, unknown>): FinanceInvestment {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    account_id: row.account_id ? String(row.account_id) : null,
    name: String(row.name),
    ticker: String(row.ticker ?? ""),
    asset_type: (row.asset_type as FinanceInvestmentAssetType) ?? "other",
    platform: String(row.platform ?? ""),
    currency: normalizeCurrencyCode(String(row.currency ?? "USD"), "USD"),
    quantity: num(row.quantity),
    avg_cost_unit: num(row.avg_cost_unit),
    invested_capital: round2(num(row.invested_capital)),
    current_value: round2(num(row.current_value)),
    realized_gains: round2(num(row.realized_gains)),
    dividends_received: round2(num(row.dividends_received)),
    operating_expenses: round2(Math.max(0, num(row.operating_expenses))),
    expected_monthly_yield: nullableNum(row.expected_monthly_yield),
    yield_payout_day:
      nullableNum(row.yield_payout_day) !== null
        ? Math.min(31, Math.max(1, Math.round(Number(row.yield_payout_day))))
        : null,
    target_allocation_pct: nullableNum(row.target_allocation_pct),
    last_valued_at: String(row.last_valued_at ?? row.updated_at ?? ""),
    notes: String(row.notes ?? ""),
    is_active: row.is_active !== false,
    created_at: String(row.created_at ?? ""),
    updated_at: String(row.updated_at ?? ""),
  };
}

function mapRecurring(row: Record<string, unknown>): FinanceRecurringItem {
  const amountMode: FinanceRecurringAmountMode =
    row.amount_mode === "variable" ? "variable" : "fixed";
  const parsedAmount = nullableNum(row.amount);
  const parsedLastPaid = nullableNum(row.last_paid_amount);
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    account_id: row.account_id ? String(row.account_id) : null,
    kind: (row.kind as FinanceRecurringKind) ?? "subscription",
    name: String(row.name),
    amount: parsedAmount !== null ? round2(parsedAmount) : null,
    amount_mode: amountMode,
    last_paid_amount: parsedLastPaid !== null ? round2(parsedLastPaid) : null,
    currency: normalizeCurrencyCode(String(row.currency ?? "GTQ"), "GTQ"),
    category_slug: String(row.category_slug ?? "suscripciones"),
    frequency: (row.frequency as FinanceRecurringFrequency) ?? "monthly",
    billing_day: nullableNum(row.billing_day),
    next_due_date: String(row.next_due_date),
    reminder_days_before: numArray(row.reminder_days_before, [1, 0]),
    auto_log: amountMode === "variable" ? false : Boolean(row.auto_log),
    total_installments: nullableNum(row.total_installments),
    paid_installments: Math.max(0, Math.round(num(row.paid_installments))),
    last_paid_date: row.last_paid_date ? String(row.last_paid_date) : null,
    notes: String(row.notes ?? ""),
    status: (row.status as FinanceRecurringStatus) ?? "active",
    created_at: String(row.created_at ?? ""),
    updated_at: String(row.updated_at ?? ""),
  };
}

function mapDebt(row: Record<string, unknown>): FinanceDebt {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    creditor: String(row.creditor ?? ""),
    title: String(row.title ?? ""),
    category: (row.category as FinanceDebtCategory) ?? "person",
    currency: normalizeCurrencyCode(String(row.currency ?? "GTQ"), "GTQ"),
    original_amount: round2(num(row.original_amount)),
    remaining_balance: round2(Math.max(0, num(row.remaining_balance))),
    due_date: row.due_date ? String(row.due_date) : null,
    monthly_payment: nullableNum(row.monthly_payment),
    reminder_days_before: numArray(row.reminder_days_before, [3, 0]),
    status: (row.status as FinanceDebtStatus) ?? "active",
    notes: String(row.notes ?? ""),
    paid_at: row.paid_at ? String(row.paid_at) : null,
    created_at: String(row.created_at ?? ""),
    updated_at: String(row.updated_at ?? ""),
  };
}

function mapReceivable(row: Record<string, unknown>): FinanceReceivable {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    client_name: String(row.client_name ?? ""),
    project_title: String(row.project_title ?? ""),
    category: (row.category as FinanceReceivableCategory) ?? "project",
    currency: normalizeCurrencyCode(String(row.currency ?? "GTQ"), "GTQ"),
    original_amount: round2(num(row.original_amount)),
    received_amount: round2(Math.max(0, num(row.received_amount))),
    remaining_amount: round2(Math.max(0, num(row.remaining_amount))),
    expected_date: row.expected_date ? String(row.expected_date) : null,
    status: (row.status as FinanceReceivableStatus) ?? "pending",
    reminder_days_before: numArray(row.reminder_days_before, [2, 0]),
    notes: String(row.notes ?? ""),
    is_invoiced: Boolean(row.is_invoiced ?? false),
    invoice_source: normalizeInvoiceSource(row.invoice_source),
    collected_at: row.collected_at ? String(row.collected_at) : null,
    created_at: String(row.created_at ?? ""),
    updated_at: String(row.updated_at ?? ""),
  };
}

function mapTransaction(row: Record<string, unknown>): FinanceTransaction {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    tx_type: row.tx_type as FinanceTxType,
    amount: round2(num(row.amount)),
    currency: normalizeCurrencyCode(String(row.currency ?? "GTQ"), "GTQ"),
    fx_rate_to_base: num(row.fx_rate_to_base, 1),
    amount_in_base: round2(num(row.amount_in_base)),
    tx_date: String(row.tx_date),
    account_id: row.account_id ? String(row.account_id) : null,
    counterparty_account_id: row.counterparty_account_id
      ? String(row.counterparty_account_id)
      : null,
    investment_id: row.investment_id ? String(row.investment_id) : null,
    recurring_item_id: row.recurring_item_id ? String(row.recurring_item_id) : null,
    debt_id: row.debt_id ? String(row.debt_id) : null,
    receivable_id: row.receivable_id ? String(row.receivable_id) : null,
    category_slug: String(row.category_slug ?? "otros_gastos"),
    merchant: String(row.merchant ?? ""),
    description: String(row.description ?? ""),
    tags: Array.isArray(row.tags) ? row.tags.map(String) : [],
    is_invoiced: Boolean(row.is_invoiced ?? false),
    invoice_source: normalizeInvoiceSource(row.invoice_source),
    invoice_reference: String(row.invoice_reference ?? ""),
    metadata:
      row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata)
        ? (row.metadata as Record<string, unknown>)
        : {},
    source: (row.source as FinanceTxSource) ?? "MANUAL",
    created_at: String(row.created_at ?? ""),
    updated_at: String(row.updated_at ?? ""),
  };
}

export function convertBetweenCurrencies(
  amount: number,
  fromCurrency: string,
  toCurrency: string,
  baseCurrency: string,
  fxRates: Record<string, number>
): number {
  return convertAmountBetweenCurrencies(
    amount,
    fromCurrency,
    toCurrency,
    baseCurrency,
    fxRates
  );
}

export function sanitizeLast4(raw?: string | null): string {
  if (!raw) return "";
  const digits = raw.replace(/\D/g, "");
  return digits.length >= 4 ? digits.slice(-4) : "";
}

export async function getOrInitFinancePreferences(
  userId: string
): Promise<FinancePreferences> {
  const admin = createAdminClient();
  const { data } = await admin
    .from("finance_preferences")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();

  if (data) {
    return mapPreferences(userId, data as Record<string, unknown>);
  }

  const ownerId = await resolveOwnerUserId();
  const isNonOwnerSaas = Boolean(ownerId && ownerId !== userId);

  const { data: inserted } = await admin
    .from("finance_preferences")
    .upsert(
      {
        user_id: userId,
        base_currency: "GTQ",
        fx_rates: { USD: 7.75 },
        reminder_hour_local: "08:30",
        default_card_reminder_days: [5, 2, 0],
        default_sub_reminder_days: [1, 0],
        sync_due_dates_to_calendar: true,
        weekly_digest_enabled: true,
        weekly_digest_day: 1,
        giving_pct: isNonOwnerSaas ? 0 : 10,
      },
      { onConflict: "user_id" }
    )
    .select("*")
    .maybeSingle();

  return mapPreferences(userId, (inserted as Record<string, unknown> | null) ?? null);
}

export async function updateFinancePreferences(
  userId: string,
  patch: Partial<{
    base_currency: string;
    fx_rates: Record<string, number>;
    default_expense_account_id: string | null;
    reminder_hour_local: string;
    default_card_reminder_days: number[];
    default_sub_reminder_days: number[];
    sync_due_dates_to_calendar: boolean;
    weekly_digest_enabled: boolean;
    weekly_digest_day: 0 | 1;
    monthly_essential_expenses: number;
    emergency_fund_months: number;
    giving_pct: number;
    stewardship_enabled: boolean;
    sat_tax_enabled: boolean;
    sat_tax_regime: SatTaxRegime;
    sat_tax_rate_pct: number;
    sat_reminder_days: number[];
    recurrente_holding_account_id: string | null;
    recurrente_invoice_mode: RecurrenteInvoiceMode;
    onboarding_tour_version: number | null;
    onboarding_tour_completed_at: string | null;
    onboarding_goal: OnboardingGoal | null;
  }>
): Promise<FinancePreferences> {
  const current = await getOrInitFinancePreferences(userId);
  const nextBase = patch.base_currency
    ? normalizeCurrencyCode(patch.base_currency, current.base_currency)
    : current.base_currency;
  const nextRates = patch.fx_rates
    ? { ...current.fx_rates, ...patch.fx_rates }
    : current.fx_rates;

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("finance_preferences")
    .upsert(
      {
        user_id: userId,
        base_currency: nextBase,
        fx_rates: nextRates,
        default_expense_account_id:
          patch.default_expense_account_id !== undefined
            ? patch.default_expense_account_id
            : current.default_expense_account_id,
        reminder_hour_local: patch.reminder_hour_local ?? current.reminder_hour_local,
        default_card_reminder_days:
          patch.default_card_reminder_days ?? current.default_card_reminder_days,
        default_sub_reminder_days:
          patch.default_sub_reminder_days ?? current.default_sub_reminder_days,
        sync_due_dates_to_calendar:
          patch.sync_due_dates_to_calendar !== undefined
            ? patch.sync_due_dates_to_calendar
            : current.sync_due_dates_to_calendar,
        weekly_digest_enabled:
          patch.weekly_digest_enabled !== undefined
            ? Boolean(patch.weekly_digest_enabled)
            : (current.weekly_digest_enabled ?? true),
        weekly_digest_day:
          patch.weekly_digest_day !== undefined
            ? patch.weekly_digest_day === 0
              ? 0
              : 1
            : (current.weekly_digest_day ?? 1),
        monthly_essential_expenses:
          patch.monthly_essential_expenses !== undefined
            ? round2(Math.max(0, patch.monthly_essential_expenses))
            : current.monthly_essential_expenses ?? 2500,
        emergency_fund_months:
          patch.emergency_fund_months !== undefined
            ? Math.max(1, Math.min(24, Math.round(patch.emergency_fund_months)))
            : current.emergency_fund_months ?? 3,
        giving_pct:
          patch.giving_pct !== undefined
            ? round2(Math.max(0, Math.min(50, patch.giving_pct)))
            : current.giving_pct ?? 10,
        stewardship_enabled:
          patch.stewardship_enabled !== undefined
            ? Boolean(patch.stewardship_enabled)
            : current.stewardship_enabled ?? true,
        sat_tax_enabled:
          patch.sat_tax_enabled !== undefined
            ? Boolean(patch.sat_tax_enabled)
            : (current.sat_tax_enabled ?? false),
        sat_tax_regime:
          patch.sat_tax_regime ?? current.sat_tax_regime ?? "pequeno_contribuyente",
        sat_tax_rate_pct:
          patch.sat_tax_rate_pct !== undefined
            ? round2(Math.max(0, Math.min(50, patch.sat_tax_rate_pct)))
            : (current.sat_tax_rate_pct ?? 5),
        sat_reminder_days:
          patch.sat_reminder_days !== undefined
            ? dayOfMonthArray(patch.sat_reminder_days, [25, 28, 31])
            : (current.sat_reminder_days ?? [25, 28, 31]),
        recurrente_holding_account_id:
          patch.recurrente_holding_account_id !== undefined
            ? patch.recurrente_holding_account_id
            : (current.recurrente_holding_account_id ?? null),
        recurrente_invoice_mode:
          patch.recurrente_invoice_mode ??
          current.recurrente_invoice_mode ??
          "all_card_charges",
        onboarding_tour_version:
          patch.onboarding_tour_version !== undefined
            ? patch.onboarding_tour_version
            : (current.onboarding_tour_version ?? null),
        onboarding_tour_completed_at:
          patch.onboarding_tour_completed_at !== undefined
            ? patch.onboarding_tour_completed_at
            : (current.onboarding_tour_completed_at ?? null),
        onboarding_goal:
          patch.onboarding_goal !== undefined
            ? patch.onboarding_goal
            : (current.onboarding_goal ?? null),
      },
      { onConflict: "user_id" }
    )
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(`No se pudieron actualizar las preferencias financieras: ${error?.message ?? "error"}`);
  }
  return mapPreferences(userId, data as Record<string, unknown>);
}

/**
 * Atomically claims a one-time onboarding quota exemption (at most 1 chat/photo/voice
 * turn + 1 statement OCR scan per user, and strictly only before the welcome tour is completed).
 */
export async function claimOnboardingQuotaExemption(
  userId: string,
  kind: "chat" | "ocr"
): Promise<boolean> {
  const prefs = await getOrInitFinancePreferences(userId);
  if (prefs.onboarding_tour_completed_at) {
    return false;
  }
  const col =
    kind === "ocr"
      ? "onboarding_free_ocr_used_at"
      : "onboarding_free_chat_used_at";
  if (prefs[col]) {
    return false;
  }

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("finance_preferences")
    .update({ [col]: new Date().toISOString() })
    .eq("user_id", userId)
    .is("onboarding_tour_completed_at", null)
    .is(col, null)
    .select("user_id")
    .maybeSingle();

  if (error || !data) {
    return false;
  }
  return true;
}

/**
 * Mirrors an upcoming credit card or recurring payment date as a visual-only all-day
 * event in `/calendario` (`category = 'finanzas'`, `reminder_minutes_before = null`)
 * so payment deadlines appear next to meetings without duplicating push alerts.
 */
async function syncFinancialDueDateToCalendar(params: {
  userId: string;
  sourceRef: string;
  title: string;
  dueDateYmd: string;
  notes: string;
  status?: "CONFIRMED" | "COMPLETED" | "CANCELLED";
}): Promise<void> {
  try {
    const startsAtIso = `${params.dueDateYmd}T06:00:00.000Z`;
    const endsAtIso = `${params.dueDateYmd}T23:59:00.000Z`;
    await upsertCalendarEventBySourceRef({
      userId: params.userId,
      sourceRef: params.sourceRef,
      input: {
        title: params.title,
        startsAtIso,
        endsAtIso,
        allDay: true,
        category: "finanzas",
        location: "/finanzas",
        notes: params.notes,
        status: params.status ?? "CONFIRMED",
        reminderMinutesBefore: null,
        source: "AGENT",
      },
    });
  } catch {
    // Non-blocking mirror: never fail core financial mutations if calendar mirror fails
  }
}

export interface CreateFinanceAccountInput {
  name: string;
  account_type: FinanceAccountType;
  institution?: string;
  last4?: string;
  currency?: string;
  current_balance?: number;
  available_credit?: number | null;
  secondary_currency?: string | null;
  secondary_balance?: number;
  secondary_available_credit?: number | null;
  secondary_statement_balance?: number | null;
  secondary_minimum_payment?: number | null;
  credit_limit?: number | null;
  statement_balance?: number | null;
  minimum_payment?: number | null;
  monthly_interest_rate_pct?: number | null;
  cut_off_day?: number | null;
  payment_due_day?: number | null;
  reminder_days_before?: number[];
  cut_off_reminder_enabled?: boolean;
  last_statement_captured_at?: string | null;
  notes?: string;
  is_default?: boolean;
  is_favorite?: boolean;
  sort_order?: number;
  color_key?: string;
}

function accountDefaultScopeTypes(accountType: FinanceAccountType): FinanceAccountType[] {
  if (accountType === "checking" || accountType === "savings" || accountType === "cash") {
    return ["checking", "savings", "cash"];
  }
  if (accountType === "credit_card" || accountType === "loan") {
    return ["credit_card", "loan"];
  }
  return ["investment"];
}

export async function listFinanceAccounts(
  userId: string,
  includeInactive = false
): Promise<FinanceAccount[]> {
  const admin = createAdminClient();
  let q = admin
    .from("finance_accounts")
    .select("*")
    .eq("user_id", userId)
    .order("is_favorite", { ascending: false })
    .order("is_default", { ascending: false })
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });
  if (!includeInactive) q = q.eq("is_active", true);
  const { data, error } = await q;
  if (error) throw new Error(`No se pudieron cargar las cuentas: ${error.message}`);
  return ((data ?? []) as Array<Record<string, unknown>>).map(mapAccount);
}

export async function getFinanceAccountById(
  userId: string,
  accountId: string
): Promise<FinanceAccount | null> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("finance_accounts")
    .select("*")
    .eq("id", accountId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(`No se pudo consultar la cuenta: ${error.message}`);
  return data ? mapAccount(data as Record<string, unknown>) : null;
}

export async function createFinanceAccount(
  userId: string,
  input: CreateFinanceAccountInput,
  todayYmd?: string
): Promise<FinanceAccount> {
  const prefs = await getOrInitFinancePreferences(userId);
  const admin = createAdminClient();

  if (input.is_default) {
    await admin
      .from("finance_accounts")
      .update({ is_default: false })
      .eq("user_id", userId)
      .in("account_type", accountDefaultScopeTypes(input.account_type))
      .eq("is_default", true);
  }

  const currency = normalizeCurrencyCode(input.currency, prefs.base_currency);
  const rawSecCur = input.secondary_currency
    ? normalizeCurrencyCode(input.secondary_currency, "USD")
    : null;
  const secondaryCurrency =
    input.account_type === "credit_card" && rawSecCur && rawSecCur !== currency
      ? rawSecCur
      : null;
  const last4 = sanitizeLast4(input.last4);
  const reminderDays =
    input.reminder_days_before && input.reminder_days_before.length > 0
      ? input.reminder_days_before
      : prefs.default_card_reminder_days;

  const { data, error } = await admin
    .from("finance_accounts")
    .insert({
      user_id: userId,
      name: input.name.trim().slice(0, 120),
      account_type: input.account_type,
      institution: (input.institution ?? "").trim().slice(0, 100),
      last4,
      currency,
      current_balance: round2(input.current_balance ?? 0),
      available_credit:
        input.available_credit !== undefined && input.available_credit !== null
          ? round2(input.available_credit)
          : null,
      secondary_currency: secondaryCurrency,
      secondary_balance: secondaryCurrency ? round2(Math.max(0, input.secondary_balance ?? 0)) : 0,
      secondary_available_credit:
        secondaryCurrency &&
        input.secondary_available_credit !== undefined &&
        input.secondary_available_credit !== null
          ? round2(input.secondary_available_credit)
          : null,
      secondary_statement_balance:
        secondaryCurrency &&
        input.secondary_statement_balance !== undefined &&
        input.secondary_statement_balance !== null
          ? round2(Math.max(0, input.secondary_statement_balance))
          : null,
      secondary_minimum_payment:
        secondaryCurrency &&
        input.secondary_minimum_payment !== undefined &&
        input.secondary_minimum_payment !== null
          ? round2(Math.max(0, input.secondary_minimum_payment))
          : null,
      credit_limit:
        input.credit_limit !== undefined && input.credit_limit !== null
          ? round2(Math.max(0, input.credit_limit))
          : null,
      statement_balance:
        input.statement_balance !== undefined && input.statement_balance !== null
          ? round2(Math.max(0, input.statement_balance))
          : null,
      minimum_payment:
        input.minimum_payment !== undefined && input.minimum_payment !== null
          ? round2(Math.max(0, input.minimum_payment))
          : null,
      monthly_interest_rate_pct:
        input.account_type === "credit_card" &&
        input.monthly_interest_rate_pct !== undefined &&
        input.monthly_interest_rate_pct !== null
          ? round2(Math.max(0, Math.min(25, input.monthly_interest_rate_pct)))
          : null,
      cut_off_day: input.cut_off_day ?? null,
      payment_due_day: input.payment_due_day ?? null,
      reminder_days_before: reminderDays,
      cut_off_reminder_enabled: input.cut_off_reminder_enabled ?? true,
      last_statement_captured_at: input.last_statement_captured_at ?? null,
      notes: (input.notes ?? "").trim().slice(0, 1000),
      is_default: Boolean(input.is_default),
      is_favorite: Boolean(input.is_favorite),
      sort_order: Math.max(0, Math.round(input.sort_order ?? 0)),
      color_key: normalizeAccountColorKey(input.color_key),
      is_active: true,
    })
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(`No se pudo crear la cuenta: ${error?.message ?? "error"}`);
  }

  const created = mapAccount(data as Record<string, unknown>);
  const today = todayYmd ?? new Date().toISOString().slice(0, 10);
  if (
    prefs.sync_due_dates_to_calendar &&
    (created.account_type === "credit_card" || created.account_type === "loan") &&
    created.payment_due_day
  ) {
    const cycle = computeCreditCardCycle(created, today);
    if (cycle?.nextDueDate && cycle.cycleKey) {
      await syncFinancialDueDateToCalendar({
        userId,
        sourceRef: `fin:card:${created.id}:${cycle.cycleKey}`,
        title: `Pago ${formatAccountDisplayName(created)}`,
        dueDateYmd: cycle.nextDueDate,
        notes: `Saldo estimado: ${formatMoney(cycle.amountDueEstimate, created.currency)} · Corte día ${created.cut_off_day ?? "—"} · Pago día ${created.payment_due_day}`,
        status: cycle.isPaidThisCycle ? "COMPLETED" : "CONFIRMED",
      });
    }
  }

  return created;
}

export async function updateFinanceAccount(
  userId: string,
  accountId: string,
  patch: Partial<CreateFinanceAccountInput> & {
    last_paid_cycle_key?: string;
    last_paid_min_cycle_key?: string;
    is_active?: boolean;
  },
  todayYmd?: string
): Promise<{ account: FinanceAccount; previous: FinanceAccount }> {
  const previous = await getFinanceAccountById(userId, accountId);
  if (!previous) {
    throw new Error("No se encontró la cuenta o tarjeta seleccionada.");
  }

  const admin = createAdminClient();
  if (patch.is_default) {
    const scopeTypes = accountDefaultScopeTypes(
      patch.account_type ?? previous.account_type
    );
    await admin
      .from("finance_accounts")
      .update({ is_default: false })
      .eq("user_id", userId)
      .in("account_type", scopeTypes)
      .neq("id", accountId);
  }

  const updatePayload: Record<string, unknown> = {
    ...(patch.name !== undefined ? { name: patch.name.trim().slice(0, 120) } : {}),
    ...(patch.account_type !== undefined ? { account_type: patch.account_type } : {}),
    ...(patch.institution !== undefined ? { institution: patch.institution.trim().slice(0, 100) } : {}),
    ...(patch.last4 !== undefined ? { last4: sanitizeLast4(patch.last4) } : {}),
    ...(patch.currency !== undefined
      ? { currency: normalizeCurrencyCode(patch.currency, previous.currency) }
      : {}),
    ...(patch.current_balance !== undefined
      ? { current_balance: round2(patch.current_balance) }
      : {}),
    ...(patch.secondary_currency !== undefined
      ? {
          secondary_currency: patch.secondary_currency
            ? normalizeCurrencyCode(patch.secondary_currency, "USD")
            : null,
        }
      : {}),
    ...(patch.secondary_balance !== undefined
      ? { secondary_balance: round2(Math.max(0, patch.secondary_balance)) }
      : {}),
    ...(patch.available_credit !== undefined
      ? {
          available_credit:
            patch.available_credit === null ? null : round2(patch.available_credit),
        }
      : {}),
    ...(patch.secondary_available_credit !== undefined
      ? {
          secondary_available_credit:
            patch.secondary_available_credit === null
              ? null
              : round2(patch.secondary_available_credit),
        }
      : {}),
    ...(patch.secondary_statement_balance !== undefined
      ? {
          secondary_statement_balance:
            patch.secondary_statement_balance === null
              ? null
              : round2(Math.max(0, patch.secondary_statement_balance)),
        }
      : {}),
    ...(patch.secondary_minimum_payment !== undefined
      ? {
          secondary_minimum_payment:
            patch.secondary_minimum_payment === null
              ? null
              : round2(Math.max(0, patch.secondary_minimum_payment)),
        }
      : {}),
    ...(patch.credit_limit !== undefined
      ? {
          credit_limit:
            patch.credit_limit === null ? null : round2(Math.max(0, patch.credit_limit)),
        }
      : {}),
    ...(patch.statement_balance !== undefined
      ? {
          statement_balance:
            patch.statement_balance === null
              ? null
              : round2(Math.max(0, patch.statement_balance)),
        }
      : {}),
    ...(patch.minimum_payment !== undefined
      ? {
          minimum_payment:
            patch.minimum_payment === null
              ? null
              : round2(Math.max(0, patch.minimum_payment)),
        }
      : {}),
    ...(patch.monthly_interest_rate_pct !== undefined
      ? {
          monthly_interest_rate_pct:
            patch.monthly_interest_rate_pct === null
              ? null
              : round2(Math.max(0, Math.min(25, patch.monthly_interest_rate_pct))),
        }
      : {}),
    ...(patch.cut_off_day !== undefined ? { cut_off_day: patch.cut_off_day } : {}),
    ...(patch.payment_due_day !== undefined ? { payment_due_day: patch.payment_due_day } : {}),
    ...(patch.reminder_days_before !== undefined
      ? { reminder_days_before: patch.reminder_days_before }
      : {}),
    ...(patch.cut_off_reminder_enabled !== undefined
      ? { cut_off_reminder_enabled: patch.cut_off_reminder_enabled }
      : {}),
    ...(patch.last_paid_cycle_key !== undefined
      ? { last_paid_cycle_key: patch.last_paid_cycle_key }
      : {}),
    ...(patch.last_paid_min_cycle_key !== undefined
      ? { last_paid_min_cycle_key: patch.last_paid_min_cycle_key }
      : {}),
    ...(patch.last_statement_captured_at !== undefined
      ? { last_statement_captured_at: patch.last_statement_captured_at }
      : {}),
    ...(patch.notes !== undefined ? { notes: patch.notes.trim().slice(0, 1000) } : {}),
    ...(patch.is_default !== undefined ? { is_default: patch.is_default } : {}),
    ...(patch.is_favorite !== undefined ? { is_favorite: Boolean(patch.is_favorite) } : {}),
    ...(patch.sort_order !== undefined
      ? { sort_order: Math.max(0, Math.min(10000, Math.round(patch.sort_order))) }
      : {}),
    ...(patch.color_key !== undefined
      ? { color_key: normalizeAccountColorKey(patch.color_key) }
      : {}),
    ...(patch.is_active !== undefined ? { is_active: patch.is_active } : {}),
  };

  const { data, error } = await admin
    .from("finance_accounts")
    .update(updatePayload)
    .eq("id", accountId)
    .eq("user_id", userId)
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(`No se pudo actualizar la cuenta: ${error?.message ?? "error"}`);
  }

  const account = mapAccount(data as Record<string, unknown>);
  const prefs = await getOrInitFinancePreferences(userId);
  const today = todayYmd ?? new Date().toISOString().slice(0, 10);
  if (
    prefs.sync_due_dates_to_calendar &&
    account.is_active &&
    (account.account_type === "credit_card" || account.account_type === "loan") &&
    account.payment_due_day
  ) {
    const cycle = computeCreditCardCycle(account, today);
    if (cycle?.nextDueDate && cycle.cycleKey) {
      await syncFinancialDueDateToCalendar({
        userId,
        sourceRef: `fin:card:${account.id}:${cycle.cycleKey}`,
        title: `Pago ${formatAccountDisplayName(account)}`,
        dueDateYmd: cycle.nextDueDate,
        notes: `Saldo estimado: ${formatMoney(cycle.amountDueEstimate, account.currency)} · Corte día ${account.cut_off_day ?? "—"} · Pago día ${account.payment_due_day}`,
        status: cycle.isPaidThisCycle ? "COMPLETED" : "CONFIRMED",
      });
    }
  }

  return { account, previous };
}

export async function deleteFinanceAccount(
  userId: string,
  accountId: string
): Promise<void> {
  const admin = createAdminClient();
  const { error } = await admin
    .from("finance_accounts")
    .delete()
    .eq("id", accountId)
    .eq("user_id", userId);
  if (error) throw new Error(`No se pudo eliminar la cuenta: ${error.message}`);
}

export interface AccountBalanceSnapshot {
  accountId: string;
  previousBalance: number;
  previousStatementBalance: number | null;
  previousLastPaidCycleKey: string;
  previousLastPaidMinCycleKey?: string;
  previousAvailableCredit?: number | null;
  previousSecondaryAvailableCredit?: number | null;
}

export interface InvestmentSnapshot {
  investmentId: string;
  previousInvestedCapital: number;
  previousCurrentValue: number;
  previousRealizedGains: number;
  previousDividendsReceived: number;
}

export interface CreateFinanceTransactionInput {
  tx_type: FinanceTxType;
  amount: number;
  currency?: string;
  fx_rate_override?: number | null;
  amount_in_base_override?: number | null;
  tx_date: string;
  account_id?: string | null;
  counterparty_account_id?: string | null;
  investment_id?: string | null;
  recurring_item_id?: string | null;
  debt_id?: string | null;
  receivable_id?: string | null;
  category_slug?: string | null;
  merchant?: string;
  description?: string;
  tags?: string[];
  is_invoiced?: boolean;
  invoice_source?: FinanceInvoiceSource;
  invoice_reference?: string;
  source?: FinanceTxSource;
}

export interface CreateTransactionMutationResult {
  transaction: FinanceTransaction;
  accountSnapshots: AccountBalanceSnapshot[];
  investmentSnapshot: InvestmentSnapshot | null;
}

export async function findRecentDuplicateTransaction(params: {
  userId: string;
  txType: FinanceTxType;
  amount: number;
  txDate: string;
  accountId: string | null;
  categorySlug: string;
}): Promise<FinanceTransaction | null> {
  const admin = createAdminClient();
  const fiveMinutesAgo = new Date(Date.now() - 5 * 60_000).toISOString();
  let q = admin
    .from("finance_transactions")
    .select("*")
    .eq("user_id", params.userId)
    .eq("tx_type", params.txType)
    .eq("amount", round2(params.amount))
    .eq("tx_date", params.txDate)
    .eq("category_slug", params.categorySlug)
    .gte("created_at", fiveMinutesAgo)
    .limit(1);

  if (params.accountId) {
    q = q.eq("account_id", params.accountId);
  } else {
    q = q.is("account_id", null);
  }

  const { data } = await q;
  if (!data || data.length === 0) return null;
  return mapTransaction(data[0] as Record<string, unknown>);
}

async function applyTransactionEffects(params: {
  userId: string;
  tx: FinanceTransaction;
  prefs: FinancePreferences;
  direction: 1 | -1; // 1 = apply, -1 = reverse
}): Promise<{
  accountSnapshots: AccountBalanceSnapshot[];
  investmentSnapshot: InvestmentSnapshot | null;
}> {
  const { userId, tx, prefs, direction } = params;
  const admin = createAdminClient();
  const accountSnapshots: AccountBalanceSnapshot[] = [];
  let investmentSnapshot: InvestmentSnapshot | null = null;

  const normBase = normalizeCurrencyCode(prefs.base_currency, "GTQ");
  const txCurForFx = normalizeCurrencyCode(tx.currency, normBase);
  const effectiveFxRates: Record<string, number> =
    txCurForFx !== normBase &&
    Number.isFinite(tx.fx_rate_to_base) &&
    tx.fx_rate_to_base > 0
      ? { ...prefs.fx_rates, [txCurForFx]: tx.fx_rate_to_base }
      : prefs.fx_rates;

  const adjustAccount = async (
    accountId: string,
    deltaInTxCurrency: number,
    options?: { markCardCyclePaidIfCovered?: boolean; isLiabilityIncrease?: boolean }
  ) => {
    const acc = await getFinanceAccountById(userId, accountId);
    if (!acc) return;

    accountSnapshots.push({
      accountId: acc.id,
      previousBalance: acc.current_balance,
      previousStatementBalance: acc.statement_balance,
      previousLastPaidCycleKey: acc.last_paid_cycle_key,
      previousLastPaidMinCycleKey: acc.last_paid_min_cycle_key ?? "",
      previousAvailableCredit: acc.available_credit ?? null,
      previousSecondaryAvailableCredit: acc.secondary_available_credit ?? null,
    });

    const isLiability = acc.account_type === "credit_card" || acc.account_type === "loan";
    const txCurNorm = normalizeCurrencyCode(tx.currency, prefs.base_currency);
    const hitsSecondaryPocket = Boolean(
      isLiability &&
        acc.secondary_currency &&
        txCurNorm === acc.secondary_currency &&
        txCurNorm !== acc.currency
    );

    if (hitsSecondaryPocket) {
      let nextSecBalance = round2((acc.secondary_balance ?? 0) + deltaInTxCurrency * direction);
      if (nextSecBalance < 0) nextSecBalance = 0;
      let nextSecStatement = acc.secondary_statement_balance ?? null;
      if (direction === 1 && options?.markCardCyclePaidIfCovered && nextSecStatement !== null) {
        nextSecStatement = round2(Math.max(0, nextSecStatement - Math.abs(deltaInTxCurrency)));
      }
      const nextSecAvail =
        acc.secondary_available_credit !== null && acc.secondary_available_credit !== undefined
          ? round2(acc.secondary_available_credit - deltaInTxCurrency * direction)
          : acc.secondary_available_credit ?? null;
      let nextPrimaryAvail = acc.available_credit ?? null;
      if (acc.available_credit !== null && acc.available_credit !== undefined) {
        const accPrimaryCur = normalizeCurrencyCode(acc.currency, normBase);
        const primaryEquivAbs =
          accPrimaryCur === normBase &&
          txCurNorm !== normBase &&
          tx.amount_in_base > 0 &&
          Math.abs(Math.abs(deltaInTxCurrency) - tx.amount) < 0.005
            ? round2(tx.amount_in_base)
            : convertBetweenCurrencies(
                Math.abs(deltaInTxCurrency),
                tx.currency,
                acc.currency,
                prefs.base_currency,
                effectiveFxRates
              );
        const signedPrimaryEquiv =
          deltaInTxCurrency >= 0 ? primaryEquivAbs : -primaryEquivAbs;
        nextPrimaryAvail = round2(acc.available_credit - signedPrimaryEquiv * direction);
      }
      await admin
        .from("finance_accounts")
        .update({
          secondary_balance: nextSecBalance,
          secondary_statement_balance: nextSecStatement,
          secondary_available_credit: nextSecAvail,
          available_credit: nextPrimaryAvail,
        })
        .eq("id", acc.id)
        .eq("user_id", userId);
      return;
    }

    const accCurNorm = normalizeCurrencyCode(acc.currency, normBase);
    const convertedDelta =
      accCurNorm === normBase &&
      txCurNorm !== normBase &&
      tx.amount_in_base > 0 &&
      Math.abs(Math.abs(deltaInTxCurrency) - tx.amount) < 0.005
        ? round2(tx.amount_in_base)
        : convertBetweenCurrencies(
            Math.abs(deltaInTxCurrency),
            tx.currency,
            acc.currency,
            prefs.base_currency,
            effectiveFxRates
          );
    const signedDelta = deltaInTxCurrency >= 0 ? convertedDelta : -convertedDelta;

    let nextBalance = round2(acc.current_balance + signedDelta * direction);
    if (isLiability && nextBalance < 0) nextBalance = 0;

    const nextAvailableCredit =
      isLiability && acc.available_credit !== null && acc.available_credit !== undefined
        ? round2(acc.available_credit - signedDelta * direction)
        : acc.available_credit ?? null;

    let nextSecondaryAvailableCredit = acc.secondary_available_credit ?? null;
    if (
      isLiability &&
      acc.secondary_currency &&
      acc.secondary_available_credit !== null &&
      acc.secondary_available_credit !== undefined
    ) {
      const secEquivAbs = convertBetweenCurrencies(
        Math.abs(convertedDelta),
        acc.currency,
        acc.secondary_currency,
        prefs.base_currency,
        effectiveFxRates
      );
      const signedSecEquiv = signedDelta >= 0 ? secEquivAbs : -secEquivAbs;
      nextSecondaryAvailableCredit = round2(
        acc.secondary_available_credit - signedSecEquiv * direction
      );
    }

    let nextStatement = acc.statement_balance;
    let nextPaidCycle = acc.last_paid_cycle_key;
    let nextPaidMinCycle = acc.last_paid_min_cycle_key ?? "";

    if (direction === 1 && options?.markCardCyclePaidIfCovered && isLiability) {
      const paidAmt = Math.abs(convertedDelta);
      if (nextStatement !== null) {
        nextStatement = round2(Math.max(0, nextStatement - paidAmt));
      }
      const cycle = computeCreditCardCycle(acc, tx.tx_date, {
        baseCurrency: prefs.base_currency,
        fxRates: effectiveFxRates,
      });
      if (cycle?.cycleKey) {
        if (
          acc.minimum_payment !== null &&
          acc.minimum_payment !== undefined &&
          acc.minimum_payment > 0 &&
          paidAmt >= acc.minimum_payment * 0.98
        ) {
          nextPaidMinCycle = cycle.cycleKey;
        }
        const secStillOwed =
          Boolean(acc.secondary_currency) &&
          ((acc.secondary_statement_balance ?? 0) > 0.01 ||
            (acc.secondary_balance ?? 0) > 0.01);
        if (!secStillOwed) {
          const coveredStatement =
            acc.statement_balance !== null && acc.statement_balance > 0
              ? paidAmt >= acc.statement_balance * 0.98
              : nextBalance <= 0.01 || paidAmt >= acc.current_balance * 0.9;
          if (coveredStatement) {
            nextPaidCycle = cycle.cycleKey;
            nextPaidMinCycle = cycle.cycleKey;
          }
        }
      }
    }

    await admin
      .from("finance_accounts")
      .update({
        current_balance: nextBalance,
        statement_balance: nextStatement,
        available_credit: nextAvailableCredit,
        secondary_available_credit: nextSecondaryAvailableCredit,
        last_paid_cycle_key: nextPaidCycle,
        last_paid_min_cycle_key: nextPaidMinCycle,
      })
      .eq("id", acc.id)
      .eq("user_id", userId);

    if (
      direction === 1 &&
      prefs.sync_due_dates_to_calendar &&
      isLiability &&
      acc.payment_due_day &&
      nextPaidCycle
    ) {
      const updatedCycle = computeCreditCardCycle(
        {
          ...acc,
          current_balance: nextBalance,
          statement_balance: nextStatement,
          last_paid_cycle_key: nextPaidCycle,
        },
        tx.tx_date
      );
      if (updatedCycle?.nextDueDate && updatedCycle.cycleKey) {
        await syncFinancialDueDateToCalendar({
          userId,
          sourceRef: `fin:card:${acc.id}:${updatedCycle.cycleKey}`,
          title: `Pago ${formatAccountDisplayName(acc)}`,
          dueDateYmd: updatedCycle.nextDueDate,
          notes: updatedCycle.isPaidThisCycle
            ? `Ciclo pagado (${formatMoney(tx.amount, tx.currency)})`
            : `Saldo restante: ${formatMoney(updatedCycle.amountDueEstimate, acc.currency)}`,
          status: updatedCycle.isPaidThisCycle ? "COMPLETED" : "CONFIRMED",
        });
      }
    }
  };

  switch (tx.tx_type) {
    case "expense": {
      if (tx.account_id) {
        const acc = await getFinanceAccountById(userId, tx.account_id);
        if (acc) {
          const isLiability = acc.account_type === "credit_card" || acc.account_type === "loan";
          // Expense on credit card INCREASES debt; expense on cash/checking DECREASES balance
          await adjustAccount(tx.account_id, isLiability ? tx.amount : -tx.amount);
        }
      }
      break;
    }

    case "income": {
      if (tx.account_id) {
        const acc = await getFinanceAccountById(userId, tx.account_id);
        if (acc) {
          const isLiability = acc.account_type === "credit_card" || acc.account_type === "loan";
          await adjustAccount(tx.account_id, isLiability ? -tx.amount : tx.amount);
        }
      }
      if (tx.receivable_id) {
        const rec = await getFinanceReceivableById(userId, tx.receivable_id);
        if (rec) {
          const delta = convertBetweenCurrencies(
            tx.amount,
            tx.currency,
            rec.currency,
            prefs.base_currency,
            prefs.fx_rates
          );
          const nextReceived = round2(Math.max(0, rec.received_amount + delta * direction));
          const nextRemaining = round2(Math.max(0, rec.original_amount - nextReceived));
          const nextStatus: FinanceReceivableStatus =
            nextRemaining <= 0.01
              ? "collected"
              : nextReceived > 0.01
                ? "partial"
                : "pending";
          const nextCollectedAt =
            nextStatus === "collected"
              ? rec.collected_at ?? new Date().toISOString()
              : null;

          await admin
            .from("finance_receivables")
            .update({
              received_amount: nextReceived,
              remaining_amount: nextRemaining <= 0.01 ? 0 : nextRemaining,
              status: nextStatus,
              collected_at: nextCollectedAt,
            })
            .eq("id", rec.id)
            .eq("user_id", userId);

          if (prefs.sync_due_dates_to_calendar && rec.expected_date) {
            await syncFinancialDueDateToCalendar({
              userId,
              sourceRef: `fin:receivable:${rec.id}:${rec.expected_date}`,
              title: `Cobro: ${rec.client_name}`,
              dueDateYmd: rec.expected_date,
              notes:
                nextStatus === "collected"
                  ? `Cobrado completo (${rec.project_title})`
                  : `${rec.project_title} · Pendiente: ${formatMoney(nextRemaining, rec.currency)}`,
              status: nextStatus === "collected" ? "COMPLETED" : "CONFIRMED",
            });
          }
        }
      }
      break;
    }

    case "card_payment": {
      // Source bank/cash decreases; destination credit card/loan debt decreases (NEVER counted as expense)
      if (tx.account_id) {
        const srcAcc = await getFinanceAccountById(userId, tx.account_id);
        if (srcAcc) {
          const srcIsLiability =
            srcAcc.account_type === "credit_card" || srcAcc.account_type === "loan";
          if (srcIsLiability && !tx.counterparty_account_id) {
            // User specified only the card being paid -> reduce card debt
            await adjustAccount(tx.account_id, -tx.amount, {
              markCardCyclePaidIfCovered: true,
            });
          } else {
            await adjustAccount(tx.account_id, -tx.amount);
          }
        }
      }
      if (tx.counterparty_account_id) {
        await adjustAccount(tx.counterparty_account_id, -tx.amount, {
          markCardCyclePaidIfCovered: true,
        });
      }
      break;
    }

    case "debt_payment": {
      // Source bank/cash decreases; general debt (or legacy loan account) balance decreases without double-counting operating expenses
      if (tx.account_id) {
        await adjustAccount(tx.account_id, -tx.amount);
      }
      if (tx.debt_id) {
        const debt = await getFinanceDebtById(userId, tx.debt_id);
        if (debt) {
          const delta = convertBetweenCurrencies(
            tx.amount,
            tx.currency,
            debt.currency,
            prefs.base_currency,
            prefs.fx_rates
          );
          const nextRemaining = round2(
            Math.max(0, debt.remaining_balance - delta * direction)
          );
          const nextStatus: FinanceDebtStatus =
            nextRemaining <= 0.01
              ? "paid"
              : debt.status === "paid" && direction === -1
                ? "active"
                : debt.status;
          const nextPaidAt =
            nextStatus === "paid"
              ? debt.paid_at ?? new Date().toISOString()
              : null;

          await admin
            .from("finance_debts")
            .update({
              remaining_balance: nextRemaining <= 0.01 ? 0 : nextRemaining,
              status: nextStatus,
              paid_at: nextPaidAt,
            })
            .eq("id", debt.id)
            .eq("user_id", userId);

          if (prefs.sync_due_dates_to_calendar && debt.due_date) {
            await syncFinancialDueDateToCalendar({
              userId,
              sourceRef: `fin:debt:${debt.id}:${debt.due_date}`,
              title: `Pago deuda: ${debt.creditor}`,
              dueDateYmd: debt.due_date,
              notes:
                nextStatus === "paid"
                  ? `Deuda liquidada (${debt.title})`
                  : `${debt.title} · Saldo restante: ${formatMoney(nextRemaining, debt.currency)}`,
              status: nextStatus === "paid" ? "COMPLETED" : "CONFIRMED",
            });
          }
        }
      } else if (tx.counterparty_account_id) {
        await adjustAccount(tx.counterparty_account_id, -tx.amount, {
          markCardCyclePaidIfCovered: true,
        });
      }
      break;
    }

    case "balance_adjustment": {
      if (tx.account_id) {
        const isShortfall = tx.tags.includes("faltante");
        await adjustAccount(tx.account_id, isShortfall ? -tx.amount : tx.amount);
      }
      break;
    }

    case "transfer": {
      if (tx.account_id) {
        await adjustAccount(tx.account_id, -tx.amount);
      }
      if (tx.counterparty_account_id) {
        const dstAcc = await getFinanceAccountById(userId, tx.counterparty_account_id);
        if (dstAcc) {
          const dstIsLiability =
            dstAcc.account_type === "credit_card" || dstAcc.account_type === "loan";
          await adjustAccount(
            tx.counterparty_account_id,
            dstIsLiability ? -tx.amount : tx.amount,
            { markCardCyclePaidIfCovered: dstIsLiability }
          );
        }
      }
      break;
    }

    case "investment_buy": {
      if (tx.account_id) {
        await adjustAccount(tx.account_id, -tx.amount);
      }
      if (tx.investment_id) {
        const { data: invRow } = await admin
          .from("finance_investments")
          .select("*")
          .eq("id", tx.investment_id)
          .eq("user_id", userId)
          .maybeSingle();
        if (invRow) {
          const inv = mapInvestment(invRow as Record<string, unknown>);
          investmentSnapshot = {
            investmentId: inv.id,
            previousInvestedCapital: inv.invested_capital,
            previousCurrentValue: inv.current_value,
            previousRealizedGains: inv.realized_gains,
            previousDividendsReceived: inv.dividends_received,
          };
          const delta = convertBetweenCurrencies(
            tx.amount,
            tx.currency,
            inv.currency,
            prefs.base_currency,
            prefs.fx_rates
          );
          await admin
            .from("finance_investments")
            .update({
              invested_capital: round2(Math.max(0, inv.invested_capital + delta * direction)),
              current_value: round2(Math.max(0, inv.current_value + delta * direction)),
              last_valued_at: new Date().toISOString(),
            })
            .eq("id", inv.id)
            .eq("user_id", userId);
        }
      }
      break;
    }

    case "investment_sell": {
      if (tx.account_id) {
        await adjustAccount(tx.account_id, tx.amount);
      }
      if (tx.investment_id) {
        const { data: invRow } = await admin
          .from("finance_investments")
          .select("*")
          .eq("id", tx.investment_id)
          .eq("user_id", userId)
          .maybeSingle();
        if (invRow) {
          const inv = mapInvestment(invRow as Record<string, unknown>);
          investmentSnapshot = {
            investmentId: inv.id,
            previousInvestedCapital: inv.invested_capital,
            previousCurrentValue: inv.current_value,
            previousRealizedGains: inv.realized_gains,
            previousDividendsReceived: inv.dividends_received,
          };
          const delta = convertBetweenCurrencies(
            tx.amount,
            tx.currency,
            inv.currency,
            prefs.base_currency,
            prefs.fx_rates
          );

          if (direction === 1) {
            const split = computeWithdrawalSplit({
              currentValue: inv.current_value,
              investedCapital: inv.invested_capital,
              withdrawalAmount: delta,
            });
            await admin
              .from("finance_investments")
              .update({
                current_value: split.nextCurrentValue,
                invested_capital: split.nextInvestedCapital,
                realized_gains: round2(inv.realized_gains + split.realizedDelta),
                last_valued_at: new Date().toISOString(),
              })
              .eq("id", inv.id)
              .eq("user_id", userId);

            // Persist exact applied split on transaction metadata for 100% lossless undo/edit/delete
            await admin
              .from("finance_transactions")
              .update({
                metadata: {
                  ...(tx.metadata ?? {}),
                  value_delta: split.valueDelta,
                  principal_delta: split.principalDelta,
                  realized_delta: split.realizedDelta,
                },
              })
              .eq("id", tx.id)
              .eq("user_id", userId);
          } else {
            const meta = tx.metadata ?? {};
            const hasSplitMeta =
              typeof meta.value_delta === "number" &&
              typeof meta.principal_delta === "number" &&
              typeof meta.realized_delta === "number";
            const valueDelta = hasSplitMeta ? Number(meta.value_delta) : delta;
            const principalDelta = hasSplitMeta ? Number(meta.principal_delta) : delta;
            const realizedDelta = hasSplitMeta ? Number(meta.realized_delta) : 0;

            await admin
              .from("finance_investments")
              .update({
                current_value: round2(Math.max(0, inv.current_value + valueDelta)),
                invested_capital: round2(Math.max(0, inv.invested_capital + principalDelta)),
                realized_gains: round2(inv.realized_gains - realizedDelta),
                last_valued_at: new Date().toISOString(),
              })
              .eq("id", inv.id)
              .eq("user_id", userId);
          }
        }
      }
      break;
    }

    case "investment_yield": {
      if (tx.account_id) {
        await adjustAccount(tx.account_id, tx.amount);
      }
      if (tx.investment_id) {
        const { data: invRow } = await admin
          .from("finance_investments")
          .select("*")
          .eq("id", tx.investment_id)
          .eq("user_id", userId)
          .maybeSingle();
        if (invRow) {
          const inv = mapInvestment(invRow as Record<string, unknown>);
          investmentSnapshot = {
            investmentId: inv.id,
            previousInvestedCapital: inv.invested_capital,
            previousCurrentValue: inv.current_value,
            previousRealizedGains: inv.realized_gains,
            previousDividendsReceived: inv.dividends_received,
          };
          const delta = convertBetweenCurrencies(
            tx.amount,
            tx.currency,
            inv.currency,
            prefs.base_currency,
            prefs.fx_rates
          );
          const isDividend = tx.category_slug === "dividendos_intereses";
          const isProductive = isProductiveAssetType(inv.asset_type);
          // Paid out to a liquid bank/cash account OR generated by a productive asset -> track in realized_gains/dividends_received without inflating current_value.
          // Compounded inside a financial/market investment (no linked bank account) -> grow current_value directly without double-counting into realized_gains.
          await admin
            .from("finance_investments")
            .update(
              tx.account_id || isProductive
                ? isDividend
                  ? {
                      dividends_received: round2(
                        Math.max(0, inv.dividends_received + delta * direction)
                      ),
                    }
                  : {
                      realized_gains: round2(inv.realized_gains + delta * direction),
                    }
                : {
                    current_value: round2(Math.max(0, inv.current_value + delta * direction)),
                    last_valued_at: new Date().toISOString(),
                  }
            )
            .eq("id", inv.id)
            .eq("user_id", userId);
        }
      }
      break;
    }

    case "investment_loss": {
      if (tx.investment_id) {
        const { data: invRow } = await admin
          .from("finance_investments")
          .select("*")
          .eq("id", tx.investment_id)
          .eq("user_id", userId)
          .maybeSingle();
        if (invRow) {
          const inv = mapInvestment(invRow as Record<string, unknown>);
          investmentSnapshot = {
            investmentId: inv.id,
            previousInvestedCapital: inv.invested_capital,
            previousCurrentValue: inv.current_value,
            previousRealizedGains: inv.realized_gains,
            previousDividendsReceived: inv.dividends_received,
          };
          const delta = convertBetweenCurrencies(
            tx.amount,
            tx.currency,
            inv.currency,
            prefs.base_currency,
            prefs.fx_rates
          );
          await admin
            .from("finance_investments")
            .update({
              current_value: round2(Math.max(0, inv.current_value - delta * direction)),
              last_valued_at: new Date().toISOString(),
            })
            .eq("id", inv.id)
            .eq("user_id", userId);
        }
      }
      break;
    }

    case "investment_expense": {
      // Operating expense of a productive asset (machine/business/real estate):
      // Deducts from funding liquid account (or increases credit card debt) and accumulates in
      // `operating_expenses` WITHOUT subtracting from `current_value` (zero double-subtraction).
      if (tx.account_id) {
        const acc = await getFinanceAccountById(userId, tx.account_id);
        if (acc) {
          const isLiability = acc.account_type === "credit_card" || acc.account_type === "loan";
          await adjustAccount(tx.account_id, isLiability ? tx.amount : -tx.amount);
        }
      }
      if (tx.investment_id) {
        const { data: invRow } = await admin
          .from("finance_investments")
          .select("*")
          .eq("id", tx.investment_id)
          .eq("user_id", userId)
          .maybeSingle();
        if (invRow) {
          const inv = mapInvestment(invRow as Record<string, unknown>);
          investmentSnapshot = {
            investmentId: inv.id,
            previousInvestedCapital: inv.invested_capital,
            previousCurrentValue: inv.current_value,
            previousRealizedGains: inv.realized_gains,
            previousDividendsReceived: inv.dividends_received,
          };
          const delta = convertBetweenCurrencies(
            tx.amount,
            tx.currency,
            inv.currency,
            prefs.base_currency,
            prefs.fx_rates
          );
          await admin
            .from("finance_investments")
            .update({
              operating_expenses: round2(
                Math.max(0, inv.operating_expenses + delta * direction)
              ),
            })
            .eq("id", inv.id)
            .eq("user_id", userId);
        }
      }
      break;
    }
  }

  return { accountSnapshots, investmentSnapshot };
}

async function assertFinanceForeignKeysOwned(
  userId: string,
  refs: {
    account_id?: string | null;
    counterparty_account_id?: string | null;
    investment_id?: string | null;
    recurring_item_id?: string | null;
    debt_id?: string | null;
    receivable_id?: string | null;
  }
): Promise<void> {
  const admin = createAdminClient();
  const checks: Array<PromiseLike<{ label: string; ok: boolean }>> = [];

  const checkId = (table: string, id: string, label: string) =>
    admin
      .from(table)
      .select("id")
      .eq("id", id)
      .eq("user_id", userId)
      .maybeSingle()
      .then(({ data, error }) => ({ label, ok: !error && Boolean(data) }));

  if (refs.account_id) {
    checks.push(checkId("finance_accounts", refs.account_id, "cuenta"));
  }
  if (refs.counterparty_account_id) {
    checks.push(checkId("finance_accounts", refs.counterparty_account_id, "cuenta destino"));
  }
  if (refs.investment_id) {
    checks.push(checkId("finance_investments", refs.investment_id, "inversión"));
  }
  if (refs.recurring_item_id) {
    checks.push(checkId("finance_recurring_items", refs.recurring_item_id, "compromiso recurrente"));
  }
  if (refs.debt_id) {
    checks.push(checkId("finance_debts", refs.debt_id, "deuda"));
  }
  if (refs.receivable_id) {
    checks.push(checkId("finance_receivables", refs.receivable_id, "cuenta por cobrar"));
  }

  if (checks.length === 0) return;
  const results = await Promise.all(checks);
  const failed = results.find((r) => !r.ok);
  if (failed) {
    throw new Error(`La referencia de ${failed.label} no existe o no pertenece a tu cuenta.`);
  }
}

export async function createFinanceTransaction(
  userId: string,
  input: CreateFinanceTransactionInput
): Promise<CreateTransactionMutationResult> {
  const prefs = await getOrInitFinancePreferences(userId);
  const amount = round2(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("El monto del movimiento debe ser mayor a cero.");
  }

  await assertFinanceForeignKeysOwned(userId, {
    account_id: input.account_id ?? null,
    counterparty_account_id: input.counterparty_account_id ?? null,
    investment_id: input.investment_id ?? null,
    recurring_item_id: input.recurring_item_id ?? null,
    debt_id: input.debt_id ?? null,
    receivable_id: input.receivable_id ?? null,
  });

  const currency = normalizeCurrencyCode(input.currency, prefs.base_currency);
  const normBase = normalizeCurrencyCode(prefs.base_currency, "GTQ");
  let fxRateToBase: number;
  let amountInBase: number;
  if (currency === normBase) {
    fxRateToBase = 1;
    amountInBase = round2(amount);
  } else if (
    typeof input.amount_in_base_override === "number" &&
    Number.isFinite(input.amount_in_base_override) &&
    input.amount_in_base_override > 0
  ) {
    amountInBase = round2(input.amount_in_base_override);
    const derivedRate =
      typeof input.fx_rate_override === "number" &&
      Number.isFinite(input.fx_rate_override) &&
      input.fx_rate_override > 0
        ? input.fx_rate_override
        : amountInBase / amount;
    fxRateToBase = Math.round(derivedRate * 1_000_000) / 1_000_000;
  } else if (
    typeof input.fx_rate_override === "number" &&
    Number.isFinite(input.fx_rate_override) &&
    input.fx_rate_override > 0
  ) {
    fxRateToBase = Math.round(input.fx_rate_override * 1_000_000) / 1_000_000;
    amountInBase = round2(amount * fxRateToBase);
  } else {
    const conv = convertToBaseCurrency(
      amount,
      currency,
      prefs.base_currency,
      prefs.fx_rates
    );
    fxRateToBase = conv.fxRateToBase;
    amountInBase = conv.amountInBase;
  }

  const categorySlug = inferFinanceCategorySlug(
    `${input.merchant ?? ""} ${input.description ?? ""}`,
    input.tx_type,
    input.category_slug
  );

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("finance_transactions")
    .insert({
      user_id: userId,
      tx_type: input.tx_type,
      amount,
      currency,
      fx_rate_to_base: fxRateToBase,
      amount_in_base: amountInBase,
      tx_date: input.tx_date,
      account_id: input.account_id ?? null,
      counterparty_account_id: input.counterparty_account_id ?? null,
      investment_id: input.investment_id ?? null,
      recurring_item_id: input.recurring_item_id ?? null,
      debt_id: input.debt_id ?? null,
      receivable_id: input.receivable_id ?? null,
      category_slug: categorySlug,
      merchant: (input.merchant ?? "").trim().slice(0, 140),
      description: (input.description ?? "").trim().slice(0, 500),
      tags: (input.tags ?? []).slice(0, 8),
      is_invoiced: input.tx_type === "income" ? Boolean(input.is_invoiced) : false,
      invoice_source:
        input.tx_type === "income" && input.is_invoiced
          ? normalizeInvoiceSource(input.invoice_source) || "other"
          : "",
      invoice_reference:
        input.tx_type === "income" && input.is_invoiced
          ? (input.invoice_reference ?? "").trim().slice(0, 240)
          : "",
      source: input.source ?? "MANUAL",
    })
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(`No se pudo registrar el movimiento: ${error?.message ?? "error"}`);
  }

  const transaction = mapTransaction(data as Record<string, unknown>);
  const { accountSnapshots, investmentSnapshot } = await applyTransactionEffects({
    userId,
    tx: transaction,
    prefs,
    direction: 1,
  });

  return { transaction, accountSnapshots, investmentSnapshot };
}

export async function getFinanceTransactionById(
  userId: string,
  txId: string
): Promise<FinanceTransaction | null> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("finance_transactions")
    .select("*")
    .eq("id", txId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(`No se pudo consultar el movimiento: ${error.message}`);
  return data ? mapTransaction(data as Record<string, unknown>) : null;
}

export async function updateFinanceTransaction(
  userId: string,
  txId: string,
  patch: Partial<CreateFinanceTransactionInput>
): Promise<{ transaction: FinanceTransaction; previous: FinanceTransaction }> {
  const previous = await getFinanceTransactionById(userId, txId);
  if (!previous) {
    throw new Error("No se encontró el movimiento seleccionado.");
  }

  await assertFinanceForeignKeysOwned(userId, {
    account_id: patch.account_id !== undefined ? patch.account_id : null,
    counterparty_account_id:
      patch.counterparty_account_id !== undefined ? patch.counterparty_account_id : null,
    investment_id: patch.investment_id !== undefined ? patch.investment_id : null,
    recurring_item_id:
      patch.recurring_item_id !== undefined ? patch.recurring_item_id : null,
    debt_id: patch.debt_id !== undefined ? patch.debt_id : null,
    receivable_id: patch.receivable_id !== undefined ? patch.receivable_id : null,
  });

  const prefs = await getOrInitFinancePreferences(userId);

  // Reverse prior balance/investment effects cleanly before applying updated transaction
  await applyTransactionEffects({ userId, tx: previous, prefs, direction: -1 });

  const nextType = patch.tx_type ?? previous.tx_type;
  const nextAmount = patch.amount !== undefined ? round2(patch.amount) : previous.amount;
  const nextCurrency = patch.currency
    ? normalizeCurrencyCode(patch.currency, prefs.base_currency)
    : previous.currency;
  const { fxRateToBase, amountInBase } = convertToBaseCurrency(
    nextAmount,
    nextCurrency,
    prefs.base_currency,
    prefs.fx_rates
  );
  const nextMerchant =
    patch.merchant !== undefined ? patch.merchant.trim().slice(0, 140) : previous.merchant;
  const nextDescription =
    patch.description !== undefined
      ? patch.description.trim().slice(0, 500)
      : previous.description;
  const nextCategory =
    patch.category_slug !== undefined
      ? inferFinanceCategorySlug(
          `${nextMerchant} ${nextDescription}`,
          nextType,
          patch.category_slug
        )
      : previous.category_slug;

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("finance_transactions")
    .update({
      tx_type: nextType,
      amount: nextAmount,
      currency: nextCurrency,
      fx_rate_to_base: fxRateToBase,
      amount_in_base: amountInBase,
      tx_date: patch.tx_date ?? previous.tx_date,
      account_id: patch.account_id !== undefined ? patch.account_id : previous.account_id,
      counterparty_account_id:
        patch.counterparty_account_id !== undefined
          ? patch.counterparty_account_id
          : previous.counterparty_account_id,
      investment_id:
        patch.investment_id !== undefined ? patch.investment_id : previous.investment_id,
      debt_id: patch.debt_id !== undefined ? patch.debt_id : previous.debt_id,
      receivable_id:
        patch.receivable_id !== undefined ? patch.receivable_id : previous.receivable_id,
      category_slug: nextCategory,
      merchant: nextMerchant,
      description: nextDescription,
      tags: patch.tags !== undefined ? patch.tags.slice(0, 8) : previous.tags,
      is_invoiced:
        nextType === "income"
          ? patch.is_invoiced !== undefined
            ? Boolean(patch.is_invoiced)
            : Boolean(previous.is_invoiced)
          : false,
      invoice_source:
        nextType === "income" &&
        (patch.is_invoiced !== undefined
          ? Boolean(patch.is_invoiced)
          : Boolean(previous.is_invoiced))
          ? normalizeInvoiceSource(
              patch.invoice_source !== undefined
                ? patch.invoice_source
                : previous.invoice_source
            ) || "other"
          : "",
      invoice_reference:
        nextType === "income" &&
        (patch.is_invoiced !== undefined
          ? Boolean(patch.is_invoiced)
          : Boolean(previous.is_invoiced))
          ? (
              patch.invoice_reference !== undefined
                ? patch.invoice_reference
                : (previous.invoice_reference ?? "")
            )
              .trim()
              .slice(0, 240)
          : "",
    })
    .eq("id", txId)
    .eq("user_id", userId)
    .select("*")
    .single();

  if (error || !data) {
    // Re-apply previous effects if DB update failed
    await applyTransactionEffects({ userId, tx: previous, prefs, direction: 1 });
    throw new Error(`No se pudo actualizar el movimiento: ${error?.message ?? "error"}`);
  }

  const transaction = mapTransaction(data as Record<string, unknown>);
  await applyTransactionEffects({ userId, tx: transaction, prefs, direction: 1 });
  return { transaction, previous };
}

export async function deleteFinanceTransaction(
  userId: string,
  txId: string
): Promise<FinanceTransaction | null> {
  const existing = await getFinanceTransactionById(userId, txId);
  if (!existing) return null;
  const prefs = await getOrInitFinancePreferences(userId);
  await applyTransactionEffects({ userId, tx: existing, prefs, direction: -1 });

  const admin = createAdminClient();
  const { error } = await admin
    .from("finance_transactions")
    .delete()
    .eq("id", txId)
    .eq("user_id", userId);
  if (error) {
    throw new Error(`No se pudo eliminar el movimiento: ${error.message}`);
  }
  return existing;
}

export interface CreateFinanceRecurringInput {
  kind: FinanceRecurringKind;
  name: string;
  amount?: number | null;
  amount_mode?: FinanceRecurringAmountMode;
  currency?: string;
  category_slug?: string | null;
  account_id?: string | null;
  frequency?: FinanceRecurringFrequency;
  billing_day?: number | null;
  next_due_date?: string | null;
  reminder_days_before?: number[];
  auto_log?: boolean;
  total_installments?: number | null;
  paid_installments?: number;
  notes?: string;
}

function formatRecurringCalendarTitle(item: FinanceRecurringItem): string {
  if (item.amount_mode === "variable") {
    const ref = item.amount ?? item.last_paid_amount;
    return ref !== null && ref > 0
      ? `${item.name} (est. ~${formatMoney(ref, item.currency)})`
      : `${item.name} (Monto variable)`;
  }
  return `${item.name} (${formatMoney(item.amount ?? 0, item.currency)})`;
}

export async function getFinanceRecurringById(
  userId: string,
  recurringId: string
): Promise<FinanceRecurringItem | null> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("finance_recurring_items")
    .select("*")
    .eq("id", recurringId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(`No se pudo consultar el pago recurrente: ${error.message}`);
  return data ? mapRecurring(data as Record<string, unknown>) : null;
}

export async function createFinanceRecurringItem(
  userId: string,
  input: CreateFinanceRecurringInput,
  todayYmd?: string
): Promise<FinanceRecurringItem> {
  const prefs = await getOrInitFinancePreferences(userId);
  const today = todayYmd ?? new Date().toISOString().slice(0, 10);
  const currency = normalizeCurrencyCode(input.currency, prefs.base_currency);
  const frequency = input.frequency ?? "monthly";
  const amountMode: FinanceRecurringAmountMode =
    input.amount_mode === "variable" ? "variable" : "fixed";
  const cleanAmount =
    input.amount !== undefined &&
    input.amount !== null &&
    Number.isFinite(input.amount) &&
    input.amount > 0
      ? round2(input.amount)
      : null;

  if (amountMode === "fixed" && cleanAmount === null) {
    throw new Error("Ingresa un monto mayor a 0 para un gasto recurrente fijo.");
  }

  const billingDay =
    input.billing_day ??
    (input.next_due_date ? Number(input.next_due_date.slice(8, 10)) : Number(today.slice(8, 10)));
  const nextDueDate =
    input.next_due_date && /^\d{4}-\d{2}-\d{2}$/.test(input.next_due_date)
      ? input.next_due_date
      : nextMonthlyDayOccurrence(today, Math.max(1, Math.min(31, billingDay)));

  const defaultCat =
    input.kind === "income"
      ? "trabajo_proyecto"
      : input.kind === "installment"
        ? "cuotas_deudas"
        : input.kind === "bill"
          ? "vivienda"
          : "suscripciones";

  const categorySlug = inferFinanceCategorySlug(
    input.name,
    input.kind === "income" ? "income" : "expense",
    input.category_slug ?? defaultCat
  );

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("finance_recurring_items")
    .insert({
      user_id: userId,
      account_id: input.account_id ?? null,
      kind: input.kind,
      name: input.name.trim().slice(0, 140),
      amount: cleanAmount,
      amount_mode: amountMode,
      currency,
      category_slug: categorySlug,
      frequency,
      billing_day: billingDay,
      next_due_date: nextDueDate,
      reminder_days_before:
        input.reminder_days_before && input.reminder_days_before.length > 0
          ? input.reminder_days_before
          : prefs.default_sub_reminder_days,
      auto_log: amountMode === "variable" ? false : Boolean(input.auto_log),
      total_installments: input.total_installments ?? null,
      paid_installments: Math.max(0, Math.round(input.paid_installments ?? 0)),
      notes: (input.notes ?? "").trim().slice(0, 1000),
      status: "active",
    })
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(`No se pudo crear el compromiso recurrente: ${error?.message ?? "error"}`);
  }

  const created = mapRecurring(data as Record<string, unknown>);
  if (prefs.sync_due_dates_to_calendar && created.kind !== "income") {
    await syncFinancialDueDateToCalendar({
      userId,
      sourceRef: `fin:rec:${created.id}`,
      title: formatRecurringCalendarTitle(created),
      dueDateYmd: created.next_due_date,
      notes:
        created.amount_mode === "variable"
          ? `Gasto recurrente variable (${created.frequency}) · Ingresa el monto real al pagar`
          : `Compromiso recurrente (${created.frequency})`,
      status: "CONFIRMED",
    });
  }

  return created;
}

export async function updateFinanceRecurringItem(
  userId: string,
  recurringId: string,
  patch: Partial<CreateFinanceRecurringInput> & {
    status?: FinanceRecurringStatus;
    last_paid_date?: string | null;
    last_paid_amount?: number | null;
  }
): Promise<{ item: FinanceRecurringItem; previous: FinanceRecurringItem }> {
  const previous = await getFinanceRecurringById(userId, recurringId);
  if (!previous) {
    throw new Error("No se encontró la suscripción o compromiso seleccionado.");
  }

  const nextMode: FinanceRecurringAmountMode =
    patch.amount_mode ?? previous.amount_mode;
  const nextAmount =
    patch.amount !== undefined
      ? patch.amount !== null && Number.isFinite(patch.amount) && patch.amount > 0
        ? round2(patch.amount)
        : null
      : previous.amount;

  if (nextMode === "fixed" && nextAmount === null) {
    throw new Error("Un gasto recurrente fijo requiere un monto mayor a 0.");
  }

  const nextAutoLog =
    nextMode === "variable"
      ? false
      : patch.auto_log !== undefined
        ? patch.auto_log
        : previous.auto_log;

  const admin = createAdminClient();
  const updatePayload: Record<string, unknown> = {
    ...(patch.kind !== undefined ? { kind: patch.kind } : {}),
    ...(patch.name !== undefined ? { name: patch.name.trim().slice(0, 140) } : {}),
    ...(patch.amount !== undefined ? { amount: nextAmount } : {}),
    ...(patch.amount_mode !== undefined ? { amount_mode: nextMode } : {}),
    ...(patch.last_paid_amount !== undefined
      ? {
          last_paid_amount:
            patch.last_paid_amount !== null && patch.last_paid_amount > 0
              ? round2(patch.last_paid_amount)
              : null,
        }
      : {}),
    ...(patch.currency !== undefined
      ? { currency: normalizeCurrencyCode(patch.currency, previous.currency) }
      : {}),
    ...(patch.category_slug !== undefined ? { category_slug: patch.category_slug } : {}),
    ...(patch.account_id !== undefined ? { account_id: patch.account_id } : {}),
    ...(patch.frequency !== undefined ? { frequency: patch.frequency } : {}),
    ...(patch.billing_day !== undefined ? { billing_day: patch.billing_day } : {}),
    ...(patch.next_due_date !== undefined ? { next_due_date: patch.next_due_date } : {}),
    ...(patch.reminder_days_before !== undefined
      ? { reminder_days_before: patch.reminder_days_before }
      : {}),
    ...(patch.auto_log !== undefined || nextMode === "variable"
      ? { auto_log: nextAutoLog }
      : {}),
    ...(patch.total_installments !== undefined
      ? { total_installments: patch.total_installments }
      : {}),
    ...(patch.paid_installments !== undefined
      ? { paid_installments: Math.max(0, Math.round(patch.paid_installments)) }
      : {}),
    ...(patch.last_paid_date !== undefined ? { last_paid_date: patch.last_paid_date } : {}),
    ...(patch.notes !== undefined ? { notes: patch.notes.trim().slice(0, 1000) } : {}),
    ...(patch.status !== undefined ? { status: patch.status } : {}),
  };

  const { data, error } = await admin
    .from("finance_recurring_items")
    .update(updatePayload)
    .eq("id", recurringId)
    .eq("user_id", userId)
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(`No se pudo actualizar el compromiso: ${error?.message ?? "error"}`);
  }

  const item = mapRecurring(data as Record<string, unknown>);
  const prefs = await getOrInitFinancePreferences(userId);
  if (prefs.sync_due_dates_to_calendar && item.kind !== "income") {
    await syncFinancialDueDateToCalendar({
      userId,
      sourceRef: `fin:rec:${item.id}`,
      title: formatRecurringCalendarTitle(item),
      dueDateYmd: item.next_due_date,
      notes:
        item.amount_mode === "variable"
          ? `Gasto recurrente variable (${item.frequency}) · Ingresa el monto real al pagar`
          : `Compromiso recurrente (${item.frequency})`,
      status:
        item.status === "cancelled"
          ? "CANCELLED"
          : item.status === "completed"
            ? "COMPLETED"
            : "CONFIRMED",
    });
  }

  return { item, previous };
}

export async function markRecurringItemPaid(params: {
  userId: string;
  recurringId: string;
  paidDateYmd: string;
  paidAmount?: number | null;
  accountId?: string | null;
  skipAccountBalance?: boolean;
  currency?: string | null;
  notes?: string | null;
  logTransaction?: boolean;
  linkTransactionId?: string | null;
  source?: FinanceTxSource;
}): Promise<{
  item: FinanceRecurringItem;
  previous: FinanceRecurringItem;
  createdTx: CreateTransactionMutationResult | null;
  paidAmount: number;
  paidCurrency: string;
}> {
  const existing = await getFinanceRecurringById(params.userId, params.recurringId);
  if (!existing) {
    throw new Error("No se encontró el compromiso recurrente.");
  }

  // Link an already-recorded transaction in Movimientos without duplicating it
  if (params.linkTransactionId) {
    const admin = createAdminClient();
    const { data: txData, error: txErr } = await admin
      .from("finance_transactions")
      .select("*")
      .eq("id", params.linkTransactionId)
      .eq("user_id", params.userId)
      .maybeSingle();

    if (txErr || !txData) {
      throw new Error("No se encontró el movimiento para vincular.");
    }

    const linkedTx = mapTransaction(txData as Record<string, unknown>);
    if (linkedTx.recurring_item_id && linkedTx.recurring_item_id !== existing.id) {
      throw new Error("Ese movimiento ya está vinculado a otro pago recurrente.");
    }
    const expectedTxType = existing.kind === "income" ? "income" : "expense";
    if (linkedTx.tx_type !== expectedTxType) {
      throw new Error("El tipo de movimiento no coincide con este compromiso.");
    }

    if (linkedTx.recurring_item_id !== existing.id) {
      const { error: linkErr } = await admin
        .from("finance_transactions")
        .update({ recurring_item_id: existing.id })
        .eq("id", linkedTx.id)
        .eq("user_id", params.userId);
      if (linkErr) {
        throw new Error(`No se pudo vincular el movimiento: ${linkErr.message}`);
      }
    }

    const prefs = await getOrInitFinancePreferences(params.userId);
    let amountInItemCurrency = linkedTx.amount;
    if (linkedTx.currency !== existing.currency) {
      if (existing.currency === prefs.base_currency) {
        amountInItemCurrency = round2(linkedTx.amount_in_base);
      } else {
        const rate = prefs.fx_rates[existing.currency];
        if (rate && Number.isFinite(rate) && rate > 0) {
          amountInItemCurrency = round2(linkedTx.amount_in_base / rate);
        }
      }
    }

    const nextPaidCount = existing.paid_installments + 1;
    const reachedTotal =
      existing.total_installments !== null && nextPaidCount >= existing.total_installments;
    const shouldAdvance =
      !reachedTotal &&
      shouldAdvanceDueDateOnLink(
        linkedTx.tx_date,
        existing.next_due_date,
        existing.frequency
      );
    const nextDueDate = shouldAdvance
      ? advanceRecurringDueDate(
          existing.next_due_date,
          existing.frequency,
          existing.billing_day
        )
      : existing.next_due_date;

    const latestPaidDate =
      existing.last_paid_date && existing.last_paid_date > linkedTx.tx_date
        ? existing.last_paid_date
        : linkedTx.tx_date;

    const { item, previous } = await updateFinanceRecurringItem(
      params.userId,
      params.recurringId,
      {
        next_due_date: nextDueDate,
        paid_installments: nextPaidCount,
        last_paid_date: latestPaidDate,
        last_paid_amount: amountInItemCurrency,
        status: reachedTotal ? "completed" : existing.status,
      }
    );

    return {
      item,
      previous,
      createdTx: null,
      paidAmount: linkedTx.amount,
      paidCurrency: linkedTx.currency,
    };
  }

  const explicitAmount =
    params.paidAmount !== undefined &&
    params.paidAmount !== null &&
    Number.isFinite(params.paidAmount) &&
    params.paidAmount > 0
      ? round2(params.paidAmount)
      : null;

  const resolvedAmount =
    explicitAmount ??
    (existing.amount_mode === "fixed" && existing.amount !== null && existing.amount > 0
      ? existing.amount
      : null);

  if (resolvedAmount === null) {
    throw new Error("Ingresa el monto pagado este mes para este gasto variable.");
  }

  const resolvedCurrency = params.currency
    ? normalizeCurrencyCode(params.currency, existing.currency)
    : existing.currency;

  const resolvedAccountId = params.skipAccountBalance
    ? null
    : params.accountId !== undefined
      ? params.accountId
      : existing.account_id;

  const nextPaidCount = existing.paid_installments + 1;
  const reachedTotal =
    existing.total_installments !== null && nextPaidCount >= existing.total_installments;
  const nextDueDate = reachedTotal
    ? existing.next_due_date
    : advanceRecurringDueDate(
        existing.next_due_date,
        existing.frequency,
        existing.billing_day
      );

  const { item, previous } = await updateFinanceRecurringItem(
    params.userId,
    params.recurringId,
    {
      next_due_date: nextDueDate,
      paid_installments: nextPaidCount,
      last_paid_date: params.paidDateYmd,
      last_paid_amount: resolvedAmount,
      status: reachedTotal ? "completed" : existing.status,
    }
  );

  let createdTx: CreateTransactionMutationResult | null = null;
  if (params.logTransaction !== false) {
    const customNote = (params.notes ?? "").trim();
    const baseDesc =
      existing.total_installments !== null
        ? `Cuota ${nextPaidCount}/${existing.total_installments} · ${existing.name}`
        : existing.amount_mode === "variable"
          ? `Gasto recurrente variable · ${existing.name}`
          : `Cargo recurrente · ${existing.name}`;

    createdTx = await createFinanceTransaction(params.userId, {
      tx_type: existing.kind === "income" ? "income" : "expense",
      amount: resolvedAmount,
      currency: resolvedCurrency,
      tx_date: params.paidDateYmd,
      account_id: resolvedAccountId,
      recurring_item_id: existing.id,
      category_slug: existing.category_slug,
      merchant: existing.name,
      description: customNote ? `${baseDesc} (${customNote})` : baseDesc,
      source: params.source ?? "RECURRING",
    });
  }

  return {
    item,
    previous,
    createdTx,
    paidAmount: resolvedAmount,
    paidCurrency: resolvedCurrency,
  };
}

export async function deleteFinanceRecurringItem(
  userId: string,
  recurringId: string
): Promise<void> {
  const admin = createAdminClient();
  const { error } = await admin
    .from("finance_recurring_items")
    .delete()
    .eq("id", recurringId)
    .eq("user_id", userId);
  if (error) throw new Error(`No se pudo eliminar el compromiso: ${error.message}`);

  // Clean up mirrored calendar event (non-blocking)
  await admin
    .from("calendar_events")
    .delete()
    .eq("user_id", userId)
    .eq("source_ref", `fin:rec:${recurringId}`)
    .then(() => undefined, () => undefined);
}

export interface CreateFinanceInvestmentInput {
  name: string;
  ticker?: string;
  asset_type?: FinanceInvestmentAssetType;
  platform?: string;
  currency?: string;
  account_id?: string | null;
  quantity?: number;
  avg_cost_unit?: number;
  invested_capital?: number;
  current_value?: number;
  realized_gains?: number;
  dividends_received?: number;
  operating_expenses?: number;
  expected_monthly_yield?: number | null;
  yield_payout_day?: number | null;
  target_allocation_pct?: number | null;
  notes?: string;
}

export async function getFinanceInvestmentById(
  userId: string,
  investmentId: string
): Promise<FinanceInvestment | null> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("finance_investments")
    .select("*")
    .eq("id", investmentId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(`No se pudo consultar la inversión: ${error.message}`);
  return data ? mapInvestment(data as Record<string, unknown>) : null;
}

export async function createFinanceInvestment(
  userId: string,
  input: CreateFinanceInvestmentInput
): Promise<FinanceInvestment> {
  const prefs = await getOrInitFinancePreferences(userId);
  const assetType: FinanceInvestmentAssetType = input.asset_type ?? "other";
  const defaultCur = isProductiveAssetType(assetType) ? prefs.base_currency : "USD";
  const invested = round2(Math.max(0, input.invested_capital ?? input.current_value ?? 0));
  const current = round2(Math.max(0, input.current_value ?? invested));
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("finance_investments")
    .insert({
      user_id: userId,
      account_id: input.account_id ?? null,
      name: input.name.trim().slice(0, 140),
      ticker: (input.ticker ?? "").trim().toUpperCase().slice(0, 20),
      asset_type: assetType,
      platform: (input.platform ?? "").trim().slice(0, 80),
      currency: normalizeCurrencyCode(input.currency, defaultCur),
      quantity: Math.max(0, input.quantity ?? 0),
      avg_cost_unit: Math.max(0, input.avg_cost_unit ?? 0),
      invested_capital: invested,
      current_value: current,
      realized_gains: round2(input.realized_gains ?? 0),
      dividends_received: round2(Math.max(0, input.dividends_received ?? 0)),
      operating_expenses: round2(Math.max(0, input.operating_expenses ?? 0)),
      expected_monthly_yield:
        input.expected_monthly_yield !== undefined &&
        input.expected_monthly_yield !== null &&
        Number.isFinite(input.expected_monthly_yield)
          ? round2(Math.max(0, input.expected_monthly_yield))
          : null,
      yield_payout_day:
        input.yield_payout_day !== undefined &&
        input.yield_payout_day !== null &&
        Number.isFinite(input.yield_payout_day)
          ? Math.min(31, Math.max(1, Math.round(input.yield_payout_day)))
          : null,
      target_allocation_pct:
        input.target_allocation_pct !== undefined ? input.target_allocation_pct : null,
      last_valued_at: new Date().toISOString(),
      notes: (input.notes ?? "").trim().slice(0, 1000),
      is_active: true,
    })
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(`No se pudo crear la inversión: ${error?.message ?? "error"}`);
  }
  return mapInvestment(data as Record<string, unknown>);
}

export async function updateFinanceInvestment(
  userId: string,
  investmentId: string,
  patch: Partial<CreateFinanceInvestmentInput> & { is_active?: boolean }
): Promise<{ investment: FinanceInvestment; previous: FinanceInvestment }> {
  const previous = await getFinanceInvestmentById(userId, investmentId);
  if (!previous) {
    throw new Error("No se encontró la inversión seleccionada.");
  }

  const admin = createAdminClient();
  const updatePayload: Record<string, unknown> = {
    ...(patch.name !== undefined ? { name: patch.name.trim().slice(0, 140) } : {}),
    ...(patch.ticker !== undefined
      ? { ticker: patch.ticker.trim().toUpperCase().slice(0, 20) }
      : {}),
    ...(patch.asset_type !== undefined ? { asset_type: patch.asset_type } : {}),
    ...(patch.platform !== undefined ? { platform: patch.platform.trim().slice(0, 80) } : {}),
    ...(patch.currency !== undefined
      ? { currency: normalizeCurrencyCode(patch.currency, previous.currency) }
      : {}),
    ...(patch.account_id !== undefined ? { account_id: patch.account_id } : {}),
    ...(patch.quantity !== undefined ? { quantity: Math.max(0, patch.quantity) } : {}),
    ...(patch.avg_cost_unit !== undefined
      ? { avg_cost_unit: Math.max(0, patch.avg_cost_unit) }
      : {}),
    ...(patch.invested_capital !== undefined
      ? { invested_capital: round2(Math.max(0, patch.invested_capital)) }
      : {}),
    ...(patch.current_value !== undefined
      ? {
          current_value: round2(Math.max(0, patch.current_value)),
          last_valued_at: new Date().toISOString(),
        }
      : {}),
    ...(patch.realized_gains !== undefined
      ? { realized_gains: round2(patch.realized_gains) }
      : {}),
    ...(patch.dividends_received !== undefined
      ? { dividends_received: round2(Math.max(0, patch.dividends_received)) }
      : {}),
    ...(patch.operating_expenses !== undefined
      ? { operating_expenses: round2(Math.max(0, patch.operating_expenses)) }
      : {}),
    ...(patch.expected_monthly_yield !== undefined
      ? {
          expected_monthly_yield:
            patch.expected_monthly_yield !== null &&
            Number.isFinite(patch.expected_monthly_yield)
              ? round2(Math.max(0, patch.expected_monthly_yield))
              : null,
        }
      : {}),
    ...(patch.yield_payout_day !== undefined
      ? {
          yield_payout_day:
            patch.yield_payout_day !== null && Number.isFinite(patch.yield_payout_day)
              ? Math.min(31, Math.max(1, Math.round(patch.yield_payout_day)))
              : null,
        }
      : {}),
    ...(patch.target_allocation_pct !== undefined
      ? { target_allocation_pct: patch.target_allocation_pct }
      : {}),
    ...(patch.notes !== undefined ? { notes: patch.notes.trim().slice(0, 1000) } : {}),
    ...(patch.is_active !== undefined ? { is_active: patch.is_active } : {}),
  };

  const { data, error } = await admin
    .from("finance_investments")
    .update(updatePayload)
    .eq("id", investmentId)
    .eq("user_id", userId)
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(`No se pudo actualizar la inversión: ${error?.message ?? "error"}`);
  }
  return { investment: mapInvestment(data as Record<string, unknown>), previous };
}

export async function deleteFinanceInvestment(
  userId: string,
  investmentId: string
): Promise<void> {
  const admin = createAdminClient();
  const { error } = await admin
    .from("finance_investments")
    .delete()
    .eq("id", investmentId)
    .eq("user_id", userId);
  if (error) throw new Error(`No se pudo eliminar la inversión: ${error.message}`);
}

function monthRange(monthYm: string): { fromDate: string; toDate: string } {
  const m = /^(\d{4})-(\d{2})$/.exec(monthYm.trim());
  const now = new Date();
  const y = m ? Number(m[1]) : now.getUTCFullYear();
  const mo = m ? Number(m[2]) : now.getUTCMonth() + 1;
  const lastDay = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  const mm = String(mo).padStart(2, "0");
  return {
    fromDate: `${y}-${mm}-01`,
    toDate: `${y}-${mm}-${String(lastDay).padStart(2, "0")}`,
  };
}

/**
 * Full deterministic personal finance overview for `/finanzas` and Home quick cards,
 * including a live read-only bridge to `/trading` (`options_trades`).
 */
export interface CreateFinanceDebtInput {
  creditor: string;
  title?: string;
  category?: FinanceDebtCategory;
  currency?: string;
  original_amount: number;
  remaining_balance?: number;
  due_date?: string | null;
  monthly_payment?: number | null;
  reminder_days_before?: number[];
  notes?: string;
}

export async function listFinanceDebts(
  userId: string,
  includeSettled = true
): Promise<FinanceDebt[]> {
  const admin = createAdminClient();
  let query = admin
    .from("finance_debts")
    .select("*")
    .eq("user_id", userId)
    .order("due_date", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: false });

  if (!includeSettled) {
    query = query.eq("status", "active");
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(`No se pudieron consultar las deudas generales: ${error.message}`);
  }
  return ((data ?? []) as Array<Record<string, unknown>>).map(mapDebt);
}

export async function getFinanceDebtById(
  userId: string,
  debtId: string
): Promise<FinanceDebt | null> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("finance_debts")
    .select("*")
    .eq("id", debtId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    throw new Error(`No se pudo consultar la deuda: ${error.message}`);
  }
  return data ? mapDebt(data as Record<string, unknown>) : null;
}

export async function createFinanceDebt(
  userId: string,
  input: CreateFinanceDebtInput
): Promise<FinanceDebt> {
  const prefs = await getOrInitFinancePreferences(userId);
  const creditor = input.creditor.trim().slice(0, 120);
  if (!creditor) {
    throw new Error("Indica a quién le debes (acreedor o persona).");
  }
  const original = round2(input.original_amount);
  if (!Number.isFinite(original) || original <= 0) {
    throw new Error("El monto de la deuda debe ser mayor a cero.");
  }
  const remaining =
    input.remaining_balance !== undefined && Number.isFinite(input.remaining_balance)
      ? round2(Math.max(0, input.remaining_balance))
      : original;
  const effectiveOriginal = Math.max(original, remaining);
  const status: FinanceDebtStatus = remaining <= 0.01 ? "paid" : "active";
  const currency = normalizeCurrencyCode(input.currency, prefs.base_currency);
  const title = (input.title?.trim() || `Deuda con ${creditor}`).slice(0, 140);
  const dueDate =
    input.due_date && /^\d{4}-\d{2}-\d{2}$/.test(input.due_date.trim())
      ? input.due_date.trim()
      : null;

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("finance_debts")
    .insert({
      user_id: userId,
      creditor,
      title,
      category: input.category ?? "person",
      currency,
      original_amount: effectiveOriginal,
      remaining_balance: status === "paid" ? 0 : remaining,
      due_date: dueDate,
      monthly_payment:
        input.monthly_payment && input.monthly_payment > 0
          ? round2(input.monthly_payment)
          : null,
      reminder_days_before: numArray(input.reminder_days_before, [3, 0]),
      status,
      notes: (input.notes ?? "").trim().slice(0, 1000),
      paid_at: status === "paid" ? new Date().toISOString() : null,
    })
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(`No se pudo crear la deuda: ${error?.message ?? "error"}`);
  }

  const created = mapDebt(data as Record<string, unknown>);
  if (prefs.sync_due_dates_to_calendar && created.due_date && created.status === "active") {
    await syncFinancialDueDateToCalendar({
      userId,
      sourceRef: `fin:debt:${created.id}:${created.due_date}`,
      title: `Pago deuda: ${created.creditor}`,
      dueDateYmd: created.due_date,
      notes: `${created.title} · Saldo: ${formatMoney(created.remaining_balance, created.currency)}`,
      status: "CONFIRMED",
    });
  }
  return created;
}

export async function updateFinanceDebt(
  userId: string,
  debtId: string,
  patch: Partial<{
    creditor: string;
    title: string;
    category: FinanceDebtCategory;
    currency: string;
    original_amount: number;
    remaining_balance: number;
    due_date: string | null;
    monthly_payment: number | null;
    reminder_days_before: number[];
    status: FinanceDebtStatus;
    notes: string;
  }>
): Promise<{ debt: FinanceDebt; previous: FinanceDebt }> {
  const previous = await getFinanceDebtById(userId, debtId);
  if (!previous) {
    throw new Error("No se encontró la deuda seleccionada.");
  }

  const prefs = await getOrInitFinancePreferences(userId);
  const nextRemaining =
    patch.remaining_balance !== undefined && Number.isFinite(patch.remaining_balance)
      ? round2(Math.max(0, patch.remaining_balance))
      : previous.remaining_balance;
  const nextOriginal =
    patch.original_amount !== undefined && patch.original_amount > 0
      ? round2(Math.max(patch.original_amount, nextRemaining))
      : round2(Math.max(previous.original_amount, nextRemaining));

  let nextStatus: FinanceDebtStatus = patch.status ?? previous.status;
  if (patch.remaining_balance !== undefined && patch.status === undefined) {
    nextStatus = nextRemaining <= 0.01 ? "paid" : "active";
  }
  const finalRemaining = nextStatus === "paid" ? 0 : nextRemaining;
  const nextPaidAt =
    nextStatus === "paid"
      ? previous.paid_at ?? new Date().toISOString()
      : null;

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("finance_debts")
    .update({
      ...(patch.creditor !== undefined
        ? { creditor: patch.creditor.trim().slice(0, 120) }
        : {}),
      ...(patch.title !== undefined
        ? { title: patch.title.trim().slice(0, 140) }
        : {}),
      ...(patch.category !== undefined ? { category: patch.category } : {}),
      ...(patch.currency !== undefined
        ? { currency: normalizeCurrencyCode(patch.currency, previous.currency) }
        : {}),
      original_amount: nextOriginal,
      remaining_balance: finalRemaining,
      ...(patch.due_date !== undefined
        ? {
            due_date:
              patch.due_date && /^\d{4}-\d{2}-\d{2}$/.test(patch.due_date.trim())
                ? patch.due_date.trim()
                : null,
          }
        : {}),
      ...(patch.monthly_payment !== undefined
        ? {
            monthly_payment:
              patch.monthly_payment && patch.monthly_payment > 0
                ? round2(patch.monthly_payment)
                : null,
          }
        : {}),
      ...(patch.reminder_days_before !== undefined
        ? { reminder_days_before: numArray(patch.reminder_days_before, [3, 0]) }
        : {}),
      status: nextStatus,
      paid_at: nextPaidAt,
      ...(patch.notes !== undefined
        ? { notes: patch.notes.trim().slice(0, 1000) }
        : {}),
    })
    .eq("id", debtId)
    .eq("user_id", userId)
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(`No se pudo actualizar la deuda: ${error?.message ?? "error"}`);
  }

  const debt = mapDebt(data as Record<string, unknown>);
  if (prefs.sync_due_dates_to_calendar && debt.due_date) {
    await syncFinancialDueDateToCalendar({
      userId,
      sourceRef: `fin:debt:${debt.id}:${debt.due_date}`,
      title: `Pago deuda: ${debt.creditor}`,
      dueDateYmd: debt.due_date,
      notes:
        debt.status === "paid"
          ? `Deuda liquidada (${debt.title})`
          : `${debt.title} · Saldo: ${formatMoney(debt.remaining_balance, debt.currency)}`,
      status: debt.status === "paid" ? "COMPLETED" : "CONFIRMED",
    });
  }
  return { debt, previous };
}

export async function recordFinanceDebtPayment(
  userId: string,
  debtId: string,
  input: {
    amount?: number;
    currency?: string;
    tx_date: string;
    from_account_id?: string | null;
    notes?: string;
    source?: FinanceTxSource;
  }
): Promise<{
  debt: FinanceDebt;
  previous: FinanceDebt;
  transaction: FinanceTransaction;
}> {
  const previous = await getFinanceDebtById(userId, debtId);
  if (!previous) {
    throw new Error("No se encontró la deuda seleccionada.");
  }
  const amount = round2(
    input.amount !== undefined && input.amount > 0
      ? input.amount
      : previous.remaining_balance
  );
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("La deuda ya está liquidada o el abono es inválido.");
  }

  const txRes = await createFinanceTransaction(userId, {
    tx_type: "debt_payment",
    amount,
    currency: input.currency || previous.currency,
    tx_date: input.tx_date,
    account_id: input.from_account_id ?? null,
    debt_id: previous.id,
    category_slug: "cuotas_deudas",
    merchant: previous.creditor,
    description: input.notes?.trim() || `Abono deuda: ${previous.title}`,
    source: input.source ?? "MANUAL",
  });

  const refreshed = (await getFinanceDebtById(userId, debtId)) ?? previous;
  return { debt: refreshed, previous, transaction: txRes.transaction };
}

/* -------------------------------------------------------------------------- */
/* Accounts Receivable (Cuentas por cobrar / proyectos pendientes de pago)    */
/* -------------------------------------------------------------------------- */

function receivableIncomeCategorySlug(category: FinanceReceivableCategory): string {
  switch (category) {
    case "project":
    case "retainer":
      return "trabajo_proyecto";
    case "sale":
      return "negocio_ventas";
    case "reimbursement":
      return "reembolso";
    default:
      return "otros_ingresos";
  }
}

export async function listFinanceReceivables(
  userId: string,
  includeClosed = true
): Promise<FinanceReceivable[]> {
  const admin = createAdminClient();
  let q = admin
    .from("finance_receivables")
    .select("*")
    .eq("user_id", userId)
    .order("expected_date", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: false });
  if (!includeClosed) {
    q = q.in("status", ["pending", "partial"]);
  }
  const { data, error } = await q;
  if (error) {
    throw new Error(`No se pudieron cargar las cuentas por cobrar: ${error.message}`);
  }
  return ((data ?? []) as Array<Record<string, unknown>>).map(mapReceivable);
}

export async function getFinanceReceivableById(
  userId: string,
  receivableId: string
): Promise<FinanceReceivable | null> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("finance_receivables")
    .select("*")
    .eq("id", receivableId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    throw new Error(`No se pudo consultar la cuenta por cobrar: ${error.message}`);
  }
  return data ? mapReceivable(data as Record<string, unknown>) : null;
}

export async function findFinanceReceivableByRef(
  userId: string,
  ref?: string | null
): Promise<FinanceReceivable | null> {
  const clean = (ref ?? "").trim().toLowerCase();
  if (!clean) return null;
  const items = await listFinanceReceivables(userId, true);
  const byId = items.find((r) => r.id.toLowerCase() === clean || r.id.toLowerCase().startsWith(clean));
  if (byId) return byId;
  const activeFirst = [
    ...items.filter((r) => r.status === "pending" || r.status === "partial"),
    ...items.filter((r) => r.status !== "pending" && r.status !== "partial"),
  ];
  const exact = activeFirst.find(
    (r) =>
      r.client_name.toLowerCase() === clean ||
      r.project_title.toLowerCase() === clean
  );
  if (exact) return exact;
  return (
    activeFirst.find(
      (r) =>
        r.client_name.toLowerCase().includes(clean) ||
        r.project_title.toLowerCase().includes(clean) ||
        clean.includes(r.client_name.toLowerCase())
    ) ?? null
  );
}

export async function createFinanceReceivable(
  userId: string,
  input: {
    client_name: string;
    project_title?: string;
    category?: FinanceReceivableCategory;
    currency?: string;
    original_amount: number;
    received_amount?: number;
    expected_date?: string | null;
    reminder_days_before?: number[];
    notes?: string;
    is_invoiced?: boolean;
    invoice_source?: FinanceInvoiceSource;
  }
): Promise<FinanceReceivable> {
  const prefs = await getOrInitFinancePreferences(userId);
  const clientName = input.client_name.trim().slice(0, 120);
  if (!clientName) {
    throw new Error("Indica el nombre del cliente o persona que te debe.");
  }
  const originalAmount = round2(input.original_amount);
  if (!Number.isFinite(originalAmount) || originalAmount <= 0) {
    throw new Error("El monto por cobrar debe ser mayor a cero.");
  }
  const receivedAmount = round2(
    Math.min(originalAmount, Math.max(0, input.received_amount ?? 0))
  );
  const remainingAmount = round2(Math.max(0, originalAmount - receivedAmount));
  const status: FinanceReceivableStatus =
    remainingAmount <= 0.01
      ? "collected"
      : receivedAmount > 0.01
        ? "partial"
        : "pending";
  const expectedDate =
    input.expected_date && /^\d{4}-\d{2}-\d{2}$/.test(input.expected_date.trim())
      ? input.expected_date.trim()
      : null;

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("finance_receivables")
    .insert({
      user_id: userId,
      client_name: clientName,
      project_title: (input.project_title?.trim() || `Cobro ${clientName}`).slice(0, 160),
      category: input.category ?? "project",
      currency: normalizeCurrencyCode(input.currency, prefs.base_currency),
      original_amount: originalAmount,
      received_amount: receivedAmount,
      remaining_amount: remainingAmount <= 0.01 ? 0 : remainingAmount,
      expected_date: expectedDate,
      status,
      reminder_days_before: numArray(input.reminder_days_before, [2, 0]),
      notes: (input.notes ?? "").trim().slice(0, 1000),
      is_invoiced: Boolean(input.is_invoiced ?? false),
      invoice_source: input.is_invoiced
        ? normalizeInvoiceSource(input.invoice_source) ||
          (input.category === "project" ? "development" : "other")
        : "",
      collected_at: status === "collected" ? new Date().toISOString() : null,
    })
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(`No se pudo guardar la cuenta por cobrar: ${error?.message ?? "error"}`);
  }

  const created = mapReceivable(data as Record<string, unknown>);
  if (prefs.sync_due_dates_to_calendar && created.expected_date && created.status !== "collected") {
    await syncFinancialDueDateToCalendar({
      userId,
      sourceRef: `fin:receivable:${created.id}:${created.expected_date}`,
      title: `Cobro: ${created.client_name}`,
      dueDateYmd: created.expected_date,
      notes: `${created.project_title} · Pendiente: ${formatMoney(created.remaining_amount, created.currency)}`,
      status: "CONFIRMED",
    });
  }
  return created;
}

export async function updateFinanceReceivable(
  userId: string,
  receivableId: string,
  patch: Partial<{
    client_name: string;
    project_title: string;
    category: FinanceReceivableCategory;
    currency: string;
    original_amount: number;
    received_amount: number;
    remaining_amount: number;
    expected_date: string | null;
    reminder_days_before: number[];
    status: FinanceReceivableStatus;
    notes: string;
    is_invoiced: boolean;
    invoice_source: FinanceInvoiceSource;
  }>
): Promise<{ receivable: FinanceReceivable; previous: FinanceReceivable }> {
  const previous = await getFinanceReceivableById(userId, receivableId);
  if (!previous) {
    throw new Error("No se encontró la cuenta por cobrar seleccionada.");
  }

  const prefs = await getOrInitFinancePreferences(userId);
  const nextOriginal =
    patch.original_amount !== undefined && patch.original_amount > 0
      ? round2(patch.original_amount)
      : previous.original_amount;
  const nextReceived =
    patch.received_amount !== undefined && Number.isFinite(patch.received_amount)
      ? round2(Math.max(0, patch.received_amount))
      : patch.remaining_amount !== undefined && Number.isFinite(patch.remaining_amount)
        ? round2(Math.max(0, nextOriginal - Math.max(0, patch.remaining_amount)))
        : previous.received_amount;
  const computedRemaining = round2(Math.max(0, nextOriginal - nextReceived));

  let nextStatus: FinanceReceivableStatus = patch.status ?? previous.status;
  if (patch.status === undefined && (patch.received_amount !== undefined || patch.remaining_amount !== undefined || patch.original_amount !== undefined)) {
    nextStatus =
      computedRemaining <= 0.01
        ? "collected"
        : nextReceived > 0.01
          ? "partial"
          : "pending";
  }
  const finalRemaining = nextStatus === "collected" ? 0 : computedRemaining;
  const finalReceived =
    nextStatus === "collected" ? Math.max(nextReceived, nextOriginal) : nextReceived;
  const nextCollectedAt =
    nextStatus === "collected" ? previous.collected_at ?? new Date().toISOString() : null;

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("finance_receivables")
    .update({
      ...(patch.client_name !== undefined
        ? { client_name: patch.client_name.trim().slice(0, 120) }
        : {}),
      ...(patch.project_title !== undefined
        ? { project_title: patch.project_title.trim().slice(0, 160) }
        : {}),
      ...(patch.category !== undefined ? { category: patch.category } : {}),
      ...(patch.currency !== undefined
        ? { currency: normalizeCurrencyCode(patch.currency, previous.currency) }
        : {}),
      original_amount: nextOriginal,
      received_amount: finalReceived,
      remaining_amount: finalRemaining,
      ...(patch.expected_date !== undefined
        ? {
            expected_date:
              patch.expected_date && /^\d{4}-\d{2}-\d{2}$/.test(patch.expected_date.trim())
                ? patch.expected_date.trim()
                : null,
          }
        : {}),
      ...(patch.reminder_days_before !== undefined
        ? { reminder_days_before: numArray(patch.reminder_days_before, [2, 0]) }
        : {}),
      status: nextStatus,
      collected_at: nextCollectedAt,
      ...(patch.notes !== undefined
        ? { notes: patch.notes.trim().slice(0, 1000) }
        : {}),
      ...(patch.is_invoiced !== undefined
        ? {
            is_invoiced: Boolean(patch.is_invoiced),
            invoice_source: patch.is_invoiced
              ? normalizeInvoiceSource(
                  patch.invoice_source ?? previous.invoice_source
                ) || (previous.category === "project" ? "development" : "other")
              : "",
          }
        : patch.invoice_source !== undefined
          ? { invoice_source: normalizeInvoiceSource(patch.invoice_source) }
          : {}),
    })
    .eq("id", receivableId)
    .eq("user_id", userId)
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(`No se pudo actualizar la cuenta por cobrar: ${error?.message ?? "error"}`);
  }

  const receivable = mapReceivable(data as Record<string, unknown>);
  if (prefs.sync_due_dates_to_calendar && receivable.expected_date) {
    await syncFinancialDueDateToCalendar({
      userId,
      sourceRef: `fin:receivable:${receivable.id}:${receivable.expected_date}`,
      title: `Cobro: ${receivable.client_name}`,
      dueDateYmd: receivable.expected_date,
      notes:
        receivable.status === "collected"
          ? `Cobro liquidado (${receivable.project_title})`
          : `${receivable.project_title} · Pendiente: ${formatMoney(receivable.remaining_amount, receivable.currency)}`,
      status:
        receivable.status === "collected" || receivable.status === "cancelled"
          ? "COMPLETED"
          : "CONFIRMED",
    });
  }
  return { receivable, previous };
}

export async function deleteFinanceReceivable(
  userId: string,
  receivableId: string
): Promise<FinanceReceivable> {
  const existing = await getFinanceReceivableById(userId, receivableId);
  if (!existing) {
    throw new Error("No se encontró la cuenta por cobrar seleccionada.");
  }
  const admin = createAdminClient();
  const { error } = await admin
    .from("finance_receivables")
    .delete()
    .eq("id", receivableId)
    .eq("user_id", userId);
  if (error) {
    throw new Error(`No se pudo eliminar la cuenta por cobrar: ${error.message}`);
  }
  return existing;
}

export async function recordFinanceReceivableCollection(
  userId: string,
  receivableId: string,
  input: {
    amount?: number;
    currency?: string;
    tx_date: string;
    to_account_id?: string | null;
    notes?: string;
    is_invoiced?: boolean;
    invoice_source?: FinanceInvoiceSource;
    invoice_reference?: string;
    source?: FinanceTxSource;
  }
): Promise<{
  receivable: FinanceReceivable;
  previous: FinanceReceivable;
  transaction: FinanceTransaction;
}> {
  const previous = await getFinanceReceivableById(userId, receivableId);
  if (!previous) {
    throw new Error("No se encontró la cuenta por cobrar seleccionada.");
  }
  const amount = round2(
    input.amount !== undefined && input.amount > 0
      ? input.amount
      : previous.remaining_amount
  );
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("Esta cuenta por cobrar ya fue cobrada por completo.");
  }

  const resolvedInvoiced =
    input.is_invoiced !== undefined
      ? Boolean(input.is_invoiced)
      : Boolean(previous.is_invoiced);
  const resolvedInvoiceSource: FinanceInvoiceSource = resolvedInvoiced
    ? normalizeInvoiceSource(input.invoice_source || previous.invoice_source) ||
      (previous.category === "project" ? "development" : "other")
    : "";

  const txRes = await createFinanceTransaction(userId, {
    tx_type: "income",
    amount,
    currency: input.currency || previous.currency,
    tx_date: input.tx_date,
    account_id: input.to_account_id ?? null,
    receivable_id: previous.id,
    category_slug: receivableIncomeCategorySlug(previous.category),
    merchant: previous.client_name,
    description: input.notes?.trim() || `Cobro: ${previous.project_title}`,
    is_invoiced: resolvedInvoiced,
    invoice_source: resolvedInvoiceSource,
    invoice_reference: input.invoice_reference ?? "",
    source: input.source ?? "MANUAL",
  });

  const refreshed = (await getFinanceReceivableById(userId, receivableId)) ?? previous;
  return { receivable: refreshed, previous, transaction: txRes.transaction };
}

export async function recordCreditCardCyclePayment(
  userId: string,
  accountId: string,
  input: {
    payment_tier?: "full" | "minimum" | "custom";
    paid_amount?: number;
    secondary_paid_amount?: number;
    currency?: string;
    fx_rate_override?: number | null;
    secondary_source_amount?: number | null;
    from_account_id?: string | null;
    today: string;
    source?: FinanceTxSource;
  }
): Promise<{
  account: FinanceAccount;
  previous: FinanceAccount;
  createdTxIds: string[];
  primaryPaid: number;
  secondaryPaid: number;
  secondaryFxRate: number | null;
  secondaryAmountInBase: number | null;
  totalDebitedFromSource: number | null;
  sourceAccountName: string | null;
  sourceCurrency: string | null;
  sourceBalanceBefore: number | null;
  sourceBalanceAfter: number | null;
  minimumCycleMarked: boolean;
  unpaidMinimumPocket: "primary" | "secondary" | null;
}> {
  const card = await getFinanceAccountById(userId, accountId);
  if (!card) {
    throw new Error("No se encontró la tarjeta.");
  }

  const prefs = await getOrInitFinancePreferences(userId);
  const sourceBefore = input.from_account_id
    ? await getFinanceAccountById(userId, input.from_account_id)
    : null;

  const tier = input.payment_tier ?? "full";
  const cycle = computeCreditCardCycle(card, input.today, {
    baseCurrency: prefs.base_currency,
    fxRates: prefs.fx_rates,
  });
  const cycleKey = cycle?.cycleKey ?? input.today.slice(0, 7);

  const hasExplicitPrimary = input.paid_amount !== undefined && input.paid_amount !== null;
  const hasExplicitSecondary =
    input.secondary_paid_amount !== undefined && input.secondary_paid_amount !== null;
  const explicitCurNorm = input.currency
    ? normalizeCurrencyCode(input.currency, card.currency)
    : null;
  const paidOnlyInSecondary = Boolean(
    hasExplicitPrimary &&
      !hasExplicitSecondary &&
      card.secondary_currency &&
      explicitCurNorm === card.secondary_currency &&
      explicitCurNorm !== card.currency
  );

  let primaryAmount = 0;
  let secondaryAmount = 0;

  if (paidOnlyInSecondary) {
    primaryAmount = 0;
    secondaryAmount = round2(Math.max(0, input.paid_amount!));
  } else if (hasExplicitPrimary || hasExplicitSecondary) {
    // Respect exact explicit amounts without silently charging the unmentioned currency pocket
    primaryAmount = hasExplicitPrimary ? round2(Math.max(0, input.paid_amount!)) : 0;
    secondaryAmount =
      card.secondary_currency && hasExplicitSecondary
        ? round2(Math.max(0, input.secondary_paid_amount!))
        : 0;
  } else {
    primaryAmount =
      tier === "minimum"
        ? round2(cycle?.minimumDueEstimate ?? card.minimum_payment ?? 0)
        : tier === "full"
          ? round2(cycle?.amountDueEstimate ?? card.current_balance)
          : 0;
    secondaryAmount = card.secondary_currency
      ? tier === "minimum"
        ? round2(cycle?.secondaryMinimumDueEstimate ?? card.secondary_minimum_payment ?? 0)
        : tier === "full"
          ? round2(cycle?.secondaryAmountDueEstimate ?? card.secondary_balance ?? 0)
          : 0
      : 0;
  }

  const tierLabel =
    tier === "minimum" ? "Pago mínimo" : tier === "full" ? "Pago contado" : "Abono tarjeta";
  const createdTxIds: string[] = [];
  let secondaryFxRate: number | null = null;
  let secondaryAmountInBase: number | null = null;

  const cleanFxOverride =
    typeof input.fx_rate_override === "number" &&
    Number.isFinite(input.fx_rate_override) &&
    input.fx_rate_override > 0
      ? input.fx_rate_override
      : null;
  const cleanSecondarySourceAmt =
    typeof input.secondary_source_amount === "number" &&
    Number.isFinite(input.secondary_source_amount) &&
    input.secondary_source_amount > 0
      ? round2(input.secondary_source_amount)
      : null;

  if (primaryAmount > 0) {
    const res = await createFinanceTransaction(userId, {
      tx_type: "card_payment",
      amount: primaryAmount,
      currency: card.currency,
      tx_date: input.today,
      account_id: input.from_account_id ?? null,
      counterparty_account_id: card.id,
      category_slug: "pago_tarjeta",
      merchant: card.name,
      description: `${tierLabel} ${formatAccountDisplayName(card)} (${card.currency})`,
      source: input.source ?? "MANUAL",
    });
    createdTxIds.push(res.transaction.id);
  }

  if (secondaryAmount > 0 && card.secondary_currency) {
    const normBase = normalizeCurrencyCode(prefs.base_currency, "GTQ");
    const sourceIsBase =
      !sourceBefore ||
      normalizeCurrencyCode(sourceBefore.currency, normBase) === normBase;
    const baseOverride = sourceIsBase ? cleanSecondarySourceAmt : null;
    const rateOverride =
      cleanFxOverride ??
      (baseOverride && secondaryAmount > 0 ? baseOverride / secondaryAmount : null);

    const res = await createFinanceTransaction(userId, {
      tx_type: "card_payment",
      amount: secondaryAmount,
      currency: card.secondary_currency,
      fx_rate_override: rateOverride,
      amount_in_base_override: baseOverride,
      tx_date: input.today,
      account_id: input.from_account_id ?? null,
      counterparty_account_id: card.id,
      category_slug: "pago_tarjeta",
      merchant: card.name,
      description: `${tierLabel} ${formatAccountDisplayName(card)} (${card.secondary_currency})${rateOverride ? ` · TC ${round2(rateOverride)}` : ""}`,
      source: input.source ?? "MANUAL",
    });
    createdTxIds.push(res.transaction.id);
    secondaryFxRate = res.transaction.fx_rate_to_base;
    secondaryAmountInBase = res.transaction.amount_in_base;
  }

  // Guard partial-pocket minimum marking on bimonetary cards:
  // only silence the cycle minimum alert when both configured minimums with active debt were covered.
  const regPrimaryMin = cycle?.minimumDueEstimate ?? card.minimum_payment ?? 0;
  const regSecondaryMin = card.secondary_currency
    ? cycle?.secondaryMinimumDueEstimate ?? card.secondary_minimum_payment ?? 0
    : 0;
  let unpaidMinimumPocket: "primary" | "secondary" | null = null;
  if (tier === "minimum") {
    if (regPrimaryMin > 0 && primaryAmount <= 0 && card.current_balance > 0.01) {
      unpaidMinimumPocket = "primary";
    } else if (
      card.secondary_currency &&
      regSecondaryMin > 0 &&
      secondaryAmount <= 0 &&
      (card.secondary_balance ?? 0) > 0.01
    ) {
      unpaidMinimumPocket = "secondary";
    }
  }

  const patch: Parameters<typeof updateFinanceAccount>[2] = {};
  let minimumCycleMarked = false;
  if (tier === "full") {
    patch.last_paid_cycle_key = cycleKey;
    patch.last_paid_min_cycle_key = cycleKey;
    minimumCycleMarked = true;
  } else if (tier === "minimum") {
    if (unpaidMinimumPocket === null) {
      patch.last_paid_min_cycle_key = cycleKey;
      minimumCycleMarked = true;
    } else {
      // Preserve prior value so applyTransactionEffects does not prematurely mark full cycle minimum covered
      patch.last_paid_min_cycle_key = card.last_paid_min_cycle_key ?? "";
      minimumCycleMarked = false;
    }
  }

  const account =
    Object.keys(patch).length > 0
      ? (await updateFinanceAccount(userId, accountId, patch, input.today)).account
      : (await getFinanceAccountById(userId, accountId)) ?? card;

  const sourceAfter = input.from_account_id
    ? await getFinanceAccountById(userId, input.from_account_id)
    : null;
  const sourceBalanceBefore = sourceBefore ? sourceBefore.current_balance : null;
  const sourceBalanceAfter = sourceAfter ? sourceAfter.current_balance : null;
  const totalDebitedFromSource =
    sourceBalanceBefore !== null && sourceBalanceAfter !== null
      ? round2(Math.max(0, sourceBalanceBefore - sourceBalanceAfter))
      : null;

  return {
    account,
    previous: card,
    createdTxIds,
    primaryPaid: primaryAmount,
    secondaryPaid: secondaryAmount,
    secondaryFxRate,
    secondaryAmountInBase,
    totalDebitedFromSource,
    sourceAccountName: sourceBefore ? formatAccountDisplayName(sourceBefore) : null,
    sourceCurrency: sourceBefore ? sourceBefore.currency : null,
    sourceBalanceBefore,
    sourceBalanceAfter,
    minimumCycleMarked,
    unpaidMinimumPocket,
  };
}

export async function reconcileFinanceAccountBalance(
  userId: string,
  accountId: string,
  input: {
    counted_balance: number;
    tx_date: string;
    reason_code?: AccountReconcileReasonCode;
    counterparty_account_id?: string | null;
    notes?: string;
    source?: FinanceTxSource;
  }
): Promise<{
  account: FinanceAccount;
  previous: FinanceAccount;
  delta: number;
  reason_code: AccountReconcileReasonCode;
  transaction: FinanceTransaction | null;
}> {
  const previous = await getFinanceAccountById(userId, accountId);
  if (!previous) {
    throw new Error("No se encontró la cuenta para ajustar el saldo.");
  }

  let counterparty: FinanceAccount | null = null;
  if (input.reason_code === "account_transfer") {
    const targetId = (input.counterparty_account_id ?? "").trim();
    if (!targetId) {
      throw new Error(
        "Selecciona la otra cuenta involucrada en la transferencia para cuadrar el arqueo."
      );
    }
    if (targetId === previous.id) {
      throw new Error(
        "La cuenta contraparte debe ser distinta a la cuenta que estás cuadrando."
      );
    }
    counterparty = await getFinanceAccountById(userId, targetId);
    if (!counterparty) {
      throw new Error("No se encontró la cuenta contraparte seleccionada.");
    }
  }

  const { delta, spec } = buildReconcileTransactionSpec({
    account: previous,
    countedBalance: input.counted_balance,
    reasonCode: input.reason_code,
    counterpartyAccount: counterparty,
    notes: input.notes,
  });

  if (!spec) {
    return {
      account: previous,
      previous,
      delta: 0,
      reason_code: input.reason_code ?? "other",
      transaction: null,
    };
  }

  const res = await createFinanceTransaction(userId, {
    tx_type: spec.tx_type,
    amount: spec.amount,
    currency: spec.currency,
    tx_date: input.tx_date,
    account_id: spec.account_id,
    counterparty_account_id: spec.counterparty_account_id,
    category_slug: spec.category_slug,
    merchant: spec.merchant,
    description: spec.description,
    tags: spec.tags,
    source: input.source ?? "MANUAL",
  });

  const counted = round2(input.counted_balance);
  const refreshed = (await getFinanceAccountById(userId, accountId)) ?? {
    ...previous,
    current_balance: counted,
  };

  return {
    account: refreshed,
    previous,
    delta,
    reason_code: spec.reason_code,
    transaction: res.transaction,
  };
}

export async function deleteFinanceDebt(
  userId: string,
  debtId: string
): Promise<FinanceDebt | null> {
  const existing = await getFinanceDebtById(userId, debtId);
  if (!existing) return null;
  const admin = createAdminClient();
  const { error } = await admin
    .from("finance_debts")
    .delete()
    .eq("id", debtId)
    .eq("user_id", userId);
  if (error) {
    throw new Error(`No se pudo eliminar la deuda: ${error.message}`);
  }

  // Clean up mirrored calendar event(s) (non-blocking)
  await admin
    .from("calendar_events")
    .delete()
    .eq("user_id", userId)
    .like("source_ref", `fin:debt:${debtId}:%`)
    .then(() => undefined, () => undefined);

  return existing;
}

export async function getFinanceOverview(params: {
  userId: string;
  month?: string;
  today: string;
}): Promise<FinanceOverviewPayload> {
  const { userId, today } = params;
  const month =
    params.month && /^\d{4}-\d{2}$/.test(params.month)
      ? params.month
      : today.slice(0, 7);
  const { fromDate, toDate } = monthRange(month);
  const trendFromDate = getTrendWindowStartDate(month, 6);
  const recurringHistoryFromDate = getTrendWindowStartDate(month, 12);
  const admin = createAdminClient();

  const [
    prefs,
    accountsRes,
    categoriesRes,
    txRes,
    trendTxRes,
    recurringRes,
    recurringPaymentsRes,
    investmentsRes,
    debtsRes,
    receivablesRes,
    goalsRes,
    optionsTradesRes,
  ] = await Promise.all([
    getOrInitFinancePreferences(userId),
    admin
      .from("finance_accounts")
      .select("*")
      .eq("user_id", userId)
      .eq("is_active", true)
      .order("is_favorite", { ascending: false })
      .order("is_default", { ascending: false })
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
    admin
      .from("finance_categories")
      .select("*")
      .eq("user_id", userId)
      .eq("is_archived", false)
      .order("name", { ascending: true }),
    admin
      .from("finance_transactions")
      .select("*")
      .eq("user_id", userId)
      .gte("tx_date", fromDate)
      .lte("tx_date", toDate)
      .order("tx_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(500),
    admin
      .from("finance_transactions")
      .select(
        "tx_date, tx_type, amount, currency, amount_in_base, account_id, investment_id, category_slug, is_invoiced, invoice_source"
      )
      .eq("user_id", userId)
      .gte("tx_date", trendFromDate)
      .lte("tx_date", toDate)
      .limit(2000),
    admin
      .from("finance_recurring_items")
      .select("*")
      .eq("user_id", userId)
      .in("status", ["active", "paused"])
      .order("next_due_date", { ascending: true }),
    admin
      .from("finance_transactions")
      .select(
        "id, recurring_item_id, tx_date, amount, currency, amount_in_base, account_id, description"
      )
      .eq("user_id", userId)
      .not("recurring_item_id", "is", null)
      .gte("tx_date", recurringHistoryFromDate)
      .order("tx_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(250),
    admin
      .from("finance_investments")
      .select("*")
      .eq("user_id", userId)
      .eq("is_active", true)
      .order("current_value", { ascending: false }),
    admin
      .from("finance_debts")
      .select("*")
      .eq("user_id", userId)
      .order("due_date", { ascending: true, nullsFirst: false })
      .order("created_at", { ascending: false }),
    admin
      .from("finance_receivables")
      .select("*")
      .eq("user_id", userId)
      .order("expected_date", { ascending: true, nullsFirst: false })
      .order("created_at", { ascending: false }),
    admin
      .from("finance_savings_goals")
      .select("*")
      .eq("user_id", userId)
      .order("status", { ascending: true })
      .order("created_at", { ascending: false }),
    admin
      .from("options_trades")
      .select(
        "status, contracts_opened, partial_contracts_closed, entry_fill_price, entry_limit_mid, realized_pnl_usd, closed_at"
      )
      .eq("user_id", userId)
      .in("status", ["OPEN", "CLOSED"])
      .limit(300),
  ]);

  const rawAccounts = ((accountsRes.data ?? []) as Array<Record<string, unknown>>).map(mapAccount);
  const categories = ((categoriesRes.data ?? []) as Array<Record<string, unknown>>).map(mapCategory);
  const transactions = ((txRes.data ?? []) as Array<Record<string, unknown>>).map(mapTransaction);
  const trendRows = (
    (trendTxRes.data ?? []) as Array<{
      tx_date: string;
      tx_type: string;
      amount?: number;
      currency?: string;
      amount_in_base: number;
      account_id: string | null;
      investment_id?: string | null;
      category_slug?: string | null;
      is_invoiced?: boolean;
      invoice_source?: string | null;
    }>
  ).map((row) => ({
    tx_date: String(row.tx_date ?? ""),
    tx_type: String(row.tx_type ?? ""),
    amount: num(row.amount, num(row.amount_in_base)),
    currency: normalizeCurrencyCode(String(row.currency ?? prefs.base_currency), prefs.base_currency),
    amount_in_base: num(row.amount_in_base),
    account_id: row.account_id ? String(row.account_id) : null,
    investment_id: row.investment_id ? String(row.investment_id) : null,
    category_slug: row.category_slug ? String(row.category_slug) : "otros_gastos",
    is_invoiced: Boolean(row.is_invoiced ?? false),
    invoice_source: normalizeInvoiceSource(row.invoice_source),
  }));

  const [curYearNum, curMonthNum] = month.split("-").map(Number);
  const shiftedPrev = shiftYearMonth(curYearNum || 2026, curMonthNum || 1, -1);
  const prevMonthKey = `${shiftedPrev.year}-${String(shiftedPrev.month).padStart(2, "0")}`;
  const previousMonthExpenseByCategory: Record<string, number> = {};
  for (const row of trendRows) {
    if (row.tx_date.slice(0, 7) !== prevMonthKey) continue;
    if (row.tx_type === "expense" || (row.tx_type === "investment_expense" && row.account_id)) {
      const slug = row.category_slug || "otros_gastos";
      previousMonthExpenseByCategory[slug] = round2(
        (previousMonthExpenseByCategory[slug] ?? 0) + row.amount_in_base
      );
    }
  }

  const rawGoals = ((goalsRes.data ?? []) as Array<Record<string, unknown>>).map(
    mapSavingsGoal
  );
  const savingsGoals: FinanceSavingsGoalWithMetrics[] = rawGoals.map((g) => {
    const targetInBase = convertToBaseCurrency(
      g.target_amount,
      g.currency,
      prefs.base_currency,
      prefs.fx_rates
    ).amountInBase;
    const currentInBase = convertToBaseCurrency(
      g.current_amount,
      g.currency,
      prefs.base_currency,
      prefs.fx_rates
    ).amountInBase;
    const remainingInBase = round2(Math.max(0, targetInBase - currentInBase));
    const progressPct =
      targetInBase > 0
        ? Math.min(100, Math.round((currentInBase / targetInBase) * 1000) / 10)
        : 0;
    const daysUntilTarget = g.target_date ? diffDaysYmd(today, g.target_date) : null;
    const monthsLeft =
      daysUntilTarget !== null && daysUntilTarget > 0
        ? Math.max(1, Math.ceil(daysUntilTarget / 30))
        : null;
    const suggestedMonthlyInBase =
      monthsLeft && remainingInBase > 0 ? round2(remainingInBase / monthsLeft) : null;

    return {
      ...g,
      targetInBase,
      currentInBase,
      remainingInBase,
      progressPct,
      daysUntilTarget,
      suggestedMonthlyInBase,
    };
  });

  const monthlyTrend = buildMonthlyCashflowSeries({
    endMonth: month,
    transactions: trendRows,
    monthsCount: 6,
  });
  const rawRecurring = ((recurringRes.data ?? []) as Array<Record<string, unknown>>).map(mapRecurring);
  const rawInvestments = ((investmentsRes.data ?? []) as Array<Record<string, unknown>>).map(
    mapInvestment
  );
  const rawDebts = ((debtsRes.data ?? []) as Array<Record<string, unknown>>).map(mapDebt);

  const accounts: FinanceAccountWithCycle[] = rawAccounts.map((acc) => {
    const primaryInBase = convertToBaseCurrency(
      acc.current_balance,
      acc.currency,
      prefs.base_currency,
      prefs.fx_rates
    ).amountInBase;
    const secondaryInBase =
      acc.secondary_currency && (acc.secondary_balance ?? 0) !== 0
        ? convertToBaseCurrency(
            acc.secondary_balance ?? 0,
            acc.secondary_currency,
            prefs.base_currency,
            prefs.fx_rates
          ).amountInBase
        : 0;
    return {
      ...acc,
      cycle: computeCreditCardCycle(acc, today, {
        baseCurrency: prefs.base_currency,
        fxRates: prefs.fx_rates,
      }),
      balanceInBase: round2(primaryInBase + secondaryInBase),
    };
  });

  const accountById = new Map(accounts.map((a) => [a.id, a]));

  const recurringPaymentsByItemId = new Map<string, FinanceRecurringPaymentRecord[]>();
  for (const row of (recurringPaymentsRes.data ?? []) as Array<Record<string, unknown>>) {
    const recId = row.recurring_item_id ? String(row.recurring_item_id) : null;
    if (!recId) continue;
    const list = recurringPaymentsByItemId.get(recId) ?? [];
    if (list.length >= 6) continue;
    const accId = row.account_id ? String(row.account_id) : null;
    const acc = accId ? accountById.get(accId) : null;
    list.push({
      id: String(row.id ?? ""),
      tx_date: String(row.tx_date ?? ""),
      amount: num(row.amount),
      currency: normalizeCurrencyCode(
        String(row.currency ?? prefs.base_currency),
        prefs.base_currency
      ),
      amount_in_base: num(row.amount_in_base),
      account_id: accId,
      account_label: acc ? formatAccountDisplayName(acc) : null,
      description: String(row.description ?? ""),
    });
    recurringPaymentsByItemId.set(recId, list);
  }

  const recurring: FinanceRecurringWithMetrics[] = rawRecurring.map((rec) => {
    const acc = rec.account_id ? accountById.get(rec.account_id) : null;
    const isVariable = rec.amount_mode === "variable";
    const effectiveAmount = rec.amount ?? rec.last_paid_amount ?? 0;
    const isEstimated = isVariable && effectiveAmount > 0;
    const amountInBase =
      effectiveAmount > 0
        ? convertToBaseCurrency(
            effectiveAmount,
            rec.currency,
            prefs.base_currency,
            prefs.fx_rates
          ).amountInBase
        : 0;
    return {
      ...rec,
      isVariable,
      effectiveAmount,
      isEstimated,
      daysUntilDue: diffDaysYmd(today, rec.next_due_date),
      amountInBase,
      monthlyNormalizedInBase:
        amountInBase > 0 ? normalizeMonthlyAmount(amountInBase, rec.frequency) : 0,
      accountLabel: acc ? formatAccountDisplayName(acc) : null,
      recentPayments: recurringPaymentsByItemId.get(rec.id) ?? [],
    };
  });

  const investments: FinanceInvestmentWithMetrics[] = rawInvestments.map((inv) =>
    enrichInvestmentWithMonthlyCashflow({
      investment: computeInvestmentMetrics(inv, prefs.base_currency, prefs.fx_rates),
      transactions: trendRows,
      selectedMonth: month,
      baseCurrency: prefs.base_currency,
      fxRates: prefs.fx_rates,
      monthsCount: 6,
    })
  );
  const portfolioCashflow = computePortfolioMonthlyCashflowSummary(investments);

  const debts: FinanceDebtWithMetrics[] = rawDebts
    .map((d) => {
      const remainingInBase = convertToBaseCurrency(
        d.remaining_balance,
        d.currency,
        prefs.base_currency,
        prefs.fx_rates
      ).amountInBase;
      const originalInBase = convertToBaseCurrency(
        d.original_amount,
        d.currency,
        prefs.base_currency,
        prefs.fx_rates
      ).amountInBase;
      const paidAmount = round2(Math.max(0, d.original_amount - d.remaining_balance));
      const progressPct =
        d.original_amount > 0
          ? Math.min(100, Math.round((paidAmount / d.original_amount) * 1000) / 10)
          : d.status === "paid"
            ? 100
            : 0;
      const daysUntilDue = d.due_date ? diffDaysYmd(today, d.due_date) : null;
      return {
        ...d,
        remainingInBase,
        originalInBase,
        paidAmount,
        progressPct,
        daysUntilDue,
      };
    })
    .sort((a, b) => {
      if (a.status !== b.status) {
        if (a.status === "active") return -1;
        if (b.status === "active") return 1;
      }
      if (a.daysUntilDue !== null && b.daysUntilDue !== null) {
        return a.daysUntilDue - b.daysUntilDue;
      }
      if (a.daysUntilDue !== null) return -1;
      if (b.daysUntilDue !== null) return 1;
      return b.remainingInBase - a.remainingInBase;
    });

  // Live read-only bridge from /trading (options_trades)
  let openTradesCount = 0;
  let openPremiumUsd = 0;
  let monthRealizedPnlUsd = 0;
  let allTimeRealizedPnlUsd = 0;

  for (const t of (optionsTradesRes.data ?? []) as Array<Record<string, unknown>>) {
    if (t.status === "OPEN") {
      openTradesCount += 1;
      const rem = Math.max(0, num(t.contracts_opened) - num(t.partial_contracts_closed));
      const px = num(t.entry_fill_price, num(t.entry_limit_mid));
      openPremiumUsd += rem * px * 100;
    } else if (t.status === "CLOSED" && t.realized_pnl_usd !== null) {
      const pnl = num(t.realized_pnl_usd);
      allTimeRealizedPnlUsd += pnl;
      const closedMonth = String(t.closed_at ?? "").slice(0, 7);
      if (closedMonth === month) {
        monthRealizedPnlUsd += pnl;
      }
    }
  }

  const tradingBridge: TradingBridgeSummary = {
    openTradesCount,
    openPremiumUsd: round2(openPremiumUsd),
    openPremiumInBase: convertToBaseCurrency(
      openPremiumUsd,
      "USD",
      prefs.base_currency,
      prefs.fx_rates
    ).amountInBase,
    monthRealizedPnlUsd: round2(monthRealizedPnlUsd),
    monthRealizedPnlInBase: convertToBaseCurrency(
      monthRealizedPnlUsd,
      "USD",
      prefs.base_currency,
      prefs.fx_rates
    ).amountInBase,
    allTimeRealizedPnlUsd: round2(allTimeRealizedPnlUsd),
    allTimeRealizedPnlInBase: convertToBaseCurrency(
      allTimeRealizedPnlUsd,
      "USD",
      prefs.base_currency,
      prefs.fx_rates
    ).amountInBase,
  };

  // Monthly cashflow & category breakdown (strictly excluding card_payment, debt_payment, balance_adjustment & internal transfers!)
  let monthIncomeInBase = 0;
  let monthExpenseInBase = 0;
  let monthInvestmentGainsInBase = 0;
  let monthInvestmentLossesInBase = 0;
  let monthInvestmentExpensesInBase = 0;
  let monthDebtPaymentsInBase = 0;
  let monthReconciliationNetInBase = 0;

  const expenseMap = new Map<string, { total: number; count: number }>();
  const incomeMap = new Map<string, { total: number; count: number }>();

  for (const tx of transactions) {
    if (tx.tx_type === "expense") {
      monthExpenseInBase += tx.amount_in_base;
      const cur = expenseMap.get(tx.category_slug) ?? { total: 0, count: 0 };
      cur.total += tx.amount_in_base;
      cur.count += 1;
      expenseMap.set(tx.category_slug, cur);
    } else if (tx.tx_type === "income") {
      monthIncomeInBase += tx.amount_in_base;
      const cur = incomeMap.get(tx.category_slug) ?? { total: 0, count: 0 };
      cur.total += tx.amount_in_base;
      cur.count += 1;
      incomeMap.set(tx.category_slug, cur);
    } else if (tx.tx_type === "investment_yield") {
      monthInvestmentGainsInBase += tx.amount_in_base;
      // Only count investment yield inside operating cash income when actually withdrawn/paid to a liquid account
      if (tx.account_id) {
        monthIncomeInBase += tx.amount_in_base;
        const cur = incomeMap.get(tx.category_slug) ?? { total: 0, count: 0 };
        cur.total += tx.amount_in_base;
        cur.count += 1;
        incomeMap.set(tx.category_slug, cur);
      }
    } else if (tx.tx_type === "investment_loss") {
      monthInvestmentLossesInBase += tx.amount_in_base;
    } else if (tx.tx_type === "investment_expense") {
      monthInvestmentExpensesInBase += tx.amount_in_base;
      monthInvestmentLossesInBase += tx.amount_in_base;
      // When paid out of a cash/bank/card account, include in monthly cash expenses so net cashflow matches real account deltas
      if (tx.account_id) {
        monthExpenseInBase += tx.amount_in_base;
        const cur = expenseMap.get(tx.category_slug) ?? { total: 0, count: 0 };
        cur.total += tx.amount_in_base;
        cur.count += 1;
        expenseMap.set(tx.category_slug, cur);
      }
    } else if (tx.tx_type === "card_payment" || tx.tx_type === "debt_payment") {
      monthDebtPaymentsInBase += tx.amount_in_base;
    } else if (tx.tx_type === "balance_adjustment") {
      const signed = tx.tags.includes("faltante") ? -tx.amount_in_base : tx.amount_in_base;
      monthReconciliationNetInBase += signed;
    }
  }
  const monthInvestmentNetPnlInBase = round2(
    monthInvestmentGainsInBase - monthInvestmentLossesInBase
  );
  const monthInvestmentYieldInBase = monthInvestmentNetPnlInBase;

  const budgetBySlug = new Map(
    categories
      .filter((c) => c.monthly_budget !== null)
      .map((c) => [c.slug, c.monthly_budget!])
  );

  const expensesByCategory: FinanceCategoryAggregate[] = [...expenseMap.entries()]
    .map(([slug, agg]) => ({
      slug,
      name: getFinanceCategoryLabel(slug, categories),
      kind: "expense" as const,
      totalInBase: round2(agg.total),
      txCount: agg.count,
      sharePct:
        monthExpenseInBase > 0
          ? Math.round((agg.total / monthExpenseInBase) * 1000) / 10
          : 0,
      monthlyBudget: budgetBySlug.get(slug) ?? null,
    }))
    .sort((a, b) => b.totalInBase - a.totalInBase);

  const incomeByCategory: FinanceCategoryAggregate[] = [...incomeMap.entries()]
    .map(([slug, agg]) => ({
      slug,
      name: getFinanceCategoryLabel(slug, categories),
      kind: "income" as const,
      totalInBase: round2(agg.total),
      txCount: agg.count,
      sharePct:
        monthIncomeInBase > 0
          ? Math.round((agg.total / monthIncomeInBase) * 1000) / 10
          : 0,
      monthlyBudget: null,
    }))
    .sort((a, b) => b.totalInBase - a.totalInBase);

  // Asset, debt, investment, and recurring rollups
  const liquidAssetsInBase = round2(
    accounts
      .filter((a) => a.account_type === "checking" || a.account_type === "savings" || a.account_type === "cash")
      .reduce((sum, a) => sum + a.balanceInBase, 0)
  );
  const investmentAccountCashInBase = round2(
    accounts
      .filter((a) => a.account_type === "investment")
      .reduce((sum, a) => sum + a.balanceInBase, 0)
  );
  const totalCardDebtInBase = round2(
    accounts
      .filter((a) => a.account_type === "credit_card")
      .reduce((sum, a) => sum + Math.max(0, a.balanceInBase), 0)
  );
  const totalLoanDebtInBase = round2(
    accounts
      .filter((a) => a.account_type === "loan")
      .reduce((sum, a) => sum + Math.max(0, a.balanceInBase), 0)
  );
  const activeGeneralDebtsInBase = round2(
    debts
      .filter((d) => d.status === "active")
      .reduce((sum, d) => sum + Math.max(0, d.remainingInBase), 0)
  );
  const rawReceivables = (
    (receivablesRes.data ?? []) as Array<Record<string, unknown>>
  ).map(mapReceivable);
  const receivables: FinanceReceivableWithMetrics[] = rawReceivables.map((rec) => {
    const remainingInBase = convertToBaseCurrency(
      rec.remaining_amount,
      rec.currency,
      prefs.base_currency,
      prefs.fx_rates
    ).amountInBase;
    const originalInBase = convertToBaseCurrency(
      rec.original_amount,
      rec.currency,
      prefs.base_currency,
      prefs.fx_rates
    ).amountInBase;
    const receivedInBase = convertToBaseCurrency(
      rec.received_amount,
      rec.currency,
      prefs.base_currency,
      prefs.fx_rates
    ).amountInBase;
    const progressPct =
      rec.original_amount > 0
        ? Math.min(100, Math.round((rec.received_amount / rec.original_amount) * 1000) / 10)
        : 0;
    const daysUntilExpected = rec.expected_date
      ? diffDaysYmd(today, rec.expected_date)
      : null;
    return {
      ...rec,
      remainingInBase,
      originalInBase,
      receivedInBase,
      progressPct,
      daysUntilExpected,
    };
  });
  const totalReceivablesInBase = round2(
    receivables
      .filter((r) => r.status === "pending" || r.status === "partial")
      .reduce((sum, r) => sum + Math.max(0, r.remainingInBase), 0)
  );
  const receivables30dInBase = round2(
    receivables
      .filter(
        (r) =>
          (r.status === "pending" || r.status === "partial") &&
          r.daysUntilExpected !== null &&
          r.daysUntilExpected <= 30
      )
      .reduce((sum, r) => sum + Math.max(0, r.remainingInBase), 0)
  );
  const totalGeneralDebtInBase = round2(activeGeneralDebtsInBase + totalLoanDebtInBase);
  const totalDebtInBase = round2(totalCardDebtInBase + totalGeneralDebtInBase);
  const debtByCurrency = computeDebtCurrencyBreakdown(
    accounts,
    debts,
    prefs.base_currency,
    prefs.fx_rates
  );
  const totalCardContadoInBase = round2(
    accounts
      .filter((a) => a.account_type === "credit_card" && !a.cycle?.isPaidThisCycle)
      .reduce((sum, a) => {
        const primaryDue = a.cycle?.amountDueEstimate ?? a.statement_balance ?? a.current_balance;
        const primaryBase = convertToBaseCurrency(
          Math.max(0, primaryDue),
          a.currency,
          prefs.base_currency,
          prefs.fx_rates
        ).amountInBase;
        const secondaryDue = a.secondary_currency
          ? a.cycle?.secondaryAmountDueEstimate ??
            a.secondary_statement_balance ??
            a.secondary_balance ??
            0
          : 0;
        const secondaryBase =
          a.secondary_currency && secondaryDue > 0
            ? convertToBaseCurrency(
                secondaryDue,
                a.secondary_currency,
                prefs.base_currency,
                prefs.fx_rates
              ).amountInBase
            : 0;
        return sum + primaryBase + secondaryBase;
      }, 0)
  );
  const totalCardMinimumInBase = round2(
    accounts
      .filter(
        (a) =>
          a.account_type === "credit_card" &&
          !a.cycle?.isPaidThisCycle &&
          !a.cycle?.isMinimumPaidThisCycle
      )
      .reduce((sum, a) => {
        const primaryMin = a.cycle?.minimumDueEstimate ?? a.minimum_payment ?? 0;
        const primaryBase =
          primaryMin > 0
            ? convertToBaseCurrency(
                primaryMin,
                a.currency,
                prefs.base_currency,
                prefs.fx_rates
              ).amountInBase
            : 0;
        const secondaryMin = a.secondary_currency
          ? a.cycle?.secondaryMinimumDueEstimate ?? a.secondary_minimum_payment ?? 0
          : 0;
        const secondaryBase =
          a.secondary_currency && secondaryMin > 0
            ? convertToBaseCurrency(
                secondaryMin,
                a.secondary_currency,
                prefs.base_currency,
                prefs.fx_rates
              ).amountInBase
            : 0;
        return sum + primaryBase + secondaryBase;
      }, 0)
  );
  const totalInvestmentsValueInBase = round2(
    investments.reduce((sum, i) => sum + i.currentValueInBase, 0) + investmentAccountCashInBase
  );
  const totalInvestmentsCostInBase = round2(
    investments.reduce((sum, i) => sum + i.investedCapitalInBase, 0)
  );
  const totalInvestmentsReturnInBase = round2(
    investments.reduce((sum, i) => sum + i.totalReturnInBase, 0)
  );
  const monthlyFixedRecurringInBase = round2(
    recurring
      .filter((r) => r.status === "active" && r.kind !== "income" && !r.isVariable)
      .reduce((sum, r) => sum + r.monthlyNormalizedInBase, 0)
  );
  const monthlyVariableEstimateInBase = round2(
    recurring
      .filter((r) => r.status === "active" && r.kind !== "income" && r.isVariable)
      .reduce((sum, r) => sum + r.monthlyNormalizedInBase, 0)
  );
  const monthlyRecurringExpensesInBase = round2(
    monthlyFixedRecurringInBase + monthlyVariableEstimateInBase
  );
  const monthlyRecurringIncomeInBase = round2(
    recurring
      .filter((r) => r.status === "active" && r.kind === "income")
      .reduce((sum, r) => sum + r.monthlyNormalizedInBase, 0)
  );

  const netWorthInBase = round2(
    liquidAssetsInBase +
      totalInvestmentsValueInBase +
      tradingBridge.openPremiumInBase -
      totalDebtInBase
  );

  // Upcoming obligations radar (next 30 days)
  const upcomingObligations: FinanceUpcomingObligation[] = [];
  for (const acc of accounts) {
    if (!acc.cycle) continue;
    if (acc.cycle.nextDueDate && acc.cycle.daysUntilDue !== null && acc.cycle.daysUntilDue <= 30) {
      const amount = acc.cycle.amountDueEstimate;
      const secondaryAmount = acc.secondary_currency
        ? acc.cycle.secondaryAmountDueEstimate
        : null;
      const primaryDueInBase = convertToBaseCurrency(
        amount,
        acc.currency,
        prefs.base_currency,
        prefs.fx_rates
      ).amountInBase;
      const secondaryDueInBase =
        acc.secondary_currency && secondaryAmount && secondaryAmount > 0
          ? convertToBaseCurrency(
              secondaryAmount,
              acc.secondary_currency,
              prefs.base_currency,
              prefs.fx_rates
            ).amountInBase
          : 0;
      upcomingObligations.push({
        id: `card-due:${acc.id}`,
        kind: "card_payment",
        title: `Pago ${formatAccountDisplayName(acc)}`,
        subtitle: acc.cycle.isPaidThisCycle
          ? "Ciclo pagado"
          : acc.cycle.isMinimumPaidThisCycle
            ? `Mínimo cubierto · Vence día ${acc.payment_due_day}`
            : `Vence día ${acc.payment_due_day}${acc.cut_off_day ? ` · Corte día ${acc.cut_off_day}` : ""}`,
        dueDate: acc.cycle.nextDueDate,
        daysUntil: acc.cycle.daysUntilDue,
        amount,
        currency: acc.currency,
        amountInBase: round2(primaryDueInBase + secondaryDueInBase),
        secondaryAmount: secondaryAmount && secondaryAmount > 0 ? secondaryAmount : null,
        secondaryCurrency: acc.secondary_currency ?? null,
        minimumAmount: acc.cycle.minimumDueEstimate > 0 ? acc.cycle.minimumDueEstimate : null,
        secondaryMinimumAmount:
          acc.secondary_currency && acc.cycle.secondaryMinimumDueEstimate > 0
            ? acc.cycle.secondaryMinimumDueEstimate
            : null,
        isMinimumPaid: acc.cycle.isMinimumPaidThisCycle,
        needsFreshCapture: acc.cycle.needsFreshStatementCapture,
        urgency:
          acc.cycle.urgency === "due_today" ||
          acc.cycle.urgency === "urgent_48h" ||
          acc.cycle.urgency === "upcoming_5d"
            ? acc.cycle.urgency
            : "safe",
        isPaid: acc.cycle.isPaidThisCycle,
        targetId: acc.id,
        cycleKey: acc.cycle.cycleKey,
      });
    }
  }

  for (const rec of recurring) {
    if (rec.status !== "active" || rec.kind === "income") continue;
    if (rec.daysUntilDue <= 30) {
      const urgency: FinanceUpcomingObligation["urgency"] =
        rec.daysUntilDue <= 0
          ? "due_today"
          : rec.daysUntilDue <= 2
            ? "urgent_48h"
            : rec.daysUntilDue <= 5
              ? "upcoming_5d"
              : "safe";
      const variableHint = rec.isVariable
        ? rec.last_paid_amount
          ? `Variable · Últ. ${formatMoney(rec.last_paid_amount, rec.currency)}`
          : rec.amount
            ? `Variable · Est. ~${formatMoney(rec.amount, rec.currency)}`
            : "Variable · Pendiente de monto"
        : null;
      upcomingObligations.push({
        id: `rec-due:${rec.id}`,
        kind: "recurring_due",
        title: rec.name,
        subtitle: variableHint
          ? `${variableHint}${rec.accountLabel ? ` · ${rec.accountLabel}` : ""}`
          : rec.accountLabel
            ? `Cargo en ${rec.accountLabel}`
            : "Compromiso recurrente",
        dueDate: rec.next_due_date,
        daysUntil: rec.daysUntilDue,
        amount: rec.effectiveAmount,
        currency: rec.currency,
        amountInBase: rec.amountInBase,
        isVariable: rec.isVariable,
        amountMode: rec.amount_mode,
        lastPaidAmount: rec.last_paid_amount,
        urgency,
        isPaid: false,
        targetId: rec.id,
        cycleKey: rec.next_due_date.slice(0, 7),
      });
    }
  }

  for (const debt of debts) {
    if (debt.status !== "active" || !debt.due_date || debt.remaining_balance <= 0) continue;
    if (debt.daysUntilDue !== null && debt.daysUntilDue <= 30) {
      const amount =
        debt.monthly_payment && debt.monthly_payment < debt.remaining_balance
          ? debt.monthly_payment
          : debt.remaining_balance;
      const amountInBase = convertToBaseCurrency(
        amount,
        debt.currency,
        prefs.base_currency,
        prefs.fx_rates
      ).amountInBase;
      const urgency: FinanceUpcomingObligation["urgency"] =
        debt.daysUntilDue <= 0
          ? "due_today"
          : debt.daysUntilDue <= 2
            ? "urgent_48h"
            : debt.daysUntilDue <= 5
              ? "upcoming_5d"
              : "safe";
      upcomingObligations.push({
        id: `debt-due:${debt.id}`,
        kind: "debt_due",
        title: `Deuda: ${debt.creditor}`,
        subtitle: debt.title,
        dueDate: debt.due_date,
        daysUntil: debt.daysUntilDue,
        amount,
        currency: debt.currency,
        amountInBase,
        urgency,
        isPaid: false,
        targetId: debt.id,
        cycleKey: debt.due_date,
      });
    }
  }

  upcomingObligations.sort((a, b) => {
    if (a.isPaid !== b.isPaid) return a.isPaid ? 1 : -1;
    return a.daysUntil - b.daysUntil;
  });

  const upcomingUnpaid30dInBase = round2(
    upcomingObligations
      .filter((u) => !u.isPaid)
      .reduce((sum, u) => sum + Math.max(0, u.amountInBase), 0)
  );
  const projectedFreeLiquidityInBase = round2(
    liquidAssetsInBase - upcomingUnpaid30dInBase
  );

  return {
    month,
    today,
    preferences: prefs,
    accounts,
    categories,
    transactions,
    recurring,
    investments,
    debts,
    receivables,
    savingsGoals,
    previousMonthExpenseByCategory,
    tradingBridge,
    upcomingObligations,
    monthlyTrend,
    bestCardToday: recommendBestCardForToday(accounts),
    summary: {
      monthIncomeInBase: round2(monthIncomeInBase),
      monthExpenseInBase: round2(monthExpenseInBase),
      monthInvestmentYieldInBase: round2(monthInvestmentYieldInBase),
      monthNetCashflowInBase: round2(monthIncomeInBase - monthExpenseInBase),
      monthDebtPaymentsInBase: round2(monthDebtPaymentsInBase),
      monthRealCashflowInBase: round2(
        monthIncomeInBase - monthExpenseInBase - monthDebtPaymentsInBase
      ),
      liquidAssetsInBase,
      totalCardDebtInBase,
      totalLoanDebtInBase,
      totalGeneralDebtInBase,
      totalDebtInBase,
      totalReceivablesInBase,
      receivables30dInBase,
      totalCardContadoInBase,
      totalCardMinimumInBase,
      debtByCurrency,
      totalInvestmentsValueInBase,
      totalInvestmentsCostInBase,
      totalInvestmentsReturnInBase,
      monthlyRecurringExpensesInBase,
      monthlyFixedRecurringInBase,
      monthlyVariableEstimateInBase,
      monthlyRecurringIncomeInBase,
      upcomingUnpaid30dInBase,
      projectedFreeLiquidityInBase,
      monthReconciliationNetInBase: round2(monthReconciliationNetInBase),
      monthInvestmentGainsInBase: round2(monthInvestmentGainsInBase),
      monthInvestmentLossesInBase: round2(monthInvestmentLossesInBase),
      monthInvestmentExpensesInBase: round2(monthInvestmentExpensesInBase),
      monthInvestmentNetPnlInBase,
      portfolioAvgMonthlyCashflowInBase: portfolioCashflow.portfolioAvgMonthlyCashflowInBase,
      portfolioExpectedMonthlyCashflowInBase:
        portfolioCashflow.portfolioExpectedMonthlyCashflowInBase,
      portfolioCumulativeCashflowNetInBase:
        portfolioCashflow.portfolioCumulativeCashflowNetInBase,
      portfolioMonthPaidToAccountsInBase:
        portfolioCashflow.portfolioMonthPaidToAccountsInBase,
      netWorthInBase,
    },
    expensesByCategory,
    incomeByCategory,
    satOverview: await buildFinanceSatOverview({
      userId,
      periodMonth: month,
      prefs,
      accounts: rawAccounts,
      trendRows,
    }),
  };
}

function mapSatDeclaration(row: Record<string, unknown>): FinanceSatDeclaration {
  const rawStatus = String(row.status ?? "pending");
  const status: SatDeclarationStatus =
    rawStatus === "declared" || rawStatus === "paid" ? rawStatus : "pending";
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    period_month: String(row.period_month),
    invoiced_subscriptions_gtq: round2(num(row.invoiced_subscriptions_gtq)),
    invoiced_developments_gtq: round2(num(row.invoiced_developments_gtq)),
    invoiced_other_gtq: round2(num(row.invoiced_other_gtq)),
    total_invoiced_gtq: round2(num(row.total_invoiced_gtq)),
    tax_rate_pct: round2(num(row.tax_rate_pct, 5)),
    estimated_tax_gtq: round2(num(row.estimated_tax_gtq)),
    paid_tax_gtq: nullableNum(row.paid_tax_gtq),
    status,
    sat_form_reference: String(row.sat_form_reference ?? ""),
    declared_at: row.declared_at ? String(row.declared_at) : null,
    tax_tx_id: row.tax_tx_id ? String(row.tax_tx_id) : null,
    receipt_storage_path: String(row.receipt_storage_path ?? ""),
    receipt_file_name: String(row.receipt_file_name ?? ""),
    receipt_mime_type: String(row.receipt_mime_type ?? ""),
    receipt_uploaded_at: row.receipt_uploaded_at
      ? String(row.receipt_uploaded_at)
      : null,
    notes: String(row.notes ?? ""),
    created_at: String(row.created_at ?? ""),
    updated_at: String(row.updated_at ?? ""),
  };
}

const SAT_DECLARATION_RECEIPT_BUCKET = "sat-fel-invoices";

function hasValidSatReceiptMagicBytes(
  bytes: Uint8Array,
  mimeType: AllowedSatInvoiceMime
): boolean {
  if (!bytes || bytes.byteLength < 5) return false;
  if (mimeType === "application/pdf") {
    return (
      bytes[0] === 0x25 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x44 &&
      bytes[3] === 0x46 &&
      bytes[4] === 0x2d
    );
  }
  return hasValidImageMagicBytes(Buffer.from(bytes), mimeType);
}

export async function getFinanceSatDeclarationById(
  userId: string,
  declarationId: string
): Promise<FinanceSatDeclaration | null> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("finance_sat_declarations")
    .select("*")
    .eq("id", declarationId)
    .eq("user_id", userId)
    .maybeSingle();

  if (error || !data) return null;
  return mapSatDeclaration(data as Record<string, unknown>);
}

export async function downloadSatDeclarationReceiptBytes(
  storagePath: string
): Promise<Uint8Array | null> {
  const clean = storagePath.trim();
  if (!clean) return null;
  const admin = createAdminClient();
  const { data, error } = await admin.storage
    .from(SAT_DECLARATION_RECEIPT_BUCKET)
    .download(clean);
  if (error || !data) return null;
  const ab = await data.arrayBuffer();
  return new Uint8Array(ab);
}

export async function listFinanceSatDeclarations(
  userId: string,
  limit = 12
): Promise<FinanceSatDeclaration[]> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("finance_sat_declarations")
    .select("*")
    .eq("user_id", userId)
    .order("period_month", { ascending: false })
    .limit(Math.max(1, Math.min(24, limit)));

  if (error) {
    if (error.code === "42P01") return [];
    throw new Error(`No se pudieron cargar declaraciones SAT: ${error.message}`);
  }
  return ((data ?? []) as Array<Record<string, unknown>>).map(mapSatDeclaration);
}

async function buildFinanceSatOverview(params: {
  userId: string;
  periodMonth: string;
  prefs: FinancePreferences;
  accounts: FinanceAccount[];
  trendRows: Array<{
    tx_date: string;
    tx_type: string;
    amount: number;
    currency: string;
    amount_in_base: number;
    is_invoiced: boolean;
    invoice_source: FinanceInvoiceSource;
  }>;
}): Promise<FinanceSatOverview> {
  const prevPeriod = getPreviousPeriodMonth(params.periodMonth);
  const declarations = await listFinanceSatDeclarations(params.userId, 12);
  const declByMonth = new Map(declarations.map((d) => [d.period_month, d]));
  const taxRatePct = params.prefs.sat_tax_rate_pct ?? 5;

  const currentMonth = computeSatMonthlySummary({
    periodMonth: params.periodMonth,
    transactions: params.trendRows as Array<
      Pick<
        FinanceTransaction,
        | "tx_type"
        | "tx_date"
        | "amount"
        | "currency"
        | "amount_in_base"
        | "is_invoiced"
        | "invoice_source"
      >
    >,
    taxRatePct,
    baseCurrency: params.prefs.base_currency,
    fxRates: params.prefs.fx_rates,
    declaration: declByMonth.get(params.periodMonth) ?? null,
  });

  const previousMonth = computeSatMonthlySummary({
    periodMonth: prevPeriod,
    transactions: params.trendRows as Array<
      Pick<
        FinanceTransaction,
        | "tx_type"
        | "tx_date"
        | "amount"
        | "currency"
        | "amount_in_base"
        | "is_invoiced"
        | "invoice_source"
      >
    >,
    taxRatePct,
    baseCurrency: params.prefs.base_currency,
    fxRates: params.prefs.fx_rates,
    declaration: declByMonth.get(prevPeriod) ?? null,
  });

  const recurrenteAcc = resolveRecurrenteHoldingAccount(
    params.accounts,
    params.prefs.recurrente_holding_account_id
  );
  const recurrentePendingWithdrawalGtq = recurrenteAcc
    ? recurrenteAcc.currency === "GTQ"
      ? round2(Math.max(0, recurrenteAcc.current_balance))
      : convertAmountBetweenCurrencies(
          Math.max(0, recurrenteAcc.current_balance),
          recurrenteAcc.currency,
          "GTQ",
          params.prefs.base_currency,
          params.prefs.fx_rates
        )
    : 0;

  return {
    enabled: Boolean(params.prefs.sat_tax_enabled),
    regime: params.prefs.sat_tax_regime ?? "pequeno_contribuyente",
    taxRatePct,
    reminderDays: params.prefs.sat_reminder_days ?? [25, 28, 31],
    recurrenteInvoiceMode:
      params.prefs.recurrente_invoice_mode ?? "all_card_charges",
    recurrenteAccountId: recurrenteAcc?.id ?? null,
    recurrenteAccountName: recurrenteAcc?.name ?? null,
    recurrentePendingWithdrawalGtq,
    currentMonth,
    previousMonth,
    recentDeclarations: declarations,
  };
}

/**
 * Ensures the user has a dedicated "Cuenta Recurrente" holding account in GTQ
 * (so card subscription payouts don't inflate bank balances before withdrawal)
 * and links it in `finance_preferences.recurrente_holding_account_id`.
 */
export async function getOrCreateRecurrenteHoldingAccount(
  userId: string
): Promise<{ account: FinanceAccount; created: boolean }> {
  const [prefs, accounts] = await Promise.all([
    getOrInitFinancePreferences(userId),
    listFinanceAccounts(userId),
  ]);

  const existing = resolveRecurrenteHoldingAccount(
    accounts,
    prefs.recurrente_holding_account_id
  );
  if (existing) {
    if (prefs.recurrente_holding_account_id !== existing.id) {
      await updateFinancePreferences(userId, {
        recurrente_holding_account_id: existing.id,
      });
    }
    const full = accounts.find((a) => a.id === existing.id)!;
    return { account: full, created: false };
  }

  const created = await createFinanceAccount(userId, {
    name: "Cuenta Recurrente",
    account_type: "checking",
    institution: "Recurrente",
    currency: "GTQ",
    current_balance: 0,
    is_default: false,
    notes:
      "Saldo temporal de membresías cobradas con tarjeta vía Recurrente hasta retirar a tu cuenta bancaria.",
  });

  await updateFinancePreferences(userId, {
    recurrente_holding_account_id: created.id,
  });

  return { account: created, created: true };
}

/**
 * Upserts a monthly Guatemala SAT declaration record (`pending` | `declared` | `paid`).
 * When `status === "paid"` and `logExpenseFromAccountId` is provided with `paidTaxGtq > 0`,
 * records the corresponding SAT tax expense transaction automatically.
 */
export async function upsertFinanceSatDeclaration(
  userId: string,
  input: {
    periodMonth: string; // YYYY-MM
    status: SatDeclarationStatus;
    paidTaxGtq?: number | null;
    satFormReference?: string;
    notes?: string;
    txDate?: string;
    logExpenseFromAccountId?: string | null;
    receiptFile?: {
      bytes: Uint8Array;
      fileName: string;
      mimeType: string;
    } | null;
    removeReceipt?: boolean;
  }
): Promise<{
  declaration: FinanceSatDeclaration;
  taxTransaction: FinanceTransaction | null;
}> {
  if (!/^\d{4}-\d{2}$/.test(input.periodMonth)) {
    throw new Error("Período inválido. Usa formato YYYY-MM.");
  }
  const prefs = await getOrInitFinancePreferences(userId);
  const admin = createAdminClient();
  const [y, m] = input.periodMonth.split("-").map(Number);
  const lastDay = new Date(Date.UTC(y || 2026, m || 1, 0)).getUTCDate();
  const fromDate = `${input.periodMonth}-01`;
  const toDate = `${input.periodMonth}-${String(lastDay).padStart(2, "0")}`;

  const { data: txData } = await admin
    .from("finance_transactions")
    .select(
      "tx_date, tx_type, amount, currency, amount_in_base, is_invoiced, invoice_source"
    )
    .eq("user_id", userId)
    .eq("tx_type", "income")
    .gte("tx_date", fromDate)
    .lte("tx_date", toDate)
    .limit(500);

  const mappedTx = ((txData ?? []) as Array<Record<string, unknown>>).map((row) => ({
    tx_date: String(row.tx_date ?? ""),
    tx_type: "income" as const,
    amount: num(row.amount),
    currency: normalizeCurrencyCode(String(row.currency ?? "GTQ"), "GTQ"),
    amount_in_base: num(row.amount_in_base),
    is_invoiced: Boolean(row.is_invoiced ?? false),
    invoice_source: normalizeInvoiceSource(row.invoice_source),
  }));

  const taxRatePct = prefs.sat_tax_rate_pct ?? 5;
  const computed = computeSatMonthlySummary({
    periodMonth: input.periodMonth,
    transactions: mappedTx,
    taxRatePct,
    baseCurrency: prefs.base_currency,
    fxRates: prefs.fx_rates,
  });

  const { data: existingRow } = await admin
    .from("finance_sat_declarations")
    .select("*")
    .eq("user_id", userId)
    .eq("period_month", input.periodMonth)
    .maybeSingle();

  let taxTransaction: FinanceTransaction | null = null;
  let taxTxId: string | null =
    existingRow && typeof existingRow.tax_tx_id === "string"
      ? existingRow.tax_tx_id
      : null;

  const paidAmount =
    input.paidTaxGtq !== undefined && input.paidTaxGtq !== null
      ? round2(Math.max(0, input.paidTaxGtq))
      : input.status === "paid"
        ? computed.estimatedTaxGtq
        : input.status === "declared"
          ? 0
          : null;

  if (
    input.status === "paid" &&
    paidAmount !== null &&
    paidAmount > 0 &&
    input.logExpenseFromAccountId &&
    !taxTxId
  ) {
    const label = formatPeriodMonthLabelEs(input.periodMonth);
    const txRes = await createFinanceTransaction(userId, {
      tx_type: "expense",
      amount: paidAmount,
      currency: "GTQ",
      tx_date:
        input.txDate && /^\d{4}-\d{2}-\d{2}$/.test(input.txDate)
          ? input.txDate
          : new Date().toISOString().slice(0, 10),
      account_id: input.logExpenseFromAccountId,
      category_slug: "impuestos_comisiones",
      merchant: "SAT Guatemala",
      description: `Pago declaración impuestos SAT · ${label}${
        input.satFormReference?.trim()
          ? ` (Form. ${input.satFormReference.trim()})`
          : ""
      }`,
      tags: ["sat", "impuesto", "declaracion", `period:${input.periodMonth}`],
      source: "MANUAL",
    });
    taxTransaction = txRes.transaction;
    taxTxId = txRes.transaction.id;
  }

  const prevStoragePath =
    existingRow && typeof existingRow.receipt_storage_path === "string"
      ? existingRow.receipt_storage_path
      : "";
  let nextStoragePath = prevStoragePath;
  let nextFileName =
    existingRow && typeof existingRow.receipt_file_name === "string"
      ? existingRow.receipt_file_name
      : "";
  let nextMimeType =
    existingRow && typeof existingRow.receipt_mime_type === "string"
      ? existingRow.receipt_mime_type
      : "";
  let nextUploadedAt: string | null =
    existingRow && typeof existingRow.receipt_uploaded_at === "string"
      ? existingRow.receipt_uploaded_at
      : null;

  let newlyUploadedPath = "";

  if (input.receiptFile) {
    const fileCheck = validateInvoiceUploadFile({
      mimeType: input.receiptFile.mimeType,
      sizeBytes: input.receiptFile.bytes.byteLength,
    });
    if (!fileCheck.ok) {
      throw new Error(fileCheck.error);
    }
    if (!hasValidSatReceiptMagicBytes(input.receiptFile.bytes, fileCheck.mimeType)) {
      throw new Error(
        "El archivo no coincide con un PDF o imagen válida (PNG, JPG o WEBP)."
      );
    }
    const ext = extensionForInvoiceMime(fileCheck.mimeType);
    const objectPath = `sat-declarations/${userId}/${input.periodMonth}/${randomUUID()}.${ext}`;
    const { error: uploadErr } = await admin.storage
      .from(SAT_DECLARATION_RECEIPT_BUCKET)
      .upload(objectPath, input.receiptFile.bytes, {
        contentType: fileCheck.mimeType,
        upsert: false,
      });
    if (uploadErr) {
      throw new Error(
        `No se pudo guardar el comprobante de pago SAT: ${uploadErr.message}`
      );
    }
    newlyUploadedPath = objectPath;
    nextStoragePath = objectPath;
    nextFileName =
      input.receiptFile.fileName.trim().slice(0, 200) ||
      `declaracion-sat-${input.periodMonth}.${ext}`;
    nextMimeType = fileCheck.mimeType;
    nextUploadedAt = new Date().toISOString();
  } else if (input.removeReceipt) {
    nextStoragePath = "";
    nextFileName = "";
    nextMimeType = "";
    nextUploadedAt = null;
  }

  const { data: saved, error } = await admin
    .from("finance_sat_declarations")
    .upsert(
      {
        user_id: userId,
        period_month: input.periodMonth,
        invoiced_subscriptions_gtq: computed.invoicedSubscriptionsGtq,
        invoiced_developments_gtq: computed.invoicedDevelopmentsGtq,
        invoiced_other_gtq: computed.invoicedOtherGtq,
        total_invoiced_gtq: computed.totalInvoicedGtq,
        tax_rate_pct: taxRatePct,
        estimated_tax_gtq: computed.estimatedTaxGtq,
        paid_tax_gtq: paidAmount,
        status: input.status,
        sat_form_reference: (input.satFormReference ?? "").trim().slice(0, 120),
        declared_at:
          input.status === "pending" ? null : new Date().toISOString(),
        tax_tx_id: taxTxId,
        receipt_storage_path: nextStoragePath,
        receipt_file_name: nextFileName,
        receipt_mime_type: nextMimeType,
        receipt_uploaded_at: nextUploadedAt,
        notes: (input.notes ?? "").trim().slice(0, 500),
      },
      { onConflict: "user_id,period_month" }
    )
    .select("*")
    .single();

  if (error || !saved) {
    if (newlyUploadedPath) {
      await admin.storage
        .from(SAT_DECLARATION_RECEIPT_BUCKET)
        .remove([newlyUploadedPath])
        .catch(() => undefined);
    }
    throw new Error(
      `No se pudo guardar la declaración SAT: ${error?.message ?? "error"}`
    );
  }

  if (prevStoragePath && prevStoragePath !== nextStoragePath) {
    await admin.storage
      .from(SAT_DECLARATION_RECEIPT_BUCKET)
      .remove([prevStoragePath])
      .catch(() => undefined);
  }

  return {
    declaration: mapSatDeclaration(saved as Record<string, unknown>),
    taxTransaction,
  };
}

function mapSavingsGoal(row: Record<string, unknown>): FinanceSavingsGoal {
  const rawStatus = String(row.status ?? "active");
  const status: FinanceSavingsGoalStatus =
    rawStatus === "completed" || rawStatus === "paused" ? rawStatus : "active";
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    title: String(row.title ?? ""),
    target_amount: num(row.target_amount),
    current_amount: num(row.current_amount),
    currency: normalizeCurrencyCode(String(row.currency ?? "GTQ")),
    target_date: row.target_date ? String(row.target_date).slice(0, 10) : null,
    linked_account_id: row.linked_account_id ? String(row.linked_account_id) : null,
    status,
    notes: String(row.notes ?? ""),
    completed_at: row.completed_at ? String(row.completed_at) : null,
    created_at: String(row.created_at ?? ""),
    updated_at: String(row.updated_at ?? ""),
  };
}

export async function upsertFinanceCategoryBudgets(
  userId: string,
  budgets: Array<{ slug: string; monthly_budget: number | null; name?: string }>
): Promise<FinanceCategoryRow[]> {
  if (budgets.length === 0) return [];
  const admin = createAdminClient();
  const rows = budgets.map((b) => {
    const cleanSlug = b.slug.trim().toLowerCase().slice(0, 60);
    const defaultDef = DEFAULT_FINANCE_CATEGORIES.find((c) => c.slug === cleanSlug);
    const name = (b.name ?? defaultDef?.name ?? cleanSlug.replace(/_/g, " "))
      .trim()
      .slice(0, 80);
    return {
      user_id: userId,
      slug: cleanSlug,
      name,
      kind: defaultDef?.kind ?? ("expense" as const),
      monthly_budget:
        b.monthly_budget !== null && Number.isFinite(b.monthly_budget) && b.monthly_budget > 0
          ? round2(b.monthly_budget)
          : null,
      is_archived: false,
    };
  });

  const { data, error } = await admin
    .from("finance_categories")
    .upsert(rows, { onConflict: "user_id,slug" })
    .select("*");

  if (error) {
    throw new Error(`No se pudieron guardar los presupuestos: ${error.message}`);
  }
  return ((data ?? []) as Array<Record<string, unknown>>).map(mapCategory);
}

export async function listFinanceSavingsGoals(
  userId: string
): Promise<FinanceSavingsGoal[]> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("finance_savings_goals")
    .select("*")
    .eq("user_id", userId)
    .order("status", { ascending: true })
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(`No se pudieron cargar las metas de ahorro: ${error.message}`);
  }
  return ((data ?? []) as Array<Record<string, unknown>>).map(mapSavingsGoal);
}

export async function createFinanceSavingsGoal(
  userId: string,
  input: {
    title: string;
    target_amount: number;
    current_amount?: number;
    currency?: string;
    target_date?: string | null;
    linked_account_id?: string | null;
    notes?: string;
  }
): Promise<FinanceSavingsGoal> {
  const admin = createAdminClient();
  const target = round2(Math.max(0.01, input.target_amount));
  const current = round2(Math.max(0, input.current_amount ?? 0));
  const completed = current >= target;

  const { data, error } = await admin
    .from("finance_savings_goals")
    .insert({
      user_id: userId,
      title: input.title.trim().slice(0, 120),
      target_amount: target,
      current_amount: current,
      currency: normalizeCurrencyCode(input.currency ?? "GTQ"),
      target_date: input.target_date ?? null,
      linked_account_id: input.linked_account_id ?? null,
      status: completed ? "completed" : "active",
      completed_at: completed ? new Date().toISOString() : null,
      notes: (input.notes ?? "").trim().slice(0, 500),
    })
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(
      `No se pudo crear la meta de ahorro: ${error?.message ?? "error"}`
    );
  }
  return mapSavingsGoal(data as Record<string, unknown>);
}

export async function updateFinanceSavingsGoal(
  userId: string,
  goalId: string,
  patch: {
    title?: string;
    target_amount?: number;
    current_amount?: number;
    currency?: string;
    target_date?: string | null;
    linked_account_id?: string | null;
    status?: FinanceSavingsGoalStatus;
    notes?: string;
  }
): Promise<FinanceSavingsGoal> {
  const admin = createAdminClient();
  const { data: existingRow, error: findErr } = await admin
    .from("finance_savings_goals")
    .select("*")
    .eq("id", goalId)
    .eq("user_id", userId)
    .maybeSingle();

  if (findErr || !existingRow) {
    throw new Error("No se encontró la meta de ahorro.");
  }
  const existing = mapSavingsGoal(existingRow as Record<string, unknown>);

  const nextTarget =
    patch.target_amount !== undefined
      ? round2(Math.max(0.01, patch.target_amount))
      : existing.target_amount;
  const nextCurrent =
    patch.current_amount !== undefined
      ? round2(Math.max(0, patch.current_amount))
      : existing.current_amount;

  let nextStatus = patch.status ?? existing.status;
  if (patch.status === undefined && nextCurrent >= nextTarget) {
    nextStatus = "completed";
  } else if (
    patch.status === undefined &&
    existing.status === "completed" &&
    nextCurrent < nextTarget
  ) {
    nextStatus = "active";
  }

  const { data, error } = await admin
    .from("finance_savings_goals")
    .update({
      title: patch.title !== undefined ? patch.title.trim().slice(0, 120) : existing.title,
      target_amount: nextTarget,
      current_amount: nextCurrent,
      currency:
        patch.currency !== undefined
          ? normalizeCurrencyCode(patch.currency)
          : existing.currency,
      target_date:
        patch.target_date !== undefined ? patch.target_date : existing.target_date,
      linked_account_id:
        patch.linked_account_id !== undefined
          ? patch.linked_account_id
          : existing.linked_account_id,
      status: nextStatus,
      completed_at:
        nextStatus === "completed"
          ? existing.completed_at ?? new Date().toISOString()
          : null,
      notes: patch.notes !== undefined ? patch.notes.trim().slice(0, 500) : existing.notes,
    })
    .eq("id", goalId)
    .eq("user_id", userId)
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(
      `No se pudo actualizar la meta de ahorro: ${error?.message ?? "error"}`
    );
  }
  return mapSavingsGoal(data as Record<string, unknown>);
}

export async function contributeFinanceSavingsGoal(
  userId: string,
  goalId: string,
  deltaAmount: number
): Promise<FinanceSavingsGoal> {
  const admin = createAdminClient();
  const { data: existingRow, error: findErr } = await admin
    .from("finance_savings_goals")
    .select("*")
    .eq("id", goalId)
    .eq("user_id", userId)
    .maybeSingle();

  if (findErr || !existingRow) {
    throw new Error("No se encontró la meta de ahorro.");
  }
  const existing = mapSavingsGoal(existingRow as Record<string, unknown>);
  const nextAmount = round2(Math.max(0, existing.current_amount + deltaAmount));
  return updateFinanceSavingsGoal(userId, goalId, { current_amount: nextAmount });
}

export async function deleteFinanceSavingsGoal(
  userId: string,
  goalId: string
): Promise<void> {
  const admin = createAdminClient();
  const { error } = await admin
    .from("finance_savings_goals")
    .delete()
    .eq("id", goalId)
    .eq("user_id", userId);
  if (error) {
    throw new Error(`No se pudo eliminar la meta de ahorro: ${error.message}`);
  }
}

export function getDefaultFinanceCategories() {
  return DEFAULT_FINANCE_CATEGORIES;
}

function mapCoachReport(row: Record<string, unknown>): FinanceCoachReport {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    trigger_kind:
      row.trigger_kind === "scheduled" || row.trigger_kind === "income_event"
        ? row.trigger_kind
        : "manual",
    stage_code: String(row.stage_code) as StewardshipStageCode,
    execution_id: row.execution_id ? String(row.execution_id) : null,
    snapshot: row.snapshot_json as StewardshipSnapshot,
    briefing: row.briefing_json as FinanceCoachBriefing,
    created_at: String(row.created_at ?? ""),
  };
}

export async function listFinanceCoachReports(
  userId: string,
  limit = 6
): Promise<FinanceCoachReport[]> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("finance_coach_reports")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(Math.max(1, Math.min(20, limit)));

  if (error) {
    throw new Error(`No se pudo cargar el historial del Coach IA: ${error.message}`);
  }
  return ((data ?? []) as Array<Record<string, unknown>>).map(mapCoachReport);
}

export async function saveFinanceCoachReport(params: {
  userId: string;
  triggerKind: "scheduled" | "manual" | "income_event";
  snapshot: StewardshipSnapshot;
  briefing: FinanceCoachBriefing;
  executionId?: string | null;
}): Promise<FinanceCoachReport | null> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("finance_coach_reports")
    .insert({
      user_id: params.userId,
      trigger_kind: params.triggerKind,
      stage_code: params.snapshot.stage.code,
      execution_id: params.executionId ?? null,
      snapshot_json: params.snapshot,
      briefing_json: params.briefing,
    })
    .select("*")
    .single();

  if (error) {
    if (error.code === "23505") return null;
    throw new Error(`No se pudo guardar el reporte del Coach IA: ${error.message}`);
  }
  return mapCoachReport(data as Record<string, unknown>);
}
