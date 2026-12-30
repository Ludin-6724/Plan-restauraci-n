import { describe, expect, it } from "vitest";
import {
  formatDateDividerLabel,
  formatMessageTime,
  getLocalDayKey,
  mergeColibriThreads,
  searchColibriMessages,
} from "../chat-timeline";
import type { PersistedChatMessage } from "../thread-storage";

describe("chat-timeline utilities", () => {
  it("formats local HH:mm time cleanly and returns empty string on invalid inputs", () => {
    const dt = new Date(2026, 11, 30, 9, 5, 0);
    expect(formatMessageTime(dt.getTime())).toBe("09:05");
    expect(formatMessageTime(undefined)).toBe("");
    expect(formatMessageTime(0)).toBe("");
    expect(formatMessageTime(Number.NaN)).toBe("");
  });

  it("formats WhatsApp-style date divider labels for Hoy, Ayer, same year, and prior year", () => {
    const now = new Date(2026, 11, 30, 14, 0, 0); // Dec 30, 2026
    const today = new Date(2026, 11, 30, 8, 30, 0).getTime();
    const yesterday = new Date(2026, 11, 29, 22, 10, 0).getTime();
    const earlierSameYear = new Date(2026, 11, 24, 10, 0, 0).getTime();
    const previousYear = new Date(2025, 4, 15, 10, 0, 0).getTime();

    expect(formatDateDividerLabel(today, now)).toBe("Hoy");
    expect(formatDateDividerLabel(yesterday, now)).toBe("Ayer");
    expect(formatDateDividerLabel(earlierSameYear, now)).toBe("24 dic");
    expect(formatDateDividerLabel(previousYear, now)).toBe("15 may 2025");
    expect(getLocalDayKey(today)).toBe("2026-12-30");
  });

  it("merges local and cloud threads non-destructively in chronological order without duplicates", () => {
    const local: PersistedChatMessage[] = [
      { id: "m1", kind: "user", text: "Gaste Q45 en cafe", createdAt: 1_000 },
      {
        id: "m2",
        kind: "user",
        text: "Pague tarjeta BAC",
        createdAt: 2_000,
        voiceNote: {
          audioId: "vn-local",
          durationSec: 4,
          waveform: [20, 80],
          status: "ready",
        },
      },
      { id: "m4", kind: "user", text: "Solo en laptop", createdAt: 4_000 },
    ];
    const cloud: PersistedChatMessage[] = [
      { id: "m2", kind: "user", text: "Pague tarjeta BAC", createdAt: 2_000 },
      { id: "m3", kind: "assistant", text: "Listo en telefono", createdAt: 3_000 },
    ];

    const merged = mergeColibriThreads(local, cloud);
    expect(merged.map((m) => m.id)).toEqual(["m1", "m2", "m3", "m4"]);
    // Preserves local voiceNote metadata on shared message m2
    expect(
      (merged[1] as Extract<PersistedChatMessage, { kind: "user" }>).voiceNote?.audioId
    ).toBe("vn-local");
  });

  it("searches case- and accent-insensitively across text, voice transcripts, and receipts", () => {
    const thread: PersistedChatMessage[] = [
      { id: "u1", kind: "user", text: "Gasté Q60 en café con leche" },
      { id: "a1", kind: "assistant", text: "Tu saldo en Banco Industrial es Q5,000." },
      {
        id: "r1",
        kind: "receipt",
        title: "Gasto registrado · Alimentación",
        detail: "Q60.00 en Starbucks",
        detailLines: ["Tarjeta Visa BAC"],
        undoTarget: { kind: "FINANCE_TX_CREATED", txId: "tx-1" },
      },
    ];

    expect(searchColibriMessages(thread, "cafe")).toEqual(["u1"]);
    expect(searchColibriMessages(thread, "alimentacion starbucks")).toEqual(["r1"]);
    expect(searchColibriMessages(thread, "banco industrial")).toEqual(["a1"]);
    expect(searchColibriMessages(thread, "   ")).toEqual([]);
  });
});
