"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ExternalLink,
  Eye,
  X,
} from "lucide-react";
import {
  formatAccountDisplayName,
  formatMoney,
  type FinanceAccountWithCycle,
} from "@/features/finance/types";
import { formatShortDateEs } from "../navigation";
import {
  DEFAULT_FOUNDER_PRICE_GTQ,
  type FinancePaymentProofWithCustomer,
} from "../types";

interface SaasProofsTabProps {
  pendingProofs: FinancePaymentProofWithCustomer[];
  resolvedProofs: FinancePaymentProofWithCustomer[];
  liquidAccounts: FinanceAccountWithCycle[];
  targetAccountId: string;
  onTargetAccountChange: (accountId: string) => void;
  busyId: string | null;
  onInspectProof: (proof: FinancePaymentProofWithCustomer) => void;
  onReviewProof: (
    proof: FinancePaymentProofWithCustomer,
    decision: "approve" | "reject",
    rejectNote: string
  ) => Promise<void> | void;
  onSaveInvoice: (params: {
    source: "transfer";
    recordId: string;
    taxInvoiceUrl: string;
  }) => Promise<void> | void;
}

export function SaasProofsTab({
  pendingProofs,
  resolvedProofs,
  liquidAccounts,
  targetAccountId,
  onTargetAccountChange,
  busyId,
  onInspectProof,
  onReviewProof,
  onSaveInvoice,
}: SaasProofsTabProps) {
  const [showPastProofs, setShowPastProofs] = useState(false);
  const [rejectNotes, setRejectNotes] = useState<Record<string, string>>({});
  const [editingInvoiceKey, setEditingInvoiceKey] = useState<string | null>(null);
  const [invoiceDraft, setInvoiceDraft] = useState("");

  return (
    <div className="space-y-3.5">
      {liquidAccounts.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-soft/50 px-3 py-2 text-xs">
          <span className="text-muted">
            Cuenta destino al aprobar transferencias bancarias:
          </span>
          <select
            aria-label="Cuenta destino para boletas aprobadas"
            value={targetAccountId}
            onChange={(e) => onTargetAccountChange(e.target.value)}
            className="input-field !w-auto min-h-8 !py-1 text-xs"
          >
            {liquidAccounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {formatAccountDisplayName(acc)} ({acc.currency})
              </option>
            ))}
          </select>
        </div>
      )}

      {pendingProofs.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line bg-surface-soft/35 px-4 py-7 text-center space-y-1.5">
          <p className="text-sm font-semibold text-ink">
            Sin boletas de transferencia pendientes
          </p>
          <p className="text-xs text-muted max-w-md mx-auto leading-relaxed">
            Cuando un cliente suba su comprobante bancario desde «Mi Plan», aparecerá
            aquí con foto para aprobarlo en 1 clic y recibirás alerta por correo y Push.
          </p>
        </div>
      ) : (
        <ul className="space-y-2.5">
          {pendingProofs.map((proof) => {
            const busy = busyId === proof.id;
            return (
              <li
                key={proof.id}
                className="rounded-xl border border-warning-line/70 bg-warning-soft/20 p-3 space-y-2.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    {proof.signed_receipt_url ? (
                      <button
                        type="button"
                        onClick={() => onInspectProof(proof)}
                        aria-label={`Ampliar captura de boleta ${proof.reference_number}`}
                        className="group relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-line bg-surface-raised cursor-pointer"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={proof.signed_receipt_url}
                          alt={`Comprobante ${proof.reference_number}`}
                          className="h-full w-full object-cover group-hover:scale-105 transition"
                        />
                        <span className="absolute inset-x-0 bottom-0 bg-canvas/85 py-0.5 text-[9px] font-semibold text-ink text-center">
                          Ver foto
                        </span>
                      </button>
                    ) : (
                      <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-dashed border-line bg-surface-soft text-[10px] text-subtle text-center px-1">
                        Sin foto
                      </div>
                    )}

                    <div className="min-w-0 space-y-0.5">
                      <p className="text-sm font-semibold text-ink truncate">
                        {proof.customer_name}{" "}
                        <span className="text-xs font-normal text-muted">
                          ({proof.customer_email})
                        </span>
                      </p>
                      <p className="text-xs text-muted">
                        {proof.bank_name} · Boleta{" "}
                        <strong className="font-mono text-ink">
                          #{proof.reference_number}
                        </strong>
                        {proof.transfer_date ? ` · ${proof.transfer_date}` : ""}
                      </p>
                      {proof.destination_hint && (
                        <p className="text-[11px] text-subtle">
                          Destino leído: {proof.destination_hint}
                        </p>
                      )}
                      {proof.ocr_summary && (
                        <p className="text-[11px] text-subtle">{proof.ocr_summary}</p>
                      )}
                      {proof.notes && (
                        <p className="text-[11px] text-muted">
                          Nota cliente: «{proof.notes}»
                        </p>
                      )}
                      {proof.amount_mismatch && (
                        <p className="inline-flex items-center gap-1 rounded-md border border-danger-line bg-danger-soft px-2 py-0.5 text-[11px] font-semibold text-danger-text">
                          <AlertTriangle size={11} aria-hidden="true" />
                          Monto menor al plan esperado (
                          {formatMoney(
                            proof.expected_price_gtq ?? DEFAULT_FOUNDER_PRICE_GTQ,
                            "GTQ"
                          )}
                          )
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="text-right shrink-0 space-y-1">
                    <p className="text-base font-bold text-success tabular-nums">
                      {formatMoney(proof.amount_gtq, "GTQ")}
                    </p>
                    <p className="text-[10px] text-subtle">OCR: {proof.ocr_confidence}</p>
                    {proof.signed_receipt_url && (
                      <button
                        type="button"
                        onClick={() => onInspectProof(proof)}
                        className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-line bg-surface-raised px-2 text-[11px] font-medium text-ink hover:border-line-strong transition cursor-pointer"
                      >
                        <Eye size={11} aria-hidden="true" />
                        Inspeccionar
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-line">
                  <input
                    type="text"
                    value={rejectNotes[proof.id] ?? ""}
                    onChange={(e) =>
                      setRejectNotes((prev) => ({
                        ...prev,
                        [proof.id]: e.target.value,
                      }))
                    }
                    placeholder="Motivo opcional si rechazas (ej. captura cortada o monto incompleto)…"
                    className="input-field !py-1.5 text-xs flex-1 min-w-[200px]"
                  />
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void onReviewProof(
                          proof,
                          "reject",
                          (rejectNotes[proof.id] ?? "").trim()
                        )
                      }
                      className="inline-flex min-h-10 sm:min-h-9 items-center gap-1 rounded-xl border border-danger-line bg-danger-soft px-3 py-1.5 text-xs font-semibold text-danger-text hover:opacity-90 transition cursor-pointer disabled:opacity-50"
                    >
                      <X size={13} aria-hidden="true" />
                      Rechazar
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void onReviewProof(proof, "approve", "")}
                      className="btn-primary min-h-10 sm:min-h-9 !py-1.5 !px-3.5 text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Check size={13} aria-hidden="true" />
                      {busy ? "Confirmando…" : "Confirmar pago (30d)"}
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {resolvedProofs.length > 0 && (
        <div className="border-t border-line pt-2">
          <button
            type="button"
            aria-expanded={showPastProofs}
            onClick={() => setShowPastProofs((v) => !v)}
            className="inline-flex min-h-9 items-center gap-1.5 text-xs font-medium text-muted hover:text-ink cursor-pointer"
          >
            <ChevronDown
              size={13}
              className={`transition-transform ${showPastProofs ? "rotate-180" : ""}`}
              aria-hidden="true"
            />
            <span>Historial de boletas revisadas ({resolvedProofs.length})</span>
          </button>

          {showPastProofs && (
            <ul className="mt-2 space-y-2">
              {resolvedProofs.slice(0, 20).map((p) => {
                const invKey = `transfer:${p.id}`;
                const isEditingInv = editingInvoiceKey === invKey;
                const invBusy = busyId === `inv:transfer:${p.id}`;
                return (
                  <li
                    key={p.id}
                    className="rounded-lg border border-line bg-surface-soft/40 px-3 py-2 space-y-2 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="font-semibold text-ink">
                          {p.customer_name}
                        </span>{" "}
                        <span className="text-muted">
                          · {p.bank_name} #{p.reference_number} ·{" "}
                          {formatShortDateEs(p.created_at)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0 tabular-nums">
                        <span className="font-semibold text-ink">
                          {formatMoney(p.amount_gtq, "GTQ")}
                        </span>
                        {p.signed_receipt_url && (
                          <button
                            type="button"
                            onClick={() => onInspectProof(p)}
                            className="text-[11px] font-medium text-primary-bright hover:underline cursor-pointer"
                          >
                            Foto
                          </button>
                        )}
                        {p.tax_invoice_url && (
                          <a
                            href={p.tax_invoice_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-success hover:underline"
                          >
                            <ExternalLink size={11} aria-hidden="true" />
                            FEL
                          </a>
                        )}
                        {p.status === "approved" && (
                          <button
                            type="button"
                            onClick={() => {
                              if (isEditingInv) {
                                setEditingInvoiceKey(null);
                                setInvoiceDraft("");
                              } else {
                                setEditingInvoiceKey(invKey);
                                setInvoiceDraft(p.tax_invoice_url || "");
                              }
                            }}
                            className="text-[11px] text-muted hover:text-ink underline cursor-pointer"
                          >
                            {p.tax_invoice_url ? "Editar FEL" : "Adjuntar FEL"}
                          </button>
                        )}
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                            p.status === "approved"
                              ? "border-success-line bg-success-soft text-success"
                              : "border-danger-line bg-danger-soft text-danger-text"
                          }`}
                        >
                          {p.status === "approved" ? "Confirmada" : "Rechazada"}
                        </span>
                      </div>
                    </div>

                    {isEditingInv && (
                      <div className="flex flex-wrap items-center gap-2 pt-1.5 border-t border-line">
                        <input
                          type="url"
                          value={invoiceDraft}
                          onChange={(e) => setInvoiceDraft(e.target.value)}
                          placeholder="https://… enlace PDF de factura FEL"
                          className="input-field flex-1 min-w-[200px] !py-1.5 text-xs"
                        />
                        <button
                          type="button"
                          disabled={invBusy}
                          onClick={async () => {
                            await onSaveInvoice({
                              source: "transfer",
                              recordId: p.id,
                              taxInvoiceUrl: invoiceDraft.trim(),
                            });
                            setEditingInvoiceKey(null);
                            setInvoiceDraft("");
                          }}
                          className="btn-primary min-h-8 px-3 text-xs cursor-pointer disabled:opacity-50"
                        >
                          {invBusy ? "Guardando…" : "Guardar"}
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
