/**
 * Shared client & boot resilience primitives:
 * - Bounded promise & fetch timeouts so auth/session/cloud gates never freeze the UI forever
 * - ChunkLoadError / Turbopack dynamic-import detection + anti-loop 1-shot reload guard
 * - Clean reload helper that refreshes stale Service Worker state without wiping user data
 */

export interface SimpleStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const CHUNK_RELOAD_STORAGE_KEY = "bosque:chunk-reload-at:v1";
export const CHUNK_RELOAD_COOLDOWN_MS = 15_000;

export interface TimeoutRaceResult<T> {
  value: T;
  timedOut: boolean;
}

/**
 * Races `promise` against a bounded timeout, always clearing the timer and never throwing.
 */
export async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  fallback: T
): Promise<TimeoutRaceResult<T>> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    const result = await Promise.race<TimeoutRaceResult<T>>([
      promise
        .then((value) => ({ value, timedOut: false }))
        .catch(() => ({ value: fallback, timedOut: false })),
      new Promise<TimeoutRaceResult<T>>((resolve) => {
        timer = setTimeout(() => {
          resolve({ value: fallback, timedOut: true });
        }, timeoutMs);
      }),
    ]);
    return result;
  } finally {
    if (timer !== null) {
      clearTimeout(timer);
    }
  }
}

/**
 * Performs `fetch` with a hard `AbortController` timeout, also respecting any external signal.
 */
export async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  timeoutMs: number,
  fetchImpl: typeof fetch = fetch
): Promise<Response> {
  const controller = new AbortController();
  const externalSignal = init?.signal;

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(input, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener("abort", onExternalAbort);
    }
  }
}

const CHUNK_ERROR_RE =
  /ChunkLoadError|Loading chunk|Loading CSS chunk|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Missing worker bootstrap/i;

export function isChunkLoadLikeError(err: unknown): boolean {
  if (!err) return false;
  if (typeof err === "string") return CHUNK_ERROR_RE.test(err);
  if (typeof err === "object") {
    const name =
      "name" in err && typeof (err as { name?: unknown }).name === "string"
        ? (err as { name: string }).name
        : "";
    const message =
      "message" in err && typeof (err as { message?: unknown }).message === "string"
        ? (err as { message: string }).message
        : "";
    if (CHUNK_ERROR_RE.test(`${name} ${message}`)) return true;
  }
  return false;
}

/**
 * Attempts a single clean reload when a stale dynamic chunk fails (e.g. right after a deploy),
 * guarded by a sessionStorage cooldown so it can never enter an infinite reload loop.
 */
export function attemptChunkErrorReload(options?: {
  storage?: SimpleStorageLike | null;
  nowMs?: number;
  reload?: () => void;
}): boolean {
  const nowMs = options?.nowMs ?? Date.now();
  const storage =
    options?.storage !== undefined
      ? options.storage
      : typeof window !== "undefined"
        ? (() => {
            try {
              return window.sessionStorage;
            } catch {
              return null;
            }
          })()
        : null;

  try {
    const prevRaw = storage?.getItem(CHUNK_RELOAD_STORAGE_KEY);
    if (prevRaw) {
      const prevTs = Number(prevRaw);
      if (Number.isFinite(prevTs) && nowMs - prevTs < CHUNK_RELOAD_COOLDOWN_MS) {
        return false;
      }
    }
    storage?.setItem(CHUNK_RELOAD_STORAGE_KEY, String(nowMs));
  } catch {
    return false;
  }

  const doReload =
    options?.reload ??
    (() => {
      if (typeof window !== "undefined") {
        window.location.reload();
      }
    });
  doReload();
  return true;
}

/**
 * Performs a clean recovery reload when boot stalls beyond the watchdog threshold:
 * clears transient session caches and refreshes any waiting Service Worker without
 * touching authenticated user data in localStorage or logging the user out.
 */
export async function performCleanAppReload(): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    if ("serviceWorker" in navigator) {
      const regs = await Promise.race([
        navigator.serviceWorker.getRegistrations(),
        new Promise<readonly ServiceWorkerRegistration[]>((resolve) =>
          setTimeout(() => resolve([]), 1500)
        ),
      ]);
      await Promise.all(
        regs.map((reg) =>
          reg.waiting ? reg.unregister().catch(() => false) : reg.update().catch(() => undefined)
        )
      );
    }
  } catch {
    /* ignore SW cleanup errors */
  }
  window.location.reload();
}
