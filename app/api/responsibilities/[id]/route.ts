import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { CALENDAR_CATEGORIES } from "@/features/calendar/types";
import {
  RESPONSIBILITY_HORIZONS,
  RESPONSIBILITY_STATUSES,
} from "@/features/responsibilities/types";
import {
  deleteResponsibility,
  updateResponsibility,
} from "@/features/responsibilities/services/responsibilities-repository";
import { localDateIsoFromUtc } from "@/features/ai-agent/utils/spanish-datetime-parser";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

const patchResponsibilitySchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  notes: z.string().max(1500).optional(),
  horizon: z.enum(RESPONSIBILITY_HORIZONS).optional(),
  due_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  target_week_start: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  target_month: z
    .string()
    .regex(/^\d{4}-\d{2}$/)
    .nullable()
    .optional(),
  category: z.enum(CALENDAR_CATEGORIES).optional(),
  status: z.enum(RESPONSIBILITY_STATUSES).optional(),
  client_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  tz_offset_min: z.number().int().min(-840).max(840).optional(),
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
      return NextResponse.json(
        { error: "ID de responsabilidad inválido." },
        { status: 400 }
      );
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = patchResponsibilitySchema.safeParse(rawBody);
    if (!parsed.success) {
      outcome = "bad_request";
      return NextResponse.json(
        {
          error: "Cambios inválidos para la responsabilidad.",
          issues: parsed.error.issues,
        },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const todayYmd =
      d.client_date ??
      localDateIsoFromUtc(new Date().toISOString(), d.tz_offset_min ?? 360);

    const { item } = await updateResponsibility({
      userId: user.id,
      id,
      todayYmd,
      patch: {
        title: d.title,
        notes: d.notes,
        horizon: d.horizon,
        dueDate: d.due_date,
        targetWeekStart: d.target_week_start,
        targetMonth: d.target_month,
        category: d.category,
        status: d.status,
      },
    });

    outcome = "success";
    metric("responsibilities.mutated", 1, { action: "update", outcome: "success" });
    return NextResponse.json({ item });
  } catch (err) {
    metric("responsibilities.mutated", 1, { action: "update", outcome: "error" });
    const msg =
      err instanceof Error
        ? err.message
        : "No se pudo actualizar la responsabilidad.";
    const status = msg.includes("No se encontró") ? 404 : 500;
    return NextResponse.json({ error: msg }, { status });
  } finally {
    metric(
      "responsibilities.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "update", outcome }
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
      return NextResponse.json(
        { error: "ID de responsabilidad inválido." },
        { status: 400 }
      );
    }

    await deleteResponsibility({ userId: user.id, id });

    outcome = "success";
    metric("responsibilities.mutated", 1, { action: "delete", outcome: "success" });
    return NextResponse.json({ ok: true });
  } catch (err) {
    metric("responsibilities.mutated", 1, { action: "delete", outcome: "error" });
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "No se pudo eliminar la responsabilidad.",
      },
      { status: 500 }
    );
  } finally {
    metric(
      "responsibilities.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "delete", outcome }
    );
  }
}
