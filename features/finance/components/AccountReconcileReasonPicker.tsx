"use client";

import {
  ArrowRight,
  ArrowRightLeft,
  FileText,
  Percent,
  Receipt,
  SlidersHorizontal,
} from "lucide-react";
import {
  formatAccountDisplayName,
  formatMoney,
  type FinanceAccountWithCycle,
} from "../types";
import {
  getReconcileReasonOptionsForDelta,
  type AccountReconcileReasonCode,
} from "../utils/reconcile-rules";

interface AccountReconcileReasonPickerProps {
  accountName: string;
  currency: string;
  registeredBalance: number;
  countedBalance: number;
  reasonCode: AccountReconcileReasonCode;
  counterpartyAccountId: string;
  note: string;
  otherAccounts: FinanceAccountWithCycle[];
  onReasonChange: (code: AccountReconcileReasonCode) => void;
  onCounterpartyChange: (accountId: string) => void;
  onNoteChange: (note: string) => void;
  compact?: boolean;
}

function getReasonIcon(code: AccountReconcileReasonCode) {
  switch (code) {
    case "infile_fel_fee":
      return FileText;
    case "gateway_bank_fee":
      return Percent;
    case "account_transfer":
      return ArrowRightLeft;
    case "untracked_expense":
      return Receipt;
    case "other":
    default:
      return SlidersHorizontal;
  }
}

export function AccountReconcileReasonPicker({
  accountName,
  currency,
  registeredBalance,
  countedBalance,
  reasonCode,
  counterpartyAccountId,
  note,
  otherAccounts,
  onReasonChange,
  onCounterpartyChange,
  onNoteChange,
  compact = false,
}: AccountReconcileReasonPickerProps) {
  const delta = Math.round((countedBalance - registeredBalance) * 100) / 100;
  const absDelta = Math.abs(delta);
  const isZero = absDelta < 0.01;
  const isShortfall = delta < 0;
  const options = getReconcileReasonOptionsForDelta(delta);
  const activeOption =
    options.find((o) => o.code === reasonCode) ?? options[options.length - 1];
  const selectedCounterparty =
    otherAccounts.find((a) => a.id === counterpartyAccountId) ?? null;

  if (isZero) {
    return (
      <div className="rounded-xl border border-success-line/60 bg-success-soft/45 px-3 py-2 text-xs text-success tabular-nums">
        Saldo cuadrado exactamente en{" "}
        <strong>{formatMoney(countedBalance, currency)}</strong> (sin diferencia).
      </div>
    );
  }

  return (
    <div
      className={`rounded-xl border border-line bg-surface-soft/60 ${
        compact ? "p-2.5 space-y-2.5" : "p-3 space-y-3"
      }`}
    >
      {/* Clear Before -> After -> Difference header */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
        <div className="flex flex-wrap items-center gap-1.5 text-muted">
          <span>Registrado:</span>
          <strong className="text-ink">
            {formatMoney(registeredBalance, currency)}
          </strong>
          <ArrowRight size={12} className="text-subtle" aria-hidden="true" />
          <span>Real:</span>
          <strong className="text-ink">
            {formatMoney(countedBalance, currency)}
          </strong>
        </div>
        <span
          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
            isShortfall
              ? "border-warning-line bg-warning-soft text-warning"
              : "border-success-line bg-success-soft text-success"
          }`}
        >
          {formatMoney(delta, currency, { signed: true })}{" "}
          {isShortfall ? "· faltante" : "· sobrante"}
        </span>
      </div>

      {/* Accessible Reason Radio Pills */}
      <div className="space-y-1.5">
        <p className="text-[11px] font-medium text-ink">
          {isShortfall
            ? "¿A qué se debe este faltante?"
            : "¿De dónde proviene este sobrante?"}
        </p>
        <div
          role="radiogroup"
          aria-label={`Motivo del arqueo en ${accountName}`}
          className="flex flex-wrap gap-1.5"
        >
          {options.map((opt) => {
            const Icon = getReasonIcon(opt.code);
            const selected = activeOption?.code === opt.code;
            const dynamicLabel =
              opt.code === "account_transfer"
                ? isShortfall
                  ? "Envié a otra cuenta"
                  : "Recibí desde otra cuenta"
                : opt.label;
            return (
              <button
                key={opt.code}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => onReasonChange(opt.code)}
                className={`inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 ${
                  selected
                    ? "border-primary/70 bg-primary text-on-primary font-semibold"
                    : "border-line bg-surface-raised text-ink hover:border-line-strong hover:bg-hover"
                }`}
              >
                <Icon size={13} aria-hidden="true" />
                <span>{dynamicLabel}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Counterparty Account Picker when Transfer Reason is Selected */}
      {activeOption?.code === "account_transfer" && (
        <div className="rounded-xl border border-primary/30 bg-surface-raised p-2.5 space-y-2">
          <label className="block space-y-1">
            <span className="text-[11px] font-semibold text-ink">
              {isShortfall
                ? `¿Hacia qué cuenta salió ${formatMoney(absDelta, currency)}?`
                : `¿Desde qué cuenta entró ${formatMoney(absDelta, currency)}?`}
            </span>
            <select
              value={counterpartyAccountId}
              onChange={(e) => onCounterpartyChange(e.target.value)}
              className="input-field min-h-10 sm:min-h-9 !py-1.5 text-xs"
            >
              <option value="">Elegir cuenta…</option>
              {otherAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {formatAccountDisplayName(acc)} (
                  {formatMoney(acc.current_balance, acc.currency)})
                </option>
              ))}
            </select>
          </label>
          {selectedCounterparty && (
            <p className="text-[11px] text-muted tabular-nums">
              Se registrará como transferencia interna (no duplica ingresos ni impuestos SAT):{" "}
              <strong className="text-ink">
                {isShortfall
                  ? `${accountName} → ${selectedCounterparty.name}`
                  : `${selectedCounterparty.name} → ${accountName}`}
              </strong>{" "}
              por{" "}
              <strong className="text-ink">
                {formatMoney(absDelta, currency)}
              </strong>
              .
            </p>
          )}
        </div>
      )}

      {/* Accounting Impact Hint + Optional Custom Note */}
      <div className="space-y-1.5">
        <p className="text-[11px] text-subtle leading-snug">
          {activeOption?.code === "infile_fel_fee" &&
            `Se registrará un gasto de ${formatMoney(absDelta, currency)} en «Impuestos y comisiones» (INFILE · Registro FEL).`}
          {activeOption?.code === "gateway_bank_fee" &&
            `Se registrará un gasto de ${formatMoney(absDelta, currency)} en «Impuestos y comisiones» (Comisión pasarela / banco).`}
          {activeOption?.code === "untracked_expense" &&
            `Se registrará un ajuste de arqueo por ${formatMoney(absDelta, currency)} (faltante).`}
          {activeOption?.code === "other" &&
            `Se registrará un ajuste de saldo por ${formatMoney(delta, currency, { signed: true })} con tu nota.`}
        </p>

        <label className="block space-y-1">
          <span className="text-[11px] font-medium text-muted">
            Detalle / motivo adicional {activeOption?.code === "other" ? "(recomendado)" : "(opcional)"}
          </span>
          <input
            type="text"
            value={note}
            onChange={(e) => onNoteChange(e.target.value)}
            placeholder={activeOption?.placeholder}
            className="input-field min-h-10 sm:min-h-9 !py-1.5 text-xs"
          />
        </label>
      </div>
    </div>
  );
}
