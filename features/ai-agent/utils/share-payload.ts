export const COLIBRI_SHARE_CACHE = "colibri-share-v1";
export const SHARED_IMAGE_KEY = "/__colibri_shared_image";
export const SHARED_META_KEY = "/__colibri_shared_meta";
export const MAX_SHARED_IMAGE_BYTES = 15 * 1024 * 1024;

const ALLOWED_IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/heic",
  "image/heif",
]);

export interface ConsumedSharePayload {
  imageDataUrl: string | null;
  text: string | null;
  rejectedReason?: "unsupported_type" | "too_large";
}

interface SharedMeta {
  title?: string;
  text?: string;
  url?: string;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("Could not read shared image blob."));
    reader.readAsDataURL(blob);
  });
}

export function composeSharedPromptText(meta: SharedMeta | null): string | null {
  if (!meta) return null;
  const parts = [meta.title, meta.text, meta.url]
    .map((v) => (typeof v === "string" ? v.trim() : ""))
    .filter(Boolean);
  if (parts.length === 0) return null;
  // Deduplicate identical segments (Android often duplicates text & title)
  const unique = Array.from(new Set(parts));
  return unique.join(" — ");
}

/**
 * Reads and immediately clears any screenshot or text handed off by the
 * Service Worker from Android's Web Share Target (`POST /colibri/share-target`).
 */
export async function consumeSharedColibriPayload(
  cacheStorage: CacheStorage | undefined = typeof caches !== "undefined" ? caches : undefined,
  encodeBlob: (blob: Blob) => Promise<string> = blobToDataUrl
): Promise<ConsumedSharePayload | null> {
  if (!cacheStorage) return null;

  try {
    const cache = await cacheStorage.open(COLIBRI_SHARE_CACHE);
    const [imageRes, metaRes] = await Promise.all([
      cache.match(SHARED_IMAGE_KEY),
      cache.match(SHARED_META_KEY),
    ]);

    if (!imageRes && !metaRes) {
      return null;
    }

    // Clear immediately so refreshing `/colibri` never replays stale shared media
    await Promise.all([cache.delete(SHARED_IMAGE_KEY), cache.delete(SHARED_META_KEY)]);

    let text: string | null = null;
    if (metaRes) {
      try {
        const meta = (await metaRes.json()) as SharedMeta;
        text = composeSharedPromptText(meta);
      } catch {
        text = null;
      }
    }

    let imageDataUrl: string | null = null;
    let rejectedReason: ConsumedSharePayload["rejectedReason"];

    if (imageRes) {
      const blob = await imageRes.blob();
      const mimeType = (blob.type || imageRes.headers.get("Content-Type") || "").split(";")[0]!.trim().toLowerCase();
      if (!ALLOWED_IMAGE_TYPES.has(mimeType)) {
        rejectedReason = "unsupported_type";
      } else if (blob.size <= 0 || blob.size > MAX_SHARED_IMAGE_BYTES) {
        rejectedReason = "too_large";
      } else {
        const normalizedBlob = blob.type === mimeType ? blob : new Blob([blob], { type: mimeType });
        imageDataUrl = await encodeBlob(normalizedBlob);
      }
    }

    return {
      imageDataUrl,
      text,
      ...(rejectedReason ? { rejectedReason } : {}),
    };
  } catch {
    return null;
  }
}
