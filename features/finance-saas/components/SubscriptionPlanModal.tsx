"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  CreditCard,
  ExternalLink,
  FileText,
  Loader2,
  MessageCircle,
  Receipt,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import { FinanceModalFrame } from "@/features/finance/components/FinanceModalFrame";
import {
  getCachedLatestFinanceOverview,
  subscribeLatestFinanceOverview,
} from "@/features/finance/hooks/use-finance-overview";
import { useData } from "@/lib/data-context";
import { openColibriSetupWizard } from "../utils/tour-storage";
import { buildTrialValueRecap } from "../utils/trial-value-recap";
import { formatShortDateEs, getColibriSupportLinks } from "../navigation";
import type { SaasCustomerBillingRecord, SaasSessionPayload } from "../types";
import { CancelSubscriptionModal } from "./CancelSubscriptionModal";
import { CustomerReceiptModal } from "./CustomerReceiptModal";

function AiCapacityMeter({
  usagePct,
  remainingPct,
  resetsAt,
}: {
  usagePct: number;
  remainingPct: number;
  resetsAt: string;
}) {
  const pct = Math.min(100, Math.max(0, Math.round(usagePct)));
  const remaining = Math.min(100, Math.max(0, Math.round(remainingPct)));
  const isHigh = pct >= 80;

  return (
    <div className="rounded-xl border border-line bg-surface-soft/45 p-3.5 space-y-2 tabular-nums">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-ink">Capacidad mensual de Colibrí IA</span>
        <span
          className={
            pct >= 100
              ? "font-semibold text-danger-text"
              : isHigh
                ? "font-semibold text-warning"
                : "font-semibold text-ink"
          }
        >
          {pct}% usado
        </span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-surface-raised">
        <div
          className={`h-full rounded-full transition-[width] duration-300 ${
            pct >= 100 ? "bg-danger-solid" : isHigh ? "bg-warning" : "bg-primary"
          }`}
          style={{ width: `${Math.max(pct > 0 ? 3 : 0, pct)}%` }}
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-subtle">
        <span>
          {remaining === 0
            ? `Capacidad del ciclo alcanzada · se reinicia el ${formatShortDateEs(resetsAt)}`
            : `${remaining}% disponible en tu ciclo actual · incluye Voz, Chat, OCR y Coach IA`}
        </span>
      </div>
    </div>
  );
}

export function SubscriptionPlanModal({
  session,
  onClose,
  onStartTransfer,
  onSessionChanged,
}: {
  session: SaasSessionPayload;
  onClose: () => void;
  onStartTransfer: () => void;
  onSessionChanged?: () => void;
}) {
  const { user } = useData();
  const cachedUserId = user?.id ?? session.subscription?.user_id ?? null;
  const cachedOverview = useSyncExternalStore(
    subscribeLatestFinanceOverview,
    () => getCachedLatestFinanceOverview(cachedUserId),
    () => null
  );
  const [history, setHistory] = useState<SaasCustomerBillingRecord[]>([]);
  const [selectedReceipt, setSelectedReceipt] =
    useState<SaasCustomerBillingRecord | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [startingCard, setStartingCard] = useState(false);
  const [updatingCard, setUpdatingCard] = useState(false);
  const [cancelModalMode, setCancelModalMode] = useState<
    "card_cancel" | "exit_feedback" | null
  >(null);
  const [cardMessage, setCardMessage] = useState<string | null>(null);
  const [cardError, setCardError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/saas/billing-history", { cache: "no-store" });
        if (!res.ok) {
          throw new Error("No se pudo cargar tu historial de facturación.");
        }
        const body = (await res.json()) as {
          records?: SaasCustomerBillingRecord[];
        };
        if (!cancelled && Array.isArray(body.records)) {
          setHistory(body.records);
        }
      } catch (err) {
        if (!cancelled) {
          setHistoryError(
            err instanceof Error
              ? err.message
              : "No se pudo cargar tu historial de facturación."
          );
        }
      } finally {
        if (!cancelled) setLoadingHistory(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [reloadTick]);

  const retryLoadHistory = () => {
    setLoadingHistory(true);
    setHistoryError(null);
    setReloadTick((n) => n + 1);
  };

  const access = session.access;
  const quota = session.quota;
  const trialValueRecap =
    !access || access.effectiveTier === "trial" || access.effectiveTier === "expired"
      ? buildTrialValueRecap(cachedOverview, access?.daysRemaining ?? null)
      : null;
  const price = session.bankDetails.founderPriceGtq;
  const cardPrice = session.bankDetails.cardPriceGtq || price;
  const cardEnabled = Boolean(session.bankDetails.cardCheckoutEnabled);
  const isAutoRenewCard = Boolean(session.subscription?.auto_renew);
  const isCancelAtPeriodEnd = Boolean(session.subscription?.cancel_at_period_end);

  const handleStartCardCheckout = async () => {
    setStartingCard(true);
    setCardError(null);
    setCardMessage(null);
    try {
      const res = await fetch("/api/saas/checkout/recurrente", {
        method: "POST",
      });
      const body = (await res.json().catch(() => null)) as {
        checkoutUrl?: string;
        error?: string;
      } | null;
      if (!res.ok || !body?.checkoutUrl) {
        throw new Error(
          body?.error || "No se pudo abrir el checkout automático con tarjeta."
        );
      }
      window.location.href = body.checkoutUrl;
    } catch (err) {
      setCardError(
        err instanceof Error ? err.message : "Error iniciando pago con tarjeta."
      );
      setStartingCard(false);
    }
  };

  const handleUpdateCard = async () => {
    setUpdatingCard(true);
    setCardError(null);
    setCardMessage(null);
    try {
      const res = await fetch("/api/saas/subscription/update-card", {
        method: "POST",
      });
      const body = (await res.json().catch(() => null)) as {
        checkoutUrl?: string;
        error?: string;
      } | null;
      if (!res.ok || !body?.checkoutUrl) {
        throw new Error(
          body?.error || "No se pudo iniciar la actualización de tarjeta."
        );
      }
      window.location.href = body.checkoutUrl;
    } catch (err) {
      setCardError(
        err instanceof Error ? err.message : "Error iniciando cambio de tarjeta."
      );
      setUpdatingCard(false);
    }
  };

  const handleCancelModalCompleted = (message: string) => {
    const wasCardCancel = cancelModalMode === "card_cancel";
    setCancelModalMode(null);
    setCardError(null);
    setCardMessage(message);
    if (wasCardCancel) {
      onSessionChanged?.();
    }
  };

  const handleOpenGuidedSetupFromCancel = () => {
    setCancelModalMode(null);
    onClose();
    window.requestAnimationFrame(() =>
      openColibriSetupWizard({ startStep: "liquid" })
    );
  };
  const support = getColibriSupportLinks(
    `Hola, tengo una consulta sobre mi plan en Colibrí Finanzas (${session.userEmail}).`
  );

  const tierInfo = (() => {
    if (!access || access.effectiveTier === "trial") {
      return {
        badge: "Prueba gratis",
        tone: "border-primary/40 bg-primary/12 text-primary-bright",
        headline: `Te quedan ${access?.daysRemaining ?? 0} días de prueba`,
        detail: `Al terminar, tus datos y el registro manual siguen siendo tuyos. Activa Plan Fundador (Q${price}/mes) por transferencia local sin comisión para mantener voz y OCR.`,
        ctaLabel: `Activar Plan Fundador (Q${price}/mes)`,
        isPrimaryCta: true,
      };
    }
    if (access.effectiveTier === "paid") {
      const rateCopy = isAutoRenewCard
        ? `Tarifa congelada de Q${price}/mes con renovación automática.`
        : `Tarifa congelada de Q${price}/mes sin recargos de tarjeta.`;
      return {
        badge: "Plan Fundador activo",
        tone: "border-success-line bg-success-soft text-success",
        headline: `Suscripción activa · ${access.daysRemaining} días restantes`,
        detail: access.accessUntil
          ? `Vigente hasta el ${formatShortDateEs(access.accessUntil)}. ${rateCopy}`
          : rateCopy,
        ctaLabel: "Renovar o adelantar mes por transferencia",
        isPrimaryCta: false,
      };
    }
    if (access.effectiveTier === "provisional") {
      return {
        badge: "Pase provisional 48h",
        tone: "border-warning-line bg-warning-soft text-warning",
        headline: `Comprobante en verificación (${access.hoursRemaining}h de acceso)`,
        detail:
          "Tu acceso completo con IA está activo mientras confirmamos el depósito bancario. Recibirás confirmación automática.",
        ctaLabel: "Subir otro comprobante",
        isPrimaryCta: false,
      };
    }
    return {
      badge: "Plan vencido",
      tone: "border-danger-line bg-danger-soft text-danger-text",
      headline: "Tus datos siguen disponibles en modo manual",
      detail:
        access.reason ||
        `Reactiva voz, escaneo OCR bancario y Coach IA por Q${price}/mes mediante transferencia local (0% comisión).`,
      ctaLabel: `Reactivar Plan Fundador (Q${price}/mes)`,
      isPrimaryCta: true,
    };
  })();

  return (
    <FinanceModalFrame
      title="Mi Plan y Colibrí IA"
      subtitle="Estado de tu suscripción, capacidad mensual de IA e historial de pagos."
      onClose={onClose}
      stickyLayout
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary min-h-11 px-4 text-xs cursor-pointer"
          >
            Cerrar
          </button>
          <div className="flex flex-wrap items-center gap-2">
            {cardEnabled && !isAutoRenewCard && (
              <button
                type="button"
                disabled={startingCard}
                onClick={() => void handleStartCardCheckout()}
                className="btn-primary min-h-11 px-4 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {startingCard ? (
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                ) : (
                  <CreditCard size={14} aria-hidden="true" />
                )}
                <span>
                  {startingCard
                    ? "Abriendo pago seguro…"
                    : `Tarjeta automática (Q${cardPrice}/mes)`}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={onStartTransfer}
              className={`${
                tierInfo.isPrimaryCta && (!cardEnabled || isAutoRenewCard)
                  ? "btn-primary"
                  : "btn-secondary"
              } min-h-11 px-4 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer`}
            >
              <span>{tierInfo.ctaLabel}</span>
              <ArrowRight size={14} aria-hidden="true" />
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-5">
        {/* Subscription Tier Summary */}
        <section className="rounded-2xl border border-line bg-surface-soft/50 p-4 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${tierInfo.tone}`}
            >
              {access?.effectiveTier === "paid" ? (
                <CheckCircle2 size={13} aria-hidden="true" />
              ) : access?.effectiveTier === "provisional" ? (
                <Clock size={13} aria-hidden="true" />
              ) : access?.effectiveTier === "expired" ? (
                <AlertCircle size={13} aria-hidden="true" />
              ) : (
                <ShieldCheck size={13} aria-hidden="true" />
              )}
              {tierInfo.badge}
            </span>
            {quota && (
              <span className="inline-flex items-center gap-1 text-[11px] text-subtle tabular-nums">
                <CalendarClock size={12} aria-hidden="true" />
                Reinicio: {formatShortDateEs(quota.resetsAt)}
              </span>
            )}
          </div>
          <p className="text-sm font-semibold text-ink">{tierInfo.headline}</p>
          <p className="text-xs text-muted leading-relaxed">{tierInfo.detail}</p>
          {isAutoRenewCard && (
            <div className="rounded-xl border border-line bg-surface-raised p-3 space-y-2.5">
              <p className="inline-flex items-center gap-1.5 text-xs font-medium text-success">
                <CreditCard size={13} aria-hidden="true" />
                <span>Renovación mensual automática activa con tarjeta (Recurrente).</span>
              </p>

              <div className="flex flex-wrap items-center gap-2">
                {cardEnabled && (
                  <button
                    type="button"
                    disabled={updatingCard}
                    onClick={() => void handleUpdateCard()}
                    className="btn-secondary min-h-9 px-3 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    {updatingCard ? (
                      <Loader2 size={12} className="animate-spin" aria-hidden="true" />
                    ) : (
                      <CreditCard size={12} aria-hidden="true" />
                    )}
                    <span>{updatingCard ? "Abriendo…" : "Actualizar tarjeta"}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setCancelModalMode("card_cancel")}
                  className="inline-flex min-h-9 items-center px-2.5 text-xs font-medium text-muted hover:text-danger-text transition cursor-pointer"
                >
                  Cancelar renovación automática
                </button>
              </div>
            </div>
          )}

          {!isAutoRenewCard && isCancelAtPeriodEnd && access?.effectiveTier === "paid" && (
            <p className="rounded-lg border border-warning-line bg-warning-soft px-2.5 py-1.5 text-xs text-warning">
              Renovación automática cancelada. Mantienes acceso completo hasta el{" "}
              {formatShortDateEs(access.accessUntil)}.
            </p>
          )}

          {cardMessage && (
            <p
              role="status"
              className="rounded-lg border border-success-line bg-success-soft px-2.5 py-1.5 text-xs text-success"
            >
              {cardMessage}
            </p>
          )}

          {cardError && (
            <p
              role="alert"
              className="rounded-lg border border-danger-line bg-danger-soft px-2.5 py-1.5 text-xs text-danger-text"
            >
              {cardError}
            </p>
          )}
        </section>

        {/* Accumulated Value Recap for Trial / Expired Users with Real Data */}
        {trialValueRecap?.hasProgress && (
          <section className="rounded-2xl border border-line bg-surface-raised p-4 space-y-3">
            <div className="space-y-1">
              <h3 className="text-xs sm:text-sm font-semibold text-ink">
                {trialValueRecap.headline}
              </h3>
              <p className="text-xs text-muted leading-relaxed">
                {trialValueRecap.summaryLine}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 tabular-nums">
              <div className="rounded-xl border border-line bg-surface-soft/45 px-3 py-2">
                <p className="text-[11px] text-subtle">Cuentas y tarjetas</p>
                <p className="text-sm font-semibold text-ink">
                  {trialValueRecap.accountsCount}
                </p>
              </div>
              <div className="rounded-xl border border-line bg-surface-soft/45 px-3 py-2">
                <p className="text-[11px] text-subtle">Compromisos</p>
                <p className="text-sm font-semibold text-ink">
                  {trialValueRecap.obligationsCount}
                </p>
              </div>
              <div className="rounded-xl border border-line bg-surface-soft/45 px-3 py-2">
                <p className="text-[11px] text-subtle">Movimientos</p>
                <p className="text-sm font-semibold text-ink">
                  {trialValueRecap.transactionsCount}
                </p>
              </div>
              <div className="rounded-xl border border-line bg-surface-soft/45 px-3 py-2">
                <p className="text-[11px] text-subtle">Libre a 30 días</p>
                <p
                  className={`text-sm font-semibold truncate ${
                    trialValueRecap.freeLiquidityInBase < 0
                      ? "text-danger-text"
                      : "text-success"
                  }`}
                >
                  {trialValueRecap.freeLiquidityFormatted}
                </p>
              </div>
            </div>

            <p className="text-[11px] text-subtle">
              Incluye garantía de 7 días, tu Calendario de eventos y pagos gratis y registro manual ilimitado siempre tuyo.
            </p>
          </section>
        )}

        {/* Unified Monthly AI Capacity (%) */}
        {quota && (
          <section className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-ink">
                Uso mensual de Colibrí IA
              </h3>
              <span className="text-[11px] text-subtle">
                Registro manual siempre ilimitado
              </span>
            </div>
            <AiCapacityMeter
              usagePct={quota.usagePct ?? 0}
              remainingPct={
                quota.remainingPct ?? Math.max(0, 100 - (quota.usagePct ?? 0))
              }
              resetsAt={quota.resetsAt}
            />
          </section>
        )}

        {/* Unified Billing History (Card + Bank Transfers + FEL Invoices) */}
        <section className="space-y-2.5 border-t border-line pt-4">
          <div className="space-y-0.5">
            <h3 className="text-xs font-semibold text-ink">
              Facturación y comprobantes
            </h3>
            <p className="text-[11px] text-subtle">
              Tus cobros con tarjeta y transferencias llegan a tu correo y quedan guardados aquí con recibo descargable y enlace a Factura FEL cuando aplique.
            </p>
          </div>
          {loadingHistory ? (
            <div className="space-y-2 animate-pulse">
              <div className="h-12 rounded-xl bg-surface-soft" />
            </div>
          ) : historyError ? (
            <div
              role="alert"
              className="rounded-xl border border-danger-line bg-danger-soft px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-danger-text"
            >
              <span>{historyError}</span>
              <button
                type="button"
                onClick={retryLoadHistory}
                className="inline-flex min-h-11 sm:min-h-9 items-center gap-1 rounded-lg border border-danger-line bg-surface-raised px-2.5 text-xs font-semibold text-ink hover:border-primary cursor-pointer"
              >
                <RotateCcw size={12} aria-hidden="true" />
                Reintentar
              </button>
            </div>
          ) : history.length === 0 ? (
            <p className="text-xs text-subtle">
              Todavía no tienes pagos o comprobantes registrados.
            </p>
          ) : (
            <ul className="space-y-2">
              {history.slice(0, 10).map((rec) => (
                <li
                  key={`${rec.source}:${rec.id}`}
                  className="rounded-xl border border-line bg-surface-soft/45 px-3.5 py-2.5 space-y-2 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-ink truncate">
                        {rec.methodLabel} · {rec.reference}
                      </p>
                      <p className="text-[11px] text-subtle tabular-nums">
                        Q{rec.amountGtq.toFixed(2)} · {formatShortDateEs(rec.createdAt)}
                        {rec.receiptNumber ? ` · #${rec.receiptNumber}` : ""}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                        rec.status === "paid"
                          ? "border-success-line bg-success-soft text-success"
                          : rec.status === "rejected" || rec.status === "failed"
                            ? "border-danger-line bg-danger-soft text-danger-text"
                            : "border-warning-line bg-warning-soft text-warning"
                      }`}
                    >
                      {rec.status === "paid"
                        ? "Confirmado"
                        : rec.status === "rejected"
                          ? "Rechazado"
                          : rec.status === "failed"
                            ? "Rechazado por banco"
                            : "En revisión"}
                    </span>
                  </div>

                  {rec.status === "paid" && (
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      {rec.taxInvoiceUrl && (
                        <a
                          href={rec.taxInvoiceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-success-line bg-success-soft px-2.5 text-[11px] font-semibold text-success"
                        >
                          <ExternalLink size={11} aria-hidden="true" />
                          <span>Factura FEL (PDF)</span>
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => setSelectedReceipt(rec)}
                        className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-line bg-surface-raised px-2.5 text-[11px] font-medium text-ink hover:border-line-strong transition cursor-pointer"
                      >
                        <Receipt size={11} aria-hidden="true" />
                        <span>Ver recibo / PDF</span>
                      </button>
                    </div>
                  )}

                  {rec.status === "rejected" && (
                    <div className="rounded-lg border border-danger-line/60 bg-danger-soft/50 px-2.5 py-2 text-[11px] text-danger-text space-y-1.5">
                      <p>
                        {rec.notes?.trim()
                          ? `Motivo: ${rec.notes.trim()}`
                          : "No pudimos confirmar este depósito. Sube una captura más nítida o contáctanos."}
                      </p>
                      <button
                        type="button"
                        onClick={onStartTransfer}
                        className="inline-flex min-h-11 sm:min-h-9 items-center gap-1 rounded-lg border border-danger-line bg-surface-raised px-2.5 text-[11px] font-semibold text-ink hover:border-primary transition cursor-pointer"
                      >
                        Subir nuevo comprobante →
                      </button>
                    </div>
                  )}

                  {rec.status === "failed" && rec.notes && (
                    <p className="text-[11px] text-danger-text">{rec.notes}</p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        {selectedReceipt && (
          <CustomerReceiptModal
            record={selectedReceipt}
            customerName={session.userName}
            customerEmail={session.userEmail}
            onClose={() => setSelectedReceipt(null)}
          />
        )}

        {/* Support Contact Strip */}
        {support.hasAny && (
          <div className="rounded-xl border border-line bg-surface-soft/40 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-muted">¿Necesitas ayuda con tu suscripción o un depósito?</span>
            <div className="flex items-center gap-2">
              {support.whatsappUrl && (
                <a
                  href={support.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-lg border border-primary/40 bg-primary/12 px-3 text-xs font-semibold text-primary-bright hover:bg-primary hover:text-on-primary transition"
                >
                  <MessageCircle size={13} aria-hidden="true" />
                  WhatsApp
                </a>
              )}
              {support.emailUrl && (
                <a
                  href={support.emailUrl}
                  className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-lg border border-line bg-surface-raised px-3 text-xs font-medium text-ink hover:border-primary/40 transition"
                >
                  Correo
                </a>
              )}
            </div>
          </div>
        )}
        {/* Terms & Privacy Policy Link + Optional Non-Renewal Exit Feedback */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-subtle pt-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>Sin contratos forzosos · Cancelas cuando quieras.</span>
            {!isAutoRenewCard && (
              <button
                type="button"
                onClick={() => setCancelModalMode("exit_feedback")}
                className="font-medium text-muted hover:text-ink underline cursor-pointer"
              >
                ¿No planeas continuar? Cuéntanos por qué
              </button>
            )}
          </div>
          <Link
            href="/terminos"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-medium text-muted hover:text-ink underline"
          >
            <FileText size={11} aria-hidden="true" />
            <span>Términos, reembolsos y privacidad</span>
          </Link>
        </div>

        {cancelModalMode && (
          <CancelSubscriptionModal
            mode={cancelModalMode}
            customerEmail={session.userEmail}
            accessUntil={access?.accessUntil ?? null}
            onClose={() => setCancelModalMode(null)}
            onCompleted={handleCancelModalCompleted}
            onOpenGuidedSetup={handleOpenGuidedSetupFromCancel}
          />
        )}
      </div>
    </FinanceModalFrame>
  );
}
