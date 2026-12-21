"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CalendarPlus,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Eye,
  Flame,
  Heart,
  ListChecks,
  Pause,
  PenLine,
  Play,
  RotateCcw,
  Sparkles,
  Sunrise,
  Target,
  Volume2,
  Zap,
} from "lucide-react";
import { GlassCard, PrimaryButton, SecondaryButton } from "@/components/ui/Glass";
import { syncMorningActionToCalendar } from "@/features/calendar/hooks/use-calendar-events";
import { MorningCompassCard } from "./MorningCompassCard";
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
  byItemKey: Record<string, string[]>;
  dayVerifiers: string[];
}

const PILLAR_META: Record<
  MorningPillarKey,
  {
    step: number;
    short: string;
    title: string;
    subtitleFull: string;
    subtitleMin: string;
    durationFull: string;
    durationMin: string;
  }
> = {
  pilar_despertar: {
    step: 1,
    short: "Despertar",
    title: "Despertar consciente",
    subtitleFull: "Al abrir los ojos, antes de levantarte: 3 preguntas para salir del piloto automático.",
    subtitleMin: "1 pregunta clave al abrir los ojos para salir del piloto automático.",
    durationFull: "5 min",
    durationMin: "1–2 min",
  },
  pilar_gratitud: {
    step: 2,
    short: "Gratitud",
    title: "Programación de la gratitud",
    subtitleFull: "3 cosas específicas (evita respuestas genéricas como «mi familia» o «mi salud»).",
    subtitleMin: "1 motivo específico de gratitud (evita respuestas genéricas).",
    durationFull: "5 min",
    durationMin: "1–2 min",
  },
  pilar_visualizacion: {
    step: 3,
    short: "Visualizar",
    title: "Visualización de resultados",
    subtitleFull: "Imagina tu día ideal con detalle involucrando vista, oído y emoción.",
    subtitleMin: "Visualiza 1 situación clave del día con detalle y calma.",
    durationFull: "10 min",
    durationMin: "3 min",
  },
  pilar_accion: {
    step: 4,
    short: "Acción",
    title: "Compromiso de acción",
    subtitleFull: "3 acciones proactivas con especificidad y hora exacta (nunca tareas reactivas).",
    subtitleMin: "1 acción crítica proactiva con hora exacta.",
    durationFull: "Acciones",
    durationMin: "1 acción",
  },
  pilar_identidad: {
    step: 5,
    short: "Identidad",
    title: "Declaración de identidad",
    subtitleFull: "Escribe y declara en voz alta «Hoy elijo ser…» para activar coherencia cognitiva.",
    subtitleMin: "Escribe una declaración simple: «Hoy elijo ser…».",
    durationFull: "5 min",
    durationMin: "1–2 min",
  },
};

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

export function MorningRitualPanel({
  date,
  entry,
  config,
  allRoutines,
  allRituals,
  routineStatusByKey,
  verifications,
  initialPillar,
  onSaveEntry,
  onUpdateConfig,
  onSetPillarStatus,
  onOpenAccompaniment,
}: {
  date: string;
  entry: MorningRitualEntry | undefined;
  config: MorningRitualConfig;
  allRoutines: RoutineEntry[];
  allRituals: MorningRitualEntry[];
  routineStatusByKey: Map<string, RoutineEntry>;
  verifications?: PartnerVerificationMap;
  initialPillar?: MorningPillarKey | null;
  onSaveEntry: (next: MorningRitualEntry) => void;
  onUpdateConfig: (patch: Partial<MorningRitualConfig>) => void;
  onSetPillarStatus: (key: MorningPillarKey, status: ItemStatus) => void;
  onOpenAccompaniment?: () => void;
}) {
  const current: MorningRitualEntry = useMemo(
    () => entry ?? createEmptyMorningRitual(date, config.default_mode),
    [entry, date, config.default_mode]
  );

  const isMin = current.mode === "minimum";
  const evals = useMemo(() => evaluateMorningPillars(current), [current]);

  const effectiveStatus = (key: MorningPillarKey): ItemStatus => {
    const manual = routineStatusByKey.get(key)?.status;
    if (manual === "done" || manual === "skipped") return manual;
    if (evals[key].status === "done") return "done";
    if (manual === "partial" || evals[key].status === "partial") return "partial";
    return "pending";
  };

  const [viewMode, setViewMode] = useState<"guided" | "quick">("guided");
  const [activeKey, setActiveKey] = useState<MorningPillarKey>(() => {
    if (initialPillar && MORNING_PILLAR_KEYS.includes(initialPillar)) {
      return initialPillar;
    }
    const firstPending = MORNING_PILLAR_KEYS.find((k) => {
      const s = routineStatusByKey.get(k)?.status;
      return s !== "done" && evals[k].status !== "done";
    });
    return firstPending ?? "pilar_despertar";
  });
  const [showMilestones, setShowMilestones] = useState(false);
  const [showGratitudeExamples, setShowGratitudeExamples] = useState(false);
  const [saveToast, setSaveToast] = useState<string | null>(null);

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
          onSetPillarStatus("pilar_visualizacion", "done");
          setSaveToast("✓ Visualización completada y registrada.");
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning, current, isMin, onSaveEntry, onSetPillarStatus]);

  const flashToast = (msg: string) => {
    setSaveToast(msg);
    window.setTimeout(() => {
      setSaveToast((cur) => (cur === msg ? null : cur));
    }, 2600);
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
    if (patch.completed !== undefined) {
      const target = next[idx];
      if (target && target.action.trim() && /^\d{2}:\d{2}$/.test(target.time.trim())) {
        void syncMorningActionToCalendar({ date, action: target });
      }
    }
  };

  const [calendarSyncedIds, setCalendarSyncedIds] = useState<Record<string, "busy" | "ok" | "err">>({});

  const handleSendActionToCalendar = async (act: MorningRitualEntry["p4_actions"][number]) => {
    setCalendarSyncedIds((prev) => ({ ...prev, [act.id]: "busy" }));
    const res = await syncMorningActionToCalendar({ date, action: act });
    setCalendarSyncedIds((prev) => ({ ...prev, [act.id]: res.ok ? "ok" : "err" }));
  };

  const futureLetterExcerpt = useMemo(() => {
    const clean = config.future_self_letter.trim();
    if (!clean) return null;
    return clean.length > 240 ? `${clean.slice(0, 240)}…` : clean;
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

  const activeIdx = MORNING_PILLAR_KEYS.indexOf(activeKey);
  const nextKey =
    activeIdx >= 0 && activeIdx < MORNING_PILLAR_KEYS.length - 1
      ? MORNING_PILLAR_KEYS[activeIdx + 1]
      : null;
  const prevKey = activeIdx > 0 ? MORNING_PILLAR_KEYS[activeIdx - 1] : null;
  const activeMeta = PILLAR_META[activeKey];

  const handleSaveAndAdvance = (key: MorningPillarKey, markDone = true) => {
    if (key === "pilar_visualizacion" && markDone && !current.p3_completed) {
      patchEntry({
        p3_completed: true,
        p3_minutes_done: Math.max(current.p3_minutes_done, isMin ? 3 : 10),
      });
    }
    if (key === "pilar_identidad" && markDone && !current.p5_declared_aloud) {
      patchEntry({ p5_declared_aloud: true });
    }
    if (markDone) {
      onSetPillarStatus(key, "done");
    }
    const meta = PILLAR_META[key];
    if (nextKey) {
      flashToast(`✓ Pilar ${meta.step} registrado (${meta.short}).`);
      setActiveKey(nextKey);
    } else {
      flashToast("✓ ¡Ritual Matutino registrado y sincronizado!");
    }
  };

  const toggleQuick = (key: MorningPillarKey) => {
    const doneNow = effectiveStatus(key) === "done";
    const nextStatus: ItemStatus = doneNow ? "pending" : "done";
    onSetPillarStatus(key, nextStatus);
    flashToast(
      nextStatus === "done"
        ? `✓ Pilar ${PILLAR_META[key].step} marcado como hecho.`
        : `Pilar ${PILLAR_META[key].step} vuelto a pendiente.`
    );
  };

  return (
    <div className="space-y-4">
      {/* Compact top control bar so Pillar 1 is visible immediately without scrolling */}
      <GlassCard className="space-y-3 !p-3.5 sm:!p-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 flex-wrap">
            <Sunrise size={17} className="text-primary-bright shrink-0" />
            <span className="text-sm font-semibold text-ink">
              {pillarsDoneToday}/5 pilares hoy
            </span>
            {progression.streakDays > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-primary/18 text-primary-bright border border-primary/35">
                <Flame size={11} />
                {progression.streakDays}d
              </span>
            )}
            {dayVerifiers.length > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-primary/22 text-primary-bright border border-primary/45">
                <CheckCircle2 size={11} />
                OK ({dayVerifiers.join(", ")})
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowMilestones((v) => !v)}
            className="inline-flex items-center gap-1 text-[11px] text-primary-bright hover:underline"
          >
            <span>
              Día {Math.max(1, progressDays)} · {progression.currentStage.label}
            </span>
            {showMilestones ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>
        </div>

        {/* View mode + Depth mode inline controls */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="inline-flex rounded-xl border border-line bg-surface-raised p-0.5 gap-0.5">
            <button
              type="button"
              onClick={() => setViewMode("guided")}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium transition ${
                viewMode === "guided"
                  ? "bg-primary/22 text-ink border border-primary/40"
                  : "text-muted hover:text-ink"
              }`}
            >
              <ListChecks size={13} />
              Paso a paso
            </button>
            <button
              type="button"
              onClick={() => setViewMode("quick")}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium transition ${
                viewMode === "quick"
                  ? "bg-primary/22 text-ink border border-primary/40"
                  : "text-muted hover:text-ink"
              }`}
            >
              <Zap size={13} />
              Check rápido (1 toque)
            </button>
          </div>

          <div className="inline-flex rounded-xl border border-line bg-surface-raised p-0.5 gap-0.5">
            <button
              type="button"
              onClick={() => switchMode("full")}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium transition ${
                !isMin
                  ? "bg-primary/20 text-ink border border-primary/40"
                  : "text-muted hover:text-ink"
              }`}
            >
              Completo (25m)
            </button>
            <button
              type="button"
              onClick={() => switchMode("minimum")}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium transition ${
                isMin
                  ? "bg-primary/20 text-ink border border-primary/40"
                  : "text-muted hover:text-ink"
              }`}
            >
              Mínimo (≤10m)
            </button>
          </div>
        </div>

        {/* Expandable progression details (1-21 -> 30 -> 66 -> 90+) */}
        {showMilestones && (
          <div className="pt-2.5 border-t border-line space-y-2.5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {MORNING_MILESTONES.map((m) => {
                const reached = progressDays >= m.day;
                const active = progression.currentStage.day === m.day;
                return (
                  <div
                    key={m.day}
                    className={`rounded-xl border p-2 ${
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
                    <p className="text-[10px] text-subtle mt-0.5">{m.shortTitle}</p>
                  </div>
                );
              })}
            </div>
            <p className="text-xs text-muted">{progression.currentStage.description}</p>
            {progression.evolutionUnlocked && (
              <div className="rounded-xl border border-primary/40 bg-primary/10 p-2.5 space-y-1">
                <p className="text-xs font-semibold text-primary-bright flex items-center gap-1.5">
                  <Sparkles size={13} /> Complementos Día 90+ (sin reemplazar los 5 pilares)
                </p>
                <ul className="text-xs text-ink list-disc pl-4 space-y-0.5">
                  {EVOLUTION_COMPLEMENTS.map((c) => (
                    <li key={c}>{c}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </GlassCard>

      {saveToast && (
        <div
          role="status"
          className="rounded-xl border border-primary/45 bg-primary/18 px-3.5 py-2 text-xs font-medium text-ink flex items-center justify-between"
        >
          <span>{saveToast}</span>
          <span className="text-[10px] text-primary-bright uppercase tracking-wide">
            En vivo
          </span>
        </div>
      )}

      {/* Never-Miss-Twice anti-abandonment banner */}
      {progression.missedYesterday && pillarsDoneToday < 5 && (
        <GlassCard className="border-warning/45 bg-warning/10 !py-3 space-y-2">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-ink">
                Regla de oro: nunca falles dos días seguidos
              </p>
              <p className="text-xs text-muted">
                Ayer quedó en pausa — hoy no necesitas perfección, solo volver al camino aunque sea en 5–10 minutos.
              </p>
            </div>
            {!isMin && (
              <SecondaryButton
                onClick={() => {
                  switchMode("minimum");
                  flashToast("✓ Modo mínimo activado (≤10 min). ¡Vamos por el Pilar 1!");
                }}
                className="!py-1.5 !px-3 text-xs shrink-0 self-start sm:self-center"
              >
                Activar Modo mínimo (≤10m)
              </SecondaryButton>
            )}
          </div>
        </GlassCard>
      )}

      {/* Editorial Daily Compass when all 5 pillars are complete */}
      {pillarsDoneToday === 5 && (
        <MorningCompassCard
          entry={current}
          allPillarsDone
          onToggleAction={(actionId) => {
            const nextActions = current.p4_actions.map((a) =>
              a.id === actionId ? { ...a, completed: !a.completed } : a
            );
            patchEntry({ p4_actions: nextActions });
          }}
          onOpenAccompaniment={onOpenAccompaniment}
        />
      )}

      {viewMode === "quick" ? (
        /* ——— MODO CHECK RÁPIDO (1 TOQUE) ——— */
        <GlassCard className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-ink">
                Registro rápido de los 5 Pilares
              </h3>
              <p className="text-xs text-subtle">
                Toca «Marcar hecho» si ya completaste el pilar (ideal si usas cuaderno físico).
              </p>
            </div>
          </div>

          <div className="space-y-2">
            {MORNING_PILLAR_KEYS.map((key) => {
              const meta = PILLAR_META[key];
              const isDone = effectiveStatus(key) === "done";
              return (
                <div
                  key={key}
                  className={`check-row justify-between items-center gap-2.5 ${
                    isDone ? "done" : ""
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-semibold text-primary-bright">
                        {meta.step}.
                      </span>
                      <span className="text-sm font-medium text-ink">{meta.title}</span>
                      <span className="tag !text-[10px] !py-0 !normal-case">
                        {isMin ? meta.durationMin : meta.durationFull}
                      </span>
                      {renderPartnerBadge(key)}
                    </div>
                    <p className="text-xs text-subtle mt-0.5 line-clamp-1">
                      {isMin ? meta.subtitleMin : meta.subtitleFull}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveKey(key);
                        setViewMode("guided");
                      }}
                      title="Abrir formulario guiado"
                      className="p-2 rounded-lg border border-line bg-surface-raised text-muted hover:text-ink transition"
                    >
                      <PenLine size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleQuick(key)}
                      className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition active:scale-95 ${
                        isDone
                          ? "border-primary-bright bg-primary/25 text-ink"
                          : "border-primary/45 bg-primary/12 text-ink hover:bg-primary/22"
                      }`}
                    >
                      <Check size={14} className={isDone ? "text-primary-bright" : ""} />
                      <span>{isDone ? "Hecho" : "Marcar hecho"}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </GlassCard>
      ) : (
        /* ——— MODO GUIADO PASO A PASO (1 → 5) ——— */
        <div className="space-y-3">
          {/* 5-step visual selector bar */}
          <div className="grid grid-cols-5 gap-1.5">
            {MORNING_PILLAR_KEYS.map((key) => {
              const meta = PILLAR_META[key];
              const isDone = effectiveStatus(key) === "done";
              const isCurrent = key === activeKey;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveKey(key)}
                  className={`flex flex-col items-center justify-center py-2 px-1 rounded-xl border text-center transition ${
                    isCurrent
                      ? "border-primary-bright bg-primary/22 text-ink shadow-sm"
                      : isDone
                        ? "border-primary/45 bg-primary/12 text-ink"
                        : "border-line bg-surface-raised text-muted hover:text-ink"
                  }`}
                >
                  <span className="flex items-center gap-1 text-xs font-semibold">
                    {isDone ? (
                      <Check size={12} className="text-primary-bright" />
                    ) : (
                      <span>{meta.step}</span>
                    )}
                  </span>
                  <span className="text-[10px] leading-tight mt-0.5 truncate max-w-full">
                    {meta.short}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Focused Active Pillar Card */}
          <GlassCard className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[11px] uppercase tracking-wider text-primary-bright font-semibold">
                    Paso {activeMeta.step} de 5 ·{" "}
                    {isMin ? activeMeta.durationMin : activeMeta.durationFull}
                  </span>
                  {effectiveStatus(activeKey) === "done" && (
                    <span className="tag tag--ok !text-[10px]">Registrado ✓</span>
                  )}
                  {renderPartnerBadge(activeKey)}
                </div>
                <h3 className="text-lg font-semibold text-ink mt-0.5">
                  {activeMeta.title}
                </h3>
                <p className="text-xs text-muted mt-0.5">
                  {isMin ? activeMeta.subtitleMin : activeMeta.subtitleFull}
                </p>
              </div>
            </div>

            {/* PILAR 1 FORM */}
            {activeKey === "pilar_despertar" && (
              <div className="space-y-3">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-ink">
                    1. ¿Cómo quiero sentirme hoy?
                  </span>
                  <input
                    className="input-field !py-2.5 text-sm"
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
                        className="input-field !py-2.5 text-sm"
                        placeholder="Ej. Presente con mi familia, firme en mis hábitos y calmado bajo presión…"
                        value={current.p1_person_type}
                        onChange={(e) => patchEntry({ p1_person_type: e.target.value })}
                      />
                    </label>
                  </>
                )}
              </div>
            )}

            {/* PILAR 2 FORM */}
            {activeKey === "pilar_gratitud" && (
              <div className="space-y-2.5">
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
                            className="input-field !py-2.5 text-sm"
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

            {/* PILAR 3 FORM + TIMER */}
            {activeKey === "pilar_visualizacion" && (
              <div className="space-y-3">
                <div className="rounded-xl border border-primary/35 bg-primary/10 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-xs text-primary-bright font-medium flex items-center gap-1.5">
                      <Eye size={13} /> Temporizador guiado multisensorial
                    </p>
                    <p className="text-3xl font-mono font-semibold text-ink mt-0.5 tabular-nums">
                      {formatTimer(secondsLeft)}
                    </p>
                    <p className="text-[11px] text-muted mt-0.5">
                      ¿Qué <strong>ves</strong>? ¿Qué <strong>escuchas</strong>? ¿Qué <strong>emoción sientes</strong>?
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setTimerRunning((v) => !v)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-primary/25 text-ink border border-primary/50 hover:bg-primary/35 transition"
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
                      Tu Carta del «Yo futuro»
                    </p>
                    <p className="text-xs text-muted italic leading-relaxed">
                      «{futureLetterExcerpt}»
                    </p>
                  </div>
                )}

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-ink">
                    Escena visualizada hoy (opcional)
                  </span>
                  <textarea
                    rows={2}
                    className="input-field text-sm"
                    placeholder="Ej. Me veo en calma, hablando con confianza y sintiendo satisfacción al terminar mi día…"
                    value={current.p3_scene}
                    onChange={(e) => patchEntry({ p3_scene: e.target.value })}
                  />
                </label>
              </div>
            )}

            {/* PILAR 4 FORM */}
            {activeKey === "pilar_accion" && (
              <div className="space-y-2.5">
                <p className="text-[11px] text-subtle flex items-center gap-1.5">
                  <Target size={12} className="text-primary-bright shrink-0" />
                  Sé específico y pon hora exacta (ej. «Caminar 30 min en el parque a las 07:00»).
                </p>

                {current.p4_actions.slice(0, isMin ? 1 : 3).map((act, idx) => (
                  <div
                    key={act.id}
                    className={`rounded-xl border p-2.5 space-y-2 ${
                      act.completed
                        ? "border-primary/45 bg-primary/12"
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

                      <div className="flex items-center gap-1.5 flex-wrap">
                        {act.action.trim() && /^\d{2}:\d{2}$/.test(act.time.trim()) && (
                          <button
                            type="button"
                            disabled={calendarSyncedIds[act.id] === "busy"}
                            onClick={() => void handleSendActionToCalendar(act)}
                            title="Agendar en Calendario con recordatorio Push a esta hora"
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium border transition ${
                              calendarSyncedIds[act.id] === "ok"
                                ? "border-primary/50 bg-primary/14 text-primary-bright"
                                : "border-line text-muted hover:border-primary/50 hover:text-ink"
                            }`}
                          >
                            <CalendarPlus size={11} />
                            {calendarSyncedIds[act.id] === "busy"
                              ? "Enviando…"
                              : calendarSyncedIds[act.id] === "ok"
                                ? "En Calendario ✓"
                                : "Recordar (Push)"}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => updateAction(idx, { completed: !act.completed })}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium border transition ${
                            act.completed
                              ? "border-primary-bright bg-primary/22 text-ink"
                              : "border-line text-muted hover:text-ink"
                          }`}
                        >
                          <Check size={11} />
                          {act.completed ? "Ejecutada" : "Marcar hecha"}
                        </button>
                      </div>
                    </div>

                    <input
                      className="input-field !py-2 text-sm"
                      placeholder={
                        idx === 0
                          ? "Ej. Caminar 30 min en el parque antes del desayuno"
                          : idx === 1
                            ? "Ej. Dedicar 1 hora enfocada a aprender o crear sin distracciones"
                            : "Ej. Cenar con mi familia sin teléfonos y preguntar lo mejor del día"
                      }
                      value={act.action}
                      onChange={(e) => updateAction(idx, { action: e.target.value })}
                    />
                  </div>
                ))}
              </div>
            )}

            {/* PILAR 5 FORM */}
            {activeKey === "pilar_identidad" && (
              <div className="space-y-3">
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-ink">Completa tu declaración:</span>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-primary-bright shrink-0">
                      Hoy elijo ser
                    </span>
                    <input
                      className="input-field !py-2.5 text-sm flex-1"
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

                {futureLetterExcerpt && (
                  <div className="rounded-xl border border-line bg-surface-raised p-2.5 space-y-1">
                    <p className="text-[10px] uppercase tracking-wider text-primary-bright font-semibold">
                      Recuerda tu «Yo futuro»
                    </p>
                    <p className="text-xs text-muted italic leading-relaxed">
                      «{futureLetterExcerpt}»
                    </p>
                  </div>
                )}

                {current.p5_declaration.trim() && (
                  <div className="rounded-xl border border-primary/40 bg-primary/12 p-3 text-sm text-ink font-medium flex items-center gap-2">
                    <Volume2 size={15} className="text-primary-bright shrink-0" />
                    <span>«Hoy elijo ser {current.p5_declaration.trim()}»</span>
                  </div>
                )}
              </div>
            )}

            {/* Explicit, unmistakable Save / Next footer on every step */}
            <div className="pt-3 border-t border-line flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-center gap-2">
                {prevKey && (
                  <SecondaryButton
                    onClick={() => setActiveKey(prevKey)}
                    className="!py-2 !px-3 text-xs inline-flex items-center gap-1"
                  >
                    <ArrowLeft size={13} />
                    Anterior
                  </SecondaryButton>
                )}
                {effectiveStatus(activeKey) === "done" ? (
                  <button
                    type="button"
                    onClick={() => onSetPillarStatus(activeKey, "pending")}
                    className="text-xs text-subtle hover:text-ink underline px-1"
                  >
                    Desmarcar
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleSaveAndAdvance(activeKey, true)}
                    className="text-xs text-muted hover:text-ink underline px-1"
                  >
                    Ya lo hice en papel ✓
                  </button>
                )}
              </div>

              <PrimaryButton
                onClick={() => handleSaveAndAdvance(activeKey, true)}
                className="w-full sm:w-auto !py-2.5 !px-5 text-sm inline-flex items-center justify-center gap-2"
              >
                {nextKey ? (
                  <>
                    <span>Guardar y seguir al Pilar {PILLAR_META[nextKey].step}</span>
                    <ArrowRight size={15} />
                  </>
                ) : (
                  <>
                    <Check size={15} />
                    <span>Completar Ritual de hoy</span>
                  </>
                )}
              </PrimaryButton>
            </div>
          </GlassCard>
        </div>
      )}
    </div>
  );
}
