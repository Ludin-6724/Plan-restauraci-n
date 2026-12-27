"use client";

import { useState, type ReactNode } from "react";
import { CurrencyToggle } from "./CurrencyToggle";
import { FinanceModalFrame } from "./FinanceModalFrame";
import {
  FINANCE_INVOICE_SOURCE_LABELS,
  FINANCE_RECEIVABLE_CATEGORIES,
  FINANCE_RECEIVABLE_CATEGORY_LABELS,
  FINANCE_RECURRING_FREQUENCIES,
  FINANCE_RECURRING_FREQUENCY_LABELS,
  formatAccountDisplayName,
  formatMoney,
  type FinanceAccountWithCycle,
  type FinanceInvoiceSource,
  type FinanceReceivableCategory,
  type FinanceReceivableWithMetrics,
  type FinanceRecurringFrequency,
} from "../types";
import { convertAmountBetweenCurrencies } from "../engine/billing-cycle";

function ReceivableModalFrame({
  title,
  subtitle,
  onClose,
  footer,
  children,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <FinanceModalFrame
      title={title}
      subtitle={subtitle}
      onClose={onClose}
      stickyLayout
      footer={footer}
    >
      {children}
    </FinanceModalFrame>
  );
}

export function ReceivableFormModal({
  initial,
  defaultCategory,
  defaultRecurring = false,
  accounts = [],
  baseCurrency,
  fxRates = { USD: 7.75 },
  today,
  saving,
  onClose,
  onSubmit,
  onSubmitRecurring,
}: {
  initial?: FinanceReceivableWithMetrics | null;
  defaultCategory?: FinanceReceivableCategory;
  defaultRecurring?: boolean;
  accounts?: FinanceAccountWithCycle[];
  baseCurrency: string;
  fxRates?: Record<string, number>;
  today?: string;
  saving: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    client_name: string;
    project_title: string;
    category: FinanceReceivableCategory;
    currency: string;
    original_amount: number;
    received_amount?: number;
    expected_date: string | null;
    notes: string;
  }) => Promise<void>;
  onSubmitRecurring?: (payload: {
    name: string;
    amount: number;
    currency: string;
    frequency: FinanceRecurringFrequency;
    billing_day: number | null;
    next_due_date: string;
    account_id: string | null;
    notes: string;
  }) => Promise<void>;
}) {
  const [isRecurringMode, setIsRecurringMode] = useState(
    !initial && Boolean(defaultRecurring && onSubmitRecurring)
  );
  const [clientName, setClientName] = useState(initial?.client_name ?? "");
  const [projectTitle, setProjectTitle] = useState(initial?.project_title ?? "");
  const [category, setCategory] = useState<FinanceReceivableCategory>(
    initial?.category ?? defaultCategory ?? "project"
  );
  const isOwedToMeMode =
    category === "personal_loan" || category === "reimbursement" || category === "other";
  const [currency, setCurrency] = useState(initial?.currency ?? baseCurrency);
  const [originalAmount, setOriginalAmount] = useState(
    initial ? String(initial.original_amount) : ""
  );
  const [receivedAmount, setReceivedAmount] = useState(
    initial ? String(initial.received_amount) : "0"
  );
  const [expectedDate, setExpectedDate] = useState(initial?.expected_date ?? "");
  const [frequency, setFrequency] = useState<FinanceRecurringFrequency>("monthly");
  const [billingDay, setBillingDay] = useState("");
  const [destAccountId, setDestAccountId] = useState("");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [err, setErr] = useState<string | null>(null);

  const liquidAccounts = accounts.filter(
    (a) =>
      a.account_type === "checking" ||
      a.account_type === "savings" ||
      a.account_type === "cash"
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numOrig = Number(originalAmount);
    if (!clientName.trim()) {
      setErr("Ingresa el nombre del cliente o persona.");
      return;
    }
    if (!Number.isFinite(numOrig) || numOrig <= 0) {
      setErr("Ingresa un monto por cobrar mayor a cero.");
      return;
    }
    setErr(null);
    try {
      if (isRecurringMode && onSubmitRecurring && !initial) {
        const label = projectTitle.trim()
          ? `${projectTitle.trim()} · ${clientName.trim()}`
          : clientName.trim();
        const parsedDay = billingDay.trim()
          ? Math.max(1, Math.min(31, Math.round(Number(billingDay))))
          : expectedDate
            ? Number(expectedDate.slice(8, 10)) || null
            : null;
        await onSubmitRecurring({
          name: label.slice(0, 140),
          amount: numOrig,
          currency,
          frequency,
          billing_day: parsedDay,
          next_due_date:
            expectedDate.trim() || today || new Date().toISOString().slice(0, 10),
          account_id: destAccountId || null,
          notes: notes.trim(),
        });
        onClose();
        return;
      }

      const numRec = Math.max(0, Number(receivedAmount) || 0);
      await onSubmit({
        client_name: clientName.trim(),
        project_title: projectTitle.trim() || `Cobro ${clientName.trim()}`,
        category,
        currency,
        original_amount: numOrig,
        received_amount: numRec,
        expected_date: expectedDate.trim() || null,
        notes: notes.trim(),
      });
      onClose();
    } catch (submitErr) {
      setErr(submitErr instanceof Error ? submitErr.message : "No se pudo guardar.");
    }
  };

  return (
    <ReceivableModalFrame
      title={initial ? "Editar cuenta por cobrar" : "Nuevo próximo ingreso / por cobrar"}
      subtitle={
        isRecurringMode
          ? "Cobro periódico (membresía, iguala o mensualidad). Te avisará antes de cada fecha de cobro."
          : "Dinero que va a entrar a tu favor. Al cobrarlo, se suma a tu capital y activa tu Plan de Reparto."
      }
      onClose={onClose}
      footer={
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary min-h-11 sm:min-h-9 text-xs !py-2 !px-3.5 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            form="colibri-receivable-form"
            disabled={saving}
            className="btn-primary min-h-11 sm:min-h-9 text-xs !py-2 !px-4 cursor-pointer"
          >
            {saving ? "Guardando…" : initial ? "Guardar cambios" : "Guardar por cobrar"}
          </button>
        </div>
      }
    >
      <form id="colibri-receivable-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
        {/* Unique vs Recurring toggle (new items only) */}
        {!initial && onSubmitRecurring && (
          <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-line bg-surface-soft p-1">
            <button
              type="button"
              aria-pressed={!isRecurringMode}
              onClick={() => setIsRecurringMode(false)}
              className={`min-h-11 sm:min-h-9 rounded-lg px-2.5 py-2 text-xs font-semibold transition cursor-pointer ${
                !isRecurringMode
                  ? "bg-primary text-on-primary shadow-sm"
                  : "text-muted hover:text-ink hover:bg-hover"
              }`}
            >
              Cobro único
            </button>
            <button
              type="button"
              aria-pressed={isRecurringMode}
              onClick={() => setIsRecurringMode(true)}
              className={`min-h-11 sm:min-h-9 rounded-lg px-2.5 py-2 text-xs font-semibold transition cursor-pointer ${
                isRecurringMode
                  ? "bg-primary text-on-primary shadow-sm"
                  : "text-muted hover:text-ink hover:bg-hover"
              }`}
            >
              Cobro recurrente
            </button>
          </div>
        )}

        {/* 2-type mental-model selector (for unique receivables) */}
        {!isRecurringMode && (
          <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-line bg-surface-soft p-1">
            <button
              type="button"
              aria-pressed={!isOwedToMeMode}
              onClick={() => {
                if (isOwedToMeMode) setCategory("project");
              }}
              className={`min-h-11 sm:min-h-9 rounded-lg px-2.5 py-2 text-xs font-semibold transition cursor-pointer ${
                !isOwedToMeMode
                  ? "bg-primary text-on-primary shadow-sm"
                  : "text-muted hover:text-ink hover:bg-hover"
              }`}
            >
              Cobro de trabajo / venta
            </button>
            <button
              type="button"
              aria-pressed={isOwedToMeMode}
              onClick={() => {
                if (!isOwedToMeMode) setCategory("personal_loan");
              }}
              className={`min-h-11 sm:min-h-9 rounded-lg px-2.5 py-2 text-xs font-semibold transition cursor-pointer ${
                isOwedToMeMode
                  ? "bg-primary text-on-primary shadow-sm"
                  : "text-muted hover:text-ink hover:bg-hover"
              }`}
            >
              Dinero que me deben
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <label className="space-y-1">
            <span className="text-xs font-medium text-muted">
              {!isRecurringMode && isOwedToMeMode
                ? "Persona que te debe"
                : "Cliente / empresa"}
            </span>
            <input
              type="text"
              required
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              placeholder={
                !isRecurringMode && isOwedToMeMode
                  ? "Ej. Carlos, familiar o amigo"
                  : "Ej. Cliente ABC, Estudio Diseño"
              }
              className="input-field text-xs"
            />
          </label>
          {isRecurringMode ? (
            <label className="space-y-1">
              <span className="text-xs font-medium text-muted">Frecuencia</span>
              <select
                value={frequency}
                onChange={(e) => setFrequency(e.target.value as FinanceRecurringFrequency)}
                className="input-field text-xs"
              >
                {FINANCE_RECURRING_FREQUENCIES.map((f) => (
                  <option key={f} value={f}>
                    {FINANCE_RECURRING_FREQUENCY_LABELS[f]}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <label className="space-y-1">
              <span className="text-xs font-medium text-muted">Tipo específico</span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as FinanceReceivableCategory)}
                className="input-field text-xs"
              >
                {FINANCE_RECEIVABLE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {FINANCE_RECEIVABLE_CATEGORY_LABELS[c]}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        <label className="block space-y-1">
          <span className="text-xs font-medium text-muted">
            {isRecurringMode
              ? "Membresía, plan o servicio"
              : isOwedToMeMode
                ? "Motivo del préstamo o reembolso"
                : "Proyecto, servicio o venta"}
          </span>
          <input
            type="text"
            value={projectTitle}
            onChange={(e) => setProjectTitle(e.target.value)}
            placeholder={
              isRecurringMode
                ? "Ej. Iguala mensual, soporte o alquiler"
                : isOwedToMeMode
                  ? "Ej. Préstamo personal, reembolso de compra"
                  : "Ej. Proyecto o servicio · Entrega fase 2"
            }
            className="input-field text-xs"
          />
        </label>

        {isRecurringMode && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="space-y-1">
              <span className="text-xs font-medium text-muted">Día de cobro (1-31)</span>
              <input
                type="number"
                inputMode="numeric"
                min="1"
                max="31"
                value={billingDay}
                onChange={(e) => setBillingDay(e.target.value)}
                placeholder="Ej. 10"
                className="input-field text-xs tabular-nums"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-medium text-muted">Cuenta destino (opc.)</span>
              <select
                value={destAccountId}
                onChange={(e) => setDestAccountId(e.target.value)}
                className="input-field text-xs"
              >
                <option value="">Elegir al cobrar</option>
                {liquidAccounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {formatAccountDisplayName(a)} ({a.currency})
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}

        <div className="space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="space-y-1">
              <span className="text-xs font-medium text-muted">Monto total</span>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                required
                value={originalAmount}
                onChange={(e) => setOriginalAmount(e.target.value)}
                placeholder="3500.00"
                className="input-field text-xs tabular-nums"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-medium text-muted">Fecha esperada</span>
              <input
                type="date"
                value={expectedDate}
                onChange={(e) => setExpectedDate(e.target.value)}
                className="input-field text-xs tabular-nums"
              />
            </label>
          </div>
          <CurrencyToggle
            label="Moneda"
            value={currency}
            onChange={setCurrency}
            amount={Number(originalAmount) || null}
            baseCurrency={baseCurrency}
            fxRates={fxRates}
            originalCurrency={initial?.currency ?? null}
            onConvertAmount={initial ? (v) => setOriginalAmount(String(v)) : undefined}
          />
        </div>

        {initial && (
          <label className="block space-y-1">
            <span className="text-xs font-medium text-muted">Ya cobrado ({currency})</span>
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0"
              value={receivedAmount}
              onChange={(e) => setReceivedAmount(e.target.value)}
              className="input-field text-xs tabular-nums"
            />
          </label>
        )}

        <label className="block space-y-1">
          <span className="text-xs font-medium text-muted">Notas (opcional)</span>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Condiciones de entrega, factura o forma de pago acordada"
            className="input-field text-xs"
          />
        </label>

        {err && <p role="alert" className="text-xs text-danger-text">{err}</p>}
      </form>
    </ReceivableModalFrame>
  );
}

export function ReceivableCollectionModal({
  receivable,
  accounts,
  baseCurrency = "GTQ",
  fxRates = { USD: 7.75 },
  saving,
  onClose,
  onSubmit,
}: {
  receivable: FinanceReceivableWithMetrics;
  accounts: FinanceAccountWithCycle[];
  baseCurrency?: string;
  fxRates?: Record<string, number>;
  saving: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    collected_amount: number;
    currency: string;
    to_account_id: string | null;
    notes: string;
    is_invoiced?: boolean;
    invoice_source?: FinanceInvoiceSource;
    invoice_reference?: string;
  }) => Promise<void>;
}) {
  const liquidAccounts = accounts.filter(
    (a) =>
      a.account_type === "checking" ||
      a.account_type === "savings" ||
      a.account_type === "cash"
  );
  const defaultLiquidId =
    liquidAccounts.find((a) => a.is_default)?.id ?? liquidAccounts[0]?.id ?? "";

  const [amount, setAmount] = useState(String(receivable.remaining_amount));
  const [currency, setCurrency] = useState(receivable.currency);
  const [toAccountId, setToAccountId] = useState(defaultLiquidId);
  const [notes, setNotes] = useState("");
  const [isInvoiced, setIsInvoiced] = useState(Boolean(receivable.is_invoiced));
  const [invoiceSource, setInvoiceSource] = useState<
    Exclude<FinanceInvoiceSource, "">
  >(
    receivable.invoice_source === "subscription" ||
      receivable.invoice_source === "other"
      ? receivable.invoice_source
      : receivable.category === "retainer"
        ? "subscription"
        : "development"
  );
  const [invoiceReference, setInvoiceReference] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const selectedAcc = liquidAccounts.find((a) => a.id === toAccountId) ?? null;
  const parsedAmt = Number(amount);
  const validAmt = Number.isFinite(parsedAmt) && parsedAmt > 0 ? parsedAmt : 0;

  const creditedInAccount =
    selectedAcc && validAmt > 0 && selectedAcc.currency !== currency
      ? convertAmountBetweenCurrencies(
          validAmt,
          currency,
          selectedAcc.currency,
          baseCurrency,
          fxRates
        )
      : null;

  const appliedToRec =
    validAmt > 0 && currency !== receivable.currency
      ? convertAmountBetweenCurrencies(
          validAmt,
          currency,
          receivable.currency,
          baseCurrency,
          fxRates
        )
      : validAmt;

  const remainingAfter = Math.max(0, receivable.remaining_amount - appliedToRec);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (validAmt <= 0) {
      setErr("Ingresa un monto cobrado mayor a cero.");
      return;
    }
    setErr(null);
    try {
      await onSubmit({
        collected_amount: validAmt,
        currency,
        to_account_id: toAccountId || null,
        notes: notes.trim(),
        is_invoiced: isInvoiced,
        invoice_source: isInvoiced ? invoiceSource : "",
        invoice_reference: isInvoiced ? invoiceReference.trim() : "",
      });
      onClose();
    } catch (submitErr) {
      setErr(submitErr instanceof Error ? submitErr.message : "No se pudo registrar el cobro.");
    }
  };

  return (
    <ReceivableModalFrame
      title={`Registrar cobro · ${receivable.client_name}`}
      subtitle={`${receivable.project_title} · Pendiente ${formatMoney(receivable.remaining_amount, receivable.currency)}`}
      onClose={onClose}
      footer={
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary min-h-11 sm:min-h-9 text-xs !py-2 !px-3.5 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            form="colibri-receivable-collect-form"
            disabled={saving}
            className="btn-primary min-h-11 sm:min-h-9 text-xs !py-2 !px-4 cursor-pointer"
          >
            {saving ? "Registrando…" : "Confirmar cobro"}
          </button>
        </div>
      }
    >
      <form id="colibri-receivable-collect-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
        {/* Quick Full vs Partial Collection Pills */}
        <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-line bg-surface-soft p-1">
          {[
            {
              label: "Cobro total (100%)",
              val: receivable.remaining_amount,
            },
            {
              label: "Abono 50%",
              val: Math.round(receivable.remaining_amount * 50) / 100,
            },
          ].map((preset) => {
            const active =
              currency === receivable.currency &&
              Math.abs(validAmt - preset.val) < 0.01;
            return (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  setCurrency(receivable.currency);
                  setAmount(String(preset.val));
                }}
                aria-pressed={active}
                className={`min-h-11 sm:min-h-9 rounded-lg px-2.5 py-2 text-xs font-semibold transition cursor-pointer ${
                  active
                    ? "bg-primary text-on-primary shadow-sm"
                    : "text-muted hover:text-ink hover:bg-hover"
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <div className="space-y-2.5">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-muted">Monto recibido</span>
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0.01"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="input-field text-sm font-bold tabular-nums"
            />
          </label>
          <CurrencyToggle
            label="Moneda"
            value={currency}
            onChange={setCurrency}
            amount={validAmt || null}
            baseCurrency={baseCurrency}
            fxRates={fxRates}
            originalCurrency={receivable.currency}
            onConvertAmount={(v) => setAmount(String(v))}
          />
        </div>

        <label className="block space-y-1">
          <span className="text-xs font-medium text-muted">
            ¿A qué cuenta / capital entró el dinero?
          </span>
          <select
            value={toAccountId}
            onChange={(e) => setToAccountId(e.target.value)}
            className="input-field text-xs"
          >
            <option value="">No sumar a ninguna cuenta</option>
            {liquidAccounts.map((a) => (
              <option key={a.id} value={a.id}>
                {formatAccountDisplayName(a)} · Saldo {formatMoney(a.current_balance, a.currency)}
              </option>
            ))}
          </select>
        </label>

        {validAmt > 0 && (
          <div className="rounded-xl border border-success-line/60 bg-success-soft/40 px-3 py-2 text-[11px] text-ink space-y-1 tabular-nums">
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted">Restará por cobrar</span>
              <strong>
                {remainingAfter <= 0.01
                  ? "Cobrado 100% ✓"
                  : formatMoney(remainingAfter, receivable.currency)}
              </strong>
            </div>
            {selectedAcc && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted">Se sumará a {formatAccountDisplayName(selectedAcc)}</span>
                <strong className="text-success">
                  +
                  {formatMoney(
                    creditedInAccount ?? validAmt,
                    selectedAcc.currency
                  )}
                </strong>
              </div>
            )}
          </div>
        )}

        <label className="block space-y-1">
          <span className="text-xs font-medium text-muted">Nota (opcional)</span>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Ej. Transferencia BI, depósito o efectivo"
            className="input-field text-xs"
          />
        </label>

        <div className="rounded-xl border border-line bg-surface-soft/50 p-3 space-y-2">
          <label className="flex items-center gap-2 text-xs text-ink font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={isInvoiced}
              onChange={(e) => setIsInvoiced(e.target.checked)}
              className="rounded border-line"
            />
            <span>Cobro facturado (incluir en declaración SAT / FEL)</span>
          </label>
          {isInvoiced && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 pt-1">
              <label className="space-y-1">
                <span className="text-[11px] text-muted">Tipo</span>
                <select
                  value={invoiceSource}
                  onChange={(e) =>
                    setInvoiceSource(
                      e.target.value as Exclude<FinanceInvoiceSource, "">
                    )
                  }
                  className="input-field text-xs"
                >
                  {(["development", "subscription", "other"] as const).map(
                    (src) => (
                      <option key={src} value={src}>
                        {FINANCE_INVOICE_SOURCE_LABELS[src]}
                      </option>
                    )
                  )}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-muted">
                  No. DTE / FEL (opcional)
                </span>
                <input
                  type="text"
                  maxLength={240}
                  value={invoiceReference}
                  onChange={(e) => setInvoiceReference(e.target.value)}
                  placeholder="Serie/Número o URL FEL"
                  className="input-field text-xs"
                />
              </label>
            </div>
          )}
        </div>

        {err && <p role="alert" className="text-xs text-danger-text">{err}</p>}
      </form>
    </ReceivableModalFrame>
  );
}
