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

export const BOOK_NOTE_SUB_ACTIONS = ["ADD_NOTE", "LOG_PROGRESS"] as const;
export type BookNoteSubAction = (typeof BOOK_NOTE_SUB_ACTIONS)[number];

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

export const TRADE_OPTION_TYPES = ["CALL", "PUT"] as const;
export type TradeOptionType = (typeof TRADE_OPTION_TYPES)[number];

export const TRADE_HORIZONS = ["INTRADAY", "SHORT", "SWING"] as const;
export type AgentTradeHorizon = (typeof TRADE_HORIZONS)[number];

export const tradeCreateDataSchema = z.object({
  symbol: z.string().nullable().optional().default(null),
  option_type: z.enum(TRADE_OPTION_TYPES).nullable().optional().default(null),
  strike: z.number().positive().nullable().optional().default(null),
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

export const exerciseDataSchema = z.object({
  minutes: z.number().int().positive().max(600).nullable().optional().default(null),
  circuit_done: z.boolean().nullable().optional().default(false),
  walk_only: z.boolean().nullable().optional().default(false),
  rpe: z.number().int().min(1).max(10).nullable().optional().default(6),
  notes: z.string().nullable().optional().default(null),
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
});

export const bosqueOperationSchema = z
  .object({
    state: z.enum(AGENT_DRAFT_STATES).optional().default("READY"),
    missing_fields: z.array(z.string()).optional().default([]),
    follow_up_question: z.string().nullable().optional().default(null),
    operation_type: z.enum(BOSQUE_OPERATION_TYPES),
    confidence: z.enum(AGENT_CONFIDENCE_LEVELS),
    human_summary: z.string().min(1),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    warnings: z.array(z.string()).optional().default([]),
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

export interface AgentContextCatalogs {
  today: string;
  trades: HydratedTradeItem[];
  alerts: HydratedAlertItem[];
  routineItems: HydratedRoutineItem[];
  books?: HydratedBookItem[];
  calendarEvents?: HydratedCalendarEventItem[];
  coolOffActive: boolean;
  coolOffReason: string;
  maxRiskPerTradeUsd: number;
}
