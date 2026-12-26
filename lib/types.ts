import type { RoutineBlock, TruthBlock } from "./seeds/content";

export type ItemStatus = "pending" | "done" | "partial" | "skipped";

export type SoundScene = "bosque" | "lluvia" | "rio" | "fuego" | "noche";

export type ThemeId =
  | "bosque"
  | "oceano"
  | "lavanda"
  | "atardecer"
  | "noche"
  | "arena"
  /** "Papel" (Notion-like white). Id kept from the former teal "Blanco" theme. */
  | "blanco"
  /** Warm alabaster light minimalist theme with deep botanical sage accent. */
  | "lino"
  /** Antigravity-like neutral charcoal dark theme. */
  | "grafito"
  /** Pure deep OLED dark minimalist theme with muted jade accent. */
  | "obsidiana"
  /** Warm charcoal-stone dark minimalist theme with restrained sand accent. */
  | "pizarra"
  /** Follows the OS color scheme (Papel / Grafito). */
  | "auto";

/** A theme that maps to a concrete palette ("auto" is resolved at runtime). */
export type ConcreteThemeId = Exclude<ThemeId, "auto">;

export interface Profile {
  id: string;
  name: string;
  plan_start_date: string;
  onboarding_done: boolean;
  accepted_disclaimer: boolean;
  settings: {
    audio_muted: boolean;
    audio_volume: number;
    audio_scene: SoundScene;
    theme: ThemeId;
    software_route: string;
    trust_contact_name: string;
    trust_contact_note: string;
    no_preach_for_now: boolean;
    sleep_goal: string;
    panic_skip_trade_threshold: number;
    /** Plantilla de contenido (packs). No resetea datos al migrar. */
    content_pack_id: string;
    /** Frase de temporada en el panel Hoy (editable). */
    season_phrase: string;
    /** Áreas de problemática marcadas en onboarding (chips). */
    focus_areas: string[];
    /** Enfoque principal del plan (un FocusId). */
    primary_focus: string;
    /** Nota libre: “qué se me repite” (opcional). */
    focus_note: string;
    /** Etiqueta visible del módulo de propósito (nav, dashboard, tablero, scoring). */
    purpose_label: string;
    /** Si el módulo opcional de Trading está activo para este usuario. */
    trading_enabled: boolean;
  };
}

export interface Truth {
  id: string;
  text: string;
  block: TruthBlock;
  is_active: boolean;
  sort_order: number;
  is_custom: boolean;
}

export interface RoutineEntry {
  id: string;
  date: string;
  item_key: string;
  block: RoutineBlock;
  status: ItemStatus;
  notes: string;
}

export interface CustomRoutineItem {
  id: string;
  key: string;
  block: RoutineBlock;
  label: string;
  description: string;
  shareWithPartner: boolean;
  active: boolean;
}

export type MorningRitualMode = "full" | "minimum";

export type MorningActionCategory = "salud" | "relaciones" | "carrera" | "otro";

export interface MorningActionCommitment {
  id: string;
  category: MorningActionCategory;
  action: string;
  /** Hora exacta (HH:MM) para el compromiso proactivo */
  time: string;
  completed: boolean;
}

export interface MorningSanctuaryChecks {
  phone_away: boolean;
  clean_space: boolean;
  tools_ready: boolean;
  plan_visible: boolean;
}

export interface MorningRitualEntry {
  date: string;
  mode: MorningRitualMode;
  // Pilar 1: Despertar consciente (5 min)
  p1_feeling: string;
  p1_top3: string;
  p1_person_type: string;
  // Pilar 2: Programación de la gratitud (5 min)
  p2_gratitudes: [string, string, string];
  // Pilar 3: Visualización de resultados (10 min)
  p3_scene: string;
  p3_minutes_done: number;
  p3_completed: boolean;
  // Pilar 4: Compromiso de acción
  p4_actions: MorningActionCommitment[];
  // Pilar 5: Declaración de identidad (5 min)
  p5_declaration: string;
  p5_declared_aloud: boolean;
  // Preparación nocturna ("Santuario matutino")
  sanctuary_checks: MorningSanctuaryChecks;
  updated_at: string;
}

export interface MorningRitualConfig {
  default_mode: MorningRitualMode;
  future_self_letter: string;
  future_self_updated_at: string | null;
  verbal_commitment_signed_at: string | null;
  verbal_commitment_wake_time: string;
  family_agreement_done: boolean;
}

export interface TruthSession {
  id: string;
  date: string;
  slot: "morning" | "mid" | "night";
  completed: boolean;
  reps_total: number;
  truth_ids: string[];
}

export interface ScriptureLog {
  id: string;
  date: string;
  passage_key: string;
  done: boolean;
  highlight_phrase: string;
}

export interface PanicEpisode {
  id: string;
  started_at: string;
  intensity_before: number;
  intensity_after: number | null;
  trigger: string;
  helped: string;
  notes: string;
  protocol_completed: boolean;
}

export type JournalMood =
  | ""
  | "paz"
  | "agradecido"
  | "enfocado"
  | "cansado"
  | "inquieto";

export interface JournalEntry {
  id: string;
  date: string;
  title?: string;
  mood?: JournalMood;
  gracias: string;
  verdad: string;
  manana_hare: string;
  /** Reflexión libre en Markdown (opcional) */
  reflection?: string;
  weekly_notes: string;
  pinned?: boolean;
  updated_at?: string;
}

export interface HolinessLine {
  id: string;
  text: string;
  active: boolean;
}

export interface HolinessLog {
  id: string;
  date: string;
  type: "confession" | "integrity";
  note: string;
}

export type ExerciseDiscipline = "calisthenics" | "mtb" | "mobility" | "walk" | "other";

export type MovementChainId =
  | "push"
  | "dip_vertical"
  | "pull"
  | "legs"
  | "core"
  | "mobility";

export type CalisthenicsFocus = "push" | "pull" | "legs_core" | "full_body" | "mobility";

export type MtbRideType = "zone2" | "trail" | "intervals" | "long_ride" | "tech";

export type MtbTerrain = "pista" | "sendero" | "tecnico" | "mixto";

export interface ExerciseSetLog {
  exercise_id: string;
  chain_id: MovementChainId;
  level: number;
  sets_done: number;
  reps_per_set?: number;
  hold_seconds?: number;
  rpe?: number;
}

export interface ExerciseSessionDetails {
  calisthenics?: {
    focus: CalisthenicsFocus;
    sets: ExerciseSetLog[];
    total_sets: number;
    total_reps: number;
    total_hold_seconds: number;
  };
  mtb?: {
    distance_km: number;
    elevation_m: number;
    ride_type: MtbRideType;
    terrain: MtbTerrain;
    avg_hr_bpm?: number | null;
    avg_speed_kmh?: number | null;
    calories?: number | null;
    location?: string | null;
    source_app?: string | null;
  };
  readiness?: {
    sleep: number;
    legs: number;
    joints_grip: number;
  };
}

export type FitnessSplitMode = "hybrid_ppl" | "hybrid_ul" | "full_body";

export type WeightUnit = "kg" | "lb";

export interface FitnessEquipment {
  pullup_bar: boolean;
  dip_bars: boolean;
  rings: boolean;
  bands: boolean;
}

export interface ChainProgressionState {
  level: number;
  best_reps?: number;
  best_hold_sec?: number;
  updated_at: string;
}

export interface FitnessProfile {
  weekly_goal_sessions: number;
  calisthenics_target: number;
  mtb_target: number;
  split_mode: FitnessSplitMode;
  weight_unit?: WeightUnit;
  equipment: FitnessEquipment;
  progressions: Record<MovementChainId, ChainProgressionState>;
  rotation_offset: number;
}

export interface BodyMetricEntry {
  id: string;
  date: string;
  weight_kg: number;
  body_fat_pct?: number | null;
  waist_cm?: number | null;
  notes?: string;
}

export type RaceGoalStatus = "active" | "completed" | "cancelled";

export interface FitnessRaceGoal {
  id: string;
  title: string;
  race_date: string;
  target_distance_km: number;
  target_elevation_m: number;
  location?: string;
  notes?: string;
  calendar_event_id?: string | null;
  status: RaceGoalStatus;
  created_at: string;
  updated_at: string;
}

export interface ExerciseLog {
  id: string;
  date: string;
  minutes: number;
  circuit_done: boolean;
  walk_only: boolean;
  rpe: number;
  notes: string;
  discipline?: ExerciseDiscipline;
  session_title?: string;
  routine_id?: string | null;
  details?: ExerciseSessionDetails | null;
}

export interface SoftwareSession {
  id: string;
  date: string;
  minutes: number;
  deliverable: string;
  notes: string;
}

export interface SoftwareWeekly {
  id: string;
  week_start: string;
  deliverable_text: string;
  done: boolean;
}

export interface TradingRules {
  max_daily_loss: number;
  max_weekly_loss: number;
  rules_text: string;
}

export interface TradingEntry {
  id: string;
  date: string;
  thesis: string;
  emotion: number;
  result: string;
  lesson: string;
  skipped_reason: string;
}

/** @deprecated prefer Book + ReadingLog */
export interface ReadingProgress {
  id: string;
  book_key: string;
  progress_label: string;
  notes: string;
  filter_keep: boolean | null;
  updated_at: string;
}

export type BookStatus = "reading" | "finished" | "archived";

export type BookNoteKind = "note" | "quote" | "insight" | "reflection" | "action";

export interface Book {
  id: string;
  title: string;
  author: string;
  /** Síntesis o cierre general del libro (Markdown) */
  notes: string;
  /** Kept in sync: active === (status === "reading") for Colibri & legacy queries */
  active: boolean;
  status?: BookStatus;
  finished_at?: string | null;
  archived_at?: string | null;
  sort_order: number;
}

/** Nota individual del libro, guardada en Supabase `book_notes` */
export interface BookNote {
  id: string;
  book_id: string;
  title?: string;
  kind?: BookNoteKind;
  location?: string;
  pinned?: boolean;
  /** Contenido en Markdown */
  content: string;
  created_at: string;
  updated_at?: string;
}

export interface ReadingLog {
  id: string;
  book_id: string;
  date: string;
  progress_label: string;
  notes: string;
  filter_keep: boolean | null;
}

/** Nota de estudio bíblico por capítulo (editor de /palabra). */
export interface StudyNote {
  id: string;
  book_key: string;
  chapter: number;
  content: string;
  updated_at: string;
}

/** Subrayado y/o comentario sobre un versículo. */
export interface VerseMark {
  id: string;
  book_key: string;
  chapter: number;
  verse: number;
  /** Clave de color ("yellow" | "green" | "blue" | "pink") o "" si no hay subrayado */
  color: string;
  comment: string;
  created_at: string;
}

/** Lifecycle of a sermon idea captured while studying. */
export type SermonIdeaStatus = "seed" | "developing" | "ready" | "preached";

/** Sermon idea anchored to a Bible passage (/palabra) and/or originated in /diario. */
export interface SermonIdea {
  id: string;
  title: string;
  book_key: string;
  chapter: number;
  verse_start: number | null;
  verse_end: number | null;
  /** Markdown body */
  content: string;
  status: SermonIdeaStatus;
  /** Optional provenance when the idea was seeded from a journal entry */
  source_journal_id?: string | null;
  source_journal_date?: string | null;
  created_at: string;
  updated_at: string;
}

export interface WeeklyBoardCell {
  id: string;
  week_start: string;
  day: string;
  pillar: string;
  checked: boolean;
  panic_score: number | null;
}

export interface PhaseMilestone {
  phase: number;
  key: string;
  done: boolean;
  done_at: string | null;
}

export interface DailyScore {
  date: string;
  score: number;
  delta: number;
  breakdown: Record<string, number>;
  reasons_up: string[];
  reasons_down: string[];
}

export interface AppData {
  version: number;
  /**
   * Dueño del plan en este navegador (Supabase user id).
   * Evita que un correo vea el dashboard de otro en el mismo dispositivo.
   */
  owner_user_id?: string | null;
  profile: Profile;
  truths: Truth[];
  routines: RoutineEntry[];
  truth_sessions: TruthSession[];
  scripture_logs: ScriptureLog[];
  panic_episodes: PanicEpisode[];
  journal_entries: JournalEntry[];
  holiness_lines: HolinessLine[];
  holiness_logs: HolinessLog[];
  exercise_logs: ExerciseLog[];
  software_sessions: SoftwareSession[];
  software_weekly: SoftwareWeekly[];
  trading_rules: TradingRules;
  trading_entries: TradingEntry[];
  reading: ReadingProgress[];
  books: Book[];
  book_notes: BookNote[];
  reading_logs: ReadingLog[];
  daily_scores: DailyScore[];
  weekly_board: WeeklyBoardCell[];
  phase_milestones: PhaseMilestone[];
  study_notes: StudyNote[];
  verse_marks: VerseMark[];
  sermon_ideas?: SermonIdea[];
  morning_rituals?: MorningRitualEntry[];
  morning_ritual_config?: MorningRitualConfig;
  custom_routine_items?: CustomRoutineItem[];
  fitness_profile?: FitnessProfile;
  body_metrics?: BodyMetricEntry[];
  fitness_race_goals?: FitnessRaceGoal[];
}
