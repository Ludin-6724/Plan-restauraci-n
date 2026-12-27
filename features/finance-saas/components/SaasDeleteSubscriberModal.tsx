"use client";

import { useState } from "react";
import { AlertTriangle, Loader2, Trash2 } from "lucide-react";
import { FinanceModalFrame } from "@/features/finance/components/FinanceModalFrame";
import type { SaasSubscriberAdminView } from "../types";

interface SaasDeleteSubscriberModalProps {
  subscriber: SaasSubscriberAdminView;
  onClose: () => void;
  onDeleted: () => Promise<void> | void;
  onToast: (msg: string) => void;
}

export function SaasDeleteSubscriberModal({
  subscriber,
  onClose,
  onDeleted,
  onToast,
}: SaasDeleteSubscriberModalProps) {
  const [confirmWord, setConfirmWord] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const requiresTypedConfirm = subscriber.approved_proofs_count > 0;
  const blockerReason = !subscriber.is_suspended
    ? "Primero pausa/suspende el acceso de este usuario antes de poder eliminarlo."
    : subscriber.auto_renew
      ? "Este cliente tiene cobro automático en Recurrente activo. Cancela su tarjeta primero desde «Editar»."
      : subscriber.pending_proofs_count > 0
        ? "Este cliente tiene boletas de transferencia pendientes. Revísalas antes de eliminar la cuenta."
        : null;

  const canConfirm =
    !blockerReason &&
    !submitting &&
    (!requiresTypedConfirm || confirmWord.trim().toUpperCase() === "ELIMINAR");

  const handleConfirmDelete = async () => {
    if (!canConfirm) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/saas/admin/subscribers/${subscriber.user_id}`,
        {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            confirmEmail: subscriber.customer_email || undefined,
          }),
        }
      );
      const body = (await res.json().catch(() => null)) as {
        error?: string;
        removedPendingReceivable?: boolean;
      } | null;

      if (!res.ok) {
        throw new Error(body?.error || "No se pudo eliminar la cuenta.");
      }

      onToast(
        `Cuenta eliminada permanentemente (${subscriber.customer_name || subscriber.customer_email}).`
      );
      onClose();
      await onDeleted();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Error eliminando el suscriptor."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <FinanceModalFrame
      title="Eliminar suscriptor suspendido"
      subtitle="Esta acción es irreversible y borra la cuenta de acceso."
      onClose={onClose}
      maxWidthClass="max-w-md"
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="btn-secondary min-h-10 px-4 text-xs font-medium cursor-pointer disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={!canConfirm}
            onClick={() => void handleConfirmDelete()}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-danger-line bg-danger-soft px-4 text-xs font-semibold text-danger-text hover:opacity-90 transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            {submitting ? (
              <Loader2 size={13} className="animate-spin" aria-hidden="true" />
            ) : (
              <Trash2 size={13} aria-hidden="true" />
            )}
            <span>{submitting ? "Eliminando…" : "Eliminar permanentemente"}</span>
          </button>
        </div>
      }
    >
      <div className="space-y-3.5 text-xs">
        <div className="rounded-xl border border-line bg-surface-soft/60 p-3 space-y-1">
          <p className="text-sm font-semibold text-ink">
            {subscriber.customer_name || "Sin nombre"}
          </p>
          <p className="text-xs text-muted">
            {subscriber.customer_email || "Sin correo"}
          </p>
          <p className="text-[11px] text-subtle tabular-nums">
            Pagos confirmados: {subscriber.approved_proofs_count} · Estado: Suspendido
          </p>
        </div>

        {blockerReason ? (
          <div
            role="alert"
            className="rounded-xl border border-warning-line bg-warning-soft/40 p-3 text-warning flex items-start gap-2"
          >
            <AlertTriangle size={15} className="shrink-0 mt-0.5" aria-hidden="true" />
            <p className="leading-relaxed">{blockerReason}</p>
          </div>
        ) : (
          <div className="rounded-xl border border-danger-line/70 bg-danger-soft/35 p-3 space-y-1.5 text-danger-text">
            <p className="font-semibold flex items-center gap-1.5">
              <AlertTriangle size={14} aria-hidden="true" />
              <span>¿Qué se eliminará?</span>
            </p>
            <ul className="list-disc pl-4 space-y-1 text-[11px] leading-relaxed">
              <li>Su usuario de acceso en Supabase Auth y su suscripción.</li>
              <li>Sus cuentas, movimientos y datos financieros de prueba.</li>
              <li>Su cobro pendiente en «Por cobrar» (solo si nunca fue cobrado).</li>
              <li>
                Se conservan los registros contables de Recurrente / FEL si existieran.
              </li>
            </ul>
          </div>
        )}

        {!blockerReason && requiresTypedConfirm && (
          <label className="block space-y-1.5">
            <span className="font-medium text-ink">
              Este cliente tiene pagos confirmados. Escribe{" "}
              <strong className="font-mono text-danger-text">ELIMINAR</strong> para
              confirmar:
            </span>
            <input
              type="text"
              value={confirmWord}
              onChange={(e) => setConfirmWord(e.target.value)}
              placeholder="ELIMINAR"
              autoComplete="off"
              className="input-field min-h-10 w-full text-xs font-mono uppercase"
            />
          </label>
        )}

        {error && (
          <p
            role="alert"
            className="rounded-xl border border-danger-line bg-danger-soft px-3 py-2 text-xs text-danger-text"
          >
            {error}
          </p>
        )}
      </div>
    </FinanceModalFrame>
  );
}
