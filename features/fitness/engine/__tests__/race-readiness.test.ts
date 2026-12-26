import { describe, expect, it } from "vitest";
import type { CalendarEvent } from "@/features/calendar/types";
import { defaultFitnessProfile } from "@/lib/storage";
import type { ExerciseLog, FitnessRaceGoal } from "@/lib/types";
import {
  detectCalendarRaceCandidates,
  evaluateRaceReadiness,
  parseRaceMetricsFromText,
} from "../race-readiness";
import { recommendTodaySession } from "../recommendation";
import { buildFitnessCoachSnapshot } from "../coach-brief";

const makeRace = (raceDate: string, km = 50, elev = 1400): FitnessRaceGoal => ({
  id: "race-1",
  title: "Maratón MTB Tecpán 50K",
  race_date: raceDate,
  target_distance_km: km,
  target_elevation_m: elev,
  location: "Tecpán",
  notes: "",
  calendar_event_id: null,
  status: "active",
  created_at: "2026-04-01T00:00:00Z",
  updated_at: "2026-04-01T00:00:00Z",
});

describe("race periodization, calendar linking & coach snapshot", () => {
  it("classifies base, specific, taper, and race_day phases accurately", () => {
    expect(evaluateRaceReadiness(makeRace("2026-06-15"), [], "2026-04-10").phase).toBe("base");
    expect(evaluateRaceReadiness(makeRace("2026-05-10"), [], "2026-04-10").phase).toBe("specific");
    expect(evaluateRaceReadiness(makeRace("2026-04-17"), [], "2026-04-10").phase).toBe("taper");
    expect(evaluateRaceReadiness(makeRace("2026-04-10"), [], "2026-04-10").phase).toBe("race_day");
  });

  it("computes real km/elevation gaps and blocks leg-heavy calisthenics during tapering", () => {
    const profile = defaultFitnessProfile();
    profile.split_mode = "hybrid_ppl";
    const taperRace = makeRace("2026-04-16", 50, 1400); // 6 days out -> taper

    const logs: ExerciseLog[] = [
      {
        id: "c-prev",
        date: "2026-04-08",
        minutes: 35,
        circuit_done: true,
        walk_only: false,
        rpe: 7,
        notes: "",
        discipline: "calisthenics",
        routine_id: "cal-pull-grip", // next would normally be cal-legs-core
      },
      {
        id: "m-1",
        date: "2026-04-05",
        minutes: 110,
        circuit_done: false,
        walk_only: false,
        rpe: 7,
        notes: "",
        discipline: "mtb",
        details: {
          mtb: {
            distance_km: 25,
            elevation_m: 700,
            ride_type: "long_ride",
            terrain: "sendero",
          },
        },
      },
    ];

    const evalRes = evaluateRaceReadiness(taperRace, logs, "2026-04-10");
    expect(evalRes.isTapering).toBe(true);
    expect(evalRes.longestRideKm30d).toBe(25);
    expect(evalRes.distanceCoveragePct).toBe(50);
    expect(evalRes.elevationCoveragePct).toBe(50);
    expect(evalRes.weeklyActions[0]).toContain("Descarga activa");

    const reco = recommendTodaySession(logs, profile, "2026-04-10", taperRace);
    expect(reco.routine.template.isLegHeavy).toBe(false);
    expect(reco.reason).toContain("Tapering");

    const snapshot = buildFitnessCoachSnapshot({
      logs,
      bodyMetrics: [{ id: "b1", date: "2026-04-10", weight_kg: 75 }],
      raceGoals: [taperRace],
      profile,
      todayIso: "2026-04-10",
    });
    expect(snapshot).toContain("FITNESS_COACH_SNAPSHOT:");
    expect(snapshot).toContain("Maratón MTB Tecpán 50K");
    expect(snapshot).toContain("fase=Tapering");
    expect(snapshot).toContain("Peso corporal:");
  });

  it("extracts distance & elevation and detects unlinked race candidates from calendar events", () => {
    const parsed = parseRaceMetricsFromText("Carrera MTB 60 km con +1850m desnivel");
    expect(parsed.distanceKm).toBe(60);
    expect(parsed.elevationM).toBe(1850);

    const events: CalendarEvent[] = [
      {
        id: "ev-race",
        user_id: "u1",
        title: "Gran Fondo MTB 48 km +1250m",
        starts_at: "2026-05-20T12:00:00.000Z",
        ends_at: "2026-05-20T16:00:00.000Z",
        all_day: false,
        category: "salud",
        location: "Antigua",
        notes: "",
        status: "CONFIRMED",
        reminder_minutes_before: 1440,
        remind_at: null,
        reminder_status: "PENDING",
        reminded_at: null,
        recurrence_group_id: null,
        source: "MANUAL",
        source_ref: null,
        created_at: "2026-04-01T00:00:00Z",
        updated_at: "2026-04-01T00:00:00Z",
      },
      {
        id: "ev-work",
        user_id: "u1",
        title: "Reunión con cliente",
        starts_at: "2026-04-15T15:00:00.000Z",
        ends_at: "2026-04-15T16:00:00.000Z",
        all_day: false,
        category: "empresa",
        location: "",
        notes: "",
        status: "CONFIRMED",
        reminder_minutes_before: 15,
        remind_at: null,
        reminder_status: "PENDING",
        reminded_at: null,
        recurrence_group_id: null,
        source: "MANUAL",
        source_ref: null,
        created_at: "2026-04-01T00:00:00Z",
        updated_at: "2026-04-01T00:00:00Z",
      },
    ];

    const candidates = detectCalendarRaceCandidates(events, [], "2026-04-10");
    expect(candidates).toHaveLength(1);
    expect(candidates[0].eventId).toBe("ev-race");
    expect(candidates[0].inferredDistanceKm).toBe(48);
    expect(candidates[0].inferredElevationM).toBe(1250);
  });
});
