"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowDownRight, ArrowUpRight, ClipboardPaste, Loader2, Upload, X } from "lucide-react";
import { compressImageForVision } from "@/features/ai-agent/utils/image-compressor";
import type { TradeDirection, TradeHorizon } from "../types";
import type { SecondCapturePrompt } from "../engine/ibkr-ticket";
import { ConceptTooltip } from "./ConceptTooltip";

interface CaptureDropzoneProps {
  direction: TradeDirection;
  horizon: TradeHorizon;
  onDirectionChange: (d: TradeDirection) => void;
  onHorizonChange: (h: TradeHorizon) => void;
  onAnalyze: (file: File) => void;
  analyzing: boolean;
  error: string | null;
  secondCapturePrompt?: SecondCapturePrompt | null;
  onCancelSecondCapture?: () => void;
}

const HORIZONS: Array<{ id: TradeHorizon; label: string; hint: string }> = [
  { id: "INTRADAY", label: "Intradía", hint: "Horas · >=5 DTE" },
  { id: "SHORT", label: "Corto", hint: "1–3 días · >=7 DTE" },
  { id: "SWING", label: "Swing", hint: "4–10 días · 10–35 DTE" },
];

const ALLOWED_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

export function CaptureDropzone({
  direction,
  horizon,
  onDirectionChange,
  onHorizonChange,
  onAnalyze,
  analyzing,
  error,
  secondCapturePrompt = null,
  onCancelSecondCapture,
}: CaptureDropzoneProps) {
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const acceptFile = useCallback((candidate: File | null | undefined) => {
    if (!candidate) return;
    if (!ALLOWED_TYPES.has(candidate.type)) {
      setLocalError("Usa una imagen PNG, JPEG o WEBP de la cadena de opciones.");
      return;
    }
    if (candidate.size > 5 * 1024 * 1024) {
      setLocalError("La captura supera 5 MB. Recorta solo la tabla de opciones.");
      return;
    }
    setLocalError(null);
    void compressImageForVision(candidate, { maxDimension: 1600, quality: 0.86 }).then(
      (compressed) => {
        setFile(compressed.file);
        setPreviewUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return URL.createObjectURL(compressed.file);
        });
      }
    );
  }, []);

  // Revoke object URL on unmount
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  // Global Ctrl+V / Cmd+V paste capture listener
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith("image/")) {
          const pastedFile = item.getAsFile();
          if (pastedFile) {
            e.preventDefault();
            acceptFile(pastedFile);
            return;
          }
        }
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [acceptFile]);

  const clearImage = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setFile(null);
    setLocalError(null);
    if (inputRef.current) inputRef.current.value = "";
  };

  return (
    <section className="glass-card space-y-4">
      {secondCapturePrompt && (
        <div className="rounded-xl border border-primary/50 bg-primary/10 px-3.5 py-2.5 flex flex-wrap items-start justify-between gap-2">
          <div className="text-xs leading-snug space-y-0.5">
            <p className="font-bold text-ink">
              Modo 2.ª captura comparativa · {secondCapturePrompt.symbol} ({secondCapturePrompt.currentDte} DTE →{" "}
              {secondCapturePrompt.targetDteLabel})
            </p>
            <p className="text-muted">{secondCapturePrompt.ibkrInstruction}</p>
          </div>
          {onCancelSecondCapture && (
            <button
              type="button"
              onClick={onCancelSecondCapture}
              className="rounded-lg border border-line bg-surface-raised px-2.5 py-1 text-[11px] font-semibold text-muted hover:text-ink"
            >
              Cancelar
            </button>
          )}
        </div>
      )}

      {/* Row 1: Minimal pre-analysis inputs (Thesis + Horizon) */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12 lg:items-end">
        <div className="lg:col-span-5 space-y-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-subtle">
            1 · Tesis direccional
          </span>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onDirectionChange("BULLISH")}
              className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold transition ${
                direction === "BULLISH"
                  ? "border-emerald-600/70 bg-emerald-600/12 text-emerald-700 dark:text-emerald-300"
                  : "border-line bg-surface-soft/50 text-muted hover:text-ink"
              }`}
            >
              <ArrowUpRight size={16} />
              ALCISTA (Call)
            </button>
            <button
              type="button"
              onClick={() => onDirectionChange("BEARISH")}
              className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold transition ${
                direction === "BEARISH"
                  ? "border-rose-600/70 bg-rose-600/12 text-rose-700 dark:text-rose-300"
                  : "border-line bg-surface-soft/50 text-muted hover:text-ink"
              }`}
            >
              <ArrowDownRight size={16} />
              BAJISTA (Put)
            </button>
          </div>
        </div>

        <div className="lg:col-span-7 space-y-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-subtle">
            2 · Horizonte esperado
          </span>
          <div className="grid grid-cols-3 gap-2">
            {HORIZONS.map((h) => {
              const active = horizon === h.id;
              return (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => onHorizonChange(h.id)}
                  className={`flex flex-col items-start rounded-xl border px-3 py-2 text-left transition ${
                    active
                      ? "border-primary bg-primary/12 text-ink"
                      : "border-line bg-surface-soft/50 text-muted hover:text-ink"
                  }`}
                >
                  <span className="text-xs font-semibold">
                    {h.id === "INTRADAY" ? (
                      <ConceptTooltip concept="INTRADIA">{h.label}</ConceptTooltip>
                    ) : h.id === "SWING" ? (
                      <ConceptTooltip concept="SWING">{h.label}</ConceptTooltip>
                    ) : (
                      h.label
                    )}
                  </span>
                  <span className="text-[10px] text-subtle">{h.hint}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Row 2: Ctrl+V / Drag & Drop capture surface */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          acceptFile(e.dataTransfer.files?.[0]);
        }}
        className={`relative rounded-2xl border-2 border-dashed transition ${
          dragActive
            ? "border-primary bg-primary/10"
            : "border-line bg-surface-soft/35 hover:border-primary/50"
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) => acceptFile(e.target.files?.[0])}
        />

        {previewUrl ? (
          <div className="p-3 space-y-3">
            <div className="relative overflow-hidden rounded-xl border border-line bg-surface-raised">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewUrl}
                alt="Vista previa de cadena de opciones IBKR"
                className="max-h-64 w-full object-contain"
              />
              <button
                type="button"
                onClick={clearImage}
                aria-label="Quitar captura"
                className="absolute right-2 top-2 rounded-full border border-line bg-surface-raised/95 p-1.5 text-muted hover:text-ink shadow-sm"
              >
                <X size={14} />
              </button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-muted font-mono truncate max-w-xs">
                {file?.name || "captura-portapapeles.png"} ·{" "}
                {file ? `${Math.round(file.size / 1024)} KB` : ""}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  disabled={analyzing}
                  className="btn-secondary !py-2 !px-3 text-xs"
                >
                  Cambiar imagen
                </button>
                <button
                  type="button"
                  disabled={!file || analyzing}
                  onClick={() => file && onAnalyze(file)}
                  className="btn-primary !py-2 !px-4 text-sm"
                >
                  {analyzing ? (
                    <>
                      <Loader2 size={15} className="animate-spin" />
                      Extrayendo y calculando…
                    </>
                  ) : (
                    "Analizar cadena"
                  )}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div
            role="button"
            tabIndex={0}
            onClick={() => inputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") inputRef.current?.click();
            }}
            className="flex flex-col items-center justify-center gap-2.5 px-6 py-8 text-center cursor-pointer"
          >
            <div className="flex items-center gap-2 rounded-full border border-line bg-surface-raised px-3 py-1.5 text-xs font-medium text-ink">
              <ClipboardPaste size={15} className="text-primary-bright" />
              <span>Pega con Ctrl+V / ⌘V</span>
              <span className="text-subtle">o</span>
              <Upload size={14} className="text-muted" />
              <span>Arrastra / sube captura TWS</span>
            </div>
            <p className="text-xs text-subtle max-w-md">
              Soporta tablas espejo de Interactive Brokers (CALLS · EJERCICIO · PUTS) y comas
              decimales europeas.
            </p>
          </div>
        )}
      </div>

      {(localError || error) && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-200">
          {localError || error}
        </div>
      )}
    </section>
  );
}
