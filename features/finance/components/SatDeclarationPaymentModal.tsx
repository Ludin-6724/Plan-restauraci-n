"use client";

import { useRef, useState } from "react";
import { ExternalLink, FileText, Trash2, Upload } from "lucide-react";
import { FinanceModalFrame } from "./FinanceModalFrame";
import {
  formatAccountDisplayName,
  formatMoney,
  type FinanceAccountWithCycle,
  type FinanceSatDeclaration,
  type SatDeclarationStatus,
} from "../types";

export interface SaveSatDeclarationPayload {
  periodMonth: string;
  status: SatDeclarationStatus;
  paidTaxGtq?: number | null;
  satFormReference?: string;
  notes?: string;
  txDate?: string;
  logExpenseFromAccountId?: string | null;
  receiptFile?: File | null;
  removeReceipt?: boolean;
}

export interface SatDeclarationPaymentModalProps {
  periodMonth: string;
  periodLabel: string;
  totalInvoicedGtq: number;
  taxRatePct: number;
  estimatedTaxGtq: number;
  existingDeclaration: FinanceSatDeclaration | null;
  bankAccounts?: FinanceAccountWithCycle[];
  today: string;
  saving: boolean;
  onClose: () => void;
  onSave: (payload: SaveSatDeclarationPayload) => Promise<void>;
}

const ACCEPTED_TYPES = "application/pdf,image/png,image/jpeg,image/webp";

export function SatDeclarationPaymentModal({
  periodMonth,
  periodLabel,
  totalInvoicedGtq,
  taxRatePct,
  estimatedTaxGtq,
  existingDeclaration,
  bankAccounts = [],
  today,
  saving,
  onClose,
  onSave,
}: SatDeclarationPaymentModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const isZero = estimatedTaxGtq <= 0;
  const defaultBankId =
    bankAccounts.find((a) => a.is_default)?.id ?? bankAccounts[0]?.id ?? "";

  const [declStatus, setDeclStatus] = useState<"paid" | "declared">(
    existingDeclaration?.status === "declared"
      ? "declared"
      : isZero && existingDeclaration?.status !== "paid"
        ? "declared"
        : "paid"
  );
  const [paidAmount, setPaidAmount] = useState(
    existingDeclaration?.paid_tax_gtq !== null &&
      existingDeclaration?.paid_tax_gtq !== undefined
      ? String(existingDeclaration.paid_tax_gtq)
      : String(estimatedTaxGtq)
  );
  const [formRef, setFormRef] = useState(
    existingDeclaration?.sat_form_reference || ""
  );
  const [fromAccountId, setFromAccountId] = useState(defaultBankId);
  const [logExpense, setLogExpense] = useState(
    !isZero && !existingDeclaration?.tax_tx_id && bankAccounts.length > 0
  );
  const [declNotes, setDeclNotes] = useState(existingDeclaration?.notes || "");
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [removeReceipt, setRemoveReceipt] = useState(false);
  const [declError, setDeclError] = useState<string | null>(null);

  const hasExistingReceipt = Boolean(
    existingDeclaration?.id &&
      existingDeclaration.receipt_storage_path &&
      !removeReceipt
  );

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    e.target.value = "";
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setDeclError("El comprobante supera el límite de 10 MB.");
      return;
    }
    setDeclError(null);
    setReceiptFile(file);
    setRemoveReceipt(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedPaid = declStatus === "declared" ? 0 : Number(paidAmount);
    if (
      declStatus === "paid" &&
      (!Number.isFinite(parsedPaid) || parsedPaid < 0)
    ) {
      setDeclError("Ingresa un monto válido (Q0 o mayor).");
      return;
    }
    setDeclError(null);
    try {
      await onSave({
        periodMonth,
        status: declStatus,
        paidTaxGtq: parsedPaid,
        satFormReference: formRef.trim(),
        notes: declNotes.trim(),
        txDate: today,
        logExpenseFromAccountId:
          declStatus === "paid" && logExpense && parsedPaid > 0
            ? fromAccountId || null
            : null,
        receiptFile,
        removeReceipt: removeReceipt && !receiptFile,
      });
      onClose();
    } catch (err) {
      setDeclError(
        err instanceof Error
          ? err.message
          : "No se pudo guardar la declaración SAT."
      );
    }
  };

  return (
    <FinanceModalFrame
      title={`Declaración SAT · ${periodLabel}`}
      subtitle={`Total facturado: ${formatMoney(totalInvoicedGtq, "GTQ")} · Estimado (${taxRatePct}%): ${formatMoney(estimatedTaxGtq, "GTQ")}`}
      onClose={onClose}
      stickyLayout
      maxWidthClass="max-w-md"
      footer={
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary min-h-10 px-4 text-xs cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            form="colibri-sat-declare-form"
            disabled={saving}
            className="btn-primary min-h-10 px-4 text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            {saving ? "Guardando…" : "Guardar declaración"}
          </button>
        </div>
      }
    >
      <form
        id="colibri-sat-declare-form"
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-3"
      >
        <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-line bg-surface-soft p-1">
          <button
            type="button"
            onClick={() => setDeclStatus("paid")}
            className={`min-h-9 rounded-lg text-xs font-semibold transition cursor-pointer ${
              declStatus === "paid"
                ? "bg-primary text-on-primary"
                : "text-muted hover:text-ink"
            }`}
          >
            Declarado y pagado
          </button>
          <button
            type="button"
            onClick={() => setDeclStatus("declared")}
            className={`min-h-9 rounded-lg text-xs font-semibold transition cursor-pointer ${
              declStatus === "declared"
                ? "bg-primary text-on-primary"
                : "text-muted hover:text-ink"
            }`}
          >
            Declaración a cero
          </button>
        </div>

        {declStatus === "paid" && (
          <>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-muted">
                Monto pagado a la SAT (GTQ)
              </span>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                value={paidAmount}
                onChange={(e) => setPaidAmount(e.target.value)}
                className="input-field text-xs tabular-nums"
              />
            </label>

            {!existingDeclaration?.tax_tx_id && bankAccounts.length > 0 && (
              <div className="rounded-xl border border-line bg-surface-soft/50 p-3 space-y-2">
                <label className="flex items-center gap-2 text-xs text-ink font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={logExpense}
                    onChange={(e) => setLogExpense(e.target.checked)}
                    className="rounded border-line"
                  />
                  <span>Registrar el pago como gasto y descontar de cuenta</span>
                </label>
                {logExpense && (
                  <select
                    value={fromAccountId}
                    onChange={(e) => setFromAccountId(e.target.value)}
                    className="input-field text-xs"
                  >
                    {bankAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {formatAccountDisplayName(acc)} ·{" "}
                        {formatMoney(acc.current_balance, acc.currency)}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}
          </>
        )}

        <label className="block space-y-1">
          <span className="text-xs font-medium text-muted">
            No. de formulario Declaraguate / SAT-2000 (opcional)
          </span>
          <input
            type="text"
            maxLength={120}
            value={formRef}
            onChange={(e) => setFormRef(e.target.value)}
            placeholder="Ej. SAT-2046 · 1234567890"
            className="input-field text-xs font-mono"
          />
        </label>

        {/* Payment Receipt / Declaraguate Proof Upload */}
        <div className="space-y-1.5">
          <span className="block text-xs font-medium text-muted">
            Comprobante de pago SAT / boleta Declaraguate (PDF o imagen)
          </span>
          <input
            ref={fileInputRef}
            type="file"
            accept={ACCEPTED_TYPES}
            onChange={handleFileChange}
            className="hidden"
          />

          {receiptFile ? (
            <div className="rounded-xl border border-success-line bg-success-soft/30 px-3 py-2.5 flex items-center justify-between gap-2 text-xs">
              <div className="min-w-0 flex items-center gap-2">
                <FileText
                  size={15}
                  className="text-success shrink-0"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="font-semibold text-ink truncate">
                    {receiptFile.name}
                  </p>
                  <p className="text-[10px] text-muted tabular-nums">
                    {(receiptFile.size / 1024).toFixed(0)} KB · Listo para guardar
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex min-h-8 items-center rounded-lg border border-line bg-surface-raised px-2 text-[11px] font-medium text-ink cursor-pointer"
                >
                  Cambiar
                </button>
                <button
                  type="button"
                  aria-label="Quitar archivo seleccionado"
                  onClick={() => setReceiptFile(null)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:text-danger-text cursor-pointer"
                >
                  <Trash2 size={13} aria-hidden="true" />
                </button>
              </div>
            </div>
          ) : hasExistingReceipt && existingDeclaration ? (
            <div className="rounded-xl border border-line bg-surface-soft/50 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="min-w-0 flex items-center gap-2">
                <FileText
                  size={15}
                  className="text-primary-bright shrink-0"
                  aria-hidden="true"
                />
                <span className="font-medium text-ink truncate">
                  {existingDeclaration.receipt_file_name ||
                    `Comprobante ${periodMonth}`}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <a
                  href={`/api/finance/sat-declarations/${existingDeclaration.id}/receipt`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-success-line bg-success-soft px-2 text-[11px] font-semibold text-success"
                >
                  <ExternalLink size={11} aria-hidden="true" />
                  <span>Ver</span>
                </a>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex min-h-8 items-center rounded-lg border border-line bg-surface-raised px-2 text-[11px] font-medium text-ink cursor-pointer"
                >
                  Reemplazar
                </button>
                <button
                  type="button"
                  aria-label="Eliminar comprobante guardado"
                  onClick={() => setRemoveReceipt(true)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:text-danger-text cursor-pointer"
                >
                  <Trash2 size={13} aria-hidden="true" />
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full rounded-xl border border-dashed border-line-strong bg-surface-soft/40 hover:bg-surface-soft/75 hover:border-primary/60 px-3 py-3.5 text-center transition cursor-pointer flex flex-col items-center gap-1"
            >
              <Upload
                size={16}
                className="text-primary-bright"
                aria-hidden="true"
              />
              <span className="text-xs font-semibold text-ink">
                Subir comprobante de pago SAT
              </span>
              <span className="text-[11px] text-subtle">
                Boleta SAT-2000, Declaraguate o captura bancaria (PDF, PNG, JPG · máx. 10 MB)
              </span>
            </button>
          )}
        </div>

        <label className="block space-y-1">
          <span className="text-xs font-medium text-muted">
            Nota (opcional)
          </span>
          <input
            type="text"
            maxLength={500}
            value={declNotes}
            onChange={(e) => setDeclNotes(e.target.value)}
            placeholder="Ej. Pagado en Banca en Línea BI"
            className="input-field text-xs"
          />
        </label>

        {declError && (
          <p role="alert" className="text-xs text-danger-text">
            {declError}
          </p>
        )}
      </form>
    </FinanceModalFrame>
  );
}
