import { afterEach, describe, expect, it, vi } from "vitest";
import { compressImageForVision } from "../image-compressor";

class MockFileReader {
  result: string | ArrayBuffer | null = null;
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;

  readAsDataURL(blob: Blob) {
    const mime = blob.type || "application/octet-stream";
    this.result = `data:${mime};base64,AAAA`;
    this.onload?.();
  }
}

describe("compressImageForVision", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("throws a clear error in non-DOM environments for unsupported HEIC MIME types", async () => {
    vi.stubGlobal("FileReader", MockFileReader);
    const heic = new Blob([new Uint8Array(1024)], { type: "image/heic" });

    await expect(compressImageForVision(heic)).rejects.toThrow(
      /Formato de imagen no soportado/
    );
  });

  it("preserves small valid PNGs without lossy re-encoding", async () => {
    vi.stubGlobal("FileReader", MockFileReader);
    vi.stubGlobal("URL", {
      createObjectURL: vi.fn(() => "blob:mock-png"),
      revokeObjectURL: vi.fn(),
    });
    vi.stubGlobal(
      "Image",
      class {
        naturalWidth = 800;
        naturalHeight = 600;
        onload: (() => void) | null = null;
        set src(_v: string) {
          queueMicrotask(() => this.onload?.());
        }
      }
    );
    const createElement = vi.fn();
    vi.stubGlobal("document", { createElement });

    const smallPng = new File([new Uint8Array(50_000)], "ticket.png", {
      type: "image/png",
    });
    const result = await compressImageForVision(smallPng, {
      skipIfBelowBytes: 220 * 1024,
    });

    expect(result.wasCompressed).toBe(false);
    expect(result.mimeType).toBe("image/png");
    expect(result.width).toBe(800);
    expect(result.height).toBe(600);
    expect(createElement).not.toHaveBeenCalled();
  });

  it("always transcodes small HEIC camera photos via canvas instead of taking the lossless skip path", async () => {
    vi.stubGlobal("FileReader", MockFileReader);
    vi.stubGlobal("URL", {
      createObjectURL: vi.fn(() => "blob:mock-heic"),
      revokeObjectURL: vi.fn(),
    });
    vi.stubGlobal(
      "Image",
      class {
        naturalWidth = 1200;
        naturalHeight = 900;
        onload: (() => void) | null = null;
        set src(_v: string) {
          queueMicrotask(() => this.onload?.());
        }
      }
    );

    const drawImage = vi.fn();
    const toBlob = vi.fn(
      (cb: (blob: Blob | null) => void, mime: string) => {
        cb(new Blob([new Uint8Array(40_000)], { type: mime }));
      }
    );
    vi.stubGlobal("document", {
      createElement: vi.fn(() => ({
        width: 0,
        height: 0,
        getContext: () => ({
          imageSmoothingEnabled: false,
          imageSmoothingQuality: "low",
          drawImage,
        }),
        toBlob,
      })),
    });

    const smallHeic = new File([new Uint8Array(60_000)], "IMG_001.heic", {
      type: "image/heic",
    });
    const result = await compressImageForVision(smallHeic, {
      skipIfBelowBytes: 220 * 1024,
    });

    expect(drawImage).toHaveBeenCalledTimes(1);
    expect(result.wasCompressed).toBe(true);
    expect(result.mimeType).toBe("image/webp");
    expect(result.file.name).toBe("IMG_001.webp");
  });

  it("throws an actionable Spanish error when browser cannot decode HEIC instead of returning raw HEIC bytes", async () => {
    vi.stubGlobal("FileReader", MockFileReader);
    vi.stubGlobal("URL", {
      createObjectURL: vi.fn(() => "blob:mock-bad-heic"),
      revokeObjectURL: vi.fn(),
    });
    vi.stubGlobal(
      "Image",
      class {
        onerror: (() => void) | null = null;
        set src(_v: string) {
          queueMicrotask(() => this.onerror?.());
        }
      }
    );
    vi.stubGlobal("document", { createElement: vi.fn() });

    const undecodableHeic = new File([new Uint8Array(100_000)], "IMG_002.heic", {
      type: "image/heic",
    });

    await expect(compressImageForVision(undecodableHeic)).rejects.toThrow(
      /HEIC/
    );
  });

  it("downscales large 10 MB camera photos to <= maxDimension WebP/JPEG", async () => {
    vi.stubGlobal("FileReader", MockFileReader);
    vi.stubGlobal("URL", {
      createObjectURL: vi.fn(() => "blob:mock-12mp"),
      revokeObjectURL: vi.fn(),
    });
    vi.stubGlobal(
      "Image",
      class {
        naturalWidth = 4032;
        naturalHeight = 3024;
        onload: (() => void) | null = null;
        set src(_v: string) {
          queueMicrotask(() => this.onload?.());
        }
      }
    );

    const canvas = {
      width: 0,
      height: 0,
      getContext: () => ({
        imageSmoothingEnabled: false,
        imageSmoothingQuality: "low",
        drawImage: vi.fn(),
      }),
      toBlob: vi.fn((cb: (blob: Blob | null) => void, mime: string) => {
        cb(new Blob([new Uint8Array(160_000)], { type: mime }));
      }),
    };
    vi.stubGlobal("document", { createElement: vi.fn(() => canvas) });

    const largePhoto = new File([new Uint8Array(10 * 1024 * 1024)], "IMG_48MP.jpg", {
      type: "image/jpeg",
    });
    const result = await compressImageForVision(largePhoto, {
      maxDimension: 1600,
      quality: 0.85,
    });

    expect(result.wasCompressed).toBe(true);
    expect(result.width).toBe(1600);
    expect(result.height).toBe(1200);
    expect(result.compressedBytes).toBe(160_000);
    expect(result.mimeType).toBe("image/webp");
  });
});
