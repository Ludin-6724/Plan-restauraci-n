import { describe, expect, it, vi } from "vitest";
import {
  extractClipboardImagesFromDataTransfer,
  extractDataUrlImagesFromHtml,
  inferImageMimeFromFilename,
  isEditableKeyboardTarget,
  isLikelyImageFile,
  looksLikeSingleImageFilename,
  readClipboardImagesAsync,
} from "../clipboard-image";

const TINY_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

function makeMockDataTransfer(init: {
  items?: Array<{ kind: string; type: string; getAsFile: () => File | null }>;
  files?: File[];
  types?: string[];
  data?: Record<string, string>;
}): DataTransfer {
  const dataMap = init.data ?? {};
  return {
    items: (init.items ?? []) as unknown as DataTransferItemList,
    files: (init.files ?? []) as unknown as FileList,
    types: init.types ?? Object.keys(dataMap),
    getData: (format: string) => dataMap[format] ?? "",
  } as unknown as DataTransfer;
}

describe("Colibrí desktop clipboard image helpers", () => {
  it("recognizes image files by MIME and extension fallback (empty / octet-stream MIME)", () => {
    expect(inferImageMimeFromFilename("Captura 2026-12-29.PNG")).toBe("image/png");
    expect(inferImageMimeFromFilename("voucher.jpeg")).toBe("image/jpeg");
    expect(inferImageMimeFromFilename("documento.pdf")).toBeNull();

    expect(isLikelyImageFile({ type: "image/png", name: "x" })).toBe(true);
    expect(isLikelyImageFile({ type: "", name: "captura.webp" })).toBe(true);
    expect(
      isLikelyImageFile({ type: "application/octet-stream", name: "foto.heic" })
    ).toBe(true);
    expect(isLikelyImageFile({ type: "image/svg+xml", name: "icon.svg" })).toBe(false);
    expect(isLikelyImageFile({ type: "application/pdf", name: "estado.pdf" })).toBe(
      false
    );
    expect(looksLikeSingleImageFilename("Captura de pantalla 2026.png")).toBe(true);
    expect(looksLikeSingleImageFilename("Hola pagué Q645.00")).toBe(false);
  });

  it("extracts PNG images from DataTransfer.items even when accompanied by text/plain filename", () => {
    const pngFile = new File([new Uint8Array([137, 80, 78, 71])], "captura.png", {
      type: "image/png",
    });
    const dt = makeMockDataTransfer({
      items: [
        { kind: "string", type: "text/plain", getAsFile: () => null },
        { kind: "file", type: "image/png", getAsFile: () => pngFile },
      ],
      types: ["text/plain", "Files"],
      data: { "text/plain": "captura.png" },
    });

    const result = extractClipboardImagesFromDataTransfer(dt);
    expect(result.images).toHaveLength(1);
    expect(result.images[0]!.type).toBe("image/png");
    expect(result.images[0]!.name).toBe("captura.png");
    expect(result.needsAsyncFallback).toBe(false);
  });

  it("falls back to DataTransfer.files and normalizes empty/octet-stream MIME from filename", () => {
    const rawFile = new File([new Uint8Array([1, 2, 3, 4])], "banrural.jpg", {
      type: "application/octet-stream",
    });
    const dt = makeMockDataTransfer({
      files: [rawFile],
      types: ["Files"],
    });

    const result = extractClipboardImagesFromDataTransfer(dt);
    expect(result.images).toHaveLength(1);
    expect(result.images[0]!.type).toBe("image/jpeg");
    expect(result.images[0]!.name).toBe("banrural.jpg");
  });

  it("extracts inline data:image/* sources from text/html clipboard payloads", () => {
    const html = `<html><body><img src="data:image/png;base64,${TINY_PNG_BASE64}" alt="captura" /></body></html>`;
    const direct = extractDataUrlImagesFromHtml(html);
    expect(direct).toHaveLength(1);
    expect(direct[0]!.type).toBe("image/png");
    expect(direct[0]!.size).toBeGreaterThan(20);

    const dt = makeMockDataTransfer({
      types: ["text/html", "text/plain"],
      data: { "text/html": html, "text/plain": "" },
    });
    const result = extractClipboardImagesFromDataTransfer(dt);
    expect(result.images).toHaveLength(1);
    expect(result.needsAsyncFallback).toBe(false);
  });

  it("flags macOS image/tiff blobs for async PNG transcoding without dropping the raw TIFF fallback", () => {
    const tiffFile = new File([new Uint8Array([73, 73, 42, 0])], "clipboard.tiff", {
      type: "image/tiff",
    });
    const dt = makeMockDataTransfer({
      items: [{ kind: "file", type: "image/tiff", getAsFile: () => tiffFile }],
      types: ["Files"],
    });

    const result = extractClipboardImagesFromDataTransfer(dt);
    expect(result.images).toHaveLength(0);
    expect(result.tiffImages).toHaveLength(1);
    expect(result.needsAsyncFallback).toBe(true);
  });

  it("passes plain text and non-image files through cleanly without triggering async fallback", () => {
    const textDt = makeMockDataTransfer({
      types: ["text/plain"],
      data: { "text/plain": "Hice el pago mínimo de Q645.00 y $25.00" },
    });
    const textRes = extractClipboardImagesFromDataTransfer(textDt);
    expect(textRes.images).toHaveLength(0);
    expect(textRes.needsAsyncFallback).toBe(false);

    const pdfFile = new File([new Uint8Array([37, 80, 68, 70])], "estado.pdf", {
      type: "application/pdf",
    });
    const pdfDt = makeMockDataTransfer({
      items: [{ kind: "file", type: "application/pdf", getAsFile: () => pdfFile }],
      types: ["Files"],
    });
    const pdfRes = extractClipboardImagesFromDataTransfer(pdfDt);
    expect(pdfRes.images).toHaveLength(0);
    expect(pdfRes.needsAsyncFallback).toBe(false);
  });

  it("reads PNG preferentially from navigator.clipboard.read() and fails gracefully when denied", async () => {
    const pngBlob = new Blob([new Uint8Array([137, 80, 78, 71])], {
      type: "image/png",
    });
    const getType = vi.fn(async (mime: string) => {
      if (mime === "image/png") return pngBlob;
      throw new Error("unexpected type");
    });
    const mockClipboard = {
      read: vi.fn(async () => [
        {
          types: ["image/tiff", "image/png", "text/plain"],
          getType,
        } as unknown as ClipboardItem,
      ]),
    };

    const files = await readClipboardImagesAsync(4, mockClipboard);
    expect(files).toHaveLength(1);
    expect(files[0]!.type).toBe("image/png");
    expect(getType).toHaveBeenCalledWith("image/png");

    const deniedClipboard = {
      read: vi.fn(async () => {
        throw new DOMException("Permission denied", "NotAllowedError");
      }),
    };
    expect(await readClipboardImagesAsync(4, deniedClipboard)).toEqual([]);
  });

  it("detects editable targets accurately when HTMLElement is available", () => {
    expect(isEditableKeyboardTarget(null)).toBe(false);

    const origHtmlElement = globalThis.HTMLElement;
    class FakeHTMLElement {
      tagName: string;
      isContentEditable: boolean;
      type?: string;
      readOnly?: boolean;
      disabled?: boolean;
      constructor(init: {
        tagName: string;
        isContentEditable?: boolean;
        type?: string;
        readOnly?: boolean;
        disabled?: boolean;
      }) {
        this.tagName = init.tagName;
        this.isContentEditable = Boolean(init.isContentEditable);
        this.type = init.type;
        this.readOnly = init.readOnly;
        this.disabled = init.disabled;
      }
    }
    try {
      (globalThis as unknown as { HTMLElement: typeof FakeHTMLElement }).HTMLElement =
        FakeHTMLElement;

      expect(
        isEditableKeyboardTarget(
          new FakeHTMLElement({ tagName: "TEXTAREA" }) as unknown as EventTarget
        )
      ).toBe(true);
      expect(
        isEditableKeyboardTarget(
          new FakeHTMLElement({
            tagName: "INPUT",
            type: "number",
          }) as unknown as EventTarget
        )
      ).toBe(true);
      expect(
        isEditableKeyboardTarget(
          new FakeHTMLElement({
            tagName: "INPUT",
            type: "checkbox",
          }) as unknown as EventTarget
        )
      ).toBe(false);
      expect(
        isEditableKeyboardTarget(
          new FakeHTMLElement({ tagName: "BUTTON" }) as unknown as EventTarget
        )
      ).toBe(false);
      expect(
        isEditableKeyboardTarget(
          new FakeHTMLElement({
            tagName: "DIV",
            isContentEditable: true,
          }) as unknown as EventTarget
        )
      ).toBe(true);
    } finally {
      (globalThis as unknown as { HTMLElement: typeof origHtmlElement }).HTMLElement =
        origHtmlElement;
    }
  });
});
