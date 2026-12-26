import { describe, expect, it } from "vitest";
import { defaultFitnessProfile } from "@/lib/storage";
import type { ExerciseLog } from "@/lib/types";
import {
  CALISTHENICS_EXERCISES,
  getExercisesForChain,
  MOVEMENT_CHAINS,
  resolveRoutineForProfile,
  ROUTINE_BY_ID,
} from "../../data/catalog";
import {
  detectMtbFatigue,
  detectProgressionReadiness,
  inferDiscipline,
  recommendTodaySession,
} from "../recommendation";
import { computeFitnessAnalytics } from "../analytics";

describe("fitness catalog integrity", () => {
  it("contains 6 movement chains with 5 progressive levels each (30 exercises)", () => {
    expect(MOVEMENT_CHAINS).toHaveLength(6);
    expect(CALISTHENICS_EXERCISES).toHaveLength(30);

    for (const chain of MOVEMENT_CHAINS) {
      const levels = getExercisesForChain(chain.id).map((e) => e.level);
      expect(levels).toEqual([1, 2, 3, 4, 5]);
    }
  });

  it("adapts pull exercises with floor fallback when pullup_bar is disabled", () => {
    const profile = defaultFitnessProfile();
    profile.equipment.pullup_bar = false;
    profile.progressions.pull.level = 4;

    const pullRoutine = resolveRoutineForProfile(ROUTINE_BY_ID["cal-pull-grip"], profile);
    expect(pullRoutine.exercises[0].usingFallback).toBe(true);
    expect(pullRoutine.exercises[0].effectiveName).toContain("Remo");

    profile.equipment.pullup_bar = true;
    const pullWithBar = resolveRoutineForProfile(ROUTINE_BY_ID["cal-pull-grip"], profile);
    expect(pullWithBar.exercises[0].usingFallback).toBe(false);
    expect(pullWithBar.exercises[0].effectiveName).toBe("Dominadas estrictas");
  });
});

describe("hybrid recommendation & anti-interference engine", () => {
  it("infers discipline cleanly for both rich and legacy exercise logs", () => {
    const legacyCircuit: ExerciseLog = {
      id: "1",
      date: "2026-04-10",
      minutes: 25,
      circuit_done: true,
      walk_only: false,
      rpe: 6,
      notes: "",
    };
    const legacyWalk: ExerciseLog = {
      id: "2",
      date: "2026-04-10",
      minutes: 30,
      circuit_done: false,
      walk_only: true,
      rpe: 4,
      notes: "",
    };
    const mtbByText: ExerciseLog = {
      id: "3",
      date: "2026-04-10",
      minutes: 80,
      circuit_done: false,
      walk_only: false,
      rpe: 8,
      notes: "Salida en bici por sendero",
    };

    expect(inferDiscipline(legacyCircuit)).toBe("calisthenics");
    expect(inferDiscipline(legacyWalk)).toBe("walk");
    expect(inferDiscipline(mtbByText)).toBe("mtb");
  });

  it("activates MTB fatigue guard and avoids leg-heavy calisthenics after hard MTB ride", () => {
    const profile = defaultFitnessProfile();
    profile.split_mode = "hybrid_ppl"; // push -> pull -> legs_core -> post_mtb

    const logs: ExerciseLog[] = [
      {
        id: "cal-1",
        date: "2026-04-08",
        minutes: 35,
        circuit_done: true,
        walk_only: false,
        rpe: 7,
        notes: "",
        discipline: "calisthenics",
        routine_id: "cal-pull-grip",
      },
      {
        id: "mtb-1",
        date: "2026-04-09",
        minutes: 95,
        circuit_done: false,
        walk_only: false,
        rpe: 8,
        notes: "Sendero técnico",
        discipline: "mtb",
        details: {
          mtb: {
            distance_km: 26,
            elevation_m: 620,
            ride_type: "trail",
            terrain: "tecnico",
          },
        },
      },
    ];

    const fatigue = detectMtbFatigue(logs, "2026-04-10");
    expect(fatigue.active).toBe(true);

    // Next in rotation after cal-pull-grip would normally be cal-legs-core (isLegHeavy = true)
    const reco = recommendTodaySession(logs, profile, "2026-04-10");
    expect(reco.routine.template.isLegHeavy).toBe(false);
    expect(reco.mtbFatigue.active).toBe(true);
  });

  it("detects when a chain meets its unlock criteria to level up", () => {
    const profile = defaultFitnessProfile();
    profile.progressions.push.level = 2; // Flexiones estrictas: unlock 3x12 @ RPE <= 7

    const logs: ExerciseLog[] = [
      {
        id: "cal-push",
        date: "2026-04-10",
        minutes: 35,
        circuit_done: true,
        walk_only: false,
        rpe: 7,
        notes: "",
        discipline: "calisthenics",
        routine_id: "cal-push-core",
        details: {
          calisthenics: {
            focus: "push",
            total_sets: 3,
            total_reps: 36,
            total_hold_seconds: 0,
            sets: [
              {
                exercise_id: "push-2",
                chain_id: "push",
                level: 2,
                sets_done: 3,
                reps_per_set: 12,
                rpe: 7,
              },
            ],
          },
        },
      },
    ];

    const ready = detectProgressionReadiness(logs, profile);
    expect(ready.some((r) => r.chainId === "push" && r.nextLevel === 3)).toBe(true);
  });
});

describe("fitness analytics engine", () => {
  it("computes 84d heatmap, 8w volume/load series, MTB telemetry and balance alerts", () => {
    const logs: ExerciseLog[] = [
      {
        id: "e1",
        date: "2026-04-10",
        minutes: 90,
        circuit_done: false,
        walk_only: false,
        rpe: 8,
        notes: "",
        discipline: "mtb",
        details: {
          mtb: {
            distance_km: 24.5,
            elevation_m: 580,
            ride_type: "trail",
            terrain: "sendero",
          },
        },
      },
      {
        id: "e2",
        date: "2026-04-08",
        minutes: 60,
        circuit_done: false,
        walk_only: false,
        rpe: 5,
        notes: "",
        discipline: "mtb",
        details: {
          mtb: {
            distance_km: 18,
            elevation_m: 220,
            ride_type: "zone2",
            terrain: "pista",
          },
        },
      },
      {
        id: "e3",
        date: "2026-04-07",
        minutes: 35,
        circuit_done: true,
        walk_only: false,
        rpe: 7,
        notes: "",
        discipline: "calisthenics",
        details: {
          calisthenics: {
            focus: "push",
            total_sets: 6,
            total_reps: 60,
            total_hold_seconds: 0,
            sets: [
              { exercise_id: "push-2", chain_id: "push", level: 2, sets_done: 6, reps_per_set: 10 },
            ],
          },
        },
      },
    ];

    const summary = computeFitnessAnalytics(logs, "2026-04-10");
    expect(summary.heatmap84d).toHaveLength(84);
    expect(summary.weeklySeries8w).toHaveLength(8);
    expect(summary.mtb.rides30d).toBe(2);
    expect(summary.mtb.distanceKm30d).toBe(42.5);
    expect(summary.mtb.elevationM30d).toBe(800);
    expect(summary.mtb.zone2SharePct).toBe(50);
    expect(summary.mtb.intenseSharePct).toBe(50);
    // Heavy push with 0 pull + MTB with 0 mobility should trigger balance alerts
    expect(summary.balanceAlerts.length).toBeGreaterThanOrEqual(2);
    // MTB fatigue should mark leg muscles as fatigued in 7d map
    expect(summary.muscleStimulus7d.fatigued).toContain("quads");
  });
});
