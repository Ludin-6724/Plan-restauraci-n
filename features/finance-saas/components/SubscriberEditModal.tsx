"use client";

import { useMemo, useState } from "react";
import {
  CalendarPlus,
  Check,
  CreditCard,
  ExternalLink,
  Gift,
  Link2,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Save,
  Trash2,
  XCircle,
} from "lucide-react";
import { PrimaryButton, TextInput } from "@/components/ui/Glass";
import { FinanceModalFrame } from "@/features/finance/components/FinanceModalFrame";
import { formatMoney } from "@/features/finance/types";
import { formatShortDateEs } from "../navigation";
import {
  PLAN_AI_BUDGET_GTQ,
  PLAN_AI_LIMITS,
  type FinancePaymentProofWithCustomer,
  type SaasBillingEventAdminView,
  type SaasSubscriberAdminView,
} from "../types";
import {
  formatCompactTokenCount,
  resolveSubscriberMonthlyBudgetGtq,
} from "../utils/ai-quota-alerts";

export function SubscriberEditModal({
  subscriber,
  proofs,
  billingEvents,
  targetAccountId,
  onClose,
  onSaved,
  onToast,
  onRequestDelete,
}: {
  subscriber: SaasSubscriberAdminView;
  proofs: FinancePaymentProofWithCustomer[];
  billingEvents: SaasBillingEventAdminView[];
  targetAccountId: string | null;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
  onToast: (msg: string) => void;
  onRequestDelete?: (subscriber: SaasSubscriberAdminView) => void;
}) {
  const [priceGtq, setPriceGtq] = useState(String(subscriber.price_gtq ?? 100));
  const [periodEndYmd, setPeriodEndYmd] = useState(
    subscriber.current_period_end ? subscriber.current_period_end.slice(0, 10) : ""
  );
  const [chatLimit, setChatLimit] = useState(String(subscriber.monthly_chat_limit));
  const [ocrLimit, setOcrLimit] = useState(String(subscriber.monthly_ocr_limit));
  const [coachLimit, setCoachLimit] = useState(String(subscriber.monthly_coach_limit));
  const [aiBudgetGtq, setAiBudgetGtq] = useState(
    subscriber.monthly_ai_budget_gtq !== null &&
      subscriber.monthly_ai_budget_gtq !== undefined
      ? String(subscriber.monthly_ai_budget_gtq)
      : ""
  );
  const [customerPhone, setCustomerPhone] = useState(subscriber.customer_phone ?? "");
  const [customerNit, setCustomerNit] = useState(subscriber.customer_nit ?? "CF");
  const [adminNotes, setAdminNotes] = useState(subscriber.admin_notes ?? "");
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Per-payment FEL URL inline editing
  const [editingInvoiceKey, setEditingInvoiceKey] = useState<string | null>(null);
  const [invoiceDraft, setInvoiceDraft] = useState("");

  const isSuspended = subscriber.plan_code === "suspended";

  const clientTimeline = useMemo(() => {
    const items: Array<{
      key: string;
      source: "card" | "transfer";
      recordId: string;
      date: string;
      method: string;
      reference: string;
      amountGtq: number;
      status: string;
      receiptNumber: string;
      taxInvoiceUrl: string;
      canSyncRecurrente: boolean;
    }> = [];

    for (const p of proofs) {
      if (p.user_id !== subscriber.user_id) continue;
      items.push({
        key: `transfer:${p.id}`,
        source: "transfer",
        recordId: p.id,
        date: p.created_at,
        method: `Transferencia (${p.bank_name || "Banco"})`,
        reference: `#${p.reference_number}`,
        amountGtq: p.amount_gtq,
        status: p.status,
        receiptNumber: p.receipt_number || "",
        taxInvoiceUrl: p.tax_invoice_url || "",
        canSyncRecurrente: false,
      });
    }

    for (const ev of billingEvents) {
      if (ev.user_id !== subscriber.user_id) continue;
      items.push({
        key: `card:${ev.id}`,
        source: "card",
        recordId: ev.id,
        date: ev.created_at,
        method: "Tarjeta (Recurrente)",
        reference: ev.provider_event_id,
        amountGtq: ev.amount_gtq ?? subscriber.price_gtq,
        status: ev.status,
        receiptNumber: ev.receipt_number || "",
        taxInvoiceUrl: ev.tax_invoice_url || "",
        canSyncRecurrente: Boolean(ev.provider_intent_id || ev.provider_event_id),
      });
    }

    items.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
    return items;
  }, [proofs, billingEvents, subscriber.user_id, subscriber.price_gtq]);

  const runSubscriberAction = async (
    action: string,
    payload: Record<string, unknown>,
    successMsg: string
  ) => {
    setBusyAction(action);
    setError(null);
    try {
      const res = await fetch(`/api/saas/admin/subscribers/${subscriber.user_id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...payload }),
      });
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        throw new Error(body?.error || "No se pudo actualizar el suscriptor.");
      }
      onToast(successMsg);
      await onSaved();
      if (action === "update_details") {
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error actualizando cliente.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedPrice = Math.max(0, Number(priceGtq));
    if (!Number.isFinite(parsedPrice)) {
      setError("Ingresa una tarifa válida (0 o mayor).");
      return;
    }

    const periodIso = periodEndYmd.trim()
      ? `${periodEndYmd.trim()}T23:59:59.000Z`
      : null;

    const trimmedBudget = aiBudgetGtq.trim();
    let parsedBudget: number | null = null;
    if (trimmedBudget !== "") {
      const num = Number(trimmedBudget);
      if (!Number.isFinite(num) || num < 0.5 || num > 500) {
        setError("Ingresa un tope mensual IA entre Q0.50 y Q500.00 (o déjalo vacío para usar el automático).");
        return;
      }
      parsedBudget = Math.round(num * 100) / 100;
    }

    await runSubscriberAction(
      "update_details",
      {
        priceGtq: parsedPrice,
        currentPeriodEnd: periodIso,
        monthlyChatLimit: Math.max(0, Math.round(Number(chatLimit) || 0)),
        monthlyOcrLimit: Math.max(0, Math.round(Number(ocrLimit) || 0)),
        monthlyCoachLimit: Math.max(0, Math.round(Number(coachLimit) || 0)),
        monthlyAiBudgetGtq: parsedBudget,
        customerPhone: customerPhone.trim(),
        customerNit: customerNit.trim().toUpperCase() || "CF",
        adminNotes: adminNotes.trim(),
      },
      `Ficha de ${subscriber.customer_name || subscriber.customer_email} actualizada.`
    );
  };

  const handleInvoiceAction = async (params: {
    source: "card" | "transfer";
    recordId: string;
    taxInvoiceUrl?: string;
    syncFromRecurrente?: boolean;
  }) => {
    const busyKey = `inv:${params.source}:${params.recordId}`;
    setBusyAction(busyKey);
    setError(null);
    try {
      const res = await fetch("/api/saas/admin/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(params),
      });
      const body = (await res.json().catch(() => null)) as {
        taxInvoiceUrl?: string;
        error?: string;
      } | null;
      if (!res.ok) {
        throw new Error(body?.error || "No se pudo actualizar la factura.");
      }
      setEditingInvoiceKey(null);
      setInvoiceDraft("");
      onToast(
        params.syncFromRecurrente
          ? "Factura FEL sincronizada desde Recurrente."
          : body?.taxInvoiceUrl
            ? "Enlace de factura FEL guardado."
            : "Enlace de factura removido."
      );
      await onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error con factura FEL.");
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <FinanceModalFrame
      title={subscriber.customer_name || "Editar suscriptor"}
      subtitle={`${subscriber.customer_email || "Sin correo"} · Registro ${formatShortDateEs(subscriber.created_at)}`}
      onClose={onClose}
      stickyLayout
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-5">
        {error && (
          <div
            role="alert"
            className="rounded-xl border border-danger-line bg-danger-soft px-3 py-2 text-xs text-danger-text"
          >
            {error}
          </div>
        )}

        {/* Quick Operational Actions */}
        <section className="rounded-2xl border border-line bg-surface-soft/50 p-3.5 space-y-2.5">
          <p className="text-xs font-semibold text-ink">Acciones rápidas</p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() =>
                void runSubscriberAction(
                  "grant_days",
                  {
                    days: 30,
                    recordIncome: true,
                    toAccountId: targetAccountId,
                  },
                  `+30 días activados e ingreso registrado para ${subscriber.customer_name || subscriber.customer_email}.`
                )
              }
              className="btn-primary min-h-9 px-3 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Check size={13} aria-hidden="true" />
              <span>+30d + ingreso</span>
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() =>
                void runSubscriberAction(
                  "grant_courtesy",
                  { days: 30 },
                  `Cortesía +30 días activada (sin registrar ingreso) para ${subscriber.customer_name || subscriber.customer_email}.`
                )
              }
              className="btn-secondary min-h-9 px-3 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Gift size={13} aria-hidden="true" />
              <span>Cortesía +30d (Q0)</span>
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() =>
                void runSubscriberAction(
                  "extend_trial",
                  { days: 7 },
                  `Prueba extendida +7 días para ${subscriber.customer_name || subscriber.customer_email}.`
                )
              }
              className="btn-secondary min-h-9 px-3 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <CalendarPlus size={13} aria-hidden="true" />
              <span>+7d prueba</span>
            </button>

            {subscriber.auto_renew && (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() =>
                  void runSubscriberAction(
                    "cancel_auto_renew",
                    {},
                    `Renovación automática en Recurrente cancelada para ${subscriber.customer_name || subscriber.customer_email}.`
                  )
                }
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-warning-line bg-warning-soft px-3 text-xs font-semibold text-warning cursor-pointer disabled:opacity-50"
              >
                <XCircle size={13} aria-hidden="true" />
                <span>Cancelar tarjeta Recurrente</span>
              </button>
            )}

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() =>
                void runSubscriberAction(
                  isSuspended ? "reactivate" : "suspend",
                  {},
                  isSuspended
                    ? "Acceso reactivado."
                    : "Acceso de IA pausado (datos manuales intactos)."
                )
              }
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                isSuspended
                  ? "border-success-line bg-success-soft text-success"
                  : "border-danger-line bg-danger-soft text-danger-text"
              }`}
            >
              {isSuspended ? (
                <PlayCircle size={13} aria-hidden="true" />
              ) : (
                <PauseCircle size={13} aria-hidden="true" />
              )}
              <span>{isSuspended ? "Reactivar" : "Pausar IA"}</span>
            </button>
          </div>
        </section>

        {/* Editable Pricing, Expiration, Quotas & Notes */}
        <form onSubmit={(e) => void handleSaveDetails(e)} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <TextInput
              label="Tarifa mensual (Q · 0 = cortesía)"
              type="number"
              value={priceGtq}
              onChange={setPriceGtq}
              placeholder="100"
            />
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-muted">
                Vigencia pagada hasta (fecha exacta)
              </span>
              <input
                type="date"
                value={periodEndYmd}
                onChange={(e) => setPeriodEndYmd(e.target.value)}
                className="input-field min-h-10 w-full text-xs tabular-nums"
              />
            </label>
          </div>

          <div className="space-y-2.5 rounded-xl border border-line bg-surface-soft/40 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-ink">
                Tope mensual de IA (presupuesto real en GTQ)
              </span>
              <span className="text-[11px] text-subtle tabular-nums">
                Mes actual:{" "}
                <strong className="text-ink">
                  {formatMoney(subscriber.monthly_usage.estimatedCostGtq ?? 0, "GTQ")}
                </strong>{" "}
                /{" "}
                {formatMoney(
                  subscriber.monthly_usage.budgetGtq ??
                    resolveSubscriberMonthlyBudgetGtq(
                      subscriber.effective_tier,
                      subscriber.monthly_ai_budget_gtq
                    ),
                  "GTQ"
                )}{" "}
                ({subscriber.monthly_usage.usagePct ?? 0}%)
                {(subscriber.monthly_usage.totalTokens ?? 0) > 0
                  ? ` · ${formatCompactTokenCount(subscriber.monthly_usage.totalTokens ?? 0)} tok`
                  : ""}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 sm:items-end">
              <TextInput
                label="Tope mensual IA en GTQ (vacío = automático)"
                type="number"
                value={aiBudgetGtq}
                onChange={setAiBudgetGtq}
                placeholder={`Auto (Q${PLAN_AI_BUDGET_GTQ.paid.toFixed(2)} pago / Q${PLAN_AI_BUDGET_GTQ.trial.toFixed(2)} prueba)`}
              />
              <div className="flex flex-wrap items-center gap-1.5 pb-0.5">
                <button
                  type="button"
                  onClick={() => setAiBudgetGtq("")}
                  className="btn-secondary min-h-9 px-2.5 text-[11px] cursor-pointer"
                >
                  Auto
                </button>
                <button
                  type="button"
                  onClick={() => setAiBudgetGtq("5")}
                  className="btn-secondary min-h-9 px-2.5 text-[11px] cursor-pointer"
                >
                  Q5
                </button>
                <button
                  type="button"
                  onClick={() => setAiBudgetGtq("10")}
                  className="btn-secondary min-h-9 px-2.5 text-[11px] cursor-pointer"
                >
                  Q10
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1 border-t border-line/60">
              <span className="text-[11px] font-medium text-muted">
                Límites de referencia por función (solo auditoría)
              </span>
              <button
                type="button"
                onClick={() => {
                  setChatLimit(String(PLAN_AI_LIMITS.paid.chat));
                  setOcrLimit(String(PLAN_AI_LIMITS.paid.ocr));
                  setCoachLimit(String(PLAN_AI_LIMITS.paid.coach));
                }}
                className="text-[11px] font-medium text-primary-bright hover:underline cursor-pointer"
              >
                Restaurar estándar ({PLAN_AI_LIMITS.paid.chat}/{PLAN_AI_LIMITS.paid.ocr}/
                {PLAN_AI_LIMITS.paid.coach})
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <TextInput
                label="Chat / Voz"
                type="number"
                value={chatLimit}
                onChange={setChatLimit}
              />
              <TextInput
                label="OCR Bancario"
                type="number"
                value={ocrLimit}
                onChange={setOcrLimit}
              />
              <TextInput
                label="Coach IA"
                type="number"
                value={coachLimit}
                onChange={setCoachLimit}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <TextInput
              label="WhatsApp (para envío de facturas FEL)"
              type="tel"
              value={customerPhone}
              onChange={setCustomerPhone}
              placeholder="502 5555-1234"
            />
            <TextInput
              label="NIT SAT (por defecto CF)"
              type="text"
              value={customerNit}
              onChange={setCustomerNit}
              placeholder="CF o 1234567-8"
            />
          </div>

          <label className="block space-y-1 text-xs">
            <span className="font-medium text-muted">
              Notas internas (solo visibles para ti)
            </span>
            <textarea
              rows={2}
              maxLength={600}
              value={adminNotes}
              onChange={(e) => setAdminNotes(e.target.value)}
              placeholder="Ej. Precio fundador acordado, beca familiar, prefiere transferencia BI…"
              className="input-field w-full text-xs resize-y"
            />
          </label>

          <div className="flex justify-end">
            <PrimaryButton type="submit" disabled={busyAction !== null}>
              <Save size={13} className="inline mr-1.5" aria-hidden="true" />
              {busyAction === "update_details" ? "Guardando…" : "Guardar cambios"}
            </PrimaryButton>
          </div>
        </form>

        {/* Per-Client Payment & Invoice History */}
        <section className="border-t border-line pt-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-semibold text-ink">
              Historial de pagos y facturas FEL ({clientTimeline.length})
            </h4>
            {subscriber.provider_subscription_id && (
              <span className="inline-flex items-center gap-1 text-[10px] font-mono text-subtle">
                <CreditCard size={11} aria-hidden="true" />
                {subscriber.provider_subscription_id}
              </span>
            )}
          </div>

          {clientTimeline.length === 0 ? (
            <p className="text-xs text-subtle">
              Este cliente aún no tiene pagos por tarjeta ni boletas registradas.
            </p>
          ) : (
            <ul className="space-y-2">
              {clientTimeline.map((item) => {
                const isEditing = editingInvoiceKey === item.key;
                const rowBusy = busyAction === `inv:${item.source}:${item.recordId}`;
                return (
                  <li
                    key={item.key}
                    className="rounded-xl border border-line bg-surface-soft/45 p-3 space-y-2 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-ink truncate">
                          {item.method} ·{" "}
                          <span className="font-mono text-[11px]">{item.reference}</span>
                        </p>
                        <p className="text-[11px] text-subtle tabular-nums">
                          {formatShortDateEs(item.date)} ·{" "}
                          {formatMoney(item.amountGtq, "GTQ")}
                          {item.receiptNumber ? ` · Recibo #${item.receiptNumber}` : ""}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {item.taxInvoiceUrl && (
                          <a
                            href={item.taxInvoiceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-success-line bg-success-soft px-2 text-[11px] font-semibold text-success"
                          >
                            <ExternalLink size={11} aria-hidden="true" />
                            <span>FEL PDF</span>
                          </a>
                        )}
                        {item.canSyncRecurrente && !item.taxInvoiceUrl && (
                          <button
                            type="button"
                            disabled={rowBusy}
                            onClick={() =>
                              void handleInvoiceAction({
                                source: "card",
                                recordId: item.recordId,
                                syncFromRecurrente: true,
                              })
                            }
                            className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-line bg-surface-raised px-2 text-[11px] font-medium text-ink hover:border-line-strong cursor-pointer disabled:opacity-50"
                          >
                            <RefreshCw
                              size={11}
                              className={rowBusy ? "animate-spin" : ""}
                              aria-hidden="true"
                            />
                            <span>Sincronizar FEL</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            if (isEditing) {
                              setEditingInvoiceKey(null);
                              setInvoiceDraft("");
                            } else {
                              setEditingInvoiceKey(item.key);
                              setInvoiceDraft(item.taxInvoiceUrl);
                            }
                          }}
                          className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-line bg-surface-raised px-2 text-[11px] font-medium text-muted hover:text-ink cursor-pointer"
                        >
                          <Link2 size={11} aria-hidden="true" />
                          <span>{item.taxInvoiceUrl ? "Editar FEL" : "Adjuntar FEL"}</span>
                        </button>
                      </div>
                    </div>

                    {isEditing && (
                      <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-line">
                        <input
                          type="url"
                          value={invoiceDraft}
                          onChange={(e) => setInvoiceDraft(e.target.value)}
                          placeholder="https://… enlace PDF de factura FEL SAT"
                          className="input-field flex-1 min-w-[200px] !py-1.5 text-xs"
                        />
                        <button
                          type="button"
                          disabled={rowBusy}
                          onClick={() =>
                            void handleInvoiceAction({
                              source: item.source,
                              recordId: item.recordId,
                              taxInvoiceUrl: invoiceDraft.trim(),
                            })
                          }
                          className="btn-primary min-h-9 px-3 text-xs cursor-pointer disabled:opacity-50"
                        >
                          {rowBusy ? "Guardando…" : "Guardar URL"}
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Danger Zone: Permanent Deletion (Suspended Accounts Only) */}
        {isSuspended && onRequestDelete && (
          <section className="rounded-2xl border border-danger-line/70 bg-danger-soft/25 p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5 min-w-0">
              <p className="text-xs font-semibold text-danger-text">
                Zona de peligro
              </p>
              <p className="text-[11px] text-muted">
                Elimina permanentemente este usuario suspendido y sus datos de prueba.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onRequestDelete(subscriber)}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-danger-line bg-danger-soft px-3 text-xs font-semibold text-danger-text hover:opacity-90 transition cursor-pointer shrink-0"
            >
              <Trash2 size={13} aria-hidden="true" />
              <span>Eliminar cuenta</span>
            </button>
          </section>
        )}
      </div>
    </FinanceModalFrame>
  );
}
