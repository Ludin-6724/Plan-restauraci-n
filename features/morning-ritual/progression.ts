import { subDays } from "date-fns";
import type {
  ItemStatus,
  MorningRitualEntry,
  MorningRitualMode,
  RoutineEntry,
} from "@/lib/types";
import { MORNING_PILLAR_KEYS, type MorningPillarKey } from "@/lib/seeds/content";
import { parseLocalDate, todayISO, toLocalISODate } from "@/lib/plan-calendar";

export interface MorningMilestoneDef {
  day: number;
  label: string;
  shortTitle: string;
  description: string;
}

export const MORNING_MILESTONES: MorningMilestoneDef[] = [
  {
    day: 21,
    label: "Días 1–21",
    shortTitle: "Constancia sin perfección",
    description:
      "Enfócate solo en cumplir cada mañana (usa Modo mínimo ≤10 min cuando aparezca resistencia).",
  },
  {
    day: 30,
    label: "Día 30",
    shortTitle: "Primer bloque formal",
    description:
      "Primer ciclo de compromiso cumplido: claridad matutina y resultados tempranos visibles.",
  },
  {
    day: 66,
    label: "Día 66",
    shortTitle: "Hábito automático",
    description:
      "Punto estimado de neuroplasticidad donde los 5 pilares se vuelven automáticos.",
  },
  {
    day: 90,
    label: "Día 90+",
    shortTitle: "Etapa de evolución",
    description:
      "Puedes sumar complementos (5 min de ejercicio ligero, lectura, meditación o planificación semanal los domingos) sin reemplazar los 5 pilares base.",
  },
];

export const EVOLUTION_COMPLEMENTS = [
  "5 minutos de ejercicio ligero al despertar",
  "10 minutos de lectura enfocada",
  "5 minutos de meditación / respiración silenciosa",
  "Planificación semanal cada domingo",
] as const;

const GENERIC_GRATITUDE_PATTERNS = [
  /^(mi\s+)?familia\.?$/i,
  /^(mi\s+)?salud\.?$/i,
  /^(mi\s+)?trabajo\.?$/i,
  /^(la\s+)?vida\.?$/i,
  /^dios\.?$/i,
  /^todo\.?$/i,
  /^por\s+todo\.?$/i,
  /^por\s+mi\s+(familia|salud|trabajo)\.?$/i,
];

/** Returns a gentle coaching hint if a gratitude entry looks too generic; null if specific enough. */
export function gratitudeSpecificityHint(raw: string): string | null {
  const clean = raw.trim();
  if (!clean) return null;
  if (GENERIC_GRATITUDE_PATTERNS.some((re) => re.test(clean))) {
    return "Evita respuestas genéricas: describe un momento concreto, persona o detalle específico.";
  }
  if (clean.length < 18) {
    return "Añade un poco más de detalle (¿qué pasó exactamente o por qué te ayudó?).";
  }
  return null;
}

function filled(s: string | undefined | null): boolean {
  return Boolean(s && s.trim().length > 0);
}

export interface PillarEvaluation {
  key: MorningPillarKey;
  status: ItemStatus;
  filledCount: number;
  requiredCount: number;
}

export function evaluateMorningPillars(
  entry: MorningRitualEntry | undefined
): Record<MorningPillarKey, PillarEvaluation> {
  const mode: MorningRitualMode = entry?.mode ?? "full";
  const isMin = mode === "minimum";

  // Pilar 1: 3 preguntas (1 en mínimo)
  const p1Vals = [entry?.p1_feeling, entry?.p1_top3, entry?.p1_person_type];
  const p1Filled = p1Vals.filter(filled).length;
  const p1Req = isMin ? 1 : 3;
  const p1Status: ItemStatus =
    p1Filled >= p1Req ? "done" : p1Filled > 0 ? "partial" : "pending";

  // Pilar 2: 3 gratitudes específicas (1 en mínimo)
  const p2Filled = (entry?.p2_gratitudes ?? ["", "", ""]).filter(filled).length;
  const p2Req = isMin ? 1 : 3;
  const p2Status: ItemStatus =
    p2Filled >= p2Req ? "done" : p2Filled > 0 ? "partial" : "pending";

  // Pilar 3: visualización (completada o con escena + tiempo)
  const p3Done = Boolean(entry?.p3_completed);
  const p3Partial = !p3Done && (filled(entry?.p3_scene) || (entry?.p3_minutes_done ?? 0) > 0);
  const p3Status: ItemStatus = p3Done ? "done" : p3Partial ? "partial" : "pending";

  // Pilar 4: 3 acciones proactivas con hora (1 en mínimo)
  const validActions = (entry?.p4_actions ?? []).filter(
    (a) => filled(a.action) && filled(a.time)
  );
  const partialActions = (entry?.p4_actions ?? []).filter((a) => filled(a.action));
  const p4Req = isMin ? 1 : 3;
  const p4Status: ItemStatus =
    validActions.length >= p4Req
      ? "done"
      : partialActions.length > 0
        ? "partial"
        : "pending";

  // Pilar 5: declaración "Hoy elijo ser..."
  const p5HasText = filled(entry?.p5_declaration);
  const p5Done = p5HasText && (isMin || Boolean(entry?.p5_declared_aloud));
  const p5Status: ItemStatus = p5Done
    ? "done"
    : p5HasText || entry?.p5_declared_aloud
      ? "partial"
      : "pending";

  return {
    pilar_despertar: {
      key: "pilar_despertar",
      status: p1Status,
      filledCount: p1Filled,
      requiredCount: p1Req,
    },
    pilar_gratitud: {
      key: "pilar_gratitud",
      status: p2Status,
      filledCount: p2Filled,
      requiredCount: p2Req,
    },
    pilar_visualizacion: {
      key: "pilar_visualizacion",
      status: p3Status,
      filledCount: p3Done ? 1 : 0,
      requiredCount: 1,
    },
    pilar_accion: {
      key: "pilar_accion",
      status: p4Status,
      filledCount: validActions.length,
      requiredCount: p4Req,
    },
    pilar_identidad: {
      key: "pilar_identidad",
      status: p5Status,
      filledCount: p5Done ? 1 : 0,
      requiredCount: 1,
    },
  };
}

export function isSanctuaryDone(entry: MorningRitualEntry | undefined): boolean {
  if (!entry?.sanctuary_checks) return false;
  const c = entry.sanctuary_checks;
  return c.phone_away && c.clean_space && c.tools_ready && c.plan_visible;
}

export interface MorningProgressionStats {
  todayDone: number;
  streakDays: number;
  totalCompletedDays: number;
  currentStage: MorningMilestoneDef;
  nextMilestone: MorningMilestoneDef | null;
  evolutionUnlocked: boolean;
  /** True when the user has prior history, had 0 pillars yesterday, and today is still < 5 */
  missedYesterday: boolean;
}

/**
 * Computes ritual consistency across both interactive entries and manual routine checks
 * (supporting paper-notebook mornings seamlessly).
 */
export function computeMorningProgression(
  routines: RoutineEntry[],
  rituals: MorningRitualEntry[],
  today: string = todayISO()
): MorningProgressionStats {
  const pillarSet = new Set<string>(MORNING_PILLAR_KEYS);
  const countByDate = new Map<string, Set<string>>();

  for (const r of routines) {
    if (!pillarSet.has(r.item_key)) continue;
    if (r.status === "done" || r.status === "partial") {
      const set = countByDate.get(r.date) ?? new Set<string>();
      set.add(r.item_key);
      countByDate.set(r.date, set);
    }
  }

  for (const m of rituals) {
    const ev = evaluateMorningPillars(m);
    for (const key of MORNING_PILLAR_KEYS) {
      if (ev[key].status === "done") {
        const set = countByDate.get(m.date) ?? new Set<string>();
        set.add(key);
        countByDate.set(m.date, set);
      }
    }
  }

  const isDayComplete = (date: string) => (countByDate.get(date)?.size ?? 0) >= 5;

  const todayDone = countByDate.get(today)?.size ?? 0;

  let totalCompletedDays = 0;
  for (const [, set] of countByDate) {
    if (set.size >= 5) totalCompletedDays += 1;
  }

  // Consecutive streak ending today (or yesterday if today still in progress)
  const base = parseLocalDate(today);
  let streakDays = 0;
  const startOffset = isDayComplete(today) ? 0 : 1;
  for (let i = startOffset; i < 365; i++) {
    const d = toLocalISODate(subDays(base, i));
    if (isDayComplete(d)) {
      streakDays += 1;
    } else {
      break;
    }
  }

  const progressDays = Math.max(streakDays, totalCompletedDays);
  let currentStage = MORNING_MILESTONES[0];
  let nextMilestone: MorningMilestoneDef | null = MORNING_MILESTONES[0];

  if (progressDays >= 90) {
    currentStage = MORNING_MILESTONES[3];
    nextMilestone = null;
  } else if (progressDays >= 66) {
    currentStage = MORNING_MILESTONES[2];
    nextMilestone = MORNING_MILESTONES[3];
  } else if (progressDays >= 30) {
    currentStage = MORNING_MILESTONES[1];
    nextMilestone = MORNING_MILESTONES[2];
  } else if (progressDays >= 21) {
    currentStage = MORNING_MILESTONES[0];
    nextMilestone = MORNING_MILESTONES[1];
  }

  const yesterdayIso = toLocalISODate(subDays(base, 1));
  const hadPriorActivityBeforeYesterday = [...countByDate.entries()].some(
    ([d, set]) => d < yesterdayIso && set.size > 0
  );
  const yesterdayCount = countByDate.get(yesterdayIso)?.size ?? 0;
  const missedYesterday =
    hadPriorActivityBeforeYesterday && yesterdayCount === 0 && todayDone < 5;

  return {
    todayDone,
    streakDays,
    totalCompletedDays,
    currentStage,
    nextMilestone,
    evolutionUnlocked: progressDays >= 90,
    missedYesterday,
  };
}
