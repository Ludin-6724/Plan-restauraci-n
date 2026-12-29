import { describe, expect, it, vi } from "vitest";
import {
  attemptChunkErrorReload,
  CHUNK_RELOAD_COOLDOWN_MS,
  fetchWithTimeout,
  isChunkLoadLikeError,
  withTimeout,
  type SimpleStorageLike,
} from "../boot-resilience";
import { hasSupabaseAuthCookie } from "../supabase/auth-cookie";

function makeMemoryStorage(): SimpleStorageLike {
  const store = new Map<string, string>();
  return {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => {
      store.set(k, v);
    },
  };
}

describe("boot-resilience primitives", () => {
  it("withTimeout resolves fast promises without timing out and returns fallback on hang or rejection", async () => {
    const fast = await withTimeout(Promise.resolve("ok"), 500, "fallback");
    expect(fast).toEqual({ value: "ok", timedOut: false });

    const rejected = await withTimeout(
      Promise.reject(new Error("boom")),
      500,
      "fallback"
    );
    expect(rejected).toEqual({ value: "fallback", timedOut: false });

    const neverSettles = new Promise<string>(() => {});
    const timedOut = await withTimeout(neverSettles, 25, "fallback");
    expect(timedOut).toEqual({ value: "fallback", timedOut: true });
  });

  it("fetchWithTimeout aborts hanging requests when timeout elapses", async () => {
    const hangingFetch = vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        })
    ) as unknown as typeof fetch;

    await expect(
      fetchWithTimeout("/api/saas/session", { cache: "no-store" }, 25, hangingFetch)
    ).rejects.toMatchObject({ name: "AbortError" });
  });

  it("detects Turbopack/Webpack chunk load errors and ignores normal runtime errors", () => {
    expect(isChunkLoadLikeError(new Error("ChunkLoadError: Loading chunk 123 failed"))).toBe(
      true
    );
    expect(
      isChunkLoadLikeError(
        new TypeError("Failed to fetch dynamically imported module: https://app/_next/static/x.js")
      )
    ).toBe(true);
    expect(
      isChunkLoadLikeError("Missing worker bootstrap config for turbopack chunk")
    ).toBe(true);
    expect(isChunkLoadLikeError(new Error("Network error 500"))).toBe(false);
    expect(isChunkLoadLikeError(null)).toBe(false);
  });

  it("guards chunk error reload with a 15s cooldown to prevent infinite reload loops", () => {
    const storage = makeMemoryStorage();
    const reload = vi.fn();
    const t0 = 1_800_000_000_000;

    expect(attemptChunkErrorReload({ storage, nowMs: t0, reload })).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);

    // Within cooldown window -> suppressed
    expect(
      attemptChunkErrorReload({
        storage,
        nowMs: t0 + CHUNK_RELOAD_COOLDOWN_MS - 1000,
        reload,
      })
    ).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);

    // After cooldown window -> allowed again
    expect(
      attemptChunkErrorReload({
        storage,
        nowMs: t0 + CHUNK_RELOAD_COOLDOWN_MS + 1,
        reload,
      })
    ).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it("short-circuits proxy auth check when no Supabase auth cookie is present", () => {
    expect(hasSupabaseAuthCookie([])).toBe(false);
    expect(
      hasSupabaseAuthCookie([{ name: "sb-wkkafsdnhdytenyrquur-auth-token.0", value: "base64-abc" }])
    ).toBe(true);
  });
});
