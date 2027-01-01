"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Boxes,
  Check,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Eye,
  Landmark,
  Link2,
  Percent,
  RefreshCw,
  X,
} from "lucide-react";
import {
  formatAccountDisplayName,
  formatMoney,
  type FinanceAccountWithCycle,
} from "@/features/finance/types";
import {
  DEFAULT_FOUNDER_PRICE_GTQ,
  type FinancePaymentProofWithCustomer,
  type SaasBillingEventAdminView,
  type SaasSubscriberAdminView,
} from "../types";
import {
  formatGuatemalaShortDateEs,
  formatMonthShortEs,
  type SaasSystemScope,
  type UnifiedPaymentChannel,
  type UnifiedPaymentItem,
} from "../utils/saas-hub-metrics";

interface SaasUnifiedPaymentsTabProps {
  payments: UnifiedPaymentItem[];
  pendingProofs: FinancePaymentProofWithCustomer[];
  unclaimedEvents: SaasBillingEventAdminView[];
  subscribers: SaasSubscriberAdminView[];
  liquidAccounts: FinanceAccountWithCycle[];
  targetAccountId: string;
  onTargetAccountChange: (accountId: string) => void;
  selectedScope: SaasSystemScope;
  selectedMonth: string;
  busyId: string | null;
  onInspectProof: (proof: FinancePaymentProofWithCustomer) => void;
  onReviewProof: (
    proof: FinancePaymentProofWithCustomer,
    decision: "approve" | "reject",
    rejectNote: string
  ) => Promise<void> | void;
  onClaimUnclaimed: (
    event: SaasBillingEventAdminView,
    targetUserId: string
  ) => Promise<void> | void;
  onInvoiceAction: (params: {
    source: "card" | "transfer";
    recordId: string;
    taxInvoiceUrl?: string;
    syncFromRecurrente?: boolean;
  }) => Promise<void> | void;
  onRecordMaintenanceFees: (
    contractId: string,
    eventId: string
  ) => Promise<void> | void;
}

export function SaasUnifiedPaymentsTab({
  payments,
  pendingProofs,
  unclaimedEvents,
  subscribers,
  liquidAccounts,
  targetAccountId,
  onTargetAccountChange,
  selectedScope,
  selectedMonth,
  busyId,
  onInspectProof,
  onReviewProof,
  onClaimUnclaimed,
  onInvoiceAction,
  onRecordMaintenanceFees,
}: SaasUnifiedPaymentsTabProps) {
  const [periodMode, setPeriodMode] = useState<"month" | "all">("month");
  const [channelFilter, setChannelFilter] = useState<
    "all" | UnifiedPaymentChannel
  >("all");
  const [showTechnicalEvents, setShowTechnicalEvents] = useState(false);

  const [rejectNotes, setRejectNotes] = useState<Record<string, string>>({});
  const [claimTargets, setClaimTargets] = useState<Record<string, string>>({});
  const [editingInvoiceKey, setEditingInvoiceKey] = useState<string | null>(null);
  const [invoiceDraft, setInvoiceDraft] = useState("");

  const showPendingProofs =
    (selectedScope === "all" || selectedScope === "colibri") &&
    pendingProofs.length > 0;
  const showUnclaimed =
    (selectedScope === "all" || selectedScope === "colibri") &&
    unclaimedEvents.length > 0;

  const technicalCount = useMemo(
    () =>
      payments.filter(
        (p) =>
          !p.isMonetary &&
          (periodMode === "all" || p.monthKeyGt === selectedMonth)
      ).length,
    [payments, periodMode, selectedMonth]
  );

  const ledgerRows = useMemo(() => {
    return payments.filter((p) => {
      // Pending proofs and unclaimed events are already highlighted in the priority queue above
      if (p.source === "colibri_proof" && p.status === "pending") return false;
      if (p.status === "unclaimed") return false;
      if (!showTechnicalEvents && !p.isMonetary) return false;
      if (periodMode === "month" && p.monthKeyGt !== selectedMonth) return false;
      if (channelFilter !== "all" && p.channel !== channelFilter) return false;
      return true;
    });
  }, [payments, showTechnicalEvents, periodMode, selectedMonth, channelFilter]);

  const ledgerTotals = useMemo(() => {
    let gross = 0;
    let fees = 0;
    let net = 0;
    let paidCount = 0;
    for (const row of ledgerRows) {
      if (!row.countsAsCollected) continue;
      gross += row.grossGtq;
      fees += row.totalFeesGtq;
      net += row.netGtq;
      paidCount += 1;
    }
    return {
      paidCount,
      gross: Math.round(gross * 100) / 100,
      fees: Math.round(fees * 100) / 100,
      net: Math.round(net * 100) / 100,
    };
  }, [ledgerRows]);

  const monthLabel = formatMonthShortEs(selectedMonth);

  return (
    <div className="space-y-4">
      {/* Priority Action Queue 1: Pending Bank Transfer Proofs */}
      {showPendingProofs && (
        <section className="rounded-xl border border-warning-line bg-warning-soft/20 p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-warning flex items-center gap-1.5">
              <Landmark size={14} aria-hidden="true" />
              <span>
                Boletas de transferencia pendientes de aprobar ({pendingProofs.length})
              </span>
            </h3>
            {liquidAccounts.length > 0 && (
              <label className="flex items-center gap-2 text-[11px] text-muted">
                <span>Acreditar en:</span>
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
              </label>
            )}
          </div>

          <ul className="space-y-2.5">
            {pendingProofs.map((proof) => {
              const busy = busyId === proof.id;
              return (
                <li
                  key={proof.id}
                  className="rounded-xl border border-line bg-surface-raised p-3 space-y-2.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      {proof.signed_receipt_url ? (
                        <button
                          type="button"
                          onClick={() => onInspectProof(proof)}
                          aria-label={`Ampliar captura de boleta ${proof.reference_number}`}
                          className="group relative h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-line bg-surface-soft cursor-pointer"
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
                        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-dashed border-line bg-surface-soft text-[10px] text-subtle text-center px-1">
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
                        {proof.ocr_summary && (
                          <p className="text-[11px] text-subtle">{proof.ocr_summary}</p>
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

                    <div className="text-right shrink-0 space-y-1 tabular-nums">
                      <p className="text-base font-bold text-success">
                        {formatMoney(proof.amount_gtq, "GTQ")}
                      </p>
                      {proof.signed_receipt_url && (
                        <button
                          type="button"
                          onClick={() => onInspectProof(proof)}
                          className="inline-flex min-h-7 items-center gap-1 rounded-lg border border-line bg-surface-soft px-2 text-[11px] font-medium text-ink hover:border-line-strong cursor-pointer"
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
                      placeholder="Motivo opcional si rechazas…"
                      className="input-field !py-1.5 text-xs flex-1 min-w-[180px]"
                    />
                    <div className="flex items-center gap-2 shrink-0">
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
                        className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-danger-line bg-danger-soft px-3 text-xs font-semibold text-danger-text cursor-pointer disabled:opacity-50"
                      >
                        <X size={13} aria-hidden="true" />
                        Rechazar
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void onReviewProof(proof, "approve", "")}
                        className="btn-primary min-h-9 !py-1 !px-3.5 text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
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
        </section>
      )}

      {/* Priority Action Queue 2: Unclaimed Recurrente Card Payments */}
      {showUnclaimed && (
        <section className="rounded-xl border border-warning-line bg-warning-soft/20 p-3.5 space-y-2.5">
          <div className="space-y-0.5">
            <h3 className="text-xs font-semibold text-warning flex items-center gap-1.5">
              <AlertTriangle size={14} aria-hidden="true" />
              <span>
                Pagos con tarjeta sin cuenta vinculada ({unclaimedEvents.length})
              </span>
            </h3>
            <p className="text-[11px] text-muted">
              Vincúlalos a su cliente en 1 clic para activar 30 días.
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
                      {formatGuatemalaShortDateEs(ev.created_at)} · {ev.provider_event_id}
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

      {/* Ledger Filters + Scoped Totals */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {/* Period toggle */}
          <div className="inline-flex rounded-xl border border-line bg-surface-soft p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setPeriodMode("month")}
              className={`min-h-7 rounded-lg px-2.5 font-medium transition cursor-pointer ${
                periodMode === "month"
                  ? "bg-surface-raised text-ink border border-line"
                  : "text-muted hover:text-ink"
              }`}
            >
              Solo {monthLabel}
            </button>
            <button
              type="button"
              onClick={() => setPeriodMode("all")}
              className={`min-h-7 rounded-lg px-2.5 font-medium transition cursor-pointer ${
                periodMode === "all"
                  ? "bg-surface-raised text-ink border border-line"
                  : "text-muted hover:text-ink"
              }`}
            >
              Todo el historial
            </button>
          </div>

          {/* Channel filter */}
          {(
            [
              ["all", "Todos"],
              ["card", "Tarjeta Recurrente"],
              ["transfer", "Transferencias"],
              ["manual", "Manuales"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setChannelFilter(key)}
              className={`min-h-8 rounded-full border px-3 text-[11px] font-medium transition cursor-pointer ${
                channelFilter === key
                  ? "border-primary bg-primary/14 text-primary-bright font-semibold"
                  : "border-line bg-surface-soft text-muted hover:text-ink hover:border-line-strong"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {technicalCount > 0 && (
          <label className="inline-flex items-center gap-1.5 text-[11px] text-subtle cursor-pointer select-none">
            <input
              type="checkbox"
              checked={showTechnicalEvents}
              onChange={(e) => setShowTechnicalEvents(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-line accent-primary"
            />
            <span>Eventos técnicos ({technicalCount})</span>
          </label>
        )}
      </div>

      {/* Live Financial Summary Bar for Current Ledger Filter */}
      <div className="rounded-xl border border-line bg-surface-soft/50 px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 tabular-nums">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted">
          <span className="inline-flex items-center gap-1.5 text-ink font-semibold">
            <CreditCard size={13} className="text-primary-bright" aria-hidden="true" />
            <span>
              {ledgerTotals.paidCount}{" "}
              {ledgerTotals.paidCount === 1 ? "cobro confirmado" : "cobros confirmados"}
            </span>
          </span>
          <span>
            Bruto SAT:{" "}
            <strong className="text-ink">
              {formatMoney(ledgerTotals.gross, "GTQ")}
            </strong>
          </span>
          {ledgerTotals.fees > 0 && (
            <span>
              Comisiones:{" "}
              <strong className="text-warning">
                −{formatMoney(ledgerTotals.fees, "GTQ")}
              </strong>
            </span>
          )}
          <span>
            Neto real:{" "}
            <strong className="text-success">
              {formatMoney(ledgerTotals.net, "GTQ")}
            </strong>
          </span>
        </div>

        <span className="text-[11px] text-subtle">
          {periodMode === "month"
            ? `Período ${monthLabel} (hora GT)`
            : "Historial consolidado"}
        </span>
      </div>

      {/* Unified Payments List */}
      {ledgerRows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line bg-surface-soft/35 px-4 py-8 text-center space-y-2">
          <p className="text-sm font-semibold text-ink">
            {periodMode === "month"
              ? `No hay cobros registrados en ${monthLabel} con este filtro`
              : "Aún no hay cobros registrados"}
          </p>
          <p className="text-xs text-muted max-w-md mx-auto leading-relaxed">
            Aquí se consolidan automáticamente los cobros con tarjeta de Colibrí
            Finanzas, Granja la Bendición, transferencias aprobadas y pagos manuales.
          </p>
          {periodMode === "month" && (
            <button
              type="button"
              onClick={() => setPeriodMode("all")}
              className="btn-secondary min-h-9 px-3.5 text-xs cursor-pointer"
            >
              Ver todo el historial
            </button>
          )}
        </div>
      ) : (
        <ul className="space-y-2">
          {ledgerRows.map((item) => {
            const isCardColibri = item.source === "colibri_card";
            const isCardMaint = item.source === "maintenance_card";
            const isProof = item.source === "colibri_proof";
            const invSource: "card" | "transfer" | null = isCardColibri
              ? "card"
              : isProof
                ? "transfer"
                : null;
            const rawRecordId = isProof
              ? item.proof?.id ?? ""
              : item.billingEvent?.id ?? "";
            const invKey = invSource ? `${invSource}:${rawRecordId}` : "";
            const isEditingInv = Boolean(invKey && editingInvoiceKey === invKey);
            const invBusy = Boolean(invKey && busyId === `inv:${invKey}`);
            const feeBusy = Boolean(
              item.billingEvent && busyId === `fees:${item.billingEvent.id}`
            );

            const statusBadge =
              item.status === "paid"
                ? {
                    label: "Cobrado",
                    cls: "border-success-line bg-success-soft text-success",
                  }
                : item.status === "failed" || item.status === "rejected"
                  ? {
                      label: item.status === "rejected" ? "Rechazado" : "Fallido",
                      cls: "border-danger-line bg-danger-soft text-danger-text",
                    }
                  : {
                      label: item.billingEvent?.event_type || "Evento",
                      cls: "border-line bg-surface-raised text-muted",
                    };

            return (
              <li
                key={item.id}
                className="rounded-xl border border-line bg-surface-soft/45 p-3 space-y-2 text-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-2.5">
                  <div className="min-w-0 space-y-1 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-ink truncate">
                        {item.customerName}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-raised px-2 py-0.5 text-[10px] font-medium text-muted">
                        {isCardMaint && <Boxes size={10} aria-hidden="true" />}
                        <span>{item.systemLabel}</span>
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusBadge.cls}`}
                      >
                        {statusBadge.label}
                      </span>
                      <span className="rounded-full border border-line bg-surface-soft px-2 py-0.5 text-[10px] text-subtle">
                        {item.channelLabel}
                      </span>
                      {item.receiptNumber && (
                        <span className="font-mono text-[10px] text-subtle">
                          #{item.receiptNumber}
                        </span>
                      )}
                    </div>

                    <p className="text-[11px] text-subtle tabular-nums">
                      {formatGuatemalaShortDateEs(item.createdAt)}
                      {item.customerEmail ? ` · ${item.customerEmail}` : ""}
                      {item.reference ? ` · ${item.reference}` : ""}
                      {item.errorMessage ? ` · ${item.errorMessage}` : ""}
                    </p>

                    {item.countsAsCollected && item.totalFeesGtq > 0 && (
                      <p className="text-[11px] text-muted tabular-nums flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                        <span>
                          Bruto SAT:{" "}
                          <strong className="text-ink">
                            {formatMoney(item.grossGtq, item.currency)}
                          </strong>
                        </span>
                        {item.gatewayFeeGtq > 0 && (
                          <span title="Comisión de pasarela cobrada por Recurrente">
                            Pasarela −{formatMoney(item.gatewayFeeGtq, "GTQ")}
                          </span>
                        )}
                        {item.felFeeGtq > 0 && (
                          <span title="Tarifa de certificación automática FEL INFILE">
                            FEL INFILE −{formatMoney(item.felFeeGtq, "GTQ")}
                          </span>
                        )}
                        <span className="font-semibold text-success">
                          Neto {formatMoney(item.netGtq, item.currency)}
                        </span>
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0 tabular-nums">
                    {item.isMonetary && item.grossGtq > 0 && (
                      <span className="text-sm font-bold text-ink">
                        {formatMoney(item.grossGtq, item.currency)}
                      </span>
                    )}

                    {isProof && item.proof?.signed_receipt_url && (
                      <button
                        type="button"
                        onClick={() => onInspectProof(item.proof!)}
                        className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-line bg-surface-raised px-2 text-[11px] font-medium text-primary-bright hover:border-line-strong cursor-pointer"
                      >
                        <Eye size={11} aria-hidden="true" />
                        <span>Foto</span>
                      </button>
                    )}

                    {item.invoiceUrl && (
                      <a
                        href={item.invoiceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-success-line bg-success-soft px-2.5 text-[11px] font-semibold text-success"
                      >
                        <ExternalLink size={11} aria-hidden="true" />
                        <span>FEL PDF</span>
                      </a>
                    )}

                    {isCardMaint &&
                      item.totalFeesGtq > 0 &&
                      item.contractId &&
                      item.billingEvent &&
                      (item.feeRecorded ? (
                        <span className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-success-line/60 bg-success-soft/45 px-2 text-[11px] font-medium text-success">
                          <CheckCircle2 size={11} aria-hidden="true" />
                          <span>Comisiones descontadas</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={feeBusy}
                          onClick={() =>
                            void onRecordMaintenanceFees(
                              item.contractId!,
                              item.billingEvent!.id
                            )
                          }
                          className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-warning-line bg-warning-soft/70 px-2.5 text-[11px] font-semibold text-warning cursor-pointer disabled:opacity-50"
                        >
                          <Percent size={11} aria-hidden="true" />
                          <span>
                            {feeBusy
                              ? "Registrando…"
                              : `Descontar ${formatMoney(item.totalFeesGtq, "GTQ")}`}
                          </span>
                        </button>
                      ))}

                    {isCardColibri && item.status === "paid" && !item.invoiceUrl && (
                      <button
                        type="button"
                        disabled={invBusy}
                        onClick={() =>
                          void onInvoiceAction({
                            source: "card",
                            recordId: rawRecordId,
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

                    {invSource && item.status === "paid" && (
                      <button
                        type="button"
                        onClick={() => {
                          if (isEditingInv) {
                            setEditingInvoiceKey(null);
                            setInvoiceDraft("");
                          } else {
                            setEditingInvoiceKey(invKey);
                            setInvoiceDraft(item.invoiceUrl || "");
                          }
                        }}
                        className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-line bg-surface-raised px-2 text-[11px] font-medium text-muted hover:text-ink cursor-pointer"
                      >
                        <Link2 size={11} aria-hidden="true" />
                        <span>{item.invoiceUrl ? "Editar FEL" : "Adjuntar FEL"}</span>
                      </button>
                    )}
                  </div>
                </div>

                {invSource && isEditingInv && (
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
                          source: invSource,
                          recordId: rawRecordId,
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
  );
}
