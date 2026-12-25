"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import {
  COMMON_CURRENCIES,
  FINANCE_RECEIVABLE_CATEGORIES,
  FINANCE_RECEIVABLE_CATEGORY_LABELS,
  formatAccountDisplayName,
  formatMoney,
  type FinanceAccountWithCycle,
  type FinanceReceivableCategory,
  type FinanceReceivableWithMetrics,
} from "../types";
import { convertAmountBetweenCurrencies } from "../engine/billing-cycle";

function ReceivableModalFrame({
  title,
  subtitle,
  onClose,
  children,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-backdrop/75 backdrop-blur-sm p-2 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-lg max-h-[92vh] overflow-y-auto overscroll-contain rounded-2xl border border-line-strong bg-surface-raised shadow-2xl"
        style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
      >
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-line bg-surface-raised/95 backdrop-blur-md px-5 py-4">
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-ink">{title}</h3>
            {subtitle && <p className="text-xs text-subtle mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar modal"
            className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-xl text-muted hover:bg-hover hover:text-ink transition cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export function ReceivableFormModal({
  initial,
  baseCurrency,
  saving,
  onClose,
  onSubmit,
}: {
  initial?: FinanceReceivableWithMetrics | null;
  baseCurrency: string;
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
}) {
  const [clientName, setClientName] = useState(initial?.client_name ?? "");
  const [projectTitle, setProjectTitle] = useState(initial?.project_title ?? "");
  const [category, setCategory] = useState<FinanceReceivableCategory>(
    initial?.category ?? "project"
  );
  const [currency, setCurrency] = useState(initial?.currency ?? baseCurrency);
  const [originalAmount, setOriginalAmount] = useState(
    initial ? String(initial.original_amount) : ""
  );
  const [receivedAmount, setReceivedAmount] = useState(
    initial ? String(initial.received_amount) : "0"
  );
  const [expectedDate, setExpectedDate] = useState(initial?.expected_date ?? "");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [err, setErr] = useState<string | null>(null);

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
    const numRec = Math.max(0, Number(receivedAmount) || 0);
    setErr(null);
    try {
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
      title={initial ? "Editar cuenta por cobrar" : "Nueva cuenta por cobrar"}
      subtitle="Lleva control de proyectos, anticipos y ventas pendientes. Al cobrar, entra a tu capital y activa tu Plan de Reparto."
      onClose={onClose}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <label className="space-y-1">
            <span className="text-xs font-medium text-muted">Cliente / persona</span>
            <input
              type="text"
              required
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              placeholder="Ej. Clínica Central, Juan Pérez"
              className="input-field text-xs"
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-medium text-muted">Categoría</span>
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
        </div>

        <label className="block space-y-1">
          <span className="text-xs font-medium text-muted">Proyecto o concepto</span>
          <input
            type="text"
            value={projectTitle}
            onChange={(e) => setProjectTitle(e.target.value)}
            placeholder="Ej. Desarrollo app móvil · Entrega fase 2"
            className="input-field text-xs"
          />
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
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
            <span className="text-xs font-medium text-muted">Moneda</span>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="input-field text-xs"
            >
              {COMMON_CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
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

        {err && <p className="text-xs text-danger-text">{err}</p>}

        <div className="flex justify-end gap-2 pt-2 border-t border-line">
          <button type="button" onClick={onClose} className="btn-secondary text-xs !py-2 !px-3.5">
            Cancelar
          </button>
          <button type="submit" disabled={saving} className="btn-primary text-xs !py-2 !px-4">
            {saving ? "Guardando…" : initial ? "Guardar cambios" : "Guardar por cobrar"}
          </button>
        </div>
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
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
        <div className="grid grid-cols-3 gap-2">
          <label className="col-span-2 space-y-1">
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
          <label className="space-y-1">
            <span className="text-xs font-medium text-muted">Moneda</span>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="input-field text-xs"
            >
              {COMMON_CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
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

        {err && <p className="text-xs text-danger-text">{err}</p>}

        <div className="flex justify-end gap-2 pt-2 border-t border-line">
          <button type="button" onClick={onClose} className="btn-secondary text-xs !py-2 !px-3.5">
            Cancelar
          </button>
          <button type="submit" disabled={saving} className="btn-primary text-xs !py-2 !px-4">
            {saving ? "Registrando…" : "Confirmar cobro"}
          </button>
        </div>
      </form>
    </ReceivableModalFrame>
  );
}
