"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useData } from "@/lib/data-context";
import { todayISO } from "@/lib/plan-calendar";
import {
  GlassCard,
  PageHeader,
  PrimaryButton,
  SecondaryButton,
  TextArea,
  TextInput,
} from "@/components/ui/Glass";
import { SaveBanner } from "@/components/ui/Archive";
import { useUndoToast } from "@/components/ui/UndoToast";
import { usePersist } from "@/lib/use-persist";
import type { AppData, Book, BookNote, ReadingLog } from "@/lib/types";
import { format, parseISO } from "date-fns";
import { es } from "date-fns/locale";
import { BookOpen, Pencil, Plus, StickyNote, Trash2 } from "lucide-react";

export default function LecturasPage() {
  const {
    data,
    addBook,
    updateBook,
    deleteBook,
    addBookNote,
    deleteBookNote,
    addReadingLog,
    deleteReadingLog,
    importJson,
  } = useData();
  const { persist, msg, busy } = usePersist();
  const { showToast } = useUndoToast();

  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editMeta, setEditMeta] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editAuthor, setEditAuthor] = useState("");
  const [noteDraft, setNoteDraft] = useState("");
  const [progress, setProgress] = useState("");
  const [avanceNote, setAvanceNote] = useState("");
  const notesListRef = useRef<HTMLDivElement>(null);
  const latestDataRef = useRef<AppData>(data);

  useEffect(() => {
    latestDataRef.current = data;
  }, [data]);

  const books = useMemo(
    () => [...(data.books || [])].sort((a, b) => a.sort_order - b.sort_order),
    [data.books]
  );

  // Derive active book without synchronous setState in an effect
  const selected = useMemo(() => {
    if (!books.length) return null;
    if (selectedId) {
      const match = books.find((b) => b.id === selectedId);
      if (match) return match;
    }
    return books[0];
  }, [books, selectedId]);

  const activeId = selected?.id ?? null;

  const allBookNotes = useMemo(
    () =>
      [...(data.book_notes || [])].sort((a, b) => b.created_at.localeCompare(a.created_at)),
    [data.book_notes]
  );

  const bookNotes = useMemo(() => {
    if (!activeId) return [];
    return allBookNotes.filter((n) => n.book_id === activeId);
  }, [allBookNotes, activeId]);

  const avanceLogs = useMemo(() => {
    if (!activeId) return [];
    return [...(data.reading_logs || [])]
      .filter((l) => l.book_id === activeId)
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [data.reading_logs, activeId]);

  const bookTitle = (bookId: string) =>
    books.find((b) => b.id === bookId)?.title || "Libro";

  const handleDeleteBook = (bookToDelete: Book) => {
    const relatedNotes = (data.book_notes || []).filter((n) => n.book_id === bookToDelete.id);
    const relatedLogs = (data.reading_logs || []).filter((l) => l.book_id === bookToDelete.id);

    void persist(() => {
      deleteBook(bookToDelete.id);
      setSelectedId(null);
      setEditMeta(false);
    }, "Libro eliminado.");

    showToast({
      message: `Libro «${bookToDelete.title}» eliminado.`,
      onUndo: () => {
        const current = latestDataRef.current;
        const restored: AppData = {
          ...current,
          books: [
            ...(current.books || []).filter((b) => b.id !== bookToDelete.id),
            bookToDelete,
          ],
          book_notes: [
            ...relatedNotes,
            ...(current.book_notes || []).filter((n) => n.book_id !== bookToDelete.id),
          ],
          reading_logs: [
            ...relatedLogs,
            ...(current.reading_logs || []).filter((l) => l.book_id !== bookToDelete.id),
          ],
        };
        importJson(JSON.stringify(restored));
        setSelectedId(bookToDelete.id);
      },
    });
  };

  const handleDeleteBookNote = (noteToDelete: BookNote) => {
    void persist(() => deleteBookNote(noteToDelete.id), "Nota eliminada.");

    showToast({
      message: "Nota eliminada.",
      onUndo: () => {
        const current = latestDataRef.current;
        const restored: AppData = {
          ...current,
          book_notes: [
            noteToDelete,
            ...(current.book_notes || []).filter((n) => n.id !== noteToDelete.id),
          ],
        };
        importJson(JSON.stringify(restored));
      },
    });
  };

  const handleDeleteReadingLog = (logToDelete: ReadingLog) => {
    deleteReadingLog(logToDelete.id);

    showToast({
      message: "Avance eliminado.",
      onUndo: () => {
        const current = latestDataRef.current;
        const restored: AppData = {
          ...current,
          reading_logs: [
            logToDelete,
            ...(current.reading_logs || []).filter((l) => l.id !== logToDelete.id),
          ],
        };
        importJson(JSON.stringify(restored));
      },
    });
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Lecturas"
        subtitle="Escribe una nota, guárdala y la ves al instante aquí y en Archivo → Mente."
      />

      {/* New book form */}
      <GlassCard className="space-y-3">
        <div className="flex items-center gap-2 text-ink">
          <Plus size={18} className="text-primary-bright" aria-hidden="true" />
          <h2 className="text-sm font-semibold">Nuevo libro</h2>
        </div>
        <div className="grid sm:grid-cols-2 gap-3">
          <TextInput label="Título" value={title} onChange={setTitle} placeholder="Nombre del libro" />
          <TextInput label="Autor" value={author} onChange={setAuthor} placeholder="Autor (opcional)" />
        </div>
        <PrimaryButton
          disabled={busy || !title.trim()}
          onClick={() => {
            const t = title.trim();
            if (!t) return;
            void persist(() => {
              addBook(t, author.trim());
              setTitle("");
              setAuthor("");
            }, "Libro creado.");
          }}
        >
          Agregar libro
        </PrimaryButton>
      </GlassCard>

      {/* Book selector */}
      {books.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none -mx-1 px-1">
          {books.map((b) => {
            const active = b.id === activeId;
            const n = allBookNotes.filter((x) => x.book_id === b.id).length;
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => {
                  setSelectedId(b.id);
                  setEditMeta(false);
                  setNoteDraft("");
                }}
                aria-pressed={active}
                className={`shrink-0 max-w-[210px] min-h-11 text-left px-3 py-2 rounded-xl border transition ${
                  active
                    ? "choice-chip--active border-primary bg-primary text-on-primary"
                    : "bg-surface-soft border-line text-muted hover:border-line-strong"
                }`}
              >
                <p className="text-sm font-medium truncate flex items-center gap-1.5">
                  <BookOpen
                    size={14}
                    aria-hidden="true"
                    className={active ? "text-on-primary shrink-0" : "text-subtle shrink-0"}
                  />
                  <span className="truncate">{b.title}</span>
                </p>
                <p className={`text-[10px] mt-0.5 ${active ? "text-on-primary opacity-85" : "text-subtle"}`}>
                  {n} nota{n === 1 ? "" : "s"}
                  {b.author ? ` · ${b.author}` : ""}
                </p>
              </button>
            );
          })}
        </div>
      )}

      {/* Active book: compose and view notes */}
      {selected && (
        <GlassCard className="space-y-4">
          {editMeta ? (
            <div className="space-y-3">
              <TextInput label="Título" value={editTitle} onChange={setEditTitle} />
              <TextInput label="Autor" value={editAuthor} onChange={setEditAuthor} />
              <div className="flex gap-2">
                <PrimaryButton
                  disabled={busy}
                  onClick={() =>
                    void persist(() => {
                      updateBook(selected.id, { title: editTitle, author: editAuthor });
                      setEditMeta(false);
                    }, "Libro actualizado.")
                  }
                >
                  Guardar
                </PrimaryButton>
                <SecondaryButton onClick={() => setEditMeta(false)}>Cancelar</SecondaryButton>
              </div>
            </div>
          ) : (
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-xl font-semibold text-ink">{selected.title}</h2>
                {selected.author && <p className="text-sm text-muted">{selected.author}</p>}
              </div>
              <div className="flex gap-2 shrink-0">
                <button
                  type="button"
                  title="Editar libro"
                  aria-label={`Editar libro ${selected.title}`}
                  className="inline-flex items-center justify-center min-h-11 min-w-11 rounded-lg border border-line text-muted hover:bg-hover hover:text-ink transition"
                  onClick={() => {
                    setEditMeta(true);
                    setEditTitle(selected.title);
                    setEditAuthor(selected.author);
                  }}
                >
                  <Pencil size={16} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  title="Eliminar libro"
                  aria-label={`Eliminar libro ${selected.title}`}
                  className="inline-flex items-center justify-center min-h-11 min-w-11 rounded-lg border border-danger-line text-danger-text hover:bg-danger-soft transition"
                  onClick={() => handleDeleteBook(selected)}
                >
                  <Trash2 size={16} aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {/* Compose note */}
          <div className="rounded-xl border border-primary/30 bg-surface-soft p-4 space-y-3">
            <div className="flex items-center gap-2">
              <StickyNote size={16} className="text-primary-bright" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-ink">Escribir nota</h3>
            </div>
            <TextArea
              label="Nota del libro"
              value={noteDraft}
              onChange={setNoteDraft}
              rows={4}
              placeholder="Idea, cita, reflexión… se verá abajo al guardar."
            />
            <PrimaryButton
              disabled={busy || !noteDraft.trim()}
              onClick={() => {
                const content = noteDraft.trim();
                if (!content || !activeId) return;
                void persist(
                  () => {
                    addBookNote(activeId, content);
                  },
                  "Nota guardada. Ya la ves abajo y en Archivo.",
                  {
                    clear: () => {
                      setNoteDraft("");
                      setTimeout(() => {
                        notesListRef.current?.scrollIntoView({
                          behavior: "smooth",
                          block: "nearest",
                        });
                      }, 80);
                    },
                  }
                );
              }}
            >
              {busy ? "Guardando…" : "Guardar nota"}
            </PrimaryButton>
            <SaveBanner msg={msg} busy={busy} />
          </div>

          {/* Notes for active book */}
          <div ref={notesListRef} className="space-y-3">
            <div className="flex items-center justify-between gap-2 border-b border-line pb-2">
              <h3 className="text-base font-semibold text-ink">
                Notas de «{selected.title}»
              </h3>
              <span className="tag tag--accent">
                {bookNotes.length} nota{bookNotes.length === 1 ? "" : "s"}
              </span>
            </div>

            {bookNotes.length === 0 ? (
              <p className="text-sm text-subtle py-3 text-center border border-dashed border-line rounded-xl">
                Todavía no hay notas de este libro. Escribe una arriba y pulsa Guardar.
              </p>
            ) : (
              <ul className="space-y-3">
                {bookNotes.map((n) => (
                  <li
                    key={n.id}
                    className="rounded-xl border border-line bg-sunken px-4 py-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs text-primary-bright">{formatNoteDate(n.created_at)}</p>
                      <button
                        type="button"
                        aria-label="Borrar nota"
                        className="inline-flex items-center justify-center min-h-11 px-3 -mr-2 rounded-lg text-xs font-medium text-danger-text hover:bg-danger-soft transition"
                        onClick={() => handleDeleteBookNote(n)}
                      >
                        Borrar
                      </button>
                    </div>
                    <p className="text-sm text-ink leading-relaxed whitespace-pre-wrap">
                      {n.content}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </GlassCard>
      )}

      {/* All reading notes across books */}
      <GlassCard className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-ink">Todas las notas de lectura</h2>
          <span className="text-xs text-subtle bg-surface-soft px-2 py-1 rounded-full">
            {allBookNotes.length} en total
          </span>
        </div>
        <p className="text-xs text-subtle">
          Vista completa: lo mismo aparece en <strong className="text-muted">Archivo → Mente</strong>.
        </p>
        {allBookNotes.length === 0 ? (
          <p className="text-sm text-subtle py-4 text-center">
            Aún no has guardado notas. Elige un libro, escribe y guarda.
          </p>
        ) : (
          <ul className="space-y-3 max-h-[28rem] overflow-y-auto pr-1">
            {allBookNotes.map((n) => (
              <li
                key={n.id}
                className="rounded-xl border border-line bg-sunken px-4 py-3 space-y-1.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-medium text-primary-bright">
                      {bookTitle(n.book_id)}
                    </p>
                    <p className="text-[11px] text-subtle">{formatNoteDate(n.created_at)}</p>
                  </div>
                  <button
                    type="button"
                    className="inline-flex items-center justify-center min-h-11 px-2.5 -mr-2 rounded-lg text-xs text-subtle underline hover:text-primary-bright transition"
                    onClick={() => setSelectedId(n.book_id)}
                  >
                    Ver libro
                  </button>
                </div>
                <p className="text-sm text-ink whitespace-pre-wrap leading-relaxed">
                  {n.content}
                </p>
              </li>
            ))}
          </ul>
        )}
      </GlassCard>

      {/* Optional reading progress */}
      {selected && (
        <GlassCard className="space-y-3">
          <h2 className="text-sm font-semibold text-ink">Avance de páginas (opcional)</h2>
          <TextInput
            label="Capítulo / páginas"
            value={progress}
            onChange={setProgress}
            placeholder="Ej. Cap. 4 · págs. 80–95"
          />
          <TextArea label="Resumen breve" value={avanceNote} onChange={setAvanceNote} rows={2} />
          <PrimaryButton
            disabled={busy || (!progress.trim() && !avanceNote.trim())}
            onClick={() =>
              void persist(
                () => {
                  addReadingLog({
                    book_id: selected.id,
                    date: todayISO(),
                    progress_label: progress.trim(),
                    notes: avanceNote.trim(),
                    filter_keep: true,
                  });
                },
                "Avance guardado.",
                {
                  clear: () => {
                    setProgress("");
                    setAvanceNote("");
                  },
                }
              )
            }
          >
            Guardar avance
          </PrimaryButton>
          {avanceLogs.length > 0 && (
            <ul className="text-sm space-y-2 border-t border-line pt-3">
              {avanceLogs.map((l) => (
                <li key={l.id} className="flex items-center justify-between gap-2 text-muted">
                  <span className="min-w-0">
                    <span className="text-subtle text-xs">{l.date}</span> ·{" "}
                    {l.progress_label || "Avance"}
                    {l.notes ? ` — ${l.notes}` : ""}
                  </span>
                  <button
                    type="button"
                    aria-label="Borrar avance"
                    className="inline-flex items-center justify-center min-h-11 px-3 -mr-2 shrink-0 rounded-lg text-xs font-medium text-danger-text hover:bg-danger-soft transition"
                    onClick={() => handleDeleteReadingLog(l)}
                  >
                    Borrar
                  </button>
                </li>
              ))}
            </ul>
          )}
        </GlassCard>
      )}

      {!books.length && (
        <GlassCard>
          <p className="text-sm text-subtle text-center py-6">
            Agrega un libro arriba para empezar a guardar y ver notas.
          </p>
        </GlassCard>
      )}
    </div>
  );
}

function formatNoteDate(iso: string) {
  try {
    return format(parseISO(iso), "d MMM yyyy · HH:mm", { locale: es });
  } catch {
    return iso.slice(0, 16).replace("T", " ");
  }
}
