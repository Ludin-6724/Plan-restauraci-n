import { createAdminClient } from "@/lib/supabase/admin";
import type { CalendarCategory } from "@/features/calendar/types";
import type {
  CreateResponsibilityInput,
  ResponsibilityHorizon,
  ResponsibilityItem,
  ResponsibilityJournalBlock,
  ResponsibilitySource,
  ResponsibilityStatus,
  UpdateResponsibilityInput,
} from "../types";
import {
  normalizeResponsibilitySchedule,
  sanitizeIsoDate,
} from "../utils/responsibility-buckets";

const RESPONSIBILITY_SELECT = [
  "id",
  "user_id",
  "title",
  "notes",
  "horizon",
  "due_date",
  "target_week_start",
  "target_month",
  "category",
  "status",
  "source_journal_id",
  "source_journal_date",
  "source_journal_block",
  "source",
  "completed_at",
  "created_at",
  "updated_at",
].join(", ");

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function mapRow(row: Record<string, unknown>): ResponsibilityItem {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    title: String(row.title ?? ""),
    notes: String(row.notes ?? ""),
    horizon: (row.horizon as ResponsibilityHorizon) || "season",
    due_date: row.due_date ? String(row.due_date).slice(0, 10) : null,
    target_week_start: row.target_week_start
      ? String(row.target_week_start).slice(0, 10)
      : null,
    target_month: row.target_month ? String(row.target_month).slice(0, 7) : null,
    category: (row.category as CalendarCategory) || "personal",
    status: (row.status as ResponsibilityStatus) || "pending",
    source_journal_id: row.source_journal_id ? String(row.source_journal_id) : null,
    source_journal_date: row.source_journal_date
      ? String(row.source_journal_date).slice(0, 10)
      : null,
    source_journal_block:
      (row.source_journal_block as ResponsibilityJournalBlock) || "",
    source: (row.source as ResponsibilitySource) || "MANUAL",
    completed_at: row.completed_at ? String(row.completed_at) : null,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

function isMissingTableError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  if (err.code === "42P01" || err.code === "PGRST205") return true;
  const msg = (err.message ?? "").toLowerCase();
  return msg.includes("journal_responsibilities") && msg.includes("does not exist");
}

export async function listResponsibilities(params: {
  userId: string;
  includeDone?: boolean;
  includeArchived?: boolean;
  limit?: number;
}): Promise<ResponsibilityItem[]> {
  const admin = createAdminClient();
  const statuses: ResponsibilityStatus[] = ["pending"];
  if (params.includeDone !== false) statuses.push("done");
  if (params.includeArchived) statuses.push("archived");

  const { data, error } = await admin
    .from("journal_responsibilities")
    .select(RESPONSIBILITY_SELECT)
    .eq("user_id", params.userId)
    .in("status", statuses)
    .order("due_date", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: false })
    .limit(params.limit ?? 250);

  if (error) {
    if (isMissingTableError(error)) {
      return [];
    }
    throw new Error(`No se pudieron cargar las responsabilidades: ${error.message}`);
  }

  return ((data ?? []) as unknown as Array<Record<string, unknown>>).map(mapRow);
}

export async function getResponsibilityById(params: {
  userId: string;
  id: string;
}): Promise<ResponsibilityItem | null> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("journal_responsibilities")
    .select(RESPONSIBILITY_SELECT)
    .eq("id", params.id)
    .eq("user_id", params.userId)
    .maybeSingle();

  if (error) {
    throw new Error(`No se pudo consultar la responsabilidad: ${error.message}`);
  }
  return data ? mapRow(data as unknown as Record<string, unknown>) : null;
}

/**
 * Resolves a safe `source_journal_id` owned by `userId`. If the journal entry
 * has not yet flushed to `public.journal_entries` (client debounce), returns null
 * while preserving `source_journal_date` so creation never fails on FK constraint.
 */
async function resolveVerifiedJournalId(params: {
  userId: string;
  candidateId?: string | null;
  sourceDate?: string | null;
}): Promise<string | null> {
  const admin = createAdminClient();
  const candidate = params.candidateId?.trim() || null;
  if (candidate && UUID_RE.test(candidate)) {
    const { data } = await admin
      .from("journal_entries")
      .select("id")
      .eq("id", candidate)
      .eq("user_id", params.userId)
      .maybeSingle();
    if (data?.id) return String(data.id);
  }
  if (params.sourceDate) {
    const { data } = await admin
      .from("journal_entries")
      .select("id")
      .eq("user_id", params.userId)
      .eq("date", params.sourceDate)
      .maybeSingle();
    if (data?.id) return String(data.id);
  }
  return null;
}

export async function createResponsibility(params: {
  userId: string;
  input: CreateResponsibilityInput;
  todayYmd: string;
}): Promise<ResponsibilityItem> {
  const { userId, input, todayYmd } = params;
  const title = input.title.trim();
  if (!title) {
    throw new Error("El título de la responsabilidad es obligatorio.");
  }

  const schedule = normalizeResponsibilitySchedule(
    {
      horizon: input.horizon,
      dueDate: input.dueDate,
      targetWeekStart: input.targetWeekStart,
      targetMonth: input.targetMonth,
    },
    todayYmd
  );

  const sourceDate = sanitizeIsoDate(input.sourceJournalDate);
  const verifiedJournalId =
    input.sourceJournalId || sourceDate
      ? await resolveVerifiedJournalId({
          userId,
          candidateId: input.sourceJournalId,
          sourceDate,
        })
      : null;

  const status: ResponsibilityStatus = input.status ?? "pending";
  const completedAt = status === "done" ? new Date().toISOString() : null;

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("journal_responsibilities")
    .insert({
      user_id: userId,
      title: title.slice(0, 200),
      notes: (input.notes ?? "").trim().slice(0, 1500),
      horizon: schedule.horizon,
      due_date: schedule.dueDate,
      target_week_start: schedule.targetWeekStart,
      target_month: schedule.targetMonth,
      category: input.category ?? "personal",
      status,
      source_journal_id: verifiedJournalId,
      source_journal_date: sourceDate,
      source_journal_block: input.sourceJournalBlock ?? "",
      source: input.source ?? (sourceDate ? "DIARIO" : "MANUAL"),
      completed_at: completedAt,
    })
    .select(RESPONSIBILITY_SELECT)
    .single();

  if (error || !data) {
    throw new Error(
      `No se pudo guardar la responsabilidad: ${error?.message ?? "error"}`
    );
  }

  return mapRow(data as unknown as Record<string, unknown>);
}

export async function updateResponsibility(params: {
  userId: string;
  id: string;
  patch: UpdateResponsibilityInput;
  todayYmd: string;
}): Promise<{ item: ResponsibilityItem; previous: ResponsibilityItem }> {
  const { userId, id, patch, todayYmd } = params;
  const previous = await getResponsibilityById({ userId, id });
  if (!previous) {
    throw new Error("No se encontró la responsabilidad seleccionada.");
  }

  const scheduleTouched =
    patch.horizon !== undefined ||
    patch.dueDate !== undefined ||
    patch.targetWeekStart !== undefined ||
    patch.targetMonth !== undefined;

  let scheduleFields: Partial<{
    horizon: ResponsibilityHorizon;
    due_date: string | null;
    target_week_start: string | null;
    target_month: string | null;
  }> = {};

  if (scheduleTouched) {
    // If horizon explicitly changed to week/month/season without providing a new dueDate,
    // clear previous fixed due_date so moving from "today" -> "season" truly unschedules it.
    const nextHorizon = patch.horizon ?? previous.horizon;
    const nextDueDate =
      patch.dueDate !== undefined
        ? patch.dueDate
        : patch.horizon !== undefined && patch.horizon !== previous.horizon
          ? null
          : previous.due_date;

    const normalized = normalizeResponsibilitySchedule(
      {
        horizon: nextHorizon,
        dueDate: nextDueDate,
        targetWeekStart:
          patch.targetWeekStart !== undefined
            ? patch.targetWeekStart
            : patch.horizon === "week" && previous.horizon !== "week"
              ? null
              : previous.target_week_start,
        targetMonth:
          patch.targetMonth !== undefined
            ? patch.targetMonth
            : patch.horizon === "month" && previous.horizon !== "month"
              ? null
              : previous.target_month,
      },
      todayYmd
    );

    scheduleFields = {
      horizon: normalized.horizon,
      due_date: normalized.dueDate,
      target_week_start: normalized.targetWeekStart,
      target_month: normalized.targetMonth,
    };
  }

  const nextStatus = patch.status ?? previous.status;
  let completedAt = previous.completed_at;
  if (patch.status !== undefined && patch.status !== previous.status) {
    completedAt = patch.status === "done" ? new Date().toISOString() : null;
  }

  const updatePayload: Record<string, unknown> = {
    ...(patch.title !== undefined
      ? { title: patch.title.trim().slice(0, 200) }
      : {}),
    ...(patch.notes !== undefined
      ? { notes: patch.notes.trim().slice(0, 1500) }
      : {}),
    ...(patch.category !== undefined ? { category: patch.category } : {}),
    status: nextStatus,
    completed_at: completedAt,
    ...scheduleFields,
  };

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("journal_responsibilities")
    .update(updatePayload)
    .eq("id", id)
    .eq("user_id", userId)
    .select(RESPONSIBILITY_SELECT)
    .single();

  if (error || !data) {
    throw new Error(
      `No se pudo actualizar la responsabilidad: ${error?.message ?? "error"}`
    );
  }

  return {
    item: mapRow(data as unknown as Record<string, unknown>),
    previous,
  };
}

export async function deleteResponsibility(params: {
  userId: string;
  id: string;
}): Promise<void> {
  const admin = createAdminClient();
  const { error } = await admin
    .from("journal_responsibilities")
    .delete()
    .eq("id", params.id)
    .eq("user_id", params.userId);

  if (error) {
    throw new Error(`No se pudo eliminar la responsabilidad: ${error.message}`);
  }
}
