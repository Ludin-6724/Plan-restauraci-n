import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { undoBosqueOperation } from "@/features/ai-agent/services/operation-executor";
import {
  calendarEventRestorePatchSchema,
  financeAccountRestorePatchSchema,
  financeDebtRestorePatchSchema,
  financeInvestmentRestorePatchSchema,
  financeReceivableRestorePatchSchema,
  financeRecurringRestorePatchSchema,
  financeTxRestoreSchema,
  responsibilityRestorePatchSchema,
  tradeSnapshotPatchSchema,
} from "@/features/ai-agent/utils/undo-sanitizer";
import type { ReceiptUndoTarget } from "@/features/ai-agent/types/envelope";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const undoTargetSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("TRADE_CHECKIN"),
    checkinId: z.string().uuid(),
    tradeId: z.string().uuid(),
    prevLastCheckinAt: z.string().nullable(),
    prevLastCheckedPrice: z.number().nullable(),
  }),
  z.object({
    kind: z.literal("TRADE_REMINDER"),
    alertId: z.string().uuid(),
  }),
  z.object({
    kind: z.literal("TRADE_REMINDER_RESTORE"),
    alertId: z.string().uuid(),
    previousStatus: z.string().min(1),
    previousScheduledFor: z.string().min(1),
    previousTitle: z.string().optional(),
  }),
  z.object({
    kind: z.literal("TRADE_CREATED"),
    tradeId: z.string().uuid(),
    analysisId: z.string().uuid(),
  }),
  z.object({
    kind: z.literal("TRADE_SNAPSHOT"),
    tradeId: z.string().uuid(),
    previousTradePatch: tradeSnapshotPatchSchema,
    createdAlertIds: z.array(z.string().uuid()).max(20),
    cancelledAlertIds: z.array(z.string().uuid()).max(20),
    previousCoolOffUntil: z.string().nullable().optional(),
    previousCoolOffReason: z.string().max(400).optional(),
  }),
  z.object({
    kind: z.literal("ROUTINE_STATUS"),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    itemKey: z.string().min(1),
    existed: z.boolean(),
    previousRow: z
      .object({
        status: z.string(),
        notes: z.string(),
        block: z.string(),
      })
      .nullable(),
  }),
  z.object({
    kind: z.literal("CUSTOM_HABIT"),
    routineItemId: z.string().uuid(),
    itemKey: z.string().min(1),
  }),
  z.object({
    kind: z.literal("EXERCISE_LOG"),
    recordId: z.string().uuid(),
  }),
  z.object({
    kind: z.literal("SOFTWARE_SESSION"),
    recordId: z.string().uuid(),
  }),
  z.object({
    kind: z.literal("SOFTWARE_WEEKLY"),
    weekStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    existed: z.boolean(),
    previousRow: z
      .object({
        deliverable_text: z.string(),
        done: z.boolean(),
      })
      .nullable(),
  }),
  z.object({
    kind: z.literal("JOURNAL_ENTRY"),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    existed: z.boolean(),
    previousRow: z
      .object({
        gracias: z.string(),
        verdad: z.string(),
        manana_hare: z.string(),
        weekly_notes: z.string(),
      })
      .nullable(),
  }),
  z.object({
    kind: z.literal("PANIC_EPISODE"),
    recordId: z.string().uuid(),
  }),
  z.object({
    kind: z.literal("BOOK_NOTE"),
    recordId: z.string().uuid(),
  }),
  z.object({
    kind: z.literal("READING_LOG"),
    recordId: z.string().uuid(),
  }),
  z.object({
    kind: z.literal("CALENDAR_EVENT_CREATED"),
    eventId: z.string().uuid(),
  }),
  z.object({
    kind: z.literal("CALENDAR_SERIES_CREATED"),
    eventIds: z.array(z.string().uuid()),
    recurrenceGroupId: z.string().uuid(),
  }),
  z.object({
    kind: z.literal("CALENDAR_EVENT_RESTORE"),
    eventId: z.string().uuid(),
    previousPatch: calendarEventRestorePatchSchema,
  }),
  z.object({
    kind: z.literal("BOOK_CREATED"),
    bookId: z.string().uuid(),
    noteId: z.string().uuid().nullable().optional(),
  }),
  z.object({
    kind: z.literal("SERMON_IDEA"),
    recordId: z.string().uuid(),
  }),
  z.object({
    kind: z.literal("SCRIPTURE_LOG"),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    existed: z.boolean(),
    previousRow: z
      .object({
        passage_key: z.string(),
        done: z.boolean(),
        highlight_phrase: z.string(),
      })
      .nullable(),
  }),
  z.object({
    kind: z.literal("TRUTH_SESSION"),
    recordId: z.string().uuid(),
  }),
  z.object({
    kind: z.literal("CUSTOM_TRUTH"),
    recordId: z.string().uuid(),
  }),
  z.object({
    kind: z.literal("PARTNER_INTERACTION"),
    interactionId: z.string().uuid(),
  }),
  z.object({
    kind: z.literal("PUSH_PREFS_RESTORE"),
    existed: z.boolean(),
    previousRow: z
      .object({
        timezone: z.string(),
        morning_enabled: z.boolean(),
        morning_time: z.string(),
        night_enabled: z.boolean(),
        night_time: z.string(),
        partner_rescue_enabled: z.boolean(),
        partner_rescue_time: z.string(),
      })
      .nullable(),
  }),
  z.object({
    kind: z.literal("MEMORY_FACT_RESTORE"),
    factId: z.string().uuid(),
    factKey: z.string().min(1),
    existed: z.boolean(),
    previousRow: z
      .object({
        category: z.string(),
        content: z.string(),
      })
      .nullable(),
  }),
  z.object({
    kind: z.literal("FINANCE_TX_CREATED"),
    txId: z.string().uuid(),
  }),
  z.object({
    kind: z.literal("FINANCE_TX_RESTORE"),
    txId: z.string().uuid(),
    existed: z.boolean(),
    previousTx: financeTxRestoreSchema.nullable(),
  }),
  z.object({
    kind: z.literal("FINANCE_ACCOUNT_CREATED"),
    accountId: z.string().uuid(),
  }),
  z.object({
    kind: z.literal("FINANCE_ACCOUNT_RESTORE"),
    accountId: z.string().uuid(),
    previousPatch: financeAccountRestorePatchSchema,
    createdTxId: z.string().uuid().nullable().optional(),
    createdTxIds: z.array(z.string().uuid()).max(10).optional(),
  }),
  z.object({
    kind: z.literal("FINANCE_RECURRING_CREATED"),
    recurringId: z.string().uuid(),
  }),
  z.object({
    kind: z.literal("FINANCE_RECURRING_RESTORE"),
    recurringId: z.string().uuid(),
    previousPatch: financeRecurringRestorePatchSchema,
    createdTxId: z.string().uuid().nullable().optional(),
  }),
  z.object({
    kind: z.literal("FINANCE_INVESTMENT_CREATED"),
    investmentId: z.string().uuid(),
    createdTxId: z.string().uuid().nullable().optional(),
  }),
  z.object({
    kind: z.literal("FINANCE_INVESTMENT_RESTORE"),
    investmentId: z.string().uuid(),
    previousPatch: financeInvestmentRestorePatchSchema,
    createdTxId: z.string().uuid().nullable().optional(),
  }),
  z.object({
    kind: z.literal("FINANCE_DEBT_CREATED"),
    debtId: z.string().uuid(),
  }),
  z.object({
    kind: z.literal("FINANCE_DEBT_RESTORE"),
    debtId: z.string().uuid(),
    previousPatch: financeDebtRestorePatchSchema,
    createdTxId: z.string().uuid().nullable().optional(),
  }),
  z.object({
    kind: z.literal("FINANCE_RECEIVABLE_CREATED"),
    receivableId: z.string().uuid(),
  }),
  z.object({
    kind: z.literal("FINANCE_RECEIVABLE_RESTORE"),
    receivableId: z.string().uuid(),
    previousPatch: financeReceivableRestorePatchSchema,
    createdTxId: z.string().uuid().nullable().optional(),
  }),
  z.object({
    kind: z.literal("RESPONSIBILITY_CREATED"),
    recordId: z.string().uuid(),
  }),
  z.object({
    kind: z.literal("RESPONSIBILITY_RESTORE"),
    recordId: z.string().uuid(),
    previousPatch: responsibilityRestorePatchSchema,
  }),
]);

export async function POST(request: Request) {
  try {
    const sb = await createClient();
    const {
      data: { user },
      error,
    } = await sb.auth.getUser();
    if (error || !user) {
      return NextResponse.json({ error: "No autenticado." }, { status: 401 });
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = z.object({ undoTarget: undoTargetSchema }).safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Referencia de reversión inválida." },
        { status: 400 }
      );
    }

    const res = await undoBosqueOperation({
      userId: user.id,
      undoTarget: parsed.data.undoTarget as ReceiptUndoTarget,
    });

    metric("ai_agent.undo.completed", 1, {
      outcome: "success",
      kind: parsed.data.undoTarget.kind,
    });

    return NextResponse.json(res);
  } catch (err) {
    metric("ai_agent.undo.completed", 1, { outcome: "error" });
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "No se pudo deshacer la operación.",
      },
      { status: 500 }
    );
  }
}
