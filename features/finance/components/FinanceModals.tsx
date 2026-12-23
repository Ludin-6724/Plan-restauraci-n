"use client";

import { useState, type ReactNode } from "react";
import { X } from "lucide-react";
import {
  COMMON_CURRENCIES,
  DEFAULT_FINANCE_CATEGORIES,
  FINANCE_ACCOUNT_TYPE_LABELS,
  FINANCE_ACCOUNT_TYPES,
  FINANCE_ASSET_TYPE_LABELS,
  FINANCE_INVESTMENT_ASSET_TYPES,
  FINANCE_RECURRING_FREQUENCIES,
  FINANCE_RECURRING_FREQUENCY_LABELS,
  FINANCE_RECURRING_KIND_LABELS,
  FINANCE_RECURRING_KINDS,
  FINANCE_TX_TYPE_LABELS,
  FINANCE_TX_TYPES,
  formatAccountDisplayName,
  type FinanceAccountType,
  type FinanceAccountWithCycle,
  type FinanceInvestmentAssetType,
  type FinanceInvestmentWithMetrics,
  type FinancePreferences,
  type FinanceRecurringFrequency,
  type FinanceRecurringKind,
  type FinanceRecurringWithMetrics,
  type FinanceTransaction,
  type FinanceTxType,
} from "../types";

function ModalFrame({
  title,
  subtitle,
  onClose,
  children,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center sm:items-center sm:p-4">
      <button
        type="button"
        aria-label="Cerrar"
        onClick={onClose}
        className="absolute inset-0 bg-scrim backdrop-blur-[2px]"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="relative z-10 w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-line bg-canvas p-5 shadow-2xl space-y-4"
      >
        <div className="flex items-start justify-between gap-2 border-b border-line pb-3">
          <div>
            <h3 className="text-base font-semibold text-ink">{title}</h3>
            {subtitle && <p className="text-xs text-subtle mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-surface-soft text-muted hover:text-ink"
          >
            <X size={16} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function TransactionFormModal({
  initial,
  defaultDate,
  baseCurrency,
  accounts,
  investments,
  saving,
  onClose,
  onSubmit,
}: {
  initial?: FinanceTransaction | null;
  defaultDate: string;
  baseCurrency: string;
  accounts: FinanceAccountWithCycle[];
  investments: FinanceInvestmentWithMetrics[];
  saving: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    tx_type: FinanceTxType;
    amount: number;
    currency: string;
    tx_date: string;
    account_id: string | null;
    counterparty_account_id: string | null;
    investment_id: string | null;
    category_slug: string;
    merchant: string;
    description: string;
  }) => Promise<void>;
}) {
  const [txType, setTxType] = useState<FinanceTxType>(initial?.tx_type ?? "expense");
  const [amount, setAmount] = useState(initial ? String(initial.amount) : "");
  const [currency, setCurrency] = useState(initial?.currency ?? baseCurrency);
  const [txDate, setTxDate] = useState(initial?.tx_date ?? defaultDate);
  const [accountId, setAccountId] = useState(initial?.account_id ?? "");
  const [counterpartyId, setCounterpartyId] = useState(
    initial?.counterparty_account_id ?? ""
  );
  const [investmentId, setInvestmentId] = useState(initial?.investment_id ?? "");
  const [categorySlug, setCategorySlug] = useState(
    initial?.category_slug ?? "comida"
  );
  const [merchant, setMerchant] = useState(initial?.merchant ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [err, setErr] = useState<string | null>(null);

  const visibleCategories = DEFAULT_FINANCE_CATEGORIES.filter((c) => {
    if (txType === "expense") return c.kind === "expense";
    if (txType === "income" || txType === "investment_yield") return c.kind === "income";
    return c.kind === "investment";
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numAmt = Number(amount);
    if (!Number.isFinite(numAmt) || numAmt <= 0) {
      setErr("Ingresa un monto válido mayor a cero.");
      return;
    }
    setErr(null);
    try {
      await onSubmit({
        tx_type: txType,
        amount: numAmt,
        currency,
        tx_date: txDate,
        account_id: accountId || null,
        counterparty_account_id: counterpartyId || null,
        investment_id: investmentId || null,
        category_slug: categorySlug,
        merchant: merchant.trim(),
        description: description.trim(),
      });
      onClose();
    } catch (submitErr) {
      setErr(submitErr instanceof Error ? submitErr.message : "No se pudo guardar.");
    }
  };

  return (
    <ModalFrame
      title={initial ? "Editar movimiento" : "Nuevo movimiento"}
      subtitle="Los pagos de tarjeta y transferencias no duplican gastos del mes."
      onClose={onClose}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1">
            <span className="text-xs font-medium text-muted">Tipo</span>
            <select
              value={txType}
              onChange={(e) => {
                const next = e.target.value as FinanceTxType;
                setTxType(next);
                if (next === "expense") setCategorySlug("comida");
                else if (next === "income") setCategorySlug("trabajo_proyecto");
                else if (next === "investment_yield") setCategorySlug("ganancia_inversion");
                else if (next === "card_payment") setCategorySlug("pago_tarjeta");
                else if (next === "transfer") setCategorySlug("transferencia");
                else if (next === "investment_buy") setCategorySlug("aporte_inversion");
                else setCategorySlug("retiro_inversion");
              }}
              className="input-field text-xs"
            >
              {FINANCE_TX_TYPES.map((t) => (
                <option key={t} value={t}>
                  {FINANCE_TX_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-xs font-medium text-muted">Fecha</span>
            <input
              type="date"
              value={txDate}
              onChange={(e) => setTxDate(e.target.value)}
              className="input-field text-xs font-mono"
              required
            />
          </label>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <label className="col-span-2 space-y-1">
            <span className="text-xs font-medium text-muted">Monto *</span>
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
              className="input-field text-sm font-semibold tabular-nums"
              required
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

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <label className="space-y-1">
            <span className="text-xs font-medium text-muted">Categoría</span>
            <select
              value={categorySlug}
              onChange={(e) => setCategorySlug(e.target.value)}
              className="input-field text-xs"
            >
              {visibleCategories.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-xs font-medium text-muted">
              {txType === "card_payment" || txType === "transfer"
                ? "Cuenta origen"
                : "Tarjeta / Cuenta"}
            </span>
            <select
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              className="input-field text-xs"
            >
              <option value="">Sin asignar</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {formatAccountDisplayName(a)} ({a.currency})
                </option>
              ))}
            </select>
          </label>
        </div>

        {(txType === "card_payment" || txType === "transfer") && (
          <label className="block space-y-1">
            <span className="text-xs font-medium text-muted">
              {txType === "card_payment" ? "Tarjeta a pagar" : "Cuenta destino"}
            </span>
            <select
              value={counterpartyId}
              onChange={(e) => setCounterpartyId(e.target.value)}
              className="input-field text-xs"
            >
              <option value="">Seleccionar…</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {formatAccountDisplayName(a)} ({a.currency})
                </option>
              ))}
            </select>
          </label>
        )}

        {(txType === "investment_buy" ||
          txType === "investment_sell" ||
          txType === "investment_yield") &&
          investments.length > 0 && (
            <label className="block space-y-1">
              <span className="text-xs font-medium text-muted">Inversión relacionada</span>
              <select
                value={investmentId}
                onChange={(e) => setInvestmentId(e.target.value)}
                className="input-field text-xs"
              >
                <option value="">General / sin vincular</option>
                {investments.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name} {i.ticker ? `(${i.ticker})` : ""}
                  </option>
                ))}
              </select>
            </label>
          )}

        <label className="block space-y-1">
          <span className="text-xs font-medium text-muted">Concepto / Comercio</span>
          <input
            type="text"
            value={merchant}
            onChange={(e) => setMerchant(e.target.value)}
            placeholder="Ej. Almuerzo, Proyecto cliente, Dividendo ETF"
            className="input-field text-xs"
          />
        </label>

        <label className="block space-y-1">
          <span className="text-xs font-medium text-muted">Nota (opcional)</span>
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Detalle adicional"
            className="input-field text-xs"
          />
        </label>

        {err && <p className="text-xs text-danger-text">{err}</p>}

        <div className="flex justify-end gap-2 pt-2 border-t border-line">
          <button type="button" onClick={onClose} className="btn-secondary text-xs !py-2 !px-3.5">
            Cancelar
          </button>
          <button type="submit" disabled={saving} className="btn-primary text-xs !py-2 !px-4">
            {saving ? "Guardando…" : initial ? "Guardar cambios" : "Registrar"}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}

export function AccountFormModal({
  initial,
  baseCurrency,
  saving,
  onClose,
  onSubmit,
}: {
  initial?: FinanceAccountWithCycle | null;
  baseCurrency: string;
  saving: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    name: string;
    account_type: FinanceAccountType;
    institution: string;
    last4: string;
    currency: string;
    current_balance: number;
    credit_limit: number | null;
    statement_balance: number | null;
    cut_off_day: number | null;
    payment_due_day: number | null;
    cut_off_reminder_enabled: boolean;
    notes: string;
    is_default: boolean;
  }) => Promise<void>;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [accountType, setAccountType] = useState<FinanceAccountType>(
    initial?.account_type ?? "credit_card"
  );
  const [institution, setInstitution] = useState(initial?.institution ?? "");
  const [last4, setLast4] = useState(initial?.last4 ?? "");
  const [currency, setCurrency] = useState(initial?.currency ?? baseCurrency);
  const [balance, setBalance] = useState(initial ? String(initial.current_balance) : "0");
  const [creditLimit, setCreditLimit] = useState(
    initial?.credit_limit !== null && initial?.credit_limit !== undefined
      ? String(initial.credit_limit)
      : ""
  );
  const [statementBalance, setStatementBalance] = useState(
    initial?.statement_balance !== null && initial?.statement_balance !== undefined
      ? String(initial.statement_balance)
      : ""
  );
  const [cutOffDay, setCutOffDay] = useState(
    initial?.cut_off_day ? String(initial.cut_off_day) : ""
  );
  const [dueDay, setDueDay] = useState(
    initial?.payment_due_day ? String(initial.payment_due_day) : ""
  );
  const [cutOffReminder, setCutOffReminder] = useState(
    initial?.cut_off_reminder_enabled ?? true
  );
  const [isDefault, setIsDefault] = useState(initial?.is_default ?? false);
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [err, setErr] = useState<string | null>(null);

  const isDebt = accountType === "credit_card" || accountType === "loan";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setErr("Ingresa un nombre para la tarjeta o cuenta.");
      return;
    }
    setErr(null);
    try {
      await onSubmit({
        name: name.trim(),
        account_type: accountType,
        institution: institution.trim(),
        last4: last4.replace(/\D/g, "").slice(-4),
        currency,
        current_balance: Number(balance) || 0,
        credit_limit: creditLimit ? Number(creditLimit) : null,
        statement_balance: statementBalance ? Number(statementBalance) : null,
        cut_off_day: cutOffDay ? Math.max(1, Math.min(31, Number(cutOffDay))) : null,
        payment_due_day: dueDay ? Math.max(1, Math.min(31, Number(dueDay))) : null,
        cut_off_reminder_enabled: cutOffReminder,
        notes: notes.trim(),
        is_default: isDefault,
      });
      onClose();
    } catch (submitErr) {
      setErr(submitErr instanceof Error ? submitErr.message : "No se pudo guardar.");
    }
  };

  return (
    <ModalFrame
      title={initial ? "Editar tarjeta / cuenta" : "Nueva tarjeta o cuenta"}
      subtitle="Con día de corte y pago, Colibrí te avisa 5 días antes, 2 días antes y el día límite."
      onClose={onClose}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <label className="space-y-1">
            <span className="text-xs font-medium text-muted">Tipo</span>
            <select
              value={accountType}
              onChange={(e) => setAccountType(e.target.value as FinanceAccountType)}
              className="input-field text-xs"
            >
              {FINANCE_ACCOUNT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {FINANCE_ACCOUNT_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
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

        <div className="grid grid-cols-3 gap-2">
          <label className="col-span-2 space-y-1">
            <span className="text-xs font-medium text-muted">Nombre *</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. BAC Visa, Cuenta BI, Efectivo"
              className="input-field text-xs"
              required
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-medium text-muted">Últimos 4</span>
            <input
              type="text"
              inputMode="numeric"
              maxLength={4}
              value={last4}
              onChange={(e) => setLast4(e.target.value.replace(/\D/g, "").slice(0, 4))}
              placeholder="4532"
              className="input-field text-xs font-mono tabular-nums"
            />
          </label>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1">
            <span className="text-xs font-medium text-muted">Banco / Institución</span>
            <input
              type="text"
              value={institution}
              onChange={(e) => setInstitution(e.target.value)}
              placeholder="Ej. Banco Industrial, BAC"
              className="input-field text-xs"
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-medium text-muted">
              {isDebt ? "Deuda actual" : "Saldo actual"}
            </span>
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              value={balance}
              onChange={(e) => setBalance(e.target.value)}
              className="input-field text-xs tabular-nums"
            />
          </label>
        </div>

        {isDebt && (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <label className="space-y-1">
                <span className="text-xs font-medium text-muted">Día corte (1-31)</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min="1"
                  max="31"
                  value={cutOffDay}
                  onChange={(e) => setCutOffDay(e.target.value)}
                  placeholder="15"
                  className="input-field text-xs tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs font-medium text-muted">Día pago (1-31)</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min="1"
                  max="31"
                  value={dueDay}
                  onChange={(e) => setDueDay(e.target.value)}
                  placeholder="5"
                  className="input-field text-xs tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs font-medium text-muted">Límite crédito</span>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0"
                  value={creditLimit}
                  onChange={(e) => setCreditLimit(e.target.value)}
                  placeholder="15000"
                  className="input-field text-xs tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs font-medium text-muted">Saldo al corte</span>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0"
                  value={statementBalance}
                  onChange={(e) => setStatementBalance(e.target.value)}
                  placeholder="Opcional"
                  className="input-field text-xs tabular-nums"
                />
              </label>
            </div>

            <label className="flex items-center gap-2 text-xs text-muted cursor-pointer">
              <input
                type="checkbox"
                checked={cutOffReminder}
                onChange={(e) => setCutOffReminder(e.target.checked)}
                className="rounded border-line"
              />
              <span>Avisarme también el día de corte para revisar saldo de contado</span>
            </label>
          </>
        )}

        <label className="flex items-center gap-2 text-xs text-muted cursor-pointer">
          <input
            type="checkbox"
            checked={isDefault}
            onChange={(e) => setIsDefault(e.target.checked)}
            className="rounded border-line"
          />
          <span>Usar como cuenta principal para gastos cuando no indique otra</span>
        </label>

        <label className="block space-y-1">
          <span className="text-xs font-medium text-muted">Notas</span>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Beneficios, cashback, tasa, etc."
            className="input-field text-xs"
          />
        </label>

        {err && <p className="text-xs text-danger-text">{err}</p>}

        <div className="flex justify-end gap-2 pt-2 border-t border-line">
          <button type="button" onClick={onClose} className="btn-secondary text-xs !py-2 !px-3.5">
            Cancelar
          </button>
          <button type="submit" disabled={saving} className="btn-primary text-xs !py-2 !px-4">
            {saving ? "Guardando…" : initial ? "Guardar cambios" : "Guardar"}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}

export function RecurringFormModal({
  initial,
  baseCurrency,
  accounts,
  saving,
  onClose,
  onSubmit,
}: {
  initial?: FinanceRecurringWithMetrics | null;
  baseCurrency: string;
  accounts: FinanceAccountWithCycle[];
  saving: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    kind: FinanceRecurringKind;
    name: string;
    amount: number;
    currency: string;
    frequency: FinanceRecurringFrequency;
    billing_day: number | null;
    next_due_date: string | null;
    account_id: string | null;
    total_installments: number | null;
    paid_installments: number;
    auto_log: boolean;
    notes: string;
  }) => Promise<void>;
}) {
  const [kind, setKind] = useState<FinanceRecurringKind>(initial?.kind ?? "subscription");
  const [name, setName] = useState(initial?.name ?? "");
  const [amount, setAmount] = useState(initial ? String(initial.amount) : "");
  const [currency, setCurrency] = useState(initial?.currency ?? baseCurrency);
  const [frequency, setFrequency] = useState<FinanceRecurringFrequency>(
    initial?.frequency ?? "monthly"
  );
  const [billingDay, setBillingDay] = useState(
    initial?.billing_day ? String(initial.billing_day) : ""
  );
  const [nextDueDate, setNextDueDate] = useState(initial?.next_due_date ?? "");
  const [accountId, setAccountId] = useState(initial?.account_id ?? "");
  const [totalInst, setTotalInst] = useState(
    initial?.total_installments ? String(initial.total_installments) : ""
  );
  const [paidInst, setPaidInst] = useState(
    initial ? String(initial.paid_installments) : "0"
  );
  const [autoLog, setAutoLog] = useState(initial?.auto_log ?? false);
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [err, setErr] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numAmt = Number(amount);
    if (!name.trim() || !Number.isFinite(numAmt) || numAmt <= 0) {
      setErr("Ingresa nombre y monto válido.");
      return;
    }
    setErr(null);
    try {
      await onSubmit({
        kind,
        name: name.trim(),
        amount: numAmt,
        currency,
        frequency,
        billing_day: billingDay ? Math.max(1, Math.min(31, Number(billingDay))) : null,
        next_due_date: nextDueDate || null,
        account_id: accountId || null,
        total_installments: totalInst ? Math.max(1, Number(totalInst)) : null,
        paid_installments: Math.max(0, Number(paidInst) || 0),
        auto_log: autoLog,
        notes: notes.trim(),
      });
      onClose();
    } catch (submitErr) {
      setErr(submitErr instanceof Error ? submitErr.message : "No se pudo guardar.");
    }
  };

  return (
    <ModalFrame
      title={initial ? "Editar suscripción / cuota" : "Nueva suscripción o cuota"}
      subtitle="Recibirás aviso 2 días antes y el día del cargo."
      onClose={onClose}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1">
            <span className="text-xs font-medium text-muted">Tipo</span>
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as FinanceRecurringKind)}
              className="input-field text-xs"
            >
              {FINANCE_RECURRING_KINDS.map((k) => (
                <option key={k} value={k}>
                  {FINANCE_RECURRING_KIND_LABELS[k]}
                </option>
              ))}
            </select>
          </label>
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
        </div>

        <label className="block space-y-1">
          <span className="text-xs font-medium text-muted">Nombre *</span>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ej. Netflix, Internet, Visacuota laptop"
            className="input-field text-xs"
            required
          />
        </label>

        <div className="grid grid-cols-3 gap-2">
          <label className="col-span-2 space-y-1">
            <span className="text-xs font-medium text-muted">Monto *</span>
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="input-field text-xs tabular-nums"
              required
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

        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1">
            <span className="text-xs font-medium text-muted">Día de cobro (1-31)</span>
            <input
              type="number"
              inputMode="numeric"
              min="1"
              max="31"
              value={billingDay}
              onChange={(e) => setBillingDay(e.target.value)}
              placeholder="15"
              className="input-field text-xs tabular-nums"
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-medium text-muted">Próxima fecha</span>
            <input
              type="date"
              value={nextDueDate}
              onChange={(e) => setNextDueDate(e.target.value)}
              className="input-field text-xs font-mono"
            />
          </label>
        </div>

        <label className="block space-y-1">
          <span className="text-xs font-medium text-muted">Tarjeta / Cuenta asociada</span>
          <select
            value={accountId}
            onChange={(e) => setAccountId(e.target.value)}
            className="input-field text-xs"
          >
            <option value="">Sin asignar</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {formatAccountDisplayName(a)} ({a.currency})
              </option>
            ))}
          </select>
        </label>

        {kind === "installment" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="text-xs font-medium text-muted">Total cuotas</span>
              <input
                type="number"
                inputMode="numeric"
                min="1"
                value={totalInst}
                onChange={(e) => setTotalInst(e.target.value)}
                placeholder="Ej. 12"
                className="input-field text-xs tabular-nums"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-medium text-muted">Cuotas pagadas</span>
              <input
                type="number"
                inputMode="numeric"
                min="0"
                value={paidInst}
                onChange={(e) => setPaidInst(e.target.value)}
                className="input-field text-xs tabular-nums"
              />
            </label>
          </div>
        )}

        <label className="flex items-center gap-2 text-xs text-muted cursor-pointer">
          <input
            type="checkbox"
            checked={autoLog}
            onChange={(e) => setAutoLog(e.target.checked)}
            className="rounded border-line"
          />
          <span>Registrar el movimiento automáticamente el día de cobro</span>
        </label>

        <label className="block space-y-1">
          <span className="text-xs font-medium text-muted">Notas</span>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="input-field text-xs"
          />
        </label>

        {err && <p className="text-xs text-danger-text">{err}</p>}

        <div className="flex justify-end gap-2 pt-2 border-t border-line">
          <button type="button" onClick={onClose} className="btn-secondary text-xs !py-2 !px-3.5">
            Cancelar
          </button>
          <button type="submit" disabled={saving} className="btn-primary text-xs !py-2 !px-4">
            {saving ? "Guardando…" : "Guardar"}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}

export function InvestmentFormModal({
  initial,
  saving,
  onClose,
  onSubmit,
}: {
  initial?: FinanceInvestmentWithMetrics | null;
  saving: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    name: string;
    ticker: string;
    asset_type: FinanceInvestmentAssetType;
    platform: string;
    currency: string;
    invested_capital: number;
    current_value: number;
    realized_gains: number;
    dividends_received: number;
    notes: string;
  }) => Promise<void>;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [ticker, setTicker] = useState(initial?.ticker ?? "");
  const [assetType, setAssetType] = useState<FinanceInvestmentAssetType>(
    initial?.asset_type ?? "etf"
  );
  const [platform, setPlatform] = useState(initial?.platform ?? "");
  const [currency, setCurrency] = useState(initial?.currency ?? "USD");
  const [invested, setInvested] = useState(initial ? String(initial.invested_capital) : "");
  const [currentValue, setCurrentValue] = useState(
    initial ? String(initial.current_value) : ""
  );
  const [realizedGains, setRealizedGains] = useState(
    initial ? String(initial.realized_gains) : "0"
  );
  const [dividends, setDividends] = useState(
    initial ? String(initial.dividends_received) : "0"
  );
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [err, setErr] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setErr("Ingresa el nombre de la inversión.");
      return;
    }
    const invNum = Math.max(0, Number(invested) || 0);
    const valNum = currentValue ? Math.max(0, Number(currentValue) || 0) : invNum;
    setErr(null);
    try {
      await onSubmit({
        name: name.trim(),
        ticker: ticker.trim().toUpperCase(),
        asset_type: assetType,
        platform: platform.trim(),
        currency,
        invested_capital: invNum,
        current_value: valNum,
        realized_gains: Number(realizedGains) || 0,
        dividends_received: Math.max(0, Number(dividends) || 0),
        notes: notes.trim(),
      });
      onClose();
    } catch (submitErr) {
      setErr(submitErr instanceof Error ? submitErr.message : "No se pudo guardar.");
    }
  };

  return (
    <ModalFrame
      title={initial ? "Editar inversión" : "Nueva posición de inversión"}
      subtitle="Rastrea capital invertido, valor actual, dividendos y ganancias realizadas."
      onClose={onClose}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
        <div className="grid grid-cols-3 gap-2">
          <label className="col-span-2 space-y-1">
            <span className="text-xs font-medium text-muted">Nombre *</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. S&P 500 (VOO), Plazo Fijo BI, Bitcoin"
              className="input-field text-xs"
              required
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-medium text-muted">Ticker</span>
            <input
              type="text"
              value={ticker}
              onChange={(e) => setTicker(e.target.value.toUpperCase())}
              placeholder="VOO"
              className="input-field text-xs font-mono uppercase"
            />
          </label>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <label className="space-y-1">
            <span className="text-xs font-medium text-muted">Clase</span>
            <select
              value={assetType}
              onChange={(e) => setAssetType(e.target.value as FinanceInvestmentAssetType)}
              className="input-field text-xs"
            >
              {FINANCE_INVESTMENT_ASSET_TYPES.map((t) => (
                <option key={t} value={t}>
                  {FINANCE_ASSET_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-xs font-medium text-muted">Plataforma</span>
            <input
              type="text"
              value={platform}
              onChange={(e) => setPlatform(e.target.value)}
              placeholder="IBKR, BI, Binance"
              className="input-field text-xs"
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

        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1">
            <span className="text-xs font-medium text-muted">Capital invertido</span>
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0"
              value={invested}
              onChange={(e) => setInvested(e.target.value)}
              placeholder="0.00"
              className="input-field text-xs tabular-nums"
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-medium text-muted">Valor actual</span>
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0"
              value={currentValue}
              onChange={(e) => setCurrentValue(e.target.value)}
              placeholder="Igual al invertido si es nueva"
              className="input-field text-xs tabular-nums"
            />
          </label>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1">
            <span className="text-xs font-medium text-muted">Ganancias realizadas</span>
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              value={realizedGains}
              onChange={(e) => setRealizedGains(e.target.value)}
              className="input-field text-xs tabular-nums"
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-medium text-muted">Dividendos / intereses</span>
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0"
              value={dividends}
              onChange={(e) => setDividends(e.target.value)}
              className="input-field text-xs tabular-nums"
            />
          </label>
        </div>

        <label className="block space-y-1">
          <span className="text-xs font-medium text-muted">Notas</span>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Tesis, tasa de interés anual, horizonte"
            className="input-field text-xs"
          />
        </label>

        {err && <p className="text-xs text-danger-text">{err}</p>}

        <div className="flex justify-end gap-2 pt-2 border-t border-line">
          <button type="button" onClick={onClose} className="btn-secondary text-xs !py-2 !px-3.5">
            Cancelar
          </button>
          <button type="submit" disabled={saving} className="btn-primary text-xs !py-2 !px-4">
            {saving ? "Guardando…" : "Guardar"}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}

export function FinancePrefsModal({
  preferences,
  saving,
  onClose,
  onSubmit,
}: {
  preferences: FinancePreferences;
  saving: boolean;
  onClose: () => void;
  onSubmit: (payload: Record<string, unknown>) => Promise<void>;
}) {
  const [baseCurrency, setBaseCurrency] = useState(preferences.base_currency);
  const [usdRate, setUsdRate] = useState(String(preferences.fx_rates.USD ?? 7.75));
  const [reminderHour, setReminderHour] = useState(preferences.reminder_hour_local);
  const [syncCalendar, setSyncCalendar] = useState(preferences.sync_due_dates_to_calendar);
  const [err, setErr] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const rate = Number(usdRate);
    if (!Number.isFinite(rate) || rate <= 0) {
      setErr("Ingresa una tasa de cambio USD válida.");
      return;
    }
    setErr(null);
    try {
      await onSubmit({
        base_currency: baseCurrency,
        fx_rates: { ...preferences.fx_rates, USD: rate },
        reminder_hour_local: reminderHour,
        sync_due_dates_to_calendar: syncCalendar,
      });
      onClose();
    } catch (submitErr) {
      setErr(submitErr instanceof Error ? submitErr.message : "No se pudo guardar.");
    }
  };

  return (
    <ModalFrame
      title="Preferencias de Finanzas"
      subtitle="Moneda base, tipo de cambio y horario de recordatorios de pagos."
      onClose={onClose}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1">
            <span className="text-xs font-medium text-muted">Moneda base</span>
            <select
              value={baseCurrency}
              onChange={(e) => setBaseCurrency(e.target.value)}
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
            <span className="text-xs font-medium text-muted">
              1 USD en {baseCurrency}
            </span>
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0.01"
              value={usdRate}
              onChange={(e) => setUsdRate(e.target.value)}
              className="input-field text-xs tabular-nums"
            />
          </label>
        </div>

        <label className="block space-y-1">
          <span className="text-xs font-medium text-muted">
            Hora diaria para avisos de pagos y cortes
          </span>
          <input
            type="time"
            value={reminderHour}
            onChange={(e) => setReminderHour(e.target.value)}
            className="input-field text-xs font-mono"
          />
        </label>

        <label className="flex items-center gap-2 text-xs text-muted cursor-pointer">
          <input
            type="checkbox"
            checked={syncCalendar}
            onChange={(e) => setSyncCalendar(e.target.checked)}
            className="rounded border-line"
          />
          <span>Mostrar fechas límite de tarjetas y suscripciones en /calendario</span>
        </label>

        {err && <p className="text-xs text-danger-text">{err}</p>}

        <div className="flex justify-end gap-2 pt-2 border-t border-line">
          <button type="button" onClick={onClose} className="btn-secondary text-xs !py-2 !px-3.5">
            Cancelar
          </button>
          <button type="submit" disabled={saving} className="btn-primary text-xs !py-2 !px-4">
            {saving ? "Guardando…" : "Guardar"}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}
