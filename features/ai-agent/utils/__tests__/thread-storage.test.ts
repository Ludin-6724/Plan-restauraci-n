import { describe, expect, it } from "vitest";
import {
  sanitizeColibriMessages,
  type PersistedChatMessage,
} from "../thread-storage";

describe("sanitizeColibriMessages", () => {
  it("strips heavy base64 image URLs from user and error bubbles while preserving hadImage", () => {
    const input: PersistedChatMessage[] = [
      {
        id: "m1",
        kind: "user",
        text: "Revisa esta captura",
        imagePreviewUrl: "data:image/jpeg;base64,AAAA1234567890",
      },
      {
        id: "m2",
        kind: "error",
        text: "Timeout",
        retryText: "Revisa esta captura",
        retryImageDataUrl: "data:image/jpeg;base64,BBBB1234567890",
      },
      {
        id: "m3",
        kind: "assistant",
        text: "Listo.",
      },
    ];

    const cleaned = sanitizeColibriMessages(input);
    expect(cleaned[0]).toEqual({
      id: "m1",
      kind: "user",
      text: "Revisa esta captura",
      hadImage: true,
    });
    expect("imagePreviewUrl" in cleaned[0]!).toBe(false);
    expect(cleaned[1]).toEqual({
      id: "m2",
      kind: "error",
      text: "Timeout",
      retryText: "Revisa esta captura",
    });
    expect("retryImageDataUrl" in cleaned[1]!).toBe(false);
    expect(cleaned[2]).toEqual({ id: "m3", kind: "assistant", text: "Listo." });
  });

  it("caps stored messages to the latest 30 entries", () => {
    const many: PersistedChatMessage[] = Array.from({ length: 42 }, (_, idx) => ({
      id: `id-${idx}`,
      kind: "assistant",
      text: `msg ${idx}`,
    }));
    const cleaned = sanitizeColibriMessages(many);
    expect(cleaned).toHaveLength(30);
    expect(cleaned[0]!.id).toBe("id-12");
    expect(cleaned[29]!.id).toBe("id-41");
  });
});
