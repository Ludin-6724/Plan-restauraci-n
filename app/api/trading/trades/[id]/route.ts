import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import {
  DisciplineGateError,
  updateOptionsTrade,
} from "@/features/options-trading/services/trading-repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

const PatchTradeSchema = z.object({
  action: z.enum([
    "TAKE_PARTIAL",
    "CLOSE",
    "AUDIT_DISCARDED",
    "CONFIRM_FILL",
    "DISCARD_PLANNED",
    "UPDATE_PLANNED",
  ]),
  partialContractsClosed: z.number().int().positive().optional(),
  partialExitPrice: z.number().nonnegative().optional(),
  stopMovedToBreakeven: z.boolean().optional(),
  exitPrice: z.number().nonnegative().optional(),
  realizedPnlUsd: z.number().finite().optional(),
  closeReason: z.string().max(400).optional(),
  lessonNotes: z.string().max(1500).optional(),
  discardEodOptionPrice: z.number().nonnegative().optional(),
  discardMoneySavedUsd: z.number().finite().optional(),
  executionId: z.string().uuid().optional(),
  entryFillPrice: z.number().positive().optional(),
  contractsOpened: z.number().int().positive().optional(),
  commissionUsd: z.number().nonnegative().optional(),
  invalidationUnderlyingPrice: z.number().positive().optional(),
  thesisNotes: z.string().max(1000).optional(),
  discardReason: z.string().max(500).optional(),
  plannedExpiresAt: z.string().datetime().nullable().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const sb = await createClient();
    const {
      data: { user },
      error,
    } = await sb.auth.getUser();
    if (error || !user) {
      return NextResponse.json({ error: "No autenticado." }, { status: 401 });
    }

    const { id } = await context.params;
    if (!uuidSchema.safeParse(id).success) {
      return NextResponse.json({ error: "ID de operación inválido." }, { status: 400 });
    }
    const rawBody = await request.json().catch(() => ({}));
    const parsed = PatchTradeSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Datos inválidos para actualizar la operación.", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const result = await updateOptionsTrade({
      userId: user.id,
      tradeId: id,
      ...parsed.data,
    });

    metric("options.trade.updated", 1, { action: parsed.data.action, outcome: "success" });
    if (result.circuitBreakerTripped) {
      metric("options.circuit_breaker.tripped", 1, { outcome: "locked_24h" });
    }

    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof DisciplineGateError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    const message = err instanceof Error ? err.message : "No se pudo actualizar la operación.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
