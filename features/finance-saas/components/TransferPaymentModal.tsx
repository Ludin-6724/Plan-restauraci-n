"use client";

import { useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  ArrowLeft,
  Camera,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Copy,
  CreditCard,
  Landmark,
  Loader2,
  MessageCircle,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
import {
  isLiveCameraSupported,
  MAX_TRANSFER_PROOF_COMPRESSED_BYTES,
  shouldPreferNativeCameraInput,
  validateCompressedImageBytes,
  validateRawImageFile,
} from "@/components/media/camera-capture-utils";
import { compressImageForVision } from "@/features/ai-agent/utils/image-compressor";
import { FinanceModalFrame } from "@/features/finance/components/FinanceModalFrame";

const CameraCaptureModal = dynamic(
  () =>
    import("@/components/media/CameraCaptureModal").then(
      (m) => m.CameraCaptureModal
    ),
  { ssr: false }
);
import { getColibriSupportLinks } from "../navigation";
import {
  DEFAULT_FOUNDER_PRICE_GTQ,
  type AiQuotaUsageSnapshot,
  type SaasBankTransferDetails,
  type SubscriptionAccessEvaluation,
} from "../types";

export function TransferPaymentModal({
  bankDetails,
  access,
  onClose,
  onBackToPlan,
  onSubmitted,
}: {
  bankDetails: SaasBankTransferDetails;
  access: SubscriptionAccessEvaluation | null;
  quota: AiQuotaUsageSnapshot | null;
  onClose: () => void;
  onBackToPlan?: () => void;
  onSubmitted: () => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [cameraModalOpen, setCameraModalOpen] = useState(false);
  const [compressing, setCompressing] = useState(false);
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [bankName, setBankName] = useState("");
  const [amountGtq, setAmountGtq] = useState(
    String(bankDetails.founderPriceGtq || DEFAULT_FOUNDER_PRICE_GTQ)
  );
  const [referenceNumber, setReferenceNumber] = useState("");
  const [transferDate, setTransferDate] = useState("");
  const [notes, setNotes] = useState("");
  const [manualOpen, setManualOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [copiedAccount, setCopiedAccount] = useState(false);
  const [startingCard, setStartingCard] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const cardEnabled = Boolean(bankDetails.cardCheckoutEnabled);
  const cardPriceGtq =
    bankDetails.cardPriceGtq ||
    bankDetails.founderPriceGtq ||
    DEFAULT_FOUNDER_PRICE_GTQ;

  const handleCardCheckout = async () => {
    setStartingCard(true);
    setError(null);
    try {
      const res = await fetch("/api/saas/checkout/recurrente", { method: "POST" });
      const body = (await res.json().catch(() => null)) as {
        checkoutUrl?: string;
        error?: string;
      } | null;
      if (!res.ok || !body?.checkoutUrl) {
        throw new Error(
          body?.error || "No se pudo abrir el pago automático con tarjeta."
        );
      }
      window.location.href = body.checkoutUrl;
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Error iniciando pago con tarjeta."
      );
      setStartingCard(false);
    }
  };

  const support = getColibriSupportLinks(
    `Hola, quiero activar mi Plan Fundador (Q${bankDetails.founderPriceGtq}/mes) en Colibrí Finanzas por transferencia bancaria.`
  );

  const handleCopyAccount = async () => {
    if (!bankDetails.accountNumber) return;
    try {
      await navigator.clipboard.writeText(bankDetails.accountNumber);
      setCopiedAccount(true);
      setTimeout(() => setCopiedAccount(false), 2200);
    } catch {
      setCopiedAccount(false);
    }
  };

  const openCamera = () => {
    if (compressing || submitting) return;
    if (shouldPreferNativeCameraInput() || !isLiveCameraSupported()) {
      cameraRef.current?.click();
      return;
    }
    setCameraModalOpen(true);
  };

  const handleFileChange = async (file: File | null) => {
    if (!file) return;
    setError(null);
    const rawErr = validateRawImageFile(file);
    if (rawErr) {
      setError(rawErr);
      return;
    }
    setCompressing(true);
    try {
      const compressed = await compressImageForVision(file, {
        maxDimension: 1600,
        quality: 0.85,
        skipIfBelowBytes: 220 * 1024,
        maxSkipDimension: 2048,
      });
      const postErr = validateCompressedImageBytes(
        compressed.compressedBytes,
        MAX_TRANSFER_PROOF_COMPRESSED_BYTES
      );
      if (postErr) {
        setError(postErr);
        return;
      }
      setImageDataUrl(compressed.dataUrl);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudo preparar la imagen del comprobante."
      );
    } finally {
      setCompressing(false);
    }
  };

  const canSubmit = Boolean(imageDataUrl || referenceNumber.trim());

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) {
      setError("Sube la captura de tu transferencia o ingresa el número de boleta.");
      return;
    }

    const parsedAmt = Number(amountGtq);
    if (manualOpen && amountGtq.trim() !== "" && (!Number.isFinite(parsedAmt) || parsedAmt <= 0)) {
      setError("Ingresa un monto válido mayor a Q0.00.");
      return;
    }

    setSubmitting(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await fetch("/api/saas/payment-proofs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageDataUrl,
          bankName: bankName.trim(),
          amountGtq:
            Number.isFinite(parsedAmt) && parsedAmt > 0 ? parsedAmt : null,
          transferDate: transferDate.trim() || null,
          referenceNumber: referenceNumber.trim(),
          notes: notes.trim(),
        }),
      });
      const body = (await res.json().catch(() => null)) as {
        error?: string;
        message?: string;
        extracted?: {
          bankName?: string;
          amountGtq?: number | null;
          transferDate?: string | null;
          referenceNumber?: string;
        };
      } | null;

      if (!res.ok) {
        if (body?.extracted) {
          setManualOpen(true);
          if (body.extracted.bankName) setBankName(body.extracted.bankName);
          if (body.extracted.amountGtq) setAmountGtq(String(body.extracted.amountGtq));
          if (body.extracted.transferDate) setTransferDate(body.extracted.transferDate);
          if (body.extracted.referenceNumber)
            setReferenceNumber(body.extracted.referenceNumber);
        }
        throw new Error(body?.error || "No se pudo validar el comprobante.");
      }

      setImageDataUrl(null);
      setReferenceNumber("");
      setBankName("");
      setNotes("");
      setSuccessMsg(
        body?.message ||
          "Comprobante recibido. Activamos tu pase provisional de 48 horas mientras confirmamos el depósito."
      );
      onSubmitted();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error enviando comprobante.");
    } finally {
      setSubmitting(false);
    }
  };

  const formId = "colibri-transfer-proof-form";

  return (
    <FinanceModalFrame
      title={
        access?.effectiveTier === "paid"
          ? "Renovar Plan Fundador por transferencia"
          : "Activar Plan Fundador por transferencia"
      }
      subtitle={`Q${bankDetails.founderPriceGtq}/mes · 0% comisión de tarjeta · Pase inmediato de 48h al subir tu boleta.`}
      onClose={onClose}
      stickyLayout
      footer={
        successMsg ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            {onBackToPlan && (
              <button
                type="button"
                onClick={onBackToPlan}
                className="btn-secondary min-h-11 px-4 text-xs font-semibold cursor-pointer"
              >
                Ver mi plan
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="btn-primary flex-1 sm:flex-none min-h-11 px-5 text-xs font-semibold cursor-pointer"
            >
              Volver a mis finanzas
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            {!canSubmit && (
              <p className="text-[11px] text-subtle text-center">
                Sube tu captura arriba o abre los datos manuales para ingresar el número de boleta.
              </p>
            )}
            <button
              type="submit"
              form={formId}
              disabled={submitting || !canSubmit}
              className="btn-primary w-full min-h-12 text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                  <span>Validando comprobante con OCR…</span>
                </>
              ) : (
                <>
                  <Camera size={15} aria-hidden="true" />
                  <span>Enviar comprobante y activar pase 48h</span>
                </>
              )}
            </button>
          </div>
        )
      }
    >
      {successMsg ? (
        <div
          role="status"
          aria-live="polite"
          className="rounded-2xl border border-success-line bg-success-soft p-5 space-y-3 text-center"
        >
          <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full border border-success-line bg-canvas text-success">
            <ShieldCheck size={24} aria-hidden="true" />
          </span>
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-ink">
              ¡Comprobante recibido!
            </h3>
            <p className="text-xs text-muted leading-relaxed max-w-md mx-auto">
              {successMsg}
            </p>
          </div>
        </div>
      ) : (
      <div className="space-y-4">
        {onBackToPlan && (
          <button
            type="button"
            onClick={onBackToPlan}
            className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 text-xs font-medium text-muted hover:text-ink transition cursor-pointer"
          >
            <ArrowLeft size={14} aria-hidden="true" />
            <span>Volver a Mi Plan y Cuotas</span>
          </button>
        )}

        {/* Optional automatic card checkout shortcut (Recurrente) when configured */}
        {cardEnabled && (
          <section className="rounded-2xl border border-line-strong bg-surface-soft/70 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 space-y-0.5">
              <p className="text-xs font-semibold text-ink flex items-center gap-1.5">
                <CreditCard size={14} className="text-primary-bright shrink-0" aria-hidden="true" />
                <span>¿Prefieres cobro automático mensual con tarjeta?</span>
              </p>
              <p className="text-[11px] text-muted leading-relaxed">
                Visa o Mastercard · Q{cardPriceGtq}/mes · Activación instantánea sin enviar boletas cada mes.
              </p>
            </div>
            <button
              type="button"
              disabled={startingCard}
              onClick={() => void handleCardCheckout()}
              className="btn-primary min-h-10 px-4 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 shrink-0"
            >
              {startingCard ? (
                <Loader2 size={14} className="animate-spin" aria-hidden="true" />
              ) : (
                <CreditCard size={14} aria-hidden="true" />
              )}
              <span>{startingCard ? "Abriendo…" : "Pagar con tarjeta"}</span>
            </button>
          </section>
        )}

        {/* Step 1: Bank transfer instructions */}
        <section className="rounded-2xl border border-primary/35 bg-primary/8 p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-ink">
            <Landmark size={15} className="text-primary-bright shrink-0" aria-hidden="true" />
            <span>1. Transfiere Q{bankDetails.founderPriceGtq}.00 (Guatemala · 0% comisión)</span>
          </div>

          {bankDetails.isConfigured ? (
            <div className="space-y-1.5 text-xs">
              <p className="text-muted">
                Banco destino: <strong className="text-ink">{bankDetails.bankName}</strong> (
                {bankDetails.accountType})
              </p>
              <p className="text-muted">
                Titular: <strong className="text-ink">{bankDetails.accountHolder}</strong>
              </p>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="font-mono text-sm font-bold text-ink">
                  {bankDetails.accountNumber}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopyAccount()}
                  className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-xl border border-primary/45 bg-surface-raised px-3 text-xs font-semibold text-primary-bright hover:bg-primary hover:text-on-primary transition cursor-pointer"
                >
                  {copiedAccount ? (
                    <ClipboardCheck size={14} aria-hidden="true" />
                  ) : (
                    <Copy size={14} aria-hidden="true" />
                  )}
                  {copiedAccount ? "Cuenta copiada" : "Copiar cuenta"}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5 text-xs text-muted">
              <p className="leading-relaxed">
                {support.hasAny
                  ? "Los datos de cuenta bancaria aún se están configurando. Escríbenos para recibir el número de cuenta al instante y luego sube aquí tu captura para activar tu pase de 48h."
                  : "Los datos de cuenta bancaria aún se están configurando en este entorno. Mientras tanto, tus cuentas y el registro manual siguen activos sin límite; en cuanto tengas el número de boleta podrás subir tu captura aquí."}
              </p>
              {support.hasAny && (
                <div className="flex flex-wrap items-center gap-2">
                  {support.whatsappUrl && (
                    <a
                      href={support.whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-primary min-h-11 px-4 text-xs inline-flex items-center gap-1.5"
                    >
                      <MessageCircle size={14} aria-hidden="true" />
                      Solicitar cuenta por WhatsApp
                    </a>
                  )}
                  {support.emailUrl && (
                    <a
                      href={support.emailUrl}
                      className="btn-secondary min-h-11 px-4 text-xs inline-flex items-center gap-1.5"
                    >
                      Solicitar por correo
                    </a>
                  )}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Step 2: Receipt upload + preview + collapsible manual override */}
        <form id={formId} onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              void handleFileChange(e.target.files?.[0] ?? null);
              e.target.value = "";
            }}
          />
          <input
            ref={cameraRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              void handleFileChange(e.target.files?.[0] ?? null);
              e.target.value = "";
            }}
          />

          <div className="space-y-2">
            <span className="block text-xs font-semibold text-ink">
              2. Sube o fotografía tu boleta (lectura automática OCR)
            </span>

            {imageDataUrl ? (
              <div className="rounded-2xl border border-primary/40 bg-surface-soft/50 p-3 flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={imageDataUrl}
                  alt="Vista previa del comprobante de transferencia"
                  className="h-20 w-20 shrink-0 rounded-xl border border-line object-cover bg-surface-raised"
                />
                <div className="min-w-0 flex-1 space-y-2">
                  <p className="text-xs font-semibold text-ink">
                    Comprobante listo para validar
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={compressing}
                      onClick={() => fileRef.current?.click()}
                      className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-xl border border-line bg-surface-raised px-3 text-xs font-medium text-ink hover:border-primary/50 transition cursor-pointer disabled:opacity-50"
                    >
                      <Upload size={13} aria-hidden="true" />
                      Cambiar
                    </button>
                    <button
                      type="button"
                      disabled={compressing}
                      onClick={openCamera}
                      className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-xl border border-line bg-surface-raised px-3 text-xs font-medium text-ink hover:border-primary/50 transition cursor-pointer disabled:opacity-50"
                    >
                      <Camera size={13} aria-hidden="true" />
                      Nueva foto
                    </button>
                    <button
                      type="button"
                      onClick={() => setImageDataUrl(null)}
                      className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-xl border border-danger-line bg-danger-soft px-3 text-xs font-medium text-danger-text hover:opacity-90 transition cursor-pointer"
                    >
                      <Trash2 size={13} aria-hidden="true" />
                      Quitar
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={compressing}
                  onClick={() => fileRef.current?.click()}
                  className="w-full min-h-14 rounded-2xl border border-dashed border-primary/45 bg-surface-soft/50 px-4 py-3 text-xs font-semibold text-primary-bright hover:bg-primary/10 transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {compressing ? (
                    <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                  ) : (
                    <Upload size={16} aria-hidden="true" />
                  )}
                  <span>{compressing ? "Optimizando…" : "Subir captura"}</span>
                </button>
                <button
                  type="button"
                  disabled={compressing}
                  onClick={openCamera}
                  className="w-full min-h-14 rounded-2xl border border-primary/45 bg-primary/10 px-4 py-3 text-xs font-semibold text-primary-bright hover:bg-primary/18 transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Camera size={16} aria-hidden="true" />
                  <span>Tomar foto de boleta</span>
                </button>
              </div>
            )}
          </div>

          {/* Collapsible manual entry / correction & note */}
          <div className="rounded-xl border border-line bg-surface-soft/35 overflow-hidden">
            <button
              type="button"
              aria-expanded={manualOpen}
              onClick={() => setManualOpen((v) => !v)}
              className="w-full min-h-11 px-3.5 py-2 flex items-center justify-between gap-2 text-xs font-medium text-muted hover:text-ink transition cursor-pointer"
            >
              <span>Ingresar datos manualmente o agregar una nota (opcional)</span>
              {manualOpen ? (
                <ChevronUp size={15} aria-hidden="true" />
              ) : (
                <ChevronDown size={15} aria-hidden="true" />
              )}
            </button>

            {manualOpen && (
              <div className="border-t border-line px-3.5 py-3 space-y-2.5">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <label className="space-y-1">
                    <span className="text-xs text-muted">No. de boleta / autorización</span>
                    <input
                      type="text"
                      name="transfer-reference"
                      autoComplete="off"
                      value={referenceNumber}
                      onChange={(e) => setReferenceNumber(e.target.value)}
                      placeholder="Ej. 8493021…"
                      className="input-field text-xs font-mono"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-xs text-muted">Monto transferido (Q)</span>
                    <input
                      type="number"
                      name="transfer-amount"
                      autoComplete="off"
                      inputMode="decimal"
                      step="0.01"
                      min="1"
                      value={amountGtq}
                      onChange={(e) => setAmountGtq(e.target.value)}
                      placeholder={`${DEFAULT_FOUNDER_PRICE_GTQ}.00…`}
                      className="input-field text-xs tabular-nums"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <label className="space-y-1">
                    <span className="text-xs text-muted">Tu banco emisor</span>
                    <input
                      type="text"
                      name="transfer-bank"
                      autoComplete="off"
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      placeholder="Ej. Banco Industrial, Banrural, BAC…"
                      className="input-field text-xs"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-xs text-muted">Fecha de transferencia</span>
                    <input
                      type="date"
                      name="transfer-date"
                      value={transferDate}
                      onChange={(e) => setTransferDate(e.target.value)}
                      className="input-field text-xs font-mono"
                    />
                  </label>
                </div>

                <label className="block space-y-1">
                  <span className="text-xs text-muted">
                    Nota para verificación (ej. si pagaste desde la cuenta de otra persona)
                  </span>
                  <input
                    type="text"
                    name="transfer-notes"
                    autoComplete="off"
                    maxLength={280}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Ej. Transferido desde cuenta de María López…"
                    className="input-field text-xs"
                  />
                </label>
              </div>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-danger-line bg-danger-soft px-3.5 py-2.5 text-xs text-danger-text"
            >
              {error}
            </div>
          )}

          <p className="text-[11px] text-subtle text-center">
            Al activar tu suscripción aceptas nuestros{" "}
            <Link
              href="/terminos"
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-ink"
            >
              Términos de Servicio y Política de Privacidad
            </Link>
            .
          </p>
        </form>
      </div>
      )}

      {cameraModalOpen && (
        <CameraCaptureModal
          isOpen={cameraModalOpen}
          onClose={() => setCameraModalOpen(false)}
          onCapture={(file) => void handleFileChange(file)}
          onFallbackToGallery={() => {
            window.requestAnimationFrame(() => fileRef.current?.click());
          }}
          title="Fotografiar boleta de transferencia"
          subtitle="Asegúrate de que el monto, fecha y número de autorización se lean con claridad."
        />
      )}
    </FinanceModalFrame>
  );
}
