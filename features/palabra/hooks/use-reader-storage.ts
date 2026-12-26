"use client";

import { useMemo, useSyncExternalStore } from "react";
import type { BibleVersion } from "@/lib/seeds/bible-chapters";
import { NT_BOOKS } from "@/lib/seeds/nt-books";
import { DEFAULT_SPLIT_RATIO, clampSplitRatio, parseSplitRatio } from "../utils/split-layout";

/** Persisted reader state (version, book, chapter per book, typography, split layout) via localStorage. */

const VERSION_KEY = "bosque.bibleVersion";
const BOOK_KEY = "bosque.bibleBook";
const CHAPTERS_KEY = "bosque.bibleChapters";
const PREFS_KEY = "bosque-reader-prefs";
const HINT_KEY = "bosque.palabraHintDismissed";
const SPLIT_RATIO_KEY = "bosque.studySplitRatio";
const NOTES_OPEN_KEY = "bosque.studyNotesOpen";
const SYNC_EVENT = "bosque-palabra-storage-sync";

export type ReaderView = BibleVersion | "paralela";
export type ReaderFontSize = "sm" | "md" | "lg";
export type ReaderTypeface = "sans" | "serif";
export type ReaderLayout = "verses" | "paragraph";
export type ReaderSpacing = "normal" | "wide";

export type ReaderPrefs = {
  fontSize: ReaderFontSize;
  typeface: ReaderTypeface;
  layout: ReaderLayout;
  spacing: ReaderSpacing;
};

export const DEFAULT_READER_PREFS: ReaderPrefs = {
  fontSize: "md",
  typeface: "sans",
  layout: "verses",
  spacing: "normal",
};

const DEFAULT_BOOK = "efesios";

function subscribe(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("storage", callback);
  window.addEventListener(SYNC_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(SYNC_EVENT, callback);
  };
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
    window.dispatchEvent(new Event(SYNC_EVENT));
  } catch {
    /* ignore storage quota or privacy restrictions */
  }
}

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

export function parseReaderPrefs(raw: string | null): ReaderPrefs {
  if (!raw) return DEFAULT_READER_PREFS;
  try {
    const p = JSON.parse(raw) as Partial<ReaderPrefs>;
    return {
      fontSize: pick(p.fontSize, ["sm", "md", "lg"] as const, DEFAULT_READER_PREFS.fontSize),
      typeface: pick(p.typeface, ["sans", "serif"] as const, DEFAULT_READER_PREFS.typeface),
      layout: pick(p.layout, ["verses", "paragraph"] as const, DEFAULT_READER_PREFS.layout),
      spacing: pick(p.spacing, ["normal", "wide"] as const, DEFAULT_READER_PREFS.spacing),
    };
  } catch {
    return DEFAULT_READER_PREFS;
  }
}

function parseChapters(raw: string | null): Record<string, number> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === "number" && Number.isInteger(v) && v > 0) out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

export function useReaderStorage() {
  const view = useSyncExternalStore<ReaderView>(
    subscribe,
    () => pick(read(VERSION_KEY), ["rvr1960", "ntv", "paralela"] as const, "rvr1960"),
    () => "rvr1960"
  );
  const bookKey = useSyncExternalStore<string>(
    subscribe,
    () => {
      const v = read(BOOK_KEY);
      return v && NT_BOOKS.some((b) => b.key === v) ? v : DEFAULT_BOOK;
    },
    () => DEFAULT_BOOK
  );
  const rawChapters = useSyncExternalStore<string>(
    subscribe,
    () => read(CHAPTERS_KEY) ?? "{}",
    () => "{}"
  );
  const rawPrefs = useSyncExternalStore<string>(
    subscribe,
    () => read(PREFS_KEY) ?? "",
    () => ""
  );
  const hintDismissed = useSyncExternalStore<boolean>(
    subscribe,
    () => read(HINT_KEY) === "1",
    () => true
  );
  const splitRatio = useSyncExternalStore<number>(
    subscribe,
    () => parseSplitRatio(read(SPLIT_RATIO_KEY)),
    () => DEFAULT_SPLIT_RATIO
  );
  const notesOpen = useSyncExternalStore<boolean>(
    subscribe,
    () => read(NOTES_OPEN_KEY) !== "0",
    () => true
  );

  const chapterByBook = useMemo(() => parseChapters(rawChapters), [rawChapters]);
  const prefs = useMemo(() => parseReaderPrefs(rawPrefs || null), [rawPrefs]);

  return {
    view,
    bookKey,
    chapterByBook,
    prefs,
    hintDismissed,
    splitRatio,
    notesOpen,
    setView: (v: ReaderView) => write(VERSION_KEY, v),
    setPosition: (book: string, chapter: number) => {
      write(CHAPTERS_KEY, JSON.stringify({ ...chapterByBook, [book]: chapter }));
      write(BOOK_KEY, book);
    },
    updatePrefs: (patch: Partial<ReaderPrefs>) =>
      write(PREFS_KEY, JSON.stringify({ ...prefs, ...patch })),
    dismissHint: () => write(HINT_KEY, "1"),
    setSplitRatio: (ratio: number) => write(SPLIT_RATIO_KEY, String(clampSplitRatio(ratio))),
    setNotesOpen: (open: boolean) => write(NOTES_OPEN_KEY, open ? "1" : "0"),
  };
}
