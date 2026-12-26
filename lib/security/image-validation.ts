export type SupportedImageMime = "image/png" | "image/jpeg" | "image/webp";

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/**
 * Verifies actual binary magic bytes match the declared MIME type so spoofed
 * Content-Type headers (e.g. SVG/HTML disguised as image/png) are rejected.
 */
export function hasValidImageMagicBytes(
  buffer: Buffer,
  declaredMime: SupportedImageMime
): boolean {
  if (!buffer || buffer.byteLength < 12) return false;

  if (declaredMime === "image/png") {
    return PNG_SIGNATURE.every((byte, idx) => buffer[idx] === byte);
  }

  if (declaredMime === "image/jpeg") {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }

  if (declaredMime === "image/webp") {
    // RIFF....WEBP
    return (
      buffer[0] === 0x52 &&
      buffer[1] === 0x49 &&
      buffer[2] === 0x46 &&
      buffer[3] === 0x46 &&
      buffer[8] === 0x57 &&
      buffer[9] === 0x45 &&
      buffer[10] === 0x42 &&
      buffer[11] === 0x50
    );
  }

  return false;
}

export interface ValidatedBase64Image {
  mimeType: SupportedImageMime;
  base64Data: string;
  buffer: Buffer;
}

const DATA_URL_RE = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=\s]+)$/;

/**
 * Parses a base64 image data URL, enforces decoded byte size limit, and verifies
 * binary magic bytes against the declared MIME type.
 */
export function parseAndValidateImageDataUrl(
  dataUrl: string | null | undefined,
  maxBytes = 5 * 1024 * 1024
): ValidatedBase64Image | null {
  if (!dataUrl) return null;
  const match = DATA_URL_RE.exec(dataUrl.trim());
  if (!match) return null;

  const mimeType = match[1] as SupportedImageMime;
  const base64Data = match[2]!.replace(/\s+/g, "");
  const buffer = Buffer.from(base64Data, "base64");

  if (buffer.byteLength <= 0 || buffer.byteLength > maxBytes) {
    return null;
  }
  if (!hasValidImageMagicBytes(buffer, mimeType)) {
    return null;
  }

  return { mimeType, base64Data, buffer };
}
