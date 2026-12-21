import { createAdminClient } from "@/lib/supabase/admin";
import type {
  CalendarCategory,
  CalendarEvent,
  CalendarEventStatus,
  CreateCalendarEventInput,
  UpdateCalendarEventInput,
} from "../types";
import { computeReminderFields } from "../utils/calendar-math";

const CALENDAR_EVENT_SELECT = [
  "id",
  "user_id",
  "title",
  "starts_at",
  "ends_at",
  "all_day",
  "category",
  "location",
  "notes",
  "status",
  "reminder_minutes_before",
  "remind_at",
  "reminder_status",
  "reminded_at",
  "recurrence_group_id",
  "source",
  "source_ref",
  "created_at",
  "updated_at",
].join(", ");

function mapRow(row: Record<string, unknown>): CalendarEvent {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    title: String(row.title),
    starts_at: String(row.starts_at),
    ends_at: String(row.ends_at),
    all_day: Boolean(row.all_day),
    category: row.category as CalendarCategory,
    location: String(row.location ?? ""),
    notes: String(row.notes ?? ""),
    status: row.status as CalendarEventStatus,
    reminder_minutes_before:
      row.reminder_minutes_before !== null && row.reminder_minutes_before !== undefined
        ? Number(row.reminder_minutes_before)
        : null,
    remind_at: row.remind_at ? String(row.remind_at) : null,
    reminder_status: (row.reminder_status as CalendarEvent["reminder_status"]) ?? "NONE",
    reminded_at: row.reminded_at ? String(row.reminded_at) : null,
    recurrence_group_id: row.recurrence_group_id ? String(row.recurrence_group_id) : null,
    source: (row.source as CalendarEvent["source"]) ?? "MANUAL",
    source_ref: row.source_ref ? String(row.source_ref) : null,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

export async function listCalendarEvents(params: {
  userId: string;
  fromIso: string;
  toIso: string;
  category?: CalendarCategory | null;
  includeCancelled?: boolean;
  limit?: number;
}): Promise<CalendarEvent[]> {
  const admin = createAdminClient();
  let query = admin
    .from("calendar_events")
    .select(CALENDAR_EVENT_SELECT)
    .eq("user_id", params.userId)
    .gte("ends_at", params.fromIso)
    .lte("starts_at", params.toIso)
    .order("starts_at", { ascending: true })
    .limit(params.limit ?? 300);

  if (!params.includeCancelled) {
    query = query.neq("status", "CANCELLED");
  }
  if (params.category) {
    query = query.eq("category", params.category);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(`No se pudieron cargar los eventos del calendario: ${error.message}`);
  }
  return ((data ?? []) as unknown as Array<Record<string, unknown>>).map(mapRow);
}

export async function getCalendarEventById(params: {
  userId: string;
  eventId: string;
}): Promise<CalendarEvent | null> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("calendar_events")
    .select(CALENDAR_EVENT_SELECT)
    .eq("id", params.eventId)
    .eq("user_id", params.userId)
    .maybeSingle();

  if (error) {
    throw new Error(`No se pudo consultar el evento: ${error.message}`);
  }
  return data ? mapRow(data as unknown as Record<string, unknown>) : null;
}

export async function createCalendarEvent(params: {
  userId: string;
  input: CreateCalendarEventInput;
}): Promise<CalendarEvent> {
  const { userId, input } = params;
  const title = input.title.trim();
  if (!title) {
    throw new Error("El título del evento es obligatorio.");
  }

  const startDate = new Date(input.startsAtIso);
  const endDate = new Date(input.endsAtIso);
  if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
    throw new Error("Fecha u hora inválida para el evento.");
  }
  const normalizedStart = startDate.toISOString();
  const normalizedEnd =
    endDate.getTime() < startDate.getTime()
      ? new Date(startDate.getTime() + 60 * 60_000).toISOString()
      : endDate.toISOString();

  const allDay = Boolean(input.allDay);
  const reminderMinutes =
    input.reminderMinutesBefore === undefined
      ? allDay
        ? null
        : 15
      : input.reminderMinutesBefore;

  const status = input.status ?? "CONFIRMED";
  const reminderFields = computeReminderFields({
    startsAtIso: normalizedStart,
    reminderMinutesBefore: reminderMinutes,
    status,
  });

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("calendar_events")
    .insert({
      user_id: userId,
      title: title.slice(0, 180),
      starts_at: normalizedStart,
      ends_at: normalizedEnd,
      all_day: allDay,
      category: input.category ?? "empresa",
      location: (input.location ?? "").trim().slice(0, 300),
      notes: (input.notes ?? "").trim().slice(0, 2000),
      status,
      reminder_minutes_before: reminderMinutes,
      remind_at: reminderFields.remind_at,
      reminder_status: reminderFields.reminder_status,
      reminded_at: reminderFields.reminded_at,
      recurrence_group_id: input.recurrenceGroupId ?? null,
      source: input.source ?? "MANUAL",
      source_ref: input.sourceRef ?? null,
    })
    .select(CALENDAR_EVENT_SELECT)
    .single();

  if (error || !data) {
    throw new Error(`No se pudo crear el evento: ${error?.message ?? "error"}`);
  }

  return mapRow(data as unknown as Record<string, unknown>);
}

export async function updateCalendarEvent(params: {
  userId: string;
  eventId: string;
  patch: UpdateCalendarEventInput;
}): Promise<{ event: CalendarEvent; previous: CalendarEvent }> {
  const { userId, eventId, patch } = params;
  const previous = await getCalendarEventById({ userId, eventId });
  if (!previous) {
    throw new Error("No se encontró el evento seleccionado.");
  }

  const nextStartsAt = patch.startsAtIso
    ? new Date(patch.startsAtIso).toISOString()
    : previous.starts_at;
  let nextEndsAt = patch.endsAtIso
    ? new Date(patch.endsAtIso).toISOString()
    : previous.ends_at;

  // Preserve original duration automatically if only startsAtIso moved forward past endsAt
  if (patch.startsAtIso && !patch.endsAtIso) {
    const prevDurationMs = Math.max(
      15 * 60_000,
      Date.parse(previous.ends_at) - Date.parse(previous.starts_at)
    );
    nextEndsAt = new Date(Date.parse(nextStartsAt) + prevDurationMs).toISOString();
  }
  if (Date.parse(nextEndsAt) < Date.parse(nextStartsAt)) {
    nextEndsAt = new Date(Date.parse(nextStartsAt) + 60 * 60_000).toISOString();
  }

  const nextStatus = patch.status ?? previous.status;
  const nextReminderMinutes =
    patch.reminderMinutesBefore !== undefined
      ? patch.reminderMinutesBefore
      : previous.reminder_minutes_before;

  const scheduleOrStatusChanged =
    nextStartsAt !== previous.starts_at ||
    nextReminderMinutes !== previous.reminder_minutes_before ||
    nextStatus !== previous.status;

  const reminderPatch = scheduleOrStatusChanged
    ? computeReminderFields({
        startsAtIso: nextStartsAt,
        reminderMinutesBefore: nextReminderMinutes,
        status: nextStatus,
      })
    : {};

  const updatePayload: Record<string, unknown> = {
    ...(patch.title !== undefined ? { title: patch.title.trim().slice(0, 180) } : {}),
    starts_at: nextStartsAt,
    ends_at: nextEndsAt,
    ...(patch.allDay !== undefined ? { all_day: Boolean(patch.allDay) } : {}),
    ...(patch.category !== undefined ? { category: patch.category } : {}),
    ...(patch.location !== undefined ? { location: patch.location.trim().slice(0, 300) } : {}),
    ...(patch.notes !== undefined ? { notes: patch.notes.trim().slice(0, 2000) } : {}),
    status: nextStatus,
    reminder_minutes_before: nextReminderMinutes,
    ...reminderPatch,
  };

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("calendar_events")
    .update(updatePayload)
    .eq("id", eventId)
    .eq("user_id", userId)
    .select(CALENDAR_EVENT_SELECT)
    .single();

  if (error || !data) {
    throw new Error(`No se pudo actualizar el evento: ${error?.message ?? "error"}`);
  }

  return {
    event: mapRow(data as unknown as Record<string, unknown>),
    previous,
  };
}

export async function deleteCalendarEvent(params: {
  userId: string;
  eventId: string;
}): Promise<void> {
  const admin = createAdminClient();
  const { error } = await admin
    .from("calendar_events")
    .delete()
    .eq("id", params.eventId)
    .eq("user_id", params.userId);

  if (error) {
    throw new Error(`No se pudo eliminar el evento: ${error.message}`);
  }
}

export async function deleteCalendarSeries(params: {
  userId: string;
  recurrenceGroupId: string;
}): Promise<void> {
  const admin = createAdminClient();
  const { error } = await admin
    .from("calendar_events")
    .delete()
    .eq("recurrence_group_id", params.recurrenceGroupId)
    .eq("user_id", params.userId);

  if (error) {
    throw new Error(`No se pudo eliminar la serie recurrente: ${error.message}`);
  }
}

export async function upsertCalendarEventBySourceRef(params: {
  userId: string;
  sourceRef: string;
  input: CreateCalendarEventInput;
}): Promise<CalendarEvent> {
  const admin = createAdminClient();
  const { data: existing } = await admin
    .from("calendar_events")
    .select("id")
    .eq("user_id", params.userId)
    .eq("source_ref", params.sourceRef)
    .maybeSingle();

  if (existing?.id) {
    const { event } = await updateCalendarEvent({
      userId: params.userId,
      eventId: String(existing.id),
      patch: {
        title: params.input.title,
        startsAtIso: params.input.startsAtIso,
        endsAtIso: params.input.endsAtIso,
        allDay: params.input.allDay,
        category: params.input.category,
        location: params.input.location,
        notes: params.input.notes,
        status: params.input.status ?? "CONFIRMED",
        reminderMinutesBefore: params.input.reminderMinutesBefore,
      },
    });
    return event;
  }

  return createCalendarEvent({
    userId: params.userId,
    input: {
      ...params.input,
      sourceRef: params.sourceRef,
    },
  });
}
