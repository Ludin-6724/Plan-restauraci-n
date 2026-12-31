import type { CalendarEvent } from "../types";
import type {
  ResponsibilityHorizon,
  ResponsibilityItem,
} from "@/features/responsibilities/types";
import { mondayOfIsoWeek } from "@/features/responsibilities/utils/responsibility-buckets";
import { combineLocalDateAndTimeToIso } from "./calendar-math";

export interface ResponsibilityCalendarItemMeta {
  id: string;
  responsibilityId: string;
  horizon: ResponsibilityHorizon;
  dueDateYmd: string;
  isOverdue: boolean;
  isDone: boolean;
  sourceJournalDate: string | null;
}

export interface ResponsibilityCalendarProjectedItem {
  event: CalendarEvent;
  meta: ResponsibilityCalendarItemMeta;
}

/**
 * Projects dated responsibilities (`due_date !== null`) into synthetic all-day
 * CalendarEvents across `[windowStartYmd, windowEndYmd]` with zero duplicate DB rows.
 */
export function buildResponsibilityCalendarItems(
  items: readonly ResponsibilityItem[],
  windowStartYmd: string,
  windowEndYmd: string,
  todayYmd: string
): ResponsibilityCalendarProjectedItem[] {
  const projected: ResponsibilityCalendarProjectedItem[] = [];

  for (const item of items) {
    if (item.status === "archived") continue;
    if (!item.due_date) continue;
    if (item.due_date < windowStartYmd || item.due_date > windowEndYmd) {
      continue;
    }

    const id = `resp-proj:${item.id}`;
    const startsAt = combineLocalDateAndTimeToIso(item.due_date, "00:00");
    const endsAt = combineLocalDateAndTimeToIso(item.due_date, "23:59");
    const isDone = item.status === "done";
    const isOverdue = !isDone && item.due_date < todayYmd;

    const noteParts = [
      item.notes.trim() || null,
      item.source_journal_date
        ? `Nacida en tu diario el ${item.source_journal_date}`
        : null,
    ].filter(Boolean);

    projected.push({
      event: {
        id,
        user_id: item.user_id,
        title: item.title,
        starts_at: startsAt,
        ends_at: endsAt,
        all_day: true,
        category: item.category,
        location: "",
        notes: noteParts.join(" · "),
        status: isDone ? "COMPLETED" : "CONFIRMED",
        reminder_minutes_before: null,
        remind_at: null,
        reminder_status: "NONE",
        reminded_at: null,
        recurrence_group_id: null,
        source: item.source === "AGENT" ? "AGENT" : "MANUAL",
        source_ref: `resp:${item.id}`,
        created_at: item.created_at,
        updated_at: item.updated_at,
      },
      meta: {
        id,
        responsibilityId: item.id,
        horizon: item.horizon,
        dueDateYmd: item.due_date,
        isOverdue,
        isDone,
        sourceJournalDate: item.source_journal_date,
      },
    });
  }

  return projected;
}

/**
 * Merges real `calendar_events` with projected dated responsibilities cleanly.
 */
export function mergeCalendarWithResponsibilities(
  calendarEvents: readonly CalendarEvent[],
  projectedItems: readonly ResponsibilityCalendarProjectedItem[]
): {
  mergedEvents: CalendarEvent[];
  responsibilityMetaByEventId: Record<string, ResponsibilityCalendarItemMeta>;
} {
  const responsibilityMetaByEventId: Record<
    string,
    ResponsibilityCalendarItemMeta
  > = {};
  const projectedEvents: CalendarEvent[] = [];

  for (const item of projectedItems) {
    responsibilityMetaByEventId[item.event.id] = item.meta;
    projectedEvents.push(item.event);
  }

  const mergedEvents = [...calendarEvents, ...projectedEvents].sort(
    (a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at)
  );

  return { mergedEvents, responsibilityMetaByEventId };
}

export interface UnscheduledHorizonResponsibilities {
  overdue: ResponsibilityItem[];
  week: ResponsibilityItem[];
  month: ResponsibilityItem[];
  season: ResponsibilityItem[];
  totalCount: number;
}

/**
 * Selects pending responsibilities that do NOT have a fixed day on the calendar grid
 * (plus overdue items from prior days) so they appear in `/calendario` under
 * "Responsabilidades de la temporada y horizonte".
 */
export function selectUnscheduledHorizonResponsibilities(
  items: readonly ResponsibilityItem[],
  params: {
    anchorDateYmd: string;
    todayYmd: string;
  }
): UnscheduledHorizonResponsibilities {
  const viewedWeekStart = mondayOfIsoWeek(params.anchorDateYmd);
  const viewedMonth = params.anchorDateYmd.slice(0, 7);

  const overdue: ResponsibilityItem[] = [];
  const week: ResponsibilityItem[] = [];
  const month: ResponsibilityItem[] = [];
  const season: ResponsibilityItem[] = [];

  for (const item of items) {
    if (item.status !== "pending") continue;

    if (item.due_date) {
      if (item.due_date < params.todayYmd) {
        overdue.push(item);
      }
      continue;
    }

    if (item.horizon === "week") {
      if (!item.target_week_start || item.target_week_start <= viewedWeekStart) {
        week.push(item);
      }
    } else if (item.horizon === "month") {
      if (!item.target_month || item.target_month <= viewedMonth) {
        month.push(item);
      }
    } else if (item.horizon === "season") {
      season.push(item);
    } else if (item.horizon === "today") {
      // Defensive fallback if a today item somehow lacks due_date
      week.push(item);
    }
  }

  overdue.sort((a, b) => (a.due_date ?? "").localeCompare(b.due_date ?? ""));
  const byNewest = (a: ResponsibilityItem, b: ResponsibilityItem) =>
    b.created_at.localeCompare(a.created_at);
  week.sort(byNewest);
  month.sort(byNewest);
  season.sort(byNewest);

  return {
    overdue,
    week,
    month,
    season,
    totalCount: overdue.length + week.length + month.length + season.length,
  };
}
