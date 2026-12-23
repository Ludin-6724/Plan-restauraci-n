"use client";

import { useState } from "react";
import {
  BookOpen,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronUp,
  Compass,
  Feather,
  Heart,
  Lightbulb,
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

type Props = {
  date: string;
  isToday: boolean;
  form: JournalFormState;
  saveState: "idle" | "dirty" | "saving" | "saved";
  busy: boolean;
  todayScripturePhrase?: { passageLabel: string; phrase: string } | null;
  onChange: (patch: Partial<JournalFormState>) => void;
  onSaveNow: () => void;
  onSowSermonIdea: (block: JournalSermonBlock) => void;
};

export function JournalEditorPaper({
  date,
  isToday,
  form,
  saveState,
  busy,
  todayScripturePhrase,
  onChange,
  onSaveNow,
  onSowSermonIdea,
}: Props) {
  const [showReflection, setShowReflection] = useState(() => Boolean(form.reflection.trim()));
  const [showWeekly, setShowWeekly] = useState(() => Boolean(form.weekly_notes.trim()));
  const [promptEpoch, setPromptEpoch] = useState(0);

  const hasAnyContent = Boolean(
    form.title.trim() ||
      form.gracias.trim() ||
      form.verdad.trim() ||
      form.manana_hare.trim() ||
      form.reflection.trim() ||
      form.weekly_notes.trim()
  );

  const insertReflectionPrompt = (starter: string) => {
    const next = form.reflection.trim() ? `${form.reflection.trim()}\n\n${starter}` : starter;
    onChange({ reflection: next });
    setShowReflection(true);
    setPromptEpoch((n) => n + 1);
  };

  return (
    <section
      aria-label={`Entrada del diario ${date}`}
      className="rounded-3xl border border-reader-line bg-reader text-reader-ink shadow-sm p-4 sm:p-6 space-y-5"
    >
      {/* Editorial Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-reader-line pb-4">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-reader-muted">
              {isToday ? "Hoy" : formatJournalDateShort(date)}
            </span>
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
          <h2 className="font-serif text-xl sm:text-2xl font-semibold tracking-tight text-reader-ink">
            {formatJournalDateLong(date)}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={form.pinned}
            onClick={() => onChange({ pinned: !form.pinned })}
            title={form.pinned ? "Quitar de destacadas" : "Destacar este día"}
            className={`inline-flex items-center gap-1.5 min-h-10 px-3 rounded-xl border text-xs font-medium transition-colors ${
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
            onClick={() => onSowSermonIdea("all")}
            className="inline-flex items-center gap-1.5 min-h-10 px-3.5 rounded-xl border border-spiritual-line bg-spiritual-soft text-xs font-semibold text-spiritual hover:brightness-110 transition"
          >
            <Lightbulb size={14} aria-hidden="true" />
            Sembrar idea de prédica
          </button>
        </div>
      </div>

      {/* Optional Day Title + Inner Mood */}
      <div className="space-y-3">
        <input
          type="text"
          aria-label="Título opcional del día"
          value={form.title}
          onChange={(e) => onChange({ title: e.target.value })}
          placeholder="Título del día (opcional)… ej. Soltar el control y descansar"
          className="w-full bg-transparent border-b border-reader-line/70 focus:border-primary pb-2 font-serif text-lg text-reader-ink placeholder:text-reader-muted/65 outline-none transition-colors"
        />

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
                  className={`min-h-9 rounded-full border px-3 text-xs transition-colors ${
                    active
                      ? m.activeClass
                      : "border-line bg-surface-soft/75 text-muted hover:text-ink hover:bg-hover"
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>
        </div>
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

      {/* The 3 Quick Habit Pillars */}
      <div className="space-y-3.5">
        {/* Pillar 1: Gratitud */}
        <div className="rounded-2xl border border-line border-l-4 border-l-spiritual bg-surface-raised/65 p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="diario-gracias"
              className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-spiritual"
            >
              <Heart size={13} aria-hidden="true" />
              1. Gracias a Dios por…
            </label>
            {form.gracias.trim() && (
              <button
                type="button"
                onClick={() => onSowSermonIdea("gracias")}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-spiritual hover:bg-spiritual-soft transition-colors"
                title="Convertir esta gratitud en semilla de prédica"
              >
                <Lightbulb size={12} aria-hidden="true" />
                Sembrar
              </button>
            )}
          </div>
          <textarea
            id="diario-gracias"
            rows={2}
            value={form.gracias}
            onChange={(e) => onChange({ gracias: e.target.value })}
            placeholder="Una bondad concreta de hoy, por pequeña que parezca…"
            className="w-full resize-y bg-transparent text-sm sm:text-[15px] leading-relaxed text-ink placeholder:text-subtle/80 outline-none"
          />
        </div>

        {/* Pillar 2: Verdad sobre mentira */}
        <div className="rounded-2xl border border-line border-l-4 border-l-primary bg-surface-raised/65 p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="diario-verdad"
              className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-primary-bright"
            >
              <ShieldCheck size={13} aria-hidden="true" />
              2. Hoy mi mente creyó… / elegí la verdad de…
            </label>
            {form.verdad.trim() && (
              <button
                type="button"
                onClick={() => onSowSermonIdea("verdad")}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-spiritual hover:bg-spiritual-soft transition-colors"
                title="Convertir esta verdad en semilla de prédica"
              >
                <Lightbulb size={12} aria-hidden="true" />
                Sembrar
              </button>
            )}
          </div>
          <textarea
            id="diario-verdad"
            rows={2}
            value={form.verdad}
            onChange={(e) => onChange({ verdad: e.target.value })}
            placeholder="Nombra el pensamiento que te inquietó y la verdad de Dios con la que respondiste…"
            className="w-full resize-y bg-transparent text-sm sm:text-[15px] leading-relaxed text-ink placeholder:text-subtle/80 outline-none"
          />
        </div>

        {/* Pillar 3: Mañana haré solo */}
        <div className="rounded-2xl border border-line border-l-4 border-l-info bg-surface-raised/65 p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="diario-manana"
              className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-info"
            >
              <Compass size={13} aria-hidden="true" />
              3. Mañana haré solo…
            </label>
          </div>
          <textarea
            id="diario-manana"
            rows={2}
            value={form.manana_hare}
            onChange={(e) => onChange({ manana_hare: e.target.value })}
            placeholder="Un paso pequeño y fiel para mañana…"
            className="w-full resize-y bg-transparent text-sm sm:text-[15px] leading-relaxed text-ink placeholder:text-subtle/80 outline-none"
          />
        </div>
      </div>

      {/* Optional Deep Markdown Reflection */}
      <div className="rounded-2xl border border-reader-line bg-surface-soft/45 p-3.5 space-y-3">
        <button
          type="button"
          aria-expanded={showReflection}
          onClick={() => setShowReflection((v) => !v)}
          className="w-full flex items-center justify-between gap-2 text-left"
        >
          <span className="inline-flex items-center gap-2 text-sm font-semibold text-ink">
            <Feather size={15} aria-hidden="true" className="text-primary-bright" />
            Reflexión profunda
            <span className="text-xs font-normal text-subtle">
              (opcional · formato enriquecido)
            </span>
          </span>
          {showReflection ? (
            <ChevronUp size={16} aria-hidden="true" className="text-muted" />
          ) : (
            <ChevronDown size={16} aria-hidden="true" className="text-muted" />
          )}
        </button>

        {showReflection && (
          <div className="space-y-2.5 pt-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-[11px] text-subtle mr-0.5">
                <Sparkles size={11} aria-hidden="true" />
                Guía:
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
              docKey={`journal-reflection-${date}-${promptEpoch}`}
              minHeightClass="min-h-[22vh]"
              ariaLabel="Reflexión profunda del diario"
              placeholder="Escribe libremente: una oración, lo que Dios te mostró hoy, o una idea que merece madurar para predicar…"
              onSubmitShortcut={onSaveNow}
              onChange={(md) => onChange({ reflection: md })}
              toolbarExtra={
                form.reflection.trim() ? (
                  <button
                    type="button"
                    onClick={() => onSowSermonIdea("reflection")}
                    className="inline-flex items-center gap-1.5 min-h-11 px-3 rounded-lg border border-spiritual-line bg-spiritual-soft text-xs font-semibold text-spiritual hover:brightness-110 transition"
                  >
                    <Lightbulb size={14} aria-hidden="true" />
                    Sembrar idea
                  </button>
                ) : null
              }
            />
          </div>
        )}
      </div>

      {/* Optional Weekly Note */}
      <div className="rounded-2xl border border-line/80 bg-surface-soft/30 px-3.5 py-2.5 space-y-2">
        <button
          type="button"
          aria-expanded={showWeekly}
          onClick={() => setShowWeekly((v) => !v)}
          className="w-full flex items-center justify-between gap-2 text-left"
        >
          <span className="inline-flex items-center gap-2 text-xs font-semibold text-muted">
            <CalendarDays size={14} aria-hidden="true" />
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
            className="input-field text-sm"
          />
        )}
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
