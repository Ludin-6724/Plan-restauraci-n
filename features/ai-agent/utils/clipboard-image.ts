/**
 * Cross-platform clipboard image extraction helpers for Colibrí desktop & PWA:
 * - Supports `DataTransfer.items`, `DataTransfer.files`, empty/`application/octet-stream`
 *   MIME files with image extensions, and `text/html` inline `<img src="data:image/...">`.
 * - Detects macOS `image/tiff` / Finder file handles that Chromium cannot decode via `<img>`
 *   so callers can invoke the Async Clipboard API (`navigator.clipboard.read()`) within the
 *   same user gesture to obtain a clean OS-transcoded PNG.
 * - Never blocks or alters plain-text paste.
 */

const IMAGE_EXTENSION_TO_MIME: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  heic: "image/heic",
  heif: "image/heif",
  bmp: "image/bmp",
  avif: "image/avif",
  tif: "image/tiff",
  tiff: "image/tiff",
};

const DATA_URL_IMG_RE =
  /src\s*=\s*["'](data:image\/(png|jpeg|jpg|webp|gif);base64,([A-Za-z0-9+/=\s]+))["']/gi;

const SINGLE_IMAGE_FILENAME_RE =
  /^[^\r\n]{1,260}\.(?:png|jpe?g|webp|gif|heic|heif|bmp|avif|tiff?)$/i;

const MAX_DATA_URL_BINARY_BYTES = 20 * 1024 * 1024;
const PREFERRED_ASYNC_IMAGE_MIMES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
] as const;

const NON_TEXT_INPUT_TYPES = new Set([
  "button",
  "checkbox",
  "color",
  "file",
  "hidden",
  "image",
  "radio",
  "range",
  "reset",
  "submit",
]);

function normalizeMimeToken(raw: string | undefined | null): string {
  return (raw || "").split(";")[0]!.trim().toLowerCase();
}

export function inferImageMimeFromFilename(
  name: string | undefined | null
): string | null {
  if (!name) return null;
  const trimmed = name.trim();
  const dotIdx = trimmed.lastIndexOf(".");
  if (dotIdx <= 0 || dotIdx >= trimmed.length - 1) return null;
  const ext = trimmed.slice(dotIdx + 1).toLowerCase();
  return IMAGE_EXTENSION_TO_MIME[ext] ?? null;
}

export function isLikelyImageFile(
  file: Pick<Blob, "type"> & { name?: string }
): boolean {
  const mime = normalizeMimeToken(file.type);
  if (mime === "image/svg+xml") return false;
  if (mime.startsWith("image/")) return true;
  if (mime === "" || mime === "application/octet-stream") {
    return inferImageMimeFromFilename(file.name) !== null;
  }
  return false;
}

export function looksLikeSingleImageFilename(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || trimmed.includes("\n") || trimmed.includes("\r")) return false;
  return SINGLE_IMAGE_FILENAME_RE.test(trimmed);
}

function extensionForMime(mime: string): string {
  switch (mime) {
    case "image/jpeg":
      return "jpg";
    case "image/webp":
      return "webp";
    case "image/gif":
      return "gif";
    case "image/tiff":
      return "tiff";
    case "image/heic":
      return "heic";
    case "image/heif":
      return "heif";
    case "image/bmp":
      return "bmp";
    case "image/avif":
      return "avif";
    default:
      return "png";
  }
}

export function normalizeClipboardBlobToFile(
  blob: Blob,
  fallbackIndex: number
): File {
  const existingName =
    typeof File !== "undefined" && blob instanceof File && blob.name.trim()
      ? blob.name.trim()
      : null;
  const rawMime = normalizeMimeToken(blob.type);
  const inferredFromName = inferImageMimeFromFilename(existingName);
  const resolvedMime =
    rawMime.startsWith("image/") && rawMime !== "image/svg+xml"
      ? rawMime
      : inferredFromName ?? "image/png";

  const fileName =
    existingName ?? `captura-pegada-${fallbackIndex + 1}.${extensionForMime(resolvedMime)}`;

  if (
    typeof File !== "undefined" &&
    blob instanceof File &&
    normalizeMimeToken(blob.type) === resolvedMime &&
    blob.name === fileName
  ) {
    return blob;
  }

  return new File([blob], fileName, { type: resolvedMime });
}

export function extractDataUrlImagesFromHtml(
  html: string,
  maxImages = 4
): File[] {
  if (!html || !html.includes("data:image/")) return [];
  const results: File[] = [];
  DATA_URL_IMG_RE.lastIndex = 0;

  let match: RegExpExecArray | null;
  while ((match = DATA_URL_IMG_RE.exec(html)) !== null && results.length < maxImages) {
    const rawSubType = (match[2] || "").toLowerCase();
    const base64Clean = (match[3] || "").replace(/\s+/g, "");
    if (!base64Clean) continue;
    const estimatedBytes = Math.floor((base64Clean.length * 3) / 4);
    if (estimatedBytes <= 0 || estimatedBytes > MAX_DATA_URL_BINARY_BYTES) continue;

    try {
      const binary = atob(base64Clean);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      const mime = rawSubType === "jpg" ? "image/jpeg" : `image/${rawSubType}`;
      const ext = extensionForMime(mime);
      results.push(
        new File([bytes], `captura-pegada-${results.length + 1}.${ext}`, {
          type: mime,
        })
      );
    } catch {
      // Skip malformed base64 snippets safely
    }
  }

  return results;
}

export interface ExtractedClipboardImages {
  /** Browser-decodable raster images (PNG, JPEG, WEBP, GIF, BMP, AVIF, HEIC). */
  images: File[];
  /** TIFF blobs (common on macOS Preview/Photos; Chromium needs async PNG transcoding). */
  tiffImages: File[];
  /** True when clipboard hints an image that should be read via `navigator.clipboard.read()`. */
  needsAsyncFallback: boolean;
  /** Plain text carried by the clipboard event, if any. */
  plainText: string;
}

function safeGetData(dt: DataTransfer, format: string): string {
  try {
    return typeof dt.getData === "function" ? dt.getData(format) || "" : "";
  } catch {
    return "";
  }
}

export function extractClipboardImagesFromDataTransfer(
  dt: DataTransfer | null | undefined,
  maxImages = 4
): ExtractedClipboardImages {
  if (!dt) {
    return {
      images: [],
      tiffImages: [],
      needsAsyncFallback: false,
      plainText: "",
    };
  }

  const plainText = safeGetData(dt, "text/plain");
  const hasPlainText = plainText.trim().length > 0;
  const images: File[] = [];
  const tiffImages: File[] = [];

  let sawUnreadableImageHint = false;
  let sawNonImageFile = false;

  const pushNormalized = (blob: Blob) => {
    const file = normalizeClipboardBlobToFile(blob, images.length + tiffImages.length);
    if (normalizeMimeToken(file.type) === "image/tiff") {
      if (tiffImages.length < maxImages) tiffImages.push(file);
    } else if (images.length < maxImages) {
      images.push(file);
    }
  };

  if (dt.items && dt.items.length > 0) {
    for (const item of Array.from(dt.items)) {
      if (item.kind !== "file") continue;
      const itemMime = normalizeMimeToken(item.type);
      if (itemMime === "image/svg+xml") continue;

      const blob = item.getAsFile();
      if (!blob || blob.size <= 0) {
        if (!itemMime || itemMime.startsWith("image/") || itemMime === "application/octet-stream") {
          sawUnreadableImageHint = true;
        }
        continue;
      }

      const blobName = typeof File !== "undefined" && blob instanceof File ? blob.name : "";
      const isUnnamedRawBitmap = !itemMime && !normalizeMimeToken(blob.type) && !blobName;
      if (itemMime.startsWith("image/") || isLikelyImageFile(blob) || isUnnamedRawBitmap) {
        pushNormalized(blob);
      } else {
        sawNonImageFile = true;
      }
    }
  }

  if (images.length === 0 && tiffImages.length === 0 && dt.files && dt.files.length > 0) {
    for (const file of Array.from(dt.files)) {
      if (!file || file.size <= 0) continue;
      const isUnnamedRawBitmap = !normalizeMimeToken(file.type) && !file.name;
      if (isLikelyImageFile(file) || isUnnamedRawBitmap) {
        pushNormalized(file);
      } else {
        sawNonImageFile = true;
      }
    }
  }

  if (images.length === 0) {
    const html = safeGetData(dt, "text/html");
    if (html.includes("data:image/")) {
      for (const file of extractDataUrlImagesFromHtml(html, maxImages)) {
        if (images.length < maxImages) images.push(file);
      }
    }
  }

  const dtTypes = Array.from(dt.types ?? []).map((t) => t.toLowerCase());
  const typesHintImage =
    dtTypes.some((t) => t.startsWith("image/") && t !== "image/svg+xml") ||
    (dtTypes.includes("files") && !sawNonImageFile);
  const completelyEmptyEvent =
    !hasPlainText &&
    (dt.items?.length ?? 0) === 0 &&
    (dt.files?.length ?? 0) === 0 &&
    dtTypes.length === 0;

  const needsAsyncFallback =
    images.length === 0 &&
    (tiffImages.length > 0 ||
      sawUnreadableImageHint ||
      typesHintImage ||
      completelyEmptyEvent ||
      looksLikeSingleImageFilename(plainText));

  return {
    images,
    tiffImages,
    needsAsyncFallback,
    plainText,
  };
}

/**
 * Reads raster images from the Async Clipboard API (`navigator.clipboard.read()`).
 * Automatically prefers PNG/JPEG/WEBP so macOS NSPasteboard TIFF/file promises are
 * transcoded cleanly by the browser. Never throws on denied/unsupported environments.
 */
export async function readClipboardImagesAsync(
  maxImages = 4,
  clipboardApi: Pick<Clipboard, "read"> | undefined =
    typeof navigator !== "undefined" ? navigator.clipboard : undefined
): Promise<File[]> {
  if (!clipboardApi || typeof clipboardApi.read !== "function") {
    return [];
  }

  try {
    const clipboardItems = await clipboardApi.read();
    const files: File[] = [];

    for (const item of clipboardItems) {
      if (files.length >= maxImages) break;
      const types = Array.from(item.types ?? []).map(normalizeMimeToken);

      let chosenType: string | undefined;
      for (const preferred of PREFERRED_ASYNC_IMAGE_MIMES) {
        if (types.includes(preferred)) {
          chosenType = preferred;
          break;
        }
      }
      if (!chosenType) {
        chosenType = types.find(
          (t) => t.startsWith("image/") && t !== "image/svg+xml" && t !== "image/tiff"
        );
      }
      if (!chosenType) continue;

      try {
        const blob = await item.getType(chosenType);
        if (blob && blob.size > 0) {
          files.push(normalizeClipboardBlobToFile(blob, files.length));
        }
      } catch {
        // Skip unreadable clipboard item entry
      }
    }

    return files;
  } catch {
    return [];
  }
}

/**
 * Returns true when keyboard focus is inside a text-editable control so non-editable
 * `Cmd+V` / `Ctrl+V` listeners never interfere with normal text pasting.
 */
export function isEditableKeyboardTarget(target: EventTarget | null): boolean {
  if (!target || typeof HTMLElement === "undefined" || !(target instanceof HTMLElement)) {
    return false;
  }
  if (target.isContentEditable) return true;
  if (target.tagName === "TEXTAREA") {
    const el = target as HTMLTextAreaElement;
    return !el.readOnly && !el.disabled;
  }
  if (target.tagName === "INPUT") {
    const el = target as HTMLInputElement;
    const inputType = (el.type || "text").toLowerCase();
    if (NON_TEXT_INPUT_TYPES.has(inputType)) return false;
    return !el.readOnly && !el.disabled;
  }
  return false;
}
