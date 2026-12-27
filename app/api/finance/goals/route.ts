import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import {
  createFinanceSavingsGoal,
  listFinanceSavingsGoals,
} from "@/features/finance/services/finance-repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const createGoalSchema = z.object({
  title: z.string().trim().min(1).max(120),
  target_amount: z.number().positive().max(1_000_000_000),
  current_amount: z.number().min(0).max(1_000_000_000).optional(),
  currency: z.string().trim().min(1).max(6).optional(),
  target_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  linked_account_id: z.string().uuid().nullable().optional(),
  notes: z.string().trim().max(500).optional(),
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
    const goals = await listFinanceSavingsGoals(user.id);
    return NextResponse.json({ goals });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "No se pudieron cargar las metas de ahorro.",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const startedAt = performance.now();
  let outcome = "error";

  try {
    const sb = await createClient();
    const {
      data: { user },
      error,
    } = await sb.auth.getUser();
    if (error || !user) {
      outcome = "unauthorized";
      return NextResponse.json({ error: "No autenticado." }, { status: 401 });
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = createGoalSchema.safeParse(rawBody);
    if (!parsed.success) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "Datos de meta inválidos.", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const goal = await createFinanceSavingsGoal(user.id, parsed.data);
    outcome = "success";
    metric("finance.goals.created", 1, { outcome: "success" });
    return NextResponse.json({ goal }, { status: 201 });
  } catch (err) {
    metric("finance.goals.created", 1, { outcome: "error" });
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "No se pudo crear la meta de ahorro.",
      },
      { status: 500 }
    );
  } finally {
    metric(
      "finance.goals.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "create", outcome }
    );
  }
}
