/**
 * Pure audio utilities for WhatsApp-style voice notes and TinyASR on-device transcription.
 * Kept DOM-free (except feature detection) so every helper is unit-tested in Node Vitest.
 */

export const VOICE_SAMPLE_RATE = 16_000;
export const VOICE_WAVEFORM_BARS = 36;
export const VOICE_MAX_DURATION_SEC = 120;
export const VOICE_MIN_HOLD_SEND_MS = 450;

export interface TinyAsrWordToken {
  text: string;
  start?: number;
  join?: boolean;
}

/**
 * Minimal valid WebAssembly module exercising a single v128.const SIMD128 instruction.
 * Used with `WebAssembly.validate()` to verify SIMD128 support synchronously.
 */
const WASM_SIMD128_PROBE = new Uint8Array([
  0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00, 0x01, 0x05, 0x01, 0x60, 0x00,
  0x01, 0x7b, 0x03, 0x02, 0x01, 0x00, 0x0a, 0x16, 0x01, 0x14, 0x00, 0xfd, 0x0c,
  0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
  0x00, 0x00, 0x00, 0x0b,
]);

/**
 * Concatenates Float32 PCM chunks into a single contiguous Float32Array.
 */
export function concatPcmChunks(chunks: readonly Float32Array[]): Float32Array {
  let total = 0;
  for (let i = 0; i < chunks.length; i += 1) {
    total += chunks[i]!.length;
  }
  const merged = new Float32Array(total);
  let offset = 0;
  for (let i = 0; i < chunks.length; i += 1) {
    const chunk = chunks[i]!;
    merged.set(chunk, offset);
    offset += chunk.length;
  }
  return merged;
}

/**
 * Encodes 16 kHz mono Float32 PCM chunks into a standards-compliant 16-bit PCM WAV buffer.
 * ~32 KB/sec, natively playable across iOS Safari, Android Chrome, Firefox, and desktop browsers.
 */
export function encodePcm16kToWav(
  chunks: readonly Float32Array[],
  sampleRate = VOICE_SAMPLE_RATE
): ArrayBuffer {
  let sampleCount = 0;
  for (let i = 0; i < chunks.length; i += 1) {
    sampleCount += chunks[i]!.length;
  }

  const byteRate = sampleRate * 2;
  const dataBytes = sampleCount * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true); // PCM fmt chunk length
  view.setUint16(20, 1, true); // AudioFormat = 1 (PCM)
  view.setUint16(22, 1, true); // NumChannels = 1 (mono)
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, 2, true); // BlockAlign = 2 bytes
  view.setUint16(34, 16, true); // BitsPerSample = 16
  writeAscii(36, "data");
  view.setUint32(40, dataBytes, true);

  let writeOffset = 44;
  for (let c = 0; c < chunks.length; c += 1) {
    const chunk = chunks[c]!;
    for (let i = 0; i < chunk.length; i += 1) {
      const clamped = Math.max(-1, Math.min(1, chunk[i]!));
      const int16 = clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
      view.setInt16(writeOffset, int16, true);
      writeOffset += 2;
    }
  }

  return buffer;
}

/**
 * Decodes a 16-bit mono PCM WAV buffer created by `encodePcm16kToWav` back into Float32 PCM.
 * Used when retrying transcription on an already-saved IndexedDB voice note without re-recording.
 */
export function decodePcm16kWav(wavBuffer: ArrayBuffer): Float32Array | null {
  if (wavBuffer.byteLength < 44) return null;
  const view = new DataView(wavBuffer);
  const riff =
    String.fromCharCode(
      view.getUint8(0),
      view.getUint8(1),
      view.getUint8(2),
      view.getUint8(3)
    );
  const wave =
    String.fromCharCode(
      view.getUint8(8),
      view.getUint8(9),
      view.getUint8(10),
      view.getUint8(11)
    );
  if (riff !== "RIFF" || wave !== "WAVE") return null;

  const bitsPerSample = view.getUint16(34, true);
  const channels = view.getUint16(22, true);
  if (bitsPerSample !== 16 || channels !== 1) return null;

  const dataByteLen = Math.min(
    view.getUint32(40, true),
    wavBuffer.byteLength - 44
  );
  const sampleCount = Math.floor(dataByteLen / 2);
  const pcm = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i += 1) {
    pcm[i] = view.getInt16(44 + i * 2, true) / 32768;
  }
  return pcm;
}

/**
 * Downsamples raw RMS amplitude frames (0..1) into a fixed number of normalized integer bars
 * in [10, 100] suitable for a WhatsApp-style voice note waveform.
 */
export function downsampleWaveformPeaks(
  rmsSamples: readonly number[],
  barCount = VOICE_WAVEFORM_BARS
): number[] {
  const count = Math.max(4, Math.min(64, Math.floor(barCount)));
  if (rmsSamples.length === 0) {
    return Array.from({ length: count }, (_, idx) => {
      // Gentle baseline wave so very short/silent notes still look legible
      return 14 + Math.round(Math.sin(idx * 0.7) * 4 + 4);
    });
  }

  const buckets = new Array<number>(count).fill(0);
  if (rmsSamples.length < count) {
    for (let i = 0; i < count; i += 1) {
      const srcIdx = Math.min(
        rmsSamples.length - 1,
        Math.floor((i / count) * rmsSamples.length)
      );
      buckets[i] = Math.max(0, rmsSamples[srcIdx] ?? 0);
    }
  } else {
    const step = rmsSamples.length / count;
    for (let i = 0; i < count; i += 1) {
      const start = Math.floor(i * step);
      const end = Math.max(start + 1, Math.floor((i + 1) * step));
      let peak = 0;
      for (let j = start; j < end && j < rmsSamples.length; j += 1) {
        const val = rmsSamples[j] ?? 0;
        if (val > peak) peak = val;
      }
      buckets[i] = peak;
    }
  }

  let maxVal = 0;
  for (let i = 0; i < count; i += 1) {
    if (buckets[i]! > maxVal) maxVal = buckets[i]!;
  }
  // Floor normalizer prevents near-silence noise from scaling up to 100%
  const normalizer = Math.max(maxVal, 0.08);

  return buckets.map((raw) => {
    const ratio = Math.min(1, Math.max(0, raw / normalizer));
    // Mild perceptual curve (sqrt) mirrors WhatsApp's fuller speech waveform silhouette
    const perceptual = Math.pow(ratio, 0.72);
    return Math.round(10 + perceptual * 90);
  });
}

/**
 * Formats seconds into M:SS (e.g. 0:00, 0:09, 1:24).
 */
export function formatVoiceDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0:00";
  const totalSec = Math.floor(seconds);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs < 10 ? "0" : ""}${secs}`;
}

/**
 * Reconstructs clean text from TinyASR JSON word tokens (`{ text, join? }`).
 */
export function joinTinyAsrWords(words: readonly TinyAsrWordToken[]): string {
  if (!Array.isArray(words) || words.length === 0) return "";
  let out = "";
  for (let i = 0; i < words.length; i += 1) {
    const w = words[i];
    if (!w || typeof w.text !== "string") continue;
    if (w.text === "\n" || w.text === "\n\n") {
      out += w.text;
      continue;
    }
    const needsSpace =
      out.length > 0 &&
      !out.endsWith("\n") &&
      !out.endsWith(" ") &&
      !w.join;
    out += (needsSpace ? " " : "") + w.text;
  }
  return out.replace(/\s+/g, " ").trim();
}

/**
 * Checks if the current browser supports running TinyASR on-device in a Web Worker.
 */
export function isTinyAsrRuntimeSupported(): boolean {
  if (typeof window === "undefined") return false;
  if (typeof Worker === "undefined") return false;
  if (typeof WebAssembly === "undefined" || typeof WebAssembly.validate !== "function") {
    return false;
  }
  if (typeof DecompressionStream !== "function") return false;
  if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function") {
    return false;
  }
  const hasAudioCtx =
    typeof AudioContext !== "undefined" ||
    typeof (window as unknown as { webkitAudioContext?: unknown }).webkitAudioContext !== "undefined";
  if (!hasAudioCtx) return false;

  try {
    return WebAssembly.validate(WASM_SIMD128_PROBE);
  } catch {
    return false;
  }
}

/**
 * Checks whether the browser supports microphone audio capture for voice notes.
 */
export function isVoiceCaptureSupported(): boolean {
  if (typeof window === "undefined") return false;
  const hasGetUserMedia = Boolean(
    navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === "function"
  );
  const hasAudioCtx =
    typeof AudioContext !== "undefined" ||
    typeof (window as unknown as { webkitAudioContext?: unknown }).webkitAudioContext !== "undefined";
  return hasGetUserMedia && hasAudioCtx;
}
