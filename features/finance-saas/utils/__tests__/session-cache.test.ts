import { describe, expect, it } from "vitest";
import {
  readCachedSaasSession,
  SAAS_SESSION_CACHE_TTL_MS,
  writeCachedSaasSession,
  type StorageLike,
} from "../session-cache";
import type { SaasSessionPayload } from "../../types";

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

const SAMPLE_OWNER_SESSION: SaasSessionPayload = {
  isOwner: true,
  userEmail: "owner@example.com",
  userName: "Owner",
  subscription: null,
  access: null,
  quota: null,
  bankDetails: {
    bankName: "Banco Industrial",
    accountType: "Monetaria",
    accountNumber: "123",
    accountHolder: "Owner",
    founderPriceGtq: 49,
    isConfigured: true,
  },
  pendingProofsCount: 0,
};

describe("saas session-cache", () => {
  it("isolates cached session strictly per userId", () => {
    const storage = createMemoryStorage();
    const now = 1_700_000_000_000;

    writeCachedSaasSession("user-a", SAMPLE_OWNER_SESSION, storage, now);

    expect(readCachedSaasSession("user-a", storage, now + 1000)).toEqual(
      SAMPLE_OWNER_SESSION
    );
    expect(readCachedSaasSession("user-b", storage, now + 1000)).toBeNull();
  });

  it("expires cached session after TTL and clears cleanly on null write", () => {
    const storage = createMemoryStorage();
    const now = 1_700_000_000_000;

    writeCachedSaasSession("user-a", SAMPLE_OWNER_SESSION, storage, now);
    expect(
      readCachedSaasSession(
        "user-a",
        storage,
        now + SAAS_SESSION_CACHE_TTL_MS + 1
      )
    ).toBeNull();

    writeCachedSaasSession("user-a", null, storage, now);
    expect(readCachedSaasSession("user-a", storage, now)).toBeNull();
  });
});
