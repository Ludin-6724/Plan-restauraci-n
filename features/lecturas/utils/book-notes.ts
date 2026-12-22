import type { BookNote, BookNoteKind, ReadingLog } from "@/lib/types";

export function resolveNoteKind(note: Pick<BookNote, "kind">): BookNoteKind {
  const k = note.kind;
  if (k === "note" || k === "quote" || k === "insight" || k === "reflection" || k === "action") {
    return k;
  }
  return "note";
}

/** Pinned notes first, then most recently created. */
export function sortBookNotes(notes: BookNote[]): BookNote[] {
  return [...notes].sort((a, b) => {
    const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
    if (pinDiff !== 0) return pinDiff;
    return b.created_at.localeCompare(a.created_at);
  });
}

export type BookNotesFilter = {
  query?: string;
  kind?: BookNoteKind | "all";
  pinnedOnly?: boolean;
  bookId?: string | "all";
};

function normalizeSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function filterBookNotes(
  notes: BookNote[],
  filter: BookNotesFilter,
  bookTitlesById?: Map<string, string>
): BookNote[] {
  const q = normalizeSearch(filter.query ?? "");
  const kind = filter.kind ?? "all";
  const pinnedOnly = Boolean(filter.pinnedOnly);
  const bookId = filter.bookId ?? "all";

  return sortBookNotes(notes).filter((note) => {
    if (bookId !== "all" && note.book_id !== bookId) return false;
    if (pinnedOnly && !note.pinned) return false;
    if (kind !== "all" && resolveNoteKind(note) !== kind) return false;
    if (!q) return true;

    const haystack = normalizeSearch(
      [
        note.title ?? "",
        note.location ?? "",
        note.content ?? "",
        bookTitlesById?.get(note.book_id) ?? "",
      ].join(" ")
    );
    return haystack.includes(q);
  });
}

/** O(N) lookup map of note counts by book_id. */
export function buildNoteCountMap(notes: BookNote[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const n of notes) {
    map.set(n.book_id, (map.get(n.book_id) ?? 0) + 1);
  }
  return map;
}

/** O(N) lookup map of the latest progress label per book_id. */
export function buildLatestProgressMap(logs: ReadingLog[]): Map<string, ReadingLog> {
  const map = new Map<string, ReadingLog>();
  for (const log of logs) {
    const existing = map.get(log.book_id);
    if (!existing || log.date > existing.date) {
      map.set(log.book_id, log);
    }
  }
  return map;
}

/** Formats a clean plain-text copy snippet for clipboard sharing. */
export function formatNoteForCopy(note: BookNote, bookTitle: string, bookAuthor?: string): string {
  const header = [bookTitle, bookAuthor ? `(${bookAuthor})` : "", note.location ? `· ${note.location}` : ""]
    .filter(Boolean)
    .join(" ");
  const parts = [header];
  if (note.title?.trim()) parts.push(note.title.trim());
  parts.push(note.content.trim());
  return parts.join("\n\n");
}
