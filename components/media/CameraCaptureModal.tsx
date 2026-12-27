"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  Camera,
  Check,
  ImagePlus,
  Loader2,
  RefreshCw,
  RotateCcw,
  SwitchCamera,
  X,
} from "lucide-react";
import {
  isLiveCameraSupported,
  mapCameraErrorToSpanish,
  stopMediaStream,
} from "./camera-capture-utils";

export interface CameraCaptureModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCapture: (file: File) => void;
  onFallbackToGallery?: () => void;
  title?: string;
  subtitle?: string;
}

type FacingMode = "environment" | "user";

interface CapturedPreview {
  file: File;
  objectUrl: string;
}

/**
 * Accessible native `<dialog>` camera viewfinder powered by `getUserMedia`.
 * Used on desktop/laptop devices (or whenever live webcam capture is requested),
 * with strict `MediaStreamTrack` cleanup on capture, cancel, tab hide, and unmount.
 */
export function CameraCaptureModal({
  isOpen,
  onClose,
  onCapture,
  onFallbackToGallery,
  title = "Tomar foto",
  subtitle = "Encuadra el recibo, factura o documento con buena luz.",
}: CameraCaptureModalProps) {
  const headingId = useId();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  const requestSeqRef = useRef(0);

  const [facingMode, setFacingMode] = useState<FacingMode>("environment");
  const [sessionEpoch, setSessionEpoch] = useState(0);
  const [hasMultipleCameras, setHasMultipleCameras] = useState(false);
  const [starting, setStarting] = useState(isOpen);
  const [capturing, setCapturing] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [preview, setPreview] = useState<CapturedPreview | null>(null);

  const releaseStream = useCallback(() => {
    stopMediaStream(streamRef.current);
    streamRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const clearPreview = useCallback(() => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setPreview(null);
  }, []);

  // Synchronize external `<dialog>` DOM state and `MediaStream` hardware lifecycle
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (!isOpen) {
      requestSeqRef.current += 1;
      releaseStream();
      if (dialog.open) {
        dialog.close();
      }
      return;
    }

    if (!dialog.open) {
      dialog.showModal();
    }

    // Do not open the camera stream while user is reviewing a captured preview
    if (preview) return;

    const seq = ++requestSeqRef.current;
    let cancelled = false;

    const openHardwareStream = async () => {
      if (!isLiveCameraSupported()) {
        if (!cancelled && seq === requestSeqRef.current) {
          setStarting(false);
          setCameraError(
            "Tu navegador no soporta cámara en vivo. Puedes subir una imagen desde tu dispositivo."
          );
        }
        return;
      }

      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: facingMode },
              width: { ideal: 1920 },
              height: { ideal: 1080 },
            },
            audio: false,
          });
        } catch (primaryErr) {
          const errName =
            primaryErr && typeof primaryErr === "object" && "name" in primaryErr
              ? String((primaryErr as { name?: unknown }).name ?? "")
              : "";
          if (errName === "OverconstrainedError" || errName === "NotFoundError") {
            stream = await navigator.mediaDevices.getUserMedia({
              video: true,
              audio: false,
            });
          } else {
            throw primaryErr;
          }
        }

        if (cancelled || seq !== requestSeqRef.current) {
          stopMediaStream(stream);
          return;
        }

        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => {
            // Autoplay may settle slightly later on Safari
          });
        }

        if (!cancelled && seq === requestSeqRef.current) {
          setCameraError(null);
          setStarting(false);
        }

        if (navigator.mediaDevices?.enumerateDevices) {
          navigator.mediaDevices
            .enumerateDevices()
            .then((devices) => {
              if (cancelled || seq !== requestSeqRef.current) return;
              const videoInputs = devices.filter((d) => d.kind === "videoinput");
              setHasMultipleCameras(videoInputs.length > 1);
            })
            .catch(() => {
              // Ignore enumeration failures
            });
        }
      } catch (err) {
        if (cancelled || seq !== requestSeqRef.current) return;
        releaseStream();
        setStarting(false);
        setCameraError(mapCameraErrorToSpanish(err));
      }
    };

    void openHardwareStream();

    return () => {
      cancelled = true;
      requestSeqRef.current += 1;
      releaseStream();
    };
  }, [isOpen, facingMode, sessionEpoch, preview, releaseStream]);

  // Release camera hardware immediately if user switches browser tab / minimizes window
  useEffect(() => {
    if (!isOpen) return;
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        requestSeqRef.current += 1;
        releaseStream();
        if (!preview) {
          setStarting(false);
          setCameraError(
            "La cámara se pausó al cambiar de pestaña. Toca Reintentar para volver a activarla."
          );
        }
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [isOpen, preview, releaseStream]);

  // Guaranteed cleanup of object URLs and media stream on unmount
  useEffect(() => {
    return () => {
      requestSeqRef.current += 1;
      releaseStream();
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }
    };
  }, [releaseStream]);

  const handleClose = useCallback(() => {
    requestSeqRef.current += 1;
    releaseStream();
    clearPreview();
    setCameraError(null);
    setStarting(false);
    setCapturing(false);
    onClose();
  }, [clearPreview, onClose, releaseStream]);

  const handleRetry = useCallback(() => {
    setCameraError(null);
    setStarting(true);
    setSessionEpoch((n) => n + 1);
  }, []);

  const handleTakePhoto = useCallback(async () => {
    const video = videoRef.current;
    if (!video || capturing) return;

    const width = video.videoWidth;
    const height = video.videoHeight;
    if (!width || !height) {
      setCameraError("Espera un instante a que la imagen de la cámara cargue.");
      return;
    }

    setCapturing(true);
    setCameraError(null);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas no disponible");

      ctx.drawImage(video, 0, 0, width, height);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((result) => resolve(result), "image/jpeg", 0.92)
      );
      if (!blob || blob.size <= 0) {
        throw new Error("No se pudo capturar el fotograma.");
      }

      const file = new File([blob], `foto-colibri-${Date.now()}.jpg`, {
        type: "image/jpeg",
      });
      const objectUrl = URL.createObjectURL(blob);

      // Turn off camera hardware while user reviews the captured photo
      requestSeqRef.current += 1;
      releaseStream();

      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
      previewUrlRef.current = objectUrl;
      setPreview({ file, objectUrl });
    } catch {
      setCameraError("No se pudo capturar la foto. Intenta nuevamente.");
    } finally {
      setCapturing(false);
    }
  }, [capturing, releaseStream]);

  const handleRetake = useCallback(() => {
    clearPreview();
    setCameraError(null);
    setStarting(true);
    setSessionEpoch((n) => n + 1);
  }, [clearPreview]);

  const handleConfirm = useCallback(() => {
    if (!preview) return;
    const fileToSend = preview.file;
    handleClose();
    onCapture(fileToSend);
  }, [handleClose, onCapture, preview]);

  const handleSwitchCamera = useCallback(() => {
    clearPreview();
    setCameraError(null);
    setStarting(true);
    setFacingMode((prev) => (prev === "environment" ? "user" : "environment"));
  }, [clearPreview]);

  const handleFallbackGallery = useCallback(() => {
    handleClose();
    onFallbackToGallery?.();
  }, [handleClose, onFallbackToGallery]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={headingId}
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        handleClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          handleClose();
        }
      }}
      className="fixed inset-0 m-auto w-[min(calc(100%-1.5rem),34rem)] max-h-[92dvh] flex-col overflow-hidden rounded-3xl border border-line bg-canvas p-0 text-ink shadow-2xl backdrop:bg-scrim open:flex [&:not([open])]:hidden"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-3 border-b border-line bg-surface-raised/95 px-4 py-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-primary/35 bg-primary/12 text-primary-bright">
            <Camera size={17} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h3 id={headingId} className="text-sm font-bold text-ink truncate">
              {title}
            </h3>
            <p className="text-[11px] text-subtle truncate">{subtitle}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleClose}
          aria-label="Cerrar cámara"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line bg-surface-soft text-muted hover:text-ink transition cursor-pointer"
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>

      {/* Viewport */}
      <div className="relative bg-sunken aspect-[4/3] w-full overflow-hidden flex items-center justify-center">
        {preview ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={preview.objectUrl}
            alt="Vista previa de la foto tomada"
            className="h-full w-full object-contain"
          />
        ) : (
          <>
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={`h-full w-full object-cover ${cameraError ? "hidden" : "block"}`}
            />

            {/* Subtle framing corners for documents / receipts */}
            {!cameraError && !starting && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-5 rounded-2xl border border-dashed border-primary/55"
              />
            )}

            {starting && !cameraError && (
              <div
                role="status"
                aria-live="polite"
                className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-canvas/75 text-xs font-medium text-ink"
              >
                <Loader2 size={22} className="animate-spin text-primary-bright" aria-hidden="true" />
                <span>Iniciando cámara…</span>
              </div>
            )}

            {cameraError && (
              <div
                role="alert"
                className="p-6 text-center space-y-3 max-w-sm mx-auto"
              >
                <p className="text-xs text-danger-text leading-relaxed">
                  {cameraError}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={handleRetry}
                    className="btn-secondary min-h-10 !py-2 !px-3.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw size={13} aria-hidden="true" />
                    <span>Reintentar</span>
                  </button>
                  {onFallbackToGallery && (
                    <button
                      type="button"
                      onClick={handleFallbackGallery}
                      className="btn-primary min-h-10 !py-2 !px-3.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <ImagePlus size={13} aria-hidden="true" />
                      <span>Subir imagen</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Controls Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface-raised/95 px-4 py-3">
        {preview ? (
          <>
            <button
              type="button"
              onClick={handleRetake}
              className="btn-secondary min-h-11 px-4 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw size={14} aria-hidden="true" />
              <span>Repetir</span>
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              className="btn-primary min-h-11 px-5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Check size={15} aria-hidden="true" />
              <span>Usar foto</span>
            </button>
          </>
        ) : (
          <>
            <div className="flex items-center gap-2">
              {hasMultipleCameras && !cameraError && (
                <button
                  type="button"
                  onClick={handleSwitchCamera}
                  disabled={starting}
                  aria-label="Cambiar cámara"
                  title="Cambiar entre cámara frontal y trasera"
                  className="btn-secondary min-h-11 px-3 text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <SwitchCamera size={15} aria-hidden="true" />
                  <span className="hidden sm:inline">Cambiar</span>
                </button>
              )}
              {onFallbackToGallery && !cameraError && (
                <button
                  type="button"
                  onClick={handleFallbackGallery}
                  className="btn-secondary min-h-11 px-3 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ImagePlus size={14} aria-hidden="true" />
                  <span>Galería</span>
                </button>
              )}
            </div>

            <button
              type="button"
              disabled={starting || capturing || Boolean(cameraError)}
              onClick={() => void handleTakePhoto()}
              className="btn-primary min-h-11 px-5 text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {capturing ? (
                <Loader2 size={15} className="animate-spin" aria-hidden="true" />
              ) : (
                <Camera size={15} aria-hidden="true" />
              )}
              <span>{capturing ? "Capturando…" : "Tomar foto"}</span>
            </button>
          </>
        )}
      </div>
    </dialog>
  );
}
