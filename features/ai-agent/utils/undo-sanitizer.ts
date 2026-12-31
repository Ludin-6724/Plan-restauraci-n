import { z } from "zod";

const FORBIDDEN_SYSTEM_KEYS = new Set([
  "id",
  "user_id",
  "owner_id",
  "author_id",
  "created_at",
  "updated_at",
  "execution_id",
]);

const optionalString = z.string().max(2000).optional();
const nullableString = z.string().max(2000).nullable().optional();
const optionalFiniteNum = z.number().finite().optional();
const nullableFiniteNum = z.number().finite().nullable().optional();
const optionalBool = z.boolean().optional();
const nullableInt = z.number().int().nullable().optional();

export const tradeSnapshotPatchSchema = z
  .object({
    status: z.enum(["PLANNED", "OPEN", "CLOSED", "DISCARDED"]).optional(),
    entry_fill_price: nullableFiniteNum,
    contracts_opened: z.number().int().min(0).max(1000).optional(),
    contracts_recommended: z.number().int().min(0).max(1000).optional(),
    commission_usd: nullableFiniteNum,
    invalidation_underlying_price: nullableFiniteNum,
    estimated_risk_per_contract_usd: nullableFiniteNum,
    total_planned_risk_usd: nullableFiniteNum,
    partial_target_price_40: nullableFiniteNum,
    partial_target_price_50: nullableFiniteNum,
    partial_taken_at: nullableString,
    partial_contracts_closed: z.number().int().min(0).max(1000).optional(),
    partial_exit_price: nullableFiniteNum,
    stop_moved_to_breakeven: optionalBool,
    opened_at: nullableString,
    closed_at: nullableString,
    exit_price: nullableFiniteNum,
    realized_pnl_usd: nullableFiniteNum,
    close_reason: optionalString,
    discard_reason: optionalString,
    thesis_notes: optionalString,
    lesson_notes: optionalString,
    cool_off_override_warning: optionalBool,
  })
  .strict();

export const calendarEventRestorePatchSchema = z
  .object({
    title: z.string().max(200).optional(),
    starts_at: z.string().max(64).optional(),
    ends_at: z.string().max(64).optional(),
    all_day: optionalBool,
    category: z.string().max(40).optional(),
    location: z.string().max(300).optional(),
    notes: optionalString,
    status: z.string().max(32).optional(),
    reminder_minutes_before: nullableInt,
    remind_at: nullableString,
    reminder_status: z.string().max(32).optional(),
    reminded_at: nullableString,
  })
  .strict();

export const financeTxRestoreSchema = z
  .object({
    tx_type: z.string().max(40),
    amount: z.number().finite().positive(),
    currency: z.string().max(8).optional(),
    tx_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    account_id: z.string().uuid().nullable().optional(),
    counterparty_account_id: z.string().uuid().nullable().optional(),
    investment_id: z.string().uuid().nullable().optional(),
    category_slug: z.string().max(64).optional(),
    merchant: z.string().max(200).optional(),
    description: z.string().max(600).optional(),
    tags: z.array(z.string().max(40)).max(12).optional(),
    source: z.string().max(32).optional(),
  })
  .strict();

export const financeAccountRestorePatchSchema = z
  .object({
    name: z.string().max(120).optional(),
    account_type: z.string().max(32).optional(),
    institution: z.string().max(100).optional(),
    last4: z.string().max(10).optional(),
    currency: z.string().max(8).optional(),
    current_balance: optionalFiniteNum,
    available_credit: nullableFiniteNum,
    secondary_currency: z.string().max(8).nullable().optional(),
    secondary_balance: optionalFiniteNum,
    secondary_available_credit: nullableFiniteNum,
    secondary_statement_balance: nullableFiniteNum,
    secondary_minimum_payment: nullableFiniteNum,
    credit_limit: nullableFiniteNum,
    statement_balance: nullableFiniteNum,
    minimum_payment: nullableFiniteNum,
    monthly_interest_rate_pct: nullableFiniteNum,
    cut_off_day: nullableInt,
    payment_due_day: nullableInt,
    reminder_days_before: z.array(z.number().int().min(0).max(31)).max(10).optional(),
    cut_off_reminder_enabled: optionalBool,
    last_paid_cycle_key: z.string().max(16).optional(),
    last_paid_min_cycle_key: z.string().max(16).optional(),
    last_statement_captured_at: nullableString,
    notes: optionalString,
    is_default: optionalBool,
    is_active: optionalBool,
  })
  .strict();

export const financeRecurringRestorePatchSchema = z
  .object({
    kind: z.string().max(32).optional(),
    name: z.string().max(160).optional(),
    amount_mode: z.string().max(24).optional(),
    amount: nullableFiniteNum,
    currency: z.string().max(8).optional(),
    category_slug: z.string().max(64).optional(),
    frequency: z.string().max(32).optional(),
    billing_day: nullableInt,
    next_due_date: z.string().max(32).optional(),
    account_id: z.string().uuid().nullable().optional(),
    auto_log: optionalBool,
    reminder_days_before: z.array(z.number().int().min(0).max(31)).max(10).optional(),
    total_installments: nullableInt,
    paid_installments: z.number().int().min(0).max(1000).optional(),
    last_paid_date: nullableString,
    last_paid_amount: nullableFiniteNum,
    notes: optionalString,
    status: z.string().max(32).optional(),
  })
  .strict();

export const financeInvestmentRestorePatchSchema = z
  .object({
    name: z.string().max(160).optional(),
    ticker: z.string().max(24).optional(),
    asset_type: z.string().max(40).optional(),
    platform: z.string().max(100).optional(),
    currency: z.string().max(8).optional(),
    account_id: z.string().uuid().nullable().optional(),
    quantity: optionalFiniteNum,
    avg_cost_unit: optionalFiniteNum,
    invested_capital: optionalFiniteNum,
    current_value: optionalFiniteNum,
    realized_gains: optionalFiniteNum,
    dividends_received: optionalFiniteNum,
    operating_expenses: optionalFiniteNum,
    target_allocation_pct: nullableFiniteNum,
    last_valued_at: nullableString,
    notes: optionalString,
    is_active: optionalBool,
  })
  .strict();

export const financeDebtRestorePatchSchema = z
  .object({
    creditor: z.string().max(140).optional(),
    title: z.string().max(160).optional(),
    category: z.string().max(40).optional(),
    currency: z.string().max(8).optional(),
    original_amount: optionalFiniteNum,
    remaining_balance: optionalFiniteNum,
    due_date: nullableString,
    monthly_payment: nullableFiniteNum,
    reminder_days_before: z.array(z.number().int().min(0).max(31)).max(10).optional(),
    status: z.string().max(32).optional(),
    notes: optionalString,
    paid_at: nullableString,
  })
  .strict();

export const financeReceivableRestorePatchSchema = z
  .object({
    client_name: z.string().max(140).optional(),
    project_title: z.string().max(180).optional(),
    category: z.string().max(40).optional(),
    currency: z.string().max(8).optional(),
    original_amount: optionalFiniteNum,
    received_amount: optionalFiniteNum,
    remaining_amount: optionalFiniteNum,
    expected_date: nullableString,
    reminder_days_before: z.array(z.number().int().min(0).max(31)).max(10).optional(),
    status: z.string().max(32).optional(),
    notes: optionalString,
    collected_at: nullableString,
  })
  .strict();

export const responsibilityRestorePatchSchema = z
  .object({
    title: z.string().max(200).optional(),
    notes: optionalString,
    horizon: z.enum(["today", "week", "month", "season"]).optional(),
    due_date: nullableString,
    target_week_start: nullableString,
    target_month: nullableString,
    category: z.string().max(40).optional(),
    status: z.enum(["pending", "done", "archived"]).optional(),
    completed_at: nullableString,
  })
  .strict();

export type UndoPatchTable =
  | "options_trades"
  | "calendar_events"
  | "finance_accounts"
  | "finance_recurring_items"
  | "finance_investments"
  | "finance_debts"
  | "finance_receivables"
  | "journal_responsibilities";

const ALLOWED_COLUMNS_BY_TABLE: Record<UndoPatchTable, ReadonlySet<string>> = {
  options_trades: new Set(Object.keys(tradeSnapshotPatchSchema.shape)),
  calendar_events: new Set(Object.keys(calendarEventRestorePatchSchema.shape)),
  finance_accounts: new Set(Object.keys(financeAccountRestorePatchSchema.shape)),
  finance_recurring_items: new Set(Object.keys(financeRecurringRestorePatchSchema.shape)),
  finance_investments: new Set(Object.keys(financeInvestmentRestorePatchSchema.shape)),
  finance_debts: new Set(Object.keys(financeDebtRestorePatchSchema.shape)),
  finance_receivables: new Set(Object.keys(financeReceivableRestorePatchSchema.shape)),
  journal_responsibilities: new Set(Object.keys(responsibilityRestorePatchSchema.shape)),
};

/**
 * Defense-in-depth column allowlist filter for undo restore payloads.
 * Always strips identity/ownership/system keys (`id`, `user_id`, etc.) and any
 * key not explicitly allowlisted for the target table before DB write.
 */
export function sanitizeUndoPatch(
  table: UndoPatchTable,
  rawPatch: Record<string, unknown>
): Record<string, unknown> {
  const allowed = ALLOWED_COLUMNS_BY_TABLE[table];
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(rawPatch)) {
    if (FORBIDDEN_SYSTEM_KEYS.has(key)) continue;
    if (!allowed.has(key)) continue;
    if (value === undefined) continue;
    clean[key] = value;
  }
  return clean;
}
