import type { JournalEntry, JournalMood, SermonIdea } from "@/lib/types";
import type { JournalSermonBlock } from "../constants";

function normalizeSearch(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function addDaysISO(dateISO: string, deltaDays: number): string {
  const [y, m, d] = dateISO.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d! + deltaDays, 12, 0, 0));
  return dt.toISOString().slice(0, 10);
}

/** Returns true when a journal entry contains meaningful user content. */
export function hasJournalContent(entry: Partial<JournalEntry> | null | undefined): boolean {
  if (!entry) return false;
  return Boolean(
    entry.title?.trim() ||
      entry.gracias?.trim() ||
      entry.verdad?.trim() ||
      entry.manana_hare?.trim() ||
      entry.reflection?.trim() ||
      entry.weekly_notes?.trim()
  );
}

/** Formats YYYY-MM-DD in warm Spanish prose, e.g. "Martes, 22 de diciembre". */
export function formatJournalDateLong(dateISO: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateISO.trim());
  if (!m) return dateISO;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0));
  const raw = new Intl.DateTimeFormat("es-MX", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(dt);
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

/** Formats YYYY-MM-DD compactly, e.g. "22 dic 2026". */
export function formatJournalDateShort(dateISO: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateISO.trim());
  if (!m) return dateISO;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0));
  return new Intl.DateTimeFormat("es-MX", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(dt);
}

/** Computes current consecutive journal streak (anchored on today or yesterday) and total days written. */
export function computeJournalStreak(
  entries: JournalEntry[],
  today: string
): { currentStreak: number; totalDays: number } {
  const validDates = new Set(entries.filter((e) => hasJournalContent(e)).map((e) => e.date));
  const totalDays = validDates.size;
  if (totalDays === 0) return { currentStreak: 0, totalDays: 0 };

  let cursor = validDates.has(today) ? today : addDaysISO(today, -1);
  if (!validDates.has(cursor)) return { currentStreak: 0, totalDays };

  let streak = 0;
  while (validDates.has(cursor)) {
    streak += 1;
    cursor = addDaysISO(cursor, -1);
  }
  return { currentStreak: streak, totalDays };
}

export type RibbonDay = {
  date: string;
  weekdayShort: string;
  dayNumber: number;
  isToday: boolean;
  isFuture: boolean;
  hasEntry: boolean;
  hasIdea: boolean;
  pinned: boolean;
};

/** Builds a 7-day navigation strip centered/ending cleanly around the selected date (never past today). */
export function buildWeekRibbon(
  selectedDate: string,
  today: string,
  entries: JournalEntry[],
  ideasByDate: Map<string, SermonIdea[]>
): RibbonDay[] {
  const entryByDate = new Map(entries.map((e) => [e.date, e]));
  // Anchor end of 7-day strip on today when selectedDate is within the last 6 days,
  // otherwise center selectedDate inside the 7-day window capped at today.
  const sixDaysAgo = addDaysISO(today, -6);
  let endDate = today;
  if (selectedDate < sixDaysAgo) {
    const candidateEnd = addDaysISO(selectedDate, 3);
    endDate = candidateEnd > today ? today : candidateEnd;
  }

  const out: RibbonDay[] = [];
  for (let offset = -6; offset <= 0; offset += 1) {
    const date = addDaysISO(endDate, offset);
    const [y, m, d] = date.split("-").map(Number);
    const dt = new Date(Date.UTC(y!, m! - 1, d!, 12, 0, 0));
    const wd = new Intl.DateTimeFormat("es-MX", {
      timeZone: "UTC",
      weekday: "short",
    })
      .format(dt)
      .replace(".", "");
    const entry = entryByDate.get(date);
    out.push({
      date,
      weekdayShort: wd.charAt(0).toUpperCase() + wd.slice(1, 3),
      dayNumber: d!,
      isToday: date === today,
      isFuture: date > today,
      hasEntry: hasJournalContent(entry),
      hasIdea: (ideasByDate.get(date)?.length ?? 0) > 0,
      pinned: Boolean(entry?.pinned),
    });
  }
  return out;
}

/** Shifts a YYYY-MM-DD date by deltaDays, clamped so it never goes past `maxDate`. */
export function shiftJournalDate(dateISO: string, deltaDays: number, maxDate: string): string {
  const next = addDaysISO(dateISO, deltaDays);
  return next > maxDate ? maxDate : next;
}

/** Indexes sermon ideas by source journal date (and resolves id matches onto their journal date). */
export function indexIdeasByJournal(
  ideas: SermonIdea[],
  entries: JournalEntry[]
): Map<string, SermonIdea[]> {
  const dateByEntryId = new Map(entries.map((e) => [e.id, e.date]));
  const byDate = new Map<string, SermonIdea[]>();

  for (const idea of ideas) {
    const date =
      idea.source_journal_date ||
      (idea.source_journal_id ? dateByEntryId.get(idea.source_journal_id) : undefined);
    if (!date) continue;
    const list = byDate.get(date) ?? [];
    list.push(idea);
    byDate.set(date, list);
  }

  for (const [date, list] of byDate) {
    byDate.set(
      date,
      [...list].sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    );
  }

  return byDate;
}

export type JournalFilterOptions = {
  query: string;
  mood: JournalMood | "all";
  onlyPinned: boolean;
  onlyWithIdeas: boolean;
};

/** Filters journal entries accent-insensitively and sorts newest first. */
export function filterJournalEntries(
  entries: JournalEntry[],
  ideasByDate: Map<string, SermonIdea[]>,
  filters: JournalFilterOptions
): JournalEntry[] {
  const q = normalizeSearch(filters.query.trim());
  return [...entries]
    .filter((entry) => {
      if (!hasJournalContent(entry)) return false;
      if (filters.onlyPinned && !entry.pinned) return false;
      if (filters.onlyWithIdeas && (ideasByDate.get(entry.date)?.length ?? 0) === 0) {
        return false;
      }
      if (filters.mood !== "all" && (entry.mood ?? "") !== filters.mood) {
        return false;
      }
      if (!q) return true;
      const linkedTitles = (ideasByDate.get(entry.date) ?? []).map((i) => i.title).join("\n");
      const hay = normalizeSearch(
        [
          entry.date,
          entry.title ?? "",
          entry.gracias,
          entry.verdad,
          entry.manana_hare,
          entry.reflection ?? "",
          entry.weekly_notes,
          linkedTitles,
        ].join("\n")
      );
      return hay.includes(q);
    })
    .sort((a, b) => b.date.localeCompare(a.date));
}

export type JournalMonthGroup = {
  monthKey: string;
  label: string;
  entries: JournalEntry[];
};

/** Groups sorted journal entries by year-month ("diciembre 2026"). */
export function groupEntriesByMonth(entries: JournalEntry[]): JournalMonthGroup[] {
  const groups: JournalMonthGroup[] = [];
  const byKey = new Map<string, JournalMonthGroup>();

  for (const entry of entries) {
    const key = entry.date.slice(0, 7);
    let grp = byKey.get(key);
    if (!grp) {
      const [y, m] = key.split("-").map(Number);
      const dt = new Date(Date.UTC(y!, (m ?? 1) - 1, 15, 12, 0, 0));
      const raw = new Intl.DateTimeFormat("es-MX", {
        timeZone: "UTC",
        month: "long",
        year: "numeric",
      }).format(dt);
      grp = {
        monthKey: key,
        label: raw.charAt(0).toUpperCase() + raw.slice(1),
        entries: [],
      };
      byKey.set(key, grp);
      groups.push(grp);
    }
    grp.entries.push(entry);
  }

  return groups;
}

function firstCleanSentence(text: string, max = 72): string {
  const plain = text
    .replace(/<\/(?:h[1-6]|p|div|li|blockquote)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/?[a-z][^>]*>/gi, "")
    .replace(/^#+\s*/gm, "")
    .replace(/^>\s?/gm, "")
    .replace(/\*\*|__|\*|_/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!plain) return "";
  const firstBreak = plain.split(/[.!?\n]/)[0]?.trim() || plain;
  return firstBreak.length > max ? `${firstBreak.slice(0, max - 1).trimEnd()}…` : firstBreak;
}

function toBlockquote(text: string): string {
  return text
    .trim()
    .split("\n")
    .map((line) => (line.trim() ? `> ${line}` : ">"))
    .join("\n");
}

/** Builds a clean, pre-filled sermon seed draft (title + Markdown body) from a journal entry or specific pillar. */
export function buildSermonDraftFromJournal(
  entry: Pick<
    JournalEntry,
    "date" | "title" | "gracias" | "verdad" | "manana_hare" | "reflection" | "weekly_notes"
  >,
  focusBlock: JournalSermonBlock = "all"
): { title: string; content: string } {
  const dateLabel = formatJournalDateShort(entry.date);
  const sections: string[] = [];

  const pushQuoted = (label: string, raw?: string) => {
    const clean = raw?.trim();
    if (!clean) return;
    sections.push(`**${label}**\n${toBlockquote(clean)}`);
  };

  if (focusBlock === "all") {
    pushQuoted("Verdad que elegí", entry.verdad);
    pushQuoted("Gratitud", entry.gracias);
    if (entry.reflection?.trim()) {
      sections.push(`## Reflexión del diario\n${entry.reflection.trim()}`);
    }
    pushQuoted("Nota semanal", entry.weekly_notes);
  } else if (focusBlock === "gracias") {
    pushQuoted("Gratitud", entry.gracias);
  } else if (focusBlock === "verdad") {
    pushQuoted("Verdad que elegí", entry.verdad);
  } else if (focusBlock === "manana_hare") {
    pushQuoted("Paso concreto", entry.manana_hare);
  } else if (focusBlock === "reflection") {
    if (entry.reflection?.trim()) {
      sections.push(entry.reflection.trim());
    }
  } else if (focusBlock === "weekly_notes") {
    pushQuoted("Nota semanal", entry.weekly_notes);
  }

  const titleCandidate =
    (focusBlock === "all" && entry.title?.trim()) ||
    (focusBlock === "verdad" && firstCleanSentence(entry.verdad)) ||
    (focusBlock === "gracias" && firstCleanSentence(entry.gracias)) ||
    (focusBlock === "reflection" && firstCleanSentence(entry.reflection ?? "")) ||
    (focusBlock === "weekly_notes" && firstCleanSentence(entry.weekly_notes)) ||
    firstCleanSentence(entry.verdad) ||
    firstCleanSentence(entry.reflection ?? "") ||
    firstCleanSentence(entry.gracias) ||
    `Semilla del diario · ${dateLabel}`;

  const provenance = `_Nacida en mi diario el ${dateLabel}._`;
  const bodyParts = [
    provenance,
    ...sections,
    "## Idea central para predicar\n",
  ].filter(Boolean);

  return {
    title: titleCandidate,
    content: bodyParts.join("\n\n"),
  };
}
