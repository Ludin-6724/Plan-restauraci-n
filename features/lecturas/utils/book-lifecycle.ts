import type { Book, BookStatus } from "@/lib/types";

/**
 * Resolves the canonical lifecycle status of a book, supporting legacy books
 * that only had `active: boolean`.
 */
export function resolveBookStatus(book: Pick<Book, "status" | "active">): BookStatus {
  if (book.status === "reading" || book.status === "finished" || book.status === "archived") {
    return book.status;
  }
  return book.active === false ? "archived" : "reading";
}

/**
 * Produces a deterministic patch to move a book between reading, finished, and archived
 * while keeping `active === (status === "reading")` for Colibri & legacy queries.
 */
export function transitionBookStatus(
  book: Book,
  nextStatus: BookStatus,
  nowIso: string,
  options?: { closingNotes?: string; finishedAt?: string | null }
): Partial<Book> {
  const patch: Partial<Book> = {
    status: nextStatus,
    active: nextStatus === "reading",
  };

  if (options?.closingNotes !== undefined) {
    patch.notes = options.closingNotes;
  }

  if (nextStatus === "reading") {
    patch.finished_at = null;
    patch.archived_at = null;
  } else if (nextStatus === "finished") {
    patch.finished_at = options?.finishedAt ?? book.finished_at ?? nowIso;
    patch.archived_at = null;
  } else {
    // Archiving preserves an existing completion date if the book was previously finished.
    patch.archived_at = nowIso;
    patch.finished_at = book.finished_at ?? null;
  }

  return patch;
}

export function countBooksByStatus(books: Book[]): Record<BookStatus, number> {
  const counts: Record<BookStatus, number> = {
    reading: 0,
    finished: 0,
    archived: 0,
  };
  for (const book of books) {
    counts[resolveBookStatus(book)] += 1;
  }
  return counts;
}

export function sortBooksForShelf(books: Book[], status: BookStatus): Book[] {
  const copy = [...books];
  if (status === "finished") {
    return copy.sort((a, b) => {
      const dateCmp = (b.finished_at ?? "").localeCompare(a.finished_at ?? "");
      return dateCmp !== 0 ? dateCmp : a.sort_order - b.sort_order;
    });
  }
  if (status === "archived") {
    return copy.sort((a, b) => {
      const dateCmp = (b.archived_at ?? "").localeCompare(a.archived_at ?? "");
      return dateCmp !== 0 ? dateCmp : a.sort_order - b.sort_order;
    });
  }
  return copy.sort((a, b) => a.sort_order - b.sort_order);
}

export function filterBooksByStatus(books: Book[], status: BookStatus): Book[] {
  return sortBooksForShelf(
    books.filter((book) => resolveBookStatus(book) === status),
    status
  );
}
