"use client";

import { useEffect, useRef } from "react";
import { ArrowUp, ImagePlus, Mic, MicOff, X } from "lucide-react";

interface ChatComposerProps {
  value: string;
  onChange: (next: string) => void;
  onSubmit: () => void;
  disabled: boolean;
  isListening: boolean;
  speechSupported: boolean;
  onToggleVoice: () => void;
  onPickImageFile: (file: File) => void;
  pendingImageDataUrl: string | null;
  pendingImageInfo: string | null;
  onClearPendingImage: () => void;
  voiceError: string | null;
}

/**
 * Mobile-first auto-growing chat composer (1..4 lines, 40-44px touch targets)
 * with morphing Mic/Send prominence and image preview bar.
 */
export function ChatComposer({
  value,
  onChange,
  onSubmit,
  disabled,
  isListening,
  speechSupported,
  onToggleVoice,
  onPickImageFile,
  pendingImageDataUrl,
  pendingImageInfo,
  onClearPendingImage,
  voiceError,
}: ChatComposerProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Auto-resize height up to 4 lines without layout thrash
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    const nextHeight = Math.min(112, Math.max(40, el.scrollHeight));
    el.style.height = `${nextHeight}px`;
  }, [value]);

  const canSend = !disabled && (value.trim().length > 0 || Boolean(pendingImageDataUrl));

  return (
    <div className="space-y-2">
      {voiceError && (
        <p role="alert" className="text-[11px] text-danger-text px-1">
          {voiceError}
        </p>
      )}

      {pendingImageDataUrl && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-primary/40 bg-surface-soft/70 px-2.5 py-1.5">
          <div className="flex items-center gap-2 min-w-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={pendingImageDataUrl}
              alt="Vista previa IBKR"
              className="h-10 w-10 rounded-lg object-cover border border-line shrink-0"
            />
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-ink truncate">
                Captura lista para Colibrí
              </p>
              {pendingImageInfo && (
                <p className="text-[10px] font-mono text-subtle truncate tabular-nums">
                  {pendingImageInfo}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClearPendingImage}
            aria-label="Quitar imagen"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-subtle hover:bg-surface-raised hover:text-ink shrink-0"
          >
            <X size={14} />
          </button>
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (canSend) onSubmit();
        }}
        className={`flex items-end gap-1.5 rounded-2xl border p-1.5 transition ${
          isListening
            ? "border-danger-line bg-danger-soft"
            : "border-line bg-surface-soft/55 focus-within:border-primary/70"
        }`}
      >
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          aria-label="Adjuntar captura de IBKR"
          title="Adjuntar captura de compra o cotización (o Ctrl+V)"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-transparent text-muted hover:border-line hover:bg-surface-raised hover:text-ink transition"
        >
          <ImagePlus size={17} />
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onPickImageFile(f);
            e.target.value = "";
          }}
        />

        <textarea
          ref={textareaRef}
          data-chat-composer
          rows={1}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              if (canSend) onSubmit();
            }
          }}
          placeholder={
            isListening
              ? "Escuchando… habla ahora"
              : "Escribe, dicta o pega captura…"
          }
          className="min-h-[40px] max-h-[112px] flex-1 resize-none bg-transparent py-2 px-1 text-sm text-ink placeholder:text-subtle focus:outline-none leading-snug"
        />

        {speechSupported && (
          <button
            type="button"
            onClick={onToggleVoice}
            aria-label={isListening ? "Detener dictado" : "Dictar por voz"}
            className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition ${
              isListening
                ? "ai-orb-listening border-danger-solid bg-danger-solid text-on-solid"
                : canSend
                  ? "border-transparent text-muted hover:bg-surface-raised hover:text-ink"
                  : "border-primary/35 bg-primary/14 text-primary-bright hover:bg-primary/22"
            }`}
          >
            {isListening ? <MicOff size={16} /> : <Mic size={16} />}
          </button>
        )}

        <button
          type="submit"
          disabled={!canSend}
          aria-label="Enviar mensaje"
          className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition ${
            canSend
              ? "btn-primary !h-10 !w-10 !p-0 !rounded-xl shadow-xs"
              : "border border-line/60 bg-surface-raised/60 text-subtle opacity-50 cursor-not-allowed"
          }`}
        >
          <ArrowUp size={17} />
        </button>
      </form>
    </div>
  );
}
