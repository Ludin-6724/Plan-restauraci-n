import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import {
  contributeFinanceSavingsGoal,
  deleteFinanceSavingsGoal,
  updateFinanceSavingsGoal,
} from "@/features/finance/services/finance-repository";
import { FINANCE_SAVINGS_GOAL_STATUSES } from "@/features/finance/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

const patchGoalSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  target_amount: z.number().positive().max(1_000_000_000).optional(),
  current_amount: z.number().min(0).max(1_000_000_000).optional(),
  currency: z.string().trim().min(1).max(6).optional(),
  target_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  linked_account_id: z.string().uuid().nullable().optional(),
  status: z.enum(FINANCE_SAVINGS_GOAL_STATUSES).optional(),
  notes: z.string().trim().max(500).optional(),
});

const contributeSchema = z.object({
  delta: z.number().refine((n) => Number.isFinite(n) && n !== 0, {
    message: "Monto de aporte inválido",
  }),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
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

    const { id } = await context.params;
    if (!uuidSchema.safeParse(id).success) {
      outcome = "bad_request";
      return NextResponse.json({ error: "ID de meta inválido." }, { status: 400 });
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = patchGoalSchema.safeParse(rawBody);
    if (!parsed.success) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "Datos inválidos.", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const goal = await updateFinanceSavingsGoal(user.id, id, parsed.data);
    outcome = "success";
    metric("finance.goals.updated", 1, { outcome: "success" });
    return NextResponse.json({ goal });
  } catch (err) {
    metric("finance.goals.updated", 1, { outcome: "error" });
    const msg = err instanceof Error ? err.message : "No se pudo actualizar la meta.";
    return NextResponse.json(
      { error: msg },
      { status: msg.includes("No se encontró") ? 404 : 500 }
    );
  } finally {
    metric(
      "finance.goals.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "update", outcome }
    );
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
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

    const { id } = await context.params;
    if (!uuidSchema.safeParse(id).success) {
      outcome = "bad_request";
      return NextResponse.json({ error: "ID de meta inválido." }, { status: 400 });
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = contributeSchema.safeParse(rawBody);
    if (!parsed.success) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "Monto de aporte inválido." },
        { status: 400 }
      );
    }

    const goal = await contributeFinanceSavingsGoal(user.id, id, parsed.data.delta);
    outcome = "success";
    metric("finance.goals.contributed", 1, { outcome: "success" });
    return NextResponse.json({ goal });
  } catch (err) {
    metric("finance.goals.contributed", 1, { outcome: "error" });
    const msg = err instanceof Error ? err.message : "No se pudo registrar el aporte.";
    return NextResponse.json(
      { error: msg },
      { status: msg.includes("No se encontró") ? 404 : 500 }
    );
  } finally {
    metric(
      "finance.goals.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "contribute", outcome }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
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

    const { id } = await context.params;
    if (!uuidSchema.safeParse(id).success) {
      outcome = "bad_request";
      return NextResponse.json({ error: "ID de meta inválido." }, { status: 400 });
    }

    await deleteFinanceSavingsGoal(user.id, id);
    outcome = "success";
    metric("finance.goals.deleted", 1, { outcome: "success" });
    return NextResponse.json({ ok: true });
  } catch (err) {
    metric("finance.goals.deleted", 1, { outcome: "error" });
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "No se pudo eliminar la meta.",
      },
      { status: 500 }
    );
  } finally {
    metric(
      "finance.goals.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "delete", outcome }
    );
  }
}
