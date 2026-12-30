import type { GuidedOnboardingStep } from "@/features/finance/hooks/use-finance-overview";
import { ONBOARDING_GOALS, type OnboardingGoal } from "@/features/finance/types";
import type { FeatureShowcaseId } from "./feature-showcase";

export const CURRENT_WELCOME_TOUR_VERSION = 1;

export const COLIBRI_OPEN_WELCOME_TOUR_EVENT = "colibri:open-welcome-tour";
export const COLIBRI_OPEN_HELP_CENTER_EVENT = "colibri:open-help-center";
export const COLIBRI_OPEN_SETUP_WIZARD_EVENT = "colibri:open-setup-wizard";

export type WelcomeTourPhase = "story" | "spotlight" | "capture";

interface StoredTourRecord {
  completedAt: string;
  goal: OnboardingGoal | null;
  version: number;
}

const listeners = new Set<() => void>();

export function buildWelcomeTourStorageKey(
  userId: string,
  version: number = CURRENT_WELCOME_TOUR_VERSION
): string {
  return `colibri-welcome-tour:v${version}:${userId}`;
}

export function subscribeWelcomeTourStorage(cb: () => void): () => void {
  listeners.add(cb);
  if (typeof window === "undefined") {
    return () => {
      listeners.delete(cb);
    };
  }
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}

function notifyTourStorageChanged() {
  listeners.forEach((cb) => cb());
}

function readRecord(
  userId: string | null | undefined,
  version: number = CURRENT_WELCOME_TOUR_VERSION,
  storage?: Pick<Storage, "getItem"> | null
): StoredTourRecord | null {
  const uid = userId?.trim();
  if (!uid) return null;
  const targetStorage =
    storage ?? (typeof window !== "undefined" ? window.localStorage : null);
  if (!targetStorage) return null;

  try {
    const raw = targetStorage.getItem(buildWelcomeTourStorageKey(uid, version));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredTourRecord>;
    if (!parsed || typeof parsed.completedAt !== "string") return null;
    const rawGoal = typeof parsed.goal === "string" ? parsed.goal : "";
    const goal: OnboardingGoal | null = (
      ONBOARDING_GOALS as readonly string[]
    ).includes(rawGoal)
      ? (rawGoal as OnboardingGoal)
      : null;
    return {
      completedAt: parsed.completedAt,
      goal,
      version: typeof parsed.version === "number" ? parsed.version : version,
    };
  } catch {
    return null;
  }
}

export function readLocalTourCompleted(
  userId: string | null | undefined,
  version: number = CURRENT_WELCOME_TOUR_VERSION,
  storage?: Pick<Storage, "getItem"> | null
): boolean {
  const rec = readRecord(userId, version, storage);
  return Boolean(rec && rec.version >= version);
}

export function readLocalTourGoal(
  userId: string | null | undefined,
  version: number = CURRENT_WELCOME_TOUR_VERSION,
  storage?: Pick<Storage, "getItem"> | null
): OnboardingGoal | null {
  return readRecord(userId, version, storage)?.goal ?? null;
}

export function writeLocalTourCompleted(
  userId: string | null | undefined,
  goal: OnboardingGoal | null = null,
  version: number = CURRENT_WELCOME_TOUR_VERSION,
  storage?: Pick<Storage, "setItem"> | null
): void {
  const uid = userId?.trim();
  if (!uid) return;
  const targetStorage =
    storage ?? (typeof window !== "undefined" ? window.localStorage : null);
  if (!targetStorage) return;

  try {
    const payload: StoredTourRecord = {
      completedAt: new Date().toISOString(),
      goal,
      version,
    };
    targetStorage.setItem(
      buildWelcomeTourStorageKey(uid, version),
      JSON.stringify(payload)
    );
  } catch {
    /* Ignore restricted storage environments */
  }
  notifyTourStorageChanged();
}

export function clearLocalTourCompleted(
  userId: string | null | undefined,
  version: number = CURRENT_WELCOME_TOUR_VERSION,
  storage?: Pick<Storage, "removeItem"> | null
): void {
  const uid = userId?.trim();
  if (!uid) return;
  const targetStorage =
    storage ?? (typeof window !== "undefined" ? window.localStorage : null);
  if (!targetStorage) return;

  try {
    targetStorage.removeItem(buildWelcomeTourStorageKey(uid, version));
  } catch {
    /* Ignore restricted storage environments */
  }
  notifyTourStorageChanged();
}

export function openColibriWelcomeTour(options?: {
  startPhase?: WelcomeTourPhase;
}): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(COLIBRI_OPEN_WELCOME_TOUR_EVENT, {
      detail: {
        startPhase: options?.startPhase ?? "story",
      },
    })
  );
}

export function openColibriHelpCenter(initialVideoId?: FeatureShowcaseId): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(COLIBRI_OPEN_HELP_CENTER_EVENT, {
      detail: {
        initialVideoId: initialVideoId ?? null,
      },
    })
  );
}

export function openColibriSetupWizard(options?: {
  startStep?: GuidedOnboardingStep;
}): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(COLIBRI_OPEN_SETUP_WIZARD_EVENT, {
      detail: {
        startStep: options?.startStep ?? "liquid",
      },
    })
  );
}

const CALENDAR_VISITED_KEY = "colibri-calendar-visited:v1";
const calendarVisitedListeners = new Set<() => void>();

export function buildCalendarVisitedStorageKey(
  userId?: string | null
): string {
  const uid = userId?.trim();
  return uid ? `${CALENDAR_VISITED_KEY}:${uid}` : CALENDAR_VISITED_KEY;
}

export function subscribeColibriCalendarVisited(cb: () => void): () => void {
  calendarVisitedListeners.add(cb);
  if (typeof window === "undefined") {
    return () => {
      calendarVisitedListeners.delete(cb);
    };
  }
  window.addEventListener("storage", cb);
  return () => {
    calendarVisitedListeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}

export function readColibriCalendarVisited(
  userId?: string | null,
  storage?: Pick<Storage, "getItem"> | null
): boolean {
  const targetStorage =
    storage ?? (typeof window !== "undefined" ? window.localStorage : null);
  if (!targetStorage) return false;
  try {
    return (
      targetStorage.getItem(buildCalendarVisitedStorageKey(userId)) === "1" ||
      targetStorage.getItem(CALENDAR_VISITED_KEY) === "1"
    );
  } catch {
    return false;
  }
}

export function markColibriCalendarVisited(
  userId?: string | null,
  storage?: Pick<Storage, "setItem"> | null
): void {
  const targetStorage =
    storage ?? (typeof window !== "undefined" ? window.localStorage : null);
  if (!targetStorage) return;
  try {
    targetStorage.setItem(buildCalendarVisitedStorageKey(userId), "1");
  } catch {
    /* Ignore restricted storage environments */
  }
  calendarVisitedListeners.forEach((cb) => cb());
}
