import { describe, expect, it } from "vitest";
import { defaultFitnessProfile } from "@/lib/storage";
import type { BodyMetricEntry, ExerciseLog } from "@/lib/types";
import {
  computeBodyMetricsSummary,
  kgToLb,
  lbToKg,
} from "../body-metrics";

describe("body metrics & hybrid relative-strength engine", () => {
  it("converts cleanly between kg and lb", () => {
    const kg = lbToKg(165);
    expect(kg).toBeCloseTo(74.84, 1);
    expect(kgToLb(kg)).toBeCloseTo(165, 0);
  });

  it("computes rolling avg, 30d delta, calisthenics tonnage and MTB vertical work", () => {
    const profile = defaultFitnessProfile();
    profile.progressions.push.level = 3;

    const metrics: BodyMetricEntry[] = [
      { id: "m1", date: "2026-03-20", weight_kg: 76.5 },
      { id: "m2", date: "2026-04-06", weight_kg: 75.4 },
      { id: "m3", date: "2026-04-10", weight_kg: 75.0 },
    ];

    const logs: ExerciseLog[] = [
      {
        id: "c1",
        date: "2026-04-09",
        minutes: 35,
        circuit_done: true,
        walk_only: false,
        rpe: 7,
        notes: "",
        discipline: "calisthenics",
        details: {
          calisthenics: {
            focus: "push",
            total_sets: 3,
            total_reps: 30,
            total_hold_seconds: 0,
            sets: [
              {
                exercise_id: "push-3",
                chain_id: "push",
                level: 3,
                sets_done: 3,
                reps_per_set: 10,
              },
            ],
          },
        },
      },
      {
        id: "r1",
        date: "2026-04-08",
        minutes: 90,
        circuit_done: false,
        walk_only: false,
        rpe: 8,
        notes: "",
        discipline: "mtb",
        details: {
          mtb: {
            distance_km: 30,
            elevation_m: 900,
            ride_type: "trail",
            terrain: "tecnico",
          },
        },
      },
    ];

    const summary = computeBodyMetricsSummary(metrics, logs, profile, "2026-04-10");
    expect(summary.currentWeightKg).toBe(75.0);
    expect(summary.rollingAvg7dKg).toBe(75.2);
    expect(summary.delta30dKg).toBe(-1.5);
    expect(summary.effectiveCalisthenicsTonnage14dKg).toBeGreaterThan(1500);
    expect(summary.mtbClimbingWork30dKj).toBeGreaterThan(700);
    expect(summary.mtbGradientMeterPerKm).toBe(30);
    expect(summary.healthAlert).toBeNull();
  });

  it("raises a protective health alert when weekly weight loss exceeds 1 kg/week", () => {
    const profile = defaultFitnessProfile();
    const metrics: BodyMetricEntry[] = [
      { id: "m1", date: "2026-04-01", weight_kg: 80.0 },
      { id: "m2", date: "2026-04-10", weight_kg: 78.0 },
    ];
    const summary = computeBodyMetricsSummary(metrics, [], profile, "2026-04-10");
    expect(summary.weeklyRateKg).not.toBeNull();
    expect(summary.weeklyRateKg!).toBeLessThan(-1);
    expect(summary.healthAlert).toBeTruthy();
  });
});
