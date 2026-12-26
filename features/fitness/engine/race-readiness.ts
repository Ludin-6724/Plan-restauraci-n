import type { CalendarEvent } from "@/features/calendar/types";
import type { ExerciseLog, FitnessRaceGoal } from "@/lib/types";
import { toLocalISODate } from "@/lib/plan-calendar";
import { inferDiscipline } from "./recommendation";

export type RacePhase = "base" | "specific" | "taper" | "race_day" | "completed";

export interface RacePhaseMeta {
  id: RacePhase;
  label: string;
  shortLabel: string;
  summary: string;
}

export const RACE_PHASE_META: Record<RacePhase, RacePhaseMeta> = {
  base: {
    id: "base",
    label: "Fase Base · Aeróbico y Fuerza",
    shortLabel: "Base",
    summary: "Construye volumen Zona 2 en MTB y fuerza completa en calistenia (incluyendo pierna unilateral).",
  },
  specific: {
    id: "specific",
    label: "Fase Específica · Desnivel y Simulación",
    shortLabel: "Específica",
    summary: "Acerca tus salidas largas al 75–85% de la distancia y desnivel de la carrera; separa pierna pesada de rodadas clave.",
  },
  taper: {
    id: "taper",
    label: "Fase Tapering · Descarga y Chispa",
    shortLabel: "Tapering",
    summary: "Reduce volumen 40–50%, evita pierna pesada en calistenia y prioriza sueño, movilidad y piernas frescas.",
  },
  race_day: {
    id: "race_day",
    label: "¡Día de Competencia!",
    shortLabel: "Hoy carrera",
    summary: "Confía en tu preparación: hidrátate, regula el inicio y disfruta el sendero.",
  },
  completed: {
    id: "completed",
    label: "Competencia pasada",
    shortLabel: "Finalizada",
    summary: "Registra tu resultado y prioriza 3–5 días de recuperación activa y movilidad.",
  },
};

export interface RaceReadinessAssessment {
  goal: FitnessRaceGoal;
  daysRemaining: number;
  weeksRemaining: number;
  phase: RacePhase;
  phaseMeta: RacePhaseMeta;
  isTapering: boolean;
  /** Longest single MTB ride km in the last 30 days */
  longestRideKm30d: number;
  /** Highest single MTB ride elevation gain (+m) in the last 30 days */
  maxRideElevation30d: number;
  /** Total MTB elevation gain in the last 30 days */
  totalElevation30d: number;
  /** Average weekly MTB elevation over the last 4 weeks */
  weeklyElevationAvg30d: number;
  /** Coverage of target distance achieved by longest ride (0..100+) */
  distanceCoveragePct: number;
  /** Coverage of target elevation achieved by max ride (0..100+) */
  elevationCoveragePct: number;
  calisthenicsSessions14d: number;
  mobilitySessions14d: number;
  /** Deterministic readiness index 0..100 */
  readinessScore: number;
  /** Concrete weekly training focus actions */
  weeklyActions: string[];
}

export interface CalendarRaceCandidate {
  eventId: string;
  title: string;
  date: string;
  location: string;
  notes: string;
  inferredDistanceKm: number;
  inferredElevationM: number;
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

export function daysUntilIso(fromIso: string, targetIso: string): number {
  const [y1, m1, d1] = fromIso.split("-").map(Number);
  const [y2, m2, d2] = targetIso.split("-").map(Number);
  if (!y1 || !y2) return 0;
  const t1 = Date.UTC(y1, (m1 || 1) - 1, d1 || 1);
  const t2 = Date.UTC(y2, (m2 || 1) - 1, d2 || 1);
  return Math.round((t2 - t1) / 86_400_000);
}

export function pickPrimaryActiveRace(
  goals: FitnessRaceGoal[] | undefined,
  todayIso: string
): FitnessRaceGoal | null {
  const active = (goals ?? [])
    .filter((g) => g.status === "active" && g.race_date >= todayIso)
    .sort((a, b) => a.race_date.localeCompare(b.race_date));
  return active[0] ?? null;
}

export function evaluateRaceReadiness(
  goal: FitnessRaceGoal,
  logs: ExerciseLog[] | undefined,
  todayIso: string
): RaceReadinessAssessment {
  const safeLogs = Array.isArray(logs) ? logs : [];
  const daysRemaining = daysUntilIso(todayIso, goal.race_date);
  const weeksRemaining = Math.max(0, Math.ceil(daysRemaining / 7));

  let phase: RacePhase;
  if (daysRemaining < 0) phase = "completed";
  else if (daysRemaining === 0) phase = "race_day";
  else if (daysRemaining <= 10) phase = "taper";
  else if (daysRemaining <= 42) phase = "specific";
  else phase = "base";

  const cutoff30d = addDaysIso(todayIso, -29);
  const cutoff14d = addDaysIso(todayIso, -13);

  const mtb30d = safeLogs.filter(
    (l) => l.date >= cutoff30d && l.date <= todayIso && inferDiscipline(l) === "mtb"
  );

  let longestRideKm30d = 0;
  let maxRideElevation30d = 0;
  let totalElevation30d = 0;

  for (const ride of mtb30d) {
    const km = ride.details?.mtb?.distance_km ?? 0;
    const elev = ride.details?.mtb?.elevation_m ?? 0;
    if (km > longestRideKm30d) longestRideKm30d = km;
    if (elev > maxRideElevation30d) maxRideElevation30d = elev;
    totalElevation30d += elev;
  }

  longestRideKm30d = Math.round(longestRideKm30d * 10) / 10;
  maxRideElevation30d = Math.round(maxRideElevation30d);
  totalElevation30d = Math.round(totalElevation30d);
  const weeklyElevationAvg30d = Math.round(totalElevation30d / 4);

  const calisthenicsSessions14d = safeLogs.filter(
    (l) => l.date >= cutoff14d && l.date <= todayIso && inferDiscipline(l) === "calisthenics"
  ).length;
  const mobilitySessions14d = safeLogs.filter(
    (l) => l.date >= cutoff14d && l.date <= todayIso && inferDiscipline(l) === "mobility"
  ).length;

  const targetKm = Math.max(1, goal.target_distance_km || 0);
  const targetElev = Math.max(1, goal.target_elevation_m || 0);

  const distanceCoveragePct =
    goal.target_distance_km > 0
      ? Math.min(120, Math.round((longestRideKm30d / targetKm) * 100))
      : 100;
  const elevationCoveragePct =
    goal.target_elevation_m > 0
      ? Math.min(120, Math.round((maxRideElevation30d / targetElev) * 100))
      : 100;

  // Weighted readiness score:
  // 40% distance simulation (80% of target distance = full points),
  // 35% elevation simulation (75% of target elevation in 1 ride or 1.2x weekly avg = full points),
  // 15% calisthenics structural strength (4+ sessions in 14d = full),
  // 10% mobility / recovery (2+ sessions in 14d = full).
  const distScore =
    goal.target_distance_km > 0
      ? Math.min(1, longestRideKm30d / (targetKm * 0.8)) * 40
      : 40;
  const elevBestRatio =
    goal.target_elevation_m > 0
      ? Math.max(
          maxRideElevation30d / (targetElev * 0.75),
          weeklyElevationAvg30d / (targetElev * 1.1)
        )
      : 1;
  const elevScore = Math.min(1, elevBestRatio) * 35;
  const strengthScore = Math.min(1, calisthenicsSessions14d / 4) * 15;
  const mobilityScore = Math.min(1, mobilitySessions14d / 2) * 10;

  const readinessScore = Math.round(
    Math.max(0, Math.min(100, distScore + elevScore + strengthScore + mobilityScore))
  );

  // Actionable weekly recommendations tailored to phase & real gaps
  const weeklyActions: string[] = [];

  if (phase === "taper") {
    weeklyActions.push(
      `Descarga activa (quedan ${daysRemaining} días): recorta tu volumen MTB un 40–50% y evita salidas agotadoras.`
    );
    weeklyActions.push(
      "Suspende pierna pesada en calistenia; haz solo 2 sesiones breves de movilidad Post-MTB y core suave."
    );
    weeklyActions.push(
      "Prioriza 7.5–8h de sueño, hidratación y revisión mecánica de la bicicleta 48h antes."
    );
  } else if (phase === "race_day") {
    weeklyActions.push("Calienta 10–15 min suaves antes de la salida y regula el ritmo en el primer tercio.");
    weeklyActions.push("Hidrátate cada 15–20 min y come carbohidratos cada 45 min en recorridos > 90 min.");
  } else if (phase === "completed") {
    weeklyActions.push("Registra tu sesión de competencia para actualizar tus métricas históricas.");
    weeklyActions.push("Realiza 20 min de Descompresión Post-MTB (psoas, columna torácica y muñecas).");
  } else {
    // Base or Specific phase
    if (goal.target_distance_km > 0 && distanceCoveragePct < 75) {
      const nextLongKm = Math.min(
        Math.round(goal.target_distance_km * (phase === "specific" ? 0.85 : 0.7)),
        Math.max(Math.round(longestRideKm30d * 1.2), Math.round(goal.target_distance_km * 0.55))
      );
      weeklyActions.push(
        `Sube tu tirada larga: tu máximo del mes fue ${longestRideKm30d} km (meta ${goal.target_distance_km} km). Apunta a ~${nextLongKm} km en Zona 2 este fin de semana.`
      );
    }

    if (goal.target_elevation_m > 0 && elevationCoveragePct < 75) {
      const targetWeeklyElev = Math.round(
        goal.target_elevation_m * (phase === "specific" ? 1.15 : 0.9)
      );
      weeklyActions.push(
        `Refuerza desnivel: promedias +${weeklyElevationAvg30d} m/sem (meta carrera +${goal.target_elevation_m} m). Busca acumular ~+${targetWeeklyElev} m esta semana.`
      );
    }

    if (calisthenicsSessions14d < 4) {
      weeklyActions.push(
        `Completa al menos 2–3 sesiones de calistenia esta semana (llevas ${calisthenicsSessions14d} en 14 días) enfocadas en core, tirón/agarre y fuerza unilateral.`
      );
    }

    if (mobilitySessions14d < 1 && mtb30d.length >= 2) {
      weeklyActions.push(
        "Agrega 1 sesión de Descompresión Post-MTB (20 min) para proteger lumbares, psoas y muñecas."
      );
    }

    if (weeklyActions.length === 0) {
      weeklyActions.push(
        `Vas muy bien encaminado en fase ${RACE_PHASE_META[phase].shortLabel}: mantén consistencia semanal sin acumular fatiga innecesaria.`
      );
    }
  }

  return {
    goal,
    daysRemaining,
    weeksRemaining,
    phase,
    phaseMeta: RACE_PHASE_META[phase],
    isTapering: phase === "taper",
    longestRideKm30d,
    maxRideElevation30d,
    totalElevation30d,
    weeklyElevationAvg30d,
    distanceCoveragePct,
    elevationCoveragePct,
    calisthenicsSessions14d,
    mobilitySessions14d,
    readinessScore,
    weeklyActions: weeklyActions.slice(0, 3),
  };
}

const RACE_KEYWORD_RE =
  /\b(mtb|carrera|competencia|maraton|maratón|gran fondo|fondo|desafio|desafío|reto|travesia|travesía|ciclismo|xc|xcm|enduro|trail)\b/i;

export function parseRaceMetricsFromText(text: string): {
  distanceKm: number;
  elevationM: number;
} {
  const kmMatch = /(\d+(?:[.,]\d+)?)\s*(?:km|kilometros|kilómetros)\b/i.exec(text);
  const elevMatch =
    /(?:\+|desnivel\s*(?:de\s*)?|d\+\s*)(\d{2,5})\s*m?\b/i.exec(text) ||
    /(\d{3,5})\s*(?:m\s*(?:d\+|desnivel|\+)|metros?\s*(?:de\s*)?desnivel)/i.exec(text);

  const distanceKm = kmMatch ? Number(kmMatch[1].replace(",", ".")) : 0;
  const elevationM = elevMatch ? Number(elevMatch[1]) : 0;
  return {
    distanceKm: Number.isFinite(distanceKm) ? distanceKm : 0,
    elevationM: Number.isFinite(elevationM) ? elevationM : 0,
  };
}

export function detectCalendarRaceCandidates(
  calendarEvents: CalendarEvent[] | undefined,
  existingGoals: FitnessRaceGoal[] | undefined,
  todayIso: string
): CalendarRaceCandidate[] {
  const linkedIds = new Set(
    (existingGoals ?? []).map((g) => g.calendar_event_id).filter(Boolean)
  );
  const linkedSourceRefs = new Set(
    (existingGoals ?? []).map((g) => `fit:race:${g.id}`)
  );

  const out: CalendarRaceCandidate[] = [];
  for (const ev of calendarEvents ?? []) {
    if (ev.status === "CANCELLED") continue;
    if (linkedIds.has(ev.id)) continue;
    if (ev.source_ref && linkedSourceRefs.has(ev.source_ref)) continue;
    const dateIso = ev.starts_at.slice(0, 10);
    if (dateIso < todayIso) continue;

    const blob = `${ev.title} ${ev.notes} ${ev.location}`;
    if (!RACE_KEYWORD_RE.test(blob)) continue;

    const parsed = parseRaceMetricsFromText(blob);
    out.push({
      eventId: ev.id,
      title: ev.title,
      date: dateIso,
      location: ev.location || "",
      notes: ev.notes || "",
      inferredDistanceKm: parsed.distanceKm,
      inferredElevationM: parsed.elevationM,
    });
  }

  return out.sort((a, b) => a.date.localeCompare(b.date)).slice(0, 3);
}
