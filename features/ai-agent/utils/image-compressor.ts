import { SERVER_SUPPORTED_IMAGE_MIMES } from "@/components/media/camera-capture-utils";

/**
 * Client-side Canvas image downscaler & compressor for Colibrí Vision uploads
 * (receipts, bank statements, vouchers, IBKR screenshots, and camera photos).
 * Reduces typical 1.5–12 MB mobile photos/screenshots to ~110–250 KB WebP/JPEG
 * while keeping digits sharp for Gemini Vision and stripping EXIF metadata.
 */

export interface CompressedImageResult {
  dataUrl: string;
  file: File;
  mimeType: "image/webp" | "image/jpeg" | "image/png";
  originalBytes: number;
  compressedBytes: number;
  width: number;
  height: number;
  wasCompressed: boolean;
}

export interface CompressImageOptions {
  /** Maximum longest-edge pixels (1800 for dense tables/chat, 1600 for statements/receipts). */
  maxDimension?: number;
  /** Lossy quality (0..1). Defaults to 0.86 for sharp OCR digits. */
  quality?: number;
  /** Skip lossy re-encoding when the original image is already lightweight (bytes) AND server-supported. */
  skipIfBelowBytes?: number;
  /** Maximum longest-edge pixels eligible for lossless skip (defaults to 2048). */
  maxSkipDimension?: number;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("No se pudo leer la imagen."));
    reader.readAsDataURL(blob);
  });
}

function loadImageElement(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("No se pudo decodificar la imagen."));
    };
    img.src = url;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

function normalizeRawMime(raw: string | undefined): string {
  return (raw || "").split(";")[0]!.trim().toLowerCase();
}

function normalizeMime(raw: string): "image/webp" | "image/jpeg" | "image/png" {
  if (raw === "image/webp") return "image/webp";
  if (raw === "image/jpeg") return "image/jpeg";
  return "image/png";
}

function replaceExtension(name: string, mime: "image/webp" | "image/jpeg" | "image/png"): string {
  const ext = mime === "image/webp" ? "webp" : mime === "image/jpeg" ? "jpg" : "png";
  const base = name.replace(/\.[^.]+$/, "") || "captura-colibri";
  return `${base}.${ext}`;
}

export async function compressImageForVision(
  input: File | Blob,
  options?: CompressImageOptions
): Promise<CompressedImageResult> {
  const maxDimension = options?.maxDimension ?? 1800;
  const quality = options?.quality ?? 0.86;
  const skipIfBelowBytes = options?.skipIfBelowBytes ?? 350 * 1024;
  const maxSkipDimension = options?.maxSkipDimension ?? 2048;
  const originalBytes = input.size;
  const originalName = input instanceof File ? input.name : "captura-colibri.png";
  const rawMime = normalizeRawMime(input.type);
  const isServerSupportedMime = SERVER_SUPPORTED_IMAGE_MIMES.has(rawMime);
  const originalMime = normalizeMime(rawMime || "image/png");

  // Guard for SSR or non-canvas environments
  if (typeof document === "undefined") {
    if (!isServerSupportedMime) {
      throw new Error(
        "Formato de imagen no soportado en este entorno. Usa JPG, PNG o WEBP."
      );
    }
    const dataUrl = await blobToDataUrl(input);
    const fallbackFile =
      input instanceof File ? input : new File([input], originalName, { type: originalMime });
    return {
      dataUrl,
      file: fallbackFile,
      mimeType: originalMime,
      originalBytes,
      compressedBytes: originalBytes,
      width: 0,
      height: 0,
      wasCompressed: false,
    };
  }

  try {
    const img = await loadImageElement(input);
    const srcWidth = img.naturalWidth || img.width;
    const srcHeight = img.naturalHeight || img.height;

    if (srcWidth <= 0 || srcHeight <= 0) {
      throw new Error("Dimensiones de imagen inválidas.");
    }

    const longest = Math.max(srcWidth, srcHeight);
    // Preserve crisp lossless screenshots (e.g. wide IBKR portfolio strips under 350 KB)
    // ONLY when the source MIME is already server-supported (PNG/JPEG/WEBP).
    // Non-standard formats (HEIC/HEIF/empty camera MIME) must always be transcoded via Canvas.
    if (
      isServerSupportedMime &&
      originalBytes <= skipIfBelowBytes &&
      longest <= maxSkipDimension
    ) {
      const dataUrl = await blobToDataUrl(input);
      const originalFile =
        input instanceof File ? input : new File([input], originalName, { type: originalMime });
      return {
        dataUrl,
        file: originalFile,
        mimeType: originalMime,
        originalBytes,
        compressedBytes: originalBytes,
        width: srcWidth,
        height: srcHeight,
        wasCompressed: false,
      };
    }

    const scale = longest > maxDimension ? maxDimension / longest : 1;
    const targetWidth = Math.max(1, Math.round(srcWidth * scale));
    const targetHeight = Math.max(1, Math.round(srcHeight * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D no disponible.");

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

    // Prefer WebP for sharpest text at smallest size; fall back to JPEG when unsupported
    let candidateBlob = await canvasToBlob(canvas, "image/webp", quality);
    let candidateMime: "image/webp" | "image/jpeg" | "image/png" = "image/webp";

    if (!candidateBlob || candidateBlob.type !== "image/webp") {
      candidateBlob = await canvasToBlob(canvas, "image/jpeg", quality);
      candidateMime = "image/jpeg";
    }

    // Keep original if image was already tiny, server-supported, and smaller than re-encoded output
    const resized = scale < 1;
    if (
      !candidateBlob ||
      (isServerSupportedMime && !resized && candidateBlob.size >= originalBytes)
    ) {
      if (!isServerSupportedMime) {
        throw new Error(
          "No se pudo convertir la imagen a un formato compatible (JPG/WEBP)."
        );
      }
      const dataUrl = await blobToDataUrl(input);
      const originalFile =
        input instanceof File ? input : new File([input], originalName, { type: originalMime });
      return {
        dataUrl,
        file: originalFile,
        mimeType: originalMime,
        originalBytes,
        compressedBytes: originalBytes,
        width: srcWidth,
        height: srcHeight,
        wasCompressed: false,
      };
    }

    const compressedFile = new File(
      [candidateBlob],
      replaceExtension(originalName, candidateMime),
      { type: candidateMime }
    );
    const dataUrl = await blobToDataUrl(candidateBlob);

    return {
      dataUrl,
      file: compressedFile,
      mimeType: candidateMime,
      originalBytes,
      compressedBytes: candidateBlob.size,
      width: targetWidth,
      height: targetHeight,
      wasCompressed: true,
    };
  } catch {
    if (!isServerSupportedMime) {
      throw new Error(
        "Tu navegador no pudo convertir esta imagen (por ejemplo HEIC). Tómala en JPG/PNG o usa el botón de cámara."
      );
    }
    const dataUrl = await blobToDataUrl(input);
    const fallbackFile =
      input instanceof File ? input : new File([input], originalName, { type: originalMime });
    return {
      dataUrl,
      file: fallbackFile,
      mimeType: originalMime,
      originalBytes,
      compressedBytes: originalBytes,
      width: 0,
      height: 0,
      wasCompressed: false,
    };
  }
}
