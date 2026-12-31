import type { CalendarCategory } from "@/features/calendar/types";
import type { JournalSermonBlock } from "@/features/diario/constants";

export const RESPONSIBILITY_HORIZONS = [
  "today",
  "week",
  "month",
  "season",
] as const;

export type ResponsibilityHorizon = (typeof RESPONSIBILITY_HORIZONS)[number];

export const RESPONSIBILITY_STATUSES = [
  "pending",
  "done",
  "archived",
] as const;

export type ResponsibilityStatus = (typeof RESPONSIBILITY_STATUSES)[number];

export const RESPONSIBILITY_SOURCES = ["MANUAL", "DIARIO", "AGENT"] as const;

export type ResponsibilitySource = (typeof RESPONSIBILITY_SOURCES)[number];

export type ResponsibilityJournalBlock = "" | JournalSermonBlock;

export interface ResponsibilityItem {
  id: string;
  user_id: string;
  title: string;
  notes: string;
  horizon: ResponsibilityHorizon;
  due_date: string | null;
  target_week_start: string | null;
  target_month: string | null;
  category: CalendarCategory;
  status: ResponsibilityStatus;
  source_journal_id: string | null;
  source_journal_date: string | null;
  source_journal_block: ResponsibilityJournalBlock;
  source: ResponsibilitySource;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CreateResponsibilityInput {
  title: string;
  notes?: string;
  horizon?: ResponsibilityHorizon;
  dueDate?: string | null;
  targetWeekStart?: string | null;
  targetMonth?: string | null;
  category?: CalendarCategory;
  status?: ResponsibilityStatus;
  sourceJournalId?: string | null;
  sourceJournalDate?: string | null;
  sourceJournalBlock?: ResponsibilityJournalBlock;
  source?: ResponsibilitySource;
}

export interface UpdateResponsibilityInput {
  title?: string;
  notes?: string;
  horizon?: ResponsibilityHorizon;
  dueDate?: string | null;
  targetWeekStart?: string | null;
  targetMonth?: string | null;
  category?: CalendarCategory;
  status?: ResponsibilityStatus;
}

export interface ResponsibilityHorizonMeta {
  id: ResponsibilityHorizon;
  label: string;
  shortLabel: string;
  description: string;
  badgeClass: string;
}

export const RESPONSIBILITY_HORIZON_META: Record<
  ResponsibilityHorizon,
  ResponsibilityHorizonMeta
> = {
  today: {
    id: "today",
    label: "Hoy",
    shortLabel: "Hoy",
    description: "Compromiso concreto para hoy",
    badgeClass: "border-primary/40 bg-primary/15 text-primary-bright",
  },
  week: {
    id: "week",
    label: "Esta semana",
    shortLabel: "Semana",
    description: "Responsabilidad para completar esta semana",
    badgeClass: "border-info-line bg-info-soft text-info",
  },
  month: {
    id: "month",
    label: "Este mes",
    shortLabel: "Mes",
    description: "Objetivo o pendiente dentro de este mes",
    badgeClass: "border-warning-line bg-warning-soft text-warning",
  },
  season: {
    id: "season",
    label: "De la temporada",
    shortLabel: "Temporada",
    description: "Responsabilidad vigente de esta temporada sin fecha fija",
    badgeClass: "border-spiritual-line bg-spiritual-soft text-spiritual",
  },
};
