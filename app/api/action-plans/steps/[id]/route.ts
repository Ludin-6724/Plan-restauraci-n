import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isBosqueOwnerEmail } from "@/lib/auth/owner";
import {
  ACTION_STEP_CATEGORIES,
  ACTION_STEP_STATUSES,
} from "@/features/action-plan/types";
import {
  deleteActionStep,
  updateActionStep,
} from "@/features/action-plan/services/action-plan-repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

const patchStepSchema = z
  .object({
    title: z.string().trim().min(2).max(200).optional(),
    hint: z.string().trim().max(500).optional(),
    category: z.enum(ACTION_STEP_CATEGORIES).optional(),
    status: z.enum(ACTION_STEP_STATUSES).optional(),
    is_weekly_focus: z.boolean().optional(),
    evidence_note: z.string().max(600).optional(),
  })
  .refine((obj) => Object.keys(obj).length > 0, {
    message: "Debes indicar al menos un campo para actualizar.",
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
    if (!isBosqueOwnerEmail(user.email, { allowWhenUnconfigured: true })) {
      outcome = "forbidden";
      return NextResponse.json({ error: "Acceso restringido." }, { status: 403 });
    }

    const { id } = await context.params;
    if (!uuidSchema.safeParse(id).success) {
      outcome = "bad_request";
      return NextResponse.json({ error: "ID de acción inválido." }, { status: 400 });
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = patchStepSchema.safeParse(rawBody);
    if (!parsed.success) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "Cambios inválidos para la acción.", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const step = await updateActionStep(user.id, id, parsed.data);
    outcome = "success";
    metric("action_plan.mutated", 1, {
      action: "update_step",
      status: step.status,
      outcome: "success",
    });
    return NextResponse.json({ step });
  } catch (err) {
    metric("action_plan.mutated", 1, { action: "update_step", outcome: "error" });
    const msg =
      err instanceof Error ? err.message : "No se pudo actualizar la acción.";
    return NextResponse.json(
      { error: msg },
      { status: msg.includes("No se encontró") ? 404 : 500 }
    );
  } finally {
    metric(
      "action_plan.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "update_step", outcome }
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
    if (!isBosqueOwnerEmail(user.email, { allowWhenUnconfigured: true })) {
      outcome = "forbidden";
      return NextResponse.json({ error: "Acceso restringido." }, { status: 403 });
    }

    const { id } = await context.params;
    if (!uuidSchema.safeParse(id).success) {
      outcome = "bad_request";
      return NextResponse.json({ error: "ID de acción inválido." }, { status: 400 });
    }

    await deleteActionStep(user.id, id);
    outcome = "success";
    metric("action_plan.mutated", 1, {
      action: "delete_step",
      outcome: "success",
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    metric("action_plan.mutated", 1, { action: "delete_step", outcome: "error" });
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "No se pudo eliminar la acción.",
      },
      { status: 500 }
    );
  } finally {
    metric(
      "action_plan.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "delete_step", outcome }
    );
  }
}
