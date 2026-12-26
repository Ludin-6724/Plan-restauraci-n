import type {
  BodyMetricEntry,
  ExerciseLog,
  FitnessProfile,
  WeightUnit,
} from "@/lib/types";
import { toLocalISODate } from "@/lib/plan-calendar";
import { MOVEMENT_CHAINS } from "../data/catalog";
import { inferDiscipline } from "./recommendation";

export const KG_TO_LB = 2.2046226218;

export function kgToLb(kg: number): number {
  return Math.round(kg * KG_TO_LB * 10) / 10;
}

export function lbToKg(lb: number): number {
  return Math.round((lb / KG_TO_LB) * 100) / 100;
}

export function displayWeightValue(kg: number, unit: WeightUnit): number {
  return unit === "lb" ? kgToLb(kg) : Math.round(kg * 10) / 10;
}

export function formatWeight(kg: number, unit: WeightUnit): string {
  return `${displayWeightValue(kg, unit).toFixed(1)} ${unit}`;
}

export function formatWeightDelta(deltaKg: number, unit: WeightUnit): string {
  const val = unit === "lb" ? deltaKg * KG_TO_LB : deltaKg;
  const rounded = Math.round(val * 10) / 10;
  const sign = rounded > 0 ? "+" : "";
  return `${sign}${rounded.toFixed(1)} ${unit}`;
}

function parseIsoLocal(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function addDaysIso(iso: string, delta: number): string {
  const dt = parseIsoLocal(iso);
  dt.setDate(dt.getDate() + delta);
  return toLocalISODate(dt);
}

/** Mechanical leverage factor for bodyweight moved per calisthenics progression level */
const LEVERAGE_FACTOR_BY_LEVEL: Record<number, number> = {
  1: 0.52,
  2: 0.66,
  3: 0.78,
  4: 0.88,
  5: 0.98,
};

export interface WeightSeriesPoint {
  id: string;
  date: string;
  weightKg: number;
  rollingAvgKg: number;
}

export interface BodyMetricsSummary {
  latest: BodyMetricEntry | null;
  currentWeightKg: number | null;
  rollingAvg7dKg: number | null;
  delta30dKg: number | null;
  weeklyRateKg: number | null;
  series90d: WeightSeriesPoint[];
  /** Average progression level across the 6 calisthenics movement chains (1..5) */
  avgCalisthenicsLevel: number;
  /** Estimated effective bodyweight tonnage moved in the last 14 days (kg) */
  effectiveCalisthenicsTonnage14dKg: number;
  /** Gravitational climbing work in MTB over last 30 days (kJ = m * g * h / 1000) */
  mtbClimbingWork30dKj: number;
  /** Average meters climbed per km over last 30d MTB rides */
  mtbGradientMeterPerKm: number;
  healthAlert: string | null;
  insight: string;
}

export function computeBodyMetricsSummary(
  metrics: BodyMetricEntry[] | undefined,
  logs: ExerciseLog[] | undefined,
  profile: FitnessProfile,
  todayIso: string
): BodyMetricsSummary {
  const safeMetrics = [...(metrics ?? [])]
    .filter((m) => Number.isFinite(m.weight_kg) && m.weight_kg >= 25 && m.weight_kg <= 300)
    .sort((a, b) => a.date.localeCompare(b.date));
  const safeLogs = Array.isArray(logs) ? logs : [];

  const latest = safeMetrics.length > 0 ? safeMetrics[safeMetrics.length - 1] : null;
  const currentWeightKg = latest ? latest.weight_kg : null;

  const cutoff90d = addDaysIso(todayIso, -89);
  const cutoff30d = addDaysIso(todayIso, -29);
  const cutoff14d = addDaysIso(todayIso, -13);
  const cutoff7d = addDaysIso(todayIso, -6);

  const in90d = safeMetrics.filter((m) => m.date >= cutoff90d && m.date <= todayIso);

  // Build 90d series with 7-day rolling average at each measurement
  const series90d: WeightSeriesPoint[] = in90d.map((pt, idx) => {
    const windowStart = addDaysIso(pt.date, -6);
    const windowPts = in90d.slice(0, idx + 1).filter((p) => p.date >= windowStart);
    const avg =
      windowPts.reduce((acc, p) => acc + p.weight_kg, 0) / Math.max(1, windowPts.length);
    return {
      id: pt.id,
      date: pt.date,
      weightKg: pt.weight_kg,
      rollingAvgKg: Math.round(avg * 100) / 100,
    };
  });

  const recent7d = safeMetrics.filter((m) => m.date >= cutoff7d && m.date <= todayIso);
  const rollingAvg7dKg =
    recent7d.length > 0
      ? Math.round(
          (recent7d.reduce((acc, m) => acc + m.weight_kg, 0) / recent7d.length) * 100
        ) / 100
      : currentWeightKg;

  // 30-day delta comparing oldest point in [today-35d, today-7d] vs latest
  const olderCandidates = safeMetrics.filter(
    (m) => m.date >= addDaysIso(todayIso, -35) && m.date < (latest?.date ?? todayIso)
  );
  let delta30dKg: number | null = null;
  let weeklyRateKg: number | null = null;
  if (latest && olderCandidates.length > 0) {
    const baseline = olderCandidates[0];
    delta30dKg = Math.round((latest.weight_kg - baseline.weight_kg) * 100) / 100;
    const daysDiff = Math.max(
      1,
      Math.round(
        (parseIsoLocal(latest.date).getTime() - parseIsoLocal(baseline.date).getTime()) /
          86_400_000
      )
    );
    if (daysDiff >= 5) {
      weeklyRateKg = Math.round((delta30dKg / (daysDiff / 7)) * 100) / 100;
    }
  }

  // Average calisthenics level
  const levelSum = MOVEMENT_CHAINS.reduce(
    (acc, c) => acc + (profile.progressions[c.id]?.level ?? 1),
    0
  );
  const avgCalisthenicsLevel = Math.round((levelSum / MOVEMENT_CHAINS.length) * 10) / 10;

  // Calisthenics effective tonnage (last 14 days)
  const weightForCalc = rollingAvg7dKg ?? currentWeightKg ?? 0;
  let effectiveCalisthenicsTonnage14dKg = 0;
  if (weightForCalc > 0) {
    for (const log of safeLogs) {
      if (log.date < cutoff14d || log.date > todayIso) continue;
      const sets = log.details?.calisthenics?.sets;
      if (sets?.length) {
        for (const s of sets) {
          const factor = LEVERAGE_FACTOR_BY_LEVEL[s.level] ?? 0.65;
          const workUnits = s.reps_per_set
            ? s.sets_done * s.reps_per_set
            : s.hold_seconds
              ? s.sets_done * Math.max(1, Math.round(s.hold_seconds / 5))
              : s.sets_done * 8;
          effectiveCalisthenicsTonnage14dKg += weightForCalc * factor * workUnits;
        }
      } else if (inferDiscipline(log) === "calisthenics") {
        // Fallback estimate for quick-logged calisthenics without granular sets
        const approxReps = Math.round((log.minutes || 25) * 1.6);
        effectiveCalisthenicsTonnage14dKg += weightForCalc * 0.65 * approxReps;
      }
    }
  }
  effectiveCalisthenicsTonnage14dKg = Math.round(effectiveCalisthenicsTonnage14dKg);

  // MTB Climbing potential work over last 30 days: m * g * h (with ~13 kg bike+gear)
  let totalElev30d = 0;
  let totalDist30d = 0;
  for (const log of safeLogs) {
    if (log.date < cutoff30d || log.date > todayIso) continue;
    if (inferDiscipline(log) !== "mtb") continue;
    totalElev30d += log.details?.mtb?.elevation_m ?? 0;
    totalDist30d += log.details?.mtb?.distance_km ?? 0;
  }
  const mtbGradientMeterPerKm =
    totalDist30d > 0 ? Math.round((totalElev30d / totalDist30d) * 10) / 10 : 0;
  const systemMassKg = weightForCalc > 0 ? weightForCalc + 13 : 0;
  const mtbClimbingWork30dKj =
    systemMassKg > 0 && totalElev30d > 0
      ? Math.round((systemMassKg * 9.81 * totalElev30d) / 1000)
      : 0;

  let healthAlert: string | null = null;
  if (weeklyRateKg !== null && weeklyRateKg < -1.0) {
    healthAlert =
      "Ritmo de descenso rápido (> 1 kg/sem): cuida proteína y carbohidratos antes de MTB para no perder fuerza en calistenia.";
  }

  let insight = "Registra tu peso actual para calcular tu fuerza relativa en calistenia y trabajo de escalada en MTB.";
  if (currentWeightKg !== null) {
    if (delta30dKg !== null && delta30dKg <= -0.5 && delta30dKg >= -3.0) {
      insight =
        "Tendencia limpia a la baja: mejora directamente tu relación fuerza-peso en dominadas y subidas largas de MTB.";
    } else if (delta30dKg !== null && delta30dKg > 1.0) {
      insight =
        "Ligero aumento de peso en 30 días: si estás ganando fuerza en progresiones, verifica cómo se sienten las subidas técnicas.";
    } else {
      insight =
        "Peso estable: excelente base para consolidar progresiones de calistenia y sostener volumen MTB.";
    }
  }

  return {
    latest,
    currentWeightKg,
    rollingAvg7dKg,
    delta30dKg,
    weeklyRateKg,
    series90d,
    avgCalisthenicsLevel,
    effectiveCalisthenicsTonnage14dKg,
    mtbClimbingWork30dKj,
    mtbGradientMeterPerKm,
    healthAlert,
    insight,
  };
}
