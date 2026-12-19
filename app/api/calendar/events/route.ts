import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import {
  CALENDAR_CATEGORIES,
  type CalendarCategory,
} from "@/features/calendar/types";
import {
  createCalendarEvent,
  listCalendarEvents,
} from "@/features/calendar/services/calendar-repository";
import { detectEventConflicts } from "@/features/calendar/utils/calendar-math";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const createEventSchema = z.object({
  title: z.string().trim().min(1).max(180),
  starts_at: z.string().datetime({ offset: true }),
  ends_at: z.string().datetime({ offset: true }).optional(),
  all_day: z.boolean().optional().default(false),
  category: z.enum(CALENDAR_CATEGORIES).optional().default("empresa"),
  location: z.string().max(300).optional().default(""),
  notes: z.string().max(2000).optional().default(""),
  reminder_minutes_before: z
    .number()
    .int()
    .min(0)
    .max(10080)
    .nullable()
    .optional(),
});

export async function GET(request: Request) {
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

    const { searchParams } = new URL(request.url);
    const now = new Date();
    const defaultFrom = new Date(now.getTime() - 14 * 86_400_000).toISOString();
    const defaultTo = new Date(now.getTime() + 90 * 86_400_000).toISOString();

    const rawFrom = searchParams.get("from");
    const rawTo = searchParams.get("to");
    const fromIso =
      rawFrom && !Number.isNaN(Date.parse(rawFrom))
        ? new Date(rawFrom).toISOString()
        : defaultFrom;
    const toIso =
      rawTo && !Number.isNaN(Date.parse(rawTo))
        ? new Date(rawTo).toISOString()
        : defaultTo;

    const rawCategory = searchParams.get("category");
    const category =
      rawCategory && (CALENDAR_CATEGORIES as readonly string[]).includes(rawCategory)
        ? (rawCategory as CalendarCategory)
        : null;
    const includeCancelled = searchParams.get("includeCancelled") === "true";

    const events = await listCalendarEvents({
      userId: user.id,
      fromIso,
      toIso,
      category,
      includeCancelled,
    });

    outcome = "success";
    metric("calendar.events.listed", 1, { outcome: "success" });
    return NextResponse.json({ events });
  } catch (err) {
    metric("calendar.events.listed", 1, { outcome: "error" });
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "No se pudieron cargar los eventos del calendario.",
      },
      { status: 500 }
    );
  } finally {
    metric(
      "calendar.events.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "list", outcome }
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
    const parsed = createEventSchema.safeParse(rawBody);
    if (!parsed.success) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "Datos del evento inválidos.", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const startMs = Date.parse(d.starts_at);
    const endsAtIso =
      d.ends_at && Date.parse(d.ends_at) >= startMs
        ? d.ends_at
        : new Date(startMs + (d.all_day ? 24 * 60 : 60) * 60_000).toISOString();

    const dayWindowStart = new Date(startMs - 24 * 60 * 60_000).toISOString();
    const dayWindowEnd = new Date(Date.parse(endsAtIso) + 24 * 60 * 60_000).toISOString();
    const nearby = await listCalendarEvents({
      userId: user.id,
      fromIso: dayWindowStart,
      toIso: dayWindowEnd,
      limit: 50,
    });

    const conflicts = detectEventConflicts({
      startsAtIso: d.starts_at,
      endsAtIso,
      allDay: d.all_day,
      events: nearby.map((ev) => ({
        id: ev.id,
        title: ev.title,
        startsAt: ev.starts_at,
        endsAt: ev.ends_at,
        allDay: ev.all_day,
        status: ev.status,
      })),
    });

    const event = await createCalendarEvent({
      userId: user.id,
      input: {
        title: d.title,
        startsAtIso: d.starts_at,
        endsAtIso,
        allDay: d.all_day,
        category: d.category,
        location: d.location,
        notes: d.notes,
        reminderMinutesBefore: d.reminder_minutes_before,
        source: "MANUAL",
      },
    });

    outcome = "success";
    metric("calendar.events.mutated", 1, { action: "create", outcome: "success" });
    return NextResponse.json(
      {
        event,
        conflicts: conflicts.map((c) => ({
          id: c.id,
          title: c.title,
          starts_at: c.startsAt,
          ends_at: c.endsAt,
        })),
      },
      { status: 201 }
    );
  } catch (err) {
    metric("calendar.events.mutated", 1, { action: "create", outcome: "error" });
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "No se pudo guardar el evento.",
      },
      { status: 500 }
    );
  } finally {
    metric(
      "calendar.events.duration_ms",
      Math.round(performance.now() - startedAt),
      { action: "create", outcome }
    );
  }
}
