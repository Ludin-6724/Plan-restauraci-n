"use client";

import { useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { FinanceModalFrame } from "@/features/finance/components/FinanceModalFrame";
import {
  formatAccountDisplayName,
  formatMoney,
  type FinanceAccountWithCycle,
} from "@/features/finance/types";
import {
  DEFAULT_FOUNDER_PRICE_GTQ,
  type SaasSubscriberAdminView,
} from "../types";

interface SaasGrantPaymentModalProps {
  subscriber: SaasSubscriberAdminView;
  liquidAccounts: FinanceAccountWithCycle[];
  defaultAccountId: string;
  onClose: () => void;
  onCompleted: () => Promise<void> | void;
  onToast: (msg: string) => void;
}

export function SaasGrantPaymentModal({
  subscriber,
  liquidAccounts,
  defaultAccountId,
  onClose,
  onCompleted,
  onToast,
}: SaasGrantPaymentModalProps) {
  const [days, setDays] = useState(30);
  const [amountGtq, setAmountGtq] = useState(
    String(subscriber.price_gtq || DEFAULT_FOUNDER_PRICE_GTQ)
  );
  const [recordIncome, setRecordIncome] = useState(true);
  const [isInvoiced, setIsInvoiced] = useState(true);
  const [toAccountId, setToAccountId] = useState(
    defaultAccountId || liquidAccounts[0]?.id || ""
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parsedAmount = Math.max(0, Number(amountGtq) || 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (recordIncome && parsedAmount <= 0) {
      setError("Ingresa un monto mayor a 0 o desmarca registrar ingreso.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/saas/admin/subscribers/${subscriber.user_id}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "grant_days",
            days,
            recordIncome,
            isInvoiced: recordIncome ? isInvoiced : false,
            amountGtq: recordIncome ? parsedAmount : undefined,
            toAccountId: recordIncome ? toAccountId || null : null,
          }),
        }
      );
      const body = (await res.json().catch(() => null)) as {
        error?: string;
        recordedIncomeAmountGtq?: number | null;
      } | null;

      if (!res.ok) {
        throw new Error(body?.error || "No se pudo registrar la activación.");
      }

      const inc = body?.recordedIncomeAmountGtq;
      onToast(
        inc
          ? `${subscriber.customer_name || subscriber.customer_email}: +${days} días activados e ingreso ${formatMoney(inc, "GTQ")} registrado.`
          : `${subscriber.customer_name || subscriber.customer_email}: +${days} días activados.`
      );
      onClose();
      await onCompleted();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Error registrando el pago."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <FinanceModalFrame
      title="Registrar pago y activar días"
      subtitle={`${subscriber.customer_name || "Cliente"} · ${subscriber.customer_email || "Sin correo"}`}
      onClose={onClose}
      maxWidthClass="max-w-md"
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 text-xs">
        {error && (
          <p
            role="alert"
            className="rounded-xl border border-danger-line bg-danger-soft px-3 py-2 text-danger-text"
          >
            {error}
          </p>
        )}

        <div className="space-y-1.5">
          <span className="font-medium text-muted block">Días a activar</span>
          <div className="flex items-center gap-2">
            {[30, 60, 90].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setDays(preset)}
                className={`min-h-9 flex-1 rounded-xl border px-3 text-xs font-semibold tabular-nums transition cursor-pointer ${
                  days === preset
                    ? "border-primary bg-primary/14 text-primary-bright"
                    : "border-line bg-surface-soft text-muted hover:text-ink"
                }`}
              >
                +{preset} días
              </button>
            ))}
          </div>
        </div>

        <label className="flex min-h-11 items-start gap-2.5 rounded-xl border border-line bg-surface-soft/50 p-3 cursor-pointer">
          <input
            type="checkbox"
            checked={recordIncome}
            onChange={(e) => setRecordIncome(e.target.checked)}
            className="mt-0.5 h-5 w-5 shrink-0 accent-primary"
          />
          <span className="space-y-0.5">
            <span className="block font-semibold text-ink">
              Registrar ingreso en Finanzas
            </span>
            <span className="block text-[11px] text-subtle">
              Acredita el cobro en tu cuenta seleccionada y programa la próxima renovación.
            </span>
          </span>
        </label>

        {recordIncome && (
          <div className="space-y-3 rounded-xl border border-line bg-surface-raised p-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="font-medium text-muted">Monto recibido (Q)</span>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  value={amountGtq}
                  onChange={(e) => setAmountGtq(e.target.value)}
                  className="input-field min-h-10 w-full text-xs tabular-nums"
                />
              </label>

              {liquidAccounts.length > 0 && (
                <label className="block space-y-1">
                  <span className="font-medium text-muted">Acreditar en cuenta</span>
                  <select
                    value={toAccountId}
                    onChange={(e) => setToAccountId(e.target.value)}
                    className="input-field min-h-10 w-full text-xs"
                  >
                    {liquidAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {formatAccountDisplayName(acc)} ({acc.currency})
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>

            <label className="flex min-h-11 items-center gap-2.5 py-1 text-xs text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={isInvoiced}
                onChange={(e) => setIsInvoiced(e.target.checked)}
                className="h-5 w-5 shrink-0 accent-primary"
              />
              <span>Marcar como facturado para declaración SAT (suscripción)</span>
            </label>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="btn-secondary min-h-10 px-4 text-xs font-medium cursor-pointer disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="btn-primary min-h-10 px-4 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {submitting ? (
              <Loader2 size={13} className="animate-spin" aria-hidden="true" />
            ) : (
              <Check size={13} aria-hidden="true" />
            )}
            <span>
              {submitting
                ? "Activando…"
                : recordIncome
                  ? `Confirmar +${days}d (${formatMoney(parsedAmount, "GTQ")})`
                  : `Activar +${days}d`}
            </span>
          </button>
        </div>
      </form>
    </FinanceModalFrame>
  );
}
