"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useData } from "@/lib/data-context";
import { PASSAGES } from "@/lib/seeds/content";
import {
  BIBLE_VERSION_LABELS,
  CHAPTERS,
  type BibleVerse,
  type BibleVersion,
} from "@/lib/seeds/bible-chapters";
import { getNTBook, NT_BOOKS } from "@/lib/seeds/nt-books";
import { todayISO, weekdayIndex } from "@/lib/plan-calendar";
import {
  GlassCard,
  PageHeader,
  PrimaryButton,
  SecondaryButton,
  TextArea,
} from "@/components/ui/Glass";
import { ArchiveItem, ArchiveSection, SaveBanner } from "@/components/ui/Archive";
import { usePersist } from "@/lib/use-persist";
import { NotesEditor } from "@/components/palabra/NotesEditor";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  MessageSquare,
  NotebookPen,
  X,
} from "lucide-react";

const VERSION_STORAGE_KEY = "bosque.bibleVersion";
const BOOK_STORAGE_KEY = "bosque.bibleBook";
const READER_PREFS_STORAGE_KEY = "bosque-reader-prefs";
const STORAGE_SYNC_EVENT = "bosque-palabra-storage-sync";

type ReaderView = BibleVersion | "paralela";
type ReaderFontSize = "sm" | "md" | "lg";
type ReaderTypeface = "sans" | "serif";

type ReaderPrefs = {
  fontSize: ReaderFontSize;
  typeface: ReaderTypeface;
};

const DEFAULT_READER_PREFS: ReaderPrefs = {
  fontSize: "md",
  typeface: "sans",
};
const DEFAULT_READER_PREFS_JSON = JSON.stringify(DEFAULT_READER_PREFS);

/** Full book texts indexed by version and chapter number string. */
type BookTexts = Record<BibleVersion, Record<string, BibleVerse[]>>;

const HIGHLIGHTS: { key: string; label: string; swatch: string; verse: string }[] = [
  { key: "yellow", label: "Amarillo", swatch: "verse-hl-yellow", verse: "verse-hl-yellow" },
  { key: "green", label: "Verde", swatch: "verse-hl-green", verse: "verse-hl-green" },
  { key: "blue", label: "Azul", swatch: "verse-hl-blue", verse: "verse-hl-blue" },
  { key: "pink", label: "Rosa", swatch: "verse-hl-pink", verse: "verse-hl-pink" },
];

const FONT_SIZE_OPTIONS: { key: ReaderFontSize; label: string; ariaLabel: string; className: string }[] = [
  { key: "sm", label: "S", ariaLabel: "Texto pequeño", className: "text-[15px] leading-[1.75]" },
  { key: "md", label: "M", ariaLabel: "Texto mediano", className: "text-[17px] leading-[1.82]" },
  { key: "lg", label: "L", ariaLabel: "Texto grande", className: "text-[19px] sm:text-[20px] leading-[1.88]" },
];

const TYPEFACE_OPTIONS: { key: ReaderTypeface; label: string; className: string }[] = [
  { key: "sans", label: "Sans", className: "font-sans" },
  { key: "serif", label: "Serif", className: "font-serif" },
];

function highlightClass(color: string): string {
  return HIGHLIGHTS.find((h) => h.key === color)?.verse ?? "";
}

function subscribeLocalStorage(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("storage", callback);
  window.addEventListener(STORAGE_SYNC_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(STORAGE_SYNC_EVENT, callback);
  };
}

function writeStorageItem(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
    window.dispatchEvent(new Event(STORAGE_SYNC_EVENT));
  } catch {
    /* ignore storage quota or privacy restrictions */
  }
}

function getStoredViewSnapshot(): ReaderView {
  try {
    const v = localStorage.getItem(VERSION_STORAGE_KEY);
    if (v === "ntv" || v === "rvr1960" || v === "paralela") return v;
  } catch {
    /* ignore */
  }
  return "rvr1960";
}

function getStoredBookSnapshot(): string {
  try {
    const v = localStorage.getItem(BOOK_STORAGE_KEY);
    if (v && NT_BOOKS.some((b) => b.key === v)) return v;
  } catch {
    /* ignore */
  }
  return "efesios";
}

function getStoredPrefsSnapshot(): string {
  try {
    return localStorage.getItem(READER_PREFS_STORAGE_KEY) ?? DEFAULT_READER_PREFS_JSON;
  } catch {
    return DEFAULT_READER_PREFS_JSON;
  }
}

function parseReaderPrefs(raw: string): ReaderPrefs {
  try {
    const parsed = JSON.parse(raw) as Partial<ReaderPrefs>;
    const fontSize: ReaderFontSize =
      parsed.fontSize === "sm" || parsed.fontSize === "md" || parsed.fontSize === "lg"
        ? parsed.fontSize
        : DEFAULT_READER_PREFS.fontSize;
    const typeface: ReaderTypeface =
      parsed.typeface === "sans" || parsed.typeface === "serif"
        ? parsed.typeface
        : DEFAULT_READER_PREFS.typeface;
    return { fontSize, typeface };
  } catch {
    return DEFAULT_READER_PREFS;
  }
}

export default function PalabraPage() {
  const {
    data,
    saveScripture,
    saveStudyNote,
    saveVerseMark,
    cloudStatus,
  } = useData();
  const { persist, msg, busy } = usePersist();
  const date = todayISO();
  const dayIdx = weekdayIndex(date);
  const passage = PASSAGES.find((p) => p.dayIndex === dayIdx) ?? PASSAGES[0];
  const chapter = CHAPTERS[passage.key];
  const existing = data.scripture_logs.find((s) => s.date === date);
  const [phrase, setPhrase] = useState("");
  const [markedDoneDate, setMarkedDoneDate] = useState<string | null>(null);
  const done = Boolean(existing?.done) || markedDoneDate === date;

  /* Persisted reader preferences via hydration-safe external store */
  const view = useSyncExternalStore<ReaderView>(
    subscribeLocalStorage,
    getStoredViewSnapshot,
    () => "rvr1960"
  );
  const bookKey = useSyncExternalStore<string>(
    subscribeLocalStorage,
    getStoredBookSnapshot,
    () => "efesios"
  );
  const rawPrefs = useSyncExternalStore<string>(
    subscribeLocalStorage,
    getStoredPrefsSnapshot,
    () => DEFAULT_READER_PREFS_JSON
  );
  const readerPrefs = useMemo(() => parseReaderPrefs(rawPrefs), [rawPrefs]);

  /* Study workspace state */
  const [chapterByBook, setChapterByBook] = useState<Record<string, number>>({});
  const [pickerOpen, setPickerOpen] = useState(false);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [mobileNotesOpen, setMobileNotesOpen] = useState(false);
  const [introOpen, setIntroOpen] = useState(false);
  const [selectedVerse, setSelectedVerse] = useState<number | null>(null);
  const [commentDraft, setCommentDraft] = useState("");

  /* Keyed note draft avoids setState-in-effect on chapter switches */
  const [noteDraftState, setNoteDraftState] = useState<{ key: string; text: string } | null>(null);
  const [noteDirty, setNoteDirty] = useState(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingSaveRef = useRef<{ bookKey: string; chapterNum: number; text: string } | null>(null);
  const pickerBodyRef = useRef<HTMLDivElement | null>(null);
  const readerTopRef = useRef<HTMLDivElement | null>(null);

  /* Static Bible JSON cache */
  const [loadedBooks, setLoadedBooks] = useState<Record<string, BookTexts>>({});
  const [failedBook, setFailedBook] = useState<string | null>(null);
  const [loadRetry, setLoadRetry] = useState(0);

  const book = getNTBook(bookKey);
  const bookIndex = NT_BOOKS.findIndex((b) => b.key === book.key);
  const rawChapter = chapterByBook[book.key] ?? 1;
  const chapterNum = Math.min(Math.max(1, rawChapter), book.chapters);
  const chapterKey = `${book.key}:${chapterNum}`;

  const bookTexts = loadedBooks[book.key] ?? null;
  const loadError = failedBook === book.key && !bookTexts;

  useEffect(() => {
    if (loadedBooks[book.key]) return;
    let cancelled = false;
    const loadVersion = async (v: BibleVersion): Promise<Record<string, BibleVerse[]>> => {
      const res = await fetch(`/bible/${v}/${book.key}.json`);
      if (!res.ok) throw new Error(`HTTP ${res.status} loading ${v}/${book.key}`);
      return res.json();
    };
    Promise.all([loadVersion("rvr1960"), loadVersion("ntv")])
      .then(([rvr1960, ntv]) => {
        if (cancelled) return;
        const texts: BookTexts = { rvr1960, ntv };
        setLoadedBooks((prev) => ({ ...prev, [book.key]: texts }));
        setFailedBook((curr) => (curr === book.key ? null : curr));
      })
      .catch(() => {
        if (!cancelled) setFailedBook(book.key);
      });
    return () => {
      cancelled = true;
    };
  }, [book.key, loadRetry, loadedBooks]);

  /* Close overlays on Escape */
  useEffect(() => {
    if (!pickerOpen && !prefsOpen && !mobileNotesOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPickerOpen(false);
        setPrefsOpen(false);
        setMobileNotesOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pickerOpen, prefsOpen, mobileNotesOpen]);

  /* Flush any pending debounced note save before switching chapters or unmounting */
  const flushPendingNoteSave = () => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (pendingSaveRef.current) {
      const { bookKey: bk, chapterNum: ch, text } = pendingSaveRef.current;
      pendingSaveRef.current = null;
      saveStudyNote(bk, ch, text);
      setNoteDirty(false);
    }
  };

  useEffect(
    () => () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    },
    []
  );

  const selectView = (v: ReaderView) => {
    writeStorageItem(VERSION_STORAGE_KEY, v);
  };

  const updateReaderPrefs = (patch: Partial<ReaderPrefs>) => {
    const next: ReaderPrefs = { ...readerPrefs, ...patch };
    writeStorageItem(READER_PREFS_STORAGE_KEY, JSON.stringify(next));
  };

  const navigateTo = (targetBookKey: string, targetChapter: number, scrollToReader = false) => {
    flushPendingNoteSave();
    writeStorageItem(BOOK_STORAGE_KEY, targetBookKey);
    setChapterByBook((prev) => ({ ...prev, [targetBookKey]: targetChapter }));
    setSelectedVerse(null);
    setCommentDraft("");
    setNoteDraftState(null);
    setNoteDirty(false);
    if (scrollToReader) {
      readerTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const prevTarget = useMemo(() => {
    if (chapterNum > 1) return { bookKey: book.key, chapter: chapterNum - 1, label: `${book.name} ${chapterNum - 1}` };
    if (bookIndex > 0) {
      const prevBook = NT_BOOKS[bookIndex - 1];
      return {
        bookKey: prevBook.key,
        chapter: prevBook.chapters,
        label: `${prevBook.name} ${prevBook.chapters}`,
      };
    }
    return null;
  }, [book.key, book.name, bookIndex, chapterNum]);

  const nextTarget = useMemo(() => {
    if (chapterNum < book.chapters) {
      return { bookKey: book.key, chapter: chapterNum + 1, label: `${book.name} ${chapterNum + 1}` };
    }
    if (bookIndex >= 0 && bookIndex < NT_BOOKS.length - 1) {
      const nextBook = NT_BOOKS[bookIndex + 1];
      return { bookKey: nextBook.key, chapter: 1, label: `${nextBook.name} 1` };
    }
    return null;
  }, [book.chapters, book.key, book.name, bookIndex, chapterNum]);

  const chapterVerses: Record<BibleVersion, BibleVerse[]> | null = bookTexts
    ? {
        rvr1960: bookTexts.rvr1960[String(chapterNum)] ?? [],
        ntv: bookTexts.ntv[String(chapterNum)] ?? [],
      }
    : null;

  const marksForChapter = useMemo(
    () =>
      (data.verse_marks || []).filter(
        (m) => m.book_key === book.key && m.chapter === chapterNum
      ),
    [data.verse_marks, book.key, chapterNum]
  );
  const markFor = (verse: number) => marksForChapter.find((m) => m.verse === verse);

  const savedNote = useMemo(
    () =>
      (data.study_notes || []).find(
        (n) => n.book_key === book.key && n.chapter === chapterNum
      ),
    [data.study_notes, book.key, chapterNum]
  );

  const noteText =
    noteDraftState && noteDraftState.key === chapterKey
      ? noteDraftState.text
      : (savedNote?.content ?? "");

  /* Debounced notes autosave */
  const onNoteChange = (v: string) => {
    setNoteDraftState({ key: chapterKey, text: v });
    setNoteDirty(true);
    pendingSaveRef.current = { bookKey: book.key, chapterNum, text: v };
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    const targetBook = book.key;
    const targetChapter = chapterNum;
    saveTimerRef.current = setTimeout(() => {
      pendingSaveRef.current = null;
      saveStudyNote(targetBook, targetChapter, v);
      setNoteDirty(false);
    }, 900);
  };

  const selectedMark = selectedVerse != null ? markFor(selectedVerse) : undefined;

  const toggleVerse = (verseNumber: number) => {
    if (selectedVerse === verseNumber) {
      setSelectedVerse(null);
      setCommentDraft("");
    } else {
      setSelectedVerse(verseNumber);
      setCommentDraft(markFor(verseNumber)?.comment ?? "");
    }
  };

  const applyHighlight = (color: string) => {
    if (selectedVerse == null) return;
    saveVerseMark({
      book_key: book.key,
      chapter: chapterNum,
      verse: selectedVerse,
      color,
      comment: selectedMark?.comment ?? "",
    });
  };

  const saveComment = () => {
    if (selectedVerse == null) return;
    saveVerseMark({
      book_key: book.key,
      chapter: chapterNum,
      verse: selectedVerse,
      color: selectedMark?.color ?? "",
      comment: commentDraft,
    });
  };

  /* Phrase history */
  const history = useMemo(
    () =>
      [...data.scripture_logs]
        .filter((s) => s.done || s.highlight_phrase)
        .sort((a, b) => b.date.localeCompare(a.date)),
    [data.scripture_logs]
  );

  const planVerses = chapter?.versions[view === "paralela" ? "rvr1960" : view] ?? [];

  const noteStatus = noteDirty
    ? "Escribiendo…"
    : cloudStatus === "syncing"
      ? "Guardando…"
      : cloudStatus === "saved"
        ? "Guardado ✓"
        : savedNote
          ? "Guardado ✓"
          : "";

  const fontSizeClass =
    FONT_SIZE_OPTIONS.find((opt) => opt.key === readerPrefs.fontSize)?.className ??
    FONT_SIZE_OPTIONS[1].className;
  const typefaceClass =
    TYPEFACE_OPTIONS.find((opt) => opt.key === readerPrefs.typeface)?.className ??
    TYPEFACE_OPTIONS[0].className;
  const readerTextClass = `${fontSizeClass} ${typefaceClass}`;

  const hasChapterNotes = Boolean(noteText.trim());

  const verseRow = (n: number, text: string, versionTag?: string) => {
    const mark = markFor(n);
    const selected = selectedVerse === n;
    return (
      <p
        key={`${versionTag ?? "v"}-${n}`}
        role="button"
        tabIndex={0}
        aria-pressed={selected}
        onClick={() => toggleVerse(n)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            toggleVerse(n);
          }
        }}
        className={`${readerTextClass} text-reader-ink rounded-md px-1.5 py-0.5 -mx-1.5 cursor-pointer transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
          mark?.color ? highlightClass(mark.color) : ""
        } ${selected ? "ring-2 ring-primary/60" : "hover:bg-reader-ink/5"}`}
      >
        <sup className="mr-1.5 text-[11px] font-semibold font-sans text-reader-muted select-none">
          {n}
        </sup>
        {text}
        {mark?.comment ? (
          <MessageSquare
            size={13}
            aria-hidden="true"
            className="inline-block ml-1.5 -mt-0.5 text-current opacity-70"
          />
        ) : null}
      </p>
    );
  };

  const verseEditor = selectedVerse != null && (
    <div className="sticky bottom-[calc(var(--mobile-nav-height,4.5rem)+0.5rem)] lg:bottom-4 z-20 mt-4 rounded-xl border border-primary/30 bg-surface-raised p-3.5 space-y-2.5 shadow-lg">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold text-ink">
          {book.name} {chapterNum}:{selectedVerse}
        </p>
        <button
          type="button"
          onClick={() => {
            setSelectedVerse(null);
            setCommentDraft("");
          }}
          aria-label="Cerrar panel de versículo"
          className="inline-flex items-center justify-center min-h-11 min-w-11 -mr-2 -my-2 rounded-lg text-muted hover:bg-hover hover:text-ink transition"
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] text-muted uppercase tracking-wide mr-1">Subrayar</span>
        {HIGHLIGHTS.map((h) => (
          <button
            key={h.key}
            type="button"
            title={h.label}
            aria-label={`Subrayar en ${h.label}`}
            aria-pressed={selectedMark?.color === h.key}
            onClick={() => applyHighlight(h.key)}
            className="inline-flex items-center justify-center min-h-11 min-w-11 rounded-full hover:bg-hover transition"
          >
            <span
              className={`w-7 h-7 rounded-full ${h.swatch} border-2 transition ${
                selectedMark?.color === h.key ? "border-ink scale-110" : "border-line-strong"
              }`}
            />
          </button>
        ))}
        {selectedMark?.color && (
          <button
            type="button"
            onClick={() => applyHighlight("")}
            className="inline-flex items-center justify-center min-h-11 px-3 rounded-lg text-xs text-muted underline underline-offset-2 hover:bg-hover hover:text-ink transition"
          >
            Quitar subrayado
          </button>
        )}
      </div>
      <textarea
        className="input-field min-h-[64px] !text-sm"
        rows={2}
        placeholder="Comentario sobre este versículo…"
        value={commentDraft}
        onChange={(e) => setCommentDraft(e.target.value)}
      />
      <div className="flex flex-wrap gap-2">
        <PrimaryButton onClick={saveComment} className="min-h-11 text-on-primary">
          Guardar comentario
        </PrimaryButton>
        <SecondaryButton
          onClick={() => {
            setSelectedVerse(null);
            setCommentDraft("");
          }}
          className="min-h-11"
        >
          Cerrar
        </SecondaryButton>
      </div>
    </div>
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title="Palabra · Estudio"
        subtitle={`Estudio de ${book.name}: lee, subraya, comenta y toma notas. Todo queda guardado.`}
        action={
          <a
            href="#lectura-del-dia"
            className="inline-flex items-center min-h-11 text-sm text-primary underline underline-offset-4 hover:text-primary-bright transition"
          >
            Ir a la lectura del día
          </a>
        }
      />

      {/* Compact sticky navigation and reading settings bar */}
      <div ref={readerTopRef} className="scroll-mt-4" />
      <div className="sticky top-2 z-30 space-y-2">
        <div className="rounded-2xl border border-line bg-surface-raised/95 backdrop-blur-md p-2 shadow-sm">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setPickerOpen((open) => !open);
                setPrefsOpen(false);
              }}
              aria-expanded={pickerOpen}
              aria-controls="bible-book-chapter-picker"
              className="inline-flex items-center justify-between gap-2 min-h-11 flex-1 sm:flex-initial min-w-[10rem] px-3.5 rounded-xl border border-line bg-surface-soft text-sm font-semibold text-ink hover:bg-hover transition"
            >
              <span className="truncate">
                {book.name} · Cap. {chapterNum}
              </span>
              {pickerOpen ? (
                <ChevronUp size={16} aria-hidden="true" className="text-muted shrink-0" />
              ) : (
                <ChevronDown size={16} aria-hidden="true" className="text-muted shrink-0" />
              )}
            </button>

            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                disabled={!prevTarget}
                onClick={() => prevTarget && navigateTo(prevTarget.bookKey, prevTarget.chapter, true)}
                title={prevTarget ? `Anterior: ${prevTarget.label}` : "Inicio del Nuevo Testamento"}
                aria-label={prevTarget ? `Capítulo anterior (${prevTarget.label})` : "Capítulo anterior"}
                className="inline-flex items-center justify-center min-h-11 min-w-11 rounded-xl border border-line bg-surface-soft text-ink hover:bg-hover transition disabled:opacity-40"
              >
                <ChevronLeft size={18} aria-hidden="true" />
              </button>
              <button
                type="button"
                disabled={!nextTarget}
                onClick={() => nextTarget && navigateTo(nextTarget.bookKey, nextTarget.chapter, true)}
                title={nextTarget ? `Siguiente: ${nextTarget.label}` : "Fin del Nuevo Testamento"}
                aria-label={nextTarget ? `Capítulo siguiente (${nextTarget.label})` : "Capítulo siguiente"}
                className="inline-flex items-center justify-center min-h-11 min-w-11 rounded-xl border border-line bg-surface-soft text-ink hover:bg-hover transition disabled:opacity-40"
              >
                <ChevronRight size={18} aria-hidden="true" />
              </button>
            </div>

            <div className="ml-auto inline-flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setPrefsOpen((open) => !open);
                  setPickerOpen(false);
                }}
                aria-expanded={prefsOpen}
                aria-controls="bible-reader-prefs-panel"
                aria-label="Ajustes de lectura"
                title="Ajustes de lectura"
                className={`inline-flex items-center justify-center min-h-11 min-w-11 px-3 rounded-xl border text-sm font-semibold transition ${
                  prefsOpen
                    ? "border-primary bg-primary text-on-primary"
                    : "border-line bg-surface-soft text-ink hover:bg-hover"
                }`}
              >
                Aa
              </button>
              <button
                type="button"
                onClick={() => {
                  setPickerOpen(false);
                  setPrefsOpen(false);
                  setMobileNotesOpen(true);
                }}
                aria-expanded={mobileNotesOpen}
                className="lg:hidden relative inline-flex items-center justify-center gap-1.5 min-h-11 px-3.5 rounded-xl border border-primary/40 bg-primary/15 text-sm font-semibold text-ink hover:bg-primary/20 transition"
              >
                <NotebookPen size={16} aria-hidden="true" className="text-primary-bright" />
                <span>Notas</span>
                {hasChapterNotes && (
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 rounded-full bg-primary-bright"
                  />
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Collapsible reading settings popover */}
        {prefsOpen && (
          <div
            id="bible-reader-prefs-panel"
            role="region"
            aria-label="Ajustes de lectura"
            className="rounded-2xl border border-line bg-surface-raised p-3.5 shadow-lg space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-muted">Tamaño</span>
                <div className="inline-flex rounded-xl border border-line bg-surface-soft p-0.5 gap-0.5">
                  {FONT_SIZE_OPTIONS.map((opt) => {
                    const active = readerPrefs.fontSize === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => updateReaderPrefs({ fontSize: opt.key })}
                        aria-label={opt.ariaLabel}
                        aria-pressed={active}
                        className={`min-h-11 min-w-11 px-3 rounded-[10px] text-sm transition ${
                          active
                            ? "border border-primary bg-primary text-on-primary font-semibold shadow-sm"
                            : "text-ink hover:bg-hover"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-muted">Tipografía</span>
                <div className="inline-flex rounded-xl border border-line bg-surface-soft p-0.5 gap-0.5">
                  {TYPEFACE_OPTIONS.map((opt) => {
                    const active = readerPrefs.typeface === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => updateReaderPrefs({ typeface: opt.key })}
                        aria-pressed={active}
                        className={`min-h-11 px-3.5 rounded-[10px] text-sm transition ${opt.className} ${
                          active
                            ? "border border-primary bg-primary text-on-primary font-semibold shadow-sm"
                            : "text-ink hover:bg-hover"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Collapsible book and chapter picker drawer */}
        {pickerOpen && (
          <div
            id="bible-book-chapter-picker"
            role="region"
            aria-label="Selector de libro y capítulo"
            className="rounded-2xl border border-line bg-surface-raised shadow-xl overflow-hidden"
          >
            <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-line">
              <div>
                <p className="text-sm font-semibold text-ink">
                  {book.name} · {book.chapters} capítulo{book.chapters === 1 ? "" : "s"}
                </p>
                <p className="text-xs text-muted">
                  Nuevo Testamento · {NT_BOOKS.length} libros disponibles
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                aria-label="Cerrar selector"
                className="inline-flex items-center justify-center min-h-11 min-w-11 -mr-1 rounded-xl text-muted hover:bg-hover hover:text-ink transition"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <div
              ref={pickerBodyRef}
              className="max-h-[min(65vh,32rem)] overflow-y-auto overscroll-contain p-4 space-y-5"
            >
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                  Capítulos de {book.name}
                </p>
                <div className="grid grid-cols-5 sm:grid-cols-8 md:grid-cols-10 gap-1.5">
                  {Array.from({ length: book.chapters }, (_, i) => i + 1).map((c) => {
                    const active = chapterNum === c;
                    return (
                      <button
                        key={c}
                        type="button"
                        onClick={() => {
                          navigateTo(book.key, c, true);
                          setPickerOpen(false);
                        }}
                        aria-pressed={active}
                        className={`min-h-11 min-w-11 rounded-xl border text-sm transition ${
                          active
                            ? "border-primary bg-primary text-on-primary font-semibold shadow-sm"
                            : "border-line bg-surface-soft text-ink hover:bg-hover"
                        }`}
                      >
                        {c}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2 border-t border-line pt-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                  Libros del Nuevo Testamento
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-1.5">
                  {NT_BOOKS.map((availableBook) => {
                    const active = book.key === availableBook.key;
                    return (
                      <button
                        key={availableBook.key}
                        type="button"
                        onClick={() => {
                          navigateTo(availableBook.key, 1, false);
                          if (availableBook.chapters === 1) {
                            setPickerOpen(false);
                          } else {
                            pickerBodyRef.current?.scrollTo({ top: 0, behavior: "smooth" });
                          }
                        }}
                        aria-pressed={active}
                        className={`min-h-11 px-3 rounded-xl border text-sm text-left transition truncate ${
                          active
                            ? "border-primary bg-primary text-on-primary font-semibold"
                            : "border-line bg-surface-soft text-ink hover:bg-hover"
                        }`}
                      >
                        {availableBook.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              <p className="text-xs text-muted border-t border-line pt-3">
                Antiguo Testamento: todavía no está disponible como biblioteca completa.
                El plan semanal incluye los Salmos 23, 91 y 51.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Book introduction accordion */}
      <GlassCard className="space-y-3">
        <button
          type="button"
          onClick={() => setIntroOpen((v) => !v)}
          className="w-full min-h-11 flex items-center justify-between gap-2 text-left"
          aria-expanded={introOpen}
        >
          <div>
            <h2 className="text-base font-semibold text-ink">{book.intro.title}</h2>
            <p className="text-xs text-muted">Autor, propósito, temas y bosquejo del libro</p>
          </div>
          {introOpen ? (
            <ChevronUp size={18} aria-hidden="true" className="text-muted shrink-0" />
          ) : (
            <ChevronDown size={18} aria-hidden="true" className="text-muted shrink-0" />
          )}
        </button>
        {introOpen && (
          <div className="space-y-3 text-sm text-ink leading-relaxed border-t border-line pt-3">
            <p>
              <span className="font-medium">Autor y fecha: </span>
              {book.intro.author}
            </p>
            <p>
              <span className="font-medium">Destinatarios: </span>
              {book.intro.audience}
            </p>
            <p>
              <span className="font-medium">Propósito: </span>
              {book.intro.purpose}
            </p>
            <div>
              <p className="font-medium mb-1">Temas clave</p>
              <ul className="list-disc pl-5 space-y-0.5 text-muted">
                {book.intro.themes.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </div>
            <div>
              <p className="font-medium mb-1">Bosquejo</p>
              <ul className="space-y-0.5 text-muted">
                {book.intro.outline.map((o) => (
                  <li key={o.ch}>
                    <span className="text-primary font-medium">Cap. {o.ch}:</span> {o.label}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </GlassCard>

      {/* Study workspace: Bible reader + side-by-side Notes on lg+ */}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:items-start">
        {/* Bible reader — always visible and scrolling naturally with the page */}
        <GlassCard className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-ink">
              {book.name} {chapterNum}
            </h3>
            <div className="inline-flex rounded-xl border border-line bg-surface-soft p-0.5 gap-0.5">
              {(["rvr1960", "ntv", "paralela"] as const).map((v) => {
                const active = view === v;
                return (
                  <button
                    key={v}
                    type="button"
                    onClick={() => selectView(v)}
                    className={`seg-btn min-h-11 px-3 text-xs sm:text-sm rounded-[10px] transition-colors ${
                      active
                        ? "border border-primary bg-primary text-on-primary font-semibold shadow-sm"
                        : "border border-transparent text-ink hover:bg-hover"
                    }`}
                    aria-pressed={active}
                  >
                    {v === "paralela" ? "Paralela" : BIBLE_VERSION_LABELS[v]}
                  </button>
                );
              })}
            </div>
          </div>
          <p className="text-xs text-subtle">
            Toca o selecciona un versículo con Enter/Espacio para subrayarlo o comentarlo.
          </p>

          <div className="bible-reader rounded-xl border border-reader-line bg-reader text-reader-ink px-4 py-5 sm:px-6 sm:py-6">
            {loadError ? (
              <div className="space-y-3 max-w-[65ch] mx-auto">
                <p className="text-sm text-reader-muted">
                  No se pudo cargar el texto de {book.name}. Revisa tu conexión.
                </p>
                <SecondaryButton
                  onClick={() => {
                    setFailedBook(null);
                    setLoadRetry((n) => n + 1);
                  }}
                  className="min-h-11"
                >
                  Reintentar
                </SecondaryButton>
              </div>
            ) : !chapterVerses ? (
              <p className="text-sm text-reader-muted max-w-[65ch] mx-auto">
                Cargando {book.name}…
              </p>
            ) : view === "paralela" ? (
              <div className="space-y-4">
                {(() => {
                  // NTV omits a few verses (e.g. Mt 17:21); align by verse number instead of array index
                  const ntvByNum = new Map(chapterVerses.ntv.map((v) => [v.n, v.t]));
                  return chapterVerses.rvr1960.map((rv) => (
                    <div
                      key={rv.n}
                      className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-5 border-b border-reader-line/60 pb-3.5 last:border-b-0 last:pb-0"
                    >
                      <div>
                        <p className="text-[10px] font-sans uppercase tracking-wide text-reader-muted mb-0.5">
                          RVR 1960
                        </p>
                        {verseRow(rv.n, rv.t, "rvr")}
                      </div>
                      <div>
                        <p className="text-[10px] font-sans uppercase tracking-wide text-reader-muted mb-0.5">
                          NTV
                        </p>
                        {ntvByNum.has(rv.n) ? (
                          verseRow(rv.n, ntvByNum.get(rv.n) ?? "", "ntv")
                        ) : (
                          <p className="leading-[1.75] text-[13px] text-reader-muted/80 italic px-1 -mx-1">
                            (versículo no presente en NTV)
                          </p>
                        )}
                      </div>
                    </div>
                  ));
                })()}
              </div>
            ) : (
              <div className="max-w-[65ch] mx-auto space-y-3">
                <p className="text-[11px] font-sans uppercase tracking-wider font-medium mb-3 text-reader-muted">
                  {book.name} {chapterNum} · {BIBLE_VERSION_LABELS[view]}
                </p>
                {chapterVerses[view].map((v) => verseRow(v.n, v.t))}
              </div>
            )}

            <p className="mt-6 pt-3 border-t border-reader-line text-[11px] font-sans text-reader-muted leading-snug max-w-[65ch] mx-auto">
              Reina-Valera 1960 © Sociedades Bíblicas Unidas. Nueva Traducción Viviente (NTV) ©
              Tyndale House Foundation. Uso personal de meditación.
            </p>
          </div>

          {verseEditor}

          {/* Chapter footer pagination for natural end-of-chapter reading flow */}
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-line">
            <SecondaryButton
              disabled={!prevTarget}
              onClick={() => prevTarget && navigateTo(prevTarget.bookKey, prevTarget.chapter, true)}
              className="min-h-11 inline-flex items-center gap-1.5 text-xs sm:text-sm"
            >
              <ChevronLeft size={16} aria-hidden="true" />
              <span>{prevTarget ? prevTarget.label : "Inicio"}</span>
            </SecondaryButton>
            <SecondaryButton
              disabled={!nextTarget}
              onClick={() => nextTarget && navigateTo(nextTarget.bookKey, nextTarget.chapter, true)}
              className="min-h-11 inline-flex items-center gap-1.5 text-xs sm:text-sm"
            >
              <span>{nextTarget ? nextTarget.label : "Final"}</span>
              <ChevronRight size={16} aria-hidden="true" />
            </SecondaryButton>
          </div>
        </GlassCard>

        {/* Desktop side-by-side Notes panel */}
        <GlassCard className="hidden lg:block lg:sticky lg:top-20 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-ink">
              Mis notas · {book.name} {chapterNum}
            </h3>
            {noteStatus && <span className="text-[11px] text-primary-bright">{noteStatus}</span>}
          </div>
          <NotesEditor
            value={noteText}
            onChange={onNoteChange}
            placeholder="Escribe aquí tus notas de estudio de este capítulo: qué te dice Dios, qué no entiendes, qué vas a aplicar… Usa la barra de formato. Se guardan solas."
          />
          <p className="text-[11px] text-subtle">
            Las notas son por capítulo y se guardan automáticamente en tu nube.
          </p>
        </GlassCard>
      </div>

      {/* Mobile slide-up Notes bottom sheet overlay (preserves reader scroll position) */}
      {mobileNotesOpen && (
        <div className="mobile-sheet-layer lg:hidden fixed inset-x-0 top-0 z-[70] flex flex-col justify-end pointer-events-none">
          <button
            type="button"
            className="absolute inset-0 bg-scrim pointer-events-auto"
            aria-label="Cerrar notas"
            onClick={() => setMobileNotesOpen(false)}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Mis notas de ${book.name} ${chapterNum}`}
            className="relative mobile-sheet overflow-hidden flex flex-col rounded-t-3xl border border-line shadow-2xl pointer-events-auto"
          >
            <div className="flex items-center justify-between gap-2 px-4 pt-3 pb-2.5 border-b border-line shrink-0">
              <div className="min-w-0">
                <p className="text-base font-semibold text-ink truncate">
                  Mis notas · {book.name} {chapterNum}
                </p>
                <p className="text-xs text-primary-bright">
                  {noteStatus || "Se guardan automáticamente"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMobileNotesOpen(false)}
                aria-label="Cerrar notas"
                className="inline-flex items-center justify-center min-h-11 min-w-11 rounded-full bg-surface-soft text-muted hover:bg-hover hover:text-ink transition shrink-0"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <div className="overflow-y-auto overscroll-contain px-4 py-3 pb-5 space-y-2.5 touch-pan-y">
              <NotesEditor
                value={noteText}
                onChange={onNoteChange}
                minHeightClass="min-h-[38vh]"
                placeholder="Escribe aquí tus notas de estudio de este capítulo… Se guardan solas."
              />
              <p className="text-[11px] text-subtle">
                Las notas son por capítulo y se guardan automáticamente en tu nube.
              </p>
            </div>
          </div>
        </div>
      )}

      <div id="lectura-del-dia" className="scroll-mt-24">
        <h2 className="text-lg font-semibold text-ink">Lectura del día</h2>
        <p className="text-sm text-muted">
          Una lectura del plan semanal, independiente del libro que estás estudiando.
        </p>
      </div>
      <GlassCard className="space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs text-primary uppercase tracking-wide font-medium">
              {passage.dayLabel} · {passage.focus}
            </p>
            <h2 className="text-xl font-semibold text-ink">{passage.title}</h2>
            <p className="text-sm text-muted">{passage.reference} · capítulo completo abajo</p>
          </div>
          {done && <span className="tag tag--ok shrink-0">Hoy leído</span>}
        </div>

        <div className="bible-reader rounded-xl border border-reader-line bg-reader text-reader-ink px-4 py-5 sm:px-6 sm:py-6">
          {planVerses.length === 0 ? (
            <p className="text-sm text-reader-muted max-w-[65ch] mx-auto">
              Texto no disponible para este pasaje.
            </p>
          ) : (
            <div className="max-w-[65ch] mx-auto space-y-2.5">
              {planVerses.map((v) => (
                <p key={v.n} className={`${readerTextClass} text-reader-ink`}>
                  <sup className="mr-1.5 text-[11px] font-semibold font-sans text-reader-muted select-none">
                    {v.n}
                  </sup>
                  {v.t}
                </p>
              ))}
            </div>
          )}
        </div>

        <TextArea
          label="Frase que se me quedó / verdad del día"
          value={phrase}
          onChange={setPhrase}
          rows={3}
          placeholder="Escribe aquí la frase…"
        />
        <div className="flex flex-wrap gap-2">
          <PrimaryButton
            disabled={busy}
            className="min-h-11 text-on-primary"
            onClick={() =>
              void persist(
                () => {
                  saveScripture({
                    date,
                    passage_key: passage.key,
                    done: true,
                    highlight_phrase: phrase,
                  });
                  setMarkedDoneDate(date);
                },
                "Frase archivada. Cuadro limpio.",
                { clear: () => setPhrase("") }
              )
            }
          >
            {busy ? "Guardando…" : "Guardar y limpiar"}
          </PrimaryButton>
          {existing?.highlight_phrase && (
            <SecondaryButton
              onClick={() => setPhrase(existing.highlight_phrase)}
              className="min-h-11"
            >
              Cargar frase de hoy
            </SecondaryButton>
          )}
        </div>
        <SaveBanner msg={msg} busy={busy} />
      </GlassCard>

      <GlassCard className="space-y-2">
        <h3 className="text-sm font-semibold text-ink">Plan de la semana</h3>
        <ul className="space-y-1">
          {PASSAGES.map((p) => (
            <li
              key={p.key}
              className={`text-sm flex justify-between gap-2 py-1 ${
                p.dayIndex === dayIdx ? "text-primary font-medium" : "text-muted"
              }`}
            >
              <span>
                {p.dayLabel}: {p.title}
              </span>
              <span className="text-xs text-subtle">{p.focus}</span>
            </li>
          ))}
        </ul>
      </GlassCard>

      <ArchiveSection title="Archivo de frases" count={history.length}>
        {history.map((h) => {
          const p = PASSAGES.find((x) => x.key === h.passage_key);
          return (
            <ArchiveItem
              key={h.id}
              date={h.date}
              title={p?.title || h.passage_key}
              body={h.highlight_phrase || "(sin frase)"}
              badge={h.done ? "Leído" : undefined}
            />
          );
        })}
      </ArchiveSection>
    </div>
  );
}
