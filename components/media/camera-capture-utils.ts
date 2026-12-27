export const MAX_RAW_IMAGE_BYTES = 20 * 1024 * 1024; // 20 MB pre-compression cap (modern 12-48 MP camera shots)
export const MAX_COMPRESSED_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB post-compression cap matching API validation
export const MAX_TRANSFER_PROOF_COMPRESSED_BYTES = 3 * 1024 * 1024; // 3 MB cap matching /api/saas/payment-proofs

export const SERVER_SUPPORTED_IMAGE_MIMES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
]);

const MOBILE_UA_RE = /Android|iPhone|iPad|iPod|Mobile/i;

export interface CameraDeviceDetectionEnv {
  matchMedia?: (query: string) => { matches: boolean };
  userAgent?: string;
  maxTouchPoints?: number;
}

/**
 * Mobile/touch devices get the native OS rear camera via `<input capture="environment">`,
 * which delivers superior autofocus, macro focus, flash, and HDR for small-font receipts.
 * Desktop/laptop devices open the in-app `getUserMedia` viewfinder modal instead of falling
 * back to a duplicate file dialog.
 */
export function shouldPreferNativeCameraInput(
  env?: CameraDeviceDetectionEnv
): boolean {
  const matchMediaFn =
    env?.matchMedia ??
    (typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia.bind(window)
      : undefined);

  if (matchMediaFn) {
    try {
      if (matchMediaFn("(pointer: coarse)").matches) return true;
      if (matchMediaFn("(pointer: fine)").matches) return false;
    } catch {
      // Ignore matchMedia errors in restricted test environments
    }
  }

  const ua =
    env?.userAgent ??
    (typeof navigator !== "undefined" ? navigator.userAgent : "");
  if (MOBILE_UA_RE.test(ua)) return true;

  const touchPoints =
    env?.maxTouchPoints ??
    (typeof navigator !== "undefined" ? navigator.maxTouchPoints : 0);
  return touchPoints > 1;
}

export function isLiveCameraSupported(
  nav: { mediaDevices?: { getUserMedia?: unknown } } | undefined =
    typeof navigator !== "undefined" ? navigator : undefined
): boolean {
  return Boolean(
    nav &&
      nav.mediaDevices &&
      typeof nav.mediaDevices.getUserMedia === "function"
  );
}

/**
 * Defensively stops every track in a MediaStream so the browser releases
 * camera hardware and turns off the active camera indicator LED immediately.
 */
export function stopMediaStream(
  stream: { getTracks: () => Array<{ stop: () => void }> } | null | undefined
): void {
  if (!stream) return;
  try {
    for (const track of stream.getTracks()) {
      try {
        track.stop();
      } catch {
        // Ignore already-stopped tracks
      }
    }
  } catch {
    // Ignore stream inspection failures
  }
}

export function validateRawImageFile(
  file: Pick<Blob, "size" | "type">,
  maxRawBytes = MAX_RAW_IMAGE_BYTES
): string | null {
  if (file.type && !file.type.startsWith("image/")) {
    return "Formato no soportado. Usa una foto o imagen (JPG, PNG, WEBP o HEIC).";
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return "La imagen seleccionada está vacía.";
  }
  if (file.size > maxRawBytes) {
    const maxMb = Math.round(maxRawBytes / (1024 * 1024));
    return `La foto supera el límite de ${maxMb} MB antes de optimizarse.`;
  }
  return null;
}

export function validateCompressedImageBytes(
  compressedBytes: number,
  maxBytes = MAX_COMPRESSED_IMAGE_BYTES
): string | null {
  if (!Number.isFinite(compressedBytes) || compressedBytes <= 0) {
    return "No se pudo procesar la imagen.";
  }
  if (compressedBytes > maxBytes) {
    const maxMb = Math.round(maxBytes / (1024 * 1024));
    return `Incluso optimizada, la imagen supera ${maxMb} MB. Intenta acercar el encuadre o tomar una foto más simple.`;
  }
  return null;
}

export function mapCameraErrorToSpanish(err: unknown): string {
  const name =
    err && typeof err === "object" && "name" in err
      ? String((err as { name?: unknown }).name ?? "")
      : "";

  switch (name) {
    case "NotAllowedError":
    case "PermissionDeniedError":
      return "Permiso de cámara denegado. Habilítalo en el candado del navegador o sube una imagen desde tu dispositivo.";
    case "NotFoundError":
    case "DevicesNotFoundError":
      return "No se encontró ninguna cámara conectada en este dispositivo.";
    case "NotReadableError":
    case "TrackStartError":
      return "La cámara está siendo usada por otra aplicación. Ciérrala e intenta de nuevo.";
    case "OverconstrainedError":
      return "No se pudo iniciar la cámara con la configuración solicitada.";
    case "SecurityError":
      return "El acceso a la cámara requiere una conexión segura (HTTPS).";
    default:
      return "No se pudo abrir la cámara. Puedes subir una imagen desde tu dispositivo.";
  }
}
