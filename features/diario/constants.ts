import type { JournalMood } from "@/lib/types";

export type DiarioTab = "escribir" | "hacer" | "archivo";

export type JournalSermonBlock = "all" | "gracias" | "verdad" | "manana_hare" | "reflection" | "weekly_notes";

export type JournalMoodMeta = {
  key: Exclude<JournalMood, "">;
  label: string;
  hint: string;
  badgeClass: string;
  activeClass: string;
};

export const JOURNAL_MOODS: JournalMoodMeta[] = [
  {
    key: "paz",
    label: "En paz",
    hint: "Corazón sereno y descansado",
    badgeClass: "border-primary/35 bg-primary/14 text-primary-bright",
    activeClass: "border-primary bg-primary text-on-primary font-semibold",
  },
  {
    key: "agradecido",
    label: "Agradecido",
    hint: "Gratitud viva por la bondad de Dios",
    badgeClass: "border-spiritual-line bg-spiritual-soft text-spiritual",
    activeClass: "border-spiritual-line bg-spiritual-soft text-spiritual font-semibold",
  },
  {
    key: "enfocado",
    label: "Enfocado",
    hint: "Claridad y firmeza para caminar",
    badgeClass: "border-info-line bg-info-soft text-info",
    activeClass: "border-info-line bg-info-soft text-info font-semibold",
  },
  {
    key: "cansado",
    label: "Cansado",
    hint: "Necesito soltar cargas y descansar",
    badgeClass: "border-warning-line bg-warning-soft text-warning",
    activeClass: "border-warning-line bg-warning-soft text-warning font-semibold",
  },
  {
    key: "inquieto",
    label: "Inquieto",
    hint: "Luchando en la mente, eligiendo la verdad",
    badgeClass: "border-danger-line bg-danger-soft text-danger-text",
    activeClass: "border-danger-line bg-danger-soft text-danger-text font-semibold",
  },
];

export const JOURNAL_MOOD_MAP: Record<Exclude<JournalMood, "">, JournalMoodMeta> =
  Object.fromEntries(JOURNAL_MOODS.map((m) => [m.key, m])) as Record<
    Exclude<JournalMood, "">,
    JournalMoodMeta
  >;

export const JOURNAL_REFLECTION_PROMPTS: { id: string; label: string; starter: string }[] = [
  {
    id: "grace-moment",
    label: "Gracia de hoy",
    starter: "## Dónde vi la gracia de Dios hoy\n\n",
  },
  {
    id: "preachable-lesson",
    label: "Enseñanza para otros",
    starter: "## Qué aprendí hoy que podría edificar a otros\n\n",
  },
  {
    id: "honest-prayer",
    label: "Oración escrita",
    starter: "## Oración honesta de cierre\n\n",
  },
  {
    id: "battle-won",
    label: "Mentira vencida",
    starter: "## La lucha de hoy y la verdad que venció\n\n",
  },
];

export const SERMON_BLOCK_LABELS: Record<JournalSermonBlock, string> = {
  all: "Todo el día",
  gracias: "Gratitud",
  verdad: "Verdad elegida",
  reflection: "Reflexión profunda",
  manana_hare: "Paso para mañana",
  weekly_notes: "Nota semanal",
};

export function parseDiarioTab(value: unknown): DiarioTab {
  if (value === "archivo") return "archivo";
  if (value === "hacer" || value === "pendientes") return "hacer";
  return "escribir";
}

export function parseDiarioDate(value: unknown, fallbackToday: string): string {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    return value.trim();
  }
  return fallbackToday;
}
