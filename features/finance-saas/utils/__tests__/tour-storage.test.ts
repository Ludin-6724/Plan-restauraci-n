import { describe, expect, it } from "vitest";
import {
  CURRENT_WELCOME_TOUR_VERSION,
  buildWelcomeTourStorageKey,
  clearLocalTourCompleted,
  readLocalTourCompleted,
  readLocalTourGoal,
  writeLocalTourCompleted,
} from "../tour-storage";

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
  };
}

describe("tour-storage", () => {
  it("namespaces tour completion by userId and version so shared browsers never leak state across accounts", () => {
    const storage = createMemoryStorage();
    expect(CURRENT_WELCOME_TOUR_VERSION).toBe(2);
    expect(buildWelcomeTourStorageKey("user-a", CURRENT_WELCOME_TOUR_VERSION)).toBe(
      "colibri-welcome-tour:v2:user-a"
    );

    expect(readLocalTourCompleted("user-a", CURRENT_WELCOME_TOUR_VERSION, storage)).toBe(false);

    writeLocalTourCompleted("user-a", "debt", CURRENT_WELCOME_TOUR_VERSION, storage);

    expect(readLocalTourCompleted("user-a", CURRENT_WELCOME_TOUR_VERSION, storage)).toBe(true);
    expect(readLocalTourGoal("user-a", CURRENT_WELCOME_TOUR_VERSION, storage)).toBe("debt");
    expect(readLocalTourCompleted("user-b", CURRENT_WELCOME_TOUR_VERSION, storage)).toBe(false);
    expect(readLocalTourCompleted("user-a", 1, storage)).toBe(false);
    expect(readLocalTourCompleted("user-a", CURRENT_WELCOME_TOUR_VERSION + 1, storage)).toBe(false);

    clearLocalTourCompleted("user-a", CURRENT_WELCOME_TOUR_VERSION, storage);
    expect(readLocalTourCompleted("user-a", CURRENT_WELCOME_TOUR_VERSION, storage)).toBe(false);
  });
});
