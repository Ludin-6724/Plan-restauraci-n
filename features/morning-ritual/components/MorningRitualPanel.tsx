"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Clock,
  Eye,
  Flame,
  Heart,
  Minus,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Sunrise,
  Target,
  Volume2,
} from "lucide-react";
import { GlassCard } from "@/components/ui/Glass";
import type {
  ItemStatus,
  MorningActionCategory,
  MorningRitualConfig,
  MorningRitualEntry,
  MorningRitualMode,
  RoutineEntry,
} from "@/lib/types";
import { MORNING_PILLAR_KEYS, type MorningPillarKey } from "@/lib/seeds/content";
import { createEmptyMorningRitual } from "@/lib/storage";
import {
  EVOLUTION_COMPLEMENTS,
  MORNING_MILESTONES,
  computeMorningProgression,
  evaluateMorningPillars,
  gratitudeSpecificityHint,
} from "../progression";

export interface PartnerVerificationMap {
  /** Verified pillar keys -> partner display name(s) */
  byItemKey: Record<string, string[]>;
  /** Partner display name(s) who gave OK to the full day */
  dayVerifiers: string[];
}

const IDENTITY_CHIPS = [
  "valiente, disciplinado y compasivo",
  "un líder que inspira a otros con su ejemplo",
  "una persona que encuentra soluciones en lugar de quedarse atrapada en problemas",
];

const ACTION_CATEGORIES: { value: MorningActionCategory; label: string }[] = [
  { value: "salud", label: "Salud" },
  { value: "relaciones", label: "Relaciones" },
  { value: "carrera", label: "Carrera" },
  { value: "otro", label: "Otro" },
];

function formatTimer(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function PillarStatusIcon({ status }: { status: ItemStatus }) {
  if (status === "done") return <Check className="text-primary-bright shrink-0" size={18} />;
  if (status === "partial") return <Minus className="text-warning shrink-0" size={18} />;
  return <Circle className="text-subtle shrink-0" size={18} />;
}

export function MorningRitualPanel({
  date,
  entry,
  config,
  allRoutines,
  allRituals,
  routineStatusByKey,
  verifications,
  onSaveEntry,
  onUpdateConfig,
  onManualTogglePillar,
}: {
  date: string;
  entry: MorningRitualEntry | undefined;
  config: MorningRitualConfig;
  allRoutines: RoutineEntry[];
  allRituals: MorningRitualEntry[];
  routineStatusByKey: Map<string, RoutineEntry>;
  verifications?: PartnerVerificationMap;
  onSaveEntry: (next: MorningRitualEntry) => void;
  onUpdateConfig: (patch: Partial<MorningRitualConfig>) => void;
  onManualTogglePillar: (key: MorningPillarKey) => void;
}) {
  const current: MorningRitualEntry = useMemo(
    () => entry ?? createEmptyMorningRitual(date, config.default_mode),
    [entry, date, config.default_mode]
  );

  const isMin = current.mode === "minimum";
  const [openPillar, setOpenPillar] = useState<MorningPillarKey | null>("pilar_despertar");
  const [showGratitudeExamples, setShowGratitudeExamples] = useState(false);

  // Visualization countdown timer (10 min full / 3 min minimum)
  const targetSeconds = isMin ? 3 * 60 : 10 * 60;
  const [secondsLeft, setSecondsLeft] = useState(targetSeconds);
  const [timerRunning, setTimerRunning] = useState(false);

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          setTimerRunning(false);
          onSaveEntry({
            ...current,
            p3_completed: true,
            p3_minutes_done: Math.max(current.p3_minutes_done, isMin ? 3 : 10),
          });
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning, current, isMin, onSaveEntry]);

  const evals = useMemo(() => evaluateMorningPillars(current), [current]);

  // Effective status combines interactive evaluation and manual routine check (paper-mode friendly)
  const effectiveStatus = (key: MorningPillarKey): ItemStatus => {
    const manual = routineStatusByKey.get(key)?.status;
    if (manual === "done" || manual === "skipped") return manual;
    if (evals[key].status === "done") return "done";
    if (manual === "partial" || evals[key].status === "partial") return "partial";
    return "pending";
  };

  const pillarsDoneToday = MORNING_PILLAR_KEYS.filter(
    (k) => effectiveStatus(k) === "done"
  ).length;

  const progression = useMemo(
    () => computeMorningProgression(allRoutines, allRituals, date),
    [allRoutines, allRituals, date]
  );

  const switchMode = (mode: MorningRitualMode) => {
    setTimerRunning(false);
    setSecondsLeft(mode === "minimum" ? 3 * 60 : 10 * 60);
    onUpdateConfig({ default_mode: mode });
    onSaveEntry({ ...current, mode });
  };

  const patchEntry = (patch: Partial<MorningRitualEntry>) => {
    onSaveEntry({ ...current, ...patch });
  };

  const updateGratitude = (idx: 0 | 1 | 2, value: string) => {
    const next: [string, string, string] = [...current.p2_gratitudes] as [
      string,
      string,
      string,
    ];
    next[idx] = value;
    patchEntry({ p2_gratitudes: next });
  };

  const updateAction = (
    idx: number,
    patch: Partial<MorningRitualEntry["p4_actions"][number]>
  ) => {
    const next = current.p4_actions.map((a, i) => (i === idx ? { ...a, ...patch } : a));
    patchEntry({ p4_actions: next });
  };

  const futureLetterExcerpt = useMemo(() => {
    const clean = config.future_self_letter.trim();
    if (!clean) return null;
    return clean.length > 260 ? `${clean.slice(0, 260)}…` : clean;
  }, [config.future_self_letter]);

  const progressDays = Math.max(progression.streakDays, progression.totalCompletedDays);
  const dayVerifiers = verifications?.dayVerifiers ?? [];

  const renderPartnerBadge = (key: MorningPillarKey) => {
    const names = verifications?.byItemKey[key];
    if (!names || names.length === 0) return null;
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-primary/20 text-primary-bright border border-primary/40">
        <CheckCircle2 size={11} />
        OK de {names.join(", ")}
      </span>
    );
  };

  const toggleOpen = (key: MorningPillarKey) => {
    setOpenPillar((prev) => (prev === key ? null : key));
  };

  return (
    <div className="space-y-4">
      {/* Header + Mode switcher + Progression Milestones */}
      <GlassCard className="space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-primary-bright font-semibold flex items-center gap-1.5">
              <Sunrise size={13} /> Ritual Matutino · 5 Pilares (compartido con tu acompañante)
            </p>
            <h2 className="text-lg font-semibold text-ink mt-0.5">
              {pillarsDoneToday}/5 pilares completados hoy
            </h2>
            <p className="text-xs text-subtle mt-0.5">
              {progression.currentStage.label}: {progression.currentStage.shortTitle}
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {progression.streakDays > 0 && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-primary/18 text-primary-bright border border-primary/35">
                <Flame size={13} />
                Racha: {progression.streakDays}{" "}
                {progression.streakDays === 1 ? "día" : "días"}
              </span>
            )}
            {dayVerifiers.length > 0 && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-primary/22 text-primary-bright border border-primary/45">
                <CheckCircle2 size={13} />
                OK del día ({dayVerifiers.join(", ")})
              </span>
            )}
          </div>
        </div>

        {/* Mode toggle: Full (25 min) vs Minimum (<=10 min) */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
          <div className="inline-flex rounded-xl border border-line bg-surface-raised p-1 gap-1 self-start">
            <button
              type="button"
              onClick={() => switchMode("full")}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                !isMin
                  ? "bg-primary/22 text-ink border border-primary/40"
                  : "text-muted hover:text-ink"
              }`}
            >
              Completo (25 min)
            </button>
            <button
              type="button"
              onClick={() => switchMode("minimum")}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                isMin
                  ? "bg-primary/22 text-ink border border-primary/40"
                  : "text-muted hover:text-ink"
              }`}
            >
              Modo mínimo (≤10 min)
            </button>
          </div>
          <p className="text-[11px] text-subtle">
            {isMin
              ? "Arranque sin resistencia: 1 pregunta, 1 gratitud, 3 min visualización, 1 acción con hora y 1 declaración."
              : "Tus respuestas son 100% privadas; tu acompañante solo ve qué pilares marcaste y puede darte OK."}
          </p>
        </div>

        {/* 4 Progression Milestones: 1-21 -> 30 -> 66 -> 90+ */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
          {MORNING_MILESTONES.map((m) => {
            const reached = progressDays >= m.day;
            const active = progression.currentStage.day === m.day;
            return (
              <div
                key={m.day}
                className={`rounded-xl border p-2 transition ${
                  reached
                    ? "border-primary/50 bg-primary/15"
                    : active
                      ? "border-primary/30 bg-surface-raised"
                      : "border-line bg-surface-soft/40 opacity-75"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-semibold text-ink">{m.label}</span>
                  {reached && <Check size={12} className="text-primary-bright" />}
                </div>
                <p className="text-[10px] text-subtle leading-snug mt-0.5">{m.shortTitle}</p>
              </div>
            );
          })}
        </div>

        <p className="text-xs text-muted">
          <strong className="text-ink">
            Día {Math.max(1, progressDays)} · {progression.currentStage.label}:
          </strong>{" "}
          {progression.currentStage.description}
        </p>

        {progression.evolutionUnlocked && (
          <div className="rounded-xl border border-primary/40 bg-primary/10 p-3 space-y-1.5">
            <p className="text-xs font-semibold text-primary-bright flex items-center gap-1.5">
              <Sparkles size={13} /> Etapa de evolución (Día 90+ desbloqueado)
            </p>
            <p className="text-xs text-muted">
              Puedes añadir complementos sin reemplazar los 5 pilares base:
            </p>
            <ul className="text-xs text-ink list-disc pl-4 space-y-0.5">
              {EVOLUTION_COMPLEMENTS.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </div>
        )}
      </GlassCard>

      {/* PILAR 1: Despertar consciente (5 min) */}
      <GlassCard className="space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2.5 flex-1 min-w-0">
            <button
              type="button"
              onClick={() => onManualTogglePillar("pilar_despertar")}
              title="Marcar manualmente (ideal si lo hiciste en papel)"
              className="mt-0.5 p-1 rounded-lg hover:bg-surface-soft transition"
            >
              <PillarStatusIcon status={effectiveStatus("pilar_despertar")} />
            </button>
            <button
              type="button"
              onClick={() => toggleOpen("pilar_despertar")}
              className="text-left flex-1 min-w-0"
            >
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-semibold text-ink">
                  Pilar 1 · Despertar consciente
                </span>
                <span className="tag !normal-case !tracking-normal">
                  {isMin ? "1–2 min" : "5 min"}
                </span>
                {renderPartnerBadge("pilar_despertar")}
              </div>
              <p className="text-xs text-subtle mt-0.5">
                Al abrir los ojos, antes de levantarte de la cama · salir del piloto automático.
              </p>
            </button>
          </div>
          <button
            type="button"
            onClick={() => toggleOpen("pilar_despertar")}
            className="p-1.5 text-muted hover:text-ink"
            aria-label="Desplegar Pilar 1"
          >
            {openPillar === "pilar_despertar" ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
        </div>

        {openPillar === "pilar_despertar" && (
          <div className="space-y-3 pt-2 border-t border-line">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-ink">
                1. ¿Cómo quiero sentirme hoy?
              </span>
              <input
                className="input-field !py-2 text-sm"
                placeholder="Ej. En paz, enfocado, sereno y con energía clara…"
                value={current.p1_feeling}
                onChange={(e) => patchEntry({ p1_feeling: e.target.value })}
              />
            </label>

            {!isMin && (
              <>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-ink">
                    2. ¿Cuáles son las tres cosas más importantes que debo lograr?
                  </span>
                  <textarea
                    rows={2}
                    className="input-field text-sm"
                    placeholder="1) …  2) …  3) …"
                    value={current.p1_top3}
                    onChange={(e) => patchEntry({ p1_top3: e.target.value })}
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-ink">
                    3. ¿Qué tipo de persona voy a elegir ser hoy?
                  </span>
                  <input
                    className="input-field !py-2 text-sm"
                    placeholder="Ej. Presente con mi familia, firme en mis hábitos y calmado bajo presión…"
                    value={current.p1_person_type}
                    onChange={(e) => patchEntry({ p1_person_type: e.target.value })}
                  />
                </label>
              </>
            )}
          </div>
        )}
      </GlassCard>

      {/* PILAR 2: Programación de la gratitud (5 min) */}
      <GlassCard className="space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2.5 flex-1 min-w-0">
            <button
              type="button"
              onClick={() => onManualTogglePillar("pilar_gratitud")}
              title="Marcar manualmente"
              className="mt-0.5 p-1 rounded-lg hover:bg-surface-soft transition"
            >
              <PillarStatusIcon status={effectiveStatus("pilar_gratitud")} />
            </button>
            <button
              type="button"
              onClick={() => toggleOpen("pilar_gratitud")}
              className="text-left flex-1 min-w-0"
            >
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-semibold text-ink">
                  Pilar 2 · Programación de la gratitud
                </span>
                <span className="tag !normal-case !tracking-normal">
                  {isMin ? "1–2 min" : "5 min"}
                </span>
                {renderPartnerBadge("pilar_gratitud")}
              </div>
              <p className="text-xs text-subtle mt-0.5">
                {isMin
                  ? "1 motivo específico de gratitud (evita respuestas genéricas)."
                  : "3 cosas específicas · aquello en lo que te enfocas se expande."}
              </p>
            </button>
          </div>
          <button
            type="button"
            onClick={() => toggleOpen("pilar_gratitud")}
            className="p-1.5 text-muted hover:text-ink"
            aria-label="Desplegar Pilar 2"
          >
            {openPillar === "pilar_gratitud" ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
        </div>

        {openPillar === "pilar_gratitud" && (
          <div className="space-y-2.5 pt-2 border-t border-line">
            {([0, 1, 2] as const)
              .slice(0, isMin ? 1 : 3)
              .map((idx) => {
                const val = current.p2_gratitudes[idx] ?? "";
                const hint = gratitudeSpecificityHint(val);
                return (
                  <div key={idx} className="space-y-1">
                    <label className="block space-y-1">
                      <span className="text-xs font-medium text-ink flex items-center gap-1.5">
                        <Heart size={12} className="text-primary-bright" />
                        Gratitud específica #{idx + 1}
                      </span>
                      <input
                        className="input-field !py-2 text-sm"
                        placeholder="Estoy agradecido por [momento, persona o detalle concreto]…"
                        value={val}
                        onChange={(e) => updateGratitude(idx, e.target.value)}
                      />
                    </label>
                    {hint && <p className="text-[11px] text-warning">{hint}</p>}
                  </div>
                );
              })}

            <button
              type="button"
              onClick={() => setShowGratitudeExamples((v) => !v)}
              className="text-[11px] text-primary-bright hover:underline"
            >
              {showGratitudeExamples ? "Ocultar ejemplos" : "Ver ejemplos de gratitud específica"}
            </button>
            {showGratitudeExamples && (
              <div className="rounded-xl border border-line bg-surface-raised p-2.5 text-xs text-muted space-y-1">
                <p>
                  • «Estoy agradecido por la conversación que tuve ayer con mi hijo que me ayudó a entender mejor su perspectiva.»
                </p>
                <p>
                  • «Estoy agradecido por la oportunidad de trabajar en un proyecto desafiante que me ayuda a crecer profesionalmente.»
                </p>
              </div>
            )}
          </div>
        )}
      </GlassCard>

      {/* PILAR 3: Visualización de resultados (10 min) */}
      <GlassCard className="space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2.5 flex-1 min-w-0">
            <button
              type="button"
              onClick={() => onManualTogglePillar("pilar_visualizacion")}
              title="Marcar manualmente"
              className="mt-0.5 p-1 rounded-lg hover:bg-surface-soft transition"
            >
              <PillarStatusIcon status={effectiveStatus("pilar_visualizacion")} />
            </button>
            <button
              type="button"
              onClick={() => toggleOpen("pilar_visualizacion")}
              className="text-left flex-1 min-w-0"
            >
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-semibold text-ink">
                  Pilar 3 · Visualización de resultados
                </span>
                <span className="tag !normal-case !tracking-normal">
                  {isMin ? "3 min" : "10 min"}
                </span>
                {renderPartnerBadge("pilar_visualizacion")}
              </div>
              <p className="text-xs text-subtle mt-0.5">
                Activa tu mente reticular: visualiza tu día ideal involucrando todos los sentidos.
              </p>
            </button>
          </div>
          <button
            type="button"
            onClick={() => toggleOpen("pilar_visualizacion")}
            className="p-1.5 text-muted hover:text-ink"
            aria-label="Desplegar Pilar 3"
          >
            {openPillar === "pilar_visualizacion" ? (
              <ChevronUp size={16} />
            ) : (
              <ChevronDown size={16} />
            )}
          </button>
        </div>

        {openPillar === "pilar_visualizacion" && (
          <div className="space-y-3 pt-2 border-t border-line">
            {/* Guided sensory timer */}
            <div className="rounded-xl border border-primary/30 bg-primary/10 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-xs text-primary-bright font-medium flex items-center gap-1.5">
                  <Eye size={13} /> Temporizador guiado multisensorial
                </p>
                <p className="text-2xl font-mono font-semibold text-ink mt-0.5">
                  {formatTimer(secondsLeft)}
                </p>
                <p className="text-[11px] text-muted mt-0.5">
                  ¿Qué <strong>ves</strong>? ¿Qué <strong>escuchas</strong>? ¿Qué <strong>emoción sientes</strong> al lograrlo?
                </p>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => setTimerRunning((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-primary/25 text-ink border border-primary/50 hover:bg-primary/35 transition"
                >
                  {timerRunning ? <Pause size={13} /> : <Play size={13} />}
                  {timerRunning ? "Pausar" : "Iniciar"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTimerRunning(false);
                    setSecondsLeft(targetSeconds);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl text-xs border border-line bg-surface-raised text-muted hover:text-ink"
                >
                  <RotateCcw size={13} />
                  Reiniciar
                </button>
              </div>
            </div>

            {futureLetterExcerpt && (
              <div className="rounded-xl border border-line bg-surface-raised p-2.5 space-y-1">
                <p className="text-[10px] uppercase tracking-wider text-primary-bright font-semibold">
                  Fragmento de tu Carta del «Yo futuro»
                </p>
                <p className="text-xs text-muted italic leading-relaxed">
                  «{futureLetterExcerpt}»
                </p>
              </div>
            )}

            <label className="block space-y-1">
              <span className="text-xs font-medium text-ink">
                Escena clave visualizada hoy (opcional)
              </span>
              <textarea
                rows={2}
                className="input-field text-sm"
                placeholder="Ej. Me veo en la reunión hablando con calma y seguridad, escuchando respuestas positivas y sintiendo gratitud al cerrar el día…"
                value={current.p3_scene}
                onChange={(e) => patchEntry({ p3_scene: e.target.value })}
              />
            </label>

            <button
              type="button"
              onClick={() =>
                patchEntry({
                  p3_completed: !current.p3_completed,
                  p3_minutes_done: !current.p3_completed
                    ? Math.max(
                        current.p3_minutes_done,
                        Math.max(1, Math.round((targetSeconds - secondsLeft) / 60)) ||
                          (isMin ? 3 : 10)
                      )
                    : current.p3_minutes_done,
                })
              }
              className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium border transition ${
                current.p3_completed
                  ? "border-primary-bright bg-primary/22 text-ink"
                  : "border-line bg-surface-raised text-muted hover:text-ink"
              }`}
            >
              <Check size={14} className={current.p3_completed ? "text-primary-bright" : ""} />
              {current.p3_completed
                ? "Visualización completada hoy"
                : "Marcar visualización como completada"}
            </button>
          </div>
        )}
      </GlassCard>

      {/* PILAR 4: Compromiso de acción */}
      <GlassCard className="space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2.5 flex-1 min-w-0">
            <button
              type="button"
              onClick={() => onManualTogglePillar("pilar_accion")}
              title="Marcar manualmente"
              className="mt-0.5 p-1 rounded-lg hover:bg-surface-soft transition"
            >
              <PillarStatusIcon status={effectiveStatus("pilar_accion")} />
            </button>
            <button
              type="button"
              onClick={() => toggleOpen("pilar_accion")}
              className="text-left flex-1 min-w-0"
            >
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-semibold text-ink">
                  Pilar 4 · Compromiso de acción
                </span>
                <span className="tag !normal-case !tracking-normal">
                  {isMin ? "1 acción" : "3 acciones"}
                </span>
                {renderPartnerBadge("pilar_accion")}
              </div>
              <p className="text-xs text-subtle mt-0.5">
                Acciones proactivas con especificidad y horario exacto (no tareas reactivas).
              </p>
            </button>
          </div>
          <button
            type="button"
            onClick={() => toggleOpen("pilar_accion")}
            className="p-1.5 text-muted hover:text-ink"
            aria-label="Desplegar Pilar 4"
          >
            {openPillar === "pilar_accion" ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
        </div>

        {openPillar === "pilar_accion" && (
          <div className="space-y-2.5 pt-2 border-t border-line">
            <p className="text-[11px] text-subtle flex items-center gap-1.5">
              <Target size={12} className="text-primary-bright shrink-0" />
              En lugar de «hacer ejercicio», define: «Caminar 30 min en el parque a las 07:00».
            </p>

            {current.p4_actions.slice(0, isMin ? 1 : 3).map((act, idx) => (
              <div
                key={act.id}
                className={`rounded-xl border p-2.5 space-y-2 ${
                  act.completed
                    ? "border-primary/40 bg-primary/10"
                    : "border-line bg-surface-raised"
                }`}
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <select
                      className="input-field !py-1 !px-2 text-xs !w-auto"
                      value={act.category}
                      onChange={(e) =>
                        updateAction(idx, {
                          category: e.target.value as MorningActionCategory,
                        })
                      }
                    >
                      {ACTION_CATEGORIES.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                    <label className="inline-flex items-center gap-1 text-xs text-muted">
                      <Clock size={12} className="text-primary-bright" />
                      <input
                        type="time"
                        className="input-field !py-1 !px-2 text-xs !w-auto"
                        value={act.time}
                        onChange={(e) => updateAction(idx, { time: e.target.value })}
                      />
                    </label>
                  </div>

                  <button
                    type="button"
                    onClick={() => updateAction(idx, { completed: !act.completed })}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] border transition ${
                      act.completed
                        ? "border-primary-bright bg-primary/20 text-ink"
                        : "border-line text-muted hover:text-ink"
                    }`}
                  >
                    <Check size={11} />
                    {act.completed ? "Ejecutada" : "Marcar hecha"}
                  </button>
                </div>

                <input
                  className="input-field !py-1.5 text-sm"
                  placeholder={
                    idx === 0
                      ? "Ej. Caminar 30 min en el parque antes del desayuno"
                      : idx === 1
                        ? "Ej. Dedicar 1 hora enfocada a estudiar/crear sin notificaciones"
                        : "Ej. Cenar sin teléfonos y preguntar a cada uno lo mejor de su día"
                  }
                  value={act.action}
                  onChange={(e) => updateAction(idx, { action: e.target.value })}
                />
              </div>
            ))}
          </div>
        )}
      </GlassCard>

      {/* PILAR 5: Declaración de identidad (5 min) */}
      <GlassCard className="space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2.5 flex-1 min-w-0">
            <button
              type="button"
              onClick={() => onManualTogglePillar("pilar_identidad")}
              title="Marcar manualmente"
              className="mt-0.5 p-1 rounded-lg hover:bg-surface-soft transition"
            >
              <PillarStatusIcon status={effectiveStatus("pilar_identidad")} />
            </button>
            <button
              type="button"
              onClick={() => toggleOpen("pilar_identidad")}
              className="text-left flex-1 min-w-0"
            >
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-semibold text-ink">
                  Pilar 5 · Declaración de identidad
                </span>
                <span className="tag !normal-case !tracking-normal">
                  {isMin ? "1–2 min" : "5 min"}
                </span>
                {renderPartnerBadge("pilar_identidad")}
              </div>
              <p className="text-xs text-subtle mt-0.5">
                Coherencia cognitiva: declara en voz alta «Hoy elijo ser…».
              </p>
            </button>
          </div>
          <button
            type="button"
            onClick={() => toggleOpen("pilar_identidad")}
            className="p-1.5 text-muted hover:text-ink"
            aria-label="Desplegar Pilar 5"
          >
            {openPillar === "pilar_identidad" ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
        </div>

        {openPillar === "pilar_identidad" && (
          <div className="space-y-3 pt-2 border-t border-line">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-ink">Hoy elijo ser…</span>
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-primary-bright shrink-0">
                  Hoy elijo ser
                </span>
                <input
                  className="input-field !py-2 text-sm flex-1"
                  placeholder="valiente, disciplinado y compasivo…"
                  value={current.p5_declaration}
                  onChange={(e) => patchEntry({ p5_declaration: e.target.value })}
                />
              </div>
            </label>

            <div className="flex flex-wrap gap-1.5">
              {IDENTITY_CHIPS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => patchEntry({ p5_declaration: chip })}
                  className="text-[11px] px-2.5 py-1 rounded-full border border-line bg-surface-raised text-muted hover:text-ink hover:border-primary/50 transition text-left"
                >
                  «Hoy elijo ser {chip}»
                </button>
              ))}
            </div>

            {current.p5_declaration.trim() && (
              <div className="rounded-xl border border-primary/35 bg-primary/10 p-3 text-sm text-ink font-medium">
                «Hoy elijo ser {current.p5_declaration.trim()}»
              </div>
            )}

            <button
              type="button"
              onClick={() => patchEntry({ p5_declared_aloud: !current.p5_declared_aloud })}
              className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium border transition ${
                current.p5_declared_aloud
                  ? "border-primary-bright bg-primary/22 text-ink"
                  : "border-line bg-surface-raised text-muted hover:text-ink"
              }`}
            >
              <Volume2 size={14} className={current.p5_declared_aloud ? "text-primary-bright" : ""} />
              {current.p5_declared_aloud
                ? "Declarada en voz alta hoy"
                : "Confirmar declaración en voz alta"}
            </button>
          </div>
        )}
      </GlassCard>
    </div>
  );
}
