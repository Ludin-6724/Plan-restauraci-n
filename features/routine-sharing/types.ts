import type { RoutineBlock } from "@/lib/seeds/content";
import type { ItemStatus } from "@/lib/types";
import { parseLocalDate, toLocalISODate } from "@/lib/plan-calendar";
import { subDays } from "date-fns";

export type InvitationStatus = "pending" | "accepted" | "revoked" | "expired";
export type InteractionKind = "comment" | "cheer" | "nudge" | "verify";

export interface RoutineInvitation {
  id: string;
  owner_id: string;
  owner_display_name: string;
  invitee_email: string;
  invitee_user_id: string | null;
  invitee_display_name: string;
  personal_message: string;
  token: string;
  status: InvitationStatus;
  expires_at: string;
  accepted_at: string | null;
  revoked_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface InvitationPreview {
  id: string;
  ownerName: string;
  personalMessage: string;
  maskedInviteeEmail: string;
  status: InvitationStatus;
  expiresAt: string;
  isExpired: boolean;
  authState: "anonymous" | "matching_user" | "wrong_email" | "owner_self";
  signedInEmail: string | null;
  partnershipId: string | null;
}

export interface RoutineItemRecord {
  id: string;
  user_id: string;
  item_key: string;
  block: RoutineBlock;
  label: string;
  description: string;
  sort_order: number;
  is_active: boolean;
  is_custom: boolean;
  share_with_partner?: boolean;
  created_at: string;
  updated_at: string;
}

export interface DailyRoutineRecord {
  id: string;
  user_id: string;
  date: string;
  item_key: string;
  block: RoutineBlock;
  status: ItemStatus;
  notes: string;
  updated_at?: string;
}

export interface RoutineInteraction {
  id: string;
  partnership_id: string;
  author_id: string;
  target_user_id: string;
  date: string;
  item_key: string | null;
  kind: InteractionKind;
  body: string;
  emoji: string;
  created_at: string;
}

export interface DaySummary {
  date: string;
  done: number;
  total: number;
  pct: number;
}

export interface StarterRoutineItem {
  block: RoutineBlock;
  label: string;
  description: string;
}

export const FIVE_PILLARS_ROUTINE_TEMPLATE: StarterRoutineItem[] = [
  {
    block: "manana",
    label: "Pilar 1 · Despertar consciente (5 min)",
    description: "Antes de levantarte: 3 preguntas clave para salir del piloto automático",
  },
  {
    block: "manana",
    label: "Pilar 2 · Programación de la gratitud (5 min)",
    description: "3 gratitudes específicas (sin respuestas genéricas)",
  },
  {
    block: "manana",
    label: "Pilar 3 · Visualización de resultados (10 min)",
    description: "Imaginar el día ideal involucrando todos los sentidos",
  },
  {
    block: "manana",
    label: "Pilar 4 · Compromiso de acción",
    description: "3 acciones proactivas con especificidad y horario exacto",
  },
  {
    block: "manana",
    label: "Pilar 5 · Declaración de identidad (5 min)",
    description: "Escribir o declarar en voz alta: «Hoy elijo ser…»",
  },
];

export const STARTER_ROUTINE_TEMPLATE: StarterRoutineItem[] = [
  {
    block: "manana",
    label: "Agua + despertar con calma",
    description: "Beber agua y evitar el celular los primeros 15 min",
  },
  {
    block: "manana",
    label: "Tiempo de reflexión / oración",
    description: "10–15 min para centrar la mente y el corazón",
  },
  {
    block: "manana",
    label: "Movimiento físico",
    description: "Caminar, estirar o entrenar 15–30 min",
  },
  {
    block: "proposito",
    label: "Bloque de enfoque profundo",
    description: "Avanzar en la prioridad principal del día sin distracciones",
  },
  {
    block: "tarde",
    label: "Lectura o aprendizaje",
    description: "15–20 min de lectura o estudio personal",
  },
  {
    block: "noche",
    label: "Cierre del día e higiene de sueño",
    description: "Agradecer, revisar el día y dejar pantallas antes de dormir",
  },
];

export const CHEER_PRESETS = [
  { emoji: "💪", label: "¡Bien hecho!" },
  { emoji: "🔥", label: "Buena racha" },
  { emoji: "🙏", label: "Orando por ti" },
  { emoji: "👏", label: "Sigue así" },
] as const;

export const ROUTINE_STATUS_CYCLE: ItemStatus[] = ["pending", "done", "partial", "skipped"];

export function buildLastNDays(today: string, days = 7): string[] {
  const base = parseLocalDate(today);
  const out: string[] = [];
  for (let i = days - 1; i >= 0; i--) {
    out.push(toLocalISODate(subDays(base, i)));
  }
  return out;
}

export function computeRoutineSummaries(
  items: RoutineItemRecord[],
  entries: DailyRoutineRecord[],
  today: string,
  days = 7
): { week: DaySummary[]; streak: number; todaySummary: DaySummary } {
  const activeKeys = new Set(items.filter((i) => i.is_active).map((i) => i.item_key));
  const total = activeKeys.size;

  const doneByDate = new Map<string, number>();
  for (const e of entries) {
    if (total > 0 && !activeKeys.has(e.item_key)) continue;
    if (e.status === "done" || e.status === "partial") {
      doneByDate.set(e.date, (doneByDate.get(e.date) ?? 0) + 1);
    }
  }

  const makeSummary = (date: string): DaySummary => {
    const done = doneByDate.get(date) ?? 0;
    const denom = Math.max(total, done);
    const pct = denom > 0 ? Math.round((done / denom) * 100) : 0;
    return { date, done, total: denom, pct };
  };

  const week = buildLastNDays(today, days).map(makeSummary);
  const todaySummary = makeSummary(today);

  // Streak: consecutive days ending today (or yesterday if today is still in progress) with >= 70%
  const base = parseLocalDate(today);
  let streak = 0;
  const todayDone = todaySummary.pct >= 70;
  const startOffset = todayDone ? 0 : 1;
  for (let i = startOffset; i < 60; i++) {
    const d = toLocalISODate(subDays(base, i));
    const s = makeSummary(d);
    if (s.total > 0 && s.pct >= 70) {
      streak += 1;
    } else {
      break;
    }
  }

  return { week, streak, todaySummary };
}

export interface Shared14DayCell {
  date: string;
  myPct: number;
  partnerPct: number;
  mySolid: boolean;
  partnerSolid: boolean;
  bothSolid: boolean;
}

export function computeSharedStreakAnd14Days(
  myItems: RoutineItemRecord[],
  myEntries: DailyRoutineRecord[],
  partnerItems: RoutineItemRecord[],
  partnerEntries: DailyRoutineRecord[],
  today: string
): {
  days14: Shared14DayCell[];
  sharedStreak: number;
  bothCount14: number;
} {
  const my14 = computeRoutineSummaries(myItems, myEntries, today, 14).week;
  const partner14 = computeRoutineSummaries(partnerItems, partnerEntries, today, 14).week;

  const myMap = new Map(my14.map((d) => [d.date, d]));
  const partnerMap = new Map(partner14.map((d) => [d.date, d]));

  const days14: Shared14DayCell[] = my14.map((m) => {
    const p = partnerMap.get(m.date) ?? { date: m.date, done: 0, total: 0, pct: 0 };
    const mySolid = m.total > 0 && m.pct >= 70;
    const partnerSolid = p.total > 0 && p.pct >= 70;
    return {
      date: m.date,
      myPct: m.pct,
      partnerPct: p.pct,
      mySolid,
      partnerSolid,
      bothSolid: mySolid && partnerSolid,
    };
  });

  const bothCount14 = days14.filter((d) => d.bothSolid).length;

  // Shared consecutive streak ending today (or yesterday if today is still in progress)
  let sharedStreak = 0;
  const lastIdx = days14.length - 1;
  const startIdx = days14[lastIdx]?.bothSolid ? lastIdx : lastIdx - 1;
  for (let i = startIdx; i >= 0; i--) {
    if (days14[i]?.bothSolid) {
      sharedStreak += 1;
    } else {
      break;
    }
  }

  // Silence unused warning cleanly
  void myMap;

  return { days14, sharedStreak, bothCount14 };
}

export function slugifyItemKey(label: string): string {
  const normalized = label
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 32);
  const suffix = Math.random().toString(36).slice(2, 6);
  return `custom_${normalized || "habito"}_${suffix}`;
}
