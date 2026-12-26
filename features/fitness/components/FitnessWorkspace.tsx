"use client";

import { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BarChart3,
  Bike,
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Dumbbell,
  Flag,
  Flame,
  Footprints,
  GitBranch,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Scale,
  Settings,
  Trash2,
  Trophy,
  Wind,
} from "lucide-react";
import { useData } from "@/lib/data-context";
import { defaultFitnessProfile, normalizeFitnessProfile } from "@/lib/storage";
import { todayISO, weekDates, weekStartISO } from "@/lib/plan-calendar";
import { DAY_LABELS } from "@/lib/seeds/content";
import type {
  CalisthenicsFocus,
  ExerciseDiscipline,
  ExerciseLog,
  MtbRideType,
  MtbTerrain,
  WeightUnit,
} from "@/lib/types";
import { GlassCard, PrimaryButton, SecondaryButton } from "@/components/ui/Glass";
import { SaveBanner } from "@/components/ui/Archive";
import { useUndoToast } from "@/components/ui/UndoToast";
import { usePersist } from "@/lib/use-persist";
import {
  resolveRoutineForProfile,
  ROUTINE_BY_ID,
  ROUTINE_TEMPLATES,
} from "../data/catalog";
import { inferDiscipline, recommendTodaySession } from "../engine/recommendation";
import { computeFitnessAnalytics } from "../engine/analytics";
import {
  computeBodyMetricsSummary,
  formatWeight,
} from "../engine/body-metrics";
import {
  evaluateRaceReadiness,
  pickPrimaryActiveRace,
  type CalendarRaceCandidate,
} from "../engine/race-readiness";
import { useFitnessCalendarSync } from "../hooks/use-fitness-calendar-sync";
import { KineticExerciseFigure } from "./KineticExerciseFigure";
import { MUSCLE_LABELS, MuscleMapSvg } from "./MuscleMapSvg";
import {
  BodyBalanceChart,
  ConsistencyHeatmap,
  DISCIPLINE_META,
  MtbTelemetryCard,
  RaceReadinessCard,
  WeeklyVolumeLoadChart,
  WeightTrendChart,
} from "./FitnessCharts";
import { GuidedWorkoutSheet, type GuidedWorkoutCompletion } from "./GuidedWorkoutSheet";
import { PlanSettingsSheet, type RaceFormPayload } from "./PlanSettingsSheet";
import {
  QuickActivitySheet,
  QuickMtbSheet,
  QuickWeightSheet,
} from "./QuickLogSheets";
import { SkillTreeSheet } from "./SkillTreeSheet";

type MainTab = "hoy" | "rutina" | "progreso";
type ProgressSubTab = "resumen" | "mtb" | "peso" | "historial";

const MTB_RIDE_LABELS: Record<MtbRideType, string> = {
  zone2: "Base Zona 2",
  trail: "Sendero",
  intervals: "Intervalos",
  long_ride: "Fondo largo",
  tech: "Técnico",
};

const CAL_FOCUS_LABELS: Record<CalisthenicsFocus, string> = {
  push: "Empuje",
  pull: "Tirón",
  legs_core: "Pierna + Core",
  full_body: "Full Body",
  mobility: "Post-MTB",
};

function disciplineIcon(d: ExerciseDiscipline, size = 16) {
  switch (d) {
    case "mtb":
      return <Bike size={size} aria-hidden="true" />;
    case "calisthenics":
      return <Dumbbell size={size} aria-hidden="true" />;
    case "mobility":
      return <Wind size={size} aria-hidden="true" />;
    case "walk":
      return <Footprints size={size} aria-hidden="true" />;
    default:
      return <Activity size={size} aria-hidden="true" />;
  }
}

export function FitnessWorkspace() {
  const {
    data,
    user,
    addExercise,
    updateExercise,
    deleteExercise,
    updateFitnessProfile,
    updateExerciseProgression,
    addBodyMetric,
    deleteBodyMetric,
    upsertRaceGoal,
    deleteRaceGoal,
  } = useData();
  const { persist, msg, busy } = usePersist();
  const { showToast } = useUndoToast();

  const today = todayISO();
  const weekStart = weekStartISO();
  const weekDays = useMemo(() => weekDates(weekStart), [weekStart]);

  const logs = useMemo(
    () => (Array.isArray(data.exercise_logs) ? data.exercise_logs : []),
    [data.exercise_logs]
  );
  const bodyMetrics = useMemo(
    () => (Array.isArray(data.body_metrics) ? data.body_metrics : []),
    [data.body_metrics]
  );
  const raceGoals = useMemo(
    () => (Array.isArray(data.fitness_race_goals) ? data.fitness_race_goals : []),
    [data.fitness_race_goals]
  );
  const profile = useMemo(
    () => normalizeFitnessProfile(data.fitness_profile ?? defaultFitnessProfile()),
    [data.fitness_profile]
  );
  const weightUnit: WeightUnit = profile.weight_unit ?? "lb";

  const activeRace = useMemo(
    () => pickPrimaryActiveRace(raceGoals, today),
    [raceGoals, today]
  );
  const raceAssessment = useMemo(
    () => (activeRace ? evaluateRaceReadiness(activeRace, logs, today) : null),
    [activeRace, logs, today]
  );
  const recommendation = useMemo(
    () => recommendTodaySession(logs, profile, today, activeRace),
    [logs, profile, today, activeRace]
  );
  const analytics = useMemo(() => computeFitnessAnalytics(logs, today), [logs, today]);
  const bodySummary = useMemo(
    () => computeBodyMetricsSummary(bodyMetrics, logs, profile, today),
    [bodyMetrics, logs, profile, today]
  );

  const { candidates: calendarRaceCandidates, syncingCalendar, syncRaceToCalendar } =
    useFitnessCalendarSync(raceGoals, today, Boolean(user));

  // Primary navigation (3 simple tabs)
  const [tab, setTab] = useState<MainTab>("hoy");
  const [progressSub, setProgressSub] = useState<ProgressSubTab>("resumen");
  const [selectedRoutineId, setSelectedRoutineId] = useState<string | null>(null);
  const [expandedExSlots, setExpandedExSlots] = useState<Record<number, boolean>>({});

  // Focused native SlideSheets
  const [settingsSheet, setSettingsSheet] = useState<{
    open: boolean;
    section: "plan" | "race";
    candidate: CalendarRaceCandidate | null;
  }>({ open: false, section: "plan", candidate: null });
  const [mtbSheetOpen, setMtbSheetOpen] = useState(false);
  const [weightSheetOpen, setWeightSheetOpen] = useState(false);
  const [activitySheetOpen, setActivitySheetOpen] = useState(false);
  const [skillTreeOpen, setSkillTreeOpen] = useState(false);
  const [activeGuidedId, setActiveGuidedId] = useState<string | null>(null);

  // History filter & inline edit
  const [historyFilter, setHistoryFilter] = useState<"all" | ExerciseDiscipline>("all");
  const [editingLogId, setEditingLogId] = useState<string | null>(null);
  const [editMinutes, setEditMinutes] = useState("");
  const [editRpe, setEditRpe] = useState(6);
  const [editDistKm, setEditDistKm] = useState("");
  const [editElevM, setEditElevM] = useState("");
  const [editNotes, setEditNotes] = useState("");

  const activeRoutineTemplate = useMemo(() => {
    if (selectedRoutineId && ROUTINE_BY_ID[selectedRoutineId]) {
      return ROUTINE_BY_ID[selectedRoutineId];
    }
    return recommendation.routine.template;
  }, [selectedRoutineId, recommendation.routine.template]);

  const activeResolvedRoutine = useMemo(
    () => resolveRoutineForProfile(activeRoutineTemplate, profile),
    [activeRoutineTemplate, profile]
  );

  const guidedTemplate = activeGuidedId
    ? ROUTINE_BY_ID[activeGuidedId] ?? activeRoutineTemplate
    : null;

  const sortedHistory = useMemo(
    () => [...logs].sort((a, b) => b.date.localeCompare(a.date)),
    [logs]
  );

  const filteredHistory = useMemo(() => {
    if (historyFilter === "all") return sortedHistory;
    return sortedHistory.filter((l) => inferDiscipline(l) === historyFilter);
  }, [sortedHistory, historyFilter]);

  const lastMtbRide = useMemo(
    () => sortedHistory.find((l) => inferDiscipline(l) === "mtb"),
    [sortedHistory]
  );

  const recentWeighIns = useMemo(
    () => [...bodyMetrics].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8),
    [bodyMetrics]
  );

  const handleRotateRoutine = () => {
    setSelectedRoutineId(null);
    updateFitnessProfile({ rotation_offset: (profile.rotation_offset ?? 0) + 1 });
  };

  const handleSaveMtb = (payload: {
    minutes: number;
    distanceKm: number;
    elevationM: number;
    rpe: number;
    rideType: MtbRideType;
    terrain: MtbTerrain;
    notes: string;
  }) => {
    void persist(
      () => {
        addExercise({
          date: today,
          minutes: payload.minutes,
          circuit_done: false,
          walk_only: false,
          rpe: payload.rpe,
          notes: payload.notes,
          discipline: "mtb",
          session_title: `MTB · ${MTB_RIDE_LABELS[payload.rideType]}`,
          routine_id: null,
          details: {
            mtb: {
              distance_km: payload.distanceKm,
              elevation_m: payload.elevationM,
              ride_type: payload.rideType,
              terrain: payload.terrain,
            },
          },
        });
      },
      `Rodada MTB guardada (${payload.distanceKm} km · +${payload.elevationM} m).`
    );
  };

  const handleSaveWeight = (weightKg: number, notes: string) => {
    void persist(
      () => {
        addBodyMetric({
          date: today,
          weight_kg: weightKg,
          notes,
        });
      },
      `Peso guardado: ${formatWeight(weightKg, weightUnit)}.`
    );
  };

  const handleSaveOtherActivity = (payload: {
    discipline: ExerciseDiscipline;
    focus?: CalisthenicsFocus;
    minutes: number;
    rpe: number;
    notes: string;
  }) => {
    const isCal = payload.discipline === "calisthenics";
    const isMob = payload.discipline === "mobility";
    const isWalk = payload.discipline === "walk";
    const title = isCal
      ? `Calistenia · ${CAL_FOCUS_LABELS[payload.focus ?? "full_body"]}`
      : isMob
        ? "Movilidad Post-MTB"
        : "Caminata activa";

    void persist(
      () => {
        addExercise({
          date: today,
          minutes: payload.minutes,
          circuit_done: isCal,
          walk_only: isWalk,
          rpe: payload.rpe,
          notes: payload.notes,
          discipline: payload.discipline,
          session_title: title,
          routine_id: null,
          details:
            isCal || isMob
              ? {
                  calisthenics: {
                    focus: isMob ? "mobility" : (payload.focus ?? "full_body"),
                    sets: [],
                    total_sets: 0,
                    total_reps: 0,
                    total_hold_seconds: 0,
                  },
                }
              : null,
        });
      },
      `${title} (${payload.minutes} min) guardada.`
    );
  };

  const handleGuidedComplete = (result: GuidedWorkoutCompletion) => {
    const totalSets = result.sets.reduce((acc, s) => acc + s.sets_done, 0);
    const totalReps = result.sets.reduce(
      (acc, s) => acc + s.sets_done * (s.reps_per_set ?? 0),
      0
    );
    const totalHoldSec = result.sets.reduce(
      (acc, s) => acc + s.sets_done * (s.hold_seconds ?? 0),
      0
    );
    const disc: ExerciseDiscipline =
      result.focus === "mobility" ? "mobility" : "calisthenics";

    void persist(
      () => {
        addExercise({
          date: today,
          minutes: result.minutes,
          circuit_done: disc === "calisthenics",
          walk_only: false,
          rpe: result.rpe,
          notes: result.notes,
          discipline: disc,
          session_title: result.routineName,
          routine_id: result.routineId,
          details: {
            calisthenics: {
              focus: result.focus,
              sets: result.sets,
              total_sets: totalSets,
              total_reps: totalReps,
              total_hold_seconds: totalHoldSec,
            },
          },
        });
        for (const s of result.sets) {
          updateExerciseProgression(s.chain_id, {
            best_reps: s.reps_per_set,
            best_hold_sec: s.hold_seconds,
          });
        }
        if (profile.rotation_offset !== 0) {
          updateFitnessProfile({ rotation_offset: 0 });
        }
      },
      `¡Sesión «${result.routineName}» guardada!`
    );
    setActiveGuidedId(null);
  };

  const handleSaveRaceGoal = async (payload: RaceFormPayload) => {
    const saved = upsertRaceGoal({
      id: payload.id,
      title: payload.title,
      race_date: payload.race_date,
      target_distance_km: payload.target_distance_km,
      target_elevation_m: payload.target_elevation_m,
      location: payload.location,
      notes: payload.notes,
      calendar_event_id: payload.calendar_event_id,
      status: "active",
    });

    const calId = await syncRaceToCalendar(saved);
    if (calId && calId !== saved.calendar_event_id) {
      upsertRaceGoal({ ...saved, calendar_event_id: calId });
    }
  };

  const startEditHistoryItem = (e: ExerciseLog) => {
    setEditingLogId(e.id);
    setEditMinutes(String(e.minutes));
    setEditRpe(e.rpe || 6);
    setEditDistKm(e.details?.mtb ? String(e.details.mtb.distance_km) : "");
    setEditElevM(e.details?.mtb ? String(e.details.mtb.elevation_m) : "");
    setEditNotes(e.notes || "");
  };

  const saveEditHistoryItem = (e: ExerciseLog) => {
    const nextMin = Math.max(1, Number(editMinutes) || e.minutes);
    const nextDetails = e.details?.mtb
      ? {
          ...e.details,
          mtb: {
            ...e.details.mtb,
            distance_km: Math.max(0, Number(editDistKm) || 0),
            elevation_m: Math.max(0, Math.round(Number(editElevM) || 0)),
          },
        }
      : e.details;
    updateExercise(e.id, {
      minutes: nextMin,
      rpe: editRpe,
      notes: editNotes.trim(),
      details: nextDetails,
    });
    setEditingLogId(null);
  };

  return (
    <div className="space-y-4">
      {/* Minimal 1-row Mobile-First Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-ink">
            Cuerpo
          </h1>
          <p className="text-xs sm:text-sm text-muted truncate">
            Calistenia y MTB · {analytics.thisWeekSessions} de {profile.weekly_goal_sessions} días esta semana
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            setSettingsSheet({ open: true, section: "plan", candidate: null })
          }
          aria-label="Ajustar mi plan, equipo y competencia"
          className="inline-flex h-11 w-11 items-center justify-center rounded-2xl border border-line bg-surface-raised text-muted hover:text-ink hover:border-primary-bright transition shrink-0"
        >
          <Settings size={19} aria-hidden="true" />
        </button>
      </div>

      {/* Clean 3-Tab Segmented Navigation in 1 Single Row */}
      <div
        role="tablist"
        aria-label="Vistas de Cuerpo"
        className="grid grid-cols-3 gap-1.5 rounded-2xl border border-line bg-surface-1/85 p-1.5"
      >
        {(
          [
            { id: "hoy", label: "Hoy", icon: Flame },
            { id: "rutina", label: "Rutina", icon: Dumbbell },
            { id: "progreso", label: "Progreso", icon: BarChart3 },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(t.id)}
              className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-2 text-sm font-semibold transition ${
                active
                  ? "bg-primary text-on-primary shadow-sm"
                  : "text-muted hover:text-ink hover:bg-surface-soft/70"
              }`}
            >
              <Icon size={15} aria-hidden="true" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      <SaveBanner msg={msg} busy={busy} />

      {/* ═══════════════════ TAB 1: HOY (1 pantalla = 1 decisión) ═══════════════════ */}
      {tab === "hoy" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-7 space-y-4">
            {/* Compact Race Pill (only when active) */}
            {raceAssessment && (
              <button
                type="button"
                onClick={() => {
                  setTab("progreso");
                  setProgressSub("mtb");
                }}
                className="w-full rounded-2xl border border-info-line bg-info-soft px-4 py-3 text-left flex items-center justify-between gap-3 transition hover:brightness-105"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="text-xs font-semibold text-info inline-flex items-center gap-1.5">
                    <Flag size={13} aria-hidden="true" />
                    {raceAssessment.daysRemaining === 0
                      ? "¡Hoy es la competencia!"
                      : `Faltan ${raceAssessment.daysRemaining} días · ${raceAssessment.phaseMeta.shortLabel}`}
                  </p>
                  <p className="text-sm font-semibold text-ink truncate">
                    {raceAssessment.goal.title} ({raceAssessment.goal.target_distance_km} km · +
                    {raceAssessment.goal.target_elevation_m} m)
                  </p>
                </div>
                <ChevronRight size={18} className="text-info shrink-0" aria-hidden="true" />
              </button>
            )}

            {/* Calendar Race Candidate Banner (only if no active race) */}
            {!activeRace && calendarRaceCandidates.length > 0 && (
              <div className="rounded-2xl border border-info-line bg-info-soft p-3.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-info inline-flex items-center gap-1">
                    <CalendarPlus size={13} aria-hidden="true" /> En tu calendario
                  </p>
                  <p className="text-sm font-semibold text-ink truncate">
                    {calendarRaceCandidates[0].title}
                  </p>
                </div>
                <PrimaryButton
                  onClick={() =>
                    setSettingsSheet({
                      open: true,
                      section: "race",
                      candidate: calendarRaceCandidates[0],
                    })
                  }
                  className="min-h-10 px-3.5 text-xs shrink-0"
                >
                  Vincular
                </PrimaryButton>
              </div>
            )}

            {/* SINGLE CLEAR HERO CARD — Above the Fold on 390×844 */}
            <GlassCard className="space-y-4">
              <div className="space-y-1">
                <p className="text-xs font-semibold uppercase tracking-wider text-primary-bright">
                  Tu plan de hoy · ~{recommendation.routine.template.estimatedMinutes} min
                </p>
                <h2 className="text-2xl font-semibold text-ink leading-tight">
                  {recommendation.routine.template.name}
                </h2>
                <p className="text-sm text-muted">
                  {recommendation.reason}
                </p>
              </div>

              {recommendation.mtbFatigue.active && (
                <div className="flex items-start gap-2 rounded-xl border border-warning-line bg-warning-soft px-3 py-2.5 text-xs text-ink">
                  <AlertTriangle size={15} className="text-warning shrink-0 mt-0.5" aria-hidden="true" />
                  <span>Piernas en recuperación tras MTB reciente: hoy cuidamos rodillas.</span>
                </div>
              )}

              {/* Clean 4-row Exercise Preview (zero 10px noise) */}
              <ul className="divide-y divide-line rounded-2xl border border-line bg-sunken px-3.5">
                {recommendation.routine.exercises.map((slot) => (
                  <li
                    key={slot.slotIndex}
                    className="flex items-center justify-between gap-3 py-2.5"
                  >
                    <span className="text-sm font-medium text-ink truncate">
                      {slot.effectiveName}
                    </span>
                    <span className="text-sm font-mono font-semibold text-primary-bright shrink-0">
                      {slot.exercise.targetSets}×
                      {slot.exercise.trackingMode === "hold"
                        ? `${slot.exercise.targetHoldSec}s`
                        : slot.exercise.targetReps}
                    </span>
                  </li>
                ))}
              </ul>

              {/* One giant primary CTA + 2 clean secondary actions */}
              <div className="space-y-2.5 pt-0.5">
                <PrimaryButton
                  onClick={() => setActiveGuidedId(recommendation.routine.template.id)}
                  className="w-full min-h-12 text-base"
                >
                  <Play size={18} /> Empezar rutina
                </PrimaryButton>
                <div className="grid grid-cols-2 gap-2">
                  <SecondaryButton
                    onClick={handleRotateRoutine}
                    className="w-full min-h-11 text-sm"
                  >
                    <RefreshCw size={15} /> Cambiar rutina
                  </SecondaryButton>
                  <SecondaryButton
                    onClick={() => {
                      setSelectedRoutineId(recommendation.routine.template.id);
                      setTab("rutina");
                    }}
                    className="w-full min-h-11 text-sm"
                  >
                    Ver figuras <ChevronRight size={15} />
                  </SecondaryButton>
                </div>
              </div>
            </GlassCard>

            {/* Level-Up Celebration Banner (only when ready) */}
            {recommendation.readyToLevelUp.length > 0 && (
              <GlassCard className="space-y-2.5 border-success-line">
                <p className="text-sm font-semibold text-ink inline-flex items-center gap-2">
                  <Trophy size={16} className="text-primary-bright" aria-hidden="true" />
                  ¡Listo para subir de nivel!
                </p>
                {recommendation.readyToLevelUp.map((sig) => (
                  <div
                    key={sig.chainId}
                    className="flex items-center justify-between gap-2 rounded-xl border border-line bg-sunken px-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-ink truncate">
                        {sig.nextName}
                      </p>
                      <p className="text-xs text-muted truncate">{sig.reason}</p>
                    </div>
                    <PrimaryButton
                      onClick={() =>
                        updateExerciseProgression(sig.chainId, { level: sig.nextLevel })
                      }
                      className="min-h-10 px-3 text-xs shrink-0"
                    >
                      Subir
                    </PrimaryButton>
                  </div>
                ))}
              </GlassCard>
            )}
          </div>

          {/* Right column on desktop / directly underneath hero on mobile */}
          <div className="lg:col-span-5 space-y-4">
            {/* 2 Big Quick-Action Cards: Registrar MTB & Registrar Peso */}
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setMtbSheetOpen(true)}
                className="glass-card flex flex-col items-start gap-2 p-4 text-left hover:border-info transition active:scale-[0.98]"
              >
                <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-info-soft text-info border border-info-line">
                  <Bike size={22} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-base font-semibold text-ink">Registrar MTB</p>
                  <p className="text-xs text-muted">km, +m y tiempo</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setWeightSheetOpen(true)}
                className="glass-card flex flex-col items-start gap-2 p-4 text-left hover:border-primary-bright transition active:scale-[0.98]"
              >
                <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-success-soft text-primary-bright border border-success-line">
                  <Scale size={22} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-base font-semibold text-ink">Pesarme</p>
                  <p className="text-xs text-muted font-mono">
                    {bodySummary.currentWeightKg !== null
                      ? formatWeight(bodySummary.currentWeightKg, weightUnit)
                      : `Registrar (${weightUnit})`}
                  </p>
                </div>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setActivitySheetOpen(true)}
              className="w-full min-h-11 rounded-2xl border border-dashed border-line bg-surface-soft/35 px-4 text-sm font-medium text-muted hover:text-ink hover:border-line-strong transition inline-flex items-center justify-center gap-2"
            >
              <Plus size={16} aria-hidden="true" />
              Registrar movilidad, caminata o calistenia libre
            </button>

            {/* Clean, Breathable Weekly Rhythm Strip */}
            <GlassCard className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-ink">
                  Semana: {analytics.thisWeekSessions}/{profile.weekly_goal_sessions} días
                </h3>
                <span className="text-xs font-semibold text-primary-bright">
                  Racha {analytics.currentStreakWeeks} sem
                </span>
              </div>

              <div className="grid grid-cols-7 gap-1.5">
                {weekDays.map((d, idx) => {
                  const dayLogs = logs.filter((e) => e.date === d);
                  const mainDisc = dayLogs[0] ? inferDiscipline(dayLogs[0]) : null;
                  const isToday = d === today;
                  return (
                    <div
                      key={d}
                      className={`flex flex-col items-center justify-center gap-1 rounded-xl border py-2.5 ${
                        mainDisc
                          ? "border-success-line bg-success-soft text-primary-bright"
                          : isToday
                            ? "border-primary-bright/60 bg-surface-soft/50 text-ink"
                            : "border-line bg-sunken text-subtle"
                      }`}
                    >
                      <span className="text-xs font-semibold">{DAY_LABELS[idx]}</span>
                      <span className="h-5 flex items-center justify-center">
                        {mainDisc ? disciplineIcon(mainDisc, 15) : "·"}
                      </span>
                    </div>
                  );
                })}
              </div>
            </GlassCard>
          </div>
        </div>
      )}

      {/* ═══════════════════ TAB 2: RUTINA (Visual y sin saturar) ═══════════════════ */}
      {tab === "rutina" && (
        <div className="space-y-4">
          {/* Clean Horizontal Routine Block Picker */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 calendar-no-scrollbar">
            {ROUTINE_TEMPLATES.map((tpl) => {
              const active = activeRoutineTemplate.id === tpl.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => setSelectedRoutineId(tpl.id)}
                  className={`min-h-11 shrink-0 rounded-full border px-4 text-sm font-semibold transition ${
                    active
                      ? "border-primary bg-primary text-on-primary"
                      : "border-line bg-surface-raised text-muted hover:text-ink"
                  }`}
                >
                  {tpl.shortLabel}
                </button>
              );
            })}
          </div>

          {/* Concise Active Routine Banner */}
          <GlassCard className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <h2 className="text-lg font-semibold text-ink">{activeRoutineTemplate.name}</h2>
              <p className="text-sm text-muted">{activeRoutineTemplate.description}</p>
            </div>
            <PrimaryButton
              onClick={() => setActiveGuidedId(activeRoutineTemplate.id)}
              className="w-full sm:w-auto min-h-12 shrink-0 text-sm"
            >
              <Play size={16} /> Empezar este bloque
            </PrimaryButton>
          </GlassCard>

          {/* Clean Exercise Cards (1-col mobile, 2-col desktop) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {activeResolvedRoutine.exercises.map((slot) => {
              const ex = slot.exercise;
              const expanded = Boolean(expandedExSlots[slot.slotIndex]);
              return (
                <GlassCard key={slot.slotIndex} className="space-y-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-base font-semibold text-ink">
                        {slot.slotIndex + 1}. {slot.effectiveName}
                      </h3>
                      <p className="text-sm text-primary-bright font-mono font-medium mt-0.5">
                        {ex.targetSets} series ×{" "}
                        {ex.trackingMode === "hold"
                          ? `${ex.targetHoldSec}s`
                          : `${ex.targetReps} reps`}{" "}
                        · {ex.restSec}s descanso
                      </p>
                    </div>
                    <span className="rounded-full border border-line bg-sunken px-2.5 py-1 text-xs font-mono font-semibold text-muted shrink-0">
                      Nivel {slot.level}/5
                    </span>
                  </div>

                  {/* Protagonist Anatomical SVG Figure */}
                  <KineticExerciseFigure
                    figureKey={slot.effectiveFigureKey}
                    phaseLabels={ex.phaseLabels}
                    tempo={ex.tempo}
                    title={slot.effectiveName}
                  />

                  {slot.usingFallback && slot.fallbackNote && (
                    <p className="rounded-xl border border-info-line bg-info-soft px-3 py-2 text-xs text-ink">
                      {slot.fallbackNote}
                    </p>
                  )}

                  {/* Big thumb-friendly Difficulty Buttons */}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={slot.level <= 1}
                      onClick={() =>
                        updateExerciseProgression(slot.chainId, { level: slot.level - 1 })
                      }
                      className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-line bg-sunken text-sm font-medium text-ink disabled:opacity-35 hover:border-primary-bright transition"
                    >
                      <ArrowDown size={15} /> Más fácil
                    </button>
                    <button
                      type="button"
                      disabled={slot.level >= 5}
                      onClick={() =>
                        updateExerciseProgression(slot.chainId, { level: slot.level + 1 })
                      }
                      className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-line bg-sunken text-sm font-medium text-ink disabled:opacity-35 hover:border-primary-bright transition"
                    >
                      <ArrowUp size={15} /> Más difícil
                    </button>
                  </div>

                  {/* Clean Collapsible Technique & Muscle Details */}
                  <div className="border-t border-line pt-2.5">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedExSlots((prev) => ({
                          ...prev,
                          [slot.slotIndex]: !prev[slot.slotIndex],
                        }))
                      }
                      className="w-full min-h-10 flex items-center justify-between text-sm font-medium text-muted hover:text-ink"
                    >
                      <span>Ver técnica, músculos y beneficio MTB</span>
                      {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                    </button>

                    {expanded && (
                      <div className="space-y-3 pt-2.5">
                        <ul className="space-y-1.5 text-sm text-muted list-disc pl-5">
                          {slot.effectiveCues.map((c) => (
                            <li key={c}>{c}</li>
                          ))}
                        </ul>
                        <p className="text-xs text-warning">
                          Evita: {ex.commonMistake}
                        </p>
                        <p className="text-xs text-info">
                          Transferencia MTB: {ex.mtbBenefit}
                        </p>
                        <div className="rounded-xl border border-line bg-sunken p-2.5">
                          <MuscleMapSvg
                            primary={ex.primaryMuscles}
                            secondary={ex.secondaryMuscles}
                            compact
                            showLegend
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </GlassCard>
              );
            })}
          </div>

          {/* Secondary Action: Explore Full Skill Tree in SlideSheet */}
          <button
            type="button"
            onClick={() => setSkillTreeOpen(true)}
            className="w-full min-h-12 rounded-2xl border border-line bg-surface-raised px-4 text-sm font-semibold text-ink hover:border-primary-bright transition inline-flex items-center justify-center gap-2"
          >
            <GitBranch size={16} className="text-primary-bright" aria-hidden="true" />
            Explorar árbol de 30 niveles (Skill Tree)
          </button>
        </div>
      )}

      {/* ═══════════════════ TAB 3: PROGRESO (1 foco legible a la vez) ═══════════════════ */}
      {tab === "progreso" && (
        <div className="space-y-4">
          {/* Clean Sub-Filter Pills */}
          <div className="grid grid-cols-4 gap-1.5 rounded-2xl border border-line bg-sunken p-1">
            {(
              [
                { id: "resumen", label: "Resumen" },
                { id: "mtb", label: "MTB" },
                { id: "peso", label: "Peso" },
                { id: "historial", label: "Historial" },
              ] as const
            ).map((st) => {
              const active = progressSub === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setProgressSub(st.id)}
                  className={`min-h-10 rounded-xl px-1 text-xs sm:text-sm font-semibold transition ${
                    active
                      ? "bg-primary text-on-primary"
                      : "text-muted hover:text-ink"
                  }`}
                >
                  {st.label}
                </button>
              );
            })}
          </div>

          {/* SUB-TAB 1: RESUMEN */}
          {progressSub === "resumen" && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <GlassCard className="space-y-1">
                  <p className="text-xs text-muted">Sesiones (30 días)</p>
                  <p className="text-3xl font-bold font-mono text-ink">
                    {analytics.totalSessions30d}
                  </p>
                </GlassCard>
                <GlassCard className="space-y-1">
                  <p className="text-xs text-muted">Racha activa</p>
                  <p className="text-3xl font-bold font-mono text-primary-bright">
                    {analytics.currentStreakWeeks}
                    <span className="text-sm font-normal text-muted ml-1">sem</span>
                  </p>
                </GlassCard>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <ConsistencyHeatmap cells={analytics.heatmap84d} />
                <WeeklyVolumeLoadChart series={analytics.weeklySeries8w} />
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <BodyBalanceChart
                  balance={analytics.balance14d}
                  alerts={analytics.balanceAlerts}
                />
                <GlassCard className="space-y-3">
                  <h3 className="text-sm font-semibold text-ink">
                    Estímulo y recuperación (7 días)
                  </h3>
                  <MuscleMapSvg
                    primary={analytics.muscleStimulus7d.primary}
                    secondary={analytics.muscleStimulus7d.secondary}
                    fatigued={analytics.muscleStimulus7d.fatigued}
                    showLegend
                  />
                  {analytics.muscleStimulus7d.primary.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {analytics.muscleStimulus7d.primary.map((m) => (
                        <span
                          key={m}
                          className="rounded-full border border-success-line bg-success-soft px-2.5 py-0.5 text-xs font-medium text-primary-bright"
                        >
                          {MUSCLE_LABELS[m]}
                        </span>
                      ))}
                    </div>
                  )}
                </GlassCard>
              </div>
            </div>
          )}

          {/* SUB-TAB 2: MTB Y COMPETENCIA */}
          {progressSub === "mtb" && (
            <div className="space-y-4">
              {raceAssessment ? (
                <RaceReadinessCard
                  assessment={raceAssessment}
                  onEdit={() =>
                    setSettingsSheet({ open: true, section: "race", candidate: null })
                  }
                />
              ) : (
                <GlassCard className="space-y-3">
                  <div className="space-y-1">
                    <h3 className="text-base font-semibold text-ink inline-flex items-center gap-2">
                      <Flag size={16} className="text-primary-bright" aria-hidden="true" />
                      Prepara una competencia MTB
                    </h3>
                    <p className="text-sm text-muted">
                      Agrega fecha, km y desnivel para ver qué te falta entrenar y activar tapering automático.
                    </p>
                  </div>
                  <PrimaryButton
                    onClick={() =>
                      setSettingsSheet({ open: true, section: "race", candidate: null })
                    }
                    className="w-full sm:w-auto min-h-11 text-sm"
                  >
                    <Plus size={16} /> Agregar competencia MTB
                  </PrimaryButton>
                </GlassCard>
              )}

              <MtbTelemetryCard mtb={analytics.mtb} />

              <PrimaryButton
                onClick={() => setMtbSheetOpen(true)}
                className="w-full min-h-12 text-sm"
              >
                <Bike size={16} /> Registrar nueva rodada MTB
              </PrimaryButton>
            </div>
          )}

          {/* SUB-TAB 3: PESO CORPORAL */}
          {progressSub === "peso" && (
            <div className="space-y-4">
              <WeightTrendChart
                summary={bodySummary}
                unit={weightUnit}
                onToggleUnit={(u) => updateFitnessProfile({ weight_unit: u })}
              />

              <PrimaryButton
                onClick={() => setWeightSheetOpen(true)}
                className="w-full min-h-12 text-sm"
              >
                <Scale size={16} /> Registrar peso de hoy
              </PrimaryButton>

              <GlassCard className="space-y-3">
                <h3 className="text-sm font-semibold text-ink">Últimos pesajes</h3>
                {recentWeighIns.length === 0 ? (
                  <p className="text-sm text-muted">Aún no has registrado pesajes.</p>
                ) : (
                  <ul className="divide-y divide-line">
                    {recentWeighIns.map((m) => (
                      <li
                        key={m.id}
                        className="flex items-center justify-between gap-3 py-2.5"
                      >
                        <div>
                          <p className="text-base font-mono font-semibold text-ink">
                            {formatWeight(m.weight_kg, weightUnit)}
                          </p>
                          <p className="text-xs text-muted">
                            {m.date}
                            {m.notes ? ` · ${m.notes}` : ""}
                          </p>
                        </div>
                        <button
                          type="button"
                          aria-label={`Borrar pesaje del ${m.date}`}
                          onClick={() => deleteBodyMetric(m.id)}
                          className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-danger-text hover:bg-danger-soft"
                        >
                          <Trash2 size={16} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </GlassCard>
            </div>
          )}

          {/* SUB-TAB 4: HISTORIAL */}
          {progressSub === "historial" && (
            <div className="space-y-3">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 calendar-no-scrollbar">
                {(["all", "calisthenics", "mtb", "mobility", "walk"] as const).map((f) => {
                  const active = historyFilter === f;
                  return (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setHistoryFilter(f)}
                      className={`min-h-10 shrink-0 rounded-full border px-3.5 text-xs font-semibold transition ${
                        active
                          ? "border-primary bg-primary text-on-primary"
                          : "border-line bg-surface-raised text-muted hover:text-ink"
                      }`}
                    >
                      {f === "all" ? `Todas (${logs.length})` : DISCIPLINE_META[f].label}
                    </button>
                  );
                })}
              </div>

              {filteredHistory.length === 0 ? (
                <GlassCard>
                  <p className="text-sm text-muted text-center py-6">
                    No hay sesiones registradas en este filtro todavía.
                  </p>
                </GlassCard>
              ) : (
                <ul className="space-y-3">
                  {filteredHistory.map((e) => {
                    const disc = inferDiscipline(e);
                    const meta = DISCIPLINE_META[disc];
                    const mtb = e.details?.mtb;
                    const cal = e.details?.calisthenics;
                    const isEditing = editingLogId === e.id;

                    return (
                      <li key={e.id} className="glass-card space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${meta.badgeClass}`}
                              >
                                {disciplineIcon(disc, 12)}
                                {meta.label}
                              </span>
                              <span className="text-xs font-mono text-muted">
                                {e.date}
                              </span>
                            </div>
                            <p className="text-base font-semibold text-ink">
                              {e.session_title ||
                                (e.walk_only
                                  ? "Caminata"
                                  : e.circuit_done
                                    ? "Calistenia"
                                    : "Sesión de cuerpo")}
                            </p>
                            <p className="text-xs font-mono text-muted">
                              {e.minutes} min · RPE {e.rpe}/10
                            </p>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              aria-label={`Editar sesión del ${e.date}`}
                              onClick={() =>
                                isEditing ? setEditingLogId(null) : startEditHistoryItem(e)
                              }
                              className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-muted hover:text-ink hover:bg-surface-soft"
                            >
                              <Pencil size={16} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Eliminar sesión del ${e.date}`}
                              onClick={() => {
                                const deleted = e;
                                deleteExercise(deleted.id);
                                showToast({
                                  message: "Sesión eliminada",
                                  onUndo: () => {
                                    addExercise({
                                      date: deleted.date,
                                      minutes: deleted.minutes,
                                      circuit_done: deleted.circuit_done,
                                      walk_only: deleted.walk_only,
                                      rpe: deleted.rpe,
                                      notes: deleted.notes,
                                      discipline: deleted.discipline,
                                      session_title: deleted.session_title,
                                      routine_id: deleted.routine_id,
                                      details: deleted.details,
                                    });
                                  },
                                });
                              }}
                              className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-danger-text hover:bg-danger-soft"
                            >
                              <Trash2 size={16} aria-hidden="true" />
                            </button>
                          </div>
                        </div>

                        {isEditing ? (
                          <div className="rounded-xl border border-line bg-sunken p-3 space-y-3">
                            <div className="grid grid-cols-2 gap-2.5">
                              <label className="space-y-1">
                                <span className="text-xs text-muted">Minutos</span>
                                <input
                                  type="number"
                                  min="1"
                                  value={editMinutes}
                                  onChange={(ev) => setEditMinutes(ev.target.value)}
                                  className="input-field min-h-11 text-sm font-mono"
                                />
                              </label>
                              <label className="space-y-1">
                                <span className="text-xs text-muted">RPE (1–10)</span>
                                <input
                                  type="number"
                                  min="1"
                                  max="10"
                                  value={editRpe}
                                  onChange={(ev) =>
                                    setEditRpe(
                                      Math.max(1, Math.min(10, Number(ev.target.value) || 6))
                                    )
                                  }
                                  className="input-field min-h-11 text-sm font-mono"
                                />
                              </label>
                              {mtb && (
                                <>
                                  <label className="space-y-1">
                                    <span className="text-xs text-muted">Distancia (km)</span>
                                    <input
                                      type="number"
                                      step="0.1"
                                      value={editDistKm}
                                      onChange={(ev) => setEditDistKm(ev.target.value)}
                                      className="input-field min-h-11 text-sm font-mono"
                                    />
                                  </label>
                                  <label className="space-y-1">
                                    <span className="text-xs text-muted">Desnivel (+m)</span>
                                    <input
                                      type="number"
                                      step="10"
                                      value={editElevM}
                                      onChange={(ev) => setEditElevM(ev.target.value)}
                                      className="input-field min-h-11 text-sm font-mono"
                                    />
                                  </label>
                                </>
                              )}
                            </div>
                            <input
                              type="text"
                              value={editNotes}
                              onChange={(ev) => setEditNotes(ev.target.value)}
                              placeholder="Notas"
                              className="input-field min-h-11 text-sm"
                            />
                            <div className="flex justify-end gap-2">
                              <SecondaryButton
                                onClick={() => setEditingLogId(null)}
                                className="min-h-10 text-xs"
                              >
                                Cancelar
                              </SecondaryButton>
                              <PrimaryButton
                                onClick={() => saveEditHistoryItem(e)}
                                className="min-h-10 px-4 text-xs"
                              >
                                <Check size={14} /> Guardar
                              </PrimaryButton>
                            </div>
                          </div>
                        ) : (
                          <>
                            {(mtb || (cal && cal.total_sets > 0)) && (
                              <div className="flex flex-wrap gap-1.5 text-xs font-mono text-muted">
                                {mtb && (
                                  <>
                                    <span className="rounded-lg border border-line bg-sunken px-2.5 py-1">
                                      {mtb.distance_km} km
                                    </span>
                                    <span className="rounded-lg border border-line bg-sunken px-2.5 py-1 text-info">
                                      +{mtb.elevation_m} m
                                    </span>
                                    {mtb.avg_hr_bpm ? (
                                      <span className="rounded-lg border border-line bg-sunken px-2.5 py-1 text-danger-text">
                                        {mtb.avg_hr_bpm} ppm
                                      </span>
                                    ) : null}
                                    {mtb.avg_speed_kmh ? (
                                      <span className="rounded-lg border border-line bg-sunken px-2.5 py-1">
                                        {mtb.avg_speed_kmh} km/h
                                      </span>
                                    ) : null}
                                    {mtb.calories ? (
                                      <span className="rounded-lg border border-line bg-sunken px-2.5 py-1">
                                        {mtb.calories} kcal
                                      </span>
                                    ) : null}
                                    {mtb.location ? (
                                      <span className="rounded-lg border border-line bg-sunken px-2.5 py-1 font-sans">
                                        {mtb.location}
                                      </span>
                                    ) : null}
                                  </>
                                )}
                                {cal && cal.total_sets > 0 && (
                                  <>
                                    <span className="rounded-lg border border-line bg-sunken px-2.5 py-1 text-primary-bright">
                                      {cal.total_sets} series
                                    </span>
                                    {cal.total_reps > 0 && (
                                      <span className="rounded-lg border border-line bg-sunken px-2.5 py-1">
                                        {cal.total_reps} reps
                                      </span>
                                    )}
                                    {cal.total_hold_seconds > 0 && (
                                      <span className="rounded-lg border border-line bg-sunken px-2.5 py-1">
                                        {cal.total_hold_seconds}s holds
                                      </span>
                                    )}
                                  </>
                                )}
                              </div>
                            )}
                            {e.notes && <p className="text-sm text-muted">{e.notes}</p>}
                          </>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </div>
      )}

      {/* ═══════════════════ NATIVE SLIDESHEETS & GUIDED MODE ═══════════════════ */}
      {settingsSheet.open && (
        <PlanSettingsSheet
          open={settingsSheet.open}
          initialSection={settingsSheet.section}
          profile={profile}
          activeRace={activeRace}
          calendarCandidates={calendarRaceCandidates}
          prefillCandidate={settingsSheet.candidate}
          syncingCalendar={syncingCalendar}
          onClose={() =>
            setSettingsSheet({ open: false, section: "plan", candidate: null })
          }
          onUpdateProfile={updateFitnessProfile}
          onSaveRace={handleSaveRaceGoal}
          onDeleteRace={deleteRaceGoal}
        />
      )}

      {mtbSheetOpen && (
        <QuickMtbSheet
          open={mtbSheetOpen}
          busy={busy}
          lastMtbRide={lastMtbRide}
          onClose={() => setMtbSheetOpen(false)}
          onSave={handleSaveMtb}
        />
      )}

      {weightSheetOpen && (
        <QuickWeightSheet
          open={weightSheetOpen}
          busy={busy}
          unit={weightUnit}
          currentWeightKg={bodySummary.currentWeightKg}
          delta30dKg={bodySummary.delta30dKg}
          onToggleUnit={(u) => updateFitnessProfile({ weight_unit: u })}
          onClose={() => setWeightSheetOpen(false)}
          onSave={handleSaveWeight}
        />
      )}

      {activitySheetOpen && (
        <QuickActivitySheet
          open={activitySheetOpen}
          busy={busy}
          onClose={() => setActivitySheetOpen(false)}
          onSave={handleSaveOtherActivity}
        />
      )}

      {skillTreeOpen && (
        <SkillTreeSheet
          open={skillTreeOpen}
          profile={profile}
          onClose={() => setSkillTreeOpen(false)}
          onSelectLevel={(chainId, lvl) =>
            updateExerciseProgression(chainId, { level: lvl })
          }
        />
      )}

      {guidedTemplate && (
        <GuidedWorkoutSheet
          template={guidedTemplate}
          profile={profile}
          onClose={() => setActiveGuidedId(null)}
          onChangeLevel={(chainId, lvl) => updateExerciseProgression(chainId, { level: lvl })}
          onComplete={handleGuidedComplete}
        />
      )}
    </div>
  );
}
