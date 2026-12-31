"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Archive,
  ArrowUpRight,
  BookMarked,
  Check,
  CheckSquare,
  Lightbulb,
  ListTodo,
  Mic,
} from "lucide-react";
import { useData } from "@/lib/data-context";
import { todayISO } from "@/lib/plan-calendar";
import { usePersist } from "@/lib/use-persist";
import type { JournalEntry, SermonIdea } from "@/lib/types";
import { GlassCard, PageHeader } from "@/components/ui/Glass";
import { useUndoToast } from "@/components/ui/UndoToast";
import { SERMON_STATUS } from "@/features/palabra/constants";
import { SermonIdeaSheet, type SermonIdeaDraft } from "@/features/palabra/components/SermonIdeaSheet";
import { scriptureLogTitle } from "@/features/palabra/utils/scripture-log-title";
import { parseDiarioDate, type DiarioTab, type JournalSermonBlock } from "../constants";
import {
  buildWeekRibbon,
  computeJournalStreak,
  formatJournalDateShort,
  hasJournalContent,
  indexIdeasByJournal,
  shiftJournalDate,
} from "../utils/journal-helpers";
import { DayRibbon } from "./DayRibbon";
import { JournalEditorPaper, type JournalFormState } from "./JournalEditorPaper";
import { JournalTimeline } from "./JournalTimeline";
import { JournalToSermonSheet } from "./JournalToSermonSheet";
import { JournalToResponsibilitySheet } from "./JournalToResponsibilitySheet";
import { useResponsibilities } from "@/features/responsibilities/hooks/use-responsibilities";
import { JournalResponsibilitiesTab } from "@/features/responsibilities/components/JournalResponsibilitiesTab";
import {
  RESPONSIBILITY_HORIZON_META,
  type ResponsibilityItem,
} from "@/features/responsibilities/types";
import {
  bucketResponsibilities,
  formatShortDateEs,
} from "@/features/responsibilities/utils/responsibility-buckets";
import { openColibriAssistant } from "@/features/calendar/hooks/use-calendar-events";

type Props = {
  initialDate: string | null;
  initialTab: DiarioTab;
};

type SowSession = {
  key: string;
  entry: Pick<
    JournalEntry,
    "date" | "title" | "gracias" | "verdad" | "manana_hare" | "reflection" | "weekly_notes"
  > & { id?: string };
  block: JournalSermonBlock;
};

type EditIdeaSession = {
  key: string;
  draft: SermonIdeaDraft;
};

function formFromEntry(entry: JournalEntry | undefined): JournalFormState {
  return {
    title: entry?.title ?? "",
    mood: entry?.mood ?? "",
    gracias: entry?.gracias ?? "",
    verdad: entry?.verdad ?? "",
    manana_hare: entry?.manana_hare ?? "",
    reflection: entry?.reflection ?? "",
    weekly_notes: entry?.weekly_notes ?? "",
    pinned: Boolean(entry?.pinned),
  };
}

function formSnapshot(f: JournalFormState): string {
  return JSON.stringify([
    f.title,
    f.mood,
    f.gracias,
    f.verdad,
    f.manana_hare,
    f.reflection,
    f.weekly_notes,
    f.pinned,
  ]);
}

export function DiarioScreen({ initialDate, initialTab }: Props) {
  const router = useRouter();
  const { data, saveJournal, toggleJournalPin, saveSermonIdea } = useData();
  const { persist, busy } = usePersist();
  const { showToast } = useUndoToast();
  const {
    items: responsibilities,
    loading: responsibilitiesLoading,
    saving: responsibilitiesSaving,
    error: responsibilitiesError,
    createResponsibility,
    updateResponsibility,
    toggleComplete: toggleResponsibilityComplete,
    deleteResponsibility,
  } = useResponsibilities();

  const today = todayISO();
  const resolvedInitialDate = parseDiarioDate(initialDate, today);
  const clampedInitialDate = resolvedInitialDate > today ? today : resolvedInitialDate;
  const [selectedDate, setSelectedDateState] = useState(clampedInitialDate);
  const [tab, setTabState] = useState<DiarioTab>(initialTab);
  const [focusMode, setFocusMode] = useState(false);
  const [focusRequestSeq, setFocusRequestSeq] = useState(0);

  const entries = useMemo(() => data.journal_entries ?? [], [data.journal_entries]);
  const sermonIdeas = useMemo(() => data.sermon_ideas ?? [], [data.sermon_ideas]);
  const ideasByDate = useMemo(
    () => indexIdeasByJournal(sermonIdeas, entries),
    [sermonIdeas, entries]
  );

  const activeEntry = useMemo(
    () => entries.find((e) => e.date === selectedDate),
    [entries, selectedDate]
  );

  const [form, setForm] = useState<JournalFormState>(() => formFromEntry(activeEntry));
  const [saveState, setSaveState] = useState<"idle" | "dirty" | "saving" | "saved">(() =>
    activeEntry && hasJournalContent(activeEntry) ? "saved" : "idle"
  );
  const formRef = useRef<JournalFormState>(form);
  const dirtyRef = useRef(false);
  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastRemoteSnapRef = useRef<string>(formSnapshot(formFromEntry(activeEntry)));
  const lastDateRef = useRef(selectedDate);

  const [sowSession, setSowSession] = useState<SowSession | null>(null);
  const [responsibilitySession, setResponsibilitySession] =
    useState<SowSession | null>(null);
  const [editIdeaSession, setEditIdeaSession] = useState<EditIdeaSession | null>(null);

  const syncUrl = useCallback(
    (next: { date?: string; tab?: DiarioTab }) => {
      if (typeof window === "undefined") return;
      const url = new URL(window.location.href);
      const nextDate = next.date ?? selectedDate;
      const nextTab = next.tab ?? tab;

      if (nextDate === today) url.searchParams.delete("date");
      else url.searchParams.set("date", nextDate);

      if (nextTab === "escribir") url.searchParams.delete("tab");
      else url.searchParams.set("tab", nextTab);

      window.history.replaceState(window.history.state, "", url);
    },
    [selectedDate, tab, today]
  );

  const flushFormToStore = useCallback(
    (dateToSave: string, stateToSave: JournalFormState): string | undefined => {
      const cleaned: JournalFormState = {
        ...stateToSave,
        title: stateToSave.title.trim(),
        gracias: stateToSave.gracias.trim(),
        verdad: stateToSave.verdad.trim(),
        manana_hare: stateToSave.manana_hare.trim(),
        reflection: stateToSave.reflection.trim(),
        weekly_notes: stateToSave.weekly_notes.trim(),
      };
      if (!hasJournalContent(cleaned) && !cleaned.mood && !cleaned.pinned) {
        dirtyRef.current = false;
        setSaveState("idle");
        return entries.find((e) => e.date === dateToSave)?.id;
      }
      const id = saveJournal({
        date: dateToSave,
        title: cleaned.title,
        mood: cleaned.mood,
        gracias: cleaned.gracias,
        verdad: cleaned.verdad,
        manana_hare: cleaned.manana_hare,
        reflection: cleaned.reflection,
        weekly_notes: cleaned.weekly_notes,
        pinned: cleaned.pinned,
      });
      dirtyRef.current = false;
      lastRemoteSnapRef.current = formSnapshot(cleaned);
      setSaveState("saved");
      return id;
    },
    [entries, saveJournal]
  );

  const flushRef = useRef(flushFormToStore);
  useEffect(() => {
    flushRef.current = flushFormToStore;
  }, [flushFormToStore]);

  const selectDate = useCallback(
    (nextDate: string, requestFocus = false) => {
      if (nextDate > today) return;
      if (nextDate === selectedDate) {
        if (requestFocus) setFocusRequestSeq((n) => n + 1);
        return;
      }
      if (autosaveTimerRef.current) {
        clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
      if (dirtyRef.current) {
        flushFormToStore(selectedDate, formRef.current);
      }
      const nextEntry = entries.find((e) => e.date === nextDate);
      const nextForm = formFromEntry(nextEntry);
      lastDateRef.current = nextDate;
      lastRemoteSnapRef.current = formSnapshot(nextForm);
      dirtyRef.current = false;
      formRef.current = nextForm;
      setSelectedDateState(nextDate);
      setForm(nextForm);
      setSaveState(nextEntry && hasJournalContent(nextEntry) ? "saved" : "idle");
      syncUrl({ date: nextDate });
      if (requestFocus) {
        setFocusRequestSeq((n) => n + 1);
      }
    },
    [entries, flushFormToStore, selectedDate, syncUrl, today]
  );

  const setTab = useCallback(
    (nextTab: DiarioTab) => {
      if (nextTab === "escribir" && tab === "escribir") {
        // Clicking the active journal tab puts cursor straight into writing
        setFocusRequestSeq((n) => n + 1);
        return;
      }
      if (nextTab !== "escribir") setFocusMode(false);
      setTabState(nextTab);
      syncUrl({ tab: nextTab });
    },
    [syncUrl, tab]
  );

  // Hydrate when cloud/local data updates for the currently selected date without clobbering active edits
  useEffect(() => {
    if (lastDateRef.current !== selectedDate) return;
    if (dirtyRef.current) return;
    const remoteForm = formFromEntry(activeEntry);
    const snap = formSnapshot(remoteForm);
    if (snap === lastRemoteSnapRef.current) return;
    lastRemoteSnapRef.current = snap;
    formRef.current = remoteForm;
    setForm(remoteForm);
    setSaveState(activeEntry && hasJournalContent(activeEntry) ? "saved" : "idle");
  }, [activeEntry, selectedDate]);

  // Flush pending autosave on unmount so navigating away never drops recent typing
  useEffect(() => {
    return () => {
      if (autosaveTimerRef.current) {
        clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
      if (dirtyRef.current) {
        flushRef.current(lastDateRef.current, formRef.current);
      }
    };
  }, []);

  const handleFormChange = useCallback(
    (patch: Partial<JournalFormState>) => {
      const next: JournalFormState = { ...formRef.current, ...patch };
      formRef.current = next;
      dirtyRef.current = true;
      setForm(next);
      setSaveState("dirty");

      if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
      const dateCaptured = selectedDate;
      autosaveTimerRef.current = setTimeout(() => {
        autosaveTimerRef.current = null;
        setSaveState("saving");
        flushRef.current(dateCaptured, formRef.current);
      }, 1000);
    },
    [selectedDate]
  );

  const handleSaveNow = useCallback(() => {
    if (autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    void persist(() => {
      flushFormToStore(selectedDate, formRef.current);
    }, "Entrada guardada.");
  }, [flushFormToStore, persist, selectedDate]);

  const openSowFromCurrent = useCallback(
    (block: JournalSermonBlock) => {
      if (autosaveTimerRef.current) {
        clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
      const snapshot = formRef.current;
      const savedId = flushFormToStore(selectedDate, snapshot) ?? activeEntry?.id;
      setSowSession({
        key: `sow-${selectedDate}-${block}-${Date.now()}`,
        entry: {
          id: savedId,
          date: selectedDate,
          title: snapshot.title,
          gracias: snapshot.gracias,
          verdad: snapshot.verdad,
          manana_hare: snapshot.manana_hare,
          reflection: snapshot.reflection,
          weekly_notes: snapshot.weekly_notes,
        },
        block,
      });
    },
    [activeEntry?.id, flushFormToStore, selectedDate]
  );

  const openSowFromArchive = useCallback((entry: JournalEntry) => {
    setSowSession({
      key: `sow-archive-${entry.date}-${Date.now()}`,
      entry,
      block: "all",
    });
  }, []);

  const openResponsibilityFromCurrent = useCallback(
    (block: JournalSermonBlock) => {
      if (autosaveTimerRef.current) {
        clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
      const snapshot = formRef.current;
      const savedId = flushFormToStore(selectedDate, snapshot) ?? activeEntry?.id;
      setResponsibilitySession({
        key: `resp-${selectedDate}-${block}-${Date.now()}`,
        entry: {
          id: savedId,
          date: selectedDate,
          title: snapshot.title,
          gracias: snapshot.gracias,
          verdad: snapshot.verdad,
          manana_hare: snapshot.manana_hare,
          reflection: snapshot.reflection,
          weekly_notes: snapshot.weekly_notes,
        },
        block,
      });
    },
    [activeEntry?.id, flushFormToStore, selectedDate]
  );

  const openResponsibilityFromArchive = useCallback((entry: JournalEntry) => {
    setResponsibilitySession({
      key: `resp-archive-${entry.date}-${Date.now()}`,
      entry,
      block: "manana_hare",
    });
  }, []);

  const openEditIdea = useCallback((idea: SermonIdea) => {
    const { created_at: _c, updated_at: _u, ...draft } = idea;
    void _c;
    void _u;
    setEditIdeaSession({
      key: `edit-idea-${idea.id}-${idea.updated_at}`,
      draft,
    });
  }, []);

  const streakStats = useMemo(() => computeJournalStreak(entries, today), [entries, today]);
  const ribbonDays = useMemo(
    () => buildWeekRibbon(selectedDate, today, entries, ideasByDate),
    [entries, ideasByDate, selectedDate, today]
  );

  const activeDayIdeas = useMemo(
    () => ideasByDate.get(selectedDate) ?? [],
    [ideasByDate, selectedDate]
  );

  const responsibilityBuckets = useMemo(
    () => bucketResponsibilities(responsibilities, today),
    [responsibilities, today]
  );

  const responsibilitiesByDate = useMemo(() => {
    const map = new Map<string, ResponsibilityItem[]>();
    for (const item of responsibilities) {
      if (item.status === "archived" || !item.source_journal_date) continue;
      const list = map.get(item.source_journal_date) ?? [];
      list.push(item);
      map.set(item.source_journal_date, list);
    }
    return map;
  }, [responsibilities]);

  const allSidebarResponsibilities = useMemo(
    () => [
      ...responsibilityBuckets.overdue,
      ...responsibilityBuckets.today,
      ...responsibilityBuckets.week,
      ...responsibilityBuckets.month,
      ...responsibilityBuckets.season,
      ...responsibilityBuckets.upcoming,
      ...responsibilityBuckets.completedToday,
    ],
    [responsibilityBuckets]
  );

  const recentJournalIdeas = useMemo(
    () =>
      sermonIdeas
        .filter((i) => Boolean(i.source_journal_date || i.source_journal_id))
        .sort((a, b) => (b.updated_at ?? "").localeCompare(a.updated_at ?? ""))
        .slice(0, 5),
    [sermonIdeas]
  );

  const scriptureForSelectedDay = useMemo(() => {
    const log = (data.scripture_logs ?? []).find(
      (s) => s.date === selectedDate && s.highlight_phrase?.trim()
    );
    if (!log) return null;
    return {
      passageLabel: scriptureLogTitle(log.passage_key) || "Palabra",
      phrase: log.highlight_phrase.trim(),
    };
  }, [data.scripture_logs, selectedDate]);

  const statusLabelFor = (status: SermonIdea["status"]) =>
    SERMON_STATUS.find((s) => s.key === status)?.label ?? "Semilla";

  return (
    <div className="space-y-4">
      {!focusMode && (
        <PageHeader
          title="Diario"
          subtitle="Registra gratitud, verdad y enfoque — y convierte lo que Dios te muestra en semillas de prédica."
        />
      )}

      {/* Clear Segmented Tab Bar (matches /palabra — never looks like a dead CTA button) */}
      {!focusMode && (
        <div
          role="tablist"
          aria-label="Secciones del diario"
          className="flex gap-1 rounded-2xl border border-line bg-surface-soft p-1 max-w-xl"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === "escribir"}
            onClick={() => setTab("escribir")}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 min-h-10 px-3 rounded-xl text-sm transition cursor-pointer ${
              tab === "escribir"
                ? "bg-primary text-on-primary font-semibold shadow-sm"
                : "text-ink hover:bg-hover"
            }`}
          >
            <BookMarked size={15} aria-hidden="true" />
            <span>{selectedDate === today ? "Hoy" : "Entrada"}</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tab === "hacer"}
            onClick={() => setTab("hacer")}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 min-h-10 px-3 rounded-xl text-sm transition cursor-pointer ${
              tab === "hacer"
                ? "bg-primary text-on-primary font-semibold shadow-sm"
                : "text-ink hover:bg-hover"
            }`}
          >
            <ListTodo size={15} aria-hidden="true" />
            <span>Por hacer</span>
            {responsibilityBuckets.activeTotal > 0 && (
              <span
                className={`tabular-nums text-xs ${
                  tab === "hacer" ? "text-on-primary" : "text-muted"
                }`}
              >
                ({responsibilityBuckets.activeTotal})
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tab === "archivo"}
            onClick={() => setTab("archivo")}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 min-h-10 px-3 rounded-xl text-sm transition cursor-pointer ${
              tab === "archivo"
                ? "bg-primary text-on-primary font-semibold shadow-sm"
                : "text-ink hover:bg-hover"
            }`}
          >
            <Archive size={15} aria-hidden="true" />
            <span>Archivo</span>
            {streakStats.totalDays > 0 && (
              <span
                className={`tabular-nums text-xs ${
                  tab === "archivo" ? "text-on-primary" : "text-muted"
                }`}
              >
                ({streakStats.totalDays})
              </span>
            )}
          </button>
        </div>
      )}

      {tab === "escribir" ? (
        <div className="space-y-4">
          {!focusMode && (
            <DayRibbon
              days={ribbonDays}
              selectedDate={selectedDate}
              today={today}
              currentStreak={streakStats.currentStreak}
              totalDays={streakStats.totalDays}
              onSelectDate={(d) => selectDate(d, false)}
              onShiftDay={(delta) =>
                selectDate(shiftJournalDate(selectedDate, delta, today), false)
              }
            />
          )}

          <div
            className={
              focusMode
                ? "max-w-3xl mx-auto"
                : "grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem] items-start"
            }
          >
            <JournalEditorPaper
              key={selectedDate}
              date={selectedDate}
              isToday={selectedDate === today}
              form={form}
              saveState={saveState}
              busy={busy}
              focusMode={focusMode}
              focusRequestSeq={focusRequestSeq}
              todayScripturePhrase={scriptureForSelectedDay}
              onChange={handleFormChange}
              onSaveNow={handleSaveNow}
              onToggleFocus={() => setFocusMode((f) => !f)}
              onSowSermonIdea={openSowFromCurrent}
              onCreateResponsibility={openResponsibilityFromCurrent}
            />

            {/* Marginalia Rail: Responsibilities & Sermon Seeds Born Here */}
            {!focusMode && (
              <aside className="space-y-4" aria-label="Responsabilidades y semillas del diario">
                <GlassCard className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-ink flex items-center gap-1.5">
                        <CheckSquare size={15} aria-hidden="true" className="text-primary-bright" />
                        Por hacer
                      </h3>
                      <p className="text-xs text-subtle mt-0.5">
                        Todas tus responsabilidades en lista — marca aquí o díselo a Colibrí.
                      </p>
                    </div>
                    <span className="tag tag--accent tabular-nums">
                      {responsibilityBuckets.activeTotal}
                    </span>
                  </div>

                  {allSidebarResponsibilities.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-primary/40 bg-primary/8 p-3 space-y-2">
                      <p className="text-xs text-muted leading-relaxed">
                        Convierte cualquier compromiso de hoy, esta semana, este mes o de la temporada en una responsabilidad rastreable.
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openResponsibilityFromCurrent("manana_hare")}
                          className="inline-flex items-center gap-1.5 min-h-9 px-3 rounded-xl border border-primary/45 bg-primary/14 text-xs font-semibold text-primary-bright hover:bg-primary/22 transition cursor-pointer"
                        >
                          <CheckSquare size={13} aria-hidden="true" />
                          Crear responsabilidad
                        </button>
                        <button
                          type="button"
                          onClick={() => openColibriAssistant({ voice: true })}
                          className="inline-flex items-center gap-1.5 min-h-9 px-3 rounded-xl border border-line bg-surface-soft text-xs font-medium text-ink hover:bg-hover transition cursor-pointer"
                        >
                          <Mic size={13} aria-hidden="true" className="text-primary-bright" />
                          Decirle a Colibrí
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <ul className="space-y-1.5 max-h-[26rem] overflow-y-auto pr-0.5">
                        {allSidebarResponsibilities.map((item) => {
                          const done = item.status === "done";
                          const isOverdue =
                            !done && Boolean(item.due_date && item.due_date < today);
                          const hMeta = RESPONSIBILITY_HORIZON_META[item.horizon];
                          return (
                            <li
                              key={item.id}
                              className={`flex items-start gap-2 rounded-xl border p-2 transition-colors ${
                                isOverdue
                                  ? "border-warning-line bg-warning-soft/35"
                                  : "border-line bg-surface-soft/55"
                              } ${done ? "opacity-65" : ""}`}
                            >
                              <button
                                type="button"
                                onClick={() => void toggleResponsibilityComplete(item)}
                                aria-label={
                                  done
                                    ? `Reabrir ${item.title}`
                                    : `Completar ${item.title}`
                                }
                                className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition cursor-pointer ${
                                  done
                                    ? "border-success-line bg-success-soft text-success"
                                    : "border-line-strong bg-surface-raised text-transparent hover:border-primary hover:text-primary-bright"
                                }`}
                              >
                                <Check size={12} strokeWidth={2.5} aria-hidden="true" />
                              </button>
                              <div className="min-w-0 flex-1">
                                <p
                                  className={`text-xs font-medium leading-snug break-words ${
                                    done ? "line-through text-muted" : "text-ink"
                                  }`}
                                >
                                  {item.title}
                                </p>
                                <p
                                  className={`text-[10px] mt-0.5 ${
                                    isOverdue ? "text-warning font-medium" : "text-subtle"
                                  }`}
                                >
                                  {isOverdue && item.due_date
                                    ? `Atrasada · ${formatShortDateEs(item.due_date)}`
                                    : item.due_date
                                      ? `${hMeta.label} · ${formatShortDateEs(item.due_date)}`
                                      : hMeta.label}
                                </p>
                              </div>
                            </li>
                          );
                        })}
                      </ul>

                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={() => openResponsibilityFromCurrent("manana_hare")}
                          className="inline-flex items-center gap-1 text-xs font-medium text-primary-bright hover:underline cursor-pointer"
                        >
                          + Agregar
                        </button>
                        <button
                          type="button"
                          onClick={() => openColibriAssistant({ voice: true })}
                          className="inline-flex items-center gap-1 rounded-lg border border-primary/40 bg-primary/12 px-2.5 py-1 text-[11px] font-semibold text-ink hover:bg-primary/20 transition cursor-pointer ml-auto"
                        >
                          <Mic size={12} aria-hidden="true" className="text-primary-bright" />
                          Decirle a Colibrí
                        </button>
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => setTab("hacer")}
                    className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:text-primary-bright underline underline-offset-4 pt-1 cursor-pointer"
                  >
                    Abrir pestaña Por hacer
                    <ArrowUpRight size={13} aria-hidden="true" />
                  </button>
                </GlassCard>

                <GlassCard className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-ink flex items-center gap-1.5">
                        <Lightbulb size={15} aria-hidden="true" className="text-spiritual" />
                        Ideas de este día
                      </h3>
                      <p className="text-xs text-subtle mt-0.5">
                        Semillas que nacieron aquí y viven también en /palabra.
                      </p>
                    </div>
                    <span className="tag tag--accent tabular-nums">{activeDayIdeas.length}</span>
                  </div>

                  {activeDayIdeas.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-spiritual-line/70 bg-spiritual-soft/35 p-3 space-y-2">
                      <p className="text-xs text-muted leading-relaxed">
                        Cuando una verdad o reflexión te arda para compartirla, siémbrala aquí y
                        quedará conectada con tu archivo de prédicas.
                      </p>
                      <button
                        type="button"
                        onClick={() => openSowFromCurrent("all")}
                        className="inline-flex items-center gap-1.5 min-h-9 px-3 rounded-xl border border-spiritual-line bg-spiritual-soft text-xs font-semibold text-spiritual hover:brightness-110 transition"
                      >
                        <Lightbulb size={13} aria-hidden="true" />
                        Sembrar primera idea
                      </button>
                    </div>
                  ) : (
                    <ul className="space-y-2">
                      {activeDayIdeas.map((idea) => (
                        <li key={idea.id}>
                          <button
                            type="button"
                            onClick={() => openEditIdea(idea)}
                            className="w-full text-left rounded-xl border border-spiritual-line/70 bg-spiritual-soft/45 hover:bg-spiritual-soft/75 p-2.5 space-y-1 transition-colors"
                          >
                            <p className="text-xs font-semibold text-ink leading-snug">
                              {idea.title}
                            </p>
                            <p className="text-[11px] text-spiritual">
                              {statusLabelFor(idea.status)} · Tocar para desarrollar
                            </p>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}

                  <Link
                    href="/palabra?tab=ideas"
                    className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:text-primary-bright underline underline-offset-4 pt-1"
                  >
                    Ir a todas mis ideas de prédica
                    <ArrowUpRight size={13} aria-hidden="true" />
                  </Link>
                </GlassCard>

                {recentJournalIdeas.length > 0 && (
                  <GlassCard className="space-y-2.5">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
                      Últimas semillas del diario
                    </h3>
                    <ul className="space-y-1.5">
                      {recentJournalIdeas.map((idea) => (
                        <li key={idea.id}>
                          <button
                            type="button"
                            onClick={() => openEditIdea(idea)}
                            className="w-full text-left rounded-xl border border-line/70 bg-surface-soft/50 hover:bg-hover px-2.5 py-2 transition-colors"
                          >
                            <p className="text-xs font-medium text-ink truncate">{idea.title}</p>
                            <p className="text-[11px] text-subtle">
                              {idea.source_journal_date
                                ? formatJournalDateShort(idea.source_journal_date)
                                : "Del diario"}{" "}
                              · {statusLabelFor(idea.status)}
                            </p>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </GlassCard>
                )}
              </aside>
            )}
          </div>
        </div>
      ) : tab === "hacer" ? (
        <JournalResponsibilitiesTab
          items={responsibilities}
          loading={responsibilitiesLoading}
          saving={responsibilitiesSaving}
          error={responsibilitiesError}
          onCreate={createResponsibility}
          onUpdate={updateResponsibility}
          onToggleComplete={toggleResponsibilityComplete}
          onDelete={deleteResponsibility}
          onOpenJournalDate={(d) => {
            selectDate(d, false);
            setTabState("escribir");
            syncUrl({ date: d, tab: "escribir" });
          }}
        />
      ) : (
        <JournalTimeline
          entries={entries}
          ideasByDate={ideasByDate}
          responsibilitiesByDate={responsibilitiesByDate}
          onOpenDate={(d) => {
            selectDate(d, true);
            setTabState("escribir");
            syncUrl({ date: d, tab: "escribir" });
          }}
          onTogglePin={(d) => toggleJournalPin(d)}
          onSowFromEntry={openSowFromArchive}
          onCreateResponsibilityFromEntry={openResponsibilityFromArchive}
          onEditIdea={openEditIdea}
        />
      )}

      {/* Create Responsibility from Journal Sheet */}
      {responsibilitySession && (
        <JournalToResponsibilitySheet
          key={responsibilitySession.key}
          entry={responsibilitySession.entry}
          initialBlock={responsibilitySession.block}
          saving={responsibilitiesSaving}
          onClose={() => setResponsibilitySession(null)}
          onSave={async (payload) => {
            const created = await createResponsibility(payload);
            const horizonLabel =
              RESPONSIBILITY_HORIZON_META[created.horizon].label;
            showToast({
              message: `Agregada a Por hacer (${horizonLabel}): “${created.title}”`,
              undoLabel: "Ver Por hacer",
              onUndo: () => setTab("hacer"),
              durationMs: 5500,
            });
          }}
        />
      )}

      {/* Sow Sermon Idea from Journal Sheet */}
      {sowSession && (
        <JournalToSermonSheet
          key={sowSession.key}
          entry={sowSession.entry}
          initialBlock={sowSession.block}
          onClose={() => setSowSession(null)}
          onSave={(ideaInput) => {
            const newId = saveSermonIdea(ideaInput);
            showToast({
              message: `Idea “${ideaInput.title}” sembrada en Palabra`,
              undoLabel: "Abrir en Palabra",
              onUndo: () => router.push(`/palabra?tab=ideas&idea=${newId}`),
              durationMs: 6000,
            });
          }}
        />
      )}

      {/* Edit Existing Linked Sermon Idea Sheet */}
      {editIdeaSession && (
        <SermonIdeaSheet
          key={editIdeaSession.key}
          draft={editIdeaSession.draft}
          passageText=""
          onClose={() => setEditIdeaSession(null)}
          onGoToPassage={
            editIdeaSession.draft.book_key
              ? () => {
                  router.push("/palabra");
                  setEditIdeaSession(null);
                }
              : undefined
          }
          onSave={(idea) => {
            const id = saveSermonIdea(idea);
            setEditIdeaSession((s) => (s ? { ...s, draft: { ...idea, id } } : s));
          }}
        />
      )}
    </div>
  );
}
