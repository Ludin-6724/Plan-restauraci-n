"use client";

import { useState } from "react";
import { Save } from "lucide-react";
import { FinanceModalFrame } from "@/features/finance/components/FinanceModalFrame";
import {
  CLIENT_MAINTENANCE_CURRENCIES,
  DEFAULT_MAINTENANCE_AMOUNT,
  DEFAULT_MAINTENANCE_CURRENCY,
  DEFAULT_MAINTENANCE_INTERVAL_DAYS,
  type ClientMaintenanceContract,
  type ClientMaintenanceCurrency,
} from "../types";
import { todayInGuatemala } from "../utils/maintenance-rules";

interface MaintenanceContractModalProps {
  contract?: ClientMaintenanceContract | null;
  onClose: () => void;
  onSaved: (result: {
    contract: ClientMaintenanceContract;
    plainToken?: string;
  }) => void;
}

export function MaintenanceContractModal({
  contract,
  onClose,
  onSaved,
}: MaintenanceContractModalProps) {
  const isEdit = Boolean(contract);
  const [clientName, setClientName] = useState(contract?.client_name ?? "");
  const [projectName, setProjectName] = useState(contract?.project_name ?? "");
  const [clientEmail, setClientEmail] = useState(contract?.client_email ?? "");
  const [clientPhone, setClientPhone] = useState(contract?.client_phone ?? "");
  const [clientNit, setClientNit] = useState(contract?.client_nit ?? "CF");
  const [amount, setAmount] = useState(
    String(contract?.amount ?? DEFAULT_MAINTENANCE_AMOUNT)
  );
  const [intervalDays, setIntervalDays] = useState(
    String(contract?.billing_interval_days ?? DEFAULT_MAINTENANCE_INTERVAL_DAYS)
  );
  const [currency, setCurrency] = useState<ClientMaintenanceCurrency>(
    contract?.currency ?? DEFAULT_MAINTENANCE_CURRENCY
  );
  const [nextDueDate, setNextDueDate] = useState(
    contract?.next_due_date || todayInGuatemala()
  );
  const [allowedOrigin, setAllowedOrigin] = useState(
    contract?.allowed_return_origin ?? ""
  );
  const [isInvoiced, setIsInvoiced] = useState(contract?.is_invoiced ?? true);
  const [notes, setNotes] = useState(contract?.notes ?? "");

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const parsedAmount = Number(amount);
    const parsedDays = Number(intervalDays);

    if (!clientName.trim() || !projectName.trim()) {
      setError("Ingresa el nombre del cliente y del proyecto.");
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError("El monto debe ser mayor a 0.");
      return;
    }
    if (!Number.isInteger(parsedDays) || parsedDays < 7 || parsedDays > 365) {
      setError("El ciclo debe estar entre 7 y 365 días.");
      return;
    }
    if (!allowedOrigin.trim()) {
      setError(
        "Ingresa el dominio HTTPS de la app del cliente (ej. https://app-cliente.vercel.app)."
      );
      return;
    }

    setSaving(true);
    try {
      const payload = {
        client_name: clientName.trim(),
        project_name: projectName.trim(),
        client_email: clientEmail.trim(),
        client_phone: clientPhone.trim(),
        client_nit: clientNit.trim().toUpperCase() || "CF",
        amount: Math.round(parsedAmount * 100) / 100,
        billing_interval_days: parsedDays,
        currency,
        next_due_date: nextDueDate,
        allowed_return_origin: allowedOrigin.trim(),
        is_invoiced: isInvoiced,
        notes: notes.trim(),
      };

      const res = await fetch(
        isEdit
          ? `/api/maintenance/contracts/${contract!.id}`
          : "/api/maintenance/contracts",
        {
          method: isEdit ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            isEdit ? { action: "update", ...payload } : payload
          ),
        }
      );

      const body = (await res.json().catch(() => null)) as {
        contract?: ClientMaintenanceContract;
        plain_token?: string;
        error?: string;
      } | null;

      if (!res.ok || !body?.contract) {
        throw new Error(
          body?.error || "No se pudo guardar el contrato de mantenimiento."
        );
      }

      onSaved({
        contract: body.contract,
        plainToken: body.plain_token,
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Error al guardar el contrato."
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <FinanceModalFrame
      title={
        isEdit
          ? "Editar contrato de mantenimiento"
          : "Nuevo contrato de mantenimiento"
      }
      subtitle={
        isEdit
          ? `${contract!.client_name} · ${contract!.project_name}`
          : "Al crearlo se genera la primera cuenta por cobrar y el token para la app del cliente."
      }
      onClose={onClose}
      maxWidthClass="max-w-lg"
      footer={
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="min-h-10 rounded-xl border border-line bg-surface-soft px-4 text-xs font-medium text-muted hover:text-ink cursor-pointer disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            form="maintenance-contract-form"
            disabled={saving}
            className="btn-primary min-h-10 px-4 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Save size={14} aria-hidden="true" />
            {saving
              ? "Guardando..."
              : isEdit
                ? "Guardar cambios"
                : "Crear contrato"}
          </button>
        </div>
      }
    >
      <form
        id="maintenance-contract-form"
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

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="space-y-1 block">
            <span className="text-[11px] font-medium text-muted">
              Cliente *
            </span>
            <input
              type="text"
              required
              maxLength={120}
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              placeholder="Ej. Clínica San Rafael"
              className="w-full min-h-10 rounded-xl border border-line bg-surface-soft px-3 text-xs text-ink placeholder:text-subtle focus:border-line-strong focus:outline-none"
            />
          </label>

          <label className="space-y-1 block">
            <span className="text-[11px] font-medium text-muted">
              Proyecto / App *
            </span>
            <input
              type="text"
              required
              maxLength={160}
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              placeholder="Ej. Portal de citas web"
              className="w-full min-h-10 rounded-xl border border-line bg-surface-soft px-3 text-xs text-ink placeholder:text-subtle focus:border-line-strong focus:outline-none"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="space-y-1 block">
            <span className="text-[11px] font-medium text-muted">Monto *</span>
            <input
              type="number"
              required
              step="0.01"
              min="1"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full min-h-10 rounded-xl border border-line bg-surface-soft px-3 text-xs text-ink tabular-nums focus:border-line-strong focus:outline-none"
            />
          </label>

          <label className="space-y-1 block">
            <span className="text-[11px] font-medium text-muted">Moneda</span>
            <select
              value={currency}
              onChange={(e) =>
                setCurrency(e.target.value as ClientMaintenanceCurrency)
              }
              className="w-full min-h-10 rounded-xl border border-line bg-surface-soft px-3 text-xs text-ink focus:border-line-strong focus:outline-none"
            >
              {CLIENT_MAINTENANCE_CURRENCIES.map((cur) => (
                <option key={cur} value={cur}>
                  {cur}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 block">
            <span className="text-[11px] font-medium text-muted">
              Cada cuántos días *
            </span>
            <input
              type="number"
              required
              min="7"
              max="365"
              step="1"
              value={intervalDays}
              onChange={(e) => setIntervalDays(e.target.value)}
              className="w-full min-h-10 rounded-xl border border-line bg-surface-soft px-3 text-xs text-ink tabular-nums focus:border-line-strong focus:outline-none"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="space-y-1 block">
            <span className="text-[11px] font-medium text-muted">
              Próximo cobro *
            </span>
            <input
              type="date"
              required
              value={nextDueDate}
              onChange={(e) => setNextDueDate(e.target.value)}
              className="w-full min-h-10 rounded-xl border border-line bg-surface-soft px-3 text-xs text-ink tabular-nums focus:border-line-strong focus:outline-none"
            />
          </label>

          <label className="space-y-1 block">
            <span className="text-[11px] font-medium text-muted">
              Correo del cliente (opcional)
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
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="space-y-1 block">
            <span className="text-[11px] font-medium text-muted">
              WhatsApp (opcional)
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
            <span className="text-[11px] font-medium text-muted">
              NIT SAT (por defecto CF)
            </span>
            <input
              type="text"
              maxLength={32}
              value={clientNit}
              onChange={(e) => setClientNit(e.target.value)}
              placeholder="CF o 1234567-8"
              className="w-full min-h-10 rounded-xl border border-line bg-surface-soft px-3 text-xs text-ink placeholder:text-subtle focus:border-line-strong focus:outline-none"
            />
          </label>
        </div>

        <label className="space-y-1 block">
          <span className="text-[11px] font-medium text-muted">
            Origen permitido de la app del cliente (HTTPS) *
          </span>
          <input
            type="url"
            required
            maxLength={255}
            value={allowedOrigin}
            onChange={(e) => setAllowedOrigin(e.target.value)}
            placeholder="https://app-del-cliente.vercel.app"
            className="w-full min-h-10 rounded-xl border border-line bg-surface-soft px-3 text-xs text-ink placeholder:text-subtle focus:border-line-strong focus:outline-none"
          />
          <span className="block text-[11px] text-subtle">
            Solo se permiten URLs de retorno (`success_url` / `cancel_url`) de este
            dominio.
          </span>
        </label>

        <label className="flex items-center gap-2 rounded-xl border border-line bg-surface-soft/50 px-3 py-2.5 cursor-pointer">
          <input
            type="checkbox"
            checked={isInvoiced}
            onChange={(e) => setIsInvoiced(e.target.checked)}
            className="h-4 w-4 rounded border-line"
          />
          <span className="text-xs text-ink">
            Marcar ingresos como facturados para declaración SAT
          </span>
        </label>

        <label className="space-y-1 block">
          <span className="text-[11px] font-medium text-muted">
            Notas internas (opcional)
          </span>
          <textarea
            rows={2}
            maxLength={1000}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Alcance del mantenimiento, hosting, soporte..."
            className="w-full rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs text-ink placeholder:text-subtle focus:border-line-strong focus:outline-none"
          />
        </label>
      </form>
    </FinanceModalFrame>
  );
}
