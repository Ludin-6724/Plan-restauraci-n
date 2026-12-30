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
import { isLikelyImageFile } from "../utils/clipboard-image";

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

interface ChatComposerProps {
  value: string;
  onChange: (next: string) => void;
  onSubmit: () => void;
  disabled: boolean;
  isListening: boolean;
  speechSupported: boolean;
  onToggleVoice: () => void;
  onPickImageFiles: (files: File[]) => void;
  pendingImages: ComposerPendingImage[];
  onRemovePendingImage: (id: string) => void;
  onClearAllPendingImages: () => void;
  voiceError: string | null;
  isCompressingImages?: boolean;
  actionsRef?: RefObject<ChatComposerHandle | null>;
  /** Stops active speech recognition if the user starts typing manually. */
  onCancelVoiceForTyping?: () => void;
  /** Fired when the textarea receives focus so hosts can keep the composer visible. */
  onComposerFocus?: () => void;
  /** Handles clipboard paste directly on the composer textarea (images via Cmd+V / Ctrl+V). */
  onPaste?: (e: React.ClipboardEvent<HTMLTextAreaElement>) => void;
}

/**
 * Mobile-first auto-growing chat composer (1..4 lines, 40-44px touch targets)
 * with morphing Mic/Send prominence, dedicated hybrid Camera trigger, and
 * multi-image (1..4) preview strip.
 */
export function ChatComposer({
  value,
  onChange,
  onSubmit,
  disabled,
  isListening,
  speechSupported,
  onToggleVoice,
  onPickImageFiles,
  pendingImages,
  onRemovePendingImage,
  onClearAllPendingImages,
  voiceError,
  isCompressingImages = false,
  actionsRef,
  onCancelVoiceForTyping,
  onComposerFocus,
  onPaste,
}: ChatComposerProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [unsupportedVoiceNotice, setUnsupportedVoiceNotice] = useState(false);
  const [cameraModalOpen, setCameraModalOpen] = useState(false);

  const atImageLimit = pendingImages.length >= MAX_COMPOSER_IMAGES;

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

  // Auto-resize height up to 4 lines on next animation frame to avoid sync layout reflow per keystroke
  useEffect(() => {
    const rafId = window.requestAnimationFrame(resizeTextarea);
    return () => window.cancelAnimationFrame(rafId);
  }, [value, resizeTextarea]);

  const canSend =
    !disabled &&
    !isCompressingImages &&
    (value.trim().length > 0 || pendingImages.length > 0);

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
      {unsupportedVoiceNotice && !speechSupported && (
        <p role="status" aria-live="polite" className="text-[11px] text-muted px-1">
          Tu navegador no soporta dictado directo; usa el micrófono de tu teclado móvil o escribe aquí.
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

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (canSend) onSubmit();
        }}
        className={`flex flex-col gap-1.5 sm:flex-row sm:items-end sm:gap-1 rounded-2xl border p-2 sm:p-1.5 transition ${
          isListening
            ? "border-danger-line bg-danger-soft"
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
          onChange={(e) => {
            if (isListening) {
              onCancelVoiceForTyping?.();
            }
            onChange(e.target.value);
          }}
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
          placeholder={
            isListening
              ? "Escuchando… habla ahora"
              : "Escribe, dicta o sube una foto…"
          }
          className="order-1 sm:order-2 min-h-[44px] sm:min-h-[40px] max-h-[112px] w-full min-w-0 sm:flex-1 resize-none bg-transparent py-2 px-1 text-base sm:text-sm text-ink [-webkit-text-fill-color:currentColor] caret-primary placeholder:text-subtle focus:outline-none focus-visible:outline-none leading-snug"
        />

        <div className="order-2 flex items-center justify-between gap-1.5 sm:contents">
          <div className="flex items-center gap-1 sm:order-1 sm:shrink-0">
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
            {speechSupported ? (
              <button
                type="button"
                onClick={onToggleVoice}
                aria-label={isListening ? "Detener dictado" : "Dictar por voz"}
                className={`inline-flex min-h-11 px-3 sm:px-0 sm:h-10 sm:w-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border transition cursor-pointer ${
                  isListening
                    ? "ai-orb-listening border-danger-solid bg-danger-solid text-on-solid"
                    : canSend
                      ? "border-line/70 sm:border-transparent text-ink sm:text-muted hover:bg-surface-raised hover:text-ink"
                      : "border-line bg-surface-raised text-ink hover:border-line-strong hover:bg-hover"
                }`}
              >
                {isListening ? (
                  <MicOff size={16} aria-hidden="true" />
                ) : (
                  <Mic size={16} aria-hidden="true" />
                )}
                <span className="text-xs font-semibold sm:hidden">
                  {isListening ? "Parar" : "Voz"}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setUnsupportedVoiceNotice((v) => !v)}
                aria-label="Dictado por voz no disponible en este navegador"
                title="Dictado por voz no soportado en este navegador"
                className="inline-flex h-11 w-11 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-xl border border-transparent text-subtle hover:bg-surface-raised hover:text-muted transition cursor-pointer"
              >
                <MicOff size={16} aria-hidden="true" />
              </button>
            )}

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
          </div>
        </div>
      </form>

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
