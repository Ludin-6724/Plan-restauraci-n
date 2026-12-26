"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BookOpen, Lightbulb, NotebookText } from "lucide-react";
import { useData } from "@/lib/data-context";
import type { SermonIdea } from "@/lib/types";
import { getNTBook } from "@/lib/seeds/nt-books";
import { PageHeader } from "@/components/ui/Glass";
import { useUndoToast } from "@/components/ui/UndoToast";
import type { PalabraTab } from "../constants";
import { useReaderStorage } from "../hooks/use-reader-storage";
import { NotesHub } from "./NotesHub";
import { SermonIdeaSheet, type SermonIdeaDraft } from "./SermonIdeaSheet";
import { SermonIdeasList } from "./SermonIdeasList";
import { StudyWorkspace } from "./StudyWorkspace";

const TABS: { key: PalabraTab; label: string; icon: typeof BookOpen }[] = [
  { key: "estudiar", label: "Estudiar", icon: BookOpen },
  { key: "notas", label: "Mis notas", icon: NotebookText },
  { key: "ideas", label: "Ideas de prédica", icon: Lightbulb },
];

type IdeaSession = { key: string; draft: SermonIdeaDraft; passageText: string };

export function PalabraScreen({
  initialTab,
  initialIdeaId = null,
}: {
  initialTab: PalabraTab;
  initialIdeaId?: string | null;
}) {
  const { data, saveSermonIdea } = useData();
  const { showToast } = useUndoToast();
  const reader = useReaderStorage();
  const [tab, setTabState] = useState<PalabraTab>(initialTab);
  const [focusMode, setFocusMode] = useState(false);
  const [ideaSession, setIdeaSession] = useState<IdeaSession | null>(null);
  const openedInitialIdeaRef = useRef(false);

  /* Sync sanctuary focus mode to <html> so global app chrome hides cleanly without unmounting AppShell. */
  useEffect(() => {
    const active = focusMode && tab === "estudiar";
    if (active) {
      document.documentElement.dataset.studyFocus = "true";
    } else {
      delete document.documentElement.dataset.studyFocus;
    }
    return () => {
      delete document.documentElement.dataset.studyFocus;
    };
  }, [focusMode, tab]);

  const setTab = useCallback((next: PalabraTab) => {
    setTabState(next);
    const url = new URL(window.location.href);
    if (next === "estudiar") url.searchParams.delete("tab");
    else url.searchParams.set("tab", next);
    window.history.replaceState(window.history.state, "", url);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const openChapter = (bookKey: string, chapter: number) => {
    reader.setPosition(bookKey, chapter);
    setTab("estudiar");
  };

  const openIdea = (draft: SermonIdeaDraft, passageText: string) => {
    setIdeaSession({ key: draft.id ?? `new-${Date.now()}`, draft, passageText });
  };

  const editIdea = useCallback((idea: SermonIdea) => {
    const { created_at: _c, updated_at: _u, ...draft } = idea;
    void _c;
    void _u;
    openIdea(draft, "");
  }, []);

  const openNewFreeIdea = useCallback(() => {
    openIdea(
      {
        title: "",
        book_key: "",
        chapter: 1,
        verse_start: null,
        verse_end: null,
        content: "",
        status: "seed",
        source_journal_id: null,
        source_journal_date: null,
      },
      ""
    );
  }, []);

  useEffect(() => {
    if (!initialIdeaId || openedInitialIdeaRef.current) return;
    const match = (data.sermon_ideas ?? []).find((i) => i.id === initialIdeaId);
    if (!match) return;
    openedInitialIdeaRef.current = true;
    editIdea(match);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.delete("idea");
      window.history.replaceState(window.history.state, "", url);
    }
  }, [data.sermon_ideas, editIdea, initialIdeaId]);

  const ideasCount = data.sermon_ideas?.length ?? 0;
  const book = getNTBook(reader.bookKey);

  return (
    <div className="space-y-5">
      {!focusMode && (
        <PageHeader
          title="Palabra · Estudio"
          subtitle={`Estudio de ${book.name}: lee, subraya, toma notas y guarda ideas de prédica. Todo queda guardado.`}
          action={
            tab === "estudiar" ? (
              <a
                href="#lectura-del-dia"
                className="inline-flex items-center min-h-11 text-sm text-primary underline underline-offset-4 hover:text-primary-bright transition"
              >
                Ir a la lectura del día
              </a>
            ) : undefined
          }
        />
      )}

      {!focusMode && (
        <div
          role="tablist"
          aria-label="Secciones de Palabra"
          className="flex gap-1 rounded-2xl border border-line bg-surface-soft p-1 overflow-x-auto"
        >
          {TABS.map((t) => {
            const active = tab === t.key;
            const Icon = t.icon;
            return (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(t.key)}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 min-h-11 px-3 rounded-xl text-sm whitespace-nowrap transition ${
                  active ? "bg-primary text-on-primary font-semibold shadow-sm" : "text-ink hover:bg-hover"
                }`}
              >
                <Icon size={16} aria-hidden="true" />
                {t.label}
                {t.key === "ideas" && ideasCount > 0 && (
                  <span className={`text-xs ${active ? "text-on-primary" : "text-muted"}`}>({ideasCount})</span>
                )}
              </button>
            );
          })}
        </div>
      )}

      <div role="tabpanel">
        {tab === "estudiar" && (
          <StudyWorkspace
            focusMode={focusMode}
            onToggleFocus={() => setFocusMode((f) => !f)}
            onNewIdea={openIdea}
          />
        )}
        {tab === "notas" && <NotesHub onOpenChapter={openChapter} />}
        {tab === "ideas" && (
          <SermonIdeasList
            onEdit={editIdea}
            onGoToPassage={(idea) => openChapter(idea.book_key, idea.chapter)}
            onGoStudy={() => setTab("estudiar")}
            onNewFreeIdea={openNewFreeIdea}
          />
        )}
      </div>

      {ideaSession && (
        <SermonIdeaSheet
          key={ideaSession.key}
          draft={ideaSession.draft}
          passageText={ideaSession.passageText}
          onClose={() => setIdeaSession(null)}
          onGoToPassage={
            tab !== "estudiar"
              ? (ref) => {
                  const bk = ref?.bookKey ?? ideaSession.draft.book_key;
                  const ch = ref?.chapter ?? ideaSession.draft.chapter;
                  if (!bk) return;
                  openChapter(bk, ch);
                  setIdeaSession(null);
                }
              : undefined
          }
          onSave={(idea) => {
            const isNew = !idea.id;
            const id = saveSermonIdea(idea);
            setIdeaSession((s) => (s ? { ...s, draft: { ...idea, id } } : s));
            if (isNew) {
              showToast({
                message: "💡 Idea de prédica guardada",
                undoLabel: "Ver ideas",
                onUndo: () => setTab("ideas"),
                durationMs: 5000,
              });
            }
          }}
        />
      )}
    </div>
  );
}
