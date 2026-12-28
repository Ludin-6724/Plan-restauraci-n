"use client";

import { useState } from "react";
import { FileText, Upload, X } from "lucide-react";
import { FinanceModalFrame } from "@/features/finance/components/FinanceModalFrame";
import { todayInGuatemala } from "@/features/client-maintenance/utils/maintenance-rules";
import {
  SAT_INVOICE_CATEGORIES,
  type PendingFelPaymentItem,
  type SatInvoiceAdminView,
  type SatInvoiceCategory,
} from "../types";

interface UploadSatInvoiceModalProps {
  pendingItem?: PendingFelPaymentItem | null;
  onClose: () => void;
  onUploaded: (invoice: SatInvoiceAdminView) => void;
}

const CATEGORY_LABELS: Record<SatInvoiceCategory, string> = {
  subscription: "Suscripción SaaS",
  development: "Desarrollo / Mantenimiento",
  other: "Otro servicio facturado",
};

export function UploadSatInvoiceModal({
  pendingItem,
  onClose,
  onUploaded,
}: UploadSatInvoiceModalProps) {
  const isLinked = Boolean(pendingItem);
  const [clientName, setClientName] = useState(pendingItem?.client_name ?? "");
  const [clientEmail, setClientEmail] = useState(
    pendingItem?.client_email ?? ""
  );
  const [clientPhone, setClientPhone] = useState(
    pendingItem?.client_phone ?? ""
  );
  const [clientNit, setClientNit] = useState(pendingItem?.client_nit || "CF");
  const [projectLabel, setProjectLabel] = useState(
    pendingItem?.project_label ?? ""
  );
  const [invoiceSource, setInvoiceSource] = useState<SatInvoiceCategory>(
    pendingItem?.invoice_source ?? "subscription"
  );
  const [issueDate, setIssueDate] = useState(
    pendingItem?.issue_date || todayInGuatemala()
  );
  const [amount, setAmount] = useState(
    pendingItem ? String(pendingItem.amount) : ""
  );
  const [currency, setCurrency] = useState<"GTQ" | "USD">(
    pendingItem?.currency ?? "GTQ"
  );
  const [dteNumber, setDteNumber] = useState("");
  const [externalUrl, setExternalUrl] = useState(
    pendingItem?.existing_external_url ?? ""
  );
  const [notes, setNotes] = useState("");
  const [file, setFile] = useState<File | null>(null);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const parsedAmount = Number(amount);
    if (!clientName.trim()) {
      setError("Ingresa el nombre del cliente.");
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError("Ingresa un monto válido mayor a 0.");
      return;
    }
    if (!file && !externalUrl.trim() && !dteNumber.trim()) {
      setError(
        "Adjunta el archivo PDF/imagen de la SAT, un enlace FEL o el número DTE."
      );
      return;
    }

    setSaving(true);
    try {
      const fd = new FormData();
      fd.set("source_kind", pendingItem?.source_kind ?? "manual");
      if (pendingItem?.source_record_id) {
        fd.set("source_record_id", pendingItem.source_record_id);
      }
      if (pendingItem?.contract_id) {
        fd.set("contract_id", pendingItem.contract_id);
      }
      if (pendingItem?.saas_user_id) {
        fd.set("saas_user_id", pendingItem.saas_user_id);
      }
      if (pendingItem?.transaction_id) {
        fd.set("transaction_id", pendingItem.transaction_id);
      }
      fd.set("invoice_source", invoiceSource);
      fd.set("client_name", clientName.trim());
      fd.set("client_email", clientEmail.trim());
      fd.set("client_phone", clientPhone.trim());
      fd.set("client_nit", clientNit.trim().toUpperCase() || "CF");
      fd.set("project_label", projectLabel.trim());
      fd.set("issue_date", issueDate);
      fd.set("amount", String(Math.round(parsedAmount * 100) / 100));
      fd.set("currency", currency);
      fd.set("dte_number", dteNumber.trim());
      fd.set("external_url", externalUrl.trim());
      fd.set("notes", notes.trim());
      if (file) {
        fd.set("file", file);
      }

      const res = await fetch("/api/sat-invoices", {
        method: "POST",
        body: fd,
      });
      const body = (await res.json().catch(() => null)) as {
        invoice?: SatInvoiceAdminView;
        error?: string;
      } | null;

      if (!res.ok || !body?.invoice) {
        throw new Error(body?.error || "No se pudo subir la factura SAT.");
      }

      onUploaded(body.invoice);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Error subiendo la factura SAT."
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <FinanceModalFrame
      title={
        isLinked
          ? `Subir factura SAT · ${pendingItem!.client_name}`
          : "Subir factura SAT (FEL)"
      }
      subtitle={
        isLinked
          ? `${pendingItem!.project_label} · Se vinculará automáticamente al pago y al resumen SAT.`
          : "Sube el PDF o imagen de tu factura FEL para archivarla, contarla en SAT y enviarla al cliente."
      }
      onClose={onClose}
      maxWidthClass="max-w-lg"
      footer={
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="min-h-10 rounded-xl border border-line bg-surface-soft px-4 text-xs font-medium text-muted hover:text-ink cursor-pointer disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            form="upload-sat-invoice-form"
            disabled={saving}
            className="btn-primary min-h-10 px-4 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Upload size={14} aria-hidden="true" />
            {saving ? "Subiendo…" : "Guardar factura FEL"}
          </button>
        </div>
      }
    >
      <form
        id="upload-sat-invoice-form"
        onSubmit={handleSubmit}
        className="space-y-3.5 text-xs"
      >
        {error && (
          <div
            role="alert"
            className="rounded-xl border border-danger-line bg-danger-soft px-3 py-2 text-danger-text"
          >
            {error}
          </div>
        )}

        {/* File Dropzone */}
        <div className="space-y-1.5">
          <span className="text-[11px] font-medium text-muted">
            Archivo de factura SAT FEL (PDF o imagen, máx. 10 MB)
          </span>
          {file ? (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-success-line bg-success-soft/35 px-3 py-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <FileText
                  size={15}
                  className="text-success shrink-0"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="font-semibold text-ink truncate">{file.name}</p>
                  <p className="text-[10px] text-muted tabular-nums">
                    {(file.size / 1024).toFixed(0)} KB
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setFile(null)}
                className="rounded-lg p-1 text-muted hover:text-ink cursor-pointer"
                aria-label="Quitar archivo"
              >
                <X size={14} aria-hidden="true" />
              </button>
            </div>
          ) : (
            <label className="flex flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-line-strong bg-surface-soft/45 px-4 py-4 text-center cursor-pointer hover:bg-surface-soft">
              <Upload size={16} className="text-muted" aria-hidden="true" />
              <span className="font-medium text-ink">
                Seleccionar PDF o captura FEL
              </span>
              <span className="text-[11px] text-subtle">
                Se guarda en almacenamiento privado con enlace seguro para el cliente
              </span>
              <input
                type="file"
                accept="application/pdf,image/png,image/jpeg,image/webp"
                className="sr-only"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
            </label>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="space-y-1 block">
            <span className="text-[11px] font-medium text-muted">
              Número DTE / Autorización (opcional)
            </span>
            <input
              type="text"
              maxLength={120}
              value={dteNumber}
              onChange={(e) => setDteNumber(e.target.value)}
              placeholder="Ej. A1B2C3D4-..."
              className="w-full min-h-10 rounded-xl border border-line bg-surface-soft px-3 text-xs text-ink placeholder:text-subtle focus:border-line-strong focus:outline-none"
            />
          </label>

          <label className="space-y-1 block">
            <span className="text-[11px] font-medium text-muted">
              Enlace FEL externo (opcional)
            </span>
            <input
              type="url"
              maxLength={1000}
              value={externalUrl}
              onChange={(e) => setExternalUrl(e.target.value)}
              placeholder="https://fel.recurrente.com/..."
              className="w-full min-h-10 rounded-xl border border-line bg-surface-soft px-3 text-xs text-ink placeholder:text-subtle focus:border-line-strong focus:outline-none"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="space-y-1 block">
            <span className="text-[11px] font-medium text-muted">Cliente *</span>
            <input
              type="text"
              required
              maxLength={140}
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              className="w-full min-h-10 rounded-xl border border-line bg-surface-soft px-3 text-xs text-ink focus:border-line-strong focus:outline-none"
            />
          </label>

          <label className="space-y-1 block">
            <span className="text-[11px] font-medium text-muted">
              Servicio / App
            </span>
            <input
              type="text"
              maxLength={160}
              value={projectLabel}
              onChange={(e) => setProjectLabel(e.target.value)}
              placeholder="Ej. Granja La Bendición / Colibrí Finanzas"
              className="w-full min-h-10 rounded-xl border border-line bg-surface-soft px-3 text-xs text-ink placeholder:text-subtle focus:border-line-strong focus:outline-none"
            />
          </label>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <label className="space-y-1 block">
            <span className="text-[11px] font-medium text-muted">Monto *</span>
            <input
              type="number"
              required
              step="0.01"
              min="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full min-h-10 rounded-xl border border-line bg-surface-soft px-3 text-xs text-ink tabular-nums focus:border-line-strong focus:outline-none"
            />
          </label>

          <label className="space-y-1 block">
            <span className="text-[11px] font-medium text-muted">Moneda</span>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value as "GTQ" | "USD")}
              className="w-full min-h-10 rounded-xl border border-line bg-surface-soft px-3 text-xs text-ink focus:border-line-strong focus:outline-none"
            >
              <option value="GTQ">GTQ</option>
              <option value="USD">USD</option>
            </select>
          </label>

          <label className="space-y-1 block">
            <span className="text-[11px] font-medium text-muted">Fecha *</span>
            <input
              type="date"
              required
              value={issueDate}
              onChange={(e) => setIssueDate(e.target.value)}
              className="w-full min-h-10 rounded-xl border border-line bg-surface-soft px-3 text-xs text-ink tabular-nums focus:border-line-strong focus:outline-none"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="space-y-1 block">
            <span className="text-[11px] font-medium text-muted">
              WhatsApp cliente
            </span>
            <input
              type="tel"
              maxLength={32}
              value={clientPhone}
              onChange={(e) => setClientPhone(e.target.value)}
              placeholder="502 5555-1234"
              className="w-full min-h-10 rounded-xl border border-line bg-surface-soft px-3 text-xs text-ink placeholder:text-subtle focus:border-line-strong focus:outline-none"
            />
          </label>

          <label className="space-y-1 block">
            <span className="text-[11px] font-medium text-muted">NIT SAT</span>
            <input
              type="text"
              maxLength={32}
              value={clientNit}
              onChange={(e) => setClientNit(e.target.value)}
              placeholder="CF"
              className="w-full min-h-10 rounded-xl border border-line bg-surface-soft px-3 text-xs text-ink focus:border-line-strong focus:outline-none"
            />
          </label>

          <label className="space-y-1 block">
            <span className="text-[11px] font-medium text-muted">
              Tipo SAT
            </span>
            <select
              value={invoiceSource}
              onChange={(e) =>
                setInvoiceSource(e.target.value as SatInvoiceCategory)
              }
              className="w-full min-h-10 rounded-xl border border-line bg-surface-soft px-3 text-xs text-ink focus:border-line-strong focus:outline-none"
            >
              {SAT_INVOICE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {CATEGORY_LABELS[cat]}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className="space-y-1 block">
          <span className="text-[11px] font-medium text-muted">
            Correo del cliente (para envío en 1 clic)
          </span>
          <input
            type="email"
            maxLength={254}
            value={clientEmail}
            onChange={(e) => setClientEmail(e.target.value)}
            placeholder="cliente@dominio.com"
            className="w-full min-h-10 rounded-xl border border-line bg-surface-soft px-3 text-xs text-ink placeholder:text-subtle focus:border-line-strong focus:outline-none"
          />
        </label>

        <label className="space-y-1 block">
          <span className="text-[11px] font-medium text-muted">
            Notas (opcional)
          </span>
          <input
            type="text"
            maxLength={500}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Ej. Mes de diciembre, enviada por WhatsApp"
            className="w-full min-h-10 rounded-xl border border-line bg-surface-soft px-3 text-xs text-ink placeholder:text-subtle focus:border-line-strong focus:outline-none"
          />
        </label>
      </form>
    </FinanceModalFrame>
  );
}
