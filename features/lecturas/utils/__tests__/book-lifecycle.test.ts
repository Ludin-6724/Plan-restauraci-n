import { describe, expect, it } from "vitest";
import type { Book } from "@/lib/types";
import {
  countBooksByStatus,
  filterBooksByStatus,
  resolveBookStatus,
  transitionBookStatus,
} from "../book-lifecycle";

function makeBook(overrides: Partial<Book> = {}): Book {
  return {
    id: "book-1",
    title: "Hábitos Atómicos",
    author: "James Clear",
    notes: "",
    active: true,
    sort_order: 1,
    ...overrides,
  };
}

describe("book lifecycle helpers", () => {
  it("resolves legacy books using active boolean when status is absent", () => {
    expect(resolveBookStatus(makeBook({ active: true, status: undefined }))).toBe("reading");
    expect(resolveBookStatus(makeBook({ active: false, status: undefined }))).toBe("archived");
    expect(resolveBookStatus(makeBook({ active: false, status: "finished" }))).toBe("finished");
  });

  it("marks a book as finished, sets active=false, records finished_at and closing notes", () => {
    const book = makeBook();
    const now = "2026-12-21T18:00:00.000Z";
    const patch = transitionBookStatus(book, "finished", now, {
      closingNotes: "## Síntesis\nPequeños hábitos compuestos.",
    });

    expect(patch).toEqual({
      status: "finished",
      active: false,
      finished_at: now,
      archived_at: null,
      notes: "## Síntesis\nPequeños hábitos compuestos.",
    });
  });

  it("archives a finished book while preserving finished_at and keeping active=false", () => {
    const finishedBook = makeBook({
      active: false,
      status: "finished",
      finished_at: "2026-11-01T10:00:00.000Z",
    });
    const now = "2026-12-21T19:00:00.000Z";
    const patch = transitionBookStatus(finishedBook, "archived", now);

    expect(patch.status).toBe("archived");
    expect(patch.active).toBe(false);
    expect(patch.archived_at).toBe(now);
    expect(patch.finished_at).toBe("2026-11-01T10:00:00.000Z");
  });

  it("reopens a finished or archived book to reading with active=true and cleared timestamps", () => {
    const archived = makeBook({
      active: false,
      status: "archived",
      finished_at: "2026-10-01T00:00:00.000Z",
      archived_at: "2026-11-01T00:00:00.000Z",
    });
    const patch = transitionBookStatus(archived, "reading", "2026-12-21T20:00:00.000Z");

    expect(patch).toEqual({
      status: "reading",
      active: true,
      finished_at: null,
      archived_at: null,
    });
  });

  it("counts and filters books by lifecycle status with appropriate ordering", () => {
    const books: Book[] = [
      makeBook({ id: "r2", sort_order: 2, status: "reading", active: true }),
      makeBook({ id: "r1", sort_order: 1, status: "reading", active: true }),
      makeBook({
        id: "f1",
        sort_order: 3,
        status: "finished",
        active: false,
        finished_at: "2026-10-01T00:00:00.000Z",
      }),
      makeBook({
        id: "f2",
        sort_order: 4,
        status: "finished",
        active: false,
        finished_at: "2026-12-15T00:00:00.000Z",
      }),
      makeBook({ id: "a1", sort_order: 5, active: false, status: undefined }),
    ];

    expect(countBooksByStatus(books)).toEqual({ reading: 2, finished: 2, archived: 1 });
    expect(filterBooksByStatus(books, "reading").map((b) => b.id)).toEqual(["r1", "r2"]);
    expect(filterBooksByStatus(books, "finished").map((b) => b.id)).toEqual(["f2", "f1"]);
    expect(filterBooksByStatus(books, "archived").map((b) => b.id)).toEqual(["a1"]);
  });
});
