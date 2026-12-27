"use client";

import { useState } from "react";
import {
  Check,
  HeartHandshake,
  Loader2,
  MessageCircle,
  Sparkles,
} from "lucide-react";
import { FinanceModalFrame } from "@/features/finance/components/FinanceModalFrame";
import { formatShortDateEs, getColibriSupportLinks } from "../navigation";
import {
  SAAS_CANCEL_REASONS,
  type SaasCancelReasonCode,
  type SaasWouldReturn,
} from "../types";

export interface CancelSubscriptionModalProps {
  mode: "card_cancel" | "exit_feedback";
  customerEmail: string;
  accessUntil: string | null;
  onClose: () => void;
  onCompleted: (message: string) => void;
  onOpenGuidedSetup?: () => void;
}

const WOULD_RETURN_CHOICES: ReadonlyArray<{
  value: Exclude<SaasWouldReturn, "">;
  label: string;
}> = [
  { value: "yes", label: "Sí, probablemente" },
  { value: "maybe", label: "Tal vez" },
  { value: "no", label: "No lo creo" },
];

/**
 * Ethical, zero-dark-pattern cancellation & exit feedback modal:
 * - In `card_cancel` mode: lets subscribers pick a 1-tap reason (or skip via
 *   "Cancelar sin responder") and confirms cancellation while preserving paid days.
 * - In `exit_feedback` mode: captures optional churn feedback from trial or
 *   bank-transfer users without touching Recurrente.
 */
export function CancelSubscriptionModal({
  mode,
  customerEmail,
  accessUntil,
  onClose,
  onCompleted,
  onOpenGuidedSetup,
}: CancelSubscriptionModalProps) {
  const [selectedReason, setSelectedReason] = useState<
    Exclude<SaasCancelReasonCode, "skipped"> | null
  >(null);
  const [reasonDetail, setReasonDetail] = useState("");
  const [wouldReturn, setWouldReturn] = useState<SaasWouldReturn>("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isCardCancel = mode === "card_cancel";
  const selectedOption =
    SAAS_CANCEL_REASONS.find((opt) => opt.code === selectedReason) ?? null;

  const support = getColibriSupportLinks(
    `Hola, necesito una mano configurando Colibrí Finanzas (${customerEmail}).`
  );

  const handleSubmit = async (skipSurvey = false) => {
    if (!isCardCancel && !selectedReason) {
      setError("Elige un motivo principal para poder enviar tu comentario.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const endpoint = isCardCancel
        ? "/api/saas/subscription/cancel"
        : "/api/saas/subscription/feedback";
      const payload = skipSurvey
        ? { reasonCode: "skipped", reasonDetail: "", wouldReturn: "" }
        : {
            reasonCode: selectedReason ?? "skipped",
            reasonDetail: reasonDetail.trim(),
            wouldReturn,
          };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = (await res.json().catch(() => null)) as {
        message?: string;
        error?: string;
      } | null;

      if (!res.ok) {
        throw new Error(
          body?.error ||
            (isCardCancel
              ? "No se pudo cancelar la renovación automática."
              : "No se pudo enviar tu comentario.")
        );
      }

      onCompleted(
        body?.message ||
          (isCardCancel
            ? "Renovación automática cancelada. Conservas tus días ya pagados."
            : "¡Gracias por tu comentario! Nos ayuda a mejorar Colibrí Finanzas.")
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Ocurrió un error al procesar tu solicitud."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <FinanceModalFrame
      title={
        isCardCancel
          ? "Cancelar renovación automática"
          : "Ayúdanos a mejorar Colibrí"
      }
      subtitle={
        isCardCancel
          ? "Sin contratos ni trabas. Cuéntanos en 15 segundos qué podemos mejorar (opcional)."
          : "Si decidiste no continuar, saber el motivo real nos ayuda muchísimo."
      }
      onClose={onClose}
      maxWidthClass="max-w-lg"
      stickyLayout
      footer={
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="btn-secondary min-h-11 px-4 text-xs font-medium cursor-pointer disabled:opacity-50"
            >
              {isCardCancel ? "Mantener mi suscripción" : "Cerrar"}
            </button>

            {isCardCancel ? (
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleSubmit(!selectedReason)}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-danger-line bg-danger-soft px-4 text-xs font-semibold text-danger-text hover:opacity-90 transition cursor-pointer disabled:opacity-50"
              >
                {submitting && (
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                )}
                <span>
                  {submitting
                    ? "Cancelando…"
                    : selectedReason
                      ? "Enviar y cancelar renovación"
                      : "Confirmar cancelación"}
                </span>
              </button>
            ) : (
              <button
                type="button"
                disabled={submitting || !selectedReason}
                onClick={() => void handleSubmit(false)}
                className="btn-primary min-h-11 px-4 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {submitting ? (
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                ) : (
                  <Check size={14} aria-hidden="true" />
                )}
                <span>{submitting ? "Enviando…" : "Enviar comentario"}</span>
              </button>
            )}
          </div>

          {isCardCancel && selectedReason && (
            <div className="text-right">
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleSubmit(true)}
                className="text-[11px] text-subtle hover:text-muted underline cursor-pointer disabled:opacity-50"
              >
                Cancelar sin responder encuesta
              </button>
            </div>
          )}
        </div>
      }
    >
      <div className="space-y-4">
        {isCardCancel && (
          <div className="rounded-xl border border-line bg-surface-soft/55 px-3.5 py-2.5 text-xs text-muted leading-relaxed">
            <strong className="text-ink">Tus datos siguen siendo tuyos:</strong>{" "}
            {accessUntil
              ? `conservas acceso completo con IA hasta el ${formatShortDateEs(accessUntil)}.`
              : "no se realizarán nuevos cobros."}{" "}
            Después podrás seguir consultando tus cuentas y usando el registro manual sin costo.
          </div>
        )}

        {/* 1-tap structured reason selector */}
        <fieldset className="space-y-2">
          <legend className="text-xs font-semibold text-ink">
            ¿Cuál es el motivo principal?
            {isCardCancel && (
              <span className="ml-1 font-normal text-subtle">(opcional)</span>
            )}
          </legend>

          <div className="space-y-1.5" role="radiogroup" aria-label="Motivo principal">
            {SAAS_CANCEL_REASONS.map((opt) => {
              const checked = selectedReason === opt.code;
              return (
                <button
                  key={opt.code}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  onClick={() => {
                    setSelectedReason(opt.code);
                    setError(null);
                  }}
                  className={`w-full min-h-11 rounded-xl border px-3 py-2 text-left text-xs transition flex items-center justify-between gap-2 cursor-pointer ${
                    checked
                      ? "border-primary bg-primary/12 text-ink font-semibold"
                      : "border-line bg-surface-soft/45 text-muted hover:border-line-strong hover:text-ink"
                  }`}
                >
                  <span>{opt.label}</span>
                  <span
                    aria-hidden="true"
                    className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                      checked
                        ? "border-primary bg-primary text-on-primary"
                        : "border-line-strong bg-surface-raised"
                    }`}
                  >
                    {checked && <Check size={10} />}
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>

        {/* Contextual, non-pushy helper tip */}
        {selectedOption?.contextualTip && (
          <div className="rounded-xl border border-primary/35 bg-primary/8 px-3.5 py-3 space-y-2 text-xs text-ink">
            <p className="flex items-start gap-2 leading-relaxed">
              <HeartHandshake
                size={15}
                className="text-primary-bright shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>{selectedOption.contextualTip}</span>
            </p>
            {selectedOption.code === "hard_to_use" && (
              <div className="flex flex-wrap items-center gap-2 pl-5">
                {onOpenGuidedSetup && (
                  <button
                    type="button"
                    onClick={onOpenGuidedSetup}
                    className="btn-secondary min-h-9 !py-1.5 !px-3 text-[11px] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles size={12} className="text-primary-bright" aria-hidden="true" />
                    <span>Abrir asistente guiado</span>
                  </button>
                )}
                {support.whatsappUrl && (
                  <a
                    href={support.whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-secondary min-h-9 !py-1.5 !px-3 text-[11px] inline-flex items-center gap-1.5"
                  >
                    <MessageCircle size={12} className="text-primary-bright" aria-hidden="true" />
                    <span>Pedir ayuda por WhatsApp</span>
                  </a>
                )}
              </div>
            )}
          </div>
        )}

        {/* Optional qualitative comment */}
        <label className="block space-y-1.5">
          <span className="text-xs font-semibold text-ink">
            ¿Qué mejorarías o qué te faltó?{" "}
            <span className="font-normal text-subtle">(opcional)</span>
          </span>
          <textarea
            rows={3}
            maxLength={1000}
            value={reasonDetail}
            onChange={(e) => setReasonDetail(e.target.value)}
            placeholder={
              selectedOption?.placeholder ??
              "Tu comentario llega directo al creador de Colibrí Finanzas…"
            }
            className="input-field text-xs leading-relaxed resize-y"
          />
        </label>

        {/* Optional 1-tap return intent */}
        <div className="space-y-1.5">
          <span className="block text-xs font-semibold text-ink">
            ¿Considerarías volver más adelante?{" "}
            <span className="font-normal text-subtle">(opcional)</span>
          </span>
          <div className="grid grid-cols-3 gap-1.5">
            {WOULD_RETURN_CHOICES.map((choice) => {
              const active = wouldReturn === choice.value;
              return (
                <button
                  key={choice.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    setWouldReturn((prev) =>
                      prev === choice.value ? "" : choice.value
                    )
                  }
                  className={`min-h-10 rounded-xl border px-2.5 text-xs font-medium transition cursor-pointer ${
                    active
                      ? "border-primary bg-primary/14 text-primary-bright font-semibold"
                      : "border-line bg-surface-soft/45 text-muted hover:text-ink"
                  }`}
                >
                  {choice.label}
                </button>
              );
            })}
          </div>
        </div>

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
