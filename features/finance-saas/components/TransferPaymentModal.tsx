"use client";

import { useEffect, useRef, useState } from "react";
import {
  Camera,
  Check,
  ClipboardCheck,
  Copy,
  Landmark,
  Loader2,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { compressImageForVision } from "@/features/ai-agent/utils/image-compressor";
import { FinanceModalFrame } from "@/features/finance/components/FinanceModalFrame";
import type {
  AiQuotaUsageSnapshot,
  FinancePaymentProof,
  SaasBankTransferDetails,
  SubscriptionAccessEvaluation,
} from "../types";

export function TransferPaymentModal({
  bankDetails,
  access,
  quota,
  onClose,
  onSubmitted,
}: {
  bankDetails: SaasBankTransferDetails;
  access: SubscriptionAccessEvaluation | null;
  quota: AiQuotaUsageSnapshot | null;
  onClose: () => void;
  onSubmitted: () => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [bankName, setBankName] = useState(bankDetails.bankName || "");
  const [amountGtq, setAmountGtq] = useState(
    String(bankDetails.founderPriceGtq || 49)
  );
  const [referenceNumber, setReferenceNumber] = useState("");
  const [transferDate, setTransferDate] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [copiedAccount, setCopiedAccount] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [history, setHistory] = useState<FinancePaymentProof[]>([]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/saas/payment-proofs", { cache: "no-store" });
        if (!res.ok) return;
        const body = (await res.json()) as { proofs?: FinancePaymentProof[] };
        if (!cancelled && Array.isArray(body.proofs)) {
          setHistory(body.proofs);
        }
      } catch {
        // Ignore history fetch errors
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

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

  const handleFileChange = async (file: File | null) => {
    if (!file) return;
    setError(null);
    try {
      const compressed = await compressImageForVision(file);
      setImageDataUrl(compressed.dataUrl);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudo preparar la imagen del comprobante."
      );
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!imageDataUrl && !referenceNumber.trim()) {
      setError("Sube la captura de tu transferencia o ingresa el número de boleta.");
      return;
    }

    setSubmitting(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const parsedAmt = Number(amountGtq);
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
        proof?: FinancePaymentProof;
        extracted?: {
          bankName?: string;
          amountGtq?: number | null;
          transferDate?: string | null;
          referenceNumber?: string;
        };
      } | null;

      if (!res.ok) {
        if (body?.extracted) {
          if (body.extracted.bankName) setBankName(body.extracted.bankName);
          if (body.extracted.amountGtq) setAmountGtq(String(body.extracted.amountGtq));
          if (body.extracted.transferDate) setTransferDate(body.extracted.transferDate);
          if (body.extracted.referenceNumber)
            setReferenceNumber(body.extracted.referenceNumber);
        }
        throw new Error(body?.error || "No se pudo validar el comprobante.");
      }

      if (body?.proof) {
        setHistory((prev) => [body.proof!, ...prev]);
      }
      setImageDataUrl(null);
      setReferenceNumber("");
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

  return (
    <FinanceModalFrame
      title="Activar Colibrí Finanzas por transferencia"
      subtitle={`Plan Fundador Q${bankDetails.founderPriceGtq}/mes · Sin comisión de tarjeta · Pase inmediato de 48h al subir tu boleta.`}
      onClose={onClose}
      stickyLayout
    >
      <div className="space-y-4">
        {/* Current plan & monthly quota */}
        {access && quota && (
          <div className="rounded-xl border border-line bg-surface-soft/50 p-3 space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-ink">
                Estado actual:{" "}
                <strong className="text-primary-bright">
                  {access.effectiveTier === "paid"
                    ? `Activo (${access.daysRemaining}d restantes)`
                    : access.effectiveTier === "provisional"
                      ? `En verificación (${access.hoursRemaining}h de pase provisional)`
                      : access.effectiveTier === "trial"
                        ? `Prueba gratis (${access.daysRemaining}d restantes)`
                        : "Vencido (solo modo manual)"}
                </strong>
              </span>
              <span className="text-[11px] text-subtle tabular-nums">
                Reinicio: {quota.resetsAt.slice(0, 10)}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 tabular-nums">
              <div className="rounded-lg border border-line bg-surface-raised px-2 py-1.5">
                <p className="text-[10px] text-subtle">Colibrí Chat</p>
                <p className="font-semibold text-ink">
                  {quota.chatUsed}/{quota.chatLimit}
                </p>
              </div>
              <div className="rounded-lg border border-line bg-surface-raised px-2 py-1.5">
                <p className="text-[10px] text-subtle">OCR Bancario</p>
                <p className="font-semibold text-ink">
                  {quota.ocrUsed}/{quota.ocrLimit}
                </p>
              </div>
              <div className="rounded-lg border border-line bg-surface-raised px-2 py-1.5">
                <p className="text-[10px] text-subtle">Coach IA</p>
                <p className="font-semibold text-ink">
                  {quota.coachUsed}/{quota.coachLimit}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Bank transfer instructions */}
        <div className="rounded-xl border border-primary/35 bg-primary/8 p-3.5 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-ink">
            <Landmark size={15} className="text-primary-bright shrink-0" aria-hidden="true" />
            <span>Datos para transferencia local (Guatemala · 0% comisión)</span>
          </div>
          {bankDetails.isConfigured ? (
            <div className="space-y-1 text-xs">
              <p className="text-muted">
                Banco: <strong className="text-ink">{bankDetails.bankName}</strong> (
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
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-primary/45 bg-surface-raised px-2.5 py-1 text-xs font-semibold text-primary-bright hover:bg-primary hover:text-on-primary transition cursor-pointer"
                >
                  {copiedAccount ? (
                    <ClipboardCheck size={13} aria-hidden="true" />
                  ) : (
                    <Copy size={13} aria-hidden="true" />
                  )}
                  {copiedAccount ? "Copiada" : "Copiar cuenta"}
                </button>
              </div>
              <p className="text-[11px] text-subtle pt-1">
                Monto sugerido: <strong className="text-ink">Q{bankDetails.founderPriceGtq}.00</strong>{" "}
                (mensual fundador).
              </p>
            </div>
          ) : (
            <p className="text-xs text-muted">
              Solicita el número de cuenta por WhatsApp al administrador y luego sube aquí tu captura
              de transferencia para recibir tu pase inmediato de 48h.
            </p>
          )}
        </div>

        {/* Receipt upload + OCR form */}
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => void handleFileChange(e.target.files?.[0] ?? null)}
          />

          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-muted">
              Captura del comprobante (el OCR lee banco, monto y boleta)
            </span>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="w-full min-h-12 rounded-xl border border-dashed border-primary/45 bg-surface-soft/50 px-3 py-3 text-xs font-semibold text-primary-bright hover:bg-primary/10 transition flex items-center justify-center gap-2 cursor-pointer"
            >
              {imageDataUrl ? (
                <>
                  <Check size={15} className="text-success" aria-hidden="true" />
                  <span>Captura cargada · Toca para cambiar imagen</span>
                </>
              ) : (
                <>
                  <Upload size={15} aria-hidden="true" />
                  <span>Subir captura de transferencia (PNG, JPG o WEBP)</span>
                </>
              )}
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="text-xs text-muted">Monto (Q) · opcional si subes captura</span>
              <input
                type="number"
                name="transfer-amount"
                autoComplete="off"
                inputMode="decimal"
                step="0.01"
                min="1"
                value={amountGtq}
                onChange={(e) => setAmountGtq(e.target.value)}
                placeholder="49.00…"
                className="input-field text-xs tabular-nums"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs text-muted">No. de boleta / referencia (opcional)</span>
              <input
                type="text"
                name="transfer-reference"
                autoComplete="off"
                value={referenceNumber}
                onChange={(e) => setReferenceNumber(e.target.value)}
                placeholder="El OCR lo llena automáticamente…"
                className="input-field text-xs font-mono"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="text-xs text-muted">Banco emisor (opcional)</span>
              <input
                type="text"
                name="transfer-bank"
                autoComplete="off"
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                placeholder="Ej. Banco Industrial, Banrural…"
                className="input-field text-xs"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs text-muted">Fecha de transferencia (opcional)</span>
              <input
                type="date"
                name="transfer-date"
                value={transferDate}
                onChange={(e) => setTransferDate(e.target.value)}
                className="input-field text-xs font-mono"
              />
            </label>
          </div>

          {error && (
            <div className="rounded-xl border border-danger-line bg-danger-soft px-3 py-2 text-xs text-danger-text">
              {error}
            </div>
          )}

          {successMsg && (
            <div className="rounded-xl border border-success-line bg-success-soft px-3 py-2 text-xs text-success flex items-start gap-2">
              <ShieldCheck size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>{successMsg}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || (!imageDataUrl && !referenceNumber.trim())}
            className="btn-primary w-full min-h-11 text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {submitting ? (
              <>
                <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                <span>Validando comprobante con OCR…</span>
              </>
            ) : (
              <>
                <Camera size={14} aria-hidden="true" />
                <span>Enviar comprobante y activar pase 48h</span>
              </>
            )}
          </button>
        </form>

        {/* Customer proof history */}
        {history.length > 0 && (
          <div className="space-y-2 border-t border-line pt-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-subtle">
              Tus comprobantes enviados
            </p>
            <ul className="space-y-1.5">
              {history.slice(0, 5).map((p) => (
                <li
                  key={p.id}
                  className="rounded-xl border border-line bg-surface-soft/45 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-ink truncate">
                      {p.bank_name} · Boleta #{p.reference_number}
                    </p>
                    <p className="text-[11px] text-subtle tabular-nums">
                      Q{p.amount_gtq.toFixed(2)} · {p.created_at.slice(0, 10)}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                      p.status === "approved"
                        ? "border-success-line bg-success-soft text-success"
                        : p.status === "rejected"
                          ? "border-danger-line bg-danger-soft text-danger-text"
                          : "border-warning-line bg-warning-soft text-warning"
                    }`}
                  >
                    {p.status === "approved"
                      ? "Confirmado"
                      : p.status === "rejected"
                        ? "Rechazado"
                        : "En revisión"}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </FinanceModalFrame>
  );
}
