"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  Clock,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type {
  CalisthenicsFocus,
  ExerciseSetLog,
  FitnessProfile,
  MovementChainId,
} from "@/lib/types";
import { PrimaryButton, SecondaryButton } from "@/components/ui/Glass";
import { resolveRoutineForProfile } from "../data/catalog";
import type { RoutineTemplate } from "../types";
import { KineticExerciseFigure } from "./KineticExerciseFigure";

function playChime() {
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.28);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.3);
  } catch {
    // Ignore audio context restrictions
  }
}

export interface GuidedWorkoutCompletion {
  minutes: number;
  rpe: number;
  notes: string;
  sets: ExerciseSetLog[];
  routineId: string;
  routineName: string;
  focus: CalisthenicsFocus;
}

export function GuidedWorkoutSheet({
  template,
  profile,
  onClose,
  onChangeLevel,
  onComplete,
}: {
  template: RoutineTemplate;
  profile: FitnessProfile;
  onClose: () => void;
  onChangeLevel: (chainId: MovementChainId, level: number) => void;
  onComplete: (result: GuidedWorkoutCompletion) => void;
}) {
  const [levelOverrides, setLevelOverrides] = useState<Partial<Record<MovementChainId, number>>>({});
  const resolved = useMemo(
    () => resolveRoutineForProfile(template, profile, levelOverrides),
    [template, profile, levelOverrides]
  );

  const [stepIdx, setStepIdx] = useState(0);
  const [currentSetNum, setCurrentSetNum] = useState(1);
  const [completedSets, setCompletedSets] = useState<ExerciseSetLog[]>([]);
  const [soundOn, setSoundOn] = useState(true);
  const [startedAt] = useState(() => Date.now());

  // Active exercise input state (keyed by step+exercise so switching resets cleanly without effects)
  const currentSlot = resolved.exercises[stepIdx];
  const currentEx = currentSlot?.exercise;
  const activeKey = `${stepIdx}:${currentEx?.id ?? ""}`;
  const defaultReps = currentEx?.targetReps ?? 10;
  const defaultHold = currentEx?.targetHoldSec ?? 30;

  const [inputState, setInputState] = useState<{
    key: string;
    reps: number;
    holdTarget: number;
    holdRemaining: number;
  }>({
    key: activeKey,
    reps: defaultReps,
    holdTarget: defaultHold,
    holdRemaining: defaultHold,
  });

  const repsValue = inputState.key === activeKey ? inputState.reps : defaultReps;
  const holdTarget = inputState.key === activeKey ? inputState.holdTarget : defaultHold;
  const holdRemaining = inputState.key === activeKey ? inputState.holdRemaining : defaultHold;

  const setRepsValue = (updater: (v: number) => number) => {
    setInputState((prev) => {
      const base =
        prev.key === activeKey
          ? prev
          : { key: activeKey, reps: defaultReps, holdTarget: defaultHold, holdRemaining: defaultHold };
      return { ...base, reps: updater(base.reps) };
    });
  };

  const setHoldValues = (nextTarget: number, nextRemaining: number) => {
    setInputState((prev) => ({
      key: activeKey,
      reps: prev.key === activeKey ? prev.reps : defaultReps,
      holdTarget: nextTarget,
      holdRemaining: nextRemaining,
    }));
  };

  const [holdRunning, setHoldRunning] = useState(false);

  // Rest timer state
  const [restRemaining, setRestRemaining] = useState<number>(0);
  const [finishing, setFinishing] = useState(false);
  const [finishedAt, setFinishedAt] = useState<number | null>(null);
  const [finalRpe, setFinalRpe] = useState<number>(7);
  const [finalNotes, setFinalNotes] = useState("");

  const soundRef = useRef(soundOn);
  useEffect(() => {
    soundRef.current = soundOn;
  }, [soundOn]);

  const enterFinishing = () => {
    setHoldRunning(false);
    setRestRemaining(0);
    setFinishedAt(Date.now());
    setFinishing(true);
  };

  // Hold countdown effect
  useEffect(() => {
    if (!holdRunning) return;
    const id = window.setInterval(() => {
      setInputState((prev) => {
        const base =
          prev.key === activeKey
            ? prev
            : { key: activeKey, reps: defaultReps, holdTarget: defaultHold, holdRemaining: defaultHold };
        if (base.holdRemaining <= 1) {
          setHoldRunning(false);
          if (soundRef.current) playChime();
          return { ...base, holdRemaining: 0 };
        }
        return { ...base, holdRemaining: base.holdRemaining - 1 };
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [holdRunning, activeKey, defaultReps, defaultHold]);

  // Rest countdown effect
  useEffect(() => {
    if (restRemaining <= 0) return;
    const id = window.setInterval(() => {
      setRestRemaining((prev) => {
        if (prev <= 1) {
          if (soundRef.current) playChime();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [restRemaining]);

  // Lock body scroll & Escape handler
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  const recordCurrentSet = () => {
    if (!currentSlot || !currentEx) return;
    setHoldRunning(false);

    const achievedHold =
      currentEx.trackingMode === "hold"
        ? Math.max(5, holdTarget - holdRemaining || holdTarget)
        : undefined;

    setCompletedSets((prev) => {
      const idx = prev.findIndex(
        (s) => s.exercise_id === currentEx.id && s.level === currentSlot.level
      );
      if (idx >= 0) {
        const copy = [...prev];
        const prevItem = copy[idx];
        copy[idx] = {
          ...prevItem,
          sets_done: prevItem.sets_done + 1,
          reps_per_set:
            currentEx.trackingMode === "reps"
              ? Math.max(prevItem.reps_per_set ?? 0, repsValue)
              : prevItem.reps_per_set,
          hold_seconds:
            currentEx.trackingMode === "hold"
              ? Math.max(prevItem.hold_seconds ?? 0, achievedHold ?? holdTarget)
              : prevItem.hold_seconds,
        };
        return copy;
      }
      return [
        ...prev,
        {
          exercise_id: currentEx.id,
          chain_id: currentSlot.chainId,
          level: currentSlot.level,
          sets_done: 1,
          reps_per_set: currentEx.trackingMode === "reps" ? repsValue : undefined,
          hold_seconds: currentEx.trackingMode === "hold" ? achievedHold : undefined,
        },
      ];
    });

    const isLastSetOfExercise = currentSetNum >= currentEx.targetSets;
    const isLastExercise = stepIdx >= resolved.exercises.length - 1;

    if (isLastSetOfExercise && isLastExercise) {
      if (soundRef.current) playChime();
      enterFinishing();
      return;
    }

    if (isLastSetOfExercise) {
      setStepIdx((i) => i + 1);
      setCurrentSetNum(1);
    } else {
      setCurrentSetNum((s) => s + 1);
      setHoldValues(holdTarget, holdTarget);
    }

    setRestRemaining(currentEx.restSec);
  };

  const handleSwapVariant = (delta: -1 | 1) => {
    if (!currentSlot) return;
    setHoldRunning(false);
    const nextLevel = Math.max(1, Math.min(5, currentSlot.level + delta));
    setLevelOverrides((prev) => ({ ...prev, [currentSlot.chainId]: nextLevel }));
    onChangeLevel(currentSlot.chainId, nextLevel);
  };

  const totalSetsCompleted = completedSets.reduce((acc, s) => acc + s.sets_done, 0);
  const totalReps = completedSets.reduce(
    (acc, s) => acc + s.sets_done * (s.reps_per_set ?? 0),
    0
  );
  const totalHoldSec = completedSets.reduce(
    (acc, s) => acc + s.sets_done * (s.hold_seconds ?? 0),
    0
  );

  const elapsedMinutes = Math.max(
    1,
    finishedAt
      ? Math.round((finishedAt - startedAt) / 60_000) || Math.max(10, totalSetsCompleted * 2)
      : Math.max(10, totalSetsCompleted * 2)
  );

  const handleFinishSave = () => {
    const setsWithRpe = completedSets.map((s) => ({ ...s, rpe: finalRpe }));
    onComplete({
      minutes: elapsedMinutes,
      rpe: finalRpe,
      notes: finalNotes.trim(),
      sets: setsWithRpe,
      routineId: template.id,
      routineName: template.name,
      focus: template.focus,
    });
  };

  return (
    <div
      className="fixed inset-0 z-[85] flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Entrenamiento guiado: ${template.name}`}
    >
      <button
        type="button"
        aria-label="Cerrar entrenamiento"
        onClick={onClose}
        className="absolute inset-0 bg-scrim"
      />

      <div className="relative z-10 w-full sm:max-w-xl max-h-[94dvh] flex flex-col rounded-t-3xl sm:rounded-3xl border border-line bg-surface-1 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3 shrink-0">
          <div className="min-w-0">
            <p className="text-[11px] uppercase tracking-wider text-primary-bright font-semibold">
              Modo guiado · {template.shortLabel}
            </p>
            <h2 className="text-base font-semibold text-ink truncate">
              {finishing ? "Cierre de sesión" : currentSlot?.effectiveName}
            </h2>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setSoundOn((v) => !v)}
              aria-label={soundOn ? "Silenciar aviso sonoro" : "Activar aviso sonoro"}
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-line bg-surface-soft text-muted hover:text-ink transition"
            >
              {soundOn ? <Volume2 size={16} /> : <VolumeX size={16} />}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Salir del entrenamiento guiado"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-line bg-surface-soft text-muted hover:text-ink transition"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="overflow-y-auto px-4 py-4 space-y-4">
          {!finishing && currentSlot && currentEx ? (
            <>
              {/* Step progress bar */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-muted">
                  <span>
                    Ejercicio {stepIdx + 1} de {resolved.exercises.length} · Nivel {currentSlot.level}/5
                  </span>
                  <span className="font-semibold text-primary-bright">
                    Serie {currentSetNum} de {currentEx.targetSets}
                  </span>
                </div>
                <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${resolved.exercises.length}, minmax(0, 1fr))` }}>
                  {resolved.exercises.map((slot, idx) => (
                    <button
                      key={slot.slotIndex}
                      type="button"
                      onClick={() => {
                        setStepIdx(idx);
                        setCurrentSetNum(1);
                        setRestRemaining(0);
                      }}
                      className={`h-2 rounded-full transition ${
                        idx < stepIdx
                          ? "bg-primary"
                          : idx === stepIdx
                            ? "bg-primary-bright"
                            : "bg-sunken border border-line"
                      }`}
                      aria-label={`Ir al ejercicio ${idx + 1}: ${slot.effectiveName}`}
                    />
                  ))}
                </div>
              </div>

              {/* Rest countdown overlay banner */}
              {restRemaining > 0 && (
                <div className="rounded-2xl border border-info-line bg-info-soft p-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <Clock size={18} className="text-info shrink-0" aria-hidden="true" />
                    <div>
                      <p className="text-xs font-semibold text-ink">Descanso activo</p>
                      <p className="text-xl font-mono font-bold text-info tabular-nums">
                        {Math.floor(restRemaining / 60)}:{String(restRemaining % 60).padStart(2, "0")}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setRestRemaining((r) => r + 15)}
                      className="min-h-10 rounded-xl border border-line bg-surface-raised px-3 text-xs font-medium text-ink hover:border-primary-bright transition"
                    >
                      +15s
                    </button>
                    <button
                      type="button"
                      onClick={() => setRestRemaining(0)}
                      className="inline-flex min-h-10 items-center gap-1 rounded-xl bg-primary px-3 text-xs font-semibold text-on-primary transition"
                    >
                      <SkipForward size={14} /> Saltar
                    </button>
                  </div>
                </div>
              )}

              {/* Visual SVG Demo */}
              <KineticExerciseFigure
                figureKey={currentSlot.effectiveFigureKey}
                phaseLabels={currentEx.phaseLabels}
                tempo={currentEx.tempo}
                title={currentSlot.effectiveName}
              />

              {/* Live progression swap controls */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-soft/40 px-3 py-2">
                <span className="text-xs text-muted">¿Muy duro o muy fácil hoy?</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={currentSlot.level <= 1}
                    onClick={() => handleSwapVariant(-1)}
                    className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-line bg-surface-raised px-2.5 text-xs font-medium text-ink disabled:opacity-40 hover:border-primary-bright transition"
                  >
                    <ArrowDown size={13} /> Más fácil
                  </button>
                  <button
                    type="button"
                    disabled={currentSlot.level >= 5}
                    onClick={() => handleSwapVariant(1)}
                    className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-line bg-surface-raised px-2.5 text-xs font-medium text-ink disabled:opacity-40 hover:border-primary-bright transition"
                  >
                    <ArrowUp size={13} /> Más difícil
                  </button>
                </div>
              </div>

              {/* Dual-mode sweaty-finger tracker (Reps stepper OR Isometric Hold timer) */}
              {currentEx.trackingMode === "reps" ? (
                <div className="rounded-2xl border border-line bg-sunken p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs uppercase tracking-wider text-subtle font-semibold">
                      Repeticiones logradas
                    </span>
                    <span className="text-xs text-muted">Objetivo: {currentEx.targetReps} reps</span>
                  </div>
                  <div className="flex items-center justify-center gap-4">
                    <button
                      type="button"
                      onClick={() => setRepsValue((v) => Math.max(1, v - 1))}
                      aria-label="Restar 1 repetición"
                      className="inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-line bg-surface-raised text-ink hover:border-primary-bright active:scale-95 transition"
                    >
                      <Minus size={20} />
                    </button>
                    <span className="min-w-16 text-center text-4xl font-bold font-mono tabular-nums text-ink">
                      {repsValue}
                    </span>
                    <button
                      type="button"
                      onClick={() => setRepsValue((v) => Math.min(100, v + 1))}
                      aria-label="Sumar 1 repetición"
                      className="inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-line bg-surface-raised text-ink hover:border-primary-bright active:scale-95 transition"
                    >
                      <Plus size={20} />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-line bg-sunken p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs uppercase tracking-wider text-subtle font-semibold">
                      Cronómetro isométrico
                    </span>
                    <span className="text-xs text-muted">Objetivo: {holdTarget}s</span>
                  </div>
                  <div className="flex items-center justify-center gap-4">
                    <button
                      type="button"
                      onClick={() => {
                        const next = Math.max(10, holdTarget - 5);
                        setHoldValues(next, next);
                        setHoldRunning(false);
                      }}
                      className="inline-flex h-11 px-3 items-center justify-center rounded-xl border border-line bg-surface-raised text-xs font-semibold text-muted hover:text-ink"
                    >
                      -5s
                    </button>
                    <span className="min-w-24 text-center text-4xl font-bold font-mono tabular-nums text-primary-bright">
                      {holdRemaining}s
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const next = Math.min(180, holdTarget + 5);
                        setHoldValues(next, next);
                        setHoldRunning(false);
                      }}
                      className="inline-flex h-11 px-3 items-center justify-center rounded-xl border border-line bg-surface-raised text-xs font-semibold text-muted hover:text-ink"
                    >
                      +5s
                    </button>
                  </div>
                  <div className="flex items-center justify-center gap-2">
                    <SecondaryButton
                      onClick={() => setHoldRunning((r) => !r)}
                      className="min-h-11 px-5"
                    >
                      {holdRunning ? <Pause size={16} /> : <Play size={16} />}
                      {holdRunning ? "Pausar" : holdRemaining === 0 ? "Listo" : "Iniciar hold"}
                    </SecondaryButton>
                    <button
                      type="button"
                      onClick={() => {
                        setHoldRunning(false);
                        setHoldValues(holdTarget, holdTarget);
                      }}
                      aria-label="Reiniciar cronómetro"
                      className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-surface-raised text-muted hover:text-ink"
                    >
                      <RotateCcw size={16} />
                    </button>
                  </div>
                </div>
              )}

              {/* Form cues */}
              <div className="rounded-xl border border-line bg-surface-soft/30 p-3 space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-subtle">
                  Claves técnicas
                </p>
                <ul className="space-y-1 text-xs text-muted list-disc pl-4">
                  {currentSlot.effectiveCues.map((cue) => (
                    <li key={cue}>{cue}</li>
                  ))}
                </ul>
                <p className="text-[11px] text-warning pt-1">
                  Evita: {currentEx.commonMistake}
                </p>
              </div>

              {/* Primary CTA */}
              <div className="flex flex-col sm:flex-row gap-2 pt-1">
                <PrimaryButton onClick={recordCurrentSet} className="w-full min-h-12 text-sm">
                  <Check size={17} />
                  {currentSetNum >= currentEx.targetSets && stepIdx >= resolved.exercises.length - 1
                    ? "Completar última serie y cerrar"
                    : `Completar serie ${currentSetNum}/${currentEx.targetSets}`}
                </PrimaryButton>
                {totalSetsCompleted > 0 && (
                  <SecondaryButton
                    onClick={enterFinishing}
                    className="sm:w-auto min-h-12 shrink-0 text-xs"
                  >
                    Finalizar ahora
                  </SecondaryButton>
                )}
              </div>
            </>
          ) : (
            /* Completion screen */
            <div className="space-y-4">
              <div className="rounded-2xl border border-success-line bg-success-soft p-4 flex items-start gap-3">
                <CheckCircle2 size={22} className="text-primary-bright shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-ink">
                    ¡Bloque completado! · {template.name}
                  </p>
                  <p className="text-xs text-muted">
                    {totalSetsCompleted} series · {elapsedMinutes} min estimados
                    {totalReps > 0 ? ` · ${totalReps} reps` : ""}
                    {totalHoldSec > 0 ? ` · ${totalHoldSec}s isométricos` : ""}
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-subtle">
                  Esfuerzo percibido (RPE {finalRpe}/10)
                </p>
                <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5">
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setFinalRpe(lvl)}
                      className={`min-h-10 rounded-xl border text-xs font-semibold transition ${
                        finalRpe === lvl
                          ? "border-primary bg-primary text-on-primary"
                          : "border-line bg-surface-soft text-muted hover:text-ink"
                      }`}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>
              </div>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-muted">
                  Notas de sensación / técnica (opcional)
                </span>
                <textarea
                  rows={2}
                  value={finalNotes}
                  onChange={(e) => setFinalNotes(e.target.value)}
                  placeholder="Ej. Dominadas muy limpias, muñecas cómodas..."
                  className="input-field text-sm"
                />
              </label>

              <div className="flex flex-col sm:flex-row gap-2">
                <PrimaryButton onClick={handleFinishSave} className="w-full min-h-12">
                  <Check size={17} /> Guardar sesión y actualizar récords
                </PrimaryButton>
                <SecondaryButton onClick={() => setFinishing(false)} className="min-h-12 sm:w-auto">
                  Volver
                </SecondaryButton>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
