"use client";

import { useMemo, useState } from "react";
import { BookOpen, Library, NotebookText, Plus } from "lucide-react";
import { useData } from "@/lib/data-context";
import { usePersist } from "@/lib/use-persist";
import type { Book, BookNote, BookNoteKind, BookStatus, ReadingLog } from "@/lib/types";
import { GlassCard, PageHeader, PrimaryButton } from "@/components/ui/Glass";
import { useUndoToast } from "@/components/ui/UndoToast";
import type { LecturasTab } from "../constants";
import { BOOK_STATUS_META } from "../constants";
import {
  countBooksByStatus,
  filterBooksByStatus,
  resolveBookStatus,
  transitionBookStatus,
} from "../utils/book-lifecycle";
import { buildLatestProgressMap, buildNoteCountMap } from "../utils/book-notes";
import { AllNotesHub } from "./AllNotesHub";
import { BookFinishSheet } from "./BookFinishSheet";
import { BookFormSheet } from "./BookFormSheet";
import { BookNoteSheet, createDraftFromNote, type BookNoteDraft } from "./BookNoteSheet";
import { BookShelf } from "./BookShelf";
import { BookWorkspace } from "./BookWorkspace";
import { DeleteBookConfirmSheet } from "./DeleteBookConfirmSheet";

type Props = {
  initialTab: LecturasTab;
  initialStatus: BookStatus;
  initialBookId: string | null;
};

type NoteSheetSession = {
  key: string;
  bookTitle: string;
  draft: BookNoteDraft;
};

type BookFormSession =
  | { mode: "create" }
  | { mode: "edit"; book: Book };

export function LecturasScreen({ initialTab, initialStatus, initialBookId }: Props) {
  const {
    data,
    addBook,
    updateBook,
    deleteBook,
    restoreBook,
    addBookNote,
    updateBookNote,
    deleteBookNote,
    restoreBookNote,
    addReadingLog,
    deleteReadingLog,
    restoreReadingLog,
  } = useData();
  const { persist, msg, busy } = usePersist();
  const { showToast } = useUndoToast();

  const allBooks = useMemo(() => data.books ?? [], [data.books]);
  const allNotes = useMemo(() => data.book_notes ?? [], [data.book_notes]);
  const allLogs = useMemo(() => data.reading_logs ?? [], [data.reading_logs]);

  const initialMatchedBook = initialBookId
    ? allBooks.find((b) => b.id === initialBookId) ?? null
    : null;

  const [tab, setTabState] = useState<LecturasTab>(initialTab);
  const [statusFilter, setStatusFilterState] = useState<BookStatus>(
    initialMatchedBook ? resolveBookStatus(initialMatchedBook) : initialStatus
  );
  const [selectedId, setSelectedIdState] = useState<string | null>(initialBookId);

  const [bookForm, setBookForm] = useState<BookFormSession | null>(null);
  const [noteSheet, setNoteSheet] = useState<NoteSheetSession | null>(null);
  const [finishTarget, setFinishTarget] = useState<Book | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Book | null>(null);

  const syncUrl = (next: { tab?: LecturasTab; status?: BookStatus; book?: string | null }) => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    const nextTab = next.tab ?? tab;
    const nextStatus = next.status ?? statusFilter;
    const nextBook = next.book !== undefined ? next.book : selectedId;

    if (nextTab === "biblioteca") url.searchParams.delete("tab");
    else url.searchParams.set("tab", nextTab);

    if (nextStatus === "reading") url.searchParams.delete("status");
    else url.searchParams.set("status", nextStatus);

    if (nextBook) url.searchParams.set("book", nextBook);
    else url.searchParams.delete("book");

    window.history.replaceState(window.history.state, "", url);
  };

  const setTab = (next: LecturasTab) => {
    setTabState(next);
    syncUrl({ tab: next });
  };

  const setStatusFilter = (next: BookStatus) => {
    setStatusFilterState(next);
    syncUrl({ status: next });
  };

  const setSelectedId = (next: string | null) => {
    setSelectedIdState(next);
    syncUrl({ book: next });
  };

  const statusCounts = useMemo(() => countBooksByStatus(allBooks), [allBooks]);
  const shelfBooks = useMemo(
    () => filterBooksByStatus(allBooks, statusFilter),
    [allBooks, statusFilter]
  );
  const noteCounts = useMemo(() => buildNoteCountMap(allNotes), [allNotes]);
  const latestProgress = useMemo(() => buildLatestProgressMap(allLogs), [allLogs]);

  const selectedBook = useMemo(() => {
    if (!shelfBooks.length) return null;
    if (selectedId) {
      const match = shelfBooks.find((b) => b.id === selectedId);
      if (match) return match;
    }
    return shelfBooks[0];
  }, [shelfBooks, selectedId]);

  const activeBookId = selectedBook?.id ?? null;

  const activeBookNotes = useMemo(() => {
    if (!activeBookId) return [];
    return allNotes.filter((n) => n.book_id === activeBookId);
  }, [allNotes, activeBookId]);

  const activeBookLogs = useMemo(() => {
    if (!activeBookId) return [];
    return allLogs
      .filter((l) => l.book_id === activeBookId)
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [allLogs, activeBookId]);

  const openBookInLibrary = (bookId: string) => {
    const target = allBooks.find((b) => b.id === bookId);
    const nextStatus = target ? resolveBookStatus(target) : "reading";
    setTabState("biblioteca");
    setStatusFilterState(nextStatus);
    setSelectedIdState(bookId);
    syncUrl({ tab: "biblioteca", status: nextStatus, book: bookId });
  };

  const handleCreateOrEditBook = (title: string, author: string) => {
    if (!bookForm) return;
    if (bookForm.mode === "create") {
      let createdId = "";
      void persist(() => {
        createdId = addBook(title, author);
        setStatusFilterState("reading");
        setSelectedIdState(createdId);
        setTabState("biblioteca");
        syncUrl({ tab: "biblioteca", status: "reading", book: createdId });
      }, "Libro agregado a tu estantería.");
    } else {
      const targetId = bookForm.book.id;
      void persist(() => {
        updateBook(targetId, { title, author });
      }, "Libro actualizado.");
    }
  };

  const applyLifecycleChange = (
    book: Book,
    nextStatus: BookStatus,
    options?: { closingNotes?: string; finishedAt?: string | null }
  ) => {
    const previousSnapshot: Partial<Book> = {
      status: resolveBookStatus(book),
      active: book.active,
      finished_at: book.finished_at ?? null,
      archived_at: book.archived_at ?? null,
      notes: book.notes,
    };
    const patch = transitionBookStatus(book, nextStatus, new Date().toISOString(), options);
    const label = BOOK_STATUS_META[nextStatus].label.toLowerCase();

    void persist(() => {
      updateBook(book.id, patch);
    }, `«${book.title}» marcado como ${label}.`);

    showToast({
      message: `«${book.title}» pasó a ${BOOK_STATUS_META[nextStatus].pluralLabel}.`,
      onUndo: () => {
        void persist(() => {
          updateBook(book.id, previousSnapshot);
          setStatusFilter(resolveBookStatus(book));
          setSelectedId(book.id);
        }, "Cambio deshecho.");
      },
    });
  };

  const handleConfirmDeleteBook = (book: Book) => {
    const relatedNotes = allNotes.filter((n) => n.book_id === book.id);
    const relatedLogs = allLogs.filter((l) => l.book_id === book.id);

    void persist(() => {
      deleteBook(book.id);
      if (selectedId === book.id) setSelectedId(null);
    }, "Libro eliminado.");

    showToast({
      message: `Libro «${book.title}» eliminado.`,
      onUndo: () => {
        void persist(() => {
          restoreBook(book, relatedNotes, relatedLogs);
          setStatusFilter(resolveBookStatus(book));
          setSelectedId(book.id);
        }, "Libro restaurado.");
      },
    });
  };

  const openNewNote = (book: Book, initialKind: BookNoteKind = "note") => {
    setNoteSheet({
      key: `new-${book.id}-${initialKind}-${Date.now()}`,
      bookTitle: book.title,
      draft: {
        book_id: book.id,
        title: "",
        kind: initialKind,
        location: "",
        pinned: false,
        content: "",
      },
    });
  };

  const openEditNote = (note: BookNote) => {
    const book = allBooks.find((b) => b.id === note.book_id);
    setNoteSheet({
      key: `edit-${note.id}-${note.updated_at ?? note.created_at}`,
      bookTitle: book?.title ?? "Libro",
      draft: createDraftFromNote(note),
    });
  };

  const handleSaveNote = (draft: BookNoteDraft) => {
    if (draft.id) {
      const noteId = draft.id;
      void persist(() => {
        updateBookNote(noteId, {
          title: draft.title,
          kind: draft.kind,
          location: draft.location,
          pinned: draft.pinned,
          content: draft.content,
        });
      }, "Nota actualizada.");
    } else {
      void persist(() => {
        addBookNote(draft.book_id, {
          title: draft.title,
          kind: draft.kind,
          location: draft.location,
          pinned: draft.pinned,
          content: draft.content,
        });
      }, "Nota guardada en tu cuaderno.");
    }
  };

  const handleTogglePinNote = (note: BookNote) => {
    const nextPinned = !note.pinned;
    void persist(() => {
      updateBookNote(note.id, { pinned: nextPinned });
    }, nextPinned ? "Nota destacada." : "Nota quitada de destacadas.");
  };

  const handleDeleteNote = (note: BookNote) => {
    void persist(() => {
      deleteBookNote(note.id);
    }, "Nota eliminada.");

    showToast({
      message: "Nota eliminada.",
      onUndo: () => {
        void persist(() => {
          restoreBookNote(note);
        }, "Nota restaurada.");
      },
    });
  };

  const handleAddLog = (input: {
    book_id: string;
    date: string;
    progress_label: string;
    notes: string;
  }) => {
    void persist(() => {
      addReadingLog({ ...input, filter_keep: true });
    }, "Avance guardado.");
  };

  const handleDeleteLog = (log: ReadingLog) => {
    void persist(() => {
      deleteReadingLog(log.id);
    }, "Avance eliminado.");

    showToast({
      message: "Avance eliminado.",
      onUndo: () => {
        void persist(() => {
          restoreReadingLog(log);
        }, "Avance restaurado.");
      },
    });
  };

  return (
    <div className="space-y-4 sm:space-y-5 min-w-0 max-w-full">
      <PageHeader
        title="Lecturas"
        subtitle="Tu biblioteca viva y cuaderno de citas, ideas clave y aplicaciones."
        action={
          <PrimaryButton
            onClick={() => setBookForm({ mode: "create" })}
            className="min-h-11 w-full sm:w-auto justify-center"
          >
            <Plus size={16} aria-hidden="true" />
            Nuevo libro
          </PrimaryButton>
        }
      />

      {/* Top view switcher (Biblioteca vs Todas las notas) */}
      <div
        role="tablist"
        aria-label="Vistas de lecturas"
        className="grid grid-cols-2 sm:inline-flex items-center gap-2 w-full sm:w-auto"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === "biblioteca"}
          onClick={() => setTab("biblioteca")}
          className={`inline-flex items-center justify-center gap-1.5 sm:gap-2 min-h-11 px-3 sm:px-4 rounded-xl border text-xs sm:text-sm font-medium transition-colors min-w-0 ${
            tab === "biblioteca"
              ? "border-primary bg-primary text-on-primary font-semibold"
              : "border-line bg-surface-soft text-muted hover:bg-hover hover:text-ink"
          }`}
        >
          <Library size={15} className="shrink-0" aria-hidden="true" />
          <span className="truncate">Biblioteca</span>
          <span
            className={`tabular-nums rounded-full px-1.5 py-0.5 text-[11px] shrink-0 ${
              tab === "biblioteca" ? "bg-on-primary-soft text-on-primary" : "bg-sunken text-subtle"
            }`}
          >
            {allBooks.length}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={tab === "notas"}
          onClick={() => setTab("notas")}
          className={`inline-flex items-center justify-center gap-1.5 sm:gap-2 min-h-11 px-3 sm:px-4 rounded-xl border text-xs sm:text-sm font-medium transition-colors min-w-0 ${
            tab === "notas"
              ? "border-primary bg-primary text-on-primary font-semibold"
              : "border-line bg-surface-soft text-muted hover:bg-hover hover:text-ink"
          }`}
        >
          <NotebookText size={15} className="shrink-0" aria-hidden="true" />
          <span className="truncate">Notas</span>
          <span
            className={`tabular-nums rounded-full px-1.5 py-0.5 text-[11px] shrink-0 ${
              tab === "notas" ? "bg-on-primary-soft text-on-primary" : "bg-sunken text-subtle"
            }`}
          >
            {allNotes.length}
          </span>
        </button>
      </div>

      {tab === "biblioteca" ? (
        allBooks.length === 0 ? (
          <GlassCard className="py-10 px-6 text-center space-y-3">
            <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/15 text-primary-bright">
              <BookOpen size={22} aria-hidden="true" />
            </div>
            <h2 className="text-lg font-semibold text-ink">Empieza tu biblioteca</h2>
            <p className="text-sm text-muted max-w-md mx-auto leading-relaxed">
              Agrega el libro que estás leyendo ahora para capturar citas, ideas clave, avances de
              capítulo y tu síntesis final cuando lo termines.
            </p>
            <div className="pt-1">
              <PrimaryButton onClick={() => setBookForm({ mode: "create" })} className="min-h-11">
                <Plus size={16} aria-hidden="true" />
                Agregar mi primer libro
              </PrimaryButton>
            </div>
          </GlassCard>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-[minmax(17rem,20rem)_minmax(0,1fr)] items-start min-w-0">
            <BookShelf
              books={shelfBooks}
              statusFilter={statusFilter}
              counts={statusCounts}
              activeBookId={activeBookId}
              noteCounts={noteCounts}
              latestProgress={latestProgress}
              onSelectStatus={setStatusFilter}
              onSelectBook={setSelectedId}
              onNewBook={() => setBookForm({ mode: "create" })}
            />

            {selectedBook ? (
              <BookWorkspace
                key={selectedBook.id}
                book={selectedBook}
                notes={activeBookNotes}
                logs={activeBookLogs}
                busy={busy}
                saveMsg={msg}
                onNewNote={(kind) => openNewNote(selectedBook, kind)}
                onEditNote={openEditNote}
                onTogglePinNote={handleTogglePinNote}
                onDeleteNote={handleDeleteNote}
                onAddLog={handleAddLog}
                onDeleteLog={handleDeleteLog}
                onSaveSynthesis={(markdown) =>
                  void persist(() => {
                    updateBook(selectedBook.id, { notes: markdown });
                  }, "Síntesis guardada.")
                }
                onOpenFinish={() => setFinishTarget(selectedBook)}
                onArchiveBook={() => applyLifecycleChange(selectedBook, "archived")}
                onReopenBook={() => applyLifecycleChange(selectedBook, "reading")}
                onEditBook={() => setBookForm({ mode: "edit", book: selectedBook })}
                onRequestDeleteBook={() => setDeleteTarget(selectedBook)}
              />
            ) : (
              <GlassCard className="py-10 px-6 text-center space-y-3">
                <p className="text-base font-semibold text-ink">
                  {BOOK_STATUS_META[statusFilter].emptyTitle}
                </p>
                <p className="text-sm text-muted max-w-md mx-auto leading-relaxed">
                  {BOOK_STATUS_META[statusFilter].emptyHint}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  {statusFilter === "reading" && (
                    <PrimaryButton
                      onClick={() => setBookForm({ mode: "create" })}
                      className="min-h-11"
                    >
                      <Plus size={16} aria-hidden="true" />
                      Nuevo libro
                    </PrimaryButton>
                  )}
                  {statusCounts.finished > 0 && statusFilter !== "finished" && (
                    <button
                      type="button"
                      onClick={() => setStatusFilter("finished")}
                      className="min-h-11 px-3.5 rounded-xl border border-spiritual-line bg-spiritual-soft text-xs font-semibold text-spiritual hover:brightness-110 transition-colors"
                    >
                      Ver terminados (<span className="tabular-nums">{statusCounts.finished}</span>)
                    </button>
                  )}
                  {statusCounts.archived > 0 && statusFilter !== "archived" && (
                    <button
                      type="button"
                      onClick={() => setStatusFilter("archived")}
                      className="min-h-11 px-3.5 rounded-xl border border-line bg-surface-soft text-xs font-medium text-muted hover:bg-hover hover:text-ink transition-colors"
                    >
                      Ver archivados (<span className="tabular-nums">{statusCounts.archived}</span>)
                    </button>
                  )}
                </div>
              </GlassCard>
            )}
          </div>
        )
      ) : (
        <AllNotesHub
          books={allBooks}
          notes={allNotes}
          onOpenBook={openBookInLibrary}
          onEditNote={openEditNote}
          onTogglePinNote={handleTogglePinNote}
          onDeleteNote={handleDeleteNote}
        />
      )}

      {/* Sheets */}
      {bookForm && (
        <BookFormSheet
          key={bookForm.mode === "create" ? "create-book" : `edit-${bookForm.book.id}`}
          mode={bookForm.mode}
          initialTitle={bookForm.mode === "edit" ? bookForm.book.title : ""}
          initialAuthor={bookForm.mode === "edit" ? bookForm.book.author : ""}
          busy={busy}
          onSubmit={handleCreateOrEditBook}
          onClose={() => setBookForm(null)}
        />
      )}

      {noteSheet && (
        <BookNoteSheet
          key={noteSheet.key}
          draft={noteSheet.draft}
          bookTitle={noteSheet.bookTitle}
          busy={busy}
          onSave={handleSaveNote}
          onClose={() => setNoteSheet(null)}
        />
      )}

      {finishTarget && (
        <BookFinishSheet
          key={`finish-${finishTarget.id}`}
          book={finishTarget}
          noteCount={noteCounts.get(finishTarget.id) ?? 0}
          busy={busy}
          onConfirm={({ finishedAtIso, closingNotes }) =>
            applyLifecycleChange(finishTarget, "finished", {
              finishedAt: finishedAtIso,
              closingNotes,
            })
          }
          onClose={() => setFinishTarget(null)}
        />
      )}

      {deleteTarget && (
        <DeleteBookConfirmSheet
          key={`delete-${deleteTarget.id}`}
          book={deleteTarget}
          noteCount={noteCounts.get(deleteTarget.id) ?? 0}
          logCount={allLogs.filter((l) => l.book_id === deleteTarget.id).length}
          busy={busy}
          onArchiveInstead={() => applyLifecycleChange(deleteTarget, "archived")}
          onConfirmDelete={() => handleConfirmDeleteBook(deleteTarget)}
          onClose={() => setDeleteTarget(null)}
        />
      )}
    </div>
  );
}
