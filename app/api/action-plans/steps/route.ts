import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isBosqueOwnerEmail } from "@/lib/auth/owner";
import { ACTION_STEP_CATEGORIES } from "@/features/action-plan/types";
import { createActionStep } from "@/features/action-plan/services/action-plan-repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const createStepSchema = z.object({
  plan_id: z.string().uuid(),
  phase_number: z.number().int().min(0).max(20).default(0),
  phase_label: z.string().trim().min(1).max(100),
  title: z.string().trim().min(2).max(200),
  hint: z.string().trim().max(500).optional().default(""),
  category: z.enum(ACTION_STEP_CATEGORIES).default("commercial"),
  is_weekly_focus: z.boolean().optional().default(false),
});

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
    if (!isBosqueOwnerEmail(user.email, { allowWhenUnconfigured: true })) {
      outcome = "forbidden";
      return NextResponse.json({ error: "Acceso restringido." }, { status: 403 });
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = createStepSchema.safeParse(rawBody);
    if (!parsed.success) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "Datos de la acción inválidos.", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const step = await createActionStep(user.id, parsed.data);
    outcome = "success";
    metric("action_plan.mutated", 1, {
      action: "create_step",
      category: step.category,
      outcome: "success",
    });
    return NextResponse.json({ step }, { status: 201 });
  } catch (err) {
    metric("action_plan.mutated", 1, { action: "create_step", outcome: "error" });
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "No se pudo guardar la acción del plan.",
      },
      { status: 500 }
    );
  } finally {
    metric(
      "action_plan.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "create_step", outcome }
    );
  }
}
