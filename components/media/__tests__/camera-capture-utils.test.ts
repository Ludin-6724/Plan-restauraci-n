import { describe, expect, it, vi } from "vitest";
import {
  MAX_COMPRESSED_IMAGE_BYTES,
  MAX_RAW_IMAGE_BYTES,
  MAX_TRANSFER_PROOF_COMPRESSED_BYTES,
  isLiveCameraSupported,
  mapCameraErrorToSpanish,
  shouldPreferNativeCameraInput,
  stopMediaStream,
  validateCompressedImageBytes,
  validateRawImageFile,
} from "../camera-capture-utils";

describe("camera-capture-utils", () => {
  it("prefers native camera input on coarse-pointer or mobile devices and live modal on desktop", () => {
    expect(
      shouldPreferNativeCameraInput({
        matchMedia: (q) => ({ matches: q === "(pointer: coarse)" }),
        userAgent: "Mozilla/5.0 (Linux; Android 14)",
        maxTouchPoints: 5,
      })
    ).toBe(true);

    expect(
      shouldPreferNativeCameraInput({
        matchMedia: (q) => ({ matches: q === "(pointer: fine)" }),
        userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)",
        maxTouchPoints: 0,
      })
    ).toBe(false);

    expect(
      shouldPreferNativeCameraInput({
        userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)",
        maxTouchPoints: 5,
      })
    ).toBe(true);
  });

  it("detects live camera capability safely", () => {
    expect(isLiveCameraSupported(undefined)).toBe(false);
    expect(isLiveCameraSupported({})).toBe(false);
    expect(isLiveCameraSupported({ mediaDevices: {} })).toBe(false);
    expect(
      isLiveCameraSupported({
        mediaDevices: { getUserMedia: vi.fn() },
      })
    ).toBe(true);
  });

  it("stops every MediaStream track defensively without throwing", () => {
    const stopA = vi.fn();
    const stopB = vi.fn(() => {
      throw new Error("already stopped");
    });
    const stopC = vi.fn();

    expect(() => stopMediaStream(null)).not.toThrow();
    expect(() =>
      stopMediaStream({
        getTracks: () => [{ stop: stopA }, { stop: stopB }, { stop: stopC }],
      })
    ).not.toThrow();

    expect(stopA).toHaveBeenCalledTimes(1);
    expect(stopB).toHaveBeenCalledTimes(1);
    expect(stopC).toHaveBeenCalledTimes(1);
  });

  it("validates raw pre-compression camera files (allows 12 MB camera shots, rejects >20 MB and non-images)", () => {
    // Modern 12 MP mobile camera JPEG (>5 MB raw, <20 MB raw) must be accepted for compression
    expect(
      validateRawImageFile({ size: 12 * 1024 * 1024, type: "image/jpeg" })
    ).toBeNull();
    // HEIC and empty MIME from mobile cameras are allowed pre-compression
    expect(
      validateRawImageFile({ size: 4 * 1024 * 1024, type: "image/heic" })
    ).toBeNull();
    expect(validateRawImageFile({ size: 512_000, type: "" })).toBeNull();

    // Rejects non-image, empty, and >20 MB
    expect(validateRawImageFile({ size: 1024, type: "application/pdf" })).toMatch(
      /Formato no soportado/
    );
    expect(validateRawImageFile({ size: 0, type: "image/jpeg" })).toMatch(/vacía/);
    expect(
      validateRawImageFile({ size: MAX_RAW_IMAGE_BYTES + 1, type: "image/jpeg" })
    ).toMatch(/20 MB/);
  });

  it("validates post-compression payload sizes against API limits", () => {
    expect(validateCompressedImageBytes(180 * 1024)).toBeNull();
    expect(validateCompressedImageBytes(MAX_COMPRESSED_IMAGE_BYTES)).toBeNull();
    expect(validateCompressedImageBytes(MAX_COMPRESSED_IMAGE_BYTES + 1)).toMatch(
      /5 MB/
    );
    expect(
      validateCompressedImageBytes(
        MAX_TRANSFER_PROOF_COMPRESSED_BYTES + 1,
        MAX_TRANSFER_PROOF_COMPRESSED_BYTES
      )
    ).toMatch(/3 MB/);
  });

  it("maps standard DOM camera errors to clear Spanish messages", () => {
    expect(mapCameraErrorToSpanish({ name: "NotAllowedError" })).toMatch(
      /Permiso de cámara denegado/
    );
    expect(mapCameraErrorToSpanish({ name: "NotFoundError" })).toMatch(
      /No se encontró ninguna cámara/
    );
    expect(mapCameraErrorToSpanish({ name: "NotReadableError" })).toMatch(
      /otra aplicación/
    );
    expect(mapCameraErrorToSpanish({ name: "SecurityError" })).toMatch(/HTTPS/);
    expect(mapCameraErrorToSpanish(new Error("unknown"))).toMatch(
      /No se pudo abrir la cámara/
    );
  });
});
