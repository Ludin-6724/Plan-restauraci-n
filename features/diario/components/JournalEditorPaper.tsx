"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Compass,
  Feather,
  Heart,
  Lightbulb,
  ListChecks,
  Maximize2,
  Minimize2,
  Pin,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import type { JournalMood } from "@/lib/types";
import { LiveNotesEditor } from "@/components/editor/LiveNotesEditor";
import { PrimaryButton } from "@/components/ui/Glass";
import {
  JOURNAL_MOODS,
  JOURNAL_REFLECTION_PROMPTS,
  type JournalSermonBlock,
} from "../constants";
import { formatJournalDateLong, formatJournalDateShort } from "../utils/journal-helpers";

export type JournalFormState = {
  title: string;
  mood: JournalMood;
  gracias: string;
  verdad: string;
  manana_hare: string;
  reflection: string;
  weekly_notes: string;
  pinned: boolean;
};

type WriteMode = "pillars" | "reflection";

type Props = {
  date: string;
  isToday: boolean;
  form: JournalFormState;
  saveState: "idle" | "dirty" | "saving" | "saved";
  busy: boolean;
  focusMode: boolean;
  focusRequestSeq: number;
  todayScripturePhrase?: { passageLabel: string; phrase: string } | null;
  onChange: (patch: Partial<JournalFormState>) => void;
  onSaveNow: () => void;
  onToggleFocus: () => void;
  onSowSermonIdea: (block: JournalSermonBlock) => void;
  onCreateResponsibility: (block: JournalSermonBlock) => void;
};

/**
 * Instant-write journal paper: writing boxes sit immediately at the top with
 * unmistakable editable surfaces, click-anywhere card focus, direct switch
 * between quick 3-line habit and rich Markdown reflection, and calm optional metadata below.
 */
export function JournalEditorPaper({
  date,
  isToday,
  form,
  saveState,
  busy,
  focusMode,
  focusRequestSeq,
  todayScripturePhrase,
  onChange,
  onSaveNow,
  onToggleFocus,
  onSowSermonIdea,
  onCreateResponsibility,
}: Props) {
  const hasPillars = Boolean(
    form.gracias.trim() || form.verdad.trim() || form.manana_hare.trim()
  );
  const hasReflection = Boolean(form.reflection.trim());

  const [writeMode, setWriteMode] = useState<WriteMode>(() =>
    hasReflection && !hasPillars ? "reflection" : "pillars"
  );
  const [showWeekly, setShowWeekly] = useState(() => Boolean(form.weekly_notes.trim()));
  const [editorEpoch, setEditorEpoch] = useState(0);
  const [autoFocusReflection, setAutoFocusReflection] = useState(false);

  const paperRef = useRef<HTMLElement | null>(null);
  const graciasRef = useRef<HTMLTextAreaElement | null>(null);
  const verdadRef = useRef<HTMLTextAreaElement | null>(null);
  const mananaRef = useRef<HTMLTextAreaElement | null>(null);

  const filledPillarsCount = [form.gracias, form.verdad, form.manana_hare].filter((v) =>
    v.trim()
  ).length;

  const hasAnyContent = Boolean(
    form.title.trim() ||
      hasPillars ||
      hasReflection ||
      form.weekly_notes.trim()
  );

  // When parent explicitly requests focus (e.g. clicking Diario tab or opening a date to edit),
  // scroll smoothly to the paper and place the cursor into the active editor.
  useEffect(() => {
    if (focusRequestSeq === 0) return;
    paperRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    if (writeMode === "pillars") {
      const target =
        !form.gracias.trim()
          ? graciasRef.current
          : !form.verdad.trim()
            ? verdadRef.current
            : !form.manana_hare.trim()
              ? mananaRef.current
              : graciasRef.current;
      target?.focus();
    } else {
      setAutoFocusReflection(true);
      setEditorEpoch((n) => n + 1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only respond to explicit focus requests
  }, [focusRequestSeq]);

  const switchToReflection = (focusNow = true) => {
    setWriteMode("reflection");
    if (focusNow) {
      setAutoFocusReflection(true);
      setEditorEpoch((n) => n + 1);
    }
  };

  const insertReflectionPrompt = (starter: string) => {
    const next = form.reflection.trim() ? `${form.reflection.trim()}\n\n${starter}` : starter;
    onChange({ reflection: next });
    setWriteMode("reflection");
    setAutoFocusReflection(true);
    setEditorEpoch((n) => n + 1);
  };

  return (
    <section
      ref={paperRef}
      aria-label={`Entrada del diario ${date}`}
      className="rounded-3xl border border-reader-line bg-reader text-reader-ink shadow-sm p-4 sm:p-6 space-y-4"
    >
      {/* Compact Editorial Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-reader-line pb-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-serif text-lg sm:text-2xl font-semibold tracking-tight text-reader-ink">
              {formatJournalDateLong(date)}
            </h2>
            {isToday && (
              <span className="rounded-full border border-primary/35 bg-primary/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-primary-bright">
                Hoy
              </span>
            )}
            {saveState === "saving" && (
              <span className="text-[11px] text-primary-bright">Guardando…</span>
            )}
            {saveState === "saved" && (
              <span className="inline-flex items-center gap-1 text-[11px] text-success">
                <Check size={12} aria-hidden="true" />
                Guardado
              </span>
            )}
            {saveState === "dirty" && (
              <span className="text-[11px] text-warning">Editando…</span>
            )}
          </div>
          {!isToday && (
            <p className="text-[11px] text-reader-muted mt-0.5">
              Entrada del {formatJournalDateShort(date)}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleFocus}
            title={focusMode ? "Salir de modo enfoque" : "Escribir sin distracciones"}
            className={`inline-flex items-center gap-1.5 min-h-9 px-2.5 rounded-xl border text-xs font-medium transition-colors ${
              focusMode
                ? "border-primary bg-primary text-on-primary font-semibold"
                : "border-line bg-surface-soft text-muted hover:text-ink hover:bg-hover"
            }`}
          >
            {focusMode ? (
              <Minimize2 size={14} aria-hidden="true" />
            ) : (
              <Maximize2 size={14} aria-hidden="true" />
            )}
            <span>{focusMode ? "Salir de enfoque" : "Enfoque"}</span>
          </button>

          <button
            type="button"
            aria-pressed={form.pinned}
            onClick={() => onChange({ pinned: !form.pinned })}
            title={form.pinned ? "Quitar de destacadas" : "Destacar este día"}
            className={`inline-flex items-center justify-center gap-1.5 min-h-9 min-w-9 px-2.5 rounded-xl border text-xs font-medium transition-colors ${
              form.pinned
                ? "border-spiritual-line bg-spiritual-soft text-spiritual"
                : "border-line bg-surface-soft text-muted hover:text-ink hover:bg-hover"
            }`}
          >
            <Pin size={14} aria-hidden="true" />
            <span className="hidden sm:inline">{form.pinned ? "Destacado" : "Destacar"}</span>
          </button>

          <button
            type="button"
            onClick={() => onCreateResponsibility(writeMode === "reflection" ? "reflection" : "manana_hare")}
            className="inline-flex items-center gap-1.5 min-h-9 px-3 rounded-xl border border-primary/40 bg-primary/14 text-xs font-semibold text-primary-bright hover:bg-primary/22 transition cursor-pointer"
          >
            <CheckSquare size={14} aria-hidden="true" />
            <span>Por hacer</span>
          </button>

          <button
            type="button"
            onClick={() => onSowSermonIdea("all")}
            className="inline-flex items-center gap-1.5 min-h-9 px-3 rounded-xl border border-spiritual-line bg-spiritual-soft text-xs font-semibold text-spiritual hover:brightness-110 transition"
          >
            <Lightbulb size={14} aria-hidden="true" />
            <span>Sembrar idea</span>
          </button>
        </div>
      </div>

      {/* Mode Switcher: Quick 3 Lines vs Rich Freeform Reflection — immediately visible */}
      <div
        role="tablist"
        aria-label="Modo de escritura"
        className="grid grid-cols-2 gap-1 rounded-2xl border border-line bg-surface-soft/80 p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={writeMode === "pillars"}
          onClick={() => setWriteMode("pillars")}
          className={`inline-flex items-center justify-center gap-1.5 min-h-10 rounded-xl px-3 text-xs sm:text-sm transition-colors ${
            writeMode === "pillars"
              ? "bg-primary text-on-primary font-semibold shadow-sm"
              : "text-ink hover:bg-hover"
          }`}
        >
          <ListChecks size={15} aria-hidden="true" />
          <span>3 líneas rápidas</span>
          <span
            className={`tabular-nums rounded-full px-1.5 py-0.5 text-[10px] ${
              writeMode === "pillars"
                ? "bg-on-primary-soft text-on-primary"
                : "bg-sunken text-subtle"
            }`}
          >
            {filledPillarsCount}/3
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={writeMode === "reflection"}
          onClick={() => switchToReflection(true)}
          className={`inline-flex items-center justify-center gap-1.5 min-h-10 rounded-xl px-3 text-xs sm:text-sm transition-colors ${
            writeMode === "reflection"
              ? "bg-primary text-on-primary font-semibold shadow-sm"
              : "text-ink hover:bg-hover"
          }`}
        >
          <Feather size={15} aria-hidden="true" />
          <span>Reflexión libre</span>
          {hasReflection && (
            <span
              aria-label="Tiene texto escrito"
              className={`h-2 w-2 rounded-full ${
                writeMode === "reflection" ? "bg-on-primary" : "bg-spiritual"
              }`}
            />
          )}
        </button>
      </div>

      {/* Contextual inspiration from today's Scripture log */}
      {todayScripturePhrase && (
        <div className="rounded-2xl border border-spiritual-line/70 bg-spiritual-soft/60 px-3.5 py-2.5 flex items-start gap-2.5">
          <BookOpen size={15} aria-hidden="true" className="mt-0.5 text-spiritual shrink-0" />
          <div className="min-w-0 text-xs leading-relaxed">
            <p className="font-semibold text-spiritual">
              Palabra de {isToday ? "hoy" : "este día"} · {todayScripturePhrase.passageLabel}
            </p>
            <p className="font-serif italic text-reader-ink/90 mt-0.5">
              “{todayScripturePhrase.phrase}”
            </p>
          </div>
        </div>
      )}

      {/* Primary Writing Canvas — Immediately Above the Fold */}
      {writeMode === "pillars" ? (
        <div className="space-y-3">
          {/* Pillar 1: Gratitud */}
          <div
            onClick={() => graciasRef.current?.focus()}
            className="cursor-text rounded-2xl border border-line border-l-4 border-l-spiritual bg-surface-raised/70 p-3.5 space-y-2 transition-colors hover:border-line-strong focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20"
          >
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="diario-gracias"
                className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-spiritual cursor-text"
              >
                <Heart size={13} aria-hidden="true" />
                1. Gracias a Dios por…
              </label>
              {form.gracias.trim() && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSowSermonIdea("gracias");
                  }}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-spiritual hover:bg-spiritual-soft transition-colors"
                  title="Convertir esta gratitud en semilla de prédica"
                >
                  <Lightbulb size={12} aria-hidden="true" />
                  Sembrar
                </button>
              )}
            </div>
            <textarea
              ref={graciasRef}
              id="diario-gracias"
              rows={2}
              value={form.gracias}
              onChange={(e) => onChange({ gracias: e.target.value })}
              placeholder="Toca aquí y escribe una bondad concreta de hoy…"
              className="input-field !min-h-[4.25rem] resize-y text-sm sm:text-[15px] leading-relaxed"
            />
          </div>

          {/* Pillar 2: Verdad sobre mentira */}
          <div
            onClick={() => verdadRef.current?.focus()}
            className="cursor-text rounded-2xl border border-line border-l-4 border-l-primary bg-surface-raised/70 p-3.5 space-y-2 transition-colors hover:border-line-strong focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20"
          >
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="diario-verdad"
                className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-primary-bright cursor-text"
              >
                <ShieldCheck size={13} aria-hidden="true" />
                2. Hoy mi mente creyó… / elegí la verdad de…
              </label>
              {form.verdad.trim() && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSowSermonIdea("verdad");
                  }}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-spiritual hover:bg-spiritual-soft transition-colors"
                  title="Convertir esta verdad en semilla de prédica"
                >
                  <Lightbulb size={12} aria-hidden="true" />
                  Sembrar
                </button>
              )}
            </div>
            <textarea
              ref={verdadRef}
              id="diario-verdad"
              rows={2}
              value={form.verdad}
              onChange={(e) => onChange({ verdad: e.target.value })}
              placeholder="Nombra el pensamiento que te inquietó y la verdad de Dios con la que respondiste…"
              className="input-field !min-h-[4.25rem] resize-y text-sm sm:text-[15px] leading-relaxed"
            />
          </div>

          {/* Pillar 3: Mañana haré solo */}
          <div
            onClick={() => mananaRef.current?.focus()}
            className="cursor-text rounded-2xl border border-line border-l-4 border-l-info bg-surface-raised/70 p-3.5 space-y-2 transition-colors hover:border-line-strong focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20"
          >
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="diario-manana"
                className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-info cursor-text"
              >
                <Compass size={13} aria-hidden="true" />
                3. Mañana haré solo…
              </label>
              {form.manana_hare.trim() && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onCreateResponsibility("manana_hare");
                  }}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-primary-bright hover:bg-primary/15 transition-colors cursor-pointer"
                  title="Llevar este paso a Por hacer y Calendario"
                >
                  <CheckSquare size={12} aria-hidden="true" />
                  A Por hacer
                </button>
              )}
            </div>
            <textarea
              ref={mananaRef}
              id="diario-manana"
              rows={2}
              value={form.manana_hare}
              onChange={(e) => onChange({ manana_hare: e.target.value })}
              placeholder="Un paso pequeño y fiel para mañana…"
              className="input-field !min-h-[4.25rem] resize-y text-sm sm:text-[15px] leading-relaxed"
            />
          </div>

          {/* Quick bridge to deep reflection */}
          <button
            type="button"
            onClick={() => switchToReflection(true)}
            className="w-full flex items-center justify-between gap-2 rounded-2xl border border-dashed border-reader-line bg-surface-soft/35 hover:bg-hover px-3.5 py-2.5 text-left transition-colors"
          >
            <span className="inline-flex items-center gap-2 text-xs font-medium text-muted">
              <Feather size={14} aria-hidden="true" className="text-primary-bright" />
              {hasReflection
                ? "Continuar tu reflexión libre (ya tiene texto)"
                : "¿Quieres extenderte o escribir una oración? Abre Reflexión libre"}
            </span>
            <ArrowRight size={14} aria-hidden="true" className="text-primary-bright shrink-0" />
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-[11px] text-subtle mr-0.5">
              <Sparkles size={11} aria-hidden="true" />
              Disparadores:
            </span>
            {JOURNAL_REFLECTION_PROMPTS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => insertReflectionPrompt(p.starter)}
                className="rounded-full border border-line bg-surface-raised px-2.5 py-1 text-[11px] font-medium text-muted hover:border-primary/50 hover:text-ink transition-colors"
              >
                + {p.label}
              </button>
            ))}
          </div>

          <LiveNotesEditor
            value={form.reflection}
            docKey={`journal-reflection-${date}-${editorEpoch}`}
            autoFocus={autoFocusReflection}
            minHeightClass={focusMode ? "min-h-[46vh]" : "min-h-[30vh]"}
            ariaLabel="Reflexión profunda del diario"
            placeholder="Escribe libremente: una oración, lo que Dios te mostró hoy, o una idea que merece madurar para predicar…"
            onSubmitShortcut={onSaveNow}
            onChange={(md) => onChange({ reflection: md })}
            toolbarExtra={
              form.reflection.trim() ? (
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onCreateResponsibility("reflection")}
                    className="inline-flex items-center gap-1.5 min-h-11 px-3 rounded-lg border border-primary/40 bg-primary/14 text-xs font-semibold text-primary-bright hover:bg-primary/22 transition cursor-pointer"
                  >
                    <CheckSquare size={14} aria-hidden="true" />
                    A Por hacer
                  </button>
                  <button
                    type="button"
                    onClick={() => onSowSermonIdea("reflection")}
                    className="inline-flex items-center gap-1.5 min-h-11 px-3 rounded-lg border border-spiritual-line bg-spiritual-soft text-xs font-semibold text-spiritual hover:brightness-110 transition"
                  >
                    <Lightbulb size={14} aria-hidden="true" />
                    Sembrar idea
                  </button>
                </div>
              ) : null
            }
          />
        </div>
      )}

      {/* Optional Day Metadata (below writing area so writing always comes first) */}
      <div className="rounded-2xl border border-line/80 bg-surface-soft/35 p-3.5 space-y-3">
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
          <label className="block space-y-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-reader-muted">
              Título del día (opcional)
            </span>
            <input
              type="text"
              value={form.title}
              onChange={(e) => onChange({ title: e.target.value })}
              placeholder="Ej. Soltar el control y descansar"
              className="input-field !py-2 font-serif text-sm sm:text-base"
            />
          </label>
        </div>

        <div className="space-y-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-reader-muted">
            Pulso interior (opcional)
          </span>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Pulso interior del día">
            {JOURNAL_MOODS.map((m) => {
              const active = form.mood === m.key;
              return (
                <button
                  key={m.key}
                  type="button"
                  aria-pressed={active}
                  title={m.hint}
                  onClick={() => onChange({ mood: active ? "" : m.key })}
                  className={`min-h-8 rounded-full border px-3 text-xs transition-colors ${
                    active
                      ? m.activeClass
                      : "border-line bg-surface-raised/70 text-muted hover:text-ink hover:bg-hover"
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="pt-1 border-t border-line/60">
          <button
            type="button"
            aria-expanded={showWeekly}
            onClick={() => setShowWeekly((v) => !v)}
            className="w-full flex items-center justify-between gap-2 text-left py-1"
          >
            <span className="inline-flex items-center gap-2 text-xs font-medium text-muted">
              <CalendarDays size={13} aria-hidden="true" />
              Nota semanal (opcional)
            </span>
            {showWeekly ? (
              <ChevronUp size={15} aria-hidden="true" className="text-muted" />
            ) : (
              <ChevronDown size={15} aria-hidden="true" className="text-muted" />
            )}
          </button>

          {showWeekly && (
            <textarea
              aria-label="Nota semanal opcional"
              rows={2}
              value={form.weekly_notes}
              onChange={(e) => onChange({ weekly_notes: e.target.value })}
              placeholder="Patrones de la semana, agradecimientos acumulados o ajustes para la próxima semana…"
              className="input-field text-sm mt-2"
            />
          )}
        </div>
      </div>

      {/* Footer Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-reader-line/70">
        <p className="text-xs text-reader-muted">
          Se guarda automáticamente mientras escribes.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {hasAnyContent && (
            <button
              type="button"
              onClick={() => onSowSermonIdea("all")}
              className="inline-flex items-center gap-1.5 min-h-11 px-3.5 rounded-xl border border-spiritual-line bg-spiritual-soft text-xs font-semibold text-spiritual hover:brightness-110 transition"
            >
              <Lightbulb size={14} aria-hidden="true" />
              Llevar a Ideas de prédica
            </button>
          )}
          <PrimaryButton
            disabled={busy || !hasAnyContent}
            onClick={onSaveNow}
            className="min-h-11"
          >
            {busy ? "Guardando…" : "Guardar ahora"}
          </PrimaryButton>
        </div>
      </div>
    </section>
  );
}
