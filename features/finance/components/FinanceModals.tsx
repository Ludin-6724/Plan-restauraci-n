"use client";

import { useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { CurrencyToggle } from "./CurrencyToggle";
import { convertAmountBetweenCurrencies } from "../engine/billing-cycle";
import {
  COMMON_CURRENCIES,
  DEFAULT_FINANCE_CATEGORIES,
  FINANCE_ACCOUNT_TYPE_LABELS,
  FINANCE_ACCOUNT_TYPES,
  FINANCE_ASSET_TYPE_LABELS,
  FINANCE_DEBT_CATEGORIES,
  FINANCE_DEBT_CATEGORY_LABELS,
  FINANCE_INVESTMENT_ASSET_TYPES,
  FINANCE_RECURRING_FREQUENCIES,
  FINANCE_RECURRING_FREQUENCY_LABELS,
  FINANCE_RECURRING_KIND_LABELS,
  FINANCE_RECURRING_KINDS,
  FINANCE_TX_TYPE_LABELS,
  FINANCE_TX_TYPES,
  formatAccountDisplayName,
  formatMoney,
  type FinanceAccountType,
  type FinanceAccountWithCycle,
  type FinanceDebtCategory,
  type FinanceDebtWithMetrics,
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
  fxRates = { USD: 7.75 },
  accounts,
  investments,
  debts = [],
  saving,
  onClose,
  onSubmit,
}: {
  initial?: FinanceTransaction | null;
  defaultDate: string;
  baseCurrency: string;
  fxRates?: Record<string, number>;
  accounts: FinanceAccountWithCycle[];
  investments: FinanceInvestmentWithMetrics[];
  debts?: FinanceDebtWithMetrics[];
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
    debt_id: string | null;
    category_slug: string;
    merchant: string;
    description: string;
  }) => Promise<void>;
}) {
  const defaultAccountId =
    accounts.find((a) => a.is_default)?.id ??
    accounts.find(
      (a) =>
        a.account_type === "checking" ||
        a.account_type === "savings" ||
        a.account_type === "cash"
    )?.id ??
    "";

  const [txType, setTxType] = useState<FinanceTxType>(initial?.tx_type ?? "expense");
  const [amount, setAmount] = useState(initial ? String(initial.amount) : "");
  const [currency, setCurrency] = useState(initial?.currency ?? baseCurrency);
  const [txDate, setTxDate] = useState(initial?.tx_date ?? defaultDate);
  const [accountId, setAccountId] = useState(
    initial ? (initial.account_id ?? "") : defaultAccountId
  );
  const [counterpartyId, setCounterpartyId] = useState(
    initial?.counterparty_account_id ?? ""
  );
  const [investmentId, setInvestmentId] = useState(initial?.investment_id ?? "");
  const [debtId, setDebtId] = useState(initial?.debt_id ?? "");
  const [categorySlug, setCategorySlug] = useState(
    initial?.category_slug ?? "comida"
  );
  const [merchant, setMerchant] = useState(initial?.merchant ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [err, setErr] = useState<string | null>(null);

  const activeDebts = debts.filter((d) => d.status === "active" || d.id === debtId);

  const visibleCategories = DEFAULT_FINANCE_CATEGORIES.filter((c) => {
    if (txType === "expense" || txType === "debt_payment") return c.kind === "expense";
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
        debt_id: txType === "debt_payment" ? debtId || null : null,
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
      subtitle="Los pagos de tarjeta, abonos a deuda y transferencias no duplican gastos del mes."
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
                else if (next === "debt_payment") setCategorySlug("cuotas_deudas");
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

        <div className="space-y-2">
          <label className="block space-y-1">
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
          <CurrencyToggle
            value={currency}
            onChange={setCurrency}
            amount={Number(amount) || null}
            baseCurrency={baseCurrency}
            fxRates={fxRates}
            originalCurrency={initial?.currency ?? null}
            onConvertAmount={initial ? (v) => setAmount(String(v)) : undefined}
          />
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
              {txType === "card_payment" ||
              txType === "debt_payment" ||
              txType === "transfer"
                ? "Cuenta origen (capital)"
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

        {txType === "debt_payment" && activeDebts.length > 0 && (
          <label className="block space-y-1">
            <span className="text-xs font-medium text-muted">Deuda a abonar</span>
            <select
              value={debtId}
              onChange={(e) => {
                setDebtId(e.target.value);
                const selected = activeDebts.find((d) => d.id === e.target.value);
                if (selected && !merchant.trim()) {
                  setMerchant(selected.creditor);
                }
              }}
              className="input-field text-xs"
            >
              <option value="">Seleccionar deuda…</option>
              {activeDebts.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.creditor} — {d.title} (pend. {formatMoney(d.remaining_balance, d.currency)})
                </option>
              ))}
            </select>
          </label>
        )}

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
  defaultAccountType = "credit_card",
  baseCurrency,
  fxRates = { USD: 7.75 },
  saving,
  onClose,
  onSubmit,
}: {
  initial?: FinanceAccountWithCycle | null;
  defaultAccountType?: FinanceAccountType;
  baseCurrency: string;
  fxRates?: Record<string, number>;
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
    initial?.account_type ?? defaultAccountType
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
  const isLiquid =
    accountType === "checking" || accountType === "savings" || accountType === "cash";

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
      title={
        initial
          ? "Editar tarjeta / cuenta"
          : isLiquid
            ? "Agregar capital actual / cuenta"
            : "Nueva tarjeta o cuenta"
      }
      subtitle={
        isLiquid
          ? "Registra tu cuenta bancaria, ahorro o efectivo para reflejar tu capital disponible y flujo de caja."
          : "Con día de corte y pago, Colibrí te avisa 5 días antes, 2 días antes y el día límite."
      }
      onClose={onClose}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
        <div className="space-y-2.5">
          <label className="block space-y-1">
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
          <CurrencyToggle
            value={currency}
            onChange={setCurrency}
            amount={Number(balance) || null}
            baseCurrency={baseCurrency}
            fxRates={fxRates}
            originalCurrency={initial?.currency ?? null}
            onConvertAmount={initial ? (v) => setBalance(String(v)) : undefined}
          />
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

const USD_RECURRING_HINT_RE =
  /\b(vercel|supabase|chatgpt|openai|claude|cursor|github|netflix|spotify|icloud|apple|youtube|aws|cloudflare|figma|notion|linear|hosting|dominio|adobe|disney|hbo|max|prime)\b/i;

export function RecurringFormModal({
  initial,
  baseCurrency,
  fxRates = { USD: 7.75 },
  accounts,
  saving,
  onClose,
  onSubmit,
}: {
  initial?: FinanceRecurringWithMetrics | null;
  baseCurrency: string;
  fxRates?: Record<string, number>;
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
  const [currencyTouched, setCurrencyTouched] = useState(Boolean(initial));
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
            onChange={(e) => {
              const nextName = e.target.value;
              setName(nextName);
              if (!currencyTouched && USD_RECURRING_HINT_RE.test(nextName)) {
                setCurrency("USD");
              }
            }}
            placeholder="Ej. Vercel, Netflix, Internet, Visacuota laptop"
            className="input-field text-xs"
            required
          />
        </label>

        <div className="space-y-2">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-muted">Monto *</span>
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="input-field text-sm font-semibold tabular-nums"
              required
            />
          </label>
          <CurrencyToggle
            value={currency}
            onChange={(next) => {
              setCurrencyTouched(true);
              setCurrency(next);
            }}
            amount={Number(amount) || null}
            baseCurrency={baseCurrency}
            fxRates={fxRates}
            originalCurrency={initial?.currency ?? null}
            onConvertAmount={initial ? (v) => setAmount(String(v)) : undefined}
          />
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
  baseCurrency = "GTQ",
  fxRates = { USD: 7.75 },
  saving,
  onClose,
  onSubmit,
}: {
  initial?: FinanceInvestmentWithMetrics | null;
  baseCurrency?: string;
  fxRates?: Record<string, number>;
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

        <div className="grid grid-cols-2 gap-2">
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
        </div>

        <CurrencyToggle
          value={currency}
          onChange={setCurrency}
          amount={Number(currentValue || invested) || null}
          baseCurrency={baseCurrency}
          fxRates={fxRates}
          originalCurrency={initial?.currency ?? null}
          onConvertAmount={
            initial
              ? (v) => {
                  const prevVal = Number(currentValue) || 0;
                  const ratio = prevVal > 0 ? v / prevVal : 1;
                  setCurrentValue(String(v));
                  if (Number(invested) > 0) {
                    setInvested(String(Math.round(Number(invested) * ratio * 100) / 100));
                  }
                }
              : undefined
          }
        />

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

export function DebtFormModal({
  initial,
  baseCurrency,
  fxRates = { USD: 7.75 },
  saving,
  onClose,
  onSubmit,
}: {
  initial?: FinanceDebtWithMetrics | null;
  baseCurrency: string;
  fxRates?: Record<string, number>;
  saving: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    creditor: string;
    title: string;
    category: FinanceDebtCategory;
    currency: string;
    original_amount: number;
    remaining_balance: number;
    due_date: string | null;
    monthly_payment: number | null;
    notes: string;
  }) => Promise<void>;
}) {
  const [creditor, setCreditor] = useState(initial?.creditor ?? "");
  const [title, setTitle] = useState(initial?.title ?? "");
  const [category, setCategory] = useState<FinanceDebtCategory>(
    initial?.category ?? "person"
  );
  const [currency, setCurrency] = useState(initial?.currency ?? baseCurrency);
  const [originalAmount, setOriginalAmount] = useState(
    initial ? String(initial.original_amount) : ""
  );
  const [remainingBalance, setRemainingBalance] = useState(
    initial ? String(initial.remaining_balance) : ""
  );
  const [remainingTouched, setRemainingTouched] = useState(Boolean(initial));
  const [dueDate, setDueDate] = useState(initial?.due_date ?? "");
  const [monthlyPayment, setMonthlyPayment] = useState(
    initial?.monthly_payment ? String(initial.monthly_payment) : ""
  );
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [err, setErr] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!creditor.trim()) {
      setErr("Indica a quién le debes (persona, entidad o proveedor).");
      return;
    }
    const orig = Number(originalAmount);
    if (!Number.isFinite(orig) || orig <= 0) {
      setErr("Ingresa un monto válido mayor a cero.");
      return;
    }
    const rem = remainingBalance.trim() === "" ? orig : Number(remainingBalance);
    if (!Number.isFinite(rem) || rem < 0) {
      setErr("El saldo pendiente no puede ser negativo.");
      return;
    }
    setErr(null);
    try {
      await onSubmit({
        creditor: creditor.trim(),
        title: title.trim() || `Deuda con ${creditor.trim()}`,
        category,
        currency,
        original_amount: Math.max(orig, rem),
        remaining_balance: rem,
        due_date: dueDate || null,
        monthly_payment: monthlyPayment ? Number(monthlyPayment) : null,
        notes: notes.trim(),
      });
      onClose();
    } catch (submitErr) {
      setErr(submitErr instanceof Error ? submitErr.message : "No se pudo guardar.");
    }
  };

  return (
    <ModalFrame
      title={initial ? "Editar deuda general" : "Nueva deuda general"}
      subtitle="Registra dinero que le debes a personas, préstamos personales, impuestos o facturas pendientes."
      onClose={onClose}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <label className="space-y-1">
            <span className="text-xs font-medium text-muted">A quién le debes *</span>
            <input
              type="text"
              value={creditor}
              onChange={(e) => setCreditor(e.target.value)}
              placeholder="Ej. Carlos, Mamá, SAT, Proveedor"
              className="input-field text-xs"
              required
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-medium text-muted">Categoría</span>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as FinanceDebtCategory)}
              className="input-field text-xs"
            >
              {FINANCE_DEBT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {FINANCE_DEBT_CATEGORY_LABELS[c]}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className="block space-y-1">
          <span className="text-xs font-medium text-muted">Concepto / motivo</span>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ej. Préstamo reparación carro, Factura pendiente"
            className="input-field text-xs"
          />
        </label>

        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="text-xs font-medium text-muted">Monto total *</span>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                value={originalAmount}
                onChange={(e) => {
                  setOriginalAmount(e.target.value);
                  if (!remainingTouched) setRemainingBalance(e.target.value);
                }}
                placeholder="0.00"
                className="input-field text-xs font-semibold tabular-nums"
                required
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-medium text-muted">Saldo pendiente</span>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                value={remainingBalance}
                onChange={(e) => {
                  setRemainingTouched(true);
                  setRemainingBalance(e.target.value);
                }}
                placeholder="Igual al total"
                className="input-field text-xs font-semibold tabular-nums"
              />
            </label>
          </div>
          <CurrencyToggle
            value={currency}
            onChange={setCurrency}
            amount={Number(remainingBalance || originalAmount) || null}
            baseCurrency={baseCurrency}
            fxRates={fxRates}
            originalCurrency={initial?.currency ?? null}
            onConvertAmount={
              initial
                ? (convertedRem) => {
                    const prevRem = Number(remainingBalance) || 0;
                    const prevOrig = Number(originalAmount) || 0;
                    setRemainingBalance(String(convertedRem));
                    if (prevRem > 0 && prevOrig > 0) {
                      const ratio = convertedRem / prevRem;
                      setOriginalAmount(String(Math.round(prevOrig * ratio * 100) / 100));
                    } else {
                      setOriginalAmount(String(convertedRem));
                    }
                  }
                : undefined
            }
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1">
            <span className="text-xs font-medium text-muted">Fecha límite (opcional)</span>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="input-field text-xs font-mono"
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-medium text-muted">Abono acordado (opc.)</span>
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0.01"
              value={monthlyPayment}
              onChange={(e) => setMonthlyPayment(e.target.value)}
              placeholder="Ej. 500"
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
            placeholder="Acuerdo de pago, sin intereses, número de cuenta, etc."
            className="input-field text-xs"
          />
        </label>

        {err && <p className="text-xs text-danger-text">{err}</p>}

        <div className="flex justify-end gap-2 pt-2 border-t border-line">
          <button type="button" onClick={onClose} className="btn-secondary text-xs !py-2 !px-3.5">
            Cancelar
          </button>
          <button type="submit" disabled={saving} className="btn-primary text-xs !py-2 !px-4">
            {saving ? "Guardando…" : initial ? "Guardar cambios" : "Guardar deuda"}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}

export function DebtPaymentModal({
  debt,
  defaultDate,
  baseCurrency = "GTQ",
  fxRates = { USD: 7.75 },
  prefillFull = false,
  accounts,
  saving,
  onClose,
  onSubmit,
}: {
  debt: FinanceDebtWithMetrics;
  defaultDate: string;
  baseCurrency?: string;
  fxRates?: Record<string, number>;
  prefillFull?: boolean;
  accounts: FinanceAccountWithCycle[];
  saving: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    paid_amount: number;
    currency: string;
    from_account_id: string | null;
    tx_date: string;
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

  const suggestedAmount = prefillFull
    ? debt.remaining_balance
    : debt.monthly_payment && debt.monthly_payment < debt.remaining_balance
      ? debt.monthly_payment
      : debt.remaining_balance;

  const [payCurrency, setPayCurrency] = useState(debt.currency);
  const [amount, setAmount] = useState(String(suggestedAmount));
  const [fromAccountId, setFromAccountId] = useState(defaultLiquidId);
  const [txDate, setTxDate] = useState(defaultDate);
  const [notes, setNotes] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const selectedSourceAccount = liquidAccounts.find((a) => a.id === fromAccountId) ?? null;
  const numericAmt = Number(amount) || 0;
  const appliedToDebt =
    numericAmt > 0 && payCurrency !== debt.currency
      ? convertAmountBetweenCurrencies(
          numericAmt,
          payCurrency,
          debt.currency,
          baseCurrency,
          fxRates
        )
      : null;
  const deductedFromAccount =
    numericAmt > 0 && selectedSourceAccount && payCurrency !== selectedSourceAccount.currency
      ? convertAmountBetweenCurrencies(
          numericAmt,
          payCurrency,
          selectedSourceAccount.currency,
          baseCurrency,
          fxRates
        )
      : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numAmt = Number(amount);
    if (!Number.isFinite(numAmt) || numAmt <= 0) {
      setErr("Ingresa un monto de abono mayor a cero.");
      return;
    }
    setErr(null);
    try {
      await onSubmit({
        paid_amount: numAmt,
        currency: payCurrency,
        from_account_id: fromAccountId || null,
        tx_date: txDate,
        notes: notes.trim(),
      });
      onClose();
    } catch (submitErr) {
      setErr(submitErr instanceof Error ? submitErr.message : "No se pudo registrar el abono.");
    }
  };

  return (
    <ModalFrame
      title={`Registrar abono · ${debt.creditor}`}
      subtitle={`${debt.title} · Saldo pendiente: ${formatMoney(debt.remaining_balance, debt.currency)}`}
      onClose={onClose}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
        <div className="rounded-xl border border-line bg-surface-soft/50 px-3 py-2 text-[11px] text-muted">
          Este abono reduce tu saldo pendiente y se descuenta de tu capital actual, sin duplicar tus gastos operativos del mes.
        </div>

        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted">
                Monto ({payCurrency}) *
              </span>
              <button
                type="button"
                onClick={() => {
                  const fullInPayCur = convertAmountBetweenCurrencies(
                    debt.remaining_balance,
                    debt.currency,
                    payCurrency,
                    baseCurrency,
                    fxRates
                  );
                  setAmount(String(fullInPayCur));
                }}
                className="text-[11px] font-semibold text-primary-bright hover:underline cursor-pointer"
              >
                Liquidar total
              </button>
            </div>
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="input-field text-sm font-bold tabular-nums"
              required
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-medium text-muted">Fecha del abono</span>
            <input
              type="date"
              value={txDate}
              onChange={(e) => setTxDate(e.target.value)}
              className="input-field text-xs font-mono"
              required
            />
          </label>
        </div>

        <CurrencyToggle
          label="Moneda del abono"
          value={payCurrency}
          onChange={setPayCurrency}
          amount={numericAmt || null}
          baseCurrency={baseCurrency}
          fxRates={fxRates}
          originalCurrency={debt.currency}
          onConvertAmount={(v) => setAmount(String(v))}
        />

        {(appliedToDebt !== null || deductedFromAccount !== null) && (
          <div className="rounded-xl border border-primary/30 bg-primary/8 px-3 py-2 text-[11px] text-ink space-y-0.5 tabular-nums">
            {appliedToDebt !== null && (
              <p>
                Se descontarán <strong>{formatMoney(appliedToDebt, debt.currency)}</strong> de la deuda con {debt.creditor}.
              </p>
            )}
            {deductedFromAccount !== null && selectedSourceAccount && (
              <p>
                Saldrán <strong>{formatMoney(deductedFromAccount, selectedSourceAccount.currency)}</strong> de {formatAccountDisplayName(selectedSourceAccount)}.
              </p>
            )}
          </div>
        )}

        <label className="block space-y-1">
          <span className="text-xs font-medium text-muted">
            ¿Desde qué cuenta / capital sale el dinero?
          </span>
          <select
            value={fromAccountId}
            onChange={(e) => setFromAccountId(e.target.value)}
            className="input-field text-xs"
          >
            <option value="">No descontar de ninguna cuenta</option>
            {liquidAccounts.map((a) => (
              <option key={a.id} value={a.id}>
                {formatAccountDisplayName(a)} · Saldo {formatMoney(a.current_balance, a.currency)}
              </option>
            ))}
          </select>
        </label>

        <label className="block space-y-1">
          <span className="text-xs font-medium text-muted">Nota (opcional)</span>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Ej. Transferencia BI, abono en efectivo"
            className="input-field text-xs"
          />
        </label>

        {err && <p className="text-xs text-danger-text">{err}</p>}

        <div className="flex justify-end gap-2 pt-2 border-t border-line">
          <button type="button" onClick={onClose} className="btn-secondary text-xs !py-2 !px-3.5">
            Cancelar
          </button>
          <button type="submit" disabled={saving} className="btn-primary text-xs !py-2 !px-4">
            {saving ? "Registrando…" : "Confirmar abono"}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}
