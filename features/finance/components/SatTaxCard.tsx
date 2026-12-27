"use client";

import { useState } from "react";
import {
  ArrowRightLeft,
  Building2,
  CheckCircle2,
  Clock,
  FileCheck2,
  Landmark,
  Loader2,
  Settings2,
} from "lucide-react";
import { GlassCard } from "@/components/ui/Glass";
import { FinanceModalFrame } from "./FinanceModalFrame";
import {
  formatAccountDisplayName,
  formatMoney,
  SAT_TAX_REGIME_LABELS,
  type FinanceAccountWithCycle,
  type FinanceSatOverview,
  type SatDeclarationStatus,
} from "../types";

export interface SatTaxCardProps {
  satOverview: FinanceSatOverview;
  liquidAccounts: FinanceAccountWithCycle[];
  today: string;
  saving: boolean;
  onSaveDeclaration: (payload: {
    periodMonth: string;
    status: SatDeclarationStatus;
    paidTaxGtq?: number | null;
    satFormReference?: string;
    notes?: string;
    txDate?: string;
    logExpenseFromAccountId?: string | null;
  }) => Promise<void>;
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
  const [declareOpen, setDeclareOpen] = useState(false);
  const [creatingRecurrente, setCreatingRecurrente] = useState(false);

  const activeSummary =
    selectedPeriod === "previous"
      ? satOverview.previousMonth
      : satOverview.currentMonth;

  // Declaration modal form state
  const [declStatus, setDeclStatus] = useState<"paid" | "declared">("paid");
  const [paidAmount, setPaidAmount] = useState("");
  const [formRef, setFormRef] = useState("");
  const [fromAccountId, setFromAccountId] = useState("");
  const [logExpense, setLogExpense] = useState(true);
  const [declNotes, setDeclNotes] = useState("");
  const [declError, setDeclError] = useState<string | null>(null);

  const bankAccounts = liquidAccounts.filter(
    (a) => a.id !== satOverview.recurrenteAccountId
  );
  const defaultBankId =
    bankAccounts.find((a) => a.is_default)?.id ?? bankAccounts[0]?.id ?? "";

  const openDeclareModal = () => {
    const isZero = activeSummary.estimatedTaxGtq <= 0;
    setDeclStatus(isZero ? "declared" : "paid");
    setPaidAmount(
      activeSummary.paidTaxGtq !== null
        ? String(activeSummary.paidTaxGtq)
        : String(activeSummary.estimatedTaxGtq)
    );
    setFormRef(activeSummary.satFormReference || "");
    setFromAccountId(defaultBankId);
    setLogExpense(!isZero && !activeSummary.declaration?.tax_tx_id);
    setDeclNotes(activeSummary.declaration?.notes || "");
    setDeclError(null);
    setDeclareOpen(true);
  };

  const handleSubmitDeclaration = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedPaid = declStatus === "declared" ? 0 : Number(paidAmount);
    if (declStatus === "paid" && (!Number.isFinite(parsedPaid) || parsedPaid < 0)) {
      setDeclError("Ingresa un monto válido (Q0 o mayor).");
      return;
    }
    setDeclError(null);
    try {
      await onSaveDeclaration({
        periodMonth: activeSummary.periodMonth,
        status: declStatus,
        paidTaxGtq: parsedPaid,
        satFormReference: formRef.trim(),
        notes: declNotes.trim(),
        txDate: today,
        logExpenseFromAccountId:
          declStatus === "paid" && logExpense && parsedPaid > 0
            ? fromAccountId || null
            : null,
      });
      setDeclareOpen(false);
    } catch (err) {
      setDeclError(
        err instanceof Error
          ? err.message
          : "No se pudo guardar la declaración SAT."
      );
    }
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

        {/* Estimated SAT Tax */}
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
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <span className="text-[10px] text-subtle">
              {activeSummary.satFormReference
                ? `Form. ${activeSummary.satFormReference}`
                : activeSummary.totalInvoicedGtq === 0
                  ? "Declaración a cero si no facturaste"
                  : "Se declara a fin de mes en Declaraguate"}
            </span>
            <button
              type="button"
              onClick={openDeclareModal}
              className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-primary/40 bg-primary/12 px-2.5 text-[11px] font-semibold text-primary-bright hover:bg-primary hover:text-on-primary transition cursor-pointer"
            >
              <FileCheck2 size={12} aria-hidden="true" />
              <span>
                {activeSummary.status === "pending"
                  ? "Declarar / Pagar"
                  : "Actualizar"}
              </span>
            </button>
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
                  Pendiente de retirar a banco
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

      {/* SAT Declaration Modal */}
      {declareOpen && (
        <FinanceModalFrame
          title={`Declaración SAT · ${activeSummary.periodLabel}`}
          subtitle={`Total facturado: ${formatMoney(activeSummary.totalInvoicedGtq, "GTQ")} · Estimado (${activeSummary.taxRatePct}%): ${formatMoney(activeSummary.estimatedTaxGtq, "GTQ")}`}
          onClose={() => setDeclareOpen(false)}
          maxWidthClass="max-w-md"
          footer={
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeclareOpen(false)}
                className="btn-secondary min-h-10 px-4 text-xs cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                form="colibri-sat-declare-form"
                disabled={saving}
                className="btn-primary min-h-10 px-4 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {saving ? "Guardando…" : "Guardar declaración"}
              </button>
            </div>
          }
        >
          <form
            id="colibri-sat-declare-form"
            onSubmit={(e) => void handleSubmitDeclaration(e)}
            className="space-y-3"
          >
            <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-line bg-surface-soft p-1">
              <button
                type="button"
                onClick={() => setDeclStatus("paid")}
                className={`min-h-9 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  declStatus === "paid"
                    ? "bg-primary text-on-primary"
                    : "text-muted hover:text-ink"
                }`}
              >
                Declarado y pagado
              </button>
              <button
                type="button"
                onClick={() => setDeclStatus("declared")}
                className={`min-h-9 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  declStatus === "declared"
                    ? "bg-primary text-on-primary"
                    : "text-muted hover:text-ink"
                }`}
              >
                Declaración a cero
              </button>
            </div>

            {declStatus === "paid" && (
              <>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-muted">
                    Monto pagado a la SAT (GTQ)
                  </span>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0"
                    value={paidAmount}
                    onChange={(e) => setPaidAmount(e.target.value)}
                    className="input-field text-xs tabular-nums"
                  />
                </label>

                {!activeSummary.declaration?.tax_tx_id && bankAccounts.length > 0 && (
                  <div className="rounded-xl border border-line bg-surface-soft/50 p-3 space-y-2">
                    <label className="flex items-center gap-2 text-xs text-ink font-medium cursor-pointer">
                      <input
                        type="checkbox"
                        checked={logExpense}
                        onChange={(e) => setLogExpense(e.target.checked)}
                        className="rounded border-line"
                      />
                      <span>Registrar el pago como gasto y descontar de cuenta</span>
                    </label>
                    {logExpense && (
                      <select
                        value={fromAccountId}
                        onChange={(e) => setFromAccountId(e.target.value)}
                        className="input-field text-xs"
                      >
                        {bankAccounts.map((acc) => (
                          <option key={acc.id} value={acc.id}>
                            {formatAccountDisplayName(acc)} ·{" "}
                            {formatMoney(acc.current_balance, acc.currency)}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                )}
              </>
            )}

            <label className="block space-y-1">
              <span className="text-xs font-medium text-muted">
                No. de formulario Declaraguate / SAT-2000 (opcional)
              </span>
              <input
                type="text"
                maxLength={120}
                value={formRef}
                onChange={(e) => setFormRef(e.target.value)}
                placeholder="Ej. SAT-2046 · 1234567890"
                className="input-field text-xs font-mono"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-muted">
                Nota (opcional)
              </span>
              <input
                type="text"
                maxLength={500}
                value={declNotes}
                onChange={(e) => setDeclNotes(e.target.value)}
                placeholder="Ej. Pagado en Banca en Línea BI"
                className="input-field text-xs"
              />
            </label>

            {declError && (
              <p role="alert" className="text-xs text-danger-text">
                {declError}
              </p>
            )}
          </form>
        </FinanceModalFrame>
      )}
    </GlassCard>
  );
}
