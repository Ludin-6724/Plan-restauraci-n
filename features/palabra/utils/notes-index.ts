import type { StudyNote, VerseMark } from "@/lib/types";
import { NT_BOOKS } from "@/lib/seeds/nt-books";
import { bookName } from "./passage-ref";

export type NotesFilter = "all" | "notes" | "highlights" | "comments";

export type ChapterEntry = {
  bookKey: string;
  bookName: string;
  chapter: number;
  note: StudyNote | null;
  marks: VerseMark[];
  /** Most recent activity, ISO string. */
  updatedAt: string;
};

export type ChapterStatus = { hasNote: boolean; hasMarks: boolean };

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function bookOrder(bookKey: string): number {
  const idx = NT_BOOKS.findIndex((b) => b.key === bookKey);
  return idx === -1 ? Number.MAX_SAFE_INTEGER : idx;
}

/** Groups study notes and verse marks by chapter, newest activity first. */
export function buildChapterIndex(notes: StudyNote[], marks: VerseMark[]): ChapterEntry[] {
  const map = new Map<string, ChapterEntry>();
  const ensure = (bookKey: string, chapter: number): ChapterEntry => {
    const key = `${bookKey}:${chapter}`;
    let entry = map.get(key);
    if (!entry) {
      entry = { bookKey, bookName: bookName(bookKey), chapter, note: null, marks: [], updatedAt: "" };
      map.set(key, entry);
    }
    return entry;
  };

  for (const note of notes) {
    if (!note.content.trim()) continue;
    const entry = ensure(note.book_key, note.chapter);
    entry.note = note;
    if (note.updated_at > entry.updatedAt) entry.updatedAt = note.updated_at;
  }
  for (const mark of marks) {
    if (!mark.color && !mark.comment.trim()) continue;
    const entry = ensure(mark.book_key, mark.chapter);
    entry.marks.push(mark);
    if (mark.created_at > entry.updatedAt) entry.updatedAt = mark.created_at;
  }

  for (const entry of map.values()) entry.marks.sort((a, b) => a.verse - b.verse);

  return [...map.values()].sort((a, b) => {
    if (a.updatedAt !== b.updatedAt) return b.updatedAt.localeCompare(a.updatedAt);
    const byBook = bookOrder(a.bookKey) - bookOrder(b.bookKey);
    return byBook !== 0 ? byBook : a.chapter - b.chapter;
  });
}

/** Filters chapter entries by kind and accent-insensitive free-text query. */
export function filterChapterIndex(
  entries: ChapterEntry[],
  query: string,
  filter: NotesFilter = "all"
): ChapterEntry[] {
  const q = normalize(query.trim());
  return entries.filter((entry) => {
    if (filter === "notes" && !entry.note) return false;
    if (filter === "highlights" && !entry.marks.some((m) => m.color)) return false;
    if (filter === "comments" && !entry.marks.some((m) => m.comment.trim())) return false;
    if (!q) return true;
    const haystack = [
      `${entry.bookName} ${entry.chapter}`,
      entry.note?.content ?? "",
      ...entry.marks.map((m) => m.comment),
    ]
      .map(normalize)
      .join("\n");
    return haystack.includes(q);
  });
}

/** Per-chapter status for one book (used by the chapter picker dots). */
export function chapterStatusMap(
  bookKey: string,
  notes: StudyNote[],
  marks: VerseMark[]
): Map<number, ChapterStatus> {
  const map = new Map<number, ChapterStatus>();
  const get = (ch: number) => {
    const current = map.get(ch) ?? { hasNote: false, hasMarks: false };
    map.set(ch, current);
    return current;
  };
  for (const n of notes) {
    if (n.book_key === bookKey && n.content.trim()) get(n.chapter).hasNote = true;
  }
  for (const m of marks) {
    if (m.book_key === bookKey && (m.color || m.comment.trim())) get(m.chapter).hasMarks = true;
  }
  return map;
}
