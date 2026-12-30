import { describe, expect, it } from "vitest";
import {
  buildContextualHintKey,
  clearContextualHintSeen,
  isContextualHintSeen,
  markContextualHintSeen,
} from "../contextual-hints";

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

describe("contextual-hints", () => {
  it("isolates dismissed hints per userId and hintId without cross-account leakage", () => {
    const storage = createMemoryStorage();
    expect(buildContextualHintKey("user-1", "chat-whatsapp-gestures")).toBe(
      "colibri-hint-seen:v1:user-1:chat-whatsapp-gestures"
    );

    expect(
      isContextualHintSeen("user-1", "chat-whatsapp-gestures", storage)
    ).toBe(false);

    markContextualHintSeen("user-1", "chat-whatsapp-gestures", storage);

    expect(
      isContextualHintSeen("user-1", "chat-whatsapp-gestures", storage)
    ).toBe(true);
    expect(
      isContextualHintSeen("user-1", "accounts-ocr-shortcut", storage)
    ).toBe(false);
    expect(
      isContextualHintSeen("user-2", "chat-whatsapp-gestures", storage)
    ).toBe(false);

    clearContextualHintSeen("user-1", "chat-whatsapp-gestures", storage);
    expect(
      isContextualHintSeen("user-1", "chat-whatsapp-gestures", storage)
    ).toBe(false);
  });

  it("treats missing userId as already seen so unauthenticated views never flash hints", () => {
    const storage = createMemoryStorage();
    expect(isContextualHintSeen(null, "payables-voice-tip", storage)).toBe(true);
    expect(isContextualHintSeen("", "payables-voice-tip", storage)).toBe(true);
  });
});
