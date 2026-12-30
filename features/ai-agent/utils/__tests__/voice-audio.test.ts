import { describe, expect, it } from "vitest";
import {
  VOICE_SAMPLE_RATE,
  concatPcmChunks,
  decodePcm16kWav,
  downsampleWaveformPeaks,
  encodePcm16kToWav,
  formatVoiceDuration,
  joinTinyAsrWords,
} from "../voice-audio";

describe("voice-audio utilities", () => {
  it("encodes 16 kHz mono Float32 PCM chunks into a valid 16-bit RIFF/WAVE buffer and decodes back", () => {
    const chunkA = new Float32Array([0, 0.5, -0.5, 1.5, -1.5]);
    const chunkB = new Float32Array([0.25, -0.25]);
    const wav = encodePcm16kToWav([chunkA, chunkB]);

    expect(wav.byteLength).toBe(44 + 7 * 2);

    const view = new DataView(wav);
    const riff = String.fromCharCode(
      view.getUint8(0),
      view.getUint8(1),
      view.getUint8(2),
      view.getUint8(3)
    );
    const wave = String.fromCharCode(
      view.getUint8(8),
      view.getUint8(9),
      view.getUint8(10),
      view.getUint8(11)
    );
    expect(riff).toBe("RIFF");
    expect(wave).toBe("WAVE");
    expect(view.getUint16(20, true)).toBe(1); // PCM
    expect(view.getUint16(22, true)).toBe(1); // mono
    expect(view.getUint32(24, true)).toBe(VOICE_SAMPLE_RATE);
    expect(view.getUint16(34, true)).toBe(16); // 16-bit
    expect(view.getUint32(40, true)).toBe(14); // 7 samples * 2 bytes

    // Clamping verification (+1.5 -> +32767, -1.5 -> -32768)
    expect(view.getInt16(44 + 3 * 2, true)).toBe(32767);
    expect(view.getInt16(44 + 4 * 2, true)).toBe(-32768);

    const decoded = decodePcm16kWav(wav);
    expect(decoded).not.toBeNull();
    expect(decoded!.length).toBe(7);
    expect(decoded![0]).toBeCloseTo(0, 3);
    expect(decoded![1]).toBeCloseTo(0.5, 3);
    expect(decoded![2]).toBeCloseTo(-0.5, 3);
    expect(decoded![5]).toBeCloseTo(0.25, 3);
  });

  it("returns null when decoding invalid WAV headers", () => {
    expect(decodePcm16kWav(new ArrayBuffer(10))).toBeNull();
    expect(decodePcm16kWav(new ArrayBuffer(64))).toBeNull();
  });

  it("concatenates PCM chunks in order", () => {
    const merged = concatPcmChunks([
      new Float32Array([0.1, 0.2]),
      new Float32Array([]),
      new Float32Array([0.3]),
    ]);
    expect(merged.length).toBe(3);
    expect(merged[0]).toBeCloseTo(0.1);
    expect(merged[2]).toBeCloseTo(0.3);
  });

  it("downsamples RMS samples into fixed normalized integer waveform bars in [10, 100]", () => {
    const emptyBars = downsampleWaveformPeaks([], 36);
    expect(emptyBars).toHaveLength(36);
    expect(emptyBars.every((v) => v >= 10 && v <= 100)).toBe(true);

    const speech = Array.from({ length: 180 }, (_, idx) =>
      idx % 20 < 10 ? 0.02 : 0.35
    );
    const bars = downsampleWaveformPeaks(speech, 36);
    expect(bars).toHaveLength(36);
    expect(Math.max(...bars)).toBe(100);
    expect(Math.min(...bars)).toBeGreaterThanOrEqual(10);

    // Very short recording with fewer RMS frames than bars still fills all 36 bars
    const shortBars = downsampleWaveformPeaks([0.05, 0.2, 0.1], 36);
    expect(shortBars).toHaveLength(36);
    expect(shortBars.every((v) => v >= 10 && v <= 100)).toBe(true);
  });

  it("formats voice durations cleanly as M:SS", () => {
    expect(formatVoiceDuration(-5)).toBe("0:00");
    expect(formatVoiceDuration(Number.NaN)).toBe("0:00");
    expect(formatVoiceDuration(0)).toBe("0:00");
    expect(formatVoiceDuration(8.9)).toBe("0:08");
    expect(formatVoiceDuration(65)).toBe("1:05");
    expect(formatVoiceDuration(120)).toBe("2:00");
  });

  it("joins TinyASR word tokens respecting join flags, punctuation, and newlines", () => {
    expect(joinTinyAsrWords([])).toBe("");
    expect(
      joinTinyAsrWords([
        { text: "Gasté" },
        { text: "45" },
        { text: "quetzales" },
        { text: "en" },
        { text: "café." },
      ])
    ).toBe("Gasté 45 quetzales en café.");
    expect(
      joinTinyAsrWords([
        { text: "Hola" },
        { text: ",", join: true },
        { text: "Colibrí" },
        { text: "\n" },
        { text: "todo" },
        { text: "bien." },
      ])
    ).toBe("Hola, Colibrí todo bien.");
  });
});
