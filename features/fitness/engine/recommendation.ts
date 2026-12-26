import type {
  ExerciseDiscipline,
  ExerciseLog,
  FitnessProfile,
  FitnessRaceGoal,
  MovementChainId,
} from "@/lib/types";
import {
  getExerciseAtLevel,
  MOVEMENT_CHAINS,
  resolveRoutineForProfile,
  ROUTINE_BY_ID,
  ROUTINE_TEMPLATES,
  splitRotationIds,
} from "../data/catalog";
import type {
  DailyRecommendation,
  MtbFatigueSignal,
  ProgressionReadySignal,
  RoutineTemplate,
} from "../types";
import { daysUntilIso } from "./race-readiness";

export function inferDiscipline(log: ExerciseLog): ExerciseDiscipline {
  if (log.discipline && log.discipline !== "other") return log.discipline;
  if (log.details?.mtb) return "mtb";
  if (log.details?.calisthenics) {
    return log.details.calisthenics.focus === "mobility" ? "mobility" : "calisthenics";
  }
  const text = `${log.session_title ?? ""} ${log.notes ?? ""}`.toLowerCase();
  if (/\b(mtb|bici|bicicleta|ciclismo|rodada|sendero|trail|pedaleo)\b/.test(text)) {
    return "mtb";
  }
  if (/\b(movilidad|estiramiento|yoga|descompresion|descompresión|foam)\b/.test(text)) {
    return "mobility";
  }
  if (log.walk_only) return "walk";
  if (log.circuit_done || /\b(calistenia|dominadas|flexiones|fondos|circuito)\b/.test(text)) {
    return "calisthenics";
  }
  return log.discipline ?? "other";
}

function daysBetweenISO(olderIso: string, newerIso: string): number {
  const [y1, m1, d1] = olderIso.split("-").map(Number);
  const [y2, m2, d2] = newerIso.split("-").map(Number);
  if (!y1 || !y2) return 999;
  const t1 = Date.UTC(y1, (m1 || 1) - 1, d1 || 1);
  const t2 = Date.UTC(y2, (m2 || 1) - 1, d2 || 1);
  return Math.round((t2 - t1) / 86_400_000);
}

/**
 * Detects whether the athlete has elevated leg/joint fatigue from a recent MTB ride
 * within the last 48h (today or yesterday) so we avoid stacking heavy single-leg work.
 */
export function detectMtbFatigue(logs: ExerciseLog[], todayIso: string): MtbFatigueSignal {
  const recentMtb = logs
    .filter((l) => inferDiscipline(l) === "mtb")
    .map((l) => ({ log: l, deltaDays: daysBetweenISO(l.date, todayIso) }))
    .filter((x) => x.deltaDays >= 0 && x.deltaDays <= 1)
    .sort((a, b) => a.deltaDays - b.deltaDays);

  for (const { log, deltaDays } of recentMtb) {
    const elev = log.details?.mtb?.elevation_m ?? 0;
    const dist = log.details?.mtb?.distance_km ?? 0;
    const rideType = log.details?.mtb?.ride_type;
    const heavy =
      log.rpe >= 7 ||
      log.minutes >= 75 ||
      elev >= 400 ||
      dist >= 20 ||
      rideType === "intervals" ||
      rideType === "long_ride" ||
      rideType === "tech";

    if (heavy) {
      const when = deltaDays === 0 ? "hoy" : "ayer";
      const metrics: string[] = [];
      if (dist > 0) metrics.push(`${dist} km`);
      if (elev > 0) metrics.push(`+${elev} m`);
      if (log.minutes > 0) metrics.push(`${log.minutes} min`);
      metrics.push(`RPE ${log.rpe}`);
      return {
        active: true,
        hoursSinceRide: deltaDays === 0 ? 6 : 24,
        lastRideDate: log.date,
        reason: `Detectamos una rodada MTB exigente ${when} (${metrics.join(" · ")}). Priorizamos tren superior o descompresión para proteger piernas y rodillas.`,
      };
    }
  }

  return {
    active: false,
    hoursSinceRide: null,
    lastRideDate: null,
    reason: null,
  };
}

/**
 * Evaluates whether any movement chain has met its unlock threshold in recent logs
 * or stored personal records.
 */
export function detectProgressionReadiness(
  logs: ExerciseLog[],
  profile: FitnessProfile
): ProgressionReadySignal[] {
  const ready: ProgressionReadySignal[] = [];

  for (const chain of MOVEMENT_CHAINS) {
    const chainId: MovementChainId = chain.id;
    const state = profile.progressions[chainId];
    const currentLevel = state?.level ?? 1;
    if (currentLevel >= 5) continue;

    const currentEx = getExerciseAtLevel(chainId, currentLevel);
    const nextEx = getExerciseAtLevel(chainId, currentLevel + 1);
    const thr = currentEx.unlockThreshold;

    // Check recent guided logs first
    let metByLog = false;
    let reason = "";

    for (const log of logs.slice(0, 20)) {
      const sets = log.details?.calisthenics?.sets;
      if (!sets?.length) continue;
      for (const s of sets) {
        if (s.chain_id !== chainId || s.level !== currentLevel) continue;
        const rpeOk = (s.rpe ?? log.rpe ?? 7) <= thr.maxRpe;
        if (!rpeOk || s.sets_done < thr.sets) continue;
        if (thr.reps && (s.reps_per_set ?? 0) >= thr.reps) {
          metByLog = true;
          reason = `Completaste ${s.sets_done}×${s.reps_per_set} con RPE ${s.rpe ?? log.rpe}`;
          break;
        }
        if (thr.holdSec && (s.hold_seconds ?? 0) >= thr.holdSec) {
          metByLog = true;
          reason = `Sostuviste ${s.sets_done}×${s.hold_seconds}s con RPE ${s.rpe ?? log.rpe}`;
          break;
        }
      }
      if (metByLog) break;
    }

    // Also check stored PRs if user recorded them directly
    if (!metByLog) {
      if (thr.reps && (state?.best_reps ?? 0) >= thr.reps) {
        metByLog = true;
        reason = `Tu mejor marca (${state.best_reps} reps) ya supera el umbral de nivel ${currentLevel}`;
      } else if (thr.holdSec && (state?.best_hold_sec ?? 0) >= thr.holdSec) {
        metByLog = true;
        reason = `Tu mejor marca (${state.best_hold_sec}s) ya supera el umbral de nivel ${currentLevel}`;
      }
    }

    if (metByLog) {
      ready.push({
        chainId,
        currentLevel,
        nextLevel: currentLevel + 1,
        currentName: currentEx.name,
        nextName: nextEx.name,
        reason,
      });
    }
  }

  return ready;
}

/**
 * Computes today's recommended calisthenics/mobility session using the user's split,
 * most recent completed calisthenics routines, manual rotation offset, MTB fatigue guard,
 * and active competition tapering protection.
 */
export function recommendTodaySession(
  logs: ExerciseLog[],
  profile: FitnessProfile,
  todayIso: string,
  activeRaceGoal?: FitnessRaceGoal | null
): DailyRecommendation {
  const sorted = [...logs].sort((a, b) => b.date.localeCompare(a.date));
  const mtbFatigue = detectMtbFatigue(sorted, todayIso);
  const readyToLevelUp = detectProgressionReadiness(sorted, profile);

  const cycleIds = splitRotationIds(profile.split_mode);
  const lastCalLog = sorted.find(
    (l) => l.routine_id && cycleIds.includes(l.routine_id)
  );
  const lastIdx = lastCalLog?.routine_id ? cycleIds.indexOf(lastCalLog.routine_id) : -1;
  const baseNextIdx = lastIdx >= 0 ? (lastIdx + 1) % cycleIds.length : 0;
  let targetIdx = (baseNextIdx + (profile.rotation_offset ?? 0)) % cycleIds.length;
  let template: RoutineTemplate = ROUTINE_BY_ID[cycleIds[targetIdx]] ?? ROUTINE_TEMPLATES[0];

  let reason = `Siguiente bloque en tu rotación (${template.shortLabel}).`;

  const daysToRace =
    activeRaceGoal && activeRaceGoal.status === "active"
      ? daysUntilIso(todayIso, activeRaceGoal.race_date)
      : null;
  const inRaceTaper = daysToRace !== null && daysToRace >= 0 && daysToRace <= 10;

  if (inRaceTaper && template.isLegHeavy) {
    const taperTemplate = ROUTINE_BY_ID["cal-post-mtb"] ?? ROUTINE_TEMPLATES[0];
    template = taperTemplate;
    reason = `Modo Tapering (${daysToRace === 0 ? "hoy es la competencia" : `faltan ${daysToRace} días para «${activeRaceGoal!.title}»`}): evitamos pierna pesada y priorizamos «${taperTemplate.shortLabel}» para llegar fresco.`;
  } else if (mtbFatigue.active && template.isLegHeavy) {
    const safeId =
      cycleIds.find((id, i) => i !== targetIdx && !ROUTINE_BY_ID[id]?.isLegHeavy) ??
      "cal-push-core";
    const safeTemplate = ROUTINE_BY_ID[safeId] ?? ROUTINE_TEMPLATES[0];
    template = safeTemplate;
    targetIdx = cycleIds.indexOf(safeId);
    reason = `Ajustado a «${safeTemplate.shortLabel}» por fatiga reciente de MTB: protege tus piernas y aprovecha para avanzar en tren superior.`;
  } else if (mtbFatigue.active && !template.isLegHeavy) {
    reason = `Excelente encaje post-MTB: «${template.shortLabel}» suma progreso sin interferir con la recuperación de piernas.`;
  } else if (lastCalLog?.routine_id) {
    const prevName = ROUTINE_BY_ID[lastCalLog.routine_id]?.shortLabel ?? "sesión anterior";
    reason = `Después de «${prevName}», toca «${template.shortLabel}» para mantener balance corporal.`;
  }

  const routine = resolveRoutineForProfile(template, profile);
  const alternativeTemplates = ROUTINE_TEMPLATES.filter((t) => t.id !== template.id);

  return {
    routine,
    reason,
    mtbFatigue,
    readyToLevelUp,
    alternativeTemplates,
    splitMode: profile.split_mode,
  };
}
