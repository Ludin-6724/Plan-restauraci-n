import { NT_BOOKS } from "@/lib/seeds/nt-books";

export type PassageRef = {
  bookKey: string;
  chapter: number;
  verseStart?: number | null;
  verseEnd?: number | null;
};

export function bookName(bookKey: string): string {
  return NT_BOOKS.find((b) => b.key === bookKey)?.name ?? bookKey;
}

/** Formats "Efesios 2", "Efesios 2:8" or "Efesios 2:8–10". Returns "" when bookKey is empty. */
export function formatPassageRef(ref: PassageRef): string {
  const key = ref.bookKey.trim();
  if (!key) return "";
  const base = `${bookName(key)} ${ref.chapter}`;
  const start = ref.verseStart ?? null;
  if (start == null) return base;
  const end = ref.verseEnd ?? null;
  if (end == null || end === start) return `${base}:${start}`;
  return `${base}:${Math.min(start, end)}–${Math.max(start, end)}`;
}

/** Normalizes a verse selection into an ordered inclusive range. */
export function normalizeRange(
  a: number,
  b: number | null | undefined
): { start: number; end: number } {
  if (b == null) return { start: a, end: a };
  return { start: Math.min(a, b), end: Math.max(a, b) };
}

export function inRange(verse: number, range: { start: number; end: number } | null): boolean {
  return range != null && verse >= range.start && verse <= range.end;
}
