import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import {
  CircuitBreakerLockedError,
  createOptionsTrade,
  DisciplineGateError,
  listUserTradesWithStats,
} from "@/features/options-trading/services/trading-repository";
import { getCircuitBreakerStatus } from "@/features/options-trading/services/circuit-breaker";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CreateTradeSchema = z.object({
  analysisId: z.string().uuid(),
  action: z.enum(["PLAN", "OPEN", "DISCARDED"]),
  useVerticalSpread: z.boolean().optional(),
  invalidationUnderlyingPrice: z.number().positive().optional(),
  contractsOpened: z.number().int().positive().optional(),
  entryFillPrice: z.number().positive().optional(),
  thesisNotes: z.string().max(1000).optional(),
  discardReason: z.string().max(500).optional(),
  emotionScore: z.number().int().min(1).max(10).nullable().optional(),
  createFillReminder: z.boolean().optional(),
  plannedExpiresAt: z.string().datetime().optional(),
  customReminderAt: z.string().datetime().optional(),
});

export async function GET() {
  try {
    const sb = await createClient();
    const {
      data: { user },
      error,
    } = await sb.auth.getUser();
    if (error || !user) {
      return NextResponse.json({ error: "No autenticado." }, { status: 401 });
    }

    const [{ trades, stats }, circuitBreaker] = await Promise.all([
      listUserTradesWithStats(user.id),
      getCircuitBreakerStatus(user.id),
    ]);

    return NextResponse.json({ trades, stats, circuitBreaker });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Error cargando operaciones.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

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

    const rawBody = await request.json().catch(() => ({}));
    const parsed = CreateTradeSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Datos inválidos para registrar la operación.", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const result = await createOptionsTrade({
      userId: user.id,
      ...parsed.data,
    });

    metric("options.trade.created", 1, {
      action: parsed.data.action,
      strategy: result.trade.strategy_type,
      outcome: "success",
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    if (err instanceof CircuitBreakerLockedError) {
      metric("options.trade.created", 1, { action: "OPEN", outcome: "blocked_cool_off" });
      return NextResponse.json(
        {
          error: err.message,
          code: "CIRCUIT_BREAKER_COOL_OFF",
          circuitBreaker: err.status,
        },
        { status: 423 }
      );
    }
    if (err instanceof DisciplineGateError) {
      metric("options.trade.created", 1, { action: "OPEN", outcome: "blocked_gate" });
      return NextResponse.json({ error: err.message, code: "DISCIPLINE_GATE" }, { status: 400 });
    }
    const message = err instanceof Error ? err.message : "No se pudo guardar la operación.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
