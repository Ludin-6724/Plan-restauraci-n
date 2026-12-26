import type {
  ExerciseDiscipline,
  ExerciseLog,
  MtbRideType,
  MtbTerrain,
} from "@/lib/types";
import { toLocalISODate, weekStartISO } from "@/lib/plan-calendar";
import { EXERCISE_BY_ID } from "../data/catalog";
import { detectMtbFatigue, inferDiscipline } from "./recommendation";
import type {
  BodyBalanceEntry,
  FitnessAnalyticsSummary,
  HeatmapDayCell,
  MtbSummaryMetrics,
  MuscleGroup,
  WeeklyVolumePoint,
} from "../types";

function parseIsoLocal(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function addDaysIso(iso: string, delta: number): string {
  const dt = parseIsoLocal(iso);
  dt.setDate(dt.getDate() + delta);
  return toLocalISODate(dt);
}

function shortWeekLabel(weekStart: string): string {
  const dt = parseIsoLocal(weekStart);
  const months = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
  return `${dt.getDate()} ${months[dt.getMonth()] ?? ""}`;
}

export function computeFitnessAnalytics(
  logs: ExerciseLog[],
  todayIso: string
): FitnessAnalyticsSummary {
  const safeLogs = Array.isArray(logs) ? logs : [];

  // Index logs by date for O(1) lookup
  const byDate = new Map<string, ExerciseLog[]>();
  for (const log of safeLogs) {
    const arr = byDate.get(log.date) ?? [];
    arr.push(log);
    byDate.set(log.date, arr);
  }

  // 1. 12-week (84-day) Consistency Heatmap ending on todayIso
  const heatmap84d: HeatmapDayCell[] = [];
  for (let offset = 83; offset >= 0; offset--) {
    const date = addDaysIso(todayIso, -offset);
    const dayLogs = byDate.get(date) ?? [];
    let minutes = 0;
    let load = 0;
    const discMinutes: Partial<Record<ExerciseDiscipline, number>> = {};

    for (const l of dayLogs) {
      const m = Math.max(0, l.minutes || 0);
      const rpe = Math.max(1, Math.min(10, l.rpe || 5));
      minutes += m;
      load += m * rpe;
      const d = inferDiscipline(l);
      discMinutes[d] = (discMinutes[d] ?? 0) + (m || 1);
    }

    let dominantDiscipline: ExerciseDiscipline | null = null;
    let maxDisc = 0;
    for (const [disc, val] of Object.entries(discMinutes) as [ExerciseDiscipline, number][]) {
      if (val > maxDisc) {
        maxDisc = val;
        dominantDiscipline = disc;
      }
    }

    let intensity: 0 | 1 | 2 | 3 | 4 = 0;
    if (dayLogs.length > 0) {
      if (load >= 450 || minutes >= 75) intensity = 4;
      else if (load >= 250 || minutes >= 45) intensity = 3;
      else if (load >= 120 || minutes >= 25) intensity = 2;
      else intensity = 1;
    }

    heatmap84d.push({
      date,
      minutes,
      load,
      sessions: dayLogs.length,
      dominantDiscipline,
      intensity,
    });
  }

  // 2. 8-Week Volume + Load Series
  const currentWeekStart = weekStartISO(todayIso);
  const weekStarts: string[] = [];
  for (let w = 7; w >= 0; w--) {
    weekStarts.push(addDaysIso(currentWeekStart, -w * 7));
  }

  const weeklyMap = new Map<string, WeeklyVolumePoint>();
  for (const ws of weekStarts) {
    weeklyMap.set(ws, {
      weekStart: ws,
      label: shortWeekLabel(ws),
      calisthenicsMin: 0,
      mtbMin: 0,
      mobilityMin: 0,
      walkMin: 0,
      otherMin: 0,
      totalMinutes: 0,
      totalLoad: 0,
      avgRpe: 0,
      sessions: 0,
    });
  }

  const rpeAccum = new Map<string, { sum: number; count: number }>();

  for (const log of safeLogs) {
    const ws = weekStartISO(log.date);
    const bucket = weeklyMap.get(ws);
    if (!bucket) continue;
    const min = Math.max(0, log.minutes || 0);
    const rpe = Math.max(0, Math.min(10, log.rpe || 0));
    const disc = inferDiscipline(log);
    if (disc === "calisthenics") bucket.calisthenicsMin += min;
    else if (disc === "mtb") bucket.mtbMin += min;
    else if (disc === "mobility") bucket.mobilityMin += min;
    else if (disc === "walk") bucket.walkMin += min;
    else bucket.otherMin += min;

    bucket.totalMinutes += min;
    bucket.totalLoad += min * (rpe || 5);
    bucket.sessions += 1;

    if (rpe > 0) {
      const acc = rpeAccum.get(ws) ?? { sum: 0, count: 0 };
      acc.sum += rpe;
      acc.count += 1;
      rpeAccum.set(ws, acc);
    }
  }

  const weeklySeries8w = weekStarts.map((ws) => {
    const pt = weeklyMap.get(ws)!;
    const acc = rpeAccum.get(ws);
    pt.avgRpe = acc && acc.count > 0 ? Math.round((acc.sum / acc.count) * 10) / 10 : 0;
    return pt;
  });

  // 3. MTB Telemetry (last 30d & all time)
  const cutoff30d = addDaysIso(todayIso, -29);
  const mtbLogsAll = safeLogs
    .filter((l) => inferDiscipline(l) === "mtb")
    .sort((a, b) => b.date.localeCompare(a.date));
  const mtbLogs30d = mtbLogsAll.filter((l) => l.date >= cutoff30d && l.date <= todayIso);

  const byRideType: Record<MtbRideType, number> = {
    zone2: 0,
    trail: 0,
    intervals: 0,
    long_ride: 0,
    tech: 0,
  };
  const byTerrain: Record<MtbTerrain, number> = {
    pista: 0,
    sendero: 0,
    tecnico: 0,
    mixto: 0,
  };

  let distanceKm30d = 0;
  let elevationM30d = 0;
  let minutes30d = 0;
  let z2Count = 0;
  let intenseCount = 0;

  for (const ride of mtbLogs30d) {
    distanceKm30d += ride.details?.mtb?.distance_km ?? 0;
    elevationM30d += ride.details?.mtb?.elevation_m ?? 0;
    minutes30d += ride.minutes || 0;
    const rt = ride.details?.mtb?.ride_type ?? (ride.rpe >= 7 ? "trail" : "zone2");
    const terr = ride.details?.mtb?.terrain ?? "mixto";
    byRideType[rt] = (byRideType[rt] ?? 0) + 1;
    byTerrain[terr] = (byTerrain[terr] ?? 0) + 1;
    if (rt === "zone2" || (rt === "long_ride" && ride.rpe <= 6)) z2Count += 1;
    else intenseCount += 1;
  }

  const totalTyped = z2Count + intenseCount;
  const mtb: MtbSummaryMetrics = {
    rides30d: mtbLogs30d.length,
    totalRides: mtbLogsAll.length,
    distanceKm30d: Math.round(distanceKm30d * 10) / 10,
    elevationM30d: Math.round(elevationM30d),
    minutes30d,
    zone2SharePct: totalTyped > 0 ? Math.round((z2Count / totalTyped) * 100) : 0,
    intenseSharePct: totalTyped > 0 ? Math.round((intenseCount / totalTyped) * 100) : 0,
    lastRideDate: mtbLogsAll[0]?.date ?? null,
    byRideType,
    byTerrain,
  };

  // 4. Body Balance (last 14 days) + Muscle Stimulus (last 7 days)
  const cutoff14d = addDaysIso(todayIso, -13);
  const cutoff7d = addDaysIso(todayIso, -6);

  const balanceScores: Record<BodyBalanceEntry["key"], number> = {
    push: 0,
    pull: 0,
    legs: 0,
    core: 0,
    mtb: 0,
    mobility: 0,
  };

  const primaryCounts = new Map<MuscleGroup, number>();
  const secondaryCounts = new Map<MuscleGroup, number>();

  for (const log of safeLogs) {
    if (log.date < cutoff14d || log.date > todayIso) continue;
    const disc = inferDiscipline(log);
    const in7d = log.date >= cutoff7d;

    if (disc === "mtb") {
      balanceScores.mtb += Math.max(1, Math.round((log.minutes || 30) / 20));
      if (in7d) {
        (["quads", "glutes", "calves"] as MuscleGroup[]).forEach((m) =>
          primaryCounts.set(m, (primaryCounts.get(m) ?? 0) + 2)
        );
        (["hamstrings", "forearms", "core", "lower_back"] as MuscleGroup[]).forEach((m) =>
          secondaryCounts.set(m, (secondaryCounts.get(m) ?? 0) + 1)
        );
      }
      continue;
    }

    if (disc === "mobility") {
      balanceScores.mobility += Math.max(1, Math.round((log.minutes || 15) / 15));
      if (in7d) {
        (["hip_flexors", "upper_back", "lower_back", "forearms"] as MuscleGroup[]).forEach((m) =>
          secondaryCounts.set(m, (secondaryCounts.get(m) ?? 0) + 1)
        );
      }
      continue;
    }

    if (disc === "walk") {
      balanceScores.legs += 0.5;
      continue;
    }

    // Calisthenics / circuit
    const cal = log.details?.calisthenics;
    if (cal?.sets?.length) {
      for (const s of cal.sets) {
        const weight = Math.max(1, s.sets_done);
        if (s.chain_id === "push" || s.chain_id === "dip_vertical") balanceScores.push += weight;
        else if (s.chain_id === "pull") balanceScores.pull += weight;
        else if (s.chain_id === "legs") balanceScores.legs += weight;
        else if (s.chain_id === "core") balanceScores.core += weight;
        else if (s.chain_id === "mobility") balanceScores.mobility += weight;

        if (in7d) {
          const ex = EXERCISE_BY_ID[s.exercise_id];
          if (ex) {
            ex.primaryMuscles.forEach((m) =>
              primaryCounts.set(m, (primaryCounts.get(m) ?? 0) + weight)
            );
            ex.secondaryMuscles.forEach((m) =>
              secondaryCounts.set(m, (secondaryCounts.get(m) ?? 0) + 1)
            );
          }
        }
      }
    } else if (cal?.focus) {
      if (cal.focus === "push") {
        balanceScores.push += 3;
        balanceScores.core += 1;
      } else if (cal.focus === "pull") {
        balanceScores.pull += 3;
        balanceScores.core += 1;
      } else if (cal.focus === "legs_core") {
        balanceScores.legs += 3;
        balanceScores.core += 2;
      } else if (cal.focus === "full_body") {
        balanceScores.push += 2;
        balanceScores.pull += 2;
        balanceScores.legs += 2;
        balanceScores.core += 2;
      } else if (cal.focus === "mobility") {
        balanceScores.mobility += 3;
      }
    } else if (disc === "calisthenics") {
      // Legacy circuit_done log: distribute evenly
      balanceScores.push += 1.5;
      balanceScores.legs += 1.5;
      balanceScores.core += 1;
      if (in7d) {
        (["chest", "quads", "core"] as MuscleGroup[]).forEach((m) =>
          primaryCounts.set(m, (primaryCounts.get(m) ?? 0) + 1)
        );
      }
    }
  }

  const maxBalance = Math.max(1, ...Object.values(balanceScores));
  const balanceLabels: Record<BodyBalanceEntry["key"], string> = {
    push: "Empuje",
    pull: "Tirón",
    legs: "Pierna",
    core: "Core",
    mtb: "Cardio MTB",
    mobility: "Movilidad",
  };
  const balance14d: BodyBalanceEntry[] = (
    ["push", "pull", "legs", "core", "mtb", "mobility"] as BodyBalanceEntry["key"][]
  ).map((key) => ({
    key,
    label: balanceLabels[key],
    score: Math.round(balanceScores[key] * 10) / 10,
    pct: Math.round((balanceScores[key] / maxBalance) * 100),
  }));

  const balanceAlerts: string[] = [];
  if (balanceScores.push >= 4 && balanceScores.pull < balanceScores.push * 0.5) {
    balanceAlerts.push(
      "Desbalance Empuje/Tirón: llevas mucho empuje y poco tirón en 14 días. Prioriza tu bloque de Tirón + Espalda."
    );
  }
  if (balanceScores.mtb >= 4 && balanceScores.mobility < 1) {
    balanceAlerts.push(
      "Has rodado en MTB sin sesiones de descompresión: agrega 15 min de Post-MTB (psoas, torácica y muñecas)."
    );
  }
  if (balanceScores.mtb === 0 && balanceScores.push + balanceScores.pull > 0) {
    balanceAlerts.push(
      "Sin salidas MTB en 14 días: una rodada Zona 2 de 45–60 min mantendrá tu base aeróbica."
    );
  }

  const mtbFatigue = detectMtbFatigue(safeLogs, todayIso);
  const fatigued: MuscleGroup[] = mtbFatigue.active
    ? ["quads", "hamstrings", "calves", "hip_flexors"]
    : [];
  const fatiguedSet = new Set(fatigued);
  const primary = [...primaryCounts.entries()]
    .filter(([m, c]) => c >= 1 && !fatiguedSet.has(m))
    .map(([m]) => m);
  const primarySet = new Set(primary);
  const secondary = [...secondaryCounts.entries()]
    .filter(([m, c]) => c >= 1 && !primarySet.has(m) && !fatiguedSet.has(m))
    .map(([m]) => m);

  // 5. Weekly counts & streak
  const thisWeekLogs = safeLogs.filter(
    (l) => l.date >= currentWeekStart && l.date <= addDaysIso(currentWeekStart, 6)
  );
  const thisWeekCalisthenics = thisWeekLogs.filter(
    (l) => inferDiscipline(l) === "calisthenics"
  ).length;
  const thisWeekMtb = thisWeekLogs.filter((l) => inferDiscipline(l) === "mtb").length;
  const thisWeekMinutes = thisWeekLogs.reduce((acc, l) => acc + (l.minutes || 0), 0);

  // Count consecutive weeks with >= 1 session
  let currentStreakWeeks = 0;
  for (let w = 0; w < 24; w++) {
    const ws = addDaysIso(currentWeekStart, -w * 7);
    const we = addDaysIso(ws, 6);
    const hasAny = safeLogs.some((l) => l.date >= ws && l.date <= we);
    if (hasAny) {
      currentStreakWeeks += 1;
    } else if (w === 0) {
      // Current week hasn't finished yet; check previous weeks before breaking
      continue;
    } else {
      break;
    }
  }

  const totalSessions30d = safeLogs.filter(
    (l) => l.date >= cutoff30d && l.date <= todayIso
  ).length;

  return {
    heatmap84d,
    weeklySeries8w,
    mtb,
    balance14d,
    balanceAlerts,
    muscleStimulus7d: { primary, secondary, fatigued },
    thisWeekSessions: thisWeekLogs.length,
    thisWeekMinutes,
    thisWeekCalisthenics,
    thisWeekMtb,
    currentStreakWeeks,
    totalSessions30d,
  };
}
