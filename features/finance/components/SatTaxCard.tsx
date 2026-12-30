"use client";

import { useState } from "react";
import {
  ArrowRightLeft,
  Building2,
  CheckCircle2,
  ChevronDown,
  Clock,
  ExternalLink,
  FileCheck2,
  FileText,
  Landmark,
  Loader2,
  Settings2,
  Upload,
} from "lucide-react";
import { GlassCard } from "@/components/ui/Glass";
import { formatPeriodMonthLabelEs } from "../engine/sat-tax-summary";
import {
  formatMoney,
  SAT_TAX_REGIME_LABELS,
  type FinanceAccountWithCycle,
  type FinanceSatDeclaration,
  type FinanceSatOverview,
} from "../types";
import {
  SatDeclarationPaymentModal,
  type SaveSatDeclarationPayload,
} from "./SatDeclarationPaymentModal";

export interface SatTaxCardProps {
  satOverview: FinanceSatOverview;
  liquidAccounts: FinanceAccountWithCycle[];
  today: string;
  saving: boolean;
  onSaveDeclaration: (payload: SaveSatDeclarationPayload) => Promise<void>;
  onWithdrawFromRecurrente: (params: {
    recurrenteAccountId: string;
    amountGtq: number;
  }) => void;
  onEnsureRecurrenteAccount: () => Promise<void>;
  onOpenPreferences: () => void;
}

export function SatTaxCard({
  satOverview,
  liquidAccounts,
  today,
  saving,
  onSaveDeclaration,
  onWithdrawFromRecurrente,
  onEnsureRecurrenteAccount,
  onOpenPreferences,
}: SatTaxCardProps) {
  const showPrevAlert =
    satOverview.previousMonth.status === "pending" &&
    (satOverview.previousMonth.totalInvoicedGtq > 0 || satOverview.enabled);
  const [selectedPeriod, setSelectedPeriod] = useState<"current" | "previous">(
    showPrevAlert && Number(today.slice(8, 10)) <= 10 ? "previous" : "current"
  );
  const [declareTarget, setDeclareTarget] = useState<{
    periodMonth: string;
    periodLabel: string;
    totalInvoicedGtq: number;
    taxRatePct: number;
    estimatedTaxGtq: number;
    existingDeclaration: FinanceSatDeclaration | null;
  } | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [creatingRecurrente, setCreatingRecurrente] = useState(false);

  const activeSummary =
    selectedPeriod === "previous"
      ? satOverview.previousMonth
      : satOverview.currentMonth;

  const bankAccounts = liquidAccounts.filter(
    (a) => a.id !== satOverview.recurrenteAccountId
  );

  const archivedDeclarations = satOverview.recentDeclarations.filter(
    (d) =>
      d.status === "paid" ||
      d.status === "declared" ||
      Boolean(d.receipt_storage_path)
  );

  const openDeclareModal = () => {
    setDeclareTarget({
      periodMonth: activeSummary.periodMonth,
      periodLabel: activeSummary.periodLabel,
      totalInvoicedGtq: activeSummary.totalInvoicedGtq,
      taxRatePct: activeSummary.taxRatePct,
      estimatedTaxGtq: activeSummary.estimatedTaxGtq,
      existingDeclaration: activeSummary.declaration,
    });
  };

  const openArchiveEditModal = (decl: FinanceSatDeclaration) => {
    setDeclareTarget({
      periodMonth: decl.period_month,
      periodLabel: formatPeriodMonthLabelEs(decl.period_month),
      totalInvoicedGtq: decl.total_invoiced_gtq,
      taxRatePct: decl.tax_rate_pct,
      estimatedTaxGtq: decl.estimated_tax_gtq,
      existingDeclaration: decl,
    });
  };

  const handleCreateRecurrente = async () => {
    setCreatingRecurrente(true);
    try {
      await onEnsureRecurrenteAccount();
    } finally {
      setCreatingRecurrente(false);
    }
  };

  const statusBadge =
    activeSummary.status === "paid"
      ? {
          label: "Impuesto pagado",
          cls: "border-success-line bg-success-soft text-success",
          icon: CheckCircle2,
        }
      : activeSummary.status === "declared"
        ? {
            label: "Declarado SAT",
            cls: "border-success-line bg-success-soft text-success",
            icon: FileCheck2,
          }
        : {
            label: "Pendiente declarar",
            cls: "border-warning-line bg-warning-soft text-warning",
            icon: Clock,
          };
  const StatusIcon = statusBadge.icon;
  const activeReceiptId =
    activeSummary.declaration?.receipt_storage_path &&
    activeSummary.declaration?.id
      ? activeSummary.declaration.id
      : null;

  return (
    <GlassCard className="space-y-3.5 border-line-strong">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-ink inline-flex items-center gap-1.5">
              <Building2
                size={15}
                className="text-primary-bright shrink-0"
                aria-hidden="true"
              />
              <span>Cierre SAT · Facturación mensual</span>
            </h3>
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusBadge.cls}`}
            >
              <StatusIcon size={11} aria-hidden="true" />
              <span>{statusBadge.label}</span>
            </span>
          </div>
          <p className="text-[11px] text-subtle">
            {SAT_TAX_REGIME_LABELS[satOverview.regime]} · Solo suma ingresos marcados como
            facturados (desarrollos + suscripciones).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex rounded-xl border border-line bg-surface-soft p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setSelectedPeriod("current")}
              className={`min-h-8 rounded-lg px-2.5 font-medium transition cursor-pointer ${
                selectedPeriod === "current"
                  ? "bg-surface-raised text-ink font-semibold"
                  : "text-muted hover:text-ink"
              }`}
            >
              {satOverview.currentMonth.periodLabel}
            </button>
            <button
              type="button"
              onClick={() => setSelectedPeriod("previous")}
              className={`min-h-8 rounded-lg px-2.5 font-medium transition cursor-pointer inline-flex items-center gap-1 ${
                selectedPeriod === "previous"
                  ? "bg-surface-raised text-ink font-semibold"
                  : "text-muted hover:text-ink"
              }`}
            >
              <span>{satOverview.previousMonth.periodLabel}</span>
              {showPrevAlert && (
                <span
                  className="h-1.5 w-1.5 rounded-full bg-warning"
                  aria-label="Mes anterior pendiente"
                />
              )}
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenPreferences}
            aria-label="Configurar impuestos SAT y Cuenta Recurrente"
            title="Configurar SAT y Recurrente"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-surface-soft text-muted hover:text-ink hover:border-line-strong transition cursor-pointer"
          >
            <Settings2 size={14} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* 3-Metric Strip */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 tabular-nums">
        {/* Invoiced Revenue Breakdown */}
        <div className="rounded-xl border border-line bg-surface-soft/50 p-3 space-y-1">
          <p className="text-[11px] font-medium text-muted">
            Facturado ({activeSummary.periodLabel})
          </p>
          <p className="text-lg font-bold text-ink">
            {formatMoney(activeSummary.totalInvoicedGtq, "GTQ")}
          </p>
          <p className="text-[11px] text-subtle leading-snug">
            Desarrollos {formatMoney(activeSummary.invoicedDevelopmentsGtq, "GTQ")} ·
            Suscripciones {formatMoney(activeSummary.invoicedSubscriptionsGtq, "GTQ")}
            {activeSummary.invoicedOtherGtq > 0
              ? ` · Otros ${formatMoney(activeSummary.invoicedOtherGtq, "GTQ")}`
              : ""}
          </p>
          {activeSummary.uninvoicedIncomeGtq > 0 && (
            <p className="text-[10px] text-subtle">
              Excluidos sin factura:{" "}
              {formatMoney(activeSummary.uninvoicedIncomeGtq, "GTQ")}
            </p>
          )}
        </div>

        {/* Estimated SAT Tax + Receipt Upload */}
        <div className="rounded-xl border border-line bg-surface-soft/50 p-3 space-y-1.5">
          <p className="text-[11px] font-medium text-muted">
            Impuesto SAT estimado ({activeSummary.taxRatePct}%)
          </p>
          <p className="text-lg font-bold text-primary-bright">
            {formatMoney(
              activeSummary.paidTaxGtq !== null
                ? activeSummary.paidTaxGtq
                : activeSummary.estimatedTaxGtq,
              "GTQ"
            )}
          </p>
          <div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5">
            <span className="text-[10px] text-subtle">
              {activeSummary.satFormReference
                ? `Form. ${activeSummary.satFormReference}`
                : activeSummary.totalInvoicedGtq === 0
                  ? "Declaración a cero si no facturaste"
                  : "Se declara a fin de mes en Declaraguate"}
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {activeReceiptId && (
                <a
                  href={`/api/finance/sat-declarations/${activeReceiptId}/receipt`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-success-line bg-success-soft px-2 text-[11px] font-semibold text-success hover:opacity-90 transition"
                >
                  <ExternalLink size={11} aria-hidden="true" />
                  <span>Comprobante</span>
                </a>
              )}
              <button
                type="button"
                onClick={openDeclareModal}
                className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-primary/40 bg-primary/12 px-2.5 text-[11px] font-semibold text-primary-bright hover:bg-primary hover:text-on-primary transition cursor-pointer"
              >
                {activeSummary.status === "pending" ? (
                  <>
                    <Upload size={11} aria-hidden="true" />
                    <span>Declarar / Subir pago</span>
                  </>
                ) : (
                  <>
                    <FileCheck2 size={12} aria-hidden="true" />
                    <span>{activeReceiptId ? "Editar" : "Subir comprobante"}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Recurrente Holding Account */}
        <div className="rounded-xl border border-line bg-surface-soft/50 p-3 space-y-1.5">
          <p className="text-[11px] font-medium text-muted inline-flex items-center gap-1">
            <Landmark size={12} className="text-primary-bright" aria-hidden="true" />
            <span>
              {satOverview.recurrenteAccountName || "Cuenta Recurrente"}
            </span>
          </p>
          {satOverview.recurrenteAccountId ? (
            <>
              <p className="text-lg font-bold text-ink">
                {formatMoney(satOverview.recurrentePendingWithdrawalGtq, "GTQ")}
              </p>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <span className="text-[10px] text-subtle">
                  Saldo neto listo para retirar
                </span>
                <button
                  type="button"
                  disabled={satOverview.recurrentePendingWithdrawalGtq <= 0}
                  onClick={() =>
                    onWithdrawFromRecurrente({
                      recurrenteAccountId: satOverview.recurrenteAccountId!,
                      amountGtq: satOverview.recurrentePendingWithdrawalGtq,
                    })
                  }
                  className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-line bg-surface-raised px-2.5 text-[11px] font-semibold text-ink hover:border-primary/50 hover:text-primary-bright transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <ArrowRightLeft size={12} aria-hidden="true" />
                  <span>Retirar a banco</span>
                </button>
              </div>
            </>
          ) : (
            <div className="space-y-1.5 pt-0.5">
              <p className="text-[11px] text-subtle leading-snug">
                Abre una cuenta temporal para separar el dinero de Recurrente hasta
                retirarlo a tu banco.
              </p>
              <button
                type="button"
                disabled={creatingRecurrente || saving}
                onClick={() => void handleCreateRecurrente()}
                className="btn-secondary min-h-8 !py-1 !px-2.5 text-[11px] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {creatingRecurrente ? (
                  <Loader2 size={12} className="animate-spin" aria-hidden="true" />
                ) : (
                  <Landmark size={12} aria-hidden="true" />
                )}
                <span>Abrir Cuenta Recurrente</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Archived Monthly SAT Declarations & Payment Proofs */}
      {archivedDeclarations.length > 0 && (
        <div className="border-t border-line pt-2.5 space-y-2">
          <button
            type="button"
            aria-expanded={historyOpen}
            onClick={() => setHistoryOpen((v) => !v)}
            className="inline-flex min-h-8 items-center gap-1.5 text-[11px] font-semibold text-muted hover:text-ink transition cursor-pointer"
          >
            <FileText size={13} aria-hidden="true" />
            <span>
              Registro de declaraciones y pagos SAT ({archivedDeclarations.length})
            </span>
            <ChevronDown
              size={13}
              className={`transition-transform ${historyOpen ? "rotate-180" : ""}`}
              aria-hidden="true"
            />
          </button>

          {historyOpen && (
            <div className="divide-y divide-line rounded-xl border border-line bg-surface-soft/35 overflow-hidden text-xs">
              {archivedDeclarations.map((decl) => {
                const hasReceipt = Boolean(decl.receipt_storage_path);
                return (
                  <div
                    key={decl.id}
                    className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 tabular-nums"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-ink">
                          {formatPeriodMonthLabelEs(decl.period_month)}
                        </span>
                        <span className="rounded-full border border-success-line bg-success-soft px-2 py-0.5 text-[10px] font-semibold text-success">
                          {decl.status === "paid" ? "Pagado" : "Declarado"}
                        </span>
                        {decl.sat_form_reference && (
                          <span className="font-mono text-[10px] text-subtle">
                            {decl.sat_form_reference}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-subtle">
                        Facturado {formatMoney(decl.total_invoiced_gtq, "GTQ")} · SAT{" "}
                        <strong className="text-ink">
                          {formatMoney(
                            decl.paid_tax_gtq ?? decl.estimated_tax_gtq,
                            "GTQ"
                          )}
                        </strong>
                        {decl.notes ? ` · ${decl.notes}` : ""}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {hasReceipt ? (
                        <a
                          href={`/api/finance/sat-declarations/${decl.id}/receipt`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-success-line bg-success-soft px-2.5 text-[11px] font-semibold text-success hover:opacity-90"
                        >
                          <ExternalLink size={11} aria-hidden="true" />
                          <span>Ver comprobante</span>
                        </a>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openArchiveEditModal(decl)}
                          className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-line bg-surface-raised px-2.5 text-[11px] font-medium text-ink hover:border-primary/50 cursor-pointer"
                        >
                          <Upload size={11} aria-hidden="true" />
                          <span>Subir comprobante</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SAT Declaration + Receipt Modal */}
      {declareTarget && (
        <SatDeclarationPaymentModal
          periodMonth={declareTarget.periodMonth}
          periodLabel={declareTarget.periodLabel}
          totalInvoicedGtq={declareTarget.totalInvoicedGtq}
          taxRatePct={declareTarget.taxRatePct}
          estimatedTaxGtq={declareTarget.estimatedTaxGtq}
          existingDeclaration={declareTarget.existingDeclaration}
          bankAccounts={bankAccounts}
          today={today}
          saving={saving}
          onClose={() => setDeclareTarget(null)}
          onSave={onSaveDeclaration}
        />
      )}
    </GlassCard>
  );
}
