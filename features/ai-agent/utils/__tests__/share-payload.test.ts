import { describe, expect, it } from "vitest";
import {
  COLIBRI_SHARE_CACHE,
  MAX_SHARED_IMAGE_BYTES,
  SHARED_IMAGE_KEY,
  SHARED_META_KEY,
  composeSharedPromptText,
  consumeSharedColibriPayload,
} from "../share-payload";

function createMockCacheStorage(initialEntries: Record<string, Response>) {
  const store = new Map<string, Response>(Object.entries(initialEntries));
  const cache = {
    match: async (key: RequestInfo | URL) => store.get(String(key)),
    delete: async (key: RequestInfo | URL) => store.delete(String(key)),
  } as unknown as Cache;

  const storage = {
    open: async (name: string) => {
      if (name !== COLIBRI_SHARE_CACHE) {
        throw new Error(`Unexpected cache name: ${name}`);
      }
      return cache;
    },
  } as unknown as CacheStorage;

  return { storage, store };
}

describe("share-payload", () => {
  it("composes deduplicated shared text from Android share metadata", () => {
    expect(
      composeSharedPromptText({
        title: "IBKR Fill",
        text: "IBKR Fill",
        url: "",
      })
    ).toBe("IBKR Fill");

    expect(
      composeSharedPromptText({
        title: "AAPL Call",
        text: "Revisa si sigue rentable",
        url: "https://example.com",
      })
    ).toBe("AAPL Call — Revisa si sigue rentable — https://example.com");

    expect(composeSharedPromptText({ title: "   ", text: "" })).toBeNull();
  });

  it("consumes image + metadata from Cache API and deletes them immediately", async () => {
    const pngBlob = new Blob([new Uint8Array([137, 80, 78, 71])], {
      type: "image/png",
    });
    const { storage, store } = createMockCacheStorage({
      [SHARED_IMAGE_KEY]: new Response(pngBlob, {
        headers: { "Content-Type": "image/png" },
      }),
      [SHARED_META_KEY]: new Response(
        JSON.stringify({ title: "Compra IBKR", text: "NVDA 135C" }),
        { headers: { "Content-Type": "application/json" } }
      ),
    });

    const result = await consumeSharedColibriPayload(
      storage,
      async (blob) => `data:${blob.type};base64,iVBORw==`
    );

    expect(result).toEqual({
      imageDataUrl: "data:image/png;base64,iVBORw==",
      text: "Compra IBKR — NVDA 135C",
    });
    expect(store.size).toBe(0);
  });

  it("rejects unsupported MIME types while still cleaning up cache", async () => {
    const { storage, store } = createMockCacheStorage({
      [SHARED_IMAGE_KEY]: new Response(new Blob(["%PDF-1.4"], { type: "application/pdf" }), {
        headers: { "Content-Type": "application/pdf" },
      }),
    });

    const result = await consumeSharedColibriPayload(storage, async () => "unused");

    expect(result).toEqual({
      imageDataUrl: null,
      text: null,
      rejectedReason: "unsupported_type",
    });
    expect(store.size).toBe(0);
  });

  it("rejects oversized images beyond MAX_SHARED_IMAGE_BYTES (15 MB)", async () => {
    const huge = new Blob([new Uint8Array(MAX_SHARED_IMAGE_BYTES + 1)], {
      type: "image/jpeg",
    });
    const { storage, store } = createMockCacheStorage({
      [SHARED_IMAGE_KEY]: new Response(huge, {
        headers: { "Content-Type": "image/jpeg" },
      }),
    });

    const result = await consumeSharedColibriPayload(storage, async () => "unused");

    expect(result).toEqual({
      imageDataUrl: null,
      text: null,
      rejectedReason: "too_large",
    });
    expect(store.size).toBe(0);
  });

  it("accepts HEIC camera photos for client-side transcoding", async () => {
    const heicBlob = new Blob([new Uint8Array([0, 0, 0, 24])], {
      type: "image/heic",
    });
    const { storage, store } = createMockCacheStorage({
      [SHARED_IMAGE_KEY]: new Response(heicBlob, {
        headers: { "Content-Type": "image/heic" },
      }),
    });

    const result = await consumeSharedColibriPayload(
      storage,
      async () => "data:image/jpeg;base64,/9j/4AAQ"
    );

    expect(result).toEqual({
      imageDataUrl: "data:image/jpeg;base64,/9j/4AAQ",
      text: null,
    });
    expect(store.size).toBe(0);
  });

  it("returns null when cache is empty or CacheStorage is unavailable", async () => {
    const { storage } = createMockCacheStorage({});
    expect(await consumeSharedColibriPayload(storage)).toBeNull();
    expect(await consumeSharedColibriPayload(undefined)).toBeNull();
  });
});
