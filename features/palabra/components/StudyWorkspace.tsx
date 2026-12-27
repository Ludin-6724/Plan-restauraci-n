"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useCloudStatus, useData } from "@/lib/data-context";
import type { BibleVerse, BibleVersion } from "@/lib/seeds/bible-chapters";
import { BIBLE_VERSION_LABELS } from "@/lib/seeds/bible-chapters";
import { getNTBook, NT_BOOKS } from "@/lib/seeds/nt-books";
import { todayISO } from "@/lib/plan-calendar";
import { SecondaryButton } from "@/components/ui/Glass";
import { useUndoToast } from "@/components/ui/UndoToast";
import { useReaderStorage } from "../hooks/use-reader-storage";
import { useStudyNoteAutosave } from "../hooks/use-study-note-autosave";
import { chapterStatusMap } from "../utils/notes-index";
import { formatPassageRef, normalizeRange } from "../utils/passage-ref";
import { appendQuote } from "../utils/notes-markdown";
import { shouldMarkStudied, studyPassageKey } from "../utils/study-progress";
import { BibleReader } from "./BibleReader";
import { BookChapterPicker } from "./BookChapterPicker";
import { BookIntroCard } from "./BookIntroCard";
import { ReaderPrefsPanel } from "./ReaderPrefsPanel";
import { ReaderToolbar, type NavTarget } from "./ReaderToolbar";
import { StudyNotesDesktopCard, StudyNotesSheet } from "./StudyNotesPanel";
import { StudySplitPane } from "./StudySplitPane";
import { VerseActionPanel } from "./VerseActionPanel";
import type { SermonIdeaDraft } from "./SermonIdeaSheet";
import { DailyReadingCard } from "./DailyReadingCard";

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  return Boolean(target.closest("[contenteditable='true']"));
}

type BookTexts = Record<BibleVersion, Record<string, BibleVerse[]>>;

type Props = {
  focusMode: boolean;
  onToggleFocus: () => void;
  onNewIdea: (draft: SermonIdeaDraft, passageText: string) => void;
};

export function StudyWorkspace({ focusMode, onToggleFocus, onNewIdea }: Props) {
  const { data, saveStudyNote, saveVerseMark, markScriptureStudied } = useData();
  const cloudStatus = useCloudStatus();
  const { showToast } = useUndoToast();
  const reader = useReaderStorage();
  const { view, prefs } = reader;

  const book = getNTBook(reader.bookKey);
  const bookIndex = NT_BOOKS.findIndex((b) => b.key === book.key);
  const chapter = Math.min(Math.max(1, reader.chapterByBook[book.key] ?? 1), book.chapters);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [introOpen, setIntroOpen] = useState(false);
  const [notesSheetOpen, setNotesSheetOpen] = useState(false);
  const [anchor, setAnchor] = useState<number | null>(null);
  const [rangeEnd, setRangeEnd] = useState<number | null>(null);
  const [multiSelect, setMultiSelect] = useState(false);
  const [commentDraft, setCommentDraft] = useState("");
  const [commentSavedFor, setCommentSavedFor] = useState<string | null>(null);
  const readerTopRef = useRef<HTMLDivElement | null>(null);
  const readerSurfaceRef = useRef<HTMLElement | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);

  /* Static Bible JSON cache */
  const [loadedBooks, setLoadedBooks] = useState<Record<string, BookTexts>>({});
  const [failedBook, setFailedBook] = useState<string | null>(null);
  const [loadRetry, setLoadRetry] = useState(0);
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
        setLoadedBooks((prev) => ({ ...prev, [book.key]: { rvr1960, ntv } }));
        setFailedBook((curr) => (curr === book.key ? null : curr));
      })
      .catch(() => {
        if (!cancelled) setFailedBook(book.key);
      });
    return () => {
      cancelled = true;
    };
  }, [book.key, loadRetry, loadedBooks]);

  /* Keyboard shortcuts for flow state (Escape, F for focus mode, N for notes panel) */
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (pickerOpen || prefsOpen || introOpen) {
          setPickerOpen(false);
          setPrefsOpen(false);
          setIntroOpen(false);
          return;
        }
        if (isEditableTarget(e.target)) {
          (e.target as HTMLElement).blur();
          return;
        }
        if (focusMode) {
          onToggleFocus();
        }
        return;
      }

      if (e.metaKey || e.ctrlKey || e.altKey || isEditableTarget(e.target)) return;
      const key = e.key.toLowerCase();
      if (key === "f") {
        e.preventDefault();
        onToggleFocus();
      } else if (key === "n") {
        e.preventDefault();
        if (window.matchMedia("(min-width: 1024px)").matches) {
          reader.setNotesOpen(!reader.notesOpen);
        } else {
          setNotesSheetOpen((o) => !o);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pickerOpen, prefsOpen, introOpen, focusMode, onToggleFocus, reader]);

  /* Passive chapter reading progress bar (direct DOM transform, zero React re-renders) */
  useEffect(() => {
    let rafId = 0;
    const updateProgress = () => {
      rafId = 0;
      const el = readerSurfaceRef.current;
      const bar = progressBarRef.current;
      if (!el || !bar) return;
      const rect = el.getBoundingClientRect();
      const scrollable = el.offsetHeight - window.innerHeight * 0.65;
      if (scrollable <= 40) {
        bar.style.transform = "scaleX(0)";
        return;
      }
      const progressed = Math.min(1, Math.max(0, (80 - rect.top) / scrollable));
      bar.style.transform = `scaleX(${progressed.toFixed(4)})`;
    };
    const schedule = () => {
      if (!rafId) rafId = window.requestAnimationFrame(updateProgress);
    };
    updateProgress();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [book.key, chapter, view, reader.notesOpen, focusMode]);

  const chapterVerses = bookTexts
    ? { rvr1960: bookTexts.rvr1960[String(chapter)] ?? [], ntv: bookTexts.ntv[String(chapter)] ?? [] }
    : null;

  const marksForChapter = useMemo(
    () => (data.verse_marks || []).filter((m) => m.book_key === book.key && m.chapter === chapter),
    [data.verse_marks, book.key, chapter]
  );
  const ideaVerses = useMemo(() => {
    const set = new Set<number>();
    for (const idea of data.sermon_ideas || []) {
      if (idea.book_key !== book.key || idea.chapter !== chapter || idea.verse_start == null) continue;
      const { start, end } = normalizeRange(idea.verse_start, idea.verse_end);
      for (let v = start; v <= end; v++) set.add(v);
    }
    return set;
  }, [data.sermon_ideas, book.key, chapter]);
  const pickerStatus = useMemo(
    () => chapterStatusMap(book.key, data.study_notes || [], data.verse_marks || []),
    [book.key, data.study_notes, data.verse_marks]
  );
  const savedNote = useMemo(
    () => (data.study_notes || []).find((n) => n.book_key === book.key && n.chapter === chapter),
    [data.study_notes, book.key, chapter]
  );

  /* Auto-mark "Palabra" for today when the study is meaningful */
  const today = todayISO();
  const studiedToday = data.scripture_logs.some((s) => s.date === today && s.done);
  const markStudied = useCallback(() => {
    if (studiedToday) return;
    markScriptureStudied(today, studyPassageKey(book.key, chapter));
    showToast({ message: "✓ Palabra marcada por hoy. ¡Bien hecho!", durationMs: 4000 });
  }, [book.key, chapter, markScriptureStudied, showToast, studiedToday, today]);

  const notes = useStudyNoteAutosave({
    bookKey: book.key,
    chapter,
    savedText: savedNote?.content ?? "",
    save: saveStudyNote,
    onSaved: (text) => {
      if (shouldMarkStudied({ noteText: text })) markStudied();
    },
  });

  const noteStatus = notes.dirty
    ? "Escribiendo…"
    : cloudStatus === "syncing"
      ? "Guardando…"
      : savedNote || cloudStatus === "saved"
        ? "Guardado ✓"
        : "";

  /* Navigation */
  const clearSelection = () => {
    setAnchor(null);
    setRangeEnd(null);
    setMultiSelect(false);
    setCommentDraft("");
    setCommentSavedFor(null);
  };

  const navigateTo = (bookKey: string, targetChapter: number, scroll = false) => {
    notes.flush();
    reader.setPosition(bookKey, targetChapter);
    clearSelection();
    notes.reset();
    if (scroll) readerTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const prevTarget: NavTarget = useMemo(() => {
    if (chapter > 1) return { bookKey: book.key, chapter: chapter - 1, label: `${book.name} ${chapter - 1}` };
    if (bookIndex > 0) {
      const prev = NT_BOOKS[bookIndex - 1];
      return { bookKey: prev.key, chapter: prev.chapters, label: `${prev.name} ${prev.chapters}` };
    }
    return null;
  }, [book.key, book.name, bookIndex, chapter]);

  const nextTarget: NavTarget = useMemo(() => {
    if (chapter < book.chapters) return { bookKey: book.key, chapter: chapter + 1, label: `${book.name} ${chapter + 1}` };
    if (bookIndex >= 0 && bookIndex < NT_BOOKS.length - 1) {
      const next = NT_BOOKS[bookIndex + 1];
      return { bookKey: next.key, chapter: 1, label: `${next.name} 1` };
    }
    return null;
  }, [book.chapters, book.key, book.name, bookIndex, chapter]);

  /* Verse selection */
  const selection = anchor != null ? normalizeRange(anchor, rangeEnd) : null;
  const isRange = selection != null && selection.start !== selection.end;
  const selectionRef =
    selection != null
      ? formatPassageRef({ bookKey: book.key, chapter, verseStart: selection.start, verseEnd: selection.end })
      : "";
  const markFor = (verse: number) => marksForChapter.find((m) => m.verse === verse);

  const onVerseTap = (verse: number, extend: boolean) => {
    if (anchor != null && (extend || multiSelect)) {
      setRangeEnd(verse === anchor ? null : verse);
      setMultiSelect(false);
      setCommentSavedFor(null);
      return;
    }
    if (anchor === verse && rangeEnd == null) {
      clearSelection();
      return;
    }
    setAnchor(verse);
    setRangeEnd(null);
    setCommentDraft(markFor(verse)?.comment ?? "");
    setCommentSavedFor(null);
    if (!reader.hintDismissed) reader.dismissHint();
  };

  const selectedVerses = selection
    ? Array.from({ length: selection.end - selection.start + 1 }, (_, i) => selection.start + i)
    : [];
  const selectedColors = selectedVerses.map((v) => markFor(v)?.color ?? "");
  const activeColor =
    selectedColors.length > 0 && selectedColors.every((c) => c === selectedColors[0]) ? selectedColors[0] : "";
  const anyHighlighted = selectedColors.some(Boolean);

  const selectedText = (() => {
    if (!chapterVerses || !selection) return "";
    const version: BibleVersion = view === "paralela" ? "rvr1960" : view;
    return chapterVerses[version]
      .filter((v) => v.n >= selection.start && v.n <= selection.end)
      .map((v) => v.t)
      .join(" ");
  })();
  const versionLabel = BIBLE_VERSION_LABELS[view === "paralela" ? "rvr1960" : view];

  const applyHighlight = (color: string) => {
    for (const verse of selectedVerses) {
      saveVerseMark({
        book_key: book.key,
        chapter,
        verse,
        color,
        comment: markFor(verse)?.comment ?? "",
      });
    }
    if (color) markStudied();
  };

  const saveComment = () => {
    if (anchor == null || isRange) return;
    saveVerseMark({
      book_key: book.key,
      chapter,
      verse: anchor,
      color: markFor(anchor)?.color ?? "",
      comment: commentDraft,
    });
    setCommentSavedFor(`${book.key}:${chapter}:${anchor}`);
    if (commentDraft.trim()) markStudied();
  };

  const insertInNotes = () => {
    if (!selectedText) return;
    notes.onChange(appendQuote(notes.text, `${selectionRef} (${versionLabel})`, selectedText));
    if (window.matchMedia("(max-width: 1023px)").matches) {
      setNotesSheetOpen(true);
    } else if (!reader.notesOpen) {
      reader.setNotesOpen(true);
    }
    showToast({ message: `${selectionRef} citado en tus notas`, durationMs: 3000 });
  };

  const openIdea = (withSelection: boolean) => {
    const hasSel = withSelection && selection != null;
    const chapterText = chapterVerses
      ? chapterVerses[view === "paralela" ? "rvr1960" : view].map((v) => `${v.n} ${v.t}`).join(" ")
      : "";
    onNewIdea(
      {
        title: "",
        book_key: book.key,
        chapter,
        verse_start: hasSel ? selection.start : null,
        verse_end: hasSel ? selection.end : null,
        content: "",
        status: "seed",
      },
      hasSel ? selectedText : chapterText
    );
  };

  const chapterTitle = `Mis notas · ${book.name} ${chapter}`;

  return (
    <div className={focusMode ? "space-y-4" : "space-y-5"}>
      <div ref={readerTopRef} className="scroll-mt-4" />
      <div className="sticky top-2 z-30 space-y-2">
        <ReaderToolbar
          title={`${book.name} · Cap. ${chapter}`}
          pickerOpen={pickerOpen}
          prefsOpen={prefsOpen}
          introOpen={introOpen}
          focusMode={focusMode}
          notesOpen={reader.notesOpen}
          hasNotes={Boolean(notes.text.trim())}
          prevTarget={prevTarget}
          nextTarget={nextTarget}
          progressBarRef={progressBarRef}
          onTogglePicker={() => {
            setPickerOpen((o) => !o);
            setPrefsOpen(false);
            setIntroOpen(false);
          }}
          onTogglePrefs={() => {
            setPrefsOpen((o) => !o);
            setPickerOpen(false);
            setIntroOpen(false);
          }}
          onToggleIntro={() => {
            setIntroOpen((o) => !o);
            setPickerOpen(false);
            setPrefsOpen(false);
          }}
          onToggleFocus={onToggleFocus}
          onToggleNotesPane={() => reader.setNotesOpen(!reader.notesOpen)}
          onNavigate={(t) => navigateTo(t.bookKey, t.chapter, true)}
          onOpenNotesSheet={() => {
            setPickerOpen(false);
            setPrefsOpen(false);
            setIntroOpen(false);
            setNotesSheetOpen(true);
          }}
          onNewIdea={() => openIdea(false)}
        />
        {introOpen && <BookIntroCard book={book} onClose={() => setIntroOpen(false)} />}
        {prefsOpen && <ReaderPrefsPanel prefs={prefs} onChange={reader.updatePrefs} />}
        {pickerOpen && (
          <BookChapterPicker
            book={book}
            chapter={chapter}
            status={pickerStatus}
            onClose={() => setPickerOpen(false)}
            onSelectChapter={(c) => {
              navigateTo(book.key, c, true);
              setPickerOpen(false);
            }}
            onSelectBook={(key) => {
              navigateTo(key, reader.chapterByBook[key] ?? 1, false);
              if (getNTBook(key).chapters === 1) setPickerOpen(false);
            }}
          />
        )}
      </div>

      <StudySplitPane
        ratio={reader.splitRatio}
        onRatioChange={reader.setSplitRatio}
        showRight={reader.notesOpen}
        left={
          <section
            ref={readerSurfaceRef}
            aria-label={`${book.name} ${chapter}`}
            className="rounded-2xl border border-reader-line bg-reader text-reader-ink px-4 py-4 sm:px-7 sm:py-6 shadow-sm space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-reader-line/70">
              <div className="flex items-center gap-2 min-w-0">
                <h3 className="text-base sm:text-lg font-semibold tracking-tight text-reader-ink truncate">
                  {book.name} {chapter}
                </h3>
                {studiedToday && <span className="tag tag--ok">Palabra ✓ hoy</span>}
              </div>
              <div className="inline-flex rounded-xl border border-reader-line bg-surface-soft/75 p-0.5 gap-0.5">
                {(["rvr1960", "ntv", "paralela"] as const).map((v) => {
                  const active = view === v;
                  return (
                    <button
                      key={v}
                      type="button"
                      onClick={() => reader.setView(v)}
                      className={`seg-btn min-h-9 px-2.5 sm:px-3 text-xs rounded-[10px] transition-colors ${
                        active
                          ? "border border-primary bg-primary text-on-primary font-semibold"
                          : "border border-transparent text-reader-muted hover:bg-hover hover:text-reader-ink"
                      }`}
                      aria-pressed={active}
                    >
                      {v === "paralela" ? "Paralela" : BIBLE_VERSION_LABELS[v]}
                    </button>
                  );
                })}
              </div>
            </div>

            {!reader.hintDismissed && (
              <div className="flex items-start justify-between gap-2 rounded-xl border border-reader-line bg-surface-soft/60 px-3 py-2">
                <p className="text-xs text-reader-muted">
                  Toca un versículo para subrayarlo, comentarlo, citarlo en tus notas o crear una idea de prédica.
                  Usa “Seleccionar varios” (o Shift + clic) para un rango. Desliza para cambiar de capítulo.
                </p>
                <button
                  type="button"
                  onClick={reader.dismissHint}
                  aria-label="Ocultar ayuda"
                  className="inline-flex items-center justify-center min-h-11 min-w-11 -my-2 -mr-2 rounded-lg text-reader-muted hover:bg-hover hover:text-reader-ink transition shrink-0"
                >
                  <X size={14} aria-hidden="true" />
                </button>
              </div>
            )}

            <BibleReader
              bookName={book.name}
              chapter={chapter}
              view={view}
              prefs={prefs}
              verses={chapterVerses}
              loadError={loadError}
              onRetry={() => {
                setFailedBook(null);
                setLoadRetry((n) => n + 1);
              }}
              marks={marksForChapter}
              ideaVerses={ideaVerses}
              selection={selection}
              onVerseTap={onVerseTap}
              onSwipePrev={prevTarget ? () => navigateTo(prevTarget.bookKey, prevTarget.chapter, true) : undefined}
              onSwipeNext={nextTarget ? () => navigateTo(nextTarget.bookKey, nextTarget.chapter, true) : undefined}
              frameless
            />

            {selection && (
              <VerseActionPanel
                refLabel={selectionRef}
                isRange={isRange}
                activeColor={activeColor}
                anyHighlighted={anyHighlighted}
                multiSelect={multiSelect}
                commentDraft={commentDraft}
                commentSaved={commentSavedFor === `${book.key}:${chapter}:${anchor}`}
                onToggleMultiSelect={() => setMultiSelect((m) => !m)}
                onHighlight={applyHighlight}
                onCommentChange={(v) => {
                  setCommentDraft(v);
                  setCommentSavedFor(null);
                }}
                onSaveComment={saveComment}
                onInsertInNotes={insertInNotes}
                onNewIdea={() => openIdea(true)}
                onClose={clearSelection}
              />
            )}

            <div className="flex items-center justify-between gap-2 pt-3 border-t border-reader-line/70">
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
          </section>
        }
        right={
          <StudyNotesDesktopCard
            title={chapterTitle}
            status={noteStatus}
            value={notes.text}
            docKey={notes.docKey}
            onChange={notes.onChange}
            focusMode={focusMode}
            onCollapse={() => reader.setNotesOpen(false)}
          />
        }
      />

      <StudyNotesSheet
        title={chapterTitle}
        status={noteStatus}
        value={notes.text}
        docKey={notes.docKey}
        onChange={notes.onChange}
        sheetOpen={notesSheetOpen}
        onCloseSheet={() => setNotesSheetOpen(false)}
      />

      {!focusMode && <DailyReadingCard view={view} prefs={prefs} />}
    </div>
  );
}
