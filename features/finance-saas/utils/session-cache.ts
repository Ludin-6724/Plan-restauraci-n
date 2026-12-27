import type { SaasSessionPayload } from "../types";

export const SAAS_SESSION_CACHE_PREFIX = "colibri:saas-session:v1:";
export const SAAS_SESSION_CACHE_TTL_MS = 15 * 60_000;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function defaultStorage(): StorageLike | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function saasSessionCacheKey(uid: string): string {
  return `${SAAS_SESSION_CACHE_PREFIX}${uid}`;
}

export function readCachedSaasSession(
  uid: string | null,
  storage: StorageLike | null = defaultStorage(),
  nowMs: number = Date.now()
): SaasSessionPayload | null {
  if (!uid || !storage) return null;
  try {
    const raw = storage.getItem(saasSessionCacheKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      savedAt?: number;
      payload?: SaasSessionPayload;
    };
    if (
      !parsed?.payload ||
      typeof parsed.savedAt !== "number" ||
      nowMs - parsed.savedAt > SAAS_SESSION_CACHE_TTL_MS
    ) {
      return null;
    }
    return parsed.payload;
  } catch {
    return null;
  }
}

export function writeCachedSaasSession(
  uid: string,
  payload: SaasSessionPayload | null,
  storage: StorageLike | null = defaultStorage(),
  nowMs: number = Date.now()
): void {
  if (!uid || !storage) return;
  try {
    const key = saasSessionCacheKey(uid);
    if (!payload) {
      storage.removeItem(key);
      return;
    }
    storage.setItem(key, JSON.stringify({ savedAt: nowMs, payload }));
  } catch {
    /* ignore storage restrictions */
  }
}
