import { describe, expect, it } from "vitest";
import type { BookNote, ReadingLog } from "@/lib/types";
import { markdownExcerpt } from "@/components/editor/markdown-excerpt";
import {
  buildLatestProgressMap,
  buildNoteCountMap,
  filterBookNotes,
  formatNoteForCopy,
  sortBookNotes,
} from "../book-notes";

function makeNote(overrides: Partial<BookNote> = {}): BookNote {
  return {
    id: "n-1",
    book_id: "b-1",
    content: "Contenido base",
    created_at: "2026-12-20T12:00:00.000Z",
    ...overrides,
  };
}

describe("book notes helpers", () => {
  it("sorts pinned notes first and then newest created_at first", () => {
    const notes: BookNote[] = [
      makeNote({ id: "old", created_at: "2026-12-01T10:00:00.000Z", pinned: false }),
      makeNote({ id: "pin-old", created_at: "2026-12-02T10:00:00.000Z", pinned: true }),
      makeNote({ id: "newest", created_at: "2026-12-21T10:00:00.000Z", pinned: false }),
      makeNote({ id: "pin-new", created_at: "2026-12-18T10:00:00.000Z", pinned: true }),
    ];

    expect(sortBookNotes(notes).map((n) => n.id)).toEqual([
      "pin-new",
      "pin-old",
      "newest",
      "old",
    ]);
  });

  it("filters notes by accent-insensitive query, kind, pinnedOnly, and book title", () => {
    const notes: BookNote[] = [
      makeNote({
        id: "quote-1",
        book_id: "b-1",
        kind: "quote",
        title: "Sistemas vs metas",
        location: "Cap. 1 · pág. 27",
        pinned: true,
        content: "No subes al nivel de tus metas, caes al nivel de tus sistemas.",
      }),
      makeNote({
        id: "action-1",
        book_id: "b-2",
        kind: "action",
        title: "Preparar escritorio",
        content: "Dejar el libro abierto sobre la mesa cada noche.",
      }),
    ];
    const titles = new Map([
      ["b-1", "Hábitos Atómicos"],
      ["b-2", "El Poder del Subconsciente"],
    ]);

    expect(filterBookNotes(notes, { query: "atomicos" }, titles).map((n) => n.id)).toEqual(["quote-1"]);
    expect(filterBookNotes(notes, { kind: "action" }, titles).map((n) => n.id)).toEqual(["action-1"]);
    expect(filterBookNotes(notes, { pinnedOnly: true }, titles).map((n) => n.id)).toEqual(["quote-1"]);
    expect(filterBookNotes(notes, { query: "pag. 27" }, titles).map((n) => n.id)).toEqual(["quote-1"]);
  });

  it("computes note counts and latest reading progress in O(N)", () => {
    const notes = [makeNote({ id: "1", book_id: "b1" }), makeNote({ id: "2", book_id: "b1" })];
    const logs: ReadingLog[] = [
      { id: "l1", book_id: "b1", date: "2026-12-10", progress_label: "Cap. 2", notes: "", filter_keep: true },
      { id: "l2", book_id: "b1", date: "2026-12-19", progress_label: "Cap. 5", notes: "", filter_keep: true },
    ];

    expect(buildNoteCountMap(notes).get("b1")).toBe(2);
    expect(buildLatestProgressMap(logs).get("b1")?.progress_label).toBe("Cap. 5");
  });

  it("strips markdown cleanly for archive previews and formats copy text", () => {
    const md = "## Idea principal\n> **La constancia** gana al impulso.\n- Paso uno";
    expect(markdownExcerpt(md, 100)).toBe("Idea principal\nLa constancia gana al impulso.\n• Paso uno");

    const copied = formatNoteForCopy(
      makeNote({ title: "Clave", location: "Cap. 3", content: "Aplica hoy." }),
      "Hábitos Atómicos",
      "James Clear"
    );
    expect(copied).toContain("Hábitos Atómicos (James Clear) · Cap. 3");
    expect(copied).toContain("Clave");
    expect(copied).toContain("Aplica hoy.");
  });
});
