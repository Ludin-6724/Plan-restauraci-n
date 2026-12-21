export const CALENDAR_CATEGORIES = [
  "empresa",
  "personal",
  "salud",
  "espiritual",
  "finanzas",
  "enfoque",
] as const;

export type CalendarCategory = (typeof CALENDAR_CATEGORIES)[number];

export const CALENDAR_EVENT_STATUSES = [
  "CONFIRMED",
  "COMPLETED",
  "CANCELLED",
] as const;

export type CalendarEventStatus = (typeof CALENDAR_EVENT_STATUSES)[number];

export const CALENDAR_REMINDER_STATUSES = [
  "NONE",
  "PENDING",
  "PROCESSING",
  "SENT",
  "SKIPPED",
] as const;

export type CalendarReminderStatus = (typeof CALENDAR_REMINDER_STATUSES)[number];

export type CalendarEventSource = "MANUAL" | "AGENT";

export interface CalendarEvent {
  id: string;
  user_id: string;
  title: string;
  starts_at: string;
  ends_at: string;
  all_day: boolean;
  category: CalendarCategory;
  location: string;
  notes: string;
  status: CalendarEventStatus;
  reminder_minutes_before: number | null;
  remind_at: string | null;
  reminder_status: CalendarReminderStatus;
  reminded_at: string | null;
  recurrence_group_id: string | null;
  source: CalendarEventSource;
  source_ref?: string | null;
  created_at: string;
  updated_at: string;
}

export interface CreateCalendarEventInput {
  title: string;
  startsAtIso: string;
  endsAtIso: string;
  allDay?: boolean;
  category?: CalendarCategory;
  location?: string;
  notes?: string;
  status?: CalendarEventStatus;
  reminderMinutesBefore?: number | null;
  source?: CalendarEventSource;
  sourceRef?: string | null;
  recurrenceGroupId?: string | null;
}

export interface UpdateCalendarEventInput {
  title?: string;
  startsAtIso?: string;
  endsAtIso?: string;
  allDay?: boolean;
  category?: CalendarCategory;
  location?: string;
  notes?: string;
  status?: CalendarEventStatus;
  reminderMinutesBefore?: number | null;
}

export interface CalendarCategoryMeta {
  id: CalendarCategory;
  label: string;
  shortLabel: string;
  dotColor: string;
  accentBorder: string;
  tintBg: string;
}

/**
 * Theme-safe category metadata:
 * Uses vibrant semantic dot + subtle translucent tint + `text-ink` so labels
 * preserve high contrast across all 7 runtime themes (including light `blanco`).
 */
export const CALENDAR_CATEGORY_META: Record<CalendarCategory, CalendarCategoryMeta> = {
  empresa: {
    id: "empresa",
    label: "Empresa",
    shortLabel: "Empresa",
    dotColor: "#38bdf8",
    accentBorder: "rgba(56, 189, 248, 0.55)",
    tintBg: "rgba(56, 189, 248, 0.14)",
  },
  personal: {
    id: "personal",
    label: "Personal",
    shortLabel: "Personal",
    dotColor: "#a78bfa",
    accentBorder: "rgba(167, 139, 250, 0.55)",
    tintBg: "rgba(167, 139, 250, 0.14)",
  },
  salud: {
    id: "salud",
    label: "Salud",
    shortLabel: "Salud",
    dotColor: "#34d399",
    accentBorder: "rgba(52, 211, 153, 0.55)",
    tintBg: "rgba(52, 211, 153, 0.14)",
  },
  espiritual: {
    id: "espiritual",
    label: "Espiritual",
    shortLabel: "Fe",
    dotColor: "#eab308",
    accentBorder: "rgba(234, 179, 8, 0.55)",
    tintBg: "rgba(234, 179, 8, 0.14)",
  },
  finanzas: {
    id: "finanzas",
    label: "Finanzas",
    shortLabel: "Finanzas",
    dotColor: "#f59e0b",
    accentBorder: "rgba(245, 158, 11, 0.55)",
    tintBg: "rgba(245, 158, 11, 0.14)",
  },
  enfoque: {
    id: "enfoque",
    label: "Enfoque",
    shortLabel: "Enfoque",
    dotColor: "#22c55e",
    accentBorder: "rgba(34, 197, 94, 0.55)",
    tintBg: "rgba(34, 197, 94, 0.14)",
  },
};

export const CALENDAR_REMINDER_PRESETS: Array<{ value: number | null; label: string }> = [
  { value: null, label: "Sin aviso" },
  { value: 0, label: "A la hora" },
  { value: 15, label: "15 min antes" },
  { value: 30, label: "30 min antes" },
  { value: 60, label: "1 hora antes" },
  { value: 1440, label: "1 día antes" },
];

export const CALENDAR_DURATION_PRESETS: Array<{ minutes: number; label: string }> = [
  { minutes: 30, label: "30 min" },
  { minutes: 60, label: "1 hora" },
  { minutes: 90, label: "1h 30m" },
  { minutes: 120, label: "2 horas" },
];

export function formatReminderLabel(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined) return "Sin aviso";
  if (minutes === 0) return "A la hora exacta";
  if (minutes < 60) return `${minutes} min antes`;
  if (minutes === 60) return "1 hora antes";
  if (minutes % 1440 === 0) {
    const days = minutes / 1440;
    return days === 1 ? "1 día antes" : `${days} días antes`;
  }
  if (minutes % 60 === 0) return `${minutes / 60} horas antes`;
  return `${minutes} min antes`;
}
