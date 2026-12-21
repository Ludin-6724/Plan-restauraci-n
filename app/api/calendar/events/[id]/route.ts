import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import {
  CALENDAR_CATEGORIES,
  CALENDAR_EVENT_STATUSES,
} from "@/features/calendar/types";
import {
  deleteCalendarEvent,
  deleteCalendarSeries,
  getCalendarEventById,
  updateCalendarEvent,
} from "@/features/calendar/services/calendar-repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

const patchEventSchema = z.object({
  title: z.string().trim().min(1).max(180).optional(),
  starts_at: z.string().datetime({ offset: true }).optional(),
  ends_at: z.string().datetime({ offset: true }).optional(),
  all_day: z.boolean().optional(),
  category: z.enum(CALENDAR_CATEGORIES).optional(),
  location: z.string().max(300).optional(),
  notes: z.string().max(2000).optional(),
  status: z.enum(CALENDAR_EVENT_STATUSES).optional(),
  reminder_minutes_before: z.number().int().min(0).max(10080).nullable().optional(),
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
      return NextResponse.json({ error: "ID de evento inválido." }, { status: 400 });
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = patchEventSchema.safeParse(rawBody);
    if (!parsed.success) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "Cambios inválidos para el evento.", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const { event } = await updateCalendarEvent({
      userId: user.id,
      eventId: id,
      patch: {
        title: d.title,
        startsAtIso: d.starts_at,
        endsAtIso: d.ends_at,
        allDay: d.all_day,
        category: d.category,
        location: d.location,
        notes: d.notes,
        status: d.status,
        reminderMinutesBefore: d.reminder_minutes_before,
      },
    });

    outcome = "success";
    metric("calendar.events.mutated", 1, { action: "update", outcome: "success" });
    return NextResponse.json({ event });
  } catch (err) {
    metric("calendar.events.mutated", 1, { action: "update", outcome: "error" });
    const msg = err instanceof Error ? err.message : "No se pudo actualizar el evento.";
    const status = msg.includes("No se encontró") ? 404 : 500;
    return NextResponse.json({ error: msg }, { status });
  } finally {
    metric(
      "calendar.events.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "update", outcome }
    );
  }
}

export async function DELETE(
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
      return NextResponse.json({ error: "ID de evento inválido." }, { status: 400 });
    }

    const { searchParams } = new URL(request.url);
    const scope = searchParams.get("scope");
    if (scope === "series") {
      const existing = await getCalendarEventById({ userId: user.id, eventId: id });
      if (existing?.recurrence_group_id) {
        await deleteCalendarSeries({
          userId: user.id,
          recurrenceGroupId: existing.recurrence_group_id,
        });
      } else {
        await deleteCalendarEvent({ userId: user.id, eventId: id });
      }
    } else {
      await deleteCalendarEvent({ userId: user.id, eventId: id });
    }

    outcome = "success";
    metric("calendar.events.mutated", 1, { action: "delete", outcome: "success" });
    return NextResponse.json({ ok: true });
  } catch (err) {
    metric("calendar.events.mutated", 1, { action: "delete", outcome: "error" });
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "No se pudo eliminar el evento.",
      },
      { status: 500 }
    );
  } finally {
    metric(
      "calendar.events.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "delete", outcome }
    );
  }
}
