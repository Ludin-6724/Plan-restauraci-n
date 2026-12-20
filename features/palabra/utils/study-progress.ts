import type { ScriptureLog } from "@/lib/types";

/** Minimum meaningful characters (markdown syntax excluded) to count a study session. */
export const MIN_NOTE_CHARS = 20;

/** Prefix used in `scripture_logs.passage_key` for days marked through chapter study. */
export const STUDY_PASSAGE_PREFIX = "study:";

export function studyPassageKey(bookKey: string, chapter: number): string {
  return `${STUDY_PASSAGE_PREFIX}${bookKey}:${chapter}`;
}

export function parseStudyPassageKey(
  key: string
): { bookKey: string; chapter: number } | null {
  if (!key.startsWith(STUDY_PASSAGE_PREFIX)) return null;
  const [bookKey, chapterRaw] = key.slice(STUDY_PASSAGE_PREFIX.length).split(":");
  const chapter = Number(chapterRaw);
  if (!bookKey || !Number.isInteger(chapter) || chapter < 1) return null;
  return { bookKey, chapter };
}

/** Counts characters that carry meaning, ignoring markdown markers and whitespace. */
export function meaningfulLength(markdown: string): number {
  return markdown.replace(/[#>*_\-`~\s]/g, "").length;
}

export function shouldMarkStudied(input: {
  noteText?: string;
  hasVerseActivity?: boolean;
}): boolean {
  if (input.hasVerseActivity) return true;
  return meaningfulLength(input.noteText ?? "") >= MIN_NOTE_CHARS;
}

/**
 * Marks the given date as "Palabra done" without touching an existing phrase or passage.
 * Returns the same array reference when nothing changes (idempotent).
 */
export function markScriptureStudiedIn(
  logs: ScriptureLog[],
  date: string,
  passageKey: string,
  makeId: () => string
): ScriptureLog[] {
  const existing = logs.find((s) => s.date === date);
  if (existing?.done) return logs;
  if (existing) {
    return logs.map((s) => (s.date === date ? { ...s, done: true } : s));
  }
  return [
    ...logs,
    { id: makeId(), date, passage_key: passageKey, done: true, highlight_phrase: "" },
  ];
}
