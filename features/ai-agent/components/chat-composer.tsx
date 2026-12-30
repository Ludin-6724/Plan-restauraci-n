"use client";

import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type RefObject,
} from "react";
import dynamic from "next/dynamic";
import { ArrowUp, Camera, ImagePlus, Loader2, Mic, MicOff, Plus, X } from "lucide-react";
import {
  isLiveCameraSupported,
  shouldPreferNativeCameraInput,
} from "@/components/media/camera-capture-utils";
import type { VoiceRecorderStatus } from "../hooks/use-voice-note-recorder";
import { isLikelyImageFile } from "../utils/clipboard-image";
import { VOICE_MIN_HOLD_SEND_MS } from "../utils/voice-audio";
import { VoiceNoteRecorderBar } from "./voice-note-recorder-bar";

const CameraCaptureModal = dynamic(
  () =>
    import("@/components/media/CameraCaptureModal").then(
      (m) => m.CameraCaptureModal
    ),
  { ssr: false }
);

export interface ComposerPendingImage {
  id: string;
  dataUrl: string;
  info: string | null;
}

export interface ChatComposerHandle {
  openGallery: () => void;
  openCamera: () => void;
}

const MAX_COMPOSER_IMAGES = 4;
const SLIDE_CANCEL_THRESHOLD_PX = -78;
const SLIDE_LOCK_THRESHOLD_PX = -54;
const TAP_MAX_MOVEMENT_PX = 14;

export interface ChatComposerVoiceProps {
  supported: boolean;
  status: VoiceRecorderStatus;
  elapsedSec: number;
  isNearLimit: boolean;
  subscribeLiveLevel: (listener: (rms: number) => void) => () => void;
  previewAudioUrl: string | null;
  previewWaveform: number[];
  previewDurationSec: number;
  onStartHold: () => void;
  onStartLocked: () => void;
  onLock: () => void;
  onPause: () => void;
  onResume: () => void;
  onCancel: () => void;
  onSend: () => void;
}

interface ChatComposerProps {
  value: string;
  onChange: (next: string) => void;
  onSubmit: () => void;
  disabled: boolean;
  voice: ChatComposerVoiceProps;
  onPickImageFiles: (files: File[]) => void;
  pendingImages: ComposerPendingImage[];
  onRemovePendingImage: (id: string) => void;
  onClearAllPendingImages: () => void;
  voiceError: string | null;
  isCompressingImages?: boolean;
  actionsRef?: RefObject<ChatComposerHandle | null>;
  /** Fired when the textarea receives focus so hosts can keep the composer visible. */
  onComposerFocus?: () => void;
  /** Handles clipboard paste directly on the composer textarea (images via Cmd+V / Ctrl+V). */
  onPaste?: (e: React.ClipboardEvent<HTMLTextAreaElement>) => void;
}

/**
 * Mobile-first auto-growing chat composer (1..4 lines, 40-44px touch targets)
 * with WhatsApp-style Hold/Slide-to-Cancel/Slide-to-Lock voice note recording,
 * dedicated hybrid Camera trigger, and multi-image (1..4) preview strip.
 */
export function ChatComposer({
  value,
  onChange,
  onSubmit,
  disabled,
  voice,
  onPickImageFiles,
  pendingImages,
  onRemovePendingImage,
  onClearAllPendingImages,
  voiceError,
  isCompressingImages = false,
  actionsRef,
  onComposerFocus,
  onPaste,
}: ChatComposerProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const slideCancelHintRef = useRef<HTMLDivElement | null>(null);
  const lockPillRef = useRef<HTMLDivElement | null>(null);

  const [dragging, setDragging] = useState(false);
  const [unsupportedVoiceNotice, setUnsupportedVoiceNotice] = useState(false);
  const [cameraModalOpen, setCameraModalOpen] = useState(false);
  const [cancelArmed, setCancelArmed] = useState(false);
  const [lockArmed, setLockArmed] = useState(false);

  const holdGestureRef = useRef<{
    active: boolean;
    pointerId: number | null;
    startX: number;
    startY: number;
    startTime: number;
    maxDist: number;
    cancelArmed: boolean;
    lockedDuringGesture: boolean;
  }>({
    active: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    startTime: 0,
    maxDist: 0,
    cancelArmed: false,
    lockedDuringGesture: false,
  });

  const atImageLimit = pendingImages.length >= MAX_COMPOSER_IMAGES;
  const isHoldRecording = voice.status === "recording_hold";
  const isLockedOrPaused =
    voice.status === "recording_locked" || voice.status === "paused";

  const openGallery = useCallback(() => {
    if (disabled || isCompressingImages || atImageLimit) return;
    fileInputRef.current?.click();
  }, [atImageLimit, disabled, isCompressingImages]);

  // Synchronous trigger so mobile iOS Safari / Android Chrome preserve transient user activation
  const openCamera = useCallback(() => {
    if (disabled || isCompressingImages || atImageLimit) return;
    if (shouldPreferNativeCameraInput() || !isLiveCameraSupported()) {
      cameraInputRef.current?.click();
      return;
    }
    setCameraModalOpen(true);
  }, [atImageLimit, disabled, isCompressingImages]);

  useImperativeHandle(
    actionsRef,
    () => ({
      openGallery,
      openCamera,
    }),
    [openCamera, openGallery]
  );

  const resizeTextarea = useCallback(() => {
    const el = textareaRef.current;
    if (!el || el.offsetParent === null) return;
    el.style.height = "auto";
    const scrollHeight = el.scrollHeight;
    const nextHeight = Math.min(112, Math.max(40, scrollHeight));
    el.style.height = `${nextHeight}px`;
    el.style.overflowY = scrollHeight > 112 ? "auto" : "hidden";
  }, []);

  useEffect(() => {
    const rafId = window.requestAnimationFrame(resizeTextarea);
    return () => window.cancelAnimationFrame(rafId);
  }, [value, resizeTextarea]);

  const resetGestureVisuals = useCallback(() => {
    if (slideCancelHintRef.current) {
      slideCancelHintRef.current.style.transform = "";
    }
    if (lockPillRef.current) {
      lockPillRef.current.style.transform = "";
    }
    setCancelArmed(false);
    setLockArmed(false);
  }, []);

  const handleMicPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 || disabled || !voice.supported) return;
    if (voice.status !== "idle") return;
    e.preventDefault();

    holdGestureRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startTime: performance.now(),
      maxDist: 0,
      cancelArmed: false,
      lockedDuringGesture: false,
    };
    setCancelArmed(false);
    setLockArmed(false);

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic/unsupported pointer capture environments
    }

    voice.onStartHold();
  };

  const handleMicPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const g = holdGestureRef.current;
    if (!g.active || g.pointerId !== e.pointerId || g.lockedDuringGesture) return;

    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;
    const dist = Math.hypot(dx, dy);
    if (dist > g.maxDist) g.maxDist = dist;

    // Prioritize horizontal slide-to-cancel vs vertical slide-to-lock based on dominant axis
    const slidingLeft = dx < -8 && Math.abs(dx) >= Math.abs(dy) * 0.75;
    const slidingUp = dy < -8 && Math.abs(dy) > Math.abs(dx) * 0.85;

    if (slidingLeft) {
      const clampedX = Math.max(-108, Math.min(0, dx));
      if (slideCancelHintRef.current) {
        slideCancelHintRef.current.style.transform = `translate3d(${clampedX}px, 0, 0)`;
      }
      if (lockPillRef.current) {
        lockPillRef.current.style.transform = "";
      }
      const nextCancel = dx <= SLIDE_CANCEL_THRESHOLD_PX;
      if (nextCancel !== g.cancelArmed) {
        g.cancelArmed = nextCancel;
        setCancelArmed(nextCancel);
      }
      setLockArmed(false);
      return;
    }

    if (g.cancelArmed) {
      g.cancelArmed = false;
      setCancelArmed(false);
    }
    if (slideCancelHintRef.current) {
      slideCancelHintRef.current.style.transform = "";
    }

    if (slidingUp) {
      const clampedY = Math.max(-68, Math.min(0, dy));
      if (lockPillRef.current) {
        lockPillRef.current.style.transform = `translate3d(0, ${clampedY * 0.45}px, 0)`;
      }
      const nearLock = dy <= SLIDE_LOCK_THRESHOLD_PX * 0.65;
      setLockArmed(nearLock);

      if (dy <= SLIDE_LOCK_THRESHOLD_PX) {
        g.lockedDuringGesture = true;
        g.active = false;
        g.pointerId = null;
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
        resetGestureVisuals();
        voice.onLock();
      }
      return;
    }

    if (lockPillRef.current) {
      lockPillRef.current.style.transform = "";
    }
    setLockArmed(false);
  };

  const finishMicPointer = (
    e: React.PointerEvent<HTMLButtonElement>,
    cancelledByBrowser: boolean
  ) => {
    const g = holdGestureRef.current;
    if (!g.active || g.pointerId !== e.pointerId) return;

    const heldMs = performance.now() - g.startTime;
    const wasCancelArmed = g.cancelArmed;
    const maxDist = g.maxDist;
    const wasLocked = g.lockedDuringGesture;

    g.active = false;
    g.pointerId = null;
    g.cancelArmed = false;
    g.lockedDuringGesture = false;

    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    resetGestureVisuals();

    if (wasLocked) return;

    if (cancelledByBrowser || wasCancelArmed) {
      voice.onCancel();
      return;
    }

    // Quick tap (<450ms without dragging) enters WhatsApp locked hands-free mode
    // so desktop clicks, one-handed taps, and accessibility never send accidental 0.1s clips.
    if (heldMs < VOICE_MIN_HOLD_SEND_MS && maxDist < TAP_MAX_MOVEMENT_PX) {
      voice.onLock();
      return;
    }

    voice.onSend();
  };

  const handleMicKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    if (disabled || !voice.supported || voice.status !== "idle") return;
    e.preventDefault();
    voice.onStartLocked();
  };

  const hasTypedText = value.trim().length > 0;
  const canSend =
    !disabled &&
    !isCompressingImages &&
    (hasTypedText || pendingImages.length > 0);
  const showPrimaryMic = !hasTypedText && pendingImages.length === 0;

  return (
    <div
      className="space-y-2"
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        const files = Array.from(e.dataTransfer.files ?? []).filter((f) =>
          isLikelyImageFile(f)
        );
        if (files.length > 0) onPickImageFiles(files);
      }}
    >
      {voiceError && (
        <p role="alert" className="text-[11px] text-danger-text px-1">
          {voiceError}
        </p>
      )}
      {isCompressingImages && (
        <p
          role="status"
          aria-live="polite"
          className="inline-flex items-center gap-1.5 text-[11px] text-primary-bright px-1"
        >
          <Loader2 size={12} className="animate-spin shrink-0" aria-hidden="true" />
          <span>Optimizando foto para análisis…</span>
        </p>
      )}
      {unsupportedVoiceNotice && !voice.supported && (
        <p role="status" aria-live="polite" className="text-[11px] text-muted px-1">
          Tu navegador no soporta grabación de audio directa; usa el micrófono de tu teclado móvil o escribe aquí.
        </p>
      )}

      {pendingImages.length > 0 && (
        <div className="rounded-xl border border-line bg-surface-soft/75 px-2.5 py-2 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold text-ink">
              {pendingImages.length === 1
                ? "1 imagen lista (puedes tomar otra foto o adjuntar hasta 4)"
                : `${pendingImages.length} imágenes listas para analizar juntas`}
            </p>
            <button
              type="button"
              onClick={onClearAllPendingImages}
              className="inline-flex min-h-11 sm:min-h-9 items-center rounded-lg px-2 text-xs font-medium text-subtle hover:text-danger-text hover:bg-hover cursor-pointer"
            >
              Quitar todas
            </button>
          </div>
          <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
            {pendingImages.map((img, idx) => (
              <div
                key={img.id}
                className="relative shrink-0 h-20 w-24 sm:h-16 sm:w-20 rounded-lg overflow-hidden border border-line bg-surface-raised"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={img.dataUrl}
                  alt={`Imagen ${idx + 1}`}
                  className="h-full w-full object-cover"
                />
                <span className="absolute left-1 top-1 rounded bg-canvas/85 px-1 text-[9px] font-mono font-bold text-ink">
                  #{idx + 1}
                </span>
                <button
                  type="button"
                  onClick={() => onRemovePendingImage(img.id)}
                  aria-label={`Quitar imagen ${idx + 1}`}
                  className="absolute right-0.5 top-0.5 inline-flex h-11 w-11 sm:h-7 sm:w-7 items-center justify-center rounded-md bg-canvas/90 text-muted hover:text-danger-text cursor-pointer"
                >
                  <X size={15} aria-hidden="true" />
                </button>
              </div>
            ))}

            {pendingImages.length < MAX_COMPOSER_IMAGES && (
              <button
                type="button"
                onClick={openGallery}
                disabled={disabled || isCompressingImages}
                aria-label="Agregar otra imagen"
                title="Agregar otra imagen (hasta 4)"
                className="shrink-0 h-20 w-20 sm:h-16 sm:w-16 rounded-lg border border-dashed border-line bg-surface-raised/60 hover:border-primary/60 text-muted hover:text-primary-bright inline-flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition cursor-pointer disabled:opacity-50"
              >
                <Plus size={14} />
                <span>
                  {pendingImages.length}/{MAX_COMPOSER_IMAGES}
                </span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Locked / Paused Hands-Free WhatsApp Recording Dock */}
      {isLockedOrPaused ? (
        <VoiceNoteRecorderBar
          status={voice.status}
          elapsedSec={voice.elapsedSec}
          isNearLimit={voice.isNearLimit}
          subscribeLiveLevel={voice.subscribeLiveLevel}
          previewAudioUrl={voice.previewAudioUrl}
          previewWaveform={voice.previewWaveform}
          previewDurationSec={voice.previewDurationSec}
          onCancel={voice.onCancel}
          onPause={voice.onPause}
          onResume={voice.onResume}
          onSend={voice.onSend}
        />
      ) : (
        <div className="relative">
        {/* Hold-mode recording overlay aligned with the bottom-right Mic button on both mobile & desktop */}
        {isHoldRecording && (
          <div className="absolute inset-0 z-10 flex items-end pb-1.5 pr-16 sm:pb-0 sm:pr-14">
            <div className="w-full">
              <VoiceNoteRecorderBar
                status={voice.status}
                elapsedSec={voice.elapsedSec}
                isNearLimit={voice.isNearLimit}
                subscribeLiveLevel={voice.subscribeLiveLevel}
                previewAudioUrl={null}
                previewWaveform={[]}
                previewDurationSec={0}
                slideCancelHintRef={slideCancelHintRef}
                lockPillRef={lockPillRef}
                cancelActive={cancelArmed}
                lockArmed={lockArmed}
                onCancel={voice.onCancel}
                onPause={voice.onPause}
                onResume={voice.onResume}
                onSend={voice.onSend}
              />
            </div>
          </div>
        )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (canSend) onSubmit();
            }}
            className={`flex flex-col gap-1.5 sm:flex-row sm:items-end sm:gap-1 rounded-2xl border p-2 sm:p-1.5 transition ${
              isHoldRecording
                ? "border-transparent bg-transparent"
                : dragging
                  ? "border-line-strong bg-surface-raised"
                  : "border-line bg-surface-soft/55 focus-within:border-primary focus-within:bg-surface-raised focus-within:ring-2 focus-within:ring-primary/20"
            }`}
          >
            {/* Gallery / screenshot multi-select input */}
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const list = e.target.files ? Array.from(e.target.files) : [];
                if (list.length > 0) onPickImageFiles(list);
                e.target.value = "";
              }}
            />
            {/* Direct native rear-camera capture input (mobile iOS / Android / PWA) */}
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                const list = e.target.files ? Array.from(e.target.files) : [];
                if (list.length > 0) onPickImageFiles(list);
                e.target.value = "";
              }}
            />

            <textarea
              ref={textareaRef}
              data-chat-composer
              aria-label="Mensaje para Colibrí"
              rows={1}
              value={value}
              onChange={(e) => onChange(e.target.value)}
              onFocus={() => {
                onComposerFocus?.();
                window.requestAnimationFrame(resizeTextarea);
              }}
              onPaste={onPaste}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  if (canSend) onSubmit();
                }
              }}
              placeholder="Escribe un mensaje o mantén el micrófono…"
              className={`order-1 sm:order-2 min-h-[44px] sm:min-h-[40px] max-h-[112px] w-full min-w-0 sm:flex-1 resize-none bg-transparent py-2 px-1 text-base sm:text-sm text-ink [-webkit-text-fill-color:currentColor] caret-primary placeholder:text-subtle focus:outline-none focus-visible:outline-none leading-snug ${
                isHoldRecording ? "invisible pointer-events-none" : ""
              }`}
            />

            <div className="order-2 flex items-center justify-between gap-1.5 sm:contents">
              <div
                className={`flex items-center gap-1 sm:order-1 sm:shrink-0 ${
                  isHoldRecording ? "invisible pointer-events-none" : ""
                }`}
              >
                <button
                  type="button"
                  onClick={openGallery}
                  disabled={disabled || isCompressingImages || atImageLimit}
                  aria-label="Adjuntar hasta 4 imágenes desde galería"
                  title="Adjuntar 1 a 4 capturas o fotos (o pegar con Cmd+V / Ctrl+V)"
                  className="inline-flex min-h-11 px-2.5 sm:px-0 sm:h-10 sm:w-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-line/70 sm:border-transparent bg-surface-raised/70 sm:bg-transparent text-ink sm:text-muted hover:border-line hover:bg-surface-raised hover:text-ink transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <ImagePlus size={17} aria-hidden="true" />
                  <span className="text-xs font-medium sm:hidden">Foto</span>
                </button>
                <button
                  type="button"
                  onClick={openCamera}
                  disabled={disabled || isCompressingImages || atImageLimit}
                  aria-label="Tomar foto con la cámara"
                  title="Tomar foto con la cámara (recibo, factura o estado de cuenta)"
                  className="inline-flex min-h-11 px-2.5 sm:px-0 sm:h-10 sm:w-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-line/70 sm:border-transparent bg-surface-raised/70 sm:bg-transparent text-ink sm:text-muted hover:border-line hover:bg-surface-raised hover:text-ink transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <Camera size={17} aria-hidden="true" />
                  <span className="text-xs font-medium sm:hidden">Cámara</span>
                </button>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-1 sm:order-3 sm:shrink-0">
                {voice.supported ? (
                  <button
                    type="button"
                    data-voice-control="true"
                    disabled={disabled}
                    onPointerDown={handleMicPointerDown}
                    onPointerMove={handleMicPointerMove}
                    onPointerUp={(e) => finishMicPointer(e, false)}
                    onPointerCancel={(e) => finishMicPointer(e, true)}
                    onContextMenu={(e) => e.preventDefault()}
                    onKeyDown={handleMicKeyDown}
                    aria-label="Mantén presionado para grabar nota de voz o toca para grabar manos libres"
                    title="Mantén presionado para nota de voz (o toca para modo manos libres)"
                    className={`relative z-20 inline-flex shrink-0 items-center justify-center gap-1.5 touch-none select-none transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                      isHoldRecording
                        ? "ai-orb-listening h-12 w-12 rounded-full border border-danger-solid bg-danger-solid text-on-solid scale-110"
                        : showPrimaryMic
                          ? "btn-primary !h-11 !px-3.5 sm:!h-10 sm:!w-10 sm:!px-0 !rounded-xl shadow-xs"
                          : "min-h-11 px-2.5 sm:px-0 sm:h-10 sm:w-10 rounded-xl border border-line/70 sm:border-transparent text-ink sm:text-muted hover:bg-surface-raised hover:text-ink"
                    }`}
                  >
                    <Mic size={isHoldRecording ? 20 : 17} aria-hidden="true" />
                    {!isHoldRecording && showPrimaryMic && (
                      <span className="text-xs font-semibold sm:hidden">Nota de voz</span>
                    )}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setUnsupportedVoiceNotice((v) => !v)}
                    aria-label="Notas de voz no disponibles en este navegador"
                    title="Notas de voz no soportadas en este navegador"
                    className="inline-flex h-11 w-11 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-xl border border-transparent text-subtle hover:bg-surface-raised hover:text-muted transition cursor-pointer"
                  >
                    <MicOff size={16} aria-hidden="true" />
                  </button>
                )}

                {/* Send button shown when text or images are present (classic WhatsApp morphing) */}
                {!showPrimaryMic && !isHoldRecording && (
                  <button
                    type="submit"
                    disabled={!canSend}
                    aria-label="Enviar mensaje"
                    className={`inline-flex h-11 w-11 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-xl transition ${
                      canSend
                        ? "btn-primary !h-11 !w-11 sm:!h-10 sm:!w-10 !p-0 !rounded-xl shadow-xs cursor-pointer"
                        : "border border-line bg-surface-raised text-muted opacity-70 cursor-not-allowed"
                    }`}
                  >
                    <ArrowUp size={17} aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          </form>
        </div>
      )}

      {cameraModalOpen && (
        <CameraCaptureModal
          isOpen={cameraModalOpen}
          onClose={() => setCameraModalOpen(false)}
          onCapture={(file) => onPickImageFiles([file])}
          onFallbackToGallery={() => {
            window.requestAnimationFrame(() => fileInputRef.current?.click());
          }}
          title="Tomar foto para Colibrí"
          subtitle="Fotografía un recibo, factura, boleta o estado de cuenta."
        />
      )}
    </div>
  );
}
