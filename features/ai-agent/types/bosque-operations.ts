import { z } from "zod";
import {
  AGENT_CONFIDENCE_LEVELS,
  AGENT_DRAFT_STATES,
  createAgentResponseSchema,
  type AgentEnvelope,
} from "./envelope";

export const BOSQUE_OPERATION_TYPES = [
  "TRADE_CREATE",
  "TRADE_HEALTH_CHECK",
  "TRADE_REMINDER",
  "TRADE_UPDATE",
  "ROUTINE_LOG",
  "EXERCISE_LOG",
  "WORK_SESSION",
  "JOURNAL_NOTE",
  "PANIC_LOG",
  "BOOK_NOTE",
  "CALENDAR_EVENT",
  "WORD_CAPTURE",
  "TRUTH_LOG",
  "PARTNER_ACTION",
  "PUSH_PREFS_UPDATE",
  "MEMORY_SAVE",
  "FINANCE_TX",
  "FINANCE_ACCOUNT",
  "FINANCE_RECURRING",
  "FINANCE_INVESTMENT",
  "FINANCE_DEBT",
  "FINANCE_RECEIVABLE",
  "RESPONSIBILITY_ITEM",
] as const;
export type BosqueOperationType = (typeof BOSQUE_OPERATION_TYPES)[number];

export const BOSQUE_OPERATION_LABELS: Record<BosqueOperationType, string> = {
  TRADE_CREATE: "Nuevo trade",
  TRADE_HEALTH_CHECK: "Revisión trade",
  TRADE_REMINDER: "Recordatorio",
  TRADE_UPDATE: "Actualizar trade",
  ROUTINE_LOG: "Rutina",
  EXERCISE_LOG: "Ejercicio",
  WORK_SESSION: "Software",
  JOURNAL_NOTE: "Diario",
  PANIC_LOG: "Ansiedad",
  BOOK_NOTE: "Lectura",
  CALENDAR_EVENT: "Calendario",
  WORD_CAPTURE: "Palabra",
  TRUTH_LOG: "Verdades",
  PARTNER_ACTION: "Acompañar",
  PUSH_PREFS_UPDATE: "Notificaciones",
  MEMORY_SAVE: "Memoria",
  FINANCE_TX: "Movimiento",
  FINANCE_ACCOUNT: "Tarjeta / Cuenta",
  FINANCE_RECURRING: "Gasto recurrente",
  FINANCE_INVESTMENT: "Inversión",
  FINANCE_DEBT: "Deuda general",
  FINANCE_RECEIVABLE: "Por cobrar",
  RESPONSIBILITY_ITEM: "Por hacer",
};

export const TRADE_REMINDER_SUB_ACTIONS = [
  "CREATE",
  "CANCEL",
  "RESCHEDULE",
] as const;
export type TradeReminderSubAction = (typeof TRADE_REMINDER_SUB_ACTIONS)[number];

export const TRADE_UPDATE_SUB_ACTIONS = [
  "CONFIRM_FILL",
  "TAKE_PARTIAL",
  "CLOSE",
  "DISCARD_PLANNED",
  "UPDATE_PLANNED",
] as const;
export type TradeUpdateSubAction = (typeof TRADE_UPDATE_SUB_ACTIONS)[number];

export const ROUTINE_SUB_ACTIONS = ["SET_STATUS", "ADD_CUSTOM_HABIT"] as const;
export type RoutineSubAction = (typeof ROUTINE_SUB_ACTIONS)[number];

export const ROUTINE_STATUSES = ["done", "partial", "skipped", "pending"] as const;
export type AgentRoutineStatus = (typeof ROUTINE_STATUSES)[number];

export const ROUTINE_BLOCKS = ["manana", "proposito", "tarde", "noche"] as const;
export type AgentRoutineBlock = (typeof ROUTINE_BLOCKS)[number];

export const WORK_SUB_ACTIONS = ["LOG_SESSION", "SET_WEEKLY_GOAL"] as const;
export type WorkSubAction = (typeof WORK_SUB_ACTIONS)[number];

export const BOOK_NOTE_SUB_ACTIONS = ["ADD_NOTE", "LOG_PROGRESS", "CREATE_BOOK"] as const;
export type BookNoteSubAction = (typeof BOOK_NOTE_SUB_ACTIONS)[number];

export const CALENDAR_RECURRENCE_FREQS = [
  "NONE",
  "DAILY",
  "WEEKLY",
  "WEEKDAYS",
  "MONTHLY",
] as const;
export type CalendarRecurrenceFreq = (typeof CALENDAR_RECURRENCE_FREQS)[number];

export const WORD_CAPTURE_SUB_ACTIONS = ["CREATE_SERMON_IDEA", "LOG_SCRIPTURE"] as const;
export type WordCaptureSubAction = (typeof WORD_CAPTURE_SUB_ACTIONS)[number];

export const TRUTH_LOG_SUB_ACTIONS = ["LOG_SESSION", "ADD_TRUTH"] as const;
export type TruthLogSubAction = (typeof TRUTH_LOG_SUB_ACTIONS)[number];

export const TRUTH_SLOTS = ["morning", "mid", "night"] as const;
export type TruthSlot = (typeof TRUTH_SLOTS)[number];

export const TRUTH_BLOCKS = ["A", "B", "C", "D"] as const;
export type AgentTruthBlock = (typeof TRUTH_BLOCKS)[number];

export const PARTNER_ACTION_SUB_ACTIONS = [
  "SEND_CHEER",
  "SEND_NUDGE",
  "VERIFY_PILLAR",
] as const;
export type PartnerActionSubAction = (typeof PARTNER_ACTION_SUB_ACTIONS)[number];

export const MEMORY_FACT_CATEGORIES = [
  "person",
  "preference",
  "goal",
  "routine",
  "business",
  "general",
] as const;
export type MemoryFactCategory = (typeof MEMORY_FACT_CATEGORIES)[number];

export const MEMORY_SAVE_SUB_ACTIONS = ["SAVE", "DELETE"] as const;
export type MemorySaveSubAction = (typeof MEMORY_SAVE_SUB_ACTIONS)[number];

export const CALENDAR_EVENT_SUB_ACTIONS = [
  "CREATE",
  "RESCHEDULE",
  "UPDATE",
  "CANCEL",
  "COMPLETE",
] as const;
export type CalendarEventSubAction = (typeof CALENDAR_EVENT_SUB_ACTIONS)[number];

export const CALENDAR_AGENT_CATEGORIES = [
  "empresa",
  "personal",
  "salud",
  "espiritual",
  "finanzas",
  "enfoque",
] as const;
export type CalendarAgentCategory = (typeof CALENDAR_AGENT_CATEGORIES)[number];

export const RESPONSIBILITY_SUB_ACTIONS = [
  "CREATE",
  "COMPLETE",
  "UPDATE",
  "DELETE",
] as const;
export type ResponsibilitySubAction = (typeof RESPONSIBILITY_SUB_ACTIONS)[number];

export const RESPONSIBILITY_AGENT_HORIZONS = [
  "today",
  "week",
  "month",
  "season",
] as const;
export type ResponsibilityAgentHorizon =
  (typeof RESPONSIBILITY_AGENT_HORIZONS)[number];

export const TRADE_OPTION_TYPES = ["CALL", "PUT"] as const;
export type TradeOptionType = (typeof TRADE_OPTION_TYPES)[number];

export const TRADE_STRATEGY_TYPES = [
  "LONG_CALL",
  "LONG_PUT",
  "BULL_CALL_SPREAD",
  "BEAR_PUT_SPREAD",
] as const;
export type AgentTradeStrategyType = (typeof TRADE_STRATEGY_TYPES)[number];

export const TRADE_HORIZONS = ["INTRADAY", "SHORT", "SWING"] as const;
export type AgentTradeHorizon = (typeof TRADE_HORIZONS)[number];

export const FINANCE_TX_SUB_ACTIONS = ["CREATE", "UPDATE", "DELETE"] as const;
export type FinanceTxSubAction = (typeof FINANCE_TX_SUB_ACTIONS)[number];

export const FINANCE_TX_AGENT_TYPES = [
  "expense",
  "income",
  "transfer",
  "card_payment",
  "debt_payment",
  "balance_adjustment",
  "investment_buy",
  "investment_sell",
  "investment_yield",
  "investment_loss",
  "investment_expense",
] as const;
export type FinanceTxAgentType = (typeof FINANCE_TX_AGENT_TYPES)[number];

export const FINANCE_ACCOUNT_SUB_ACTIONS = [
  "CREATE",
  "UPDATE",
  "SET_BALANCE",
  "RECONCILE_BALANCE",
  "MARK_CARD_PAID",
] as const;
export type FinanceAccountSubAction = (typeof FINANCE_ACCOUNT_SUB_ACTIONS)[number];

export const FINANCE_CARD_PAYMENT_TIERS = ["full", "minimum", "custom"] as const;
export type FinanceCardPaymentTier = (typeof FINANCE_CARD_PAYMENT_TIERS)[number];

export const FINANCE_ACCOUNT_AGENT_TYPES = [
  "checking",
  "savings",
  "cash",
  "credit_card",
  "investment",
  "loan",
] as const;
export type FinanceAccountAgentType = (typeof FINANCE_ACCOUNT_AGENT_TYPES)[number];

export const FINANCE_RECURRING_SUB_ACTIONS = [
  "CREATE",
  "UPDATE",
  "PAUSE",
  "CANCEL",
  "MARK_PAID",
] as const;
export type FinanceRecurringSubAction = (typeof FINANCE_RECURRING_SUB_ACTIONS)[number];

export const FINANCE_RECURRING_AGENT_KINDS = [
  "subscription",
  "bill",
  "installment",
  "income",
] as const;
export type FinanceRecurringAgentKind = (typeof FINANCE_RECURRING_AGENT_KINDS)[number];

export const FINANCE_RECURRING_AGENT_AMOUNT_MODES = ["fixed", "variable"] as const;
export type FinanceRecurringAgentAmountMode =
  (typeof FINANCE_RECURRING_AGENT_AMOUNT_MODES)[number];

export const FINANCE_RECURRING_AGENT_FREQS = [
  "weekly",
  "biweekly",
  "monthly",
  "quarterly",
  "yearly",
] as const;
export type FinanceRecurringAgentFreq = (typeof FINANCE_RECURRING_AGENT_FREQS)[number];

export const FINANCE_INVESTMENT_SUB_ACTIONS = [
  "CREATE",
  "UPDATE_VALUE",
  "CONTRIBUTE",
  "WITHDRAW",
  "RECORD_YIELD",
  "RECORD_LOSS",
  "RECORD_EXPENSE",
] as const;
export type FinanceInvestmentSubAction = (typeof FINANCE_INVESTMENT_SUB_ACTIONS)[number];

export const FINANCE_INVESTMENT_AGENT_ASSET_TYPES = [
  "stock",
  "etf",
  "crypto",
  "fixed_income",
  "real_estate",
  "business",
  "equipment",
  "fund",
  "other",
] as const;
export type FinanceInvestmentAgentAssetType =
  (typeof FINANCE_INVESTMENT_AGENT_ASSET_TYPES)[number];

export const FINANCE_DEBT_SUB_ACTIONS = [
  "CREATE",
  "PAY",
  "UPDATE",
  "MARK_PAID",
  "DELETE",
] as const;
export type FinanceDebtSubAction = (typeof FINANCE_DEBT_SUB_ACTIONS)[number];

export const FINANCE_DEBT_AGENT_CATEGORIES = [
  "person",
  "loan",
  "service_bill",
  "tax",
  "business",
  "other",
] as const;
export type FinanceDebtAgentCategory =
  (typeof FINANCE_DEBT_AGENT_CATEGORIES)[number];

export const FINANCE_RECEIVABLE_SUB_ACTIONS = [
  "CREATE",
  "COLLECT",
  "UPDATE",
  "DELETE",
] as const;
export type FinanceReceivableSubAction =
  (typeof FINANCE_RECEIVABLE_SUB_ACTIONS)[number];

export const tradeCreateDataSchema = z.object({
  symbol: z.string().nullable().optional().default(null),
  strategy_type: z.enum(TRADE_STRATEGY_TYPES).nullable().optional().default(null),
  option_type: z.enum(TRADE_OPTION_TYPES).nullable().optional().default(null),
  strike: z.number().positive().nullable().optional().default(null),
  short_strike: z.number().positive().nullable().optional().default(null),
  expiration_date: z.string().nullable().optional().default(null),
  contracts: z.number().int().positive().nullable().optional().default(null),
  entry_fill_price: z.number().positive().nullable().optional().default(null),
  limit_price: z.number().positive().nullable().optional().default(null),
  target_exit_price: z.number().positive().nullable().optional().default(null),
  current_option_price: z.number().nonnegative().nullable().optional().default(null),
  underlying_price: z.number().positive().nullable().optional().default(null),
  invalidation_underlying_price: z.number().positive().nullable().optional().default(null),
  commission_usd: z.number().nonnegative().nullable().optional().default(null),
  horizon: z.enum(TRADE_HORIZONS).nullable().optional().default(null),
  is_paper_trade: z.boolean().nullable().optional().default(false),
  thesis_notes: z.string().nullable().optional().default(null),
  custom_reminder_iso: z.string().nullable().optional().default(null),
  custom_reminder_title: z.string().nullable().optional().default(null),
});

export const tradeHealthDataSchema = z.object({
  trade_ref: z.string().nullable().optional().default(null),
  current_option_price: z.number().nonnegative().nullable().optional().default(null),
  current_underlying_price: z.number().positive().nullable().optional().default(null),
  user_note: z.string().nullable().optional().default(null),
});

export const tradeReminderDataSchema = z.object({
  sub_action: z.enum(TRADE_REMINDER_SUB_ACTIONS).optional().default("CREATE"),
  trade_ref: z.string().nullable().optional().default(null),
  alert_ref: z.string().nullable().optional().default(null),
  local_date: z.string().nullable().optional().default(null),
  local_time: z.string().nullable().optional().default(null),
  scheduled_for_iso: z.string().nullable().optional().default(null),
  title: z.string().nullable().optional().default(null),
  body: z.string().nullable().optional().default(null),
});

export const tradeUpdateDataSchema = z.object({
  trade_ref: z.string().nullable().optional().default(null),
  sub_action: z.enum(TRADE_UPDATE_SUB_ACTIONS),
  entry_fill_price: z.number().positive().nullable().optional().default(null),
  contracts_opened: z.number().int().positive().nullable().optional().default(null),
  commission_usd: z.number().nonnegative().nullable().optional().default(null),
  invalidation_underlying_price: z.number().positive().nullable().optional().default(null),
  partial_contracts_closed: z.number().int().positive().nullable().optional().default(null),
  partial_exit_price: z.number().nonnegative().nullable().optional().default(null),
  stop_moved_to_breakeven: z.boolean().nullable().optional().default(true),
  exit_price: z.number().nonnegative().nullable().optional().default(null),
  realized_pnl_usd: z.number().finite().nullable().optional().default(null),
  close_reason: z.string().nullable().optional().default(null),
  discard_reason: z.string().nullable().optional().default(null),
  thesis_notes: z.string().nullable().optional().default(null),
  lesson_notes: z.string().nullable().optional().default(null),
});

export const routineDataSchema = z.object({
  sub_action: z.enum(ROUTINE_SUB_ACTIONS).optional().default("SET_STATUS"),
  item_ref: z.string().nullable().optional().default(null),
  status: z.enum(ROUTINE_STATUSES).nullable().optional().default("done"),
  notes: z.string().nullable().optional().default(null),
  new_habit_label: z.string().nullable().optional().default(null),
  new_habit_block: z.enum(ROUTINE_BLOCKS).nullable().optional().default(null),
  new_habit_description: z.string().nullable().optional().default(null),
});

export const EXERCISE_SUB_ACTIONS = [
  "LOG_SESSION",
  "LOG_BODY_METRIC",
  "SET_RACE_GOAL",
] as const;
export type ExerciseSubAction = (typeof EXERCISE_SUB_ACTIONS)[number];

export const EXERCISE_DISCIPLINES = [
  "calisthenics",
  "mtb",
  "mobility",
  "walk",
  "other",
] as const;

export const EXERCISE_WEIGHT_UNITS = ["kg", "lb"] as const;

export const exerciseDataSchema = z.object({
  sub_action: z.enum(EXERCISE_SUB_ACTIONS).optional().default("LOG_SESSION"),
  minutes: z.number().int().positive().max(600).nullable().optional().default(null),
  circuit_done: z.boolean().nullable().optional().default(false),
  walk_only: z.boolean().nullable().optional().default(false),
  rpe: z.number().int().min(1).max(10).nullable().optional().default(6),
  notes: z.string().nullable().optional().default(null),
  discipline: z.enum(EXERCISE_DISCIPLINES).nullable().optional().default(null),
  session_title: z.string().nullable().optional().default(null),
  distance_km: z.number().nonnegative().max(500).nullable().optional().default(null),
  elevation_m: z.number().nonnegative().max(20000).nullable().optional().default(null),
  avg_hr_bpm: z.number().int().min(30).max(240).nullable().optional().default(null),
  avg_speed_kmh: z.number().nonnegative().max(120).nullable().optional().default(null),
  calories: z.number().int().nonnegative().max(15000).nullable().optional().default(null),
  mtb_location: z.string().nullable().optional().default(null),
  weight_value: z.number().positive().max(660).nullable().optional().default(null),
  weight_unit: z.enum(EXERCISE_WEIGHT_UNITS).nullable().optional().default(null),
  race_title: z.string().nullable().optional().default(null),
  race_date: z.string().nullable().optional().default(null),
  race_location: z.string().nullable().optional().default(null),
});

export const workSessionDataSchema = z.object({
  sub_action: z.enum(WORK_SUB_ACTIONS).optional().default("LOG_SESSION"),
  minutes: z.number().int().positive().max(960).nullable().optional().default(null),
  deliverable: z.string().nullable().optional().default(null),
  notes: z.string().nullable().optional().default(null),
  weekly_done: z.boolean().nullable().optional().default(false),
});

export const journalDataSchema = z.object({
  gracias: z.string().nullable().optional().default(null),
  verdad: z.string().nullable().optional().default(null),
  manana_hare: z.string().nullable().optional().default(null),
  weekly_notes: z.string().nullable().optional().default(null),
});

export const responsibilityDataSchema = z.object({
  sub_action: z.enum(RESPONSIBILITY_SUB_ACTIONS).optional().default("CREATE"),
  responsibility_ref: z.string().nullable().optional().default(null),
  title: z.string().nullable().optional().default(null),
  horizon: z.enum(RESPONSIBILITY_AGENT_HORIZONS).nullable().optional().default(null),
  due_date: z.string().nullable().optional().default(null),
  category: z.enum(CALENDAR_AGENT_CATEGORIES).nullable().optional().default(null),
  notes: z.string().nullable().optional().default(null),
});

export const panicLogDataSchema = z.object({
  intensity_before: z.number().int().min(1).max(10).nullable().optional().default(null),
  intensity_after: z.number().int().min(1).max(10).nullable().optional().default(null),
  trigger: z.string().nullable().optional().default(null),
  helped: z.string().nullable().optional().default(null),
  notes: z.string().nullable().optional().default(null),
  protocol_completed: z.boolean().nullable().optional().default(false),
});

export const bookNoteDataSchema = z.object({
  sub_action: z.enum(BOOK_NOTE_SUB_ACTIONS).optional().default("ADD_NOTE"),
  book_ref: z.string().nullable().optional().default(null),
  book_title: z.string().nullable().optional().default(null),
  book_author: z.string().nullable().optional().default(null),
  content: z.string().nullable().optional().default(null),
  progress_label: z.string().nullable().optional().default(null),
  filter_keep: z.boolean().nullable().optional().default(null),
});

export const calendarEventDataSchema = z.object({
  sub_action: z.enum(CALENDAR_EVENT_SUB_ACTIONS).optional().default("CREATE"),
  event_ref: z.string().nullable().optional().default(null),
  title: z.string().nullable().optional().default(null),
  local_date: z.string().nullable().optional().default(null),
  local_time: z.string().nullable().optional().default(null),
  starts_at_iso: z.string().nullable().optional().default(null),
  ends_at_iso: z.string().nullable().optional().default(null),
  duration_minutes: z.number().int().min(5).max(1440).nullable().optional().default(null),
  all_day: z.boolean().nullable().optional().default(false),
  is_reminder: z.boolean().nullable().optional().default(false),
  category: z.enum(CALENDAR_AGENT_CATEGORIES).nullable().optional().default(null),
  location: z.string().nullable().optional().default(null),
  notes: z.string().nullable().optional().default(null),
  reminder_minutes_before: z.number().int().min(0).max(10080).nullable().optional().default(null),
  reminder_disabled: z.boolean().nullable().optional().default(false),
  recurrence_freq: z.enum(CALENDAR_RECURRENCE_FREQS).nullable().optional().default(null),
  recurrence_count: z.number().int().min(2).max(26).nullable().optional().default(null),
});

export const wordCaptureDataSchema = z.object({
  sub_action: z.enum(WORD_CAPTURE_SUB_ACTIONS).optional().default("CREATE_SERMON_IDEA"),
  title: z.string().nullable().optional().default(null),
  book_key: z.string().nullable().optional().default(null),
  chapter: z.number().int().min(1).max(150).nullable().optional().default(null),
  verse_start: z.number().int().min(1).max(200).nullable().optional().default(null),
  verse_end: z.number().int().min(1).max(200).nullable().optional().default(null),
  passage_ref: z.string().nullable().optional().default(null),
  content: z.string().nullable().optional().default(null),
});

export const truthLogDataSchema = z.object({
  sub_action: z.enum(TRUTH_LOG_SUB_ACTIONS).optional().default("LOG_SESSION"),
  slot: z.enum(TRUTH_SLOTS).nullable().optional().default(null),
  truth_text: z.string().nullable().optional().default(null),
  block: z.enum(TRUTH_BLOCKS).nullable().optional().default(null),
});

export const partnerActionDataSchema = z.object({
  sub_action: z.enum(PARTNER_ACTION_SUB_ACTIONS).optional().default("SEND_CHEER"),
  partner_ref: z.string().nullable().optional().default(null),
  item_key: z.string().nullable().optional().default(null),
  body: z.string().nullable().optional().default(null),
  emoji: z.string().nullable().optional().default(null),
});

export const pushPrefsDataSchema = z.object({
  morning_enabled: z.boolean().nullable().optional().default(null),
  morning_time: z.string().nullable().optional().default(null),
  night_enabled: z.boolean().nullable().optional().default(null),
  night_time: z.string().nullable().optional().default(null),
  partner_rescue_enabled: z.boolean().nullable().optional().default(null),
  partner_rescue_time: z.string().nullable().optional().default(null),
});

export const memorySaveDataSchema = z.object({
  sub_action: z.enum(MEMORY_SAVE_SUB_ACTIONS).optional().default("SAVE"),
  category: z.enum(MEMORY_FACT_CATEGORIES).nullable().optional().default("general"),
  fact_key: z.string().nullable().optional().default(null),
  content: z.string().nullable().optional().default(null),
});

const coerceNullableNumber = z.preprocess((v) => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}, z.number().finite().nullable().optional().default(null));

const coerceNullablePositive = z.preprocess((v) => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}, z.number().positive().nullable().optional().default(null));

const coerceNullableNonNegative = z.preprocess((v) => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
}, z.number().nonnegative().nullable().optional().default(null));

const coerceNullableDayOfMonth = z.preprocess((v) => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n) || n < 1 || n > 31) return null;
  return Math.round(n);
}, z.number().int().min(1).max(31).nullable().optional().default(null));

const coerceNullableIntRange = (min: number, max: number) =>
  z.preprocess((v) => {
    if (v === null || v === undefined || v === "") return null;
    const n = typeof v === "number" ? v : Number(v);
    if (!Number.isFinite(n) || n < min || n > max) return null;
    return Math.round(n);
  }, z.number().int().min(min).max(max).nullable().optional().default(null));

const coerceNullableReminderDays = z.preprocess((v) => {
  if (!Array.isArray(v)) return null;
  const clean = v
    .map((x) => (typeof x === "number" ? x : Number(x)))
    .filter((n) => Number.isFinite(n) && n >= 0 && n <= 30)
    .map((n) => Math.round(n));
  return clean.length > 0 ? clean : null;
}, z.array(z.number().int().min(0).max(30)).nullable().optional().default(null));

const coerceStringArray = z.preprocess((v) => {
  if (!Array.isArray(v)) return [];
  return v.filter((x): x is string => typeof x === "string");
}, z.array(z.string()).optional().default([]));

const coerceAccountType = z.preprocess((v) => {
  if (typeof v !== "string") return null;
  const norm = v
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (!norm) return null;
  if ((FINANCE_ACCOUNT_AGENT_TYPES as readonly string[]).includes(norm)) return norm;
  if (norm.includes("ahorro") || norm === "saving") return "savings";
  if (
    norm.includes("monetar") ||
    norm.includes("cheque") ||
    norm.includes("debit") ||
    norm.includes("corriente") ||
    norm === "bank" ||
    norm === "banco"
  ) {
    return "checking";
  }
  if (norm.includes("efectivo") || norm.includes("billetera")) return "cash";
  if (norm.includes("tarjeta") || norm.includes("credit")) return "credit_card";
  if (norm.includes("invers")) return "investment";
  if (norm.includes("prestamo") || norm.includes("deuda")) return "loan";
  return null;
}, z.enum(FINANCE_ACCOUNT_AGENT_TYPES).nullable().optional().default(null));

const coercePaymentTier = z.preprocess((v) => {
  if (typeof v !== "string") return null;
  const norm = v
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (!norm) return null;
  if (norm === "full" || norm === "contado" || norm === "total") return "full";
  if (norm === "minimum" || norm === "minimo" || norm === "min") return "minimum";
  if (norm === "custom" || norm === "parcial" || norm === "abono") return "custom";
  return null;
}, z.enum(FINANCE_CARD_PAYMENT_TIERS).nullable().optional().default(null));

const coerceInvoiceSource = z.preprocess((v) => {
  if (typeof v !== "string") return undefined;
  const norm = v
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (!norm) return undefined;
  if (norm.includes("suscrip") || norm.includes("membres") || norm === "subscription") {
    return "subscription";
  }
  if (
    norm.includes("desarroll") ||
    norm.includes("software") ||
    norm.includes("proyect") ||
    norm.includes("servic") ||
    norm === "development"
  ) {
    return "development";
  }
  if (norm === "other" || norm === "otro") return "other";
  return undefined;
}, z.enum(["subscription", "development", "other"]).nullable().optional());

export const financeTxDataSchema = z.object({
  sub_action: z.enum(FINANCE_TX_SUB_ACTIONS).optional().default("CREATE"),
  tx_ref: z.string().nullable().optional().default(null),
  tx_type: z.enum(FINANCE_TX_AGENT_TYPES).nullable().optional().default("expense"),
  amount: coerceNullablePositive,
  currency: z.string().nullable().optional().default(null),
  category_slug: z.string().nullable().optional().default(null),
  merchant: z.string().nullable().optional().default(null),
  description: z.string().nullable().optional().default(null),
  account_ref: z.string().nullable().optional().default(null),
  counterparty_account_ref: z.string().nullable().optional().default(null),
  investment_ref: z.string().nullable().optional().default(null),
  skip_account_balance: z.boolean().nullable().optional().default(false),
  is_invoiced: z.boolean().nullable().optional(),
  invoice_source: coerceInvoiceSource,
  invoice_reference: z.string().nullable().optional(),
});

const coerceOptionalNullablePositive = z.preprocess((v) => {
  if (v === undefined) return undefined;
  if (v === null || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/,/g, ""));
  if (!Number.isFinite(n) || n <= 0) return null;
  return n;
}, z.number().positive().nullable().optional());

export const financeAccountDataSchema = z.object({
  sub_action: z.enum(FINANCE_ACCOUNT_SUB_ACTIONS).optional().default("CREATE"),
  account_ref: z.string().nullable().optional().default(null),
  name: z.string().nullable().optional().default(null),
  account_type: coerceAccountType,
  institution: z.string().nullable().optional().default(null),
  last4: z.string().nullable().optional().default(null),
  currency: z.string().nullable().optional().default(null),
  current_balance: coerceNullableNumber,
  credit_limit: coerceNullableNonNegative,
  available_credit: coerceNullableNumber,
  statement_balance: coerceNullableNonNegative,
  minimum_payment: coerceNullableNonNegative,
  secondary_currency: z.string().nullable().optional().default(null),
  secondary_balance: coerceNullableNonNegative,
  secondary_available_credit: coerceNullableNumber,
  secondary_statement_balance: coerceNullableNonNegative,
  secondary_minimum_payment: coerceNullableNonNegative,
  cut_off_day: coerceNullableDayOfMonth,
  payment_due_day: coerceNullableDayOfMonth,
  reminder_days_before: coerceNullableReminderDays,
  cut_off_reminder_enabled: z.boolean().nullable().optional().default(null),
  payment_tier: coercePaymentTier,
  paid_amount: coerceNullablePositive,
  secondary_paid_amount: coerceNullablePositive,
  fx_rate: coerceOptionalNullablePositive,
  secondary_source_amount: coerceOptionalNullablePositive,
  from_account_ref: z.string().nullable().optional().default(null),
  notes: z.string().nullable().optional().default(null),
});
export type FinanceAccountData = z.infer<typeof financeAccountDataSchema>;

const coerceRecurringAmountMode = z.preprocess((v) => {
  if (typeof v !== "string") return null;
  const norm = v
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (!norm) return null;
  if (norm === "variable" || norm.includes("variab") || norm.includes("recordator") || norm.includes("estimad")) {
    return "variable";
  }
  if (norm === "fixed" || norm.includes("fij")) return "fixed";
  return null;
}, z.enum(FINANCE_RECURRING_AGENT_AMOUNT_MODES).nullable().optional().default(null));

export const financeRecurringDataSchema = z.object({
  sub_action: z.enum(FINANCE_RECURRING_SUB_ACTIONS).optional().default("CREATE"),
  recurring_ref: z.string().nullable().optional().default(null),
  kind: z.enum(FINANCE_RECURRING_AGENT_KINDS).nullable().optional().default("subscription"),
  amount_mode: coerceRecurringAmountMode,
  name: z.string().nullable().optional().default(null),
  amount: coerceNullablePositive,
  currency: z.string().nullable().optional().default(null),
  category_slug: z.string().nullable().optional().default(null),
  account_ref: z.string().nullable().optional().default(null),
  skip_account_balance: z.boolean().nullable().optional().default(false),
  frequency: z.enum(FINANCE_RECURRING_AGENT_FREQS).nullable().optional().default("monthly"),
  billing_day: coerceNullableDayOfMonth,
  next_due_date: z.string().nullable().optional().default(null),
  total_installments: coerceNullableIntRange(1, 360),
  paid_installments: coerceNullableIntRange(0, 360),
  auto_log: z.boolean().nullable().optional().default(null),
  notes: z.string().nullable().optional().default(null),
});

export const financeInvestmentDataSchema = z.object({
  sub_action: z.enum(FINANCE_INVESTMENT_SUB_ACTIONS).optional().default("CREATE"),
  investment_ref: z.string().nullable().optional().default(null),
  name: z.string().nullable().optional().default(null),
  ticker: z.string().nullable().optional().default(null),
  asset_type: z.enum(FINANCE_INVESTMENT_AGENT_ASSET_TYPES).nullable().optional().default(null),
  platform: z.string().nullable().optional().default(null),
  currency: z.string().nullable().optional().default(null),
  amount: coerceNullableNonNegative,
  quantity: coerceNullableNonNegative,
  unit_price: coerceNullableNonNegative,
  account_ref: z.string().nullable().optional().default(null),
  skip_account_balance: z.boolean().nullable().optional().default(false),
  is_dividend: z.boolean().nullable().optional().default(false),
  notes: z.string().nullable().optional().default(null),
});

export const financeDebtDataSchema = z.object({
  sub_action: z.enum(FINANCE_DEBT_SUB_ACTIONS).optional().default("CREATE"),
  debt_ref: z.string().nullable().optional().default(null),
  creditor: z.string().nullable().optional().default(null),
  title: z.string().nullable().optional().default(null),
  category: z.enum(FINANCE_DEBT_AGENT_CATEGORIES).nullable().optional().default(null),
  amount: coerceNullableNonNegative,
  currency: z.string().nullable().optional().default(null),
  due_date: z.string().nullable().optional().default(null),
  from_account_ref: z.string().nullable().optional().default(null),
  notes: z.string().nullable().optional().default(null),
});

export const financeReceivableDataSchema = z.object({
  sub_action: z.enum(FINANCE_RECEIVABLE_SUB_ACTIONS).optional().default("CREATE"),
  receivable_ref: z.string().nullable().optional().default(null),
  client_name: z.string().nullable().optional().default(null),
  project_title: z.string().nullable().optional().default(null),
  amount: coerceNullableNonNegative,
  currency: z.string().nullable().optional().default(null),
  expected_date: z.string().nullable().optional().default(null),
  to_account_ref: z.string().nullable().optional().default(null),
  notes: z.string().nullable().optional().default(null),
  is_invoiced: z.boolean().nullable().optional(),
  invoice_source: coerceInvoiceSource,
});

export const bosqueOperationSchema = z
  .object({
    state: z.enum(AGENT_DRAFT_STATES).optional().default("READY"),
    missing_fields: coerceStringArray,
    follow_up_question: z.string().nullable().optional().default(null),
    operation_type: z.enum(BOSQUE_OPERATION_TYPES),
    confidence: z
      .enum(AGENT_CONFIDENCE_LEVELS)
      .nullable()
      .optional()
      .transform((v) => v ?? "MEDIUM"),
    human_summary: z.string().min(1),
    date: z
      .string()
      .nullable()
      .optional()
      .transform((v) =>
        v && /^\d{4}-\d{2}-\d{2}$/.test(v.trim()) ? v.trim() : ""
      ),
    warnings: coerceStringArray,
    trade_create_data: tradeCreateDataSchema.nullable().optional().default(null),
    trade_health_data: tradeHealthDataSchema.nullable().optional().default(null),
    trade_reminder_data: tradeReminderDataSchema.nullable().optional().default(null),
    trade_update_data: tradeUpdateDataSchema.nullable().optional().default(null),
    routine_data: routineDataSchema.nullable().optional().default(null),
    exercise_data: exerciseDataSchema.nullable().optional().default(null),
    work_session_data: workSessionDataSchema.nullable().optional().default(null),
    journal_data: journalDataSchema.nullable().optional().default(null),
    panic_log_data: panicLogDataSchema.nullable().optional().default(null),
    book_note_data: bookNoteDataSchema.nullable().optional().default(null),
    calendar_event_data: calendarEventDataSchema.nullable().optional().default(null),
    word_capture_data: wordCaptureDataSchema.nullable().optional().default(null),
    truth_log_data: truthLogDataSchema.nullable().optional().default(null),
    partner_action_data: partnerActionDataSchema.nullable().optional().default(null),
    push_prefs_data: pushPrefsDataSchema.nullable().optional().default(null),
    memory_save_data: memorySaveDataSchema.nullable().optional().default(null),
    finance_tx_data: financeTxDataSchema.nullable().optional().default(null),
    finance_account_data: financeAccountDataSchema.nullable().optional().default(null),
    finance_recurring_data: financeRecurringDataSchema.nullable().optional().default(null),
    finance_investment_data: financeInvestmentDataSchema.nullable().optional().default(null),
    finance_debt_data: financeDebtDataSchema.nullable().optional().default(null),
    finance_receivable_data: financeReceivableDataSchema.nullable().optional().default(null),
    responsibility_data: responsibilityDataSchema.nullable().optional().default(null),
  })
  .superRefine((op, ctx) => {
    const requiredFieldByType: Record<BosqueOperationType, keyof typeof op> = {
      TRADE_CREATE: "trade_create_data",
      TRADE_HEALTH_CHECK: "trade_health_data",
      TRADE_REMINDER: "trade_reminder_data",
      TRADE_UPDATE: "trade_update_data",
      ROUTINE_LOG: "routine_data",
      EXERCISE_LOG: "exercise_data",
      WORK_SESSION: "work_session_data",
      JOURNAL_NOTE: "journal_data",
      PANIC_LOG: "panic_log_data",
      BOOK_NOTE: "book_note_data",
      CALENDAR_EVENT: "calendar_event_data",
      WORD_CAPTURE: "word_capture_data",
      TRUTH_LOG: "truth_log_data",
      PARTNER_ACTION: "partner_action_data",
      PUSH_PREFS_UPDATE: "push_prefs_data",
      MEMORY_SAVE: "memory_save_data",
      FINANCE_TX: "finance_tx_data",
      FINANCE_ACCOUNT: "finance_account_data",
      FINANCE_RECURRING: "finance_recurring_data",
      FINANCE_INVESTMENT: "finance_investment_data",
      FINANCE_DEBT: "finance_debt_data",
      FINANCE_RECEIVABLE: "finance_receivable_data",
      RESPONSIBILITY_ITEM: "responsibility_data",
    };

    const key = requiredFieldByType[op.operation_type];
    if (!op[key]) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [key],
        message: `${key} is required when operation_type is ${op.operation_type}`,
      });
    }
  });

export type BosqueOperation = z.infer<typeof bosqueOperationSchema>;
export const bosqueAgentResponseSchema = createAgentResponseSchema(bosqueOperationSchema);
export type BosqueAgentEnvelope = AgentEnvelope<BosqueOperation>;

export interface HydratedTradeItem {
  id: string;
  symbol: string;
  status: "PLANNED" | "OPEN" | "CLOSED" | "DISCARDED";
  strategyType: string;
  direction: "BULLISH" | "BEARISH";
  horizon: string;
  longStrike: number;
  shortStrike: number | null;
  strikeLabel: string;
  expirationDate: string | null;
  dteAtDecision: number;
  entryLimitMid: number;
  entryFillPrice: number | null;
  contractsRecommended: number;
  contractsOpened: number;
  partialContractsClosed: number;
  partialTaken: boolean;
  underlyingPriceAtEntry: number;
  invalidationUnderlyingPrice: number | null;
  partialTargetPrice40: number | null;
  partialTargetPrice50: number | null;
  lastCheckedOptionPrice: number | null;
  lastCheckinAt: string | null;
  realizedPnlUsd: number | null;
  thesisNotes: string;
}

export interface HydratedAlertItem {
  id: string;
  tradeId: string;
  alertType: string;
  status: string;
  scheduledFor: string;
  title: string;
}

export interface HydratedRoutineItem {
  key: string;
  label: string;
  block: AgentRoutineBlock;
  todayStatus: AgentRoutineStatus;
  isCustom: boolean;
}

export interface HydratedBookItem {
  id: string;
  title: string;
  author: string;
}

export interface HydratedCalendarEventItem {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string;
  allDay: boolean;
  category: CalendarAgentCategory;
  location: string;
  notes: string;
  status: "CONFIRMED" | "COMPLETED" | "CANCELLED";
  reminderMinutesBefore: number | null;
}

export interface HydratedResponsibilityItem {
  id: string;
  title: string;
  notes: string;
  horizon: ResponsibilityAgentHorizon;
  dueDate: string | null;
  targetWeekStart: string | null;
  targetMonth: string | null;
  category: CalendarAgentCategory;
  status: "pending" | "done" | "archived";
  sourceJournalDate: string | null;
}

export interface HydratedPartnerItem {
  partnershipId: string;
  partnerUserId: string;
  partnerName: string;
  role: "owner" | "invitee";
  token: string;
  partnerPillarsDoneToday: number;
}

export interface HydratedMemoryFactItem {
  id: string;
  category: MemoryFactCategory;
  factKey: string;
  content: string;
}

export interface HydratedPushPrefs {
  timezone: string;
  morningEnabled: boolean;
  morningTime: string;
  nightEnabled: boolean;
  nightTime: string;
  partnerRescueEnabled: boolean;
  partnerRescueTime: string;
}

export interface HydratedRecentAnalysisItem {
  id: string;
  symbol: string;
  direction: "BULLISH" | "BEARISH";
  recommendedStrategy: string;
  underlyingPrice: number;
  invalidationUnderlyingPrice: number | null;
  expirationDate: string | null;
  longStrike: number | null;
  shortStrike: number | null;
  createdAt: string;
}

export interface HydratedFinanceAccountItem {
  id: string;
  name: string;
  accountType: FinanceAccountAgentType;
  institution: string;
  last4: string;
  currency: string;
  currentBalance: number;
  secondaryCurrency?: string | null;
  secondaryBalance?: number;
  secondaryStatementBalance?: number | null;
  secondaryMinimumPayment?: number | null;
  creditLimit: number | null;
  statementBalance: number | null;
  minimumPayment?: number | null;
  cutOffDay: number | null;
  paymentDueDay: number | null;
  nextDueDate: string | null;
  daysUntilDue: number | null;
  isPaidThisCycle: boolean;
  isMinimumPaidThisCycle?: boolean;
  needsFreshStatementCapture?: boolean;
  monthExpensesPrimary?: number;
  monthExpensesSecondary?: number;
  reminderDaysBefore?: number[];
  lastStatementCapturedAt?: string | null;
  isDefault: boolean;
}

export interface HydratedFinanceRecurringItem {
  id: string;
  kind: FinanceRecurringAgentKind;
  amountMode?: FinanceRecurringAgentAmountMode;
  name: string;
  amount: number | null;
  lastPaidAmount?: number | null;
  currency: string;
  frequency: FinanceRecurringAgentFreq;
  nextDueDate: string;
  daysUntilDue: number;
  status: string;
  accountId?: string | null;
  accountLabel: string | null;
  totalInstallments: number | null;
  paidInstallments: number;
}

export interface HydratedFinanceInvestmentItem {
  id: string;
  name: string;
  ticker: string;
  assetType: FinanceInvestmentAgentAssetType;
  platform: string;
  currency: string;
  investedCapital: number;
  currentValue: number;
  realizedGains: number;
  dividendsReceived: number;
  operatingExpenses?: number;
  operatingCashflowNet?: number;
  paybackPct?: number | null;
  roiPct: number | null;
}

export interface HydratedFinanceRecentTxItem {
  id: string;
  txType: FinanceTxAgentType;
  amount: number;
  currency: string;
  amountInBase: number;
  txDate: string;
  categorySlug: string;
  merchant: string;
  description: string;
  accountId: string | null;
  accountLabel: string | null;
  createdAt: string;
}

export interface HydratedFinanceDebtItem {
  id: string;
  creditor: string;
  title: string;
  category: FinanceDebtAgentCategory;
  currency: string;
  originalAmount: number;
  remainingBalance: number;
  dueDate: string | null;
  status: string;
}

export interface HydratedFinanceReceivableItem {
  id: string;
  clientName: string;
  projectTitle: string;
  category: string;
  currency: string;
  originalAmount: number;
  receivedAmount: number;
  remainingAmount: number;
  expectedDate: string | null;
  status: string;
}

export interface HydratedFinanceCatalog {
  baseCurrency: string;
  fxRates: Record<string, number>;
  accounts: HydratedFinanceAccountItem[];
  recurring: HydratedFinanceRecurringItem[];
  investments: HydratedFinanceInvestmentItem[];
  debts?: HydratedFinanceDebtItem[];
  receivables?: HydratedFinanceReceivableItem[];
  recentTransactions: HydratedFinanceRecentTxItem[];
  summaryLines: string[];
}

export interface AgentContextCatalogs {
  today: string;
  trades: HydratedTradeItem[];
  recentAnalyses?: HydratedRecentAnalysisItem[];
  alerts: HydratedAlertItem[];
  routineItems: HydratedRoutineItem[];
  books?: HydratedBookItem[];
  calendarEvents?: HydratedCalendarEventItem[];
  responsibilities?: HydratedResponsibilityItem[];
  partners?: HydratedPartnerItem[];
  memoryFacts?: HydratedMemoryFactItem[];
  pushPrefs?: HydratedPushPrefs | null;
  finance?: HydratedFinanceCatalog | null;
  coolOffActive: boolean;
  coolOffReason: string;
  maxRiskPerTradeUsd: number;
}
