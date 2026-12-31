import { z } from "zod";

export const AGENT_CONVERSATION_ACTIONS = [
  "CREATE_OPERATIONS",
  "UPDATE_DRAFT",
  "REPLACE_DRAFT",
  "DISCARD_DRAFT",
  "CONVERSATION",
] as const;
export type AgentConversationAction =
  (typeof AGENT_CONVERSATION_ACTIONS)[number];

export const AGENT_DRAFT_STATES = ["READY", "MISSING_DATA"] as const;
export type AgentDraftState = (typeof AGENT_DRAFT_STATES)[number];

export const AGENT_CONFIDENCE_LEVELS = ["HIGH", "MEDIUM", "LOW"] as const;
export type AgentConfidenceLevel = (typeof AGENT_CONFIDENCE_LEVELS)[number];

export const chatTurnSchema = z.object({
  role: z.enum(["user", "assistant"]),
  text: z.string().trim().min(1).max(600),
});
export type ChatTurn = z.infer<typeof chatTurnSchema>;

export interface AiRequestUsageMeta {
  model: string;
  usedFallback: boolean;
  promptTokens: number;
  cachedTokens: number;
  candidatesTokens: number;
  thoughtsTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  latencyMs: number;
}

/**
 * Wraps any domain-specific operation Zod schema inside the multi-topic
 * Intent Router envelope (0..5 independent operations per turn).
 */
export function createAgentResponseSchema<TOperation extends z.ZodTypeAny>(
  operationSchema: TOperation
) {
  return z.object({
    conversation_action: z.enum(AGENT_CONVERSATION_ACTIONS),
    target_draft_index: z
      .number()
      .int()
      .min(0)
      .max(10)
      .nullable()
      .optional()
      .default(null),
    assistant_reply: z.string().nullable().optional().default(null),
    operations: z.array(operationSchema).max(5).optional().default([]),
  });
}

export interface AgentEnvelope<TOperation> {
  conversation_action: AgentConversationAction;
  target_draft_index: number | null;
  assistant_reply: string | null;
  operations: TOperation[];
}

export type ReceiptUndoTarget =
  | {
      kind: "TRADE_CHECKIN";
      checkinId: string;
      tradeId: string;
      prevLastCheckinAt: string | null;
      prevLastCheckedPrice: number | null;
    }
  | {
      kind: "TRADE_REMINDER";
      alertId: string;
    }
  | {
      kind: "TRADE_REMINDER_RESTORE";
      alertId: string;
      previousStatus: string;
      previousScheduledFor: string;
      previousTitle?: string;
    }
  | {
      kind: "TRADE_CREATED";
      tradeId: string;
      analysisId: string;
    }
  | {
      kind: "TRADE_SNAPSHOT";
      tradeId: string;
      previousTradePatch: Record<string, unknown>;
      createdAlertIds: string[];
      cancelledAlertIds: string[];
      previousCoolOffUntil?: string | null;
      previousCoolOffReason?: string;
    }
  | {
      kind: "ROUTINE_STATUS";
      date: string;
      itemKey: string;
      existed: boolean;
      previousRow: {
        status: string;
        notes: string;
        block: string;
      } | null;
    }
  | {
      kind: "CUSTOM_HABIT";
      routineItemId: string;
      itemKey: string;
    }
  | {
      kind: "EXERCISE_LOG";
      recordId: string;
    }
  | {
      kind: "BODY_METRIC";
      recordId: string;
    }
  | {
      kind: "RACE_GOAL";
      recordId: string;
      calendarEventId?: string | null;
    }
  | {
      kind: "SOFTWARE_SESSION";
      recordId: string;
    }
  | {
      kind: "SOFTWARE_WEEKLY";
      weekStart: string;
      existed: boolean;
      previousRow: {
        deliverable_text: string;
        done: boolean;
      } | null;
    }
  | {
      kind: "JOURNAL_ENTRY";
      date: string;
      existed: boolean;
      previousRow: {
        gracias: string;
        verdad: string;
        manana_hare: string;
        weekly_notes: string;
      } | null;
    }
  | {
      kind: "PANIC_EPISODE";
      recordId: string;
    }
  | {
      kind: "BOOK_NOTE";
      recordId: string;
    }
  | {
      kind: "READING_LOG";
      recordId: string;
    }
  | {
      kind: "BOOK_CREATED";
      bookId: string;
      noteId?: string | null;
    }
  | {
      kind: "SERMON_IDEA";
      recordId: string;
    }
  | {
      kind: "SCRIPTURE_LOG";
      date: string;
      existed: boolean;
      previousRow: {
        passage_key: string;
        done: boolean;
        highlight_phrase: string;
      } | null;
    }
  | {
      kind: "TRUTH_SESSION";
      recordId: string;
    }
  | {
      kind: "CUSTOM_TRUTH";
      recordId: string;
    }
  | {
      kind: "PARTNER_INTERACTION";
      interactionId: string;
    }
  | {
      kind: "PUSH_PREFS_RESTORE";
      existed: boolean;
      previousRow: {
        timezone: string;
        morning_enabled: boolean;
        morning_time: string;
        night_enabled: boolean;
        night_time: string;
        partner_rescue_enabled: boolean;
        partner_rescue_time: string;
      } | null;
    }
  | {
      kind: "MEMORY_FACT_RESTORE";
      factId: string;
      factKey: string;
      existed: boolean;
      previousRow: {
        category: string;
        content: string;
      } | null;
    }
  | {
      kind: "CALENDAR_EVENT_CREATED";
      eventId: string;
    }
  | {
      kind: "CALENDAR_SERIES_CREATED";
      eventIds: string[];
      recurrenceGroupId: string;
    }
  | {
      kind: "CALENDAR_EVENT_RESTORE";
      eventId: string;
      previousPatch: Record<string, unknown>;
    }
  | {
      kind: "FINANCE_TX_CREATED";
      txId: string;
    }
  | {
      kind: "FINANCE_TX_RESTORE";
      txId: string;
      existed: boolean;
      previousTx: Record<string, unknown> | null;
    }
  | {
      kind: "FINANCE_ACCOUNT_CREATED";
      accountId: string;
    }
  | {
      kind: "FINANCE_ACCOUNT_RESTORE";
      accountId: string;
      previousPatch: Record<string, unknown>;
      createdTxId?: string | null;
      createdTxIds?: string[];
    }
  | {
      kind: "FINANCE_RECURRING_CREATED";
      recurringId: string;
    }
  | {
      kind: "FINANCE_RECURRING_RESTORE";
      recurringId: string;
      previousPatch: Record<string, unknown>;
      createdTxId?: string | null;
    }
  | {
      kind: "FINANCE_INVESTMENT_CREATED";
      investmentId: string;
      createdTxId?: string | null;
    }
  | {
      kind: "FINANCE_INVESTMENT_RESTORE";
      investmentId: string;
      previousPatch: Record<string, unknown>;
      createdTxId?: string | null;
    }
  | {
      kind: "FINANCE_DEBT_CREATED";
      debtId: string;
    }
  | {
      kind: "FINANCE_DEBT_RESTORE";
      debtId: string;
      previousPatch: Record<string, unknown>;
      createdTxId?: string | null;
    }
  | {
      kind: "FINANCE_RECEIVABLE_CREATED";
      receivableId: string;
    }
  | {
      kind: "FINANCE_RECEIVABLE_RESTORE";
      receivableId: string;
      previousPatch: Record<string, unknown>;
      createdTxId?: string | null;
    }
  | {
      kind: "RESPONSIBILITY_CREATED";
      recordId: string;
    }
  | {
      kind: "RESPONSIBILITY_RESTORE";
      recordId: string;
      previousPatch: Record<string, unknown>;
    };
