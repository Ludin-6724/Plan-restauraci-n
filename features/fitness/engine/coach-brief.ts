import type {
  BodyMetricEntry,
  ExerciseLog,
  FitnessProfile,
  FitnessRaceGoal,
  MovementChainId,
  WeightUnit,
} from "@/lib/types";
import { MOVEMENT_CHAINS } from "../data/catalog";
import { computeFitnessAnalytics } from "./analytics";
import { computeBodyMetricsSummary, formatWeight, formatWeightDelta } from "./body-metrics";
import { evaluateRaceReadiness, pickPrimaryActiveRace } from "./race-readiness";
import { inferDiscipline, recommendTodaySession } from "./recommendation";

function safeProfile(raw?: Partial<FitnessProfile> | null): FitnessProfile {
  const now = "2026-01-01T00:00:00.000Z";
  const chains: MovementChainId[] = ["push", "dip_vertical", "pull", "legs", "core", "mobility"];
  const progressions = Object.fromEntries(
    chains.map((c) => [
      c,
      {
        level: Math.max(
          1,
          Math.min(5, Number(raw?.progressions?.[c]?.level) || (c === "push" ? 2 : 1))
        ),
        best_reps: raw?.progressions?.[c]?.best_reps,
        best_hold_sec: raw?.progressions?.[c]?.best_hold_sec,
        updated_at: raw?.progressions?.[c]?.updated_at ?? now,
      },
    ])
  ) as FitnessProfile["progressions"];

  return {
    weekly_goal_sessions: Math.max(1, Math.min(7, Number(raw?.weekly_goal_sessions) || 5)),
    calisthenics_target: Math.max(0, Math.min(7, Number(raw?.calisthenics_target ?? 3))),
    mtb_target: Math.max(0, Math.min(7, Number(raw?.mtb_target ?? 2))),
    split_mode:
      raw?.split_mode === "hybrid_ul" || raw?.split_mode === "full_body"
        ? raw.split_mode
        : "hybrid_ppl",
    weight_unit: raw?.weight_unit === "kg" ? "kg" : "lb",
    equipment: {
      pullup_bar: Boolean(raw?.equipment?.pullup_bar),
      dip_bars: Boolean(raw?.equipment?.dip_bars),
      rings: Boolean(raw?.equipment?.rings),
      bands: Boolean(raw?.equipment?.bands),
    },
    progressions,
    rotation_offset: Number(raw?.rotation_offset) || 0,
  };
}

/**
 * Pure server-safe deterministic snapshot used by Colibrí to coach the user on
 * what they have done, what they missed, weight/relative strength, and race readiness.
 */
export function buildFitnessCoachSnapshot(params: {
  logs: ExerciseLog[];
  bodyMetrics: BodyMetricEntry[];
  raceGoals: FitnessRaceGoal[];
  profile?: Partial<FitnessProfile> | null;
  todayIso: string;
}): string {
  const profile = safeProfile(params.profile);
  const unit: WeightUnit = profile.weight_unit ?? "lb";
  const logs = Array.isArray(params.logs) ? params.logs : [];
  const activeRace = pickPrimaryActiveRace(params.raceGoals, params.todayIso);

  const analytics = computeFitnessAnalytics(logs, params.todayIso);
  const reco = recommendTodaySession(logs, profile, params.todayIso, activeRace);
  const body = computeBodyMetricsSummary(params.bodyMetrics, logs, profile, params.todayIso);
  const raceEval = activeRace ? evaluateRaceReadiness(activeRace, logs, params.todayIso) : null;

  const lastSessionDate =
    logs.length > 0 ? [...logs].sort((a, b) => b.date.localeCompare(a.date))[0].date : "ninguna";

  const progSummary = MOVEMENT_CHAINS.map(
    (c) => `${c.shortTitle}:N${profile.progressions[c.id]?.level ?? 1}`
  ).join(", ");

  const lines: string[] = [
    "FITNESS_COACH_SNAPSHOT:",
    `- Semana actual: ${analytics.thisWeekSessions}/${profile.weekly_goal_sessions} sesiones (${analytics.thisWeekMinutes} min · Calistenia ${analytics.thisWeekCalisthenics}/${profile.calisthenics_target} · MTB ${analytics.thisWeekMtb}/${profile.mtb_target}) | Racha: ${analytics.currentStreakWeeks} sem | Última sesión: ${lastSessionDate}`,
    `- Últimos 30 días: ${analytics.totalSessions30d} sesiones | MTB: ${analytics.mtb.rides30d} salidas, ${analytics.mtb.distanceKm30d} km, +${analytics.mtb.elevationM30d} m (Base Z2 ${analytics.mtb.zone2SharePct}% / Intenso ${analytics.mtb.intenseSharePct}%)`,
    `- Balance 14 días (pts): ${analytics.balance14d.map((b) => `${b.label}=${b.score}`).join(", ")}`,
    `- Progresiones calistenia: ${progSummary}`,
    `- Recomendación hoy: ${reco.routine.template.name} (${reco.routine.template.estimatedMinutes}m) — ${reco.reason}`,
  ];

  if (reco.mtbFatigue.active && reco.mtbFatigue.reason) {
    lines.push(`- Alerta fatiga MTB: ${reco.mtbFatigue.reason}`);
  }
  if (analytics.balanceAlerts.length > 0) {
    lines.push(`- Brechas/desbalances detectados: ${analytics.balanceAlerts.join(" | ")}`);
  }
  if (reco.readyToLevelUp.length > 0) {
    lines.push(
      `- Listo para subir nivel: ${reco.readyToLevelUp.map((r) => `${r.currentName} -> ${r.nextName}`).join("; ")}`
    );
  }
  if (body.currentWeightKg !== null) {
    const deltaStr =
      body.delta30dKg !== null ? ` (30d: ${formatWeightDelta(body.delta30dKg, unit)})` : "";
    lines.push(
      `- Peso corporal: ${formatWeight(body.currentWeightKg, unit)}${deltaStr} | Nivel medio calistenia: N${body.avgCalisthenicsLevel}/5 | Trabajo vertical MTB 30d: ${body.mtbClimbingWork30dKj} kJ`
    );
    if (body.healthAlert) lines.push(`- Aviso peso: ${body.healthAlert}`);
  } else {
    lines.push("- Peso corporal: sin registros aún");
  }

  if (raceEval) {
    lines.push(
      `- Competencia activa: "${raceEval.goal.title}" el ${raceEval.goal.race_date} (faltan ${raceEval.daysRemaining} días, fase=${raceEval.phaseMeta.shortLabel}, meta=${raceEval.goal.target_distance_km} km / +${raceEval.goal.target_elevation_m} m) | Preparación=${raceEval.readinessScore}/100 | Tirada más larga 30d=${raceEval.longestRideKm30d} km (${raceEval.distanceCoveragePct}%) | Desnivel máx 30d=+${raceEval.maxRideElevation30d} m (${raceEval.elevationCoveragePct}%) | Promedio sem=+${raceEval.weeklyElevationAvg30d} m/sem`
    );
    lines.push(`- Prioridades carrera esta semana: ${raceEval.weeklyActions.join(" | ")}`);
  } else {
    lines.push("- Competencia activa: ninguna configurada");
  }

  return lines.join("\n");
}

export function formatExerciseContextLine(e: ExerciseLog): string {
  const disc = inferDiscipline(e);
  const label = e.session_title || (disc === "mtb" ? "MTB" : disc === "calisthenics" ? "Calistenia" : disc);
  const mtbExtra = e.details?.mtb
    ? `, ${e.details.mtb.distance_km}km, +${e.details.mtb.elevation_m}m${e.details.mtb.avg_hr_bpm ? `, ${e.details.mtb.avg_hr_bpm}ppm` : ""}${e.details.mtb.avg_speed_kmh ? `, ${e.details.mtb.avg_speed_kmh}km/h` : ""}`
    : "";
  const calExtra =
    e.details?.calisthenics && e.details.calisthenics.total_sets > 0
      ? `, ${e.details.calisthenics.total_sets} series`
      : "";
  return `- ${e.date}: ${label} (${e.minutes}m${mtbExtra}${calExtra}, RPE ${e.rpe})${e.notes ? ` · ${e.notes}` : ""}`;
}
