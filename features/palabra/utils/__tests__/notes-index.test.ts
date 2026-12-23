import { describe, expect, it } from "vitest";
import type { SermonIdea, StudyNote, VerseMark } from "@/lib/types";
import { buildChapterIndex, chapterStatusMap, filterChapterIndex } from "../notes-index";
import { formatPassageRef, inRange, normalizeRange } from "../passage-ref";
import { appendQuote } from "../notes-markdown";
import { filterSermonIdeas } from "../sermon-ideas";
import { scriptureLogTitle } from "../scripture-log-title";

const note = (book_key: string, chapter: number, content: string, updated_at: string): StudyNote => ({
  id: `${book_key}-${chapter}`,
  book_key,
  chapter,
  content,
  updated_at,
});

const mark = (book_key: string, chapter: number, verse: number, color: string, comment: string, created_at: string): VerseMark => ({
  id: `${book_key}-${chapter}-${verse}`,
  book_key,
  chapter,
  verse,
  color,
  comment,
  created_at,
});

describe("formatPassageRef", () => {
  it("formats chapter, single verse and ranges", () => {
    expect(formatPassageRef({ bookKey: "efesios", chapter: 2 })).toBe("Efesios 2");
    expect(formatPassageRef({ bookKey: "efesios", chapter: 2, verseStart: 8 })).toBe("Efesios 2:8");
    expect(formatPassageRef({ bookKey: "efesios", chapter: 2, verseStart: 10, verseEnd: 8 })).toBe("Efesios 2:8–10");
  });

  it("returns empty string when bookKey is blank", () => {
    expect(formatPassageRef({ bookKey: "", chapter: 1 })).toBe("");
    expect(formatPassageRef({ bookKey: "   ", chapter: 3, verseStart: 16 })).toBe("");
  });

  it("normalizes ranges", () => {
    expect(normalizeRange(10, 8)).toEqual({ start: 8, end: 10 });
    expect(inRange(9, { start: 8, end: 10 })).toBe(true);
    expect(inRange(11, { start: 8, end: 10 })).toBe(false);
  });
});

describe("notes index", () => {
  const notes = [
    note("efesios", 2, "## Gracia\nSalvos por fe", "2026-12-18T10:00:00Z"),
    note("efesios", 3, "   ", "2026-12-19T10:00:00Z"),
    note("romanos", 8, "Ninguna condenación", "2026-12-10T10:00:00Z"),
  ];
  const marks = [
    mark("efesios", 2, 8, "yellow", "", "2026-12-17T10:00:00Z"),
    mark("filipenses", 4, 13, "", "Fortaleza en Cristo", "2026-12-20T10:00:00Z"),
  ];

  it("groups by chapter, skips empty notes and sorts by recent activity", () => {
    const index = buildChapterIndex(notes, marks);
    expect(index.map((e) => `${e.bookKey}:${e.chapter}`)).toEqual(["filipenses:4", "efesios:2", "romanos:8"]);
    expect(index[1].marks).toHaveLength(1);
  });

  it("filters by kind and accent-insensitive query", () => {
    const index = buildChapterIndex(notes, marks);
    expect(filterChapterIndex(index, "condenacion").map((e) => e.bookKey)).toEqual(["romanos"]);
    expect(filterChapterIndex(index, "fortaleza", "comments").map((e) => e.bookKey)).toEqual(["filipenses"]);
    expect(filterChapterIndex(index, "", "highlights").map((e) => e.bookKey)).toEqual(["efesios"]);
    expect(filterChapterIndex(index, "efesios 2", "notes")).toHaveLength(1);
  });

  it("builds picker status per chapter", () => {
    const status = chapterStatusMap("efesios", notes, marks);
    expect(status.get(2)).toEqual({ hasNote: true, hasMarks: true });
    expect(status.has(3)).toBe(false);
  });
});

describe("appendQuote", () => {
  it("appends a quoted passage with spacing", () => {
    expect(appendQuote("Mi nota", "Efesios 2:8", "Porque por gracia")).toBe(
      "Mi nota\n\n> **Efesios 2:8** — Porque por gracia\n\n"
    );
    expect(appendQuote("", "Juan 3:16", "De tal manera")).toBe("> **Juan 3:16** — De tal manera\n\n");
  });
});

describe("filterSermonIdeas", () => {
  const idea = (id: string, title: string, updated_at: string): SermonIdea => ({
    id,
    title,
    book_key: "efesios",
    chapter: 2,
    verse_start: 8,
    verse_end: 10,
    content: "Gracia y obras",
    status: "seed",
    created_at: updated_at,
    updated_at,
  });

  it("searches title, reference and content, newest first", () => {
    const ideas = [idea("a", "Salvación", "2026-12-01"), idea("b", "Hechura suya", "2026-12-05")];
    expect(filterSermonIdeas(ideas, "").map((i) => i.id)).toEqual(["b", "a"]);
    expect(filterSermonIdeas(ideas, "salvacion").map((i) => i.id)).toEqual(["a"]);
    expect(filterSermonIdeas(ideas, "2:8")).toHaveLength(2);
  });

  it("filters journal-originated ideas without passage and supports sourceFilter", () => {
    const fromJournal: SermonIdea = {
      id: "j1",
      title: "Soltar el control",
      book_key: "",
      chapter: 1,
      verse_start: null,
      verse_end: null,
      content: "Nacida en el diario",
      status: "seed",
      created_at: "2026-12-22T10:00:00Z",
      updated_at: "2026-12-22T10:00:00Z",
      source_journal_id: "entry-1",
      source_journal_date: "2026-12-22",
    };
    const fromPassage = idea("p1", "Gracia inmerecida", "2026-12-20T10:00:00Z");
    const list = [fromPassage, fromJournal];

    expect(filterSermonIdeas(list, "", "diario").map((i) => i.id)).toEqual(["j1"]);
    expect(filterSermonIdeas(list, "", "pasaje").map((i) => i.id)).toEqual(["p1"]);
    expect(filterSermonIdeas(list, "2026-12-22").map((i) => i.id)).toEqual(["j1"]);
  });
});

describe("scriptureLogTitle", () => {
  it("labels study logs with the passage", () => {
    expect(scriptureLogTitle("study:efesios:2")).toBe("Estudio · Efesios 2");
  });
});
