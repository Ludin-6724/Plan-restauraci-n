"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ClipboardPaste,
  Loader2,
  ShieldAlert,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import type { OptionsTradeRecord } from "../services/trading-repository";
import {
  extractFillFromScreenshot,
  type FillOcrApiResponse,
} from "../services/trading-api-client";
import { compressImageForVision } from "@/features/ai-agent/utils/image-compressor";
import { parseLocaleNumber, roundToTick } from "../engine/number-normalizer";

interface FillCaptureModalProps {
  trade: OptionsTradeRecord;
  submitting: boolean;
  onConfirmFill: (
    tradeId: string,
    payload: {
      action: "CONFIRM_FILL";
      executionId?: string;
      entryFillPrice: number;
      contractsOpened: number;
      commissionUsd?: number;
      invalidationUnderlyingPrice: number;
      thesisNotes?: string;
    }
  ) => Promise<unknown>;
  onClose: () => void;
}

export function FillCaptureModal({
  trade,
  submitting,
  onConfirmFill,
  onClose,
}: FillCaptureModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const pointerDownOnBackdropRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [step, setStep] = useState<"upload" | "confirm">("upload");
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [ocrResult, setOcrResult] = useState<FillOcrApiResponse | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  // Editable confirmation form state
  const [fillPriceInput, setFillPriceInput] = useState(
    String(trade.entry_fill_price ?? trade.entry_limit_mid)
  );
  const [contractsInput, setContractsInput] = useState(
    String(
      trade.contracts_opened > 0
        ? trade.contracts_opened
        : Math.max(1, trade.contracts_recommended || 1)
    )
  );
  const [commissionInput, setCommissionInput] = useState(
    trade.commission_usd > 0 ? String(trade.commission_usd) : ""
  );
  const [invalidationInput, setInvalidationInput] = useState(
    trade.invalidation_underlying_price ? String(trade.invalidation_underlying_price) : ""
  );
  const [notesInput, setNotesInput] = useState(trade.thesis_notes || "");

  const strikeLabel = trade.short_strike
    ? `${trade.long_strike}/${trade.short_strike}${trade.direction === "BULLISH" ? "C" : "P"}`
    : `${trade.long_strike}${trade.direction === "BULLISH" ? "C" : "P"}`;

  const processFile = async (file: File) => {
    setScanning(true);
    setScanError(null);
    const localUrl = URL.createObjectURL(file);
    setPreviewUrl(localUrl);

    try {
      const compressed = await compressImageForVision(file, {
        maxDimension: 1800,
        quality: 0.88,
      });
      const res = await extractFillFromScreenshot(trade.id, compressed.file);
      setOcrResult(res);
      setFillPriceInput(res.reconciliation.resolvedFillPrice.toFixed(2));
      setContractsInput(String(res.reconciliation.resolvedContracts));
      setCommissionInput(
        res.reconciliation.resolvedCommissionUsd > 0
          ? res.reconciliation.resolvedCommissionUsd.toFixed(2)
          : ""
      );
      setStep("confirm");
    } catch (err) {
      setScanError(
        err instanceof Error ? err.message : "No se pudo leer la captura de compra de IBKR."
      );
    } finally {
      setScanning(false);
    }
  };

  // Support Ctrl+V clipboard paste while modal is open on upload step
  useEffect(() => {
    if (step !== "upload" || scanning) return;
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith("image/")) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            void processFile(blob);
            break;
          }
        }
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, scanning, trade.id]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open && typeof dialog.showModal === "function") {
      dialog.showModal();
    }
    return () => {
      if (dialog.open) {
        dialog.close();
      }
    };
  }, []);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const parsedFill = parseLocaleNumber(fillPriceInput);
  const parsedContracts = Math.floor(Number(contractsInput) || 0);
  const parsedCommission = parseLocaleNumber(commissionInput) ?? 0;
  const parsedInvalidation = parseLocaleNumber(invalidationInput);

  const liveSlippagePerShare =
    parsedFill !== null ? parsedFill - trade.entry_limit_mid : null;
  const liveSlippagePct =
    liveSlippagePerShare !== null && trade.entry_limit_mid > 0
      ? (liveSlippagePerShare / trade.entry_limit_mid) * 100
      : null;
  const liveTarget45 =
    parsedFill !== null && parsedFill > 0 ? roundToTick(parsedFill * 1.45, 0.01) : null;

  const invalidationWrongSide =
    parsedInvalidation !== null &&
    ((trade.direction === "BULLISH" && parsedInvalidation >= trade.underlying_price_at_entry) ||
      (trade.direction === "BEARISH" && parsedInvalidation <= trade.underlying_price_at_entry));

  const canConfirm =
    !submitting &&
    parsedFill !== null &&
    parsedFill > 0 &&
    parsedContracts >= 1 &&
    parsedInvalidation !== null &&
    parsedInvalidation > 0 &&
    !invalidationWrongSide;

  const handleConfirm = async () => {
    if (!canConfirm || parsedFill === null || parsedInvalidation === null) return;
    const res = await onConfirmFill(trade.id, {
      action: "CONFIRM_FILL",
      executionId: ocrResult?.execution.id,
      entryFillPrice: parsedFill,
      contractsOpened: parsedContracts,
      commissionUsd: Math.max(0, parsedCommission),
      invalidationUnderlyingPrice: parsedInvalidation,
      thesisNotes: notesInput.trim() || undefined,
    });
    if (res) onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="fill-capture-dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onPointerDown={(e) => {
        pointerDownOnBackdropRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && pointerDownOnBackdropRef.current) {
          onClose();
        }
        pointerDownOnBackdropRef.current = false;
      }}
      className="m-auto w-[min(36rem,calc(100vw-1.5rem))] max-h-[90vh] overflow-visible border-0 bg-transparent p-0 text-ink backdrop:bg-scrim backdrop:backdrop-blur-sm"
    >
      <div className="w-full max-h-[90vh] overflow-y-auto rounded-2xl border border-line bg-canvas shadow-2xl p-4 sm:p-5 space-y-4">
        {/* Header */}
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3
              id="fill-capture-dialog-title"
              className="text-sm sm:text-base font-semibold text-ink flex items-center gap-2"
            >
              <Camera size={16} className="text-primary-bright" />
              {trade.status === "PLANNED"
                ? "Confirmar compra y activar trade"
                : "Adjuntar / actualizar captura de compra"}
            </h3>
            <p className="mt-0.5 font-mono text-xs text-muted">
              {trade.symbol} {strikeLabel} · Mid planeado ${trade.entry_limit_mid.toFixed(2)} ·{" "}
              {trade.dte_at_decision} DTE
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar modal"
            className="rounded-lg p-1.5 text-muted hover:text-ink"
          >
            <X size={16} />
          </button>
        </div>

        {/* Step 1: Upload / Paste Purchase Screenshot */}
        {step === "upload" && (
          <div className="space-y-3">
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const file = e.dataTransfer.files?.[0];
                if (file) void processFile(file);
              }}
              className="rounded-2xl border-2 border-dashed border-line bg-surface-soft/45 p-6 text-center space-y-3 hover:border-primary/60 transition"
            >
              {scanning ? (
                <div className="py-4 space-y-2">
                  <Loader2 size={28} className="mx-auto animate-spin text-primary-bright" />
                  <p className="text-xs font-semibold text-ink">
                    Leyendo orden ejecutada en IBKR con Gemini Vision…
                  </p>
                  <p className="text-[11px] text-subtle">
                    Extrayendo precio promedio de compra, contratos, comisión y reconciliando contra tu ticket.
                  </p>
                </div>
              ) : (
                <>
                  <ClipboardPaste size={26} className="mx-auto text-primary-bright" />
                  <div className="space-y-1">
                    <p className="text-xs sm:text-sm font-semibold text-ink">
                      Pega tu captura de compra (Ctrl+V) o súbela aquí
                    </p>
                    <p className="text-[11px] text-subtle max-w-md mx-auto">
                      Funciona con confirmación de orden de IBKR Desktop, fila de Trade Log,
                      Portafolio o IBKR Mobile (PNG, JPG o WEBP, máx. 5 MB).
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="btn-primary !py-2 !px-3.5 text-xs font-semibold"
                    >
                      <Upload size={13} />
                      Seleccionar captura
                    </button>
                    <button
                      type="button"
                      onClick={() => setStep("confirm")}
                      className="btn-secondary !py-2 !px-3.5 text-xs font-semibold"
                    >
                      Confirmar manualmente sin captura
                    </button>
                  </div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void processFile(f);
                    }}
                  />
                </>
              )}
            </div>

            {scanError && (
              <div className="rounded-xl border border-danger-line bg-danger-soft px-3 py-2 text-xs text-danger-text flex items-start gap-2">
                <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                <span>{scanError}</span>
              </div>
            )}
          </div>
        )}

        {/* Step 2: Plan vs Real Execution Reconciliation & Confirm */}
        {step === "confirm" && (
          <div className="space-y-3.5">
            {ocrResult && (
              <div className="rounded-xl border border-line bg-surface-raised p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-ink">
                    <Sparkles size={13} className="text-primary-bright" />
                    OCR completado ({ocrResult.visionMeta.modelUsed})
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setOcrResult(null);
                      setStep("upload");
                    }}
                    className="text-[11px] underline text-subtle hover:text-ink"
                  >
                    Subir otra captura
                  </button>
                </div>

                {previewUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={previewUrl}
                    alt="Captura de compra IBKR"
                    className="w-full max-h-40 object-contain rounded-lg border border-line bg-sunken"
                  />
                )}

                {ocrResult.reconciliation.warnings.length > 0 && (
                  <div className="space-y-1.5">
                    {ocrResult.reconciliation.warnings.map((w) => (
                      <div
                        key={w.code}
                        className={`rounded-lg border px-2.5 py-2 text-xs flex items-start gap-2 ${
                          w.severity === "RED"
                            ? "border-danger-line bg-danger-soft text-danger-text"
                            : "border-warning-line bg-warning-soft text-warning"
                        }`}
                      >
                        <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                        <div>
                          <p className="font-semibold">{w.title}</p>
                          <p className="text-[11px] opacity-90">{w.detail}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Editable Verified Fill Form */}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-ink">Precio real pagado ($) *</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={fillPriceInput}
                  onChange={(e) => setFillPriceInput(e.target.value)}
                  className="input-field !py-1.5 text-xs font-mono"
                />
                {liveSlippagePct !== null && (
                  <span
                    className={`block text-[11px] font-mono ${
                      liveSlippagePct > 3
                        ? "text-warning"
                        : liveSlippagePct <= 0
                          ? "text-success"
                          : "text-subtle"
                    }`}
                  >
                    vs Mid: {liveSlippagePerShare! >= 0 ? "+" : ""}$
                    {liveSlippagePerShare!.toFixed(2)} ({liveSlippagePct >= 0 ? "+" : ""}
                    {liveSlippagePct.toFixed(1)}%)
                  </span>
                )}
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-ink">Contratos comprados *</span>
                <input
                  type="number"
                  min={1}
                  value={contractsInput}
                  onChange={(e) => setContractsInput(e.target.value)}
                  className="input-field !py-1.5 text-xs font-mono"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-ink">Comisión IBKR (USD)</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={commissionInput}
                  onChange={(e) => setCommissionInput(e.target.value)}
                  placeholder="Ej. 1.32"
                  className="input-field !py-1.5 text-xs font-mono"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-ink">
                  Stop técnico en {trade.symbol} *
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={invalidationInput}
                  onChange={(e) => setInvalidationInput(e.target.value)}
                  placeholder={
                    trade.direction === "BULLISH"
                      ? `Debajo de $${trade.underlying_price_at_entry.toFixed(2)}`
                      : `Encima de $${trade.underlying_price_at_entry.toFixed(2)}`
                  }
                  className="input-field !py-1.5 text-xs font-mono"
                />
                {invalidationWrongSide && (
                  <span className="text-[11px] text-danger-text flex items-center gap-1">
                    <ShieldAlert size={11} />
                    {trade.direction === "BULLISH"
                      ? `Debe ser menor a $${trade.underlying_price_at_entry.toFixed(2)}`
                      : `Debe ser mayor a $${trade.underlying_price_at_entry.toFixed(2)}`}
                  </span>
                )}
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-ink">Nota de ejecución (opc.)</span>
                <input
                  type="text"
                  value={notesInput}
                  onChange={(e) => setNotesInput(e.target.value)}
                  placeholder="Ej. Entró en retroceso limpio al VWAP"
                  className="input-field !py-1.5 text-xs"
                />
              </label>
            </div>

            {/* Recalculated Targets Strip */}
            {liveTarget45 !== null && (
              <div className="rounded-xl border border-success-line bg-success-soft px-3 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
                <span className="text-ink">
                  Nuevo Profit Taker (+45%) sobre fill real:{" "}
                  <strong className="font-mono text-success">
                    ${liveTarget45.toFixed(2)}
                  </strong>
                </span>
                <span className="text-[11px] text-subtle">
                  {trade.status === "PLANNED"
                    ? "Se activarán 3 alertas automáticas (Anti-Theta, Parcial +45%, Zona Roja)."
                    : "Se actualizarán tus objetivos y quedará guardada la captura."}
                </span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1 border-t border-line">
              <button
                type="button"
                onClick={onClose}
                className="btn-secondary !py-2 !px-3.5 text-xs"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={!canConfirm}
                onClick={() => void handleConfirm()}
                className="btn-primary !py-2 !px-4 text-xs font-semibold"
              >
                <CheckCircle2 size={14} />
                {trade.status === "PLANNED"
                  ? "Confirmar compra y activar trade"
                  : "Guardar captura y actualizar fill"}
              </button>
            </div>
          </div>
        )}
      </div>
    </dialog>
  );
}
