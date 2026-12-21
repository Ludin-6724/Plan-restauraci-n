"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  CalendarClock,
  CandlestickChart,
  ChevronDown,
  ClipboardPaste,
  Clock3,
  Loader2,
  RotateCcw,
  Upload,
  X,
} from "lucide-react";
import { compressImageForVision } from "@/features/ai-agent/utils/image-compressor";
import type { ChartSlot, SetupUserInputs } from "../types";
import { CARDONA_TICKER_PARAMS, MIN_TRADE_DTE } from "../engine/cardona-playbook";

interface ChartCaptureStepProps {
  analyzing: boolean;
  error: string | null;
  pasteEnabled: boolean;
  hasActiveChart: boolean;
  onAnalyze: (params: {
    signal: File;
    context?: File | null;
    market?: File | null;
    inputs: SetupUserInputs;
  }) => void;
  onReset?: () => void;
}

const ALLOWED_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

const SLOTS: Array<{
  slot: ChartSlot;
  title: string;
  badge: string;
  hint: string;
}> = [
  {
    slot: "SIGNAL",
    title: "Gráfico de señal (1H)",
    badge: "Obligatorio",
    hint: "Velas de 1 hora · PM20 + PM40 + Volumen",
  },
  {
    slot: "CONTEXT",
    title: "Contexto (Diario / Semanal)",
    badge: "Recomendado",
    hint: "PM100 + PM200 + techo/piso + Volumen",
  },
  {
    slot: "MARKET",
    title: "Filtro SPY (Diario)",
    badge: "Mercado",
    hint: "SPY diario (PM20/PM40/PM100) · define tendencia del mercado para Calls y Puts",
  },
];

export function ChartCaptureStep({
  analyzing,
  error,
  pasteEnabled,
  hasActiveChart,
  onAnalyze,
  onReset,
}: ChartCaptureStepProps) {
  const [files, setFiles] = useState<Partial<Record<ChartSlot, File>>>({});
  const [previews, setPreviews] = useState<Partial<Record<ChartSlot, string>>>({});
  const [activeSlot, setActiveSlot] = useState<ChartSlot>("SIGNAL");
  const [signalCandleClosed, setSignalCandleClosed] = useState(false);
  const [eventWithinOptionLife, setEventWithinOptionLife] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const previewsRef = useRef(previews);
  useEffect(() => {
    previewsRef.current = previews;
  }, [previews]);

  // Revoke any object URLs on unmount
  useEffect(() => {
    return () => {
      for (const url of Object.values(previewsRef.current)) {
        if (url) URL.revokeObjectURL(url);
      }
    };
  }, []);

  const acceptFile = useCallback((slot: ChartSlot, candidate: File | null | undefined) => {
    if (!candidate) return;
    if (!ALLOWED_TYPES.has(candidate.type)) {
      setLocalError("Usa imágenes PNG, JPEG o WEBP de tu plataforma de gráficos.");
      return;
    }
    if (candidate.size > 5 * 1024 * 1024) {
      setLocalError("Cada captura debe pesar menos de 5 MB.");
      return;
    }
    setLocalError(null);
    void compressImageForVision(candidate, { maxDimension: 1600, quality: 0.86 }).then(
      (compressed) => {
        setFiles((prev) => ({ ...prev, [slot]: compressed.file }));
        setPreviews((prev) => {
          const old = prev[slot];
          if (old) URL.revokeObjectURL(old);
          return { ...prev, [slot]: URL.createObjectURL(compressed.file) };
        });
        // Advance paste target smoothly so Ctrl+V x2 fills Signal -> Context
        setActiveSlot((curr) =>
          curr === "SIGNAL" ? "CONTEXT" : curr === "CONTEXT" ? "MARKET" : "MARKET"
        );
      }
    );
  }, []);

  const clearSlot = useCallback((slot: ChartSlot) => {
    setFiles((prev) => {
      const next = { ...prev };
      delete next[slot];
      return next;
    });
    setPreviews((prev) => {
      const next = { ...prev };
      if (next[slot]) URL.revokeObjectURL(next[slot]!);
      delete next[slot];
      return next;
    });
    setActiveSlot(slot);
  }, []);

  // Global Ctrl+V / Cmd+V routes into the selected chart slot while Step 1 owns focus
  useEffect(() => {
    if (!pasteEnabled) return;
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith("image/")) {
          const pasted = item.getAsFile();
          if (pasted) {
            e.preventDefault();
            acceptFile(activeSlot, pasted);
            return;
          }
        }
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [pasteEnabled, activeSlot, acceptFile]);

  const canSubmit = Boolean(files.SIGNAL) && !analyzing;

  return (
    <section className="glass-card space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <CandlestickChart size={17} className="text-primary-bright shrink-0" />
            <h2 className="text-sm sm:text-base font-semibold text-ink">
              Paso 1 · Gráficos (Método Cardona)
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-muted">
            Evalúa automáticamente la tendencia en tus 3 capturas y revisa señales de{" "}
            <strong className="text-ink">PUTS y CALLS</strong> (mínimo {MIN_TRADE_DTE} DTE).
          </p>
        </div>
        {hasActiveChart && onReset && (
          <button
            type="button"
            onClick={() => {
              (["SIGNAL", "CONTEXT", "MARKET"] as const).forEach(clearSlot);
              setSignalCandleClosed(false);
              setEventWithinOptionLife(false);
              onReset();
            }}
            className="btn-secondary !py-1.5 !px-3 text-xs"
          >
            <RotateCcw size={13} />
            Nuevo análisis
          </button>
        )}
      </div>

      {/* Collapsible standard chart template & seminar ticker table */}
      <details className="group rounded-xl border border-line bg-surface-soft/40">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3.5 py-2.5 text-xs font-semibold text-ink hover:bg-hover rounded-xl [&::-webkit-details-marker]:hidden">
          <span>Plantilla de indicadores y tabla de referencia del seminario</span>
          <ChevronDown
            size={14}
            aria-hidden="true"
            className="shrink-0 text-subtle transition-transform duration-200 group-open:rotate-180"
          />
        </summary>
        <div className="space-y-3 border-t border-line px-3.5 py-3 text-xs text-muted">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <div className="rounded-lg border border-line bg-surface-raised p-2.5 space-y-1">
              <p className="font-semibold text-ink">Gráfico 1H (Señal)</p>
              <p>Velas japonesas (~60–100 velas), PM20, PM40 y volumen. Opcional: Bollinger (20,2) y MFI (14).</p>
            </div>
            <div className="rounded-lg border border-line bg-surface-raised p-2.5 space-y-1">
              <p className="font-semibold text-ink">Gráfico Diario (Contexto)</p>
              <p>PM100 y PM200 etiquetados + PM40 y volumen. Define piso fuerte, techo fuerte y tendencia.</p>
            </div>
            <div className="rounded-lg border border-line bg-surface-raised p-2.5 space-y-1">
              <p className="font-semibold text-ink">Tu regla de vencimiento</p>
              <p>
                Ninguna operación con menos de <strong className="text-ink">{MIN_TRADE_DTE} DTE</strong>.
                Señales cortas: 15–21 DTE · Hanger semanal: 22–35 DTE.
              </p>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-line bg-surface-raised">
            <table className="w-full text-left font-mono text-[11px]">
              <thead className="border-b border-line bg-surface-soft/60 text-subtle">
                <tr>
                  <th className="px-2.5 py-1.5">Ticker</th>
                  <th className="px-2.5 py-1.5">Volumen ref.</th>
                  <th className="px-2.5 py-1.5">Dist. PM40</th>
                  <th className="px-2.5 py-1.5">Prima seminario*</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {Object.entries(CARDONA_TICKER_PARAMS).map(([ticker, p]) => (
                  <tr key={ticker} className="hover:bg-hover/60">
                    <td className="px-2.5 py-1 font-bold text-ink">{ticker}</td>
                    <td className="px-2.5 py-1">{Math.round(p.minSignalVolume / 1_000_000)}M</td>
                    <td className="px-2.5 py-1">
                      ${p.pm40DistanceUsd[0]}
                      {p.pm40DistanceUsd[1] !== p.pm40DistanceUsd[0]
                        ? `–$${p.pm40DistanceUsd[1]}`
                        : ""}
                    </td>
                    <td className="px-2.5 py-1 text-subtle">
                      ${p.premium[0].toFixed(2)}–${p.premium[1].toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-[11px] text-subtle">
            *La columna de prima del seminario corresponde a opciones OTM muy cortas; con tu mínimo de{" "}
            {MIN_TRADE_DTE} DTE la prima real será mayor (y el spread vertical mantiene el débito dentro de tu riesgo).
          </p>
        </div>
      </details>

      {/* Crosshair capture tip */}
      <p className="rounded-xl border border-line bg-surface-soft/50 px-3 py-2 text-[11px] text-muted">
        <strong className="text-ink">Tip antes de capturar:</strong> mueve el mouse fuera del
        gráfico (sin dejar la cruz sobre velas anteriores) para que las medias PM20/40/100/200 y el
        MFI del encabezado correspondan a la vela actual.
      </p>

      {/* 3 chart upload slots */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {SLOTS.map(({ slot, title, badge, hint }) => {
          const preview = previews[slot];
          const isTarget = pasteEnabled && activeSlot === slot;
          return (
            <SlotDropCard
              key={slot}
              slot={slot}
              title={title}
              badge={badge}
              hint={hint}
              previewUrl={preview ?? null}
              file={files[slot] ?? null}
              isPasteTarget={isTarget}
              onActivate={() => setActiveSlot(slot)}
              onPick={(f) => acceptFile(slot, f)}
              onClear={() => clearSlot(slot)}
            />
          );
        })}
      </div>

      {/* Cardona pre-flight binary checks */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <label
          className={`flex items-start gap-2.5 rounded-xl border p-3 cursor-pointer transition ${
            signalCandleClosed
              ? "border-success-line bg-success-soft/70"
              : "border-warning-line bg-warning-soft/60"
          }`}
        >
          <input
            type="checkbox"
            checked={signalCandleClosed}
            onChange={(e) => setSignalCandleClosed(e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0"
          />
          <span className="text-xs leading-snug text-ink">
            <span className="inline-flex items-center gap-1 font-semibold">
              <Clock3 size={12} />
              ¿La vela de la hora ya cerró? (vela final)
            </span>
            <span className="block text-[11px] text-muted mt-0.5">
              Regla del método: nunca se compra una vela todavía en formación. Ventana 11:00–15:59 NY.
            </span>
          </span>
        </label>

        <label
          className={`flex items-start gap-2.5 rounded-xl border p-3 cursor-pointer transition ${
            eventWithinOptionLife
              ? "border-danger-line bg-danger-soft/70"
              : "border-line bg-surface-soft/45"
          }`}
        >
          <input
            type="checkbox"
            checked={eventWithinOptionLife}
            onChange={(e) => setEventWithinOptionLife(e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0"
          />
          <span className="text-xs leading-snug text-ink">
            <span className="inline-flex items-center gap-1 font-semibold">
              <CalendarClock size={12} />
              ¿Hay Fed (FOMC), IPC, empleo o resultados?
            </span>
            <span className="block text-[11px] text-muted mt-0.5">
              Dentro de los próximos {MIN_TRADE_DTE}+ días del contrato. Si sí, el setup baja un grado (o se salta).
            </span>
          </span>
        </label>
      </div>

      {/* Submit bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <p className="text-[11px] text-subtle">
          {pasteEnabled
            ? `Ctrl+V / ⌘V pegará en: ${SLOTS.find((s) => s.slot === activeSlot)?.title}`
            : "Haz clic en un recuadro o sube la imagen para reemplazar un gráfico."}
        </p>
        <button
          type="button"
          disabled={!canSubmit}
          onClick={() => {
            if (!files.SIGNAL) return;
            onAnalyze({
              signal: files.SIGNAL,
              context: files.CONTEXT ?? null,
              market: files.MARKET ?? null,
              inputs: { signalCandleClosed, eventWithinOptionLife },
            });
          }}
          className="btn-primary !py-2 !px-4 text-xs sm:text-sm"
        >
          {analyzing ? (
            <>
              <Loader2 size={15} className="animate-spin" />
              Leyendo gráficos…
            </>
          ) : (
            "Analizar gráficos"
          )}
        </button>
      </div>

      {(localError || error) && (
        <div className="rounded-xl border border-danger-line bg-danger-soft px-3.5 py-2.5 text-xs text-danger-text">
          {localError || error}
        </div>
      )}
    </section>
  );
}

function SlotDropCard({
  slot,
  title,
  badge,
  hint,
  previewUrl,
  file,
  isPasteTarget,
  onActivate,
  onPick,
  onClear,
}: {
  slot: ChartSlot;
  title: string;
  badge: string;
  hint: string;
  previewUrl: string | null;
  file: File | null;
  isPasteTarget: boolean;
  onActivate: () => void;
  onPick: (f: File | null | undefined) => void;
  onClear: () => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [drag, setDrag] = useState(false);

  return (
    <div
      onClick={onActivate}
      onDragOver={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        onPick(e.dataTransfer.files?.[0]);
      }}
      className={`rounded-2xl border-2 border-dashed p-3 transition flex flex-col justify-between gap-2 ${
        drag || isPasteTarget
          ? "border-primary bg-primary/8"
          : "border-line bg-surface-soft/30 hover:border-primary/50"
      }`}
    >
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => onPick(e.target.files?.[0])}
      />

      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-ink">{title}</span>
        <span
          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
            slot === "SIGNAL"
              ? "border border-primary/40 bg-primary/12 text-ink"
              : "border border-line bg-surface-raised text-subtle"
          }`}
        >
          {badge}
        </span>
      </div>

      {previewUrl ? (
        <div className="relative overflow-hidden rounded-xl border border-line bg-surface-raised">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={previewUrl}
            alt={`Vista previa ${title}`}
            className="h-32 w-full object-cover"
          />
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onClear();
              if (inputRef.current) inputRef.current.value = "";
            }}
            aria-label={`Quitar ${title}`}
            className="absolute right-1.5 top-1.5 rounded-full border border-line bg-surface-raised/95 p-1 text-muted hover:text-ink"
          >
            <X size={13} />
          </button>
          <p className="px-2 py-1 font-mono text-[10px] text-subtle truncate">
            {file ? `${Math.round(file.size / 1024)} KB` : "Listo"}
          </p>
        </div>
      ) : (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onActivate();
            inputRef.current?.click();
          }}
          className="flex flex-col items-center justify-center gap-1.5 rounded-xl py-5 px-2 text-center hover:bg-hover/50 transition"
        >
          <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-ink">
            {isPasteTarget ? (
              <ClipboardPaste size={14} className="text-primary-bright" />
            ) : (
              <Upload size={14} className="text-muted" />
            )}
            <span>{isPasteTarget ? "Ctrl+V o subir" : "Subir / arrastrar"}</span>
          </div>
          <span className="text-[11px] text-subtle leading-tight">{hint}</span>
        </button>
      )}
    </div>
  );
}
