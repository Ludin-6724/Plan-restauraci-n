import type { JournalEntry } from "@/lib/types";
import type { JournalSermonBlock } from "@/features/diario/constants";
import type {
  ResponsibilityHorizon,
  ResponsibilityItem,
} from "../types";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_MONTH_RE = /^\d{4}-\d{2}$/;

export function sanitizeIsoDate(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  return ISO_DATE_RE.test(trimmed) ? trimmed : null;
}

export function sanitizeIsoMonth(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  return ISO_MONTH_RE.test(trimmed) ? trimmed : null;
}

export function addDaysIsoUtc(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, (m ?? 1) - 1, (d ?? 1) + deltaDays, 12, 0, 0));
  return dt.toISOString().slice(0, 10);
}

/** Returns Monday (`YYYY-MM-DD`) of the ISO week containing `ymd`. */
export function mondayOfIsoWeek(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, (m ?? 1) - 1, d ?? 1, 12, 0, 0));
  const day = dt.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  dt.setUTCDate(dt.getUTCDate() + diff);
  return dt.toISOString().slice(0, 10);
}

/** Returns Sunday (`YYYY-MM-DD`) of the ISO week containing `ymd`. */
export function sundayOfIsoWeek(ymd: string): string {
  return addDaysIsoUtc(mondayOfIsoWeek(ymd), 6);
}

export function formatShortDateEs(ymd: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (!m) return ymd;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0));
  return new Intl.DateTimeFormat("es-MX", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
  }).format(dt);
}

export function formatMonthLabelEs(ym: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(ym.trim());
  if (!m) return ym;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, 15, 12, 0, 0));
  const raw = new Intl.DateTimeFormat("es-MX", {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  }).format(dt);
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

export interface NormalizedResponsibilitySchedule {
  horizon: ResponsibilityHorizon;
  dueDate: string | null;
  targetWeekStart: string | null;
  targetMonth: string | null;
}

/**
 * Normalizes horizon + date anchors deterministically:
 * - No horizon & no dueDate -> "season" (Responsabilidades de la temporada)
 * - Explicit dueDate -> populates targetWeekStart/targetMonth and upgrades "season" horizon cleanly
 * - "today" without dueDate -> anchors dueDate = todayYmd
 * - "week" without dueDate -> anchors targetWeekStart = Monday of current week
 * - "month" without dueDate -> anchors targetMonth = YYYY-MM of current month
 */
export function normalizeResponsibilitySchedule(
  input: {
    horizon?: ResponsibilityHorizon | null;
    dueDate?: string | null;
    targetWeekStart?: string | null;
    targetMonth?: string | null;
  },
  todayYmd: string
): NormalizedResponsibilitySchedule {
  const cleanDue = sanitizeIsoDate(input.dueDate);
  const cleanWeek = sanitizeIsoDate(input.targetWeekStart);
  const cleanMonth = sanitizeIsoMonth(input.targetMonth);
  const currentWeekEnd = sundayOfIsoWeek(todayYmd);
  const currentMonth = todayYmd.slice(0, 7);

  if (cleanDue) {
    let resolvedHorizon = input.horizon ?? null;
    if (!resolvedHorizon || resolvedHorizon === "season") {
      if (cleanDue <= todayYmd) resolvedHorizon = "today";
      else if (cleanDue <= currentWeekEnd) resolvedHorizon = "week";
      else resolvedHorizon = "month";
    }
    return {
      horizon: resolvedHorizon,
      dueDate: cleanDue,
      targetWeekStart: mondayOfIsoWeek(cleanDue),
      targetMonth: cleanDue.slice(0, 7),
    };
  }

  const horizon: ResponsibilityHorizon = input.horizon ?? "season";

  if (horizon === "today") {
    return {
      horizon: "today",
      dueDate: todayYmd,
      targetWeekStart: mondayOfIsoWeek(todayYmd),
      targetMonth: currentMonth,
    };
  }

  if (horizon === "week") {
    const weekStart = cleanWeek ? mondayOfIsoWeek(cleanWeek) : mondayOfIsoWeek(todayYmd);
    return {
      horizon: "week",
      dueDate: null,
      targetWeekStart: weekStart,
      targetMonth: weekStart.slice(0, 7),
    };
  }

  if (horizon === "month") {
    return {
      horizon: "month",
      dueDate: null,
      targetWeekStart: null,
      targetMonth: cleanMonth ?? currentMonth,
    };
  }

  return {
    horizon: "season",
    dueDate: null,
    targetWeekStart: null,
    targetMonth: null,
  };
}

export interface ResponsibilityBuckets {
  overdue: ResponsibilityItem[];
  today: ResponsibilityItem[];
  week: ResponsibilityItem[];
  month: ResponsibilityItem[];
  season: ResponsibilityItem[];
  upcoming: ResponsibilityItem[];
  completedToday: ResponsibilityItem[];
  completed: ResponsibilityItem[];
  activeTotal: number;
  todayTotal: number;
}

function sortPending(items: ResponsibilityItem[]): ResponsibilityItem[] {
  return [...items].sort((a, b) => {
    if (a.due_date && b.due_date && a.due_date !== b.due_date) {
      return a.due_date.localeCompare(b.due_date);
    }
    if (a.due_date && !b.due_date) return -1;
    if (!a.due_date && b.due_date) return 1;
    return b.created_at.localeCompare(a.created_at);
  });
}

/**
 * Classifies responsibilities deterministically for `/diario?tab=hacer`,
 * `/calendario`, and Colibri's hydrated context block.
 */
export function bucketResponsibilities(
  items: readonly ResponsibilityItem[],
  todayYmd: string
): ResponsibilityBuckets {
  const currentWeekStart = mondayOfIsoWeek(todayYmd);
  const currentWeekEnd = sundayOfIsoWeek(todayYmd);
  const currentMonth = todayYmd.slice(0, 7);

  const overdue: ResponsibilityItem[] = [];
  const today: ResponsibilityItem[] = [];
  const week: ResponsibilityItem[] = [];
  const month: ResponsibilityItem[] = [];
  const season: ResponsibilityItem[] = [];
  const upcoming: ResponsibilityItem[] = [];
  const completed: ResponsibilityItem[] = [];
  const completedToday: ResponsibilityItem[] = [];

  for (const item of items) {
    if (item.status === "archived") continue;

    if (item.status === "done") {
      completed.push(item);
      const doneStamp = item.completed_at ?? item.updated_at;
      if (doneStamp && doneStamp.slice(0, 10) === todayYmd) {
        completedToday.push(item);
      }
      continue;
    }

    // Pending items
    if (item.due_date) {
      if (item.due_date < todayYmd) {
        overdue.push(item);
      } else if (item.due_date === todayYmd) {
        today.push(item);
      } else if (item.due_date <= currentWeekEnd) {
        week.push(item);
      } else if (item.due_date.slice(0, 7) === currentMonth) {
        month.push(item);
      } else {
        upcoming.push(item);
      }
      continue;
    }

    // Undated pending items
    if (item.horizon === "today") {
      today.push(item);
    } else if (item.horizon === "week") {
      if (!item.target_week_start || item.target_week_start <= currentWeekStart) {
        week.push(item);
      } else {
        upcoming.push(item);
      }
    } else if (item.horizon === "month") {
      if (!item.target_month || item.target_month <= currentMonth) {
        month.push(item);
      } else {
        upcoming.push(item);
      }
    } else {
      season.push(item);
    }
  }

  completed.sort((a, b) =>
    (b.completed_at ?? b.updated_at).localeCompare(a.completed_at ?? a.updated_at)
  );
  completedToday.sort((a, b) =>
    (b.completed_at ?? b.updated_at).localeCompare(a.completed_at ?? a.updated_at)
  );

  const sortedOverdue = sortPending(overdue);
  const sortedToday = sortPending(today);
  const sortedWeek = sortPending(week);
  const sortedMonth = sortPending(month);
  const sortedSeason = sortPending(season);
  const sortedUpcoming = sortPending(upcoming);

  const activeTotal =
    sortedOverdue.length +
    sortedToday.length +
    sortedWeek.length +
    sortedMonth.length +
    sortedSeason.length +
    sortedUpcoming.length;

  return {
    overdue: sortedOverdue,
    today: sortedToday,
    week: sortedWeek,
    month: sortedMonth,
    season: sortedSeason,
    upcoming: sortedUpcoming,
    completedToday,
    completed,
    activeTotal,
    todayTotal: sortedOverdue.length + sortedToday.length,
  };
}

function formatLine(item: ResponsibilityItem): string {
  const parts: string[] = [
    `[${item.id.slice(0, 8)}|${item.horizon}|${item.category}]`,
    item.title,
  ];
  const meta: string[] = [];
  if (item.due_date) meta.push(`fecha=${item.due_date}`);
  if (item.source_journal_date) meta.push(`diario=${item.source_journal_date}`);
  if (item.notes.trim()) meta.push(`nota="${item.notes.trim().slice(0, 90)}"`);
  if (meta.length > 0) parts.push(`(${meta.join(", ")})`);
  return `- ${parts.join(" ")}`;
}

/**
 * Formats pre-bucketed responsibilities for Colibri's dynamic system prompt so
 * questions like "¿qué responsabilidades tengo hoy por hacer?" are answered
 * with 100% deterministic accuracy.
 */
export function formatResponsibilitiesContextLines(
  items: readonly ResponsibilityItem[],
  todayYmd: string,
  compact = false
): string[] {
  const buckets = bucketResponsibilities(items, todayYmd);
  const maxPerBucket = compact ? 6 : 15;

  if (buckets.activeTotal === 0 && buckets.completedToday.length === 0) {
    return ["USER_RESPONSIBILITIES (/diario -> Por hacer): none"];
  }

  const sections: string[] = [
    `USER_RESPONSIBILITIES (/diario -> Por hacer, today=${todayYmd}, active_total=${buckets.activeTotal}, today_and_overdue=${buckets.todayTotal}):`,
  ];

  if (buckets.overdue.length > 0) {
    sections.push(
      `OVERDUE (atrasadas, pendientes de días previos):\n${buckets.overdue
        .slice(0, maxPerBucket)
        .map(formatLine)
        .join("\n")}`
    );
  }
  if (buckets.today.length > 0) {
    sections.push(
      `TODAY (hoy ${todayYmd}):\n${buckets.today
        .slice(0, maxPerBucket)
        .map(formatLine)
        .join("\n")}`
    );
  } else {
    sections.push(`TODAY (hoy ${todayYmd}): none`);
  }
  if (buckets.week.length > 0) {
    sections.push(
      `THIS_WEEK (esta semana ${mondayOfIsoWeek(todayYmd)}..${sundayOfIsoWeek(todayYmd)}):\n${buckets.week
        .slice(0, maxPerBucket)
        .map(formatLine)
        .join("\n")}`
    );
  }
  if (buckets.month.length > 0) {
    sections.push(
      `THIS_MONTH (este mes ${todayYmd.slice(0, 7)}):\n${buckets.month
        .slice(0, maxPerBucket)
        .map(formatLine)
        .join("\n")}`
    );
  }
  if (buckets.season.length > 0) {
    sections.push(
      `SEASON (responsabilidades de la temporada — sin fecha fija):\n${buckets.season
        .slice(0, maxPerBucket)
        .map(formatLine)
        .join("\n")}`
    );
  }
  if (buckets.upcoming.length > 0 && !compact) {
    sections.push(
      `UPCOMING (fechas futuras):\n${buckets.upcoming
        .slice(0, 8)
        .map(formatLine)
        .join("\n")}`
    );
  }
  if (buckets.completedToday.length > 0) {
    sections.push(
      `COMPLETED_TODAY:\n${buckets.completedToday
        .slice(0, 8)
        .map((i) => `- [${i.id.slice(0, 8)}] ${i.title} (HECHA)`)
        .join("\n")}`
    );
  }

  return sections;
}

const REFLECTION_STARTER_HEADINGS = new Set([
  "donde vi la gracia de dios hoy",
  "que aprendi hoy que podria edificar a otros",
  "oracion honesta de cierre",
  "la lucha de hoy y la verdad que vencio",
]);

function normalizeHeadingProbe(line: string): string {
  return line
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Strips inline HTML alignment wrappers (e.g. `<h2 align="center">…</h2>`,
 * `<p align="center">…</p>`) and common Markdown syntax into clean plain text.
 */
export function stripRichTextToPlain(raw: string): string {
  return raw
    .replace(/<\/(?:h[1-6]|p|div|li|blockquote)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/?[a-z][^>]*>/gi, "")
    .replace(/\\$/gm, "")
    .replace(/^#+\s*/gm, "")
    .replace(/^>\s?/gm, "")
    .replace(/^[-*•]\s+/gm, "")
    .replace(/\*\*|__|\*|_/g, "")
    .replace(/^---+$/gm, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function firstActionSentence(text: string, max = 110): string {
  const plain = stripRichTextToPlain(text);
  if (!plain) return "";
  const lines = plain
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return "";

  const candidate =
    lines.length > 1 && REFLECTION_STARTER_HEADINGS.has(normalizeHeadingProbe(lines[0]!))
      ? lines[1]!
      : lines[0]!;

  const firstBreak = candidate.split(/[.!?]/)[0]?.trim() || candidate;
  return firstBreak.length > max
    ? `${firstBreak.slice(0, max - 1).trimEnd()}…`
    : firstBreak;
}

/**
 * Pre-fills a responsibility draft from a journal entry (or specific block).
 * Suggests a sensible default horizon based on the source block:
 * - `manana_hare` -> `today`
 * - `weekly_notes` -> `week`
 * - `reflection` / `verdad` / `gracias` / `all` -> `season` (easily changed in 1 tap)
 */
export function buildResponsibilityDraftFromJournal(
  entry: Pick<
    JournalEntry,
    "date" | "title" | "gracias" | "verdad" | "manana_hare" | "reflection" | "weekly_notes"
  >,
  focusBlock: JournalSermonBlock = "manana_hare"
): { title: string; notes: string; suggestedHorizon: ResponsibilityHorizon } {
  const cleanManana = stripRichTextToPlain(entry.manana_hare ?? "");
  const cleanWeekly = stripRichTextToPlain(entry.weekly_notes ?? "");
  const cleanReflection = stripRichTextToPlain(entry.reflection ?? "");
  const cleanVerdad = stripRichTextToPlain(entry.verdad ?? "");
  const cleanGracias = stripRichTextToPlain(entry.gracias ?? "");

  if (focusBlock === "manana_hare" && cleanManana) {
    return {
      title: firstActionSentence(cleanManana),
      notes: cleanManana.length > 110 ? cleanManana.slice(0, 500) : "",
      suggestedHorizon: "today",
    };
  }
  if (focusBlock === "weekly_notes" && cleanWeekly) {
    return {
      title: firstActionSentence(cleanWeekly),
      notes: cleanWeekly.length > 110 ? cleanWeekly.slice(0, 500) : "",
      suggestedHorizon: "week",
    };
  }
  if (focusBlock === "reflection" && cleanReflection) {
    return {
      title: firstActionSentence(cleanReflection),
      notes: cleanReflection.slice(0, 500),
      suggestedHorizon: "season",
    };
  }
  if (focusBlock === "verdad" && cleanVerdad) {
    return {
      title: firstActionSentence(cleanVerdad),
      notes: cleanVerdad.length > 110 ? cleanVerdad.slice(0, 500) : "",
      suggestedHorizon: "season",
    };
  }
  if (focusBlock === "gracias" && cleanGracias) {
    return {
      title: firstActionSentence(cleanGracias),
      notes: cleanGracias.length > 110 ? cleanGracias.slice(0, 500) : "",
      suggestedHorizon: "season",
    };
  }

  // Fallback for "all" or empty focused block
  if (cleanManana) {
    return {
      title: firstActionSentence(cleanManana),
      notes: cleanManana.length > 110 ? cleanManana.slice(0, 500) : "",
      suggestedHorizon: "today",
    };
  }
  if (cleanWeekly) {
    return {
      title: firstActionSentence(cleanWeekly),
      notes: cleanWeekly.length > 110 ? cleanWeekly.slice(0, 500) : "",
      suggestedHorizon: "week",
    };
  }
  if (entry.title?.trim()) {
    return {
      title: stripRichTextToPlain(entry.title).slice(0, 110),
      notes: cleanReflection.slice(0, 400),
      suggestedHorizon: "season",
    };
  }
  if (cleanReflection) {
    return {
      title: firstActionSentence(cleanReflection),
      notes: cleanReflection.slice(0, 400),
      suggestedHorizon: "season",
    };
  }

  return {
    title: "",
    notes: "",
    suggestedHorizon: "today",
  };
}
