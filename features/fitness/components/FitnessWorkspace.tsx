"use client";

import { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BarChart3,
  Bike,
  Check,
  ChevronRight,
  Clock,
  Dumbbell,
  Flame,
  Footprints,
  History,
  Mountain,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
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
  FitnessEquipment,
  FitnessSplitMode,
  MovementChainId,
  MtbRideType,
  MtbTerrain,
} from "@/lib/types";
import { GlassCard, PageHeader, PrimaryButton, SecondaryButton } from "@/components/ui/Glass";
import { SaveBanner } from "@/components/ui/Archive";
import { useUndoToast } from "@/components/ui/UndoToast";
import { usePersist } from "@/lib/use-persist";
import {
  getExerciseAtLevel,
  getExercisesForChain,
  MOVEMENT_CHAINS,
  resolveRoutineForProfile,
  ROUTINE_BY_ID,
  ROUTINE_TEMPLATES,
} from "../data/catalog";
import { inferDiscipline, recommendTodaySession } from "../engine/recommendation";
import { computeFitnessAnalytics } from "../engine/analytics";
import { KineticExerciseFigure } from "./KineticExerciseFigure";
import { MUSCLE_LABELS, MuscleMapSvg } from "./MuscleMapSvg";
import {
  BodyBalanceChart,
  ConsistencyHeatmap,
  DISCIPLINE_META,
  MtbTelemetryCard,
  WeeklyVolumeLoadChart,
} from "./FitnessCharts";
import { GuidedWorkoutSheet, type GuidedWorkoutCompletion } from "./GuidedWorkoutSheet";

type FitnessTab = "hoy" | "rutina" | "analitica" | "historial";

const RPE_HINTS: Record<number, string> = {
  1: "Muy suave",
  2: "Ligero",
  3: "Cómodo",
  4: "Controlado",
  5: "Moderado",
  6: "Firme",
  7: "Exigente",
  8: "Duro",
  9: "Casi máximo",
  10: "Máximo",
};

const MTB_RIDE_TYPES: { id: MtbRideType; label: string }[] = [
  { id: "zone2", label: "Base Zona 2" },
  { id: "trail", label: "Sendero" },
  { id: "intervals", label: "Intervalos" },
  { id: "long_ride", label: "Fondo largo" },
  { id: "tech", label: "Técnico" },
];

const MTB_TERRAINS: { id: MtbTerrain; label: string }[] = [
  { id: "pista", label: "Pista" },
  { id: "sendero", label: "Sendero" },
  { id: "tecnico", label: "Técnico" },
  { id: "mixto", label: "Mixto" },
];

const CAL_FOCUSES: { id: CalisthenicsFocus; label: string }[] = [
  { id: "push", label: "Empuje" },
  { id: "pull", label: "Tirón" },
  { id: "legs_core", label: "Pierna + Core" },
  { id: "full_body", label: "Full Body" },
  { id: "mobility", label: "Post-MTB" },
];

const SPLIT_OPTIONS: { id: FitnessSplitMode; label: string; desc: string }[] = [
  { id: "hybrid_ppl", label: "Empuje / Tirón / Pierna", desc: "3 bloques + Post-MTB" },
  { id: "hybrid_ul", label: "Superior / Inferior", desc: "Alterna torso y piernas" },
  { id: "full_body", label: "Full Body Híbrido", desc: "Ideal si ruedas 3+ días MTB" },
];

const EQUIPMENT_OPTIONS: { key: keyof FitnessEquipment; label: string }[] = [
  { key: "pullup_bar", label: "Barra de dominadas" },
  { key: "dip_bars", label: "Paralelas / fondos" },
  { key: "rings", label: "Anillas" },
  { key: "bands", label: "Bandas elásticas" },
];

function disciplineIcon(d: ExerciseDiscipline, size = 14) {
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
  const { data, addExercise, deleteExercise, updateFitnessProfile, updateExerciseProgression } =
    useData();
  const { persist, msg, busy } = usePersist();
  const { showToast } = useUndoToast();

  const today = todayISO();
  const weekStart = weekStartISO();
  const weekDays = useMemo(() => weekDates(weekStart), [weekStart]);

  const logs = useMemo(
    () => (Array.isArray(data.exercise_logs) ? data.exercise_logs : []),
    [data.exercise_logs]
  );
  const profile = useMemo(
    () => normalizeFitnessProfile(data.fitness_profile ?? defaultFitnessProfile()),
    [data.fitness_profile]
  );

  const recommendation = useMemo(
    () => recommendTodaySession(logs, profile, today),
    [logs, profile, today]
  );
  const analytics = useMemo(() => computeFitnessAnalytics(logs, today), [logs, today]);

  const [tab, setTab] = useState<FitnessTab>("hoy");
  const [selectedRoutineId, setSelectedRoutineId] = useState<string | null>(null);
  const [activeGuidedId, setActiveGuidedId] = useState<string | null>(null);
  const [selectedTreeChain, setSelectedTreeChain] = useState<MovementChainId>("push");
  const [previewLevel, setPreviewLevel] = useState<number | null>(null);

  // Quick-log form state
  const [formDiscipline, setFormDiscipline] = useState<ExerciseDiscipline>("calisthenics");
  const [minutes, setMinutes] = useState("35");
  const [rpe, setRpe] = useState(7);
  const [calFocus, setCalFocus] = useState<CalisthenicsFocus>("push");
  const [mtbDistance, setMtbDistance] = useState("18");
  const [mtbElevation, setMtbElevation] = useState("380");
  const [mtbType, setMtbType] = useState<MtbRideType>("trail");
  const [mtbTerrain, setMtbTerrain] = useState<MtbTerrain>("sendero");
  const [notes, setNotes] = useState("");
  const [showReadiness, setShowReadiness] = useState(false);
  const [readinessSleep, setReadinessSleep] = useState(4);
  const [readinessLegs, setReadinessLegs] = useState(4);
  const [readinessGrip, setReadinessGrip] = useState(4);

  // History filter
  const [historyFilter, setHistoryFilter] = useState<"all" | ExerciseDiscipline>("all");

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

  const guidedTemplate = activeGuidedId ? ROUTINE_BY_ID[activeGuidedId] ?? activeRoutineTemplate : null;

  const sortedHistory = useMemo(
    () => [...logs].sort((a, b) => b.date.localeCompare(a.date)),
    [logs]
  );

  const filteredHistory = useMemo(() => {
    if (historyFilter === "all") return sortedHistory;
    return sortedHistory.filter((l) => inferDiscipline(l) === historyFilter);
  }, [sortedHistory, historyFilter]);

  const handleRotateRoutine = () => {
    setSelectedRoutineId(null);
    updateFitnessProfile({ rotation_offset: (profile.rotation_offset ?? 0) + 1 });
  };

  const handleQuickSave = () => {
    const minNum = Math.max(1, Number(minutes) || 0);
    const readiness = showReadiness
      ? { sleep: readinessSleep, legs: readinessLegs, joints_grip: readinessGrip }
      : undefined;

    let sessionTitle = "";
    let details: ExerciseLog["details"] = readiness ? { readiness } : null;
    let circuitDone = false;
    let walkOnly = false;

    if (formDiscipline === "mtb") {
      const dist = Math.max(0, Number(mtbDistance) || 0);
      const elev = Math.max(0, Number(mtbElevation) || 0);
      const typeLabel = MTB_RIDE_TYPES.find((t) => t.id === mtbType)?.label ?? "MTB";
      sessionTitle = `MTB · ${typeLabel}`;
      details = {
        ...details,
        mtb: {
          distance_km: dist,
          elevation_m: elev,
          ride_type: mtbType,
          terrain: mtbTerrain,
        },
      };
    } else if (formDiscipline === "calisthenics") {
      const focusLabel = CAL_FOCUSES.find((f) => f.id === calFocus)?.label ?? "Calistenia";
      sessionTitle = `Calistenia · ${focusLabel}`;
      circuitDone = true;
      details = {
        ...details,
        calisthenics: {
          focus: calFocus,
          sets: [],
          total_sets: 0,
          total_reps: 0,
          total_hold_seconds: 0,
        },
      };
    } else if (formDiscipline === "mobility") {
      sessionTitle = "Movilidad y descompresión";
      details = {
        ...details,
        calisthenics: {
          focus: "mobility",
          sets: [],
          total_sets: 0,
          total_reps: 0,
          total_hold_seconds: 0,
        },
      };
    } else {
      sessionTitle = "Caminata activa";
      walkOnly = true;
    }

    void persist(
      () => {
        addExercise({
          date: today,
          minutes: minNum,
          circuit_done: circuitDone,
          walk_only: walkOnly,
          rpe,
          notes: notes.trim(),
          discipline: formDiscipline,
          session_title: sessionTitle,
          routine_id: null,
          details,
        });
      },
      "Sesión guardada en tu bitácora física.",
      {
        clear: () => {
          setNotes("");
        },
      }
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

        // Update personal records per chain
        for (const s of result.sets) {
          updateExerciseProgression(s.chain_id, {
            best_reps: s.reps_per_set,
            best_hold_sec: s.hold_seconds,
          });
        }
        // Reset manual rotation offset since we advanced naturally
        if (profile.rotation_offset !== 0) {
          updateFitnessProfile({ rotation_offset: 0 });
        }
      },
      `¡Sesión «${result.routineName}» guardada!`
    );

    setActiveGuidedId(null);
  };

  // Preview exercise for Skill Tree tab
  const treeChainExercises = useMemo(
    () => getExercisesForChain(selectedTreeChain),
    [selectedTreeChain]
  );
  const treeCurrentLevel = profile.progressions[selectedTreeChain]?.level ?? 1;
  const treeInspectLevel = previewLevel ?? treeCurrentLevel;
  const treeInspectEx = getExerciseAtLevel(selectedTreeChain, treeInspectLevel);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Cuerpo · Calistenia y MTB"
        subtitle="Progresiones visuales de calistenia, control de carga con ciclismo de montaña y analítica de evolución."
        action={
          <PrimaryButton
            onClick={() => setActiveGuidedId(activeRoutineTemplate.id)}
            className="w-full sm:w-auto min-h-11"
          >
            <Play size={16} />
            Iniciar rutina de hoy
          </PrimaryButton>
        }
      />

      {/* Top Navigation Tabs */}
      <div
        role="tablist"
        aria-label="Secciones de Cuerpo"
        className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 rounded-2xl border border-line bg-surface-1/80 p-1.5"
      >
        {(
          [
            { id: "hoy", label: "Hoy", icon: Flame },
            { id: "rutina", label: "Rutina y Progresiones", icon: Dumbbell },
            { id: "analitica", label: "Analítica", icon: BarChart3 },
            { id: "historial", label: `Historial (${logs.length})`, icon: History },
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
              className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                active
                  ? "bg-primary text-on-primary shadow-sm"
                  : "text-muted hover:text-ink hover:bg-surface-soft/70"
              }`}
            >
              <Icon size={14} aria-hidden="true" />
              <span className="truncate">{t.label}</span>
            </button>
          );
        })}
      </div>

      <SaveBanner msg={msg} busy={busy} />

      {/* ═══════════════════ TAB 1: HOY ═══════════════════ */}
      {tab === "hoy" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left column: Recommended session + weekly rhythm */}
          <div className="lg:col-span-7 space-y-5">
            {/* Hero Recommendation Card */}
            <GlassCard className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-1 min-w-0">
                  <span className="tag tag--accent">
                    <Sparkles size={11} aria-hidden="true" /> Sugerencia inteligente de hoy
                  </span>
                  <h2 className="text-xl font-semibold text-ink">
                    {recommendation.routine.template.name}
                  </h2>
                  <p className="text-xs text-muted leading-relaxed">
                    {recommendation.reason}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full border border-line bg-sunken px-2.5 py-1 text-xs font-mono text-muted shrink-0">
                  <Clock size={12} aria-hidden="true" /> ~{recommendation.routine.template.estimatedMinutes} min
                </span>
              </div>

              {/* Anti-interference MTB Fatigue Alert */}
              {recommendation.mtbFatigue.active && recommendation.mtbFatigue.reason && (
                <div className="flex items-start gap-2.5 rounded-xl border border-warning-line bg-warning-soft px-3.5 py-2.5 text-xs text-ink">
                  <AlertTriangle size={16} className="text-warning shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="space-y-0.5">
                    <p className="font-semibold">Protección híbrida Calistenia ↔ MTB activa</p>
                    <p className="text-muted">{recommendation.mtbFatigue.reason}</p>
                  </div>
                </div>
              )}

              {/* Preview of the 4 exercises in today's routine */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {recommendation.routine.exercises.map((slot) => (
                  <div
                    key={slot.slotIndex}
                    className="rounded-xl border border-line bg-sunken px-3 py-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-[10px] uppercase tracking-wider text-subtle truncate">
                        {slot.emphasis}
                      </p>
                      <p className="text-sm font-medium text-ink truncate">
                        {slot.effectiveName}
                      </p>
                      <p className="text-[11px] text-primary-bright font-mono">
                        {slot.exercise.targetSets}×
                        {slot.exercise.trackingMode === "hold"
                          ? `${slot.exercise.targetHoldSec}s`
                          : `${slot.exercise.targetReps} reps`}
                      </p>
                    </div>
                    <span className="tag tag--muted shrink-0">N{slot.level}</span>
                  </div>
                ))}
              </div>

              {/* Actions */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <PrimaryButton
                  onClick={() => setActiveGuidedId(recommendation.routine.template.id)}
                  className="min-h-11"
                >
                  <Play size={15} /> Iniciar guiado
                </PrimaryButton>
                <SecondaryButton onClick={handleRotateRoutine} className="min-h-11 text-xs">
                  <RefreshCw size={14} /> Rotar rutina
                </SecondaryButton>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedRoutineId(recommendation.routine.template.id);
                    setTab("rutina");
                  }}
                  className="inline-flex min-h-11 items-center gap-1 rounded-xl px-3 text-xs font-medium text-primary-bright hover:bg-surface-soft transition"
                >
                  Ver ejemplos visuales <ChevronRight size={14} />
                </button>
              </div>
            </GlassCard>

            {/* Progression Ready Signals */}
            {recommendation.readyToLevelUp.length > 0 && (
              <GlassCard className="space-y-3 border-success-line">
                <div className="flex items-center gap-2">
                  <Trophy size={16} className="text-primary-bright shrink-0" aria-hidden="true" />
                  <h3 className="text-sm font-semibold text-ink">
                    ¡Listo para subir de progresión!
                  </h3>
                </div>
                <div className="space-y-2">
                  {recommendation.readyToLevelUp.map((sig) => (
                    <div
                      key={sig.chainId}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-sunken px-3 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-ink">
                          {sig.currentName} → <span className="text-primary-bright">{sig.nextName}</span>
                        </p>
                        <p className="text-[11px] text-subtle">{sig.reason}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          updateExerciseProgression(sig.chainId, { level: sig.nextLevel })
                        }
                        className="inline-flex min-h-9 items-center gap-1 rounded-xl bg-primary px-3 text-xs font-semibold text-on-primary"
                      >
                        <ArrowUp size={13} /> Subir a N{sig.nextLevel}
                      </button>
                    </div>
                  ))}
                </div>
              </GlassCard>
            )}

            {/* Living Weekly Strip */}
            <GlassCard className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-ink">
                    Esta semana: {analytics.thisWeekSessions}/{profile.weekly_goal_sessions} sesiones
                  </h3>
                  <p className="text-xs text-subtle">
                    Calistenia {analytics.thisWeekCalisthenics}/{profile.calisthenics_target} · MTB{" "}
                    {analytics.thisWeekMtb}/{profile.mtb_target} · {analytics.thisWeekMinutes} min totales
                  </p>
                </div>
                <span className="tag tag--accent">
                  Racha: {analytics.currentStreakWeeks} sem
                </span>
              </div>

              <div className="grid grid-cols-7 gap-1.5">
                {weekDays.map((d, idx) => {
                  const dayLogs = logs.filter((e) => e.date === d);
                  const totalMin = dayLogs.reduce((acc, e) => acc + (e.minutes || 0), 0);
                  const mainDisc = dayLogs[0] ? inferDiscipline(dayLogs[0]) : null;
                  const isToday = d === today;
                  return (
                    <div
                      key={d}
                      title={`${d}: ${totalMin} min`}
                      className={`rounded-xl border p-2 text-center transition ${
                        mainDisc
                          ? "border-success-line bg-success-soft"
                          : isToday
                            ? "border-primary-bright/60 bg-surface-soft/50"
                            : "border-line bg-sunken"
                      }`}
                    >
                      <p className={`text-[10px] font-semibold ${isToday ? "text-primary-bright" : "text-subtle"}`}>
                        {DAY_LABELS[idx]}
                      </p>
                      <div className="my-1.5 flex items-center justify-center text-ink">
                        {mainDisc ? (
                          disciplineIcon(mainDisc, 15)
                        ) : (
                          <span className="text-[10px] text-subtle">—</span>
                        )}
                      </div>
                      <p className="text-[10px] font-mono text-muted">
                        {totalMin > 0 ? `${totalMin}m` : ""}
                      </p>
                    </div>
                  );
                })}
              </div>
            </GlassCard>
          </div>

          {/* Right column: Frictionless Discipline Logger */}
          <GlassCard className="lg:col-span-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-ink">Registrar sesión rápida</h2>
              <p className="text-xs text-subtle">
                Registra una salida MTB, calistenia libre, movilidad o caminata en segundos.
              </p>
            </div>

            {/* Discipline selector */}
            <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Disciplina">
              {(["calisthenics", "mtb", "mobility", "walk"] as ExerciseDiscipline[]).map((d) => {
                const active = formDiscipline === d;
                return (
                  <button
                    key={d}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => {
                      setFormDiscipline(d);
                      if (d === "mtb") setMinutes("75");
                      else if (d === "calisthenics") setMinutes("35");
                      else if (d === "mobility") setMinutes("20");
                      else setMinutes("25");
                    }}
                    className={`flex min-h-11 items-center justify-center gap-2 rounded-xl border px-3 text-xs font-semibold transition ${
                      active
                        ? "border-primary bg-primary text-on-primary"
                        : "border-line bg-surface-soft text-muted hover:text-ink"
                    }`}
                  >
                    {disciplineIcon(d, 15)}
                    {DISCIPLINE_META[d].label}
                  </button>
                );
              })}
            </div>

            {/* Context-specific fields */}
            {formDiscipline === "mtb" && (
              <div className="space-y-3 rounded-xl border border-info-line bg-info-soft/40 p-3">
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="block space-y-1">
                    <span className="text-xs text-muted">Distancia (km)</span>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      value={mtbDistance}
                      onChange={(e) => setMtbDistance(e.target.value)}
                      className="input-field text-sm font-mono"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs text-muted">Desnivel (+m)</span>
                    <input
                      type="number"
                      step="10"
                      min="0"
                      value={mtbElevation}
                      onChange={(e) => setMtbElevation(e.target.value)}
                      className="input-field text-sm font-mono"
                    />
                  </label>
                </div>

                <div className="space-y-1">
                  <span className="text-xs text-muted">Tipo de rodada</span>
                  <div className="flex flex-wrap gap-1.5">
                    {MTB_RIDE_TYPES.map((rt) => (
                      <button
                        key={rt.id}
                        type="button"
                        onClick={() => setMtbType(rt.id)}
                        className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                          mtbType === rt.id
                            ? "border-info bg-info-solid text-on-solid"
                            : "border-line bg-surface-raised text-muted hover:text-ink"
                        }`}
                      >
                        {rt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1">
                  <span className="text-xs text-muted">Terreno</span>
                  <div className="flex flex-wrap gap-1.5">
                    {MTB_TERRAINS.map((tr) => (
                      <button
                        key={tr.id}
                        type="button"
                        onClick={() => setMtbTerrain(tr.id)}
                        className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                          mtbTerrain === tr.id
                            ? "border-primary bg-primary text-on-primary"
                            : "border-line bg-surface-raised text-muted hover:text-ink"
                        }`}
                      >
                        {tr.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {formDiscipline === "calisthenics" && (
              <div className="space-y-1.5">
                <span className="text-xs text-muted">Enfoque de calistenia</span>
                <div className="flex flex-wrap gap-1.5">
                  {CAL_FOCUSES.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setCalFocus(f.id)}
                      className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                        calFocus === f.id
                          ? "border-primary bg-primary text-on-primary"
                          : "border-line bg-surface-soft text-muted hover:text-ink"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Duration + quick chips */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted">Duración (minutos)</span>
                <div className="flex items-center gap-1">
                  {(formDiscipline === "mtb" ? [45, 60, 90, 120] : [15, 25, 35, 45]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMinutes(String(m))}
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-mono transition ${
                        Number(minutes) === m
                          ? "border-primary bg-primary/20 text-primary-bright"
                          : "border-line bg-sunken text-subtle hover:text-ink"
                      }`}
                    >
                      {m}m
                    </button>
                  ))}
                </div>
              </div>
              <input
                type="number"
                min="1"
                max="600"
                value={minutes}
                onChange={(e) => setMinutes(e.target.value)}
                className="input-field text-sm font-mono"
              />
            </div>

            {/* Tactile RPE Selector */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted">Esfuerzo (RPE)</span>
                <span className="font-semibold text-primary-bright">
                  {rpe}/10 · {RPE_HINTS[rpe]}
                </span>
              </div>
              <div className="grid grid-cols-5 gap-1">
                {[2, 4, 6, 7, 8, 9, 10].map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setRpe(lvl)}
                    className={`min-h-9 rounded-lg border text-xs font-mono font-semibold transition ${
                      rpe === lvl
                        ? "border-primary bg-primary text-on-primary"
                        : "border-line bg-sunken text-muted hover:text-ink"
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>

            {/* Optional Readiness Check-in */}
            <div className="rounded-xl border border-line bg-sunken/70 p-2.5 space-y-2">
              <button
                type="button"
                onClick={() => setShowReadiness((v) => !v)}
                className="w-full flex items-center justify-between text-xs font-medium text-muted hover:text-ink"
              >
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck size={14} className="text-primary-bright" aria-hidden="true" />
                  Check-in de preparación (opcional)
                </span>
                <span>{showReadiness ? "Ocultar" : "Abrir"}</span>
              </button>
              {showReadiness && (
                <div className="space-y-2 pt-1 text-xs">
                  {(
                    [
                      { label: "Sueño", val: readinessSleep, set: setReadinessSleep },
                      { label: "Frescura piernas", val: readinessLegs, set: setReadinessLegs },
                      { label: "Muñecas / agarre", val: readinessGrip, set: setReadinessGrip },
                    ] as const
                  ).map((row) => (
                    <div key={row.label} className="flex items-center justify-between gap-2">
                      <span className="text-muted">{row.label}</span>
                      <div className="flex gap-1">
                        {[1, 2, 3, 4, 5].map((n) => (
                          <button
                            key={n}
                            type="button"
                            onClick={() => row.set(n)}
                            className={`h-7 w-7 rounded-md border text-[11px] font-semibold ${
                              row.val === n
                                ? "border-primary bg-primary text-on-primary"
                                : "border-line bg-surface-raised text-subtle"
                            }`}
                          >
                            {n}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Notes */}
            <label className="block space-y-1">
              <span className="text-xs text-muted">Notas (ruta, sensaciones o técnica)</span>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={
                  formDiscipline === "mtb"
                    ? "Ej. Subida larga al mirador, bajada técnica fluida"
                    : "Ej. Muy buen control en la bajada de 3s"
                }
                className="input-field text-sm"
              />
            </label>

            <PrimaryButton disabled={busy} onClick={handleQuickSave} className="w-full min-h-11">
              <Check size={16} />
              {busy ? "Guardando…" : "Guardar sesión"}
            </PrimaryButton>
          </GlassCard>
        </div>
      )}

      {/* ═══════════════════ TAB 2: RUTINA Y PROGRESIONES ═══════════════════ */}
      {tab === "rutina" && (
        <div className="space-y-5">
          {/* Routine Picker + Equipment & Split Config */}
          <GlassCard className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-ink">
                  Rutinas rotativas de Calistenia (híbridas con MTB)
                </h2>
                <p className="text-xs text-muted">
                  Elige cualquier bloque para ver sus ejemplos visuales animados, ajustar niveles o iniciarlo en vivo.
                </p>
              </div>
              <PrimaryButton
                onClick={() => setActiveGuidedId(activeRoutineTemplate.id)}
                className="min-h-10 text-xs"
              >
                <Play size={14} /> Entrenar este bloque
              </PrimaryButton>
            </div>

            {/* 5 Routine Templates */}
            <div className="flex flex-wrap gap-2">
              {ROUTINE_TEMPLATES.map((tpl) => {
                const active = activeRoutineTemplate.id === tpl.id;
                const isRecommended = recommendation.routine.template.id === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => setSelectedRoutineId(tpl.id)}
                    className={`min-h-10 rounded-xl border px-3 py-2 text-xs font-semibold transition inline-flex items-center gap-1.5 ${
                      active
                        ? "border-primary bg-primary text-on-primary"
                        : "border-line bg-surface-soft text-muted hover:text-ink"
                    }`}
                  >
                    <span>{tpl.shortLabel}</span>
                    {isRecommended && (
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[9px] uppercase ${
                          active ? "bg-on-primary-soft text-on-primary" : "bg-primary/20 text-primary-bright"
                        }`}
                      >
                        Hoy
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Active template description + MTB synergy */}
            <div className="rounded-xl border border-line bg-sunken p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="space-y-0.5">
                <p className="font-semibold text-ink">{activeRoutineTemplate.name}</p>
                <p className="text-muted">{activeRoutineTemplate.description}</p>
                <p className="text-info">
                  <Bike size={12} className="inline mr-1" aria-hidden="true" />
                  Sinergia MTB: {activeRoutineTemplate.mtbSynergy}
                </p>
              </div>
              <span className="tag tag--muted shrink-0 self-start">
                ~{activeRoutineTemplate.estimatedMinutes} min
              </span>
            </div>

            {/* Equipment + Split toggles */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1 border-t border-line">
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-subtle">
                  Tu equipo disponible (adapta los ejercicios)
                </p>
                <div className="flex flex-wrap gap-1.5">
                  <span className="rounded-full border border-success-line bg-success-soft px-2.5 py-1 text-[11px] font-medium text-primary-bright">
                    Suelo (siempre)
                  </span>
                  {EQUIPMENT_OPTIONS.map((eq) => {
                    const enabled = profile.equipment[eq.key];
                    return (
                      <button
                        key={eq.key}
                        type="button"
                        onClick={() =>
                          updateFitnessProfile({
                            equipment: { ...profile.equipment, [eq.key]: !enabled },
                          })
                        }
                        className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                          enabled
                            ? "border-primary bg-primary text-on-primary"
                            : "border-line bg-surface-soft text-muted hover:text-ink"
                        }`}
                      >
                        {enabled ? "✓ " : "+ "}
                        {eq.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-subtle">
                  Estilo de rotación semanal
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {SPLIT_OPTIONS.map((sp) => {
                    const active = profile.split_mode === sp.id;
                    return (
                      <button
                        key={sp.id}
                        type="button"
                        onClick={() =>
                          updateFitnessProfile({ split_mode: sp.id, rotation_offset: 0 })
                        }
                        title={sp.desc}
                        className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                          active
                            ? "border-primary bg-primary text-on-primary"
                            : "border-line bg-surface-soft text-muted hover:text-ink"
                        }`}
                      >
                        {sp.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </GlassCard>

          {/* Visual Exercise Cards Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {activeResolvedRoutine.exercises.map((slot) => {
              const ex = slot.exercise;
              return (
                <GlassCard key={slot.slotIndex} className="space-y-3 flex flex-col">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[10px] uppercase tracking-wider text-subtle">
                        {slot.emphasis}
                      </p>
                      <h3 className="text-base font-semibold text-ink">
                        {slot.effectiveName}
                      </h3>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={slot.level <= 1}
                        onClick={() =>
                          updateExerciseProgression(slot.chainId, { level: slot.level - 1 })
                        }
                        title="Bajar un nivel (regresión)"
                        aria-label={`Regresión para ${slot.effectiveName}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface-soft text-muted hover:text-ink disabled:opacity-35"
                      >
                        <ArrowDown size={13} />
                      </button>
                      <span className="tag tag--accent">N{slot.level}/5</span>
                      <button
                        type="button"
                        disabled={slot.level >= 5}
                        onClick={() =>
                          updateExerciseProgression(slot.chainId, { level: slot.level + 1 })
                        }
                        title="Subir un nivel (progresión)"
                        aria-label={`Progresión para ${slot.effectiveName}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface-soft text-muted hover:text-ink disabled:opacity-35"
                      >
                        <ArrowUp size={13} />
                      </button>
                    </div>
                  </div>

                  {/* Animated Biomechanical SVG */}
                  <KineticExerciseFigure
                    figureKey={slot.effectiveFigureKey}
                    phaseLabels={ex.phaseLabels}
                    tempo={ex.tempo}
                    title={slot.effectiveName}
                  />

                  {slot.usingFallback && slot.fallbackNote && (
                    <p className="rounded-lg border border-info-line bg-info-soft px-2.5 py-1.5 text-[11px] text-ink">
                      {slot.fallbackNote}
                    </p>
                  )}

                  {/* Target metrics + Mini Muscle Map */}
                  <div className="grid grid-cols-12 gap-2.5 items-center">
                    <div className="col-span-7 space-y-1.5">
                      <div className="grid grid-cols-2 gap-1.5 text-center">
                        <div className="rounded-lg border border-line bg-sunken py-1.5 px-2">
                          <p className="text-[10px] text-subtle">Objetivo</p>
                          <p className="text-xs font-mono font-bold text-primary-bright">
                            {ex.targetSets}×
                            {ex.trackingMode === "hold"
                              ? `${ex.targetHoldSec}s`
                              : `${ex.targetReps}`}
                          </p>
                        </div>
                        <div className="rounded-lg border border-line bg-sunken py-1.5 px-2">
                          <p className="text-[10px] text-subtle">Descanso</p>
                          <p className="text-xs font-mono font-bold text-ink">{ex.restSec}s</p>
                        </div>
                      </div>
                      <p className="text-[11px] text-muted">
                        <span className="font-semibold text-ink">Subir de nivel:</span>{" "}
                        {ex.unlockCriteria}
                      </p>
                    </div>
                    <div className="col-span-5 rounded-xl border border-line bg-sunken p-1.5">
                      <MuscleMapSvg
                        primary={ex.primaryMuscles}
                        secondary={ex.secondaryMuscles}
                        compact
                      />
                    </div>
                  </div>

                  {/* Cues + MTB Transfer */}
                  <div className="space-y-1.5 pt-2 border-t border-line text-xs flex-1">
                    <ul className="space-y-1 text-muted list-disc pl-4">
                      {slot.effectiveCues.map((c) => (
                        <li key={c}>{c}</li>
                      ))}
                    </ul>
                    <p className="text-[11px] text-warning">
                      Evita: {ex.commonMistake}
                    </p>
                    <p className="text-[11px] text-info">
                      Transferencia MTB: {ex.mtbBenefit}
                    </p>
                  </div>
                </GlassCard>
              );
            })}
          </div>

          {/* Interactive Skill Progression Tree */}
          <GlassCard className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-ink">
                  Árbol de Progresiones (Skill Tree)
                </h2>
                <p className="text-xs text-muted">
                  Toca cualquier cadena y nivel para ver su demostración y ajustar tu nivel actual.
                </p>
              </div>
              <span className="tag tag--accent">6 cadenas · 30 niveles</span>
            </div>

            {/* Chain Selector Pills */}
            <div className="flex flex-wrap gap-1.5">
              {MOVEMENT_CHAINS.map((c) => {
                const active = selectedTreeChain === c.id;
                const lvl = profile.progressions[c.id]?.level ?? 1;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setSelectedTreeChain(c.id);
                      setPreviewLevel(null);
                    }}
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold transition inline-flex items-center gap-1.5 ${
                      active
                        ? "border-primary bg-primary text-on-primary"
                        : "border-line bg-surface-soft text-muted hover:text-ink"
                    }`}
                  >
                    <span>{c.shortTitle}</span>
                    <span
                      className={`rounded-md px-1.5 py-0.5 text-[10px] font-mono ${
                        active ? "bg-on-primary-soft text-on-primary" : "bg-sunken text-subtle"
                      }`}
                    >
                      N{lvl}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Connected Nodes 1 -> 5 */}
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
              {treeChainExercises.map((ex) => {
                const isCurrent = ex.level === treeCurrentLevel;
                const isUnlocked = ex.level <= treeCurrentLevel;
                const isInspecting = ex.level === treeInspectLevel;
                return (
                  <button
                    key={ex.id}
                    type="button"
                    onClick={() => setPreviewLevel(ex.level)}
                    className={`rounded-xl border p-2.5 text-left transition space-y-1 ${
                      isInspecting
                        ? "border-primary-bright bg-primary/14 ring-1 ring-primary-bright"
                        : isCurrent
                          ? "border-success-line bg-success-soft"
                          : isUnlocked
                            ? "border-line bg-surface-soft/70"
                            : "border-line bg-sunken opacity-75 hover:opacity-100"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] font-mono font-bold text-primary-bright">
                        Nivel {ex.level}
                      </span>
                      {isCurrent && <span className="tag tag--ok">Actual</span>}
                    </div>
                    <p className="text-xs font-semibold text-ink leading-snug">
                      {ex.shortName}
                    </p>
                    <p className="text-[10px] text-subtle font-mono">
                      {ex.targetSets}×
                      {ex.trackingMode === "hold" ? `${ex.targetHoldSec}s` : ex.targetReps}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Inspected Level Inspector */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 rounded-2xl border border-line bg-sunken p-3.5 items-center">
              <div className="md:col-span-6">
                <KineticExerciseFigure
                  figureKey={treeInspectEx.figureKey}
                  phaseLabels={treeInspectEx.phaseLabels}
                  tempo={treeInspectEx.tempo}
                  title={treeInspectEx.name}
                  compact
                />
              </div>
              <div className="md:col-span-6 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-primary-bright font-semibold">
                      Nivel {treeInspectEx.level} de 5
                    </p>
                    <h3 className="text-base font-semibold text-ink">{treeInspectEx.name}</h3>
                  </div>
                  {treeInspectEx.level !== treeCurrentLevel ? (
                    <PrimaryButton
                      onClick={() =>
                        updateExerciseProgression(selectedTreeChain, {
                          level: treeInspectEx.level,
                        })
                      }
                      className="min-h-9 px-3 text-xs"
                    >
                      Fijar como mi nivel
                    </PrimaryButton>
                  ) : (
                    <span className="tag tag--ok">Nivel activo</span>
                  )}
                </div>

                <p className="text-xs text-muted">
                  <span className="font-semibold text-ink">Criterio de dominio:</span>{" "}
                  {treeInspectEx.unlockCriteria}
                </p>

                <p className="text-xs text-info">
                  <Bike size={12} className="inline mr-1" aria-hidden="true" />
                  {treeInspectEx.mtbBenefit}
                </p>

                {(profile.progressions[selectedTreeChain]?.best_reps ||
                  profile.progressions[selectedTreeChain]?.best_hold_sec) && (
                  <p className="text-xs text-primary-bright font-mono">
                    Récord personal en esta cadena:{" "}
                    {profile.progressions[selectedTreeChain]?.best_reps
                      ? `${profile.progressions[selectedTreeChain].best_reps} reps`
                      : ""}
                    {profile.progressions[selectedTreeChain]?.best_hold_sec
                      ? ` ${profile.progressions[selectedTreeChain].best_hold_sec}s hold`
                      : ""}
                  </p>
                )}
              </div>
            </div>
          </GlassCard>
        </div>
      )}

      {/* ═══════════════════ TAB 3: ANALÍTICA ═══════════════════ */}
      {tab === "analitica" && (
        <div className="space-y-5">
          {/* Top KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <GlassCard className="space-y-1">
              <p className="text-[10px] uppercase tracking-wider text-subtle">Sesiones (30 días)</p>
              <p className="text-2xl font-bold font-mono text-ink">{analytics.totalSessions30d}</p>
              <p className="text-[11px] text-muted">Esta semana: {analytics.thisWeekSessions}</p>
            </GlassCard>
            <GlassCard className="space-y-1">
              <p className="text-[10px] uppercase tracking-wider text-subtle">Racha activa</p>
              <p className="text-2xl font-bold font-mono text-primary-bright">
                {analytics.currentStreakWeeks}
                <span className="text-xs font-normal text-muted ml-1">sem</span>
              </p>
              <p className="text-[11px] text-muted">Semanas consecutivas</p>
            </GlassCard>
            <GlassCard className="space-y-1">
              <p className="text-[10px] uppercase tracking-wider text-subtle">Tiempo esta semana</p>
              <p className="text-2xl font-bold font-mono text-ink">
                {analytics.thisWeekMinutes}
                <span className="text-xs font-normal text-muted ml-1">min</span>
              </p>
              <p className="text-[11px] text-muted">
                Calist. {analytics.thisWeekCalisthenics} · MTB {analytics.thisWeekMtb}
              </p>
            </GlassCard>
            <GlassCard className="space-y-1">
              <p className="text-[10px] uppercase tracking-wider text-subtle inline-flex items-center gap-1">
                <Mountain size={11} aria-hidden="true" /> Desnivel MTB (30d)
              </p>
              <p className="text-2xl font-bold font-mono text-info">
                +{analytics.mtb.elevationM30d}
                <span className="text-xs font-normal text-muted ml-0.5">m</span>
              </p>
              <p className="text-[11px] text-muted">{analytics.mtb.distanceKm30d} km acumulados</p>
            </GlassCard>
          </div>

          {/* Primary Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <ConsistencyHeatmap cells={analytics.heatmap84d} />
            <WeeklyVolumeLoadChart series={analytics.weeklySeries8w} />
          </div>

          {/* MTB Telemetry + Body Balance + Weekly Muscle Stimulus */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-4">
              <MtbTelemetryCard mtb={analytics.mtb} />
            </div>
            <div className="lg:col-span-4">
              <BodyBalanceChart
                balance={analytics.balance14d}
                alerts={analytics.balanceAlerts}
              />
            </div>
            <GlassCard className="lg:col-span-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-ink">
                  Estímulo y fatiga (7 días)
                </h3>
                <span className="tag tag--muted">Mapa corporal</span>
              </div>
              <MuscleMapSvg
                primary={analytics.muscleStimulus7d.primary}
                secondary={analytics.muscleStimulus7d.secondary}
                fatigued={analytics.muscleStimulus7d.fatigued}
                showLegend
              />
              {analytics.muscleStimulus7d.primary.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-1">
                  {analytics.muscleStimulus7d.primary.map((m) => (
                    <span key={m} className="tag tag--accent">
                      {MUSCLE_LABELS[m]}
                    </span>
                  ))}
                </div>
              )}
            </GlassCard>
          </div>
        </div>
      )}

      {/* ═══════════════════ TAB 4: HISTORIAL ═══════════════════ */}
      {tab === "historial" && (
        <GlassCard className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-ink">Bitácora de sesiones</h2>
              <p className="text-xs text-subtle">
                Todas tus sesiones de calistenia, MTB, movilidad y caminata.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(["all", "calisthenics", "mtb", "mobility", "walk"] as const).map((f) => {
                const active = historyFilter === f;
                return (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setHistoryFilter(f)}
                    className={`rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                      active
                        ? "border-primary bg-primary text-on-primary"
                        : "border-line bg-surface-soft text-muted hover:text-ink"
                    }`}
                  >
                    {f === "all" ? `Todas (${logs.length})` : DISCIPLINE_META[f].label}
                  </button>
                );
              })}
            </div>
          </div>

          {filteredHistory.length === 0 ? (
            <p className="text-sm text-subtle text-center py-8">
              No hay sesiones registradas en este filtro todavía.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {filteredHistory.map((e) => {
                const disc = inferDiscipline(e);
                const meta = DISCIPLINE_META[disc];
                const mtb = e.details?.mtb;
                const cal = e.details?.calisthenics;
                return (
                  <li
                    key={e.id}
                    className="rounded-xl border border-line bg-sunken px-3.5 py-3 space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${meta.badgeClass}`}
                          >
                            {disciplineIcon(disc, 11)}
                            {meta.label}
                          </span>
                          <span className="text-xs font-mono text-muted">
                            {e.date} · {e.minutes} min · RPE {e.rpe}/10
                          </span>
                        </div>
                        <p className="text-sm font-semibold text-ink">
                          {e.session_title ||
                            (e.walk_only
                              ? "Caminata"
                              : e.circuit_done
                                ? "Circuito de calistenia"
                                : "Sesión de cuerpo")}
                        </p>
                      </div>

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
                        className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-danger-text hover:bg-danger-soft transition shrink-0"
                      >
                        <Trash2 size={13} aria-hidden="true" />
                        Borrar
                      </button>
                    </div>

                    {/* Structured details badges */}
                    {(mtb || (cal && cal.total_sets > 0)) && (
                      <div className="flex flex-wrap gap-1.5 text-[11px] font-mono text-muted">
                        {mtb && (
                          <>
                            <span className="rounded-md border border-line bg-surface-raised px-2 py-0.5">
                              {mtb.distance_km} km
                            </span>
                            <span className="rounded-md border border-line bg-surface-raised px-2 py-0.5 text-info">
                              +{mtb.elevation_m} m
                            </span>
                            <span className="rounded-md border border-line bg-surface-raised px-2 py-0.5 capitalize">
                              {mtb.terrain}
                            </span>
                          </>
                        )}
                        {cal && cal.total_sets > 0 && (
                          <>
                            <span className="rounded-md border border-line bg-surface-raised px-2 py-0.5 text-primary-bright">
                              {cal.total_sets} series
                            </span>
                            {cal.total_reps > 0 && (
                              <span className="rounded-md border border-line bg-surface-raised px-2 py-0.5">
                                {cal.total_reps} reps
                              </span>
                            )}
                            {cal.total_hold_seconds > 0 && (
                              <span className="rounded-md border border-line bg-surface-raised px-2 py-0.5">
                                {cal.total_hold_seconds}s holds
                              </span>
                            )}
                          </>
                        )}
                      </div>
                    )}

                    {e.notes && <p className="text-xs text-muted">{e.notes}</p>}
                  </li>
                );
              })}
            </ul>
          )}
        </GlassCard>
      )}

      {/* Guided Live Workout Modal */}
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
