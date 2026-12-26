import type {
  CalisthenicsFocus,
  ExerciseDiscipline,
  FitnessEquipment,
  FitnessSplitMode,
  MovementChainId,
  MtbRideType,
  MtbTerrain,
} from "@/lib/types";

export type MuscleGroup =
  | "chest"
  | "shoulders"
  | "triceps"
  | "lats"
  | "upper_back"
  | "biceps"
  | "forearms"
  | "core"
  | "quads"
  | "hamstrings"
  | "glutes"
  | "calves"
  | "lower_back"
  | "hip_flexors";

export type EquipmentRequirement = "none" | keyof FitnessEquipment;

export type ExerciseFigureKey =
  | "incline_pushup"
  | "pushup"
  | "diamond_pushup"
  | "archer_pushup"
  | "pseudo_planche"
  | "bench_dip"
  | "pike_pushup"
  | "parallel_dip"
  | "elevated_pike"
  | "wall_hspu"
  | "dead_hang"
  | "floor_pull"
  | "inverted_row"
  | "pullup"
  | "archer_pullup"
  | "squat"
  | "split_squat"
  | "cossack_squat"
  | "pistol_assisted"
  | "pistol_squat"
  | "plank"
  | "dead_bug"
  | "hollow_hold"
  | "knee_raise"
  | "l_sit"
  | "cat_cow"
  | "cobra"
  | "hip_flexor"
  | "wrist_mobility";

export interface ExerciseFallbackVariant {
  name: string;
  figureKey: ExerciseFigureKey;
  cues: [string, string, string];
  note: string;
}

export interface CalisthenicsExercise {
  id: string;
  chainId: MovementChainId;
  level: 1 | 2 | 3 | 4 | 5;
  name: string;
  shortName: string;
  trackingMode: "reps" | "hold";
  targetSets: number;
  targetReps?: number;
  targetHoldSec?: number;
  restSec: number;
  tempo: string;
  unlockCriteria: string;
  unlockThreshold: {
    sets: number;
    reps?: number;
    holdSec?: number;
    maxRpe: number;
  };
  primaryMuscles: MuscleGroup[];
  secondaryMuscles: MuscleGroup[];
  equipmentRequired: EquipmentRequirement;
  floorFallback?: ExerciseFallbackVariant;
  cues: [string, string, string];
  commonMistake: string;
  mtbBenefit: string;
  figureKey: ExerciseFigureKey;
  phaseLabels: [string, string, string];
}

export interface MovementChainMeta {
  id: MovementChainId;
  title: string;
  shortTitle: string;
  subtitle: string;
  mtbTransfer: string;
}

export interface RoutineSlot {
  chainId: MovementChainId;
  levelDelta?: number;
  emphasis?: string;
}

export interface RoutineTemplate {
  id: string;
  name: string;
  shortLabel: string;
  focus: CalisthenicsFocus;
  estimatedMinutes: number;
  description: string;
  mtbSynergy: string;
  isLegHeavy: boolean;
  slots: RoutineSlot[];
}

export interface ResolvedRoutineExercise {
  slotIndex: number;
  chainId: MovementChainId;
  exercise: CalisthenicsExercise;
  effectiveName: string;
  effectiveFigureKey: ExerciseFigureKey;
  effectiveCues: [string, string, string];
  usingFallback: boolean;
  fallbackNote: string | null;
  level: 1 | 2 | 3 | 4 | 5;
  emphasis?: string;
}

export interface ResolvedRoutine {
  template: RoutineTemplate;
  exercises: ResolvedRoutineExercise[];
  primaryMuscles: MuscleGroup[];
  secondaryMuscles: MuscleGroup[];
}

export interface MtbFatigueSignal {
  active: boolean;
  hoursSinceRide: number | null;
  lastRideDate: string | null;
  reason: string | null;
}

export interface ProgressionReadySignal {
  chainId: MovementChainId;
  currentLevel: number;
  nextLevel: number;
  currentName: string;
  nextName: string;
  reason: string;
}

export interface DailyRecommendation {
  routine: ResolvedRoutine;
  reason: string;
  mtbFatigue: MtbFatigueSignal;
  readyToLevelUp: ProgressionReadySignal[];
  alternativeTemplates: RoutineTemplate[];
  splitMode: FitnessSplitMode;
}

export interface HeatmapDayCell {
  date: string;
  minutes: number;
  load: number;
  sessions: number;
  dominantDiscipline: ExerciseDiscipline | null;
  intensity: 0 | 1 | 2 | 3 | 4;
}

export interface WeeklyVolumePoint {
  weekStart: string;
  label: string;
  calisthenicsMin: number;
  mtbMin: number;
  mobilityMin: number;
  walkMin: number;
  otherMin: number;
  totalMinutes: number;
  totalLoad: number;
  avgRpe: number;
  sessions: number;
}

export interface MtbSummaryMetrics {
  rides30d: number;
  totalRides: number;
  distanceKm30d: number;
  elevationM30d: number;
  minutes30d: number;
  zone2SharePct: number;
  intenseSharePct: number;
  lastRideDate: string | null;
  byRideType: Record<MtbRideType, number>;
  byTerrain: Record<MtbTerrain, number>;
}

export interface BodyBalanceEntry {
  key: "push" | "pull" | "legs" | "core" | "mtb" | "mobility";
  label: string;
  score: number;
  pct: number;
}

export interface FitnessAnalyticsSummary {
  heatmap84d: HeatmapDayCell[];
  weeklySeries8w: WeeklyVolumePoint[];
  mtb: MtbSummaryMetrics;
  balance14d: BodyBalanceEntry[];
  balanceAlerts: string[];
  muscleStimulus7d: {
    primary: MuscleGroup[];
    secondary: MuscleGroup[];
    fatigued: MuscleGroup[];
  };
  thisWeekSessions: number;
  thisWeekMinutes: number;
  thisWeekCalisthenics: number;
  thisWeekMtb: number;
  currentStreakWeeks: number;
  totalSessions30d: number;
}
