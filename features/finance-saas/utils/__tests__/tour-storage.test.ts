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
    expect(buildWelcomeTourStorageKey("user-a", 1)).toBe(
      "colibri-welcome-tour:v1:user-a"
    );

    expect(readLocalTourCompleted("user-a", 1, storage)).toBe(false);

    writeLocalTourCompleted("user-a", "debt", CURRENT_WELCOME_TOUR_VERSION, storage);

    expect(readLocalTourCompleted("user-a", 1, storage)).toBe(true);
    expect(readLocalTourGoal("user-a", 1, storage)).toBe("debt");
    expect(readLocalTourCompleted("user-b", 1, storage)).toBe(false);
    expect(readLocalTourCompleted("user-a", 2, storage)).toBe(false);

    clearLocalTourCompleted("user-a", 1, storage);
    expect(readLocalTourCompleted("user-a", 1, storage)).toBe(false);
  });
});
