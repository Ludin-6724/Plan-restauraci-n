"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Boxes,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Link2,
  Percent,
  RefreshCw,
} from "lucide-react";
import { formatMoney } from "@/features/finance/types";
import { formatShortDateEs } from "../navigation";
import {
  DEFAULT_FOUNDER_PRICE_GTQ,
  type SaasBillingEventAdminView,
  type SaasSubscriberAdminView,
} from "../types";

interface SaasCardEventsTabProps {
  unclaimedEvents: SaasBillingEventAdminView[];
  regularCardEvents: SaasBillingEventAdminView[];
  subscribers: SaasSubscriberAdminView[];
  busyId: string | null;
  onClaimUnclaimed: (
    event: SaasBillingEventAdminView,
    targetUserId: string
  ) => Promise<void> | void;
  onInvoiceAction: (params: {
    source: "card";
    recordId: string;
    taxInvoiceUrl?: string;
    syncFromRecurrente?: boolean;
  }) => Promise<void> | void;
  onRecordMaintenanceFees?: (
    contractId: string,
    eventId: string
  ) => Promise<void> | void;
}

export function SaasCardEventsTab({
  unclaimedEvents,
  regularCardEvents,
  subscribers,
  busyId,
  onClaimUnclaimed,
  onInvoiceAction,
  onRecordMaintenanceFees,
}: SaasCardEventsTabProps) {
  const [claimTargets, setClaimTargets] = useState<Record<string, string>>({});
  const [editingInvoiceKey, setEditingInvoiceKey] = useState<string | null>(null);
  const [invoiceDraft, setInvoiceDraft] = useState("");

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-line bg-surface-soft/50 px-3.5 py-2.5 text-xs text-muted flex items-start gap-2">
        <CreditCard
          size={14}
          className="text-primary-bright shrink-0 mt-0.5"
          aria-hidden="true"
        />
        <span>
          Los cobros exitosos con tarjeta se acreditan automáticamente en{" "}
          <strong className="text-ink">Cuenta Recurrente</strong> y se marcan para tu
          declaración mensual SAT con su enlace FEL.
        </span>
      </div>

      {/* Unclaimed Pre-Signup Card Payments */}
      {unclaimedEvents.length > 0 && (
        <section className="rounded-xl border border-warning-line bg-warning-soft/25 p-3.5 space-y-3">
          <div className="space-y-0.5">
            <h3 className="text-xs font-semibold text-warning flex items-center gap-1.5">
              <AlertTriangle size={14} aria-hidden="true" />
              <span>
                Pagos con tarjeta sin cuenta vinculada ({unclaimedEvents.length})
              </span>
            </h3>
            <p className="text-[11px] text-muted">
              Estos pagos llegaron antes de que el cliente creara su cuenta o con otro
              correo. Vincúlalo aquí en 1 clic para activar 30 días.
            </p>
          </div>

          <ul className="space-y-2">
            {unclaimedEvents.map((ev) => {
              const busy = busyId === `claim:${ev.id}`;
              return (
                <li
                  key={ev.id}
                  className="rounded-xl border border-line bg-surface-raised p-3 flex flex-wrap items-center justify-between gap-2.5 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="font-semibold text-ink">
                      {ev.customer_email || "Correo no reportado"} ·{" "}
                      <span className="text-success tabular-nums">
                        {formatMoney(ev.amount_gtq ?? DEFAULT_FOUNDER_PRICE_GTQ, "GTQ")}
                      </span>
                    </p>
                    <p className="text-[11px] text-subtle font-mono">
                      {formatShortDateEs(ev.created_at)} · {ev.provider_event_id}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Seleccionar cliente para vincular pago"
                      value={claimTargets[ev.id] ?? ""}
                      onChange={(e) =>
                        setClaimTargets((prev) => ({
                          ...prev,
                          [ev.id]: e.target.value,
                        }))
                      }
                      className="input-field !w-auto min-h-9 !py-1 text-xs max-w-[220px]"
                    >
                      <option value="">Elegir cliente…</option>
                      {subscribers
                        .filter((s) => !s.is_suspended)
                        .map((s) => (
                          <option key={s.user_id} value={s.user_id}>
                            {s.customer_name || s.customer_email} ({s.customer_email})
                          </option>
                        ))}
                    </select>
                    <button
                      type="button"
                      disabled={busy || !claimTargets[ev.id]}
                      onClick={() =>
                        void onClaimUnclaimed(ev, claimTargets[ev.id] ?? "")
                      }
                      className="btn-primary min-h-9 px-3 text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {busy ? "Vinculando…" : "Asignar y activar 30d"}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Recurrente Audit Ledger */}
      <div className="space-y-2">
        <h3 className="text-xs font-semibold text-ink">
          Historial unificado de cobros Recurrente ({regularCardEvents.length})
        </h3>

        {regularCardEvents.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line bg-surface-soft/35 px-4 py-7 text-center space-y-1.5">
            <p className="text-sm font-semibold text-ink">
              Aún no hay cobros con tarjeta registrados
            </p>
            <p className="text-xs text-muted max-w-md mx-auto leading-relaxed">
              En cuanto un cliente pague con tarjeta desde «Mi Plan» o una app SaaS
              conectada, aparecerá aquí con su desglose de comisiones, enlace FEL y
              saldo en Cuenta Recurrente.
            </p>
          </div>
        ) : (
          <ul className="space-y-2">
            {regularCardEvents.map((ev) => {
              const invKey = `card:${ev.id}`;
              const isEditingInv = editingInvoiceKey === invKey;
              const invBusy = busyId === `inv:card:${ev.id}`;
              const feeBusy = busyId === `fees:${ev.id}`;
              const isMaintenance = ev.source_scope === "maintenance";
              const isSuccess =
                (ev.status === "processed" || ev.status === "claimed") &&
                (ev.event_type.includes("succeeded") ||
                  ev.event_type === "checkout.completed");
              const isFailed =
                ev.status === "failed" || ev.event_type.includes("failed");
              const hasFees = Boolean(ev.total_fees_gtq && ev.total_fees_gtq > 0);

              return (
                <li
                  key={ev.id}
                  className="rounded-xl border border-line bg-surface-soft/45 p-3 space-y-2 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-ink truncate">
                          {ev.customer_name || ev.customer_email || "Sin cliente"}
                        </span>
                        {ev.source_app_label && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-raised px-2 py-0.5 text-[10px] font-medium text-muted">
                            <Boxes size={10} aria-hidden="true" />
                            {ev.source_app_label}
                          </span>
                        )}
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                            isSuccess
                              ? "border-success-line bg-success-soft text-success"
                              : isFailed
                                ? "border-danger-line bg-danger-soft text-danger-text"
                                : "border-line bg-surface-raised text-muted"
                          }`}
                        >
                          {isSuccess ? "Cobrado" : ev.event_type}
                        </span>
                        {ev.receipt_number && (
                          <span className="font-mono text-[10px] text-subtle">
                            #{ev.receipt_number}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-subtle tabular-nums">
                        {formatShortDateEs(ev.created_at)}
                        {ev.card_label ? ` · ${ev.card_label}` : ""}
                        {ev.customer_email ? ` · ${ev.customer_email}` : ""}
                        {ev.error_message ? ` · ${ev.error_message}` : ""}
                      </p>
                      {hasFees && ev.amount_gtq !== null && (
                        <p className="text-[11px] text-muted tabular-nums flex flex-wrap items-center gap-x-2 gap-y-0.5 pt-0.5">
                          <span>
                            Bruto SAT:{" "}
                            <strong className="text-ink">
                              {formatMoney(ev.amount_gtq, ev.currency || "GTQ")}
                            </strong>
                          </span>
                          {ev.gateway_fee_gtq ? (
                            <span
                              className="text-subtle"
                              title="Comisión de pasarela de tarjeta cobrada por Recurrente (ej. 4.5% + Q2.00 en GTQ)"
                            >
                              Pasarela Recurrente −{formatMoney(ev.gateway_fee_gtq, "GTQ")}
                            </span>
                          ) : null}
                          {ev.fel_fee_gtq ? (
                            <span
                              className="text-subtle"
                              title="Tarifa de certificación automática de factura FEL con INFILE"
                            >
                              FEL INFILE −{formatMoney(ev.fel_fee_gtq, "GTQ")}
                            </span>
                          ) : null}
                          {ev.net_amount_gtq !== null && ev.net_amount_gtq !== undefined && (
                            <span className="text-success font-semibold">
                              Neto {formatMoney(ev.net_amount_gtq, ev.currency || "GTQ")}
                            </span>
                          )}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0 tabular-nums">
                      {ev.amount_gtq !== null && (
                        <span className="font-semibold text-ink">
                          {formatMoney(ev.amount_gtq, ev.currency || "GTQ")}
                        </span>
                      )}
                      {ev.tax_invoice_url && (
                        <a
                          href={ev.tax_invoice_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-success-line bg-success-soft px-2.5 text-[11px] font-semibold text-success"
                        >
                          <ExternalLink size={11} aria-hidden="true" />
                          <span>FEL PDF</span>
                        </a>
                      )}
                      {isMaintenance && hasFees && ev.contract_id && onRecordMaintenanceFees && (
                        ev.fee_recorded ? (
                          <span className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-success-line/60 bg-success-soft/45 px-2 text-[11px] font-medium text-success">
                            <CheckCircle2 size={11} aria-hidden="true" />
                            <span>Comisiones descontadas</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={feeBusy}
                            onClick={() =>
                              void onRecordMaintenanceFees(ev.contract_id!, ev.id)
                            }
                            className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-warning-line bg-warning-soft/70 px-2.5 text-[11px] font-semibold text-warning hover:opacity-90 cursor-pointer disabled:opacity-50"
                          >
                            <Percent size={11} aria-hidden="true" />
                            <span>
                              {feeBusy
                                ? "Registrando…"
                                : `Descontar ${formatMoney(ev.total_fees_gtq ?? 0, "GTQ")}`}
                            </span>
                          </button>
                        )
                      )}
                      {!isMaintenance && isSuccess && !ev.tax_invoice_url && (
                        <button
                          type="button"
                          disabled={invBusy}
                          onClick={() =>
                            void onInvoiceAction({
                              source: "card",
                              recordId: ev.id,
                              syncFromRecurrente: true,
                            })
                          }
                          className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-line bg-surface-raised px-2 text-[11px] font-medium text-ink hover:border-line-strong cursor-pointer disabled:opacity-50"
                        >
                          <RefreshCw
                            size={11}
                            className={invBusy ? "animate-spin" : ""}
                            aria-hidden="true"
                          />
                          <span>Sincronizar FEL</span>
                        </button>
                      )}
                      {!isMaintenance && isSuccess && (
                        <button
                          type="button"
                          onClick={() => {
                            if (isEditingInv) {
                              setEditingInvoiceKey(null);
                              setInvoiceDraft("");
                            } else {
                              setEditingInvoiceKey(invKey);
                              setInvoiceDraft(ev.tax_invoice_url || "");
                            }
                          }}
                          className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-line bg-surface-raised px-2 text-[11px] font-medium text-muted hover:text-ink cursor-pointer"
                        >
                          <Link2 size={11} aria-hidden="true" />
                          <span>{ev.tax_invoice_url ? "Editar FEL" : "Adjuntar FEL"}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {!isMaintenance && isEditingInv && (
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
                          await onInvoiceAction({
                            source: "card",
                            recordId: ev.id,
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
    </div>
  );
}
