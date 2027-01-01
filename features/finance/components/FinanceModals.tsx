"use client";

import { useState, type ReactNode } from "react";
import { CurrencyToggle } from "./CurrencyToggle";
import { FinanceModalFrame } from "./FinanceModalFrame";
import { AccountColorPicker } from "./AccountColorPicker";
import {
  normalizeAccountColorKey,
  resolveAccountColorKey,
  type AccountColorKey,
} from "../utils/account-colors";
import { PushToggleCard } from "@/features/notifications/components/PushToggleCard";
import { convertAmountBetweenCurrencies } from "../engine/billing-cycle";
import { computeMonthlyYieldFromAnnualRate } from "../engine/investment-cashflow";
import {
  COMMON_CURRENCIES,
  DEFAULT_FINANCE_CATEGORIES,
  FINANCE_ACCOUNT_TYPE_LABELS,
  FINANCE_ACCOUNT_TYPES,
  FINANCE_ASSET_TYPE_LABELS,
  FINANCE_DEBT_CATEGORIES,
  FINANCE_DEBT_CATEGORY_LABELS,
  FINANCE_INVESTMENT_ASSET_TYPES,
  FINANCE_INVOICE_SOURCE_LABELS,
  FINANCE_RECURRING_AMOUNT_MODE_LABELS,
  FINANCE_RECURRING_AMOUNT_MODES,
  FINANCE_RECURRING_FREQUENCIES,
  FINANCE_RECURRING_FREQUENCY_LABELS,
  FINANCE_RECURRING_KIND_LABELS,
  FINANCE_RECURRING_KINDS,
  FINANCE_TX_TYPE_LABELS,
  SAT_TAX_REGIME_LABELS,
  SAT_TAX_REGIMES,
  formatAccountDisplayName,
  formatMoney,
  isProductiveAssetType,
  type FinanceAccountType,
  type FinanceAccountWithCycle,
  type FinanceDebtCategory,
  type FinanceDebtWithMetrics,
  type FinanceInvestmentAssetType,
  type FinanceInvestmentWithMetrics,
  type FinanceInvoiceSource,
  type FinancePreferences,
  type FinanceRecurringAmountMode,
  type FinanceRecurringFrequency,
  type FinanceRecurringKind,
  type FinanceRecurringWithMetrics,
  type FinanceTransaction,
  type FinanceTxType,
  type RecurrenteInvoiceMode,
  type SatTaxRegime,
} from "../types";

function ModalFrame({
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

const PRIMARY_TX_TYPES: ReadonlyArray<{ id: FinanceTxType; label: string }> = [
  { id: "expense", label: "Gasto" },
  { id: "income", label: "Ingreso" },
  { id: "transfer", label: "Transferencia" },
];

const EXTRA_TX_TYPES: readonly FinanceTxType[] = [
  "card_payment",
  "debt_payment",
  "balance_adjustment",
  "investment_buy",
  "investment_sell",
  "investment_yield",
  "investment_loss",
  "investment_expense",
];

function defaultCategoryForTxType(next: FinanceTxType): string {
  switch (next) {
    case "expense":
      return "comida";
    case "income":
      return "trabajo_proyecto";
    case "investment_yield":
      return "ganancia_inversion";
    case "card_payment":
      return "pago_tarjeta";
    case "debt_payment":
      return "cuotas_deudas";
    case "transfer":
      return "transferencia";
    case "balance_adjustment":
      return "ajuste_arqueo";
    case "investment_buy":
      return "aporte_inversion";
    case "investment_sell":
      return "retiro_inversion";
    case "investment_loss":
      return "perdida_inversion";
    case "investment_expense":
      return "gasto_inversion";
  }
}

export function TransactionFormModal({
  initial,
  preset = null,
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
  preset?: {
    tx_type?: FinanceTxType;
    amount?: number;
    currency?: string;
    account_id?: string | null;
    counterparty_account_id?: string | null;
    merchant?: string;
    description?: string;
  } | null;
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
    is_invoiced?: boolean;
    invoice_source?: FinanceInvoiceSource;
    invoice_reference?: string;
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

  const [txType, setTxType] = useState<FinanceTxType>(
    initial?.tx_type ?? preset?.tx_type ?? "expense"
  );
  const [amount, setAmount] = useState(
    initial
      ? String(initial.amount)
      : preset?.amount
        ? String(preset.amount)
        : ""
  );
  const [currency, setCurrency] = useState(
    initial?.currency ?? preset?.currency ?? baseCurrency
  );
  const [txDate, setTxDate] = useState(initial?.tx_date ?? defaultDate);
  const [accountId, setAccountId] = useState(
    initial
      ? (initial.account_id ?? "")
      : preset?.account_id !== undefined
        ? (preset.account_id ?? "")
        : defaultAccountId
  );
  const [counterpartyId, setCounterpartyId] = useState(
    initial?.counterparty_account_id ?? preset?.counterparty_account_id ?? ""
  );
  const [investmentId, setInvestmentId] = useState(initial?.investment_id ?? "");
  const [debtId, setDebtId] = useState(initial?.debt_id ?? "");
  const [categorySlug, setCategorySlug] = useState(
    initial?.category_slug ??
      defaultCategoryForTxType(preset?.tx_type ?? "expense")
  );
  const [merchant, setMerchant] = useState(
    initial?.merchant ?? preset?.merchant ?? ""
  );
  const [description, setDescription] = useState(
    initial?.description ?? preset?.description ?? ""
  );
  const [isInvoiced, setIsInvoiced] = useState(Boolean(initial?.is_invoiced));
  const [invoiceSource, setInvoiceSource] = useState<
    Exclude<FinanceInvoiceSource, "">
  >(
    initial?.invoice_source === "subscription" ||
      initial?.invoice_source === "other"
      ? initial.invoice_source
      : "development"
  );
  const [invoiceReference, setInvoiceReference] = useState(
    initial?.invoice_reference ?? ""
  );
  const [showMoreTypes, setShowMoreTypes] = useState(
    Boolean(initial && EXTRA_TX_TYPES.includes(initial.tx_type))
  );
  const [savedAnotherBanner, setSavedAnotherBanner] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const activeDebts = debts.filter((d) => d.status === "active" || d.id === debtId);

  const visibleCategories = DEFAULT_FINANCE_CATEGORIES.filter((c) => {
    if (txType === "expense" || txType === "debt_payment") return c.kind === "expense";
    if (txType === "income" || txType === "investment_yield") return c.kind === "income";
    return c.kind === "investment";
  });

  const selectTxType = (next: FinanceTxType) => {
    setTxType(next);
    setCategorySlug(defaultCategoryForTxType(next));
  };

  const submitTransaction = async (keepOpen: boolean) => {
    const numAmt = Number(amount);
    if (!Number.isFinite(numAmt) || numAmt <= 0) {
      setErr("Ingresa un monto válido mayor a cero.");
      return;
    }
    setErr(null);
    setSavedAnotherBanner(null);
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
        is_invoiced: txType === "income" ? isInvoiced : false,
        invoice_source: txType === "income" && isInvoiced ? invoiceSource : "",
        invoice_reference:
          txType === "income" && isInvoiced ? invoiceReference.trim() : "",
      });
      if (keepOpen && !initial) {
        setAmount("");
        setMerchant("");
        setDescription("");
        setInvoiceReference("");
        setSavedAnotherBanner("Guardado. Puedes registrar el siguiente ahora.");
      } else {
        onClose();
      }
    } catch (submitErr) {
      setErr(submitErr instanceof Error ? submitErr.message : "No se pudo guardar.");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitTransaction(false);
  };

  return (
    <ModalFrame
      title={initial ? "Editar movimiento" : "Nuevo movimiento"}
      subtitle="Los pagos de tarjeta, abonos a deuda y transferencias no duplican gastos del mes."
      onClose={onClose}
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary min-h-11 sm:min-h-9 text-xs !py-2 !px-3.5 cursor-pointer"
          >
            Cancelar
          </button>
          {!initial && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void submitTransaction(true)}
              className="btn-secondary min-h-11 sm:min-h-9 text-xs !py-2 !px-3.5 cursor-pointer"
            >
              Guardar y otro
            </button>
          )}
          <button
            type="submit"
            form="colibri-tx-form"
            disabled={saving}
            className="btn-primary min-h-11 sm:min-h-9 text-xs !py-2 !px-4 cursor-pointer"
          >
            {saving ? "Guardando…" : initial ? "Guardar cambios" : "Registrar"}
          </button>
        </div>
      }
    >
      <form id="colibri-tx-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-muted">Tipo de movimiento</span>
            <button
              type="button"
              aria-expanded={showMoreTypes}
              onClick={() => setShowMoreTypes((v) => !v)}
              className="inline-flex min-h-9 items-center rounded-lg px-2 text-[11px] font-semibold text-primary-bright hover:bg-hover transition cursor-pointer"
            >
              {showMoreTypes ? "Ocultar más tipos" : "Más tipos (pagos, ajustes…)"}
            </button>
          </div>
          <div
            role="group"
            aria-label="Tipo principal de movimiento"
            className="grid grid-cols-3 gap-1 rounded-xl border border-line bg-surface-soft p-1"
          >
            {PRIMARY_TX_TYPES.map((opt) => {
              const active = txType === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => selectTxType(opt.id)}
                  className={`min-h-11 sm:min-h-9 rounded-lg px-2 text-xs font-semibold transition cursor-pointer ${
                    active
                      ? "bg-primary text-on-primary shadow-sm"
                      : "text-muted hover:text-ink hover:bg-hover"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          {showMoreTypes && (
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-subtle">
                Otros tipos (pagos de tarjeta, abonos, ajustes e inversiones)
              </span>
              <select
                aria-label="Seleccionar otro tipo de movimiento"
                value={EXTRA_TX_TYPES.includes(txType) ? txType : ""}
                onChange={(e) => {
                  if (e.target.value) selectTxType(e.target.value as FinanceTxType);
                }}
                className="input-field text-xs"
              >
                <option value="" disabled>
                  Elegir tipo especializado…
                </option>
                {EXTRA_TX_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {FINANCE_TX_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        <label className="block space-y-1">
          <span className="text-xs font-medium text-muted">Fecha</span>
          <input
            type="date"
            value={txDate}
            onChange={(e) => setTxDate(e.target.value)}
            className="input-field text-xs font-mono"
            required
          />
        </label>

        <div className="space-y-2">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-muted">Monto *</span>
            <input
              type="number"
              name="finance-tx-amount"
              autoComplete="off"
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

        {txType === "income" && (
          <div className="rounded-xl border border-line bg-surface-soft/50 p-3 space-y-2">
            <label className="flex items-center gap-2 text-xs text-ink font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={isInvoiced}
                onChange={(e) => setIsInvoiced(e.target.checked)}
                className="rounded border-line"
              />
              <span>Ingreso facturado (incluir en declaración SAT / FEL)</span>
            </label>
            {isInvoiced && (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 pt-1">
                <label className="space-y-1">
                  <span className="text-[11px] text-muted">Origen de facturación</span>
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
                    placeholder="Ej. Serie/Número o enlace FEL"
                    className="input-field text-xs"
                  />
                </label>
              </div>
            )}
          </div>
        )}

        {savedAnotherBanner && (
          <p role="status" aria-live="polite" className="text-xs font-medium text-success">
            {savedAnotherBanner}
          </p>
        )}
        {err && <p role="alert" className="text-xs text-danger-text">{err}</p>}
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
    available_credit: number | null;
    secondary_currency: string | null;
    secondary_balance: number;
    secondary_available_credit: number | null;
    secondary_statement_balance: number | null;
    secondary_minimum_payment: number | null;
    credit_limit: number | null;
    statement_balance: number | null;
    minimum_payment: number | null;
    monthly_interest_rate_pct: number | null;
    cut_off_day: number | null;
    payment_due_day: number | null;
    cut_off_reminder_enabled: boolean;
    notes: string;
    is_default: boolean;
    is_favorite: boolean;
    color_key: string;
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
  const [minimumPayment, setMinimumPayment] = useState(
    initial?.minimum_payment !== null && initial?.minimum_payment !== undefined
      ? String(initial.minimum_payment)
      : ""
  );
  const [monthlyInterestRate, setMonthlyInterestRate] = useState(
    initial?.monthly_interest_rate_pct !== null &&
      initial?.monthly_interest_rate_pct !== undefined
      ? String(initial.monthly_interest_rate_pct)
      : ""
  );
  const [availableCredit, setAvailableCredit] = useState(
    initial?.available_credit !== null && initial?.available_credit !== undefined
      ? String(initial.available_credit)
      : ""
  );
  const [hasSecondary, setHasSecondary] = useState(Boolean(initial?.secondary_currency));
  const [secondaryCurrency, setSecondaryCurrency] = useState(
    initial?.secondary_currency ?? (currency === "USD" ? "GTQ" : "USD")
  );
  const [secondaryBalance, setSecondaryBalance] = useState(
    initial?.secondary_currency ? String(initial.secondary_balance ?? 0) : ""
  );
  const [secondaryAvailableCredit, setSecondaryAvailableCredit] = useState(
    initial?.secondary_available_credit !== null &&
      initial?.secondary_available_credit !== undefined
      ? String(initial.secondary_available_credit)
      : ""
  );
  const [secondaryStatementBalance, setSecondaryStatementBalance] = useState(
    initial?.secondary_statement_balance !== null &&
      initial?.secondary_statement_balance !== undefined
      ? String(initial.secondary_statement_balance)
      : ""
  );
  const [secondaryMinimumPayment, setSecondaryMinimumPayment] = useState(
    initial?.secondary_minimum_payment !== null &&
      initial?.secondary_minimum_payment !== undefined
      ? String(initial.secondary_minimum_payment)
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
  const [isFavorite, setIsFavorite] = useState(initial?.is_favorite ?? false);
  const [colorKey, setColorKey] = useState<AccountColorKey | "">(
    normalizeAccountColorKey(initial?.color_key)
  );
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [err, setErr] = useState<string | null>(null);

  const isCard = accountType === "credit_card";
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
    const secActive = isCard && hasSecondary && secondaryCurrency !== currency;
    try {
      await onSubmit({
        name: name.trim(),
        account_type: accountType,
        institution: institution.trim(),
        last4: last4.replace(/\D/g, "").slice(-4),
        currency,
        current_balance: Number(balance) || 0,
        available_credit:
          isCard && availableCredit.trim() !== "" && Number.isFinite(Number(availableCredit))
            ? Number(availableCredit)
            : null,
        secondary_currency: secActive ? secondaryCurrency : null,
        secondary_balance: secActive ? Math.max(0, Number(secondaryBalance) || 0) : 0,
        secondary_available_credit:
          secActive &&
          secondaryAvailableCredit.trim() !== "" &&
          Number.isFinite(Number(secondaryAvailableCredit))
            ? Number(secondaryAvailableCredit)
            : null,
        secondary_statement_balance:
          secActive && secondaryStatementBalance.trim() !== ""
            ? Math.max(0, Number(secondaryStatementBalance) || 0)
            : null,
        secondary_minimum_payment:
          secActive && secondaryMinimumPayment.trim() !== ""
            ? Math.max(0, Number(secondaryMinimumPayment) || 0)
            : null,
        credit_limit: creditLimit ? Number(creditLimit) : null,
        statement_balance: statementBalance ? Number(statementBalance) : null,
        minimum_payment: minimumPayment ? Number(minimumPayment) : null,
        monthly_interest_rate_pct:
          isDebt &&
          monthlyInterestRate.trim() !== "" &&
          Number.isFinite(Number(monthlyInterestRate))
            ? Math.max(0, Math.min(25, Number(monthlyInterestRate)))
            : null,
        cut_off_day: cutOffDay ? Math.max(1, Math.min(31, Number(cutOffDay))) : null,
        payment_due_day: dueDay ? Math.max(1, Math.min(31, Number(dueDay))) : null,
        cut_off_reminder_enabled: cutOffReminder,
        notes: notes.trim(),
        is_default: isDefault,
        is_favorite: isFavorite,
        color_key: colorKey,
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
                <span className="text-xs font-medium text-muted">Pago contado</span>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0"
                  value={statementBalance}
                  onChange={(e) => setStatementBalance(e.target.value)}
                  placeholder="Al corte"
                  className="input-field text-xs tabular-nums"
                />
              </label>
            </div>

            <div
              className={`grid grid-cols-1 gap-2 ${isCard ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}
            >
              <label className="space-y-1">
                <span className="text-xs font-medium text-muted">
                  Pago mínimo ({currency})
                </span>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0"
                  value={minimumPayment}
                  onChange={(e) => setMinimumPayment(e.target.value)}
                  placeholder="Opcional"
                  className="input-field text-xs tabular-nums"
                />
              </label>
              {isCard && (
                <label className="space-y-1">
                  <span className="text-xs font-medium text-muted">
                    Disponible ({currency}, puede ser negativo)
                  </span>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    value={availableCredit}
                    onChange={(e) => setAvailableCredit(e.target.value)}
                    placeholder="Ej. -890.24"
                    className="input-field text-xs tabular-nums"
                  />
                </label>
              )}
              <label className="space-y-1">
                <span className="text-xs font-medium text-muted">
                  Tasa mensual % (opc.)
                </span>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0"
                  max="25"
                  value={monthlyInterestRate}
                  onChange={(e) => setMonthlyInterestRate(e.target.value)}
                  placeholder="Ej. 4.0"
                  className="input-field text-xs tabular-nums"
                />
              </label>
            </div>

            {isCard && (
              <label className="flex items-center gap-2 text-xs text-ink font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={hasSecondary}
                  onChange={(e) => setHasSecondary(e.target.checked)}
                  className="rounded border-line"
                />
                <span>Tarjeta bimoneda (también tiene deuda en USD)</span>
              </label>
            )}

            {isCard && hasSecondary && (
              <div className="rounded-xl border border-primary/30 bg-primary/6 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-primary-bright">
                    Deuda y pagos en segunda moneda
                  </span>
                  <select
                    aria-label="Moneda secundaria"
                    value={secondaryCurrency}
                    onChange={(e) => setSecondaryCurrency(e.target.value)}
                    className="rounded-lg border border-line bg-surface-raised px-2 py-0.5 text-xs font-mono font-semibold text-ink"
                  >
                    {COMMON_CURRENCIES.filter((c) => c !== currency).map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-muted">
                      Deuda ({secondaryCurrency})
                    </span>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      min="0"
                      value={secondaryBalance}
                      onChange={(e) => setSecondaryBalance(e.target.value)}
                      placeholder="0.00"
                      className="input-field text-xs tabular-nums"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-muted">
                      Contado ({secondaryCurrency})
                    </span>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      min="0"
                      value={secondaryStatementBalance}
                      onChange={(e) => setSecondaryStatementBalance(e.target.value)}
                      placeholder="Opcional"
                      className="input-field text-xs tabular-nums"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-muted">
                      Mínimo ({secondaryCurrency})
                    </span>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      min="0"
                      value={secondaryMinimumPayment}
                      onChange={(e) => setSecondaryMinimumPayment(e.target.value)}
                      placeholder="Opcional"
                      className="input-field text-xs tabular-nums"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-muted">
                      Disp. ({secondaryCurrency})
                    </span>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      value={secondaryAvailableCredit}
                      onChange={(e) => setSecondaryAvailableCredit(e.target.value)}
                      placeholder="-111.28"
                      className="input-field text-xs tabular-nums"
                    />
                  </label>
                </div>
              </div>
            )}

            <label className="flex items-center gap-2 text-xs text-muted cursor-pointer">
              <input
                type="checkbox"
                checked={cutOffReminder}
                onChange={(e) => setCutOffReminder(e.target.checked)}
                className="rounded border-line"
              />
              <span>Avisarme en el corte para subir captura y revisar Pago Contado</span>
            </label>
          </>
        )}

        <div className="space-y-1.5">
          <span className="text-xs font-medium text-muted block">
            Color visual (opcional)
          </span>
          <AccountColorPicker
            value={colorKey}
            autoColorKey={resolveAccountColorKey({
              color_key: "",
              account_type: accountType,
              institution,
              name,
            })}
            onChange={setColorKey}
          />
        </div>

        <label className="flex items-center gap-2 text-xs text-muted cursor-pointer">
          <input
            type="checkbox"
            checked={isFavorite}
            onChange={(e) => setIsFavorite(e.target.checked)}
            className="rounded border-line"
          />
          <span>Marcar como favorita (acceso rápido en Inicio y primero en Cuentas)</span>
        </label>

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

        {err && <p role="alert" className="text-xs text-danger-text">{err}</p>}

        <div className="flex justify-end gap-2 pt-2 border-t border-line">
          <button type="button" onClick={onClose} className="btn-secondary min-h-11 sm:min-h-9 text-xs !py-2 !px-3.5 cursor-pointer">
            Cancelar
          </button>
          <button type="submit" disabled={saving} className="btn-primary min-h-11 sm:min-h-9 text-xs !py-2 !px-4 cursor-pointer">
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
  preset,
  baseCurrency,
  fxRates = { USD: 7.75 },
  accounts,
  saving,
  onClose,
  onSubmit,
}: {
  initial?: FinanceRecurringWithMetrics | null;
  preset?: {
    name?: string;
    kind?: FinanceRecurringKind;
    amount_mode?: FinanceRecurringAmountMode;
    billing_day?: number;
  } | null;
  baseCurrency: string;
  fxRates?: Record<string, number>;
  accounts: FinanceAccountWithCycle[];
  saving: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    kind: FinanceRecurringKind;
    amount_mode: FinanceRecurringAmountMode;
    name: string;
    amount: number | null;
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
  const [kind, setKind] = useState<FinanceRecurringKind>(
    initial?.kind ?? preset?.kind ?? "bill"
  );
  const [amountMode, setAmountMode] = useState<FinanceRecurringAmountMode>(
    initial?.amount_mode ?? preset?.amount_mode ?? "fixed"
  );
  const [name, setName] = useState(initial?.name ?? preset?.name ?? "");
  const [amount, setAmount] = useState(
    initial?.amount !== null && initial?.amount !== undefined ? String(initial.amount) : ""
  );
  const [currency, setCurrency] = useState(initial?.currency ?? baseCurrency);
  const [currencyTouched, setCurrencyTouched] = useState(Boolean(initial));
  const [frequency, setFrequency] = useState<FinanceRecurringFrequency>(
    initial?.frequency ?? "monthly"
  );
  const [billingDay, setBillingDay] = useState(
    initial?.billing_day
      ? String(initial.billing_day)
      : preset?.billing_day
        ? String(preset.billing_day)
        : ""
  );
  const [nextDueDate, setNextDueDate] = useState(initial?.next_due_date ?? "");
  const [accountId, setAccountId] = useState(initial?.account_id ?? "");
  const [totalInst, setTotalInst] = useState(
    initial?.total_installments ? String(initial.total_installments) : ""
  );
  const [paidInst, setPaidInst] = useState(
    initial ? String(initial.paid_installments) : "0"
  );
  const [autoLog, setAutoLog] = useState(
    initial?.amount_mode === "variable" ? false : (initial?.auto_log ?? false)
  );
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [err, setErr] = useState<string | null>(null);

  const isVariable = amountMode === "variable";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setErr("Ingresa el nombre del gasto o servicio.");
      return;
    }
    const rawTrim = amount.trim();
    const numAmt = rawTrim ? Number(rawTrim) : null;
    if (!isVariable && (numAmt === null || !Number.isFinite(numAmt) || numAmt <= 0)) {
      setErr("Ingresa un monto válido mayor a 0 o cambia a modo Variable.");
      return;
    }
    if (isVariable && numAmt !== null && (!Number.isFinite(numAmt) || numAmt <= 0)) {
      setErr("Si colocas un estimado, debe ser mayor a 0 (o déjalo vacío).");
      return;
    }
    setErr(null);
    try {
      await onSubmit({
        kind,
        amount_mode: amountMode,
        name: name.trim(),
        amount: numAmt,
        currency,
        frequency,
        billing_day: billingDay ? Math.max(1, Math.min(31, Number(billingDay))) : null,
        next_due_date: nextDueDate || null,
        account_id: accountId || null,
        total_installments: totalInst ? Math.max(1, Number(totalInst)) : null,
        paid_installments: Math.max(0, Number(paidInst) || 0),
        auto_log: isVariable ? false : autoLog,
        notes: notes.trim(),
      });
      onClose();
    } catch (submitErr) {
      setErr(submitErr instanceof Error ? submitErr.message : "No se pudo guardar.");
    }
  };

  return (
    <ModalFrame
      title={initial ? "Editar gasto recurrente" : "Nuevo gasto recurrente"}
      subtitle="Recibirás resumen al inicio de semana, aviso 1 día antes y el mismo día del pago."
      onClose={onClose}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
        <div className="space-y-1">
          <span className="text-xs font-medium text-muted">Modalidad de monto</span>
          <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-line bg-surface-soft p-1">
            {FINANCE_RECURRING_AMOUNT_MODES.map((mode) => {
              const active = amountMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    setAmountMode(mode);
                    if (mode === "variable") setAutoLog(false);
                  }}
                  className={`rounded-lg px-2.5 py-2 text-xs font-semibold transition cursor-pointer ${
                    active
                      ? "bg-primary text-on-primary shadow-sm"
                      : "text-muted hover:text-ink"
                  }`}
                >
                  {FINANCE_RECURRING_AMOUNT_MODE_LABELS[mode]}
                </button>
              );
            })}
          </div>
          {isVariable && (
            <p className="text-[11px] text-subtle">
              Ideal para energía eléctrica, agua o teléfono: funciona como casilla de recordatorio mensual y al pagar ingresas cuánto salió este mes.
            </p>
          )}
        </div>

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
            placeholder="Ej. Alquiler, Energía eléctrica, Celular, Vercel"
            className="input-field text-xs"
            required
          />
        </label>

        <div className="space-y-2">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-muted">
              {isVariable ? "Estimado aproximado (opcional)" : "Monto *"}
            </span>
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder={isVariable ? "Déjalo vacío para solo recordatorio" : "Ej. 3500.00"}
              className="input-field text-sm font-semibold tabular-nums"
              required={!isVariable}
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
            onConvertAmount={initial && amount ? (v) => setAmount(String(v)) : undefined}
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1">
            <span className="text-xs font-medium text-muted">Día de cobro / aviso (1-31)</span>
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
            <option value="">Sin asignar (elegir al pagar)</option>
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

        {!isVariable && (
          <label className="flex items-center gap-2 text-xs text-muted cursor-pointer">
            <input
              type="checkbox"
              checked={autoLog}
              onChange={(e) => setAutoLog(e.target.checked)}
              className="rounded border-line"
            />
            <span>Registrar el movimiento automáticamente el día de cobro</span>
          </label>
        )}

        <label className="block space-y-1">
          <span className="text-xs font-medium text-muted">Notas</span>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="input-field text-xs"
          />
        </label>

        {err && <p role="alert" className="text-xs text-danger-text">{err}</p>}

        <div className="flex justify-end gap-2 pt-2 border-t border-line">
          <button type="button" onClick={onClose} className="btn-secondary min-h-11 sm:min-h-9 text-xs !py-2 !px-3.5 cursor-pointer">
            Cancelar
          </button>
          <button type="submit" disabled={saving} className="btn-primary min-h-11 sm:min-h-9 text-xs !py-2 !px-4 cursor-pointer">
            {saving ? "Guardando…" : "Guardar"}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}

export function RecurringPaymentModal({
  item,
  accounts,
  baseCurrency,
  fxRates = { USD: 7.75 },
  today,
  saving,
  onClose,
  onSubmit,
}: {
  item: FinanceRecurringWithMetrics;
  accounts: FinanceAccountWithCycle[];
  baseCurrency: string;
  fxRates?: Record<string, number>;
  today: string;
  saving: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    paid_amount: number;
    currency: string;
    from_account_id: string | null;
    skip_account_balance: boolean;
    log_transaction: boolean;
    tx_date: string;
    notes: string;
  }) => Promise<void>;
}) {
  const isIncome = item.kind === "income";
  const isVariable = item.isVariable || item.amount_mode === "variable";
  const selectableAccounts = isIncome
    ? accounts.filter(
        (a) =>
          a.account_type === "checking" ||
          a.account_type === "savings" ||
          a.account_type === "cash"
      )
    : accounts;
  const [paidAmount, setPaidAmount] = useState(
    !isVariable && item.amount !== null ? String(item.amount) : ""
  );
  const [currency, setCurrency] = useState(item.currency);
  const [accountId, setAccountId] = useState(
    item.account_id ??
      (isIncome
        ? selectableAccounts.find((a) => a.is_default)?.id ?? selectableAccounts[0]?.id ?? ""
        : "")
  );
  const [txDate, setTxDate] = useState(today);
  const [entryMode, setEntryMode] = useState<"new" | "already_logged">("new");
  const [notes, setNotes] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const isAlreadyLogged = entryMode === "already_logged";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numAmt = Number(paidAmount);
    if (!Number.isFinite(numAmt) || numAmt <= 0) {
      setErr("Ingresa el monto real pagado este mes (mayor a 0).");
      return;
    }
    setErr(null);
    try {
      await onSubmit({
        paid_amount: numAmt,
        currency,
        from_account_id: isAlreadyLogged ? null : accountId || null,
        skip_account_balance: isAlreadyLogged ? true : !accountId,
        log_transaction: !isAlreadyLogged,
        tx_date: txDate || today,
        notes: notes.trim(),
      });
      onClose();
    } catch (submitErr) {
      setErr(submitErr instanceof Error ? submitErr.message : "No se pudo registrar el pago.");
    }
  };

  return (
    <ModalFrame
      title={isIncome ? `Registrar cobro · ${item.name}` : `Registrar pago · ${item.name}`}
      subtitle={
        isIncome
          ? `Cobro recurrente · Fecha ${item.next_due_date}. Al confirmar, suma a tu cuenta y mueve el próximo aviso automáticamente.`
          : isVariable
            ? `Gasto variable · Vence ${item.next_due_date}. Ingresa cuánto se gastó este mes.`
            : `Gasto fijo · Vence ${item.next_due_date}. Confirma o ajusta el monto de este mes.`
      }
      onClose={onClose}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
        {/* 2-mode toggle: new expense vs already logged in Movimientos */}
        <div
          className="grid grid-cols-2 gap-1.5 rounded-xl border border-line bg-surface-soft p-1"
          role="tablist"
          aria-label="Modo de registro de pago"
        >
          <button
            type="button"
            role="tab"
            aria-selected={!isAlreadyLogged}
            onClick={() => setEntryMode("new")}
            className={`min-h-9 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition cursor-pointer ${
              !isAlreadyLogged
                ? "bg-primary text-on-primary"
                : "text-muted hover:text-ink"
            }`}
          >
            {isIncome ? "Registrar cobro nuevo" : "Registrar gasto nuevo"}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={isAlreadyLogged}
            onClick={() => setEntryMode("already_logged")}
            className={`min-h-9 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition cursor-pointer ${
              isAlreadyLogged
                ? "bg-primary text-on-primary"
                : "text-muted hover:text-ink"
            }`}
          >
            Ya estaba registrado
          </button>
        </div>

        {isAlreadyLogged && (
          <p className="rounded-xl border border-brand-accent-line bg-brand-accent-soft/60 px-3 py-2 text-[11px] text-ink">
            Solo marca este compromiso como pagado y guarda la fecha y monto sin crear otro movimiento ni volver a descontar el saldo de tu cuenta.
          </p>
        )}

        {isVariable && (item.last_paid_amount || item.amount) && (
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-line bg-surface-soft/70 p-2.5 text-[11px] text-muted">
            <span className="font-medium text-ink">Referencia rápida:</span>
            {item.last_paid_amount && (
              <button
                type="button"
                onClick={() => setPaidAmount(String(item.last_paid_amount))}
                className="rounded-lg border border-primary/40 bg-primary/12 px-2 py-0.5 font-semibold text-primary-bright hover:bg-primary hover:text-on-primary transition cursor-pointer"
              >
                Último pago: {formatMoney(item.last_paid_amount, item.currency)}
              </button>
            )}
            {item.amount && item.amount !== item.last_paid_amount && (
              <button
                type="button"
                onClick={() => setPaidAmount(String(item.amount))}
                className="rounded-lg border border-line bg-surface-raised px-2 py-0.5 font-semibold text-ink hover:border-primary/50 transition cursor-pointer"
              >
                Estimado: ~{formatMoney(item.amount, item.currency)}
              </button>
            )}
          </div>
        )}

        <div className="space-y-2">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-muted">
              {isIncome ? `Monto cobrado (${currency}) *` : `Monto pagado este mes (${currency}) *`}
            </span>
            <input
              type="number"
              name="recurring-paid-amount"
              autoComplete="off"
              inputMode="decimal"
              step="0.01"
              min="0.01"
              value={paidAmount}
              onChange={(e) => setPaidAmount(e.target.value)}
              placeholder="Ej. 485.00…"
              className="input-field text-base font-bold tabular-nums"
              required
            />
          </label>
          <CurrencyToggle
            value={currency}
            onChange={setCurrency}
            amount={Number(paidAmount) || null}
            baseCurrency={baseCurrency}
            fxRates={fxRates}
            originalCurrency={item.currency}
          />
        </div>

        <div className={`grid grid-cols-1 gap-2 ${isAlreadyLogged ? "" : "sm:grid-cols-2"}`}>
          {!isAlreadyLogged && (
            <label className="space-y-1">
              <span className="text-xs font-medium text-muted">
                {isIncome ? "Cuenta destino del ingreso" : "Cuenta / Tarjeta de pago"}
              </span>
              <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="input-field text-xs"
              >
                <option value="">Sin afectar saldo de cuenta</option>
                {selectableAccounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {formatAccountDisplayName(a)} ({a.currency})
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="space-y-1">
            <span className="text-xs font-medium text-muted">
              {isIncome ? "Fecha de cobro" : "Fecha de pago"}
            </span>
            <input
              type="date"
              value={txDate}
              onChange={(e) => setTxDate(e.target.value)}
              className="input-field text-xs font-mono"
            />
          </label>
        </div>

        {!isAlreadyLogged && (
          <label className="block space-y-1">
            <span className="text-xs font-medium text-muted">Nota opcional</span>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                isIncome ? "Ej. Transferencia recibida, efectivo" : "Ej. Recibo EEGSA diciembre"
              }
              className="input-field text-xs"
            />
          </label>
        )}

        {err && <p role="alert" className="text-xs text-danger-text">{err}</p>}

        <div className="flex justify-end gap-2 pt-2 border-t border-line">
          <button type="button" onClick={onClose} className="btn-secondary min-h-11 sm:min-h-9 text-xs !py-2 !px-3.5 cursor-pointer">
            Cancelar
          </button>
          <button type="submit" disabled={saving} className="btn-primary min-h-11 sm:min-h-9 text-xs !py-2 !px-4 cursor-pointer">
            {saving
              ? "Registrando…"
              : isAlreadyLogged
                ? "Marcar como pagado"
                : isIncome
                  ? "Confirmar cobro"
                  : "Confirmar pago"}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}

export function InvestmentFormModal({
  initial,
  accounts = [],
  baseCurrency = "GTQ",
  fxRates = { USD: 7.75 },
  saving,
  onClose,
  onSubmit,
}: {
  initial?: FinanceInvestmentWithMetrics | null;
  accounts?: FinanceAccountWithCycle[];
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
    source_account_id?: string | null;
    invested_capital: number;
    current_value: number;
    realized_gains: number;
    dividends_received: number;
    operating_expenses: number;
    expected_monthly_yield: number | null;
    yield_payout_day: number | null;
    notes: string;
  }) => Promise<void>;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [ticker, setTicker] = useState(initial?.ticker ?? "");
  const [assetType, setAssetType] = useState<FinanceInvestmentAssetType>(
    initial?.asset_type ?? "equipment"
  );
  const [platform, setPlatform] = useState(initial?.platform ?? "");
  const [currency, setCurrency] = useState(
    initial?.currency ?? (isProductiveAssetType("equipment") ? baseCurrency : "USD")
  );
  const [currencyTouched, setCurrencyTouched] = useState(Boolean(initial));
  const [sourceAccountId, setSourceAccountId] = useState("");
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
  const [operatingExpenses, setOperatingExpenses] = useState(
    initial ? String(initial.operating_expenses ?? 0) : "0"
  );
  const [expectedMonthlyYield, setExpectedMonthlyYield] = useState(
    initial?.expected_monthly_yield != null
      ? String(initial.expected_monthly_yield)
      : ""
  );
  const [yieldPayoutDay, setYieldPayoutDay] = useState(
    initial?.yield_payout_day != null ? String(initial.yield_payout_day) : ""
  );
  const [annualRateHelper, setAnnualRateHelper] = useState("");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [err, setErr] = useState<string | null>(null);

  const isProductive = isProductiveAssetType(assetType);

  const handleAssetTypeChange = (nextType: FinanceInvestmentAssetType) => {
    setAssetType(nextType);
    if (!currencyTouched) {
      setCurrency(isProductiveAssetType(nextType) ? baseCurrency : "USD");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setErr("Ingresa el nombre de la inversión o activo.");
      return;
    }
    const invNum = Math.max(0, Number(invested) || 0);
    const valNum = currentValue ? Math.max(0, Number(currentValue) || 0) : invNum;
    setErr(null);
    try {
      await onSubmit({
        name: name.trim(),
        ticker: isProductive ? "" : ticker.trim().toUpperCase(),
        asset_type: assetType,
        platform: platform.trim(),
        currency,
        ...(!initial ? { source_account_id: sourceAccountId || null } : {}),
        invested_capital: invNum,
        current_value: valNum,
        realized_gains: Number(realizedGains) || 0,
        dividends_received: Math.max(0, Number(dividends) || 0),
        operating_expenses: Math.max(0, Number(operatingExpenses) || 0),
        expected_monthly_yield:
          expectedMonthlyYield.trim() !== "" &&
          Number.isFinite(Number(expectedMonthlyYield)) &&
          Number(expectedMonthlyYield) >= 0
            ? Math.round(Number(expectedMonthlyYield) * 100) / 100
            : null,
        yield_payout_day:
          yieldPayoutDay.trim() !== "" &&
          Number.isFinite(Number(yieldPayoutDay))
            ? Math.min(31, Math.max(1, Math.round(Number(yieldPayoutDay))))
            : null,
        notes: notes.trim(),
      });
      onClose();
    } catch (submitErr) {
      setErr(submitErr instanceof Error ? submitErr.message : "No se pudo guardar.");
    }
  };

  return (
    <ModalFrame
      title={initial ? "Editar inversión / activo" : "Nueva inversión o activo productivo"}
      subtitle="Controla inversiones bursátiles o activos reales (máquinas, negocios) con utilidad neta y sin doble conteo."
      onClose={onClose}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
        <div className={isProductive ? "block" : "grid grid-cols-3 gap-2"}>
          <label className={isProductive ? "block space-y-1" : "col-span-2 space-y-1"}>
            <span className="text-xs font-medium text-muted">Nombre *</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={
                isProductive
                  ? "Ej. Máquina de café, Sublimadora, Negocio local"
                  : "Ej. S&P 500 (VOO), Plazo Fijo BI, Bitcoin"
              }
              className="input-field text-xs"
              required
            />
          </label>
          {!isProductive && (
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
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1">
            <span className="text-xs font-medium text-muted">Clase</span>
            <select
              value={assetType}
              onChange={(e) => handleAssetTypeChange(e.target.value as FinanceInvestmentAssetType)}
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
            <span className="text-xs font-medium text-muted">
              {isProductive ? "Ubicación / Referencia" : "Plataforma"}
            </span>
            <input
              type="text"
              value={platform}
              onChange={(e) => setPlatform(e.target.value)}
              placeholder={
                isProductive
                  ? "Ej. Taller, Local zona 10"
                  : "Ej. Banco Industrial, Broker, Bolsa"
              }
              className="input-field text-xs"
            />
          </label>
        </div>

        <CurrencyToggle
          value={currency}
          onChange={(next) => {
            setCurrencyTouched(true);
            setCurrency(next);
          }}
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

        {!initial && accounts.length > 0 && (
          <label className="block space-y-1">
            <span className="text-xs font-medium text-muted">
              Cuenta de origen (descontar capital inicial)
            </span>
            <select
              value={sourceAccountId}
              onChange={(e) => setSourceAccountId(e.target.value)}
              className="input-field text-xs"
            >
              <option value="">Sin mover cuenta (ya estaba invertido aparte)</option>
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  Descontar de {formatAccountDisplayName(acc)} ({formatMoney(acc.current_balance, acc.currency)})
                </option>
              ))}
            </select>
          </label>
        )}

        {initial && (
          <div className={`grid gap-2 ${isProductive ? "grid-cols-3" : "grid-cols-2"}`}>
            <label className="space-y-1">
              <span className="text-xs font-medium text-muted">
                {isProductive ? "Ingresos gen." : "Ganancias real."}
              </span>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                value={realizedGains}
                onChange={(e) => setRealizedGains(e.target.value)}
                className="input-field text-xs tabular-nums"
              />
            </label>
            {isProductive && (
              <label className="space-y-1">
                <span className="text-xs font-medium text-muted">Gastos operat.</span>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0"
                  value={operatingExpenses}
                  onChange={(e) => setOperatingExpenses(e.target.value)}
                  className="input-field text-xs tabular-nums"
                />
              </label>
            )}
            <label className="space-y-1">
              <span className="text-xs font-medium text-muted">Dividendos / int.</span>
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
        )}

        <div className="rounded-xl border border-line bg-surface-soft/45 p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-ink">
              Flujo mensual esperado (opcional)
            </span>
            <div className="flex items-center gap-1.5 text-[11px]">
              <input
                type="number"
                inputMode="decimal"
                step="0.1"
                min="0"
                max="300"
                value={annualRateHelper}
                onChange={(e) => setAnnualRateHelper(e.target.value)}
                placeholder="% anual"
                aria-label="Calcular flujo mensual desde porcentaje anual"
                className="input-field !w-20 !py-1 text-[11px] tabular-nums"
              />
              <button
                type="button"
                onClick={() => {
                  const baseCap = Number(invested || currentValue) || 0;
                  const pct = Number(annualRateHelper) || 0;
                  const calc = computeMonthlyYieldFromAnnualRate(baseCap, pct);
                  if (calc > 0) setExpectedMonthlyYield(String(calc));
                }}
                className="rounded-lg border border-line bg-surface-raised px-2 py-1 text-[11px] font-medium text-primary-bright hover:border-primary/50 cursor-pointer"
              >
                Calcular/mes
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="text-[11px] font-medium text-muted">
                Retorno esperado / mes ({currency})
              </span>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                value={expectedMonthlyYield}
                onChange={(e) => setExpectedMonthlyYield(e.target.value)}
                placeholder="Ej. 1500"
                className="input-field text-xs tabular-nums"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-medium text-muted">
                Día habitual de cobro (1–31)
              </span>
              <input
                type="number"
                inputMode="numeric"
                min="1"
                max="31"
                value={yieldPayoutDay}
                onChange={(e) => setYieldPayoutDay(e.target.value)}
                placeholder="Ej. 28"
                className="input-field text-xs tabular-nums"
              />
            </label>
          </div>
          <p className="text-[11px] text-subtle">
            Te ayuda a comparar cuánto produce realmente cada mes y estimar en cuántos
            meses recuperas tu capital.
          </p>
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

        {err && <p role="alert" className="text-xs text-danger-text">{err}</p>}

        <div className="flex justify-end gap-2 pt-2 border-t border-line">
          <button type="button" onClick={onClose} className="btn-secondary min-h-11 sm:min-h-9 text-xs !py-2 !px-3.5 cursor-pointer">
            Cancelar
          </button>
          <button type="submit" disabled={saving} className="btn-primary min-h-11 sm:min-h-9 text-xs !py-2 !px-4 cursor-pointer">
            {saving ? "Guardando…" : "Guardar"}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}

export function FinancePrefsModal({
  preferences,
  accounts = [],
  saving,
  isSaasCustomer = false,
  onClose,
  onSubmit,
  onEnsureRecurrenteAccount,
}: {
  preferences: FinancePreferences;
  accounts?: FinanceAccountWithCycle[];
  saving: boolean;
  isSaasCustomer?: boolean;
  onClose: () => void;
  onSubmit: (payload: Record<string, unknown>) => Promise<void>;
  onEnsureRecurrenteAccount?: () => Promise<string | null>;
}) {
  const [baseCurrency, setBaseCurrency] = useState(preferences.base_currency);
  const [usdRate, setUsdRate] = useState(String(preferences.fx_rates.USD ?? 7.75));
  const [reminderHour, setReminderHour] = useState(preferences.reminder_hour_local);
  const [syncCalendar, setSyncCalendar] = useState(preferences.sync_due_dates_to_calendar);
  const [weeklyDigestEnabled, setWeeklyDigestEnabled] = useState(
    preferences.weekly_digest_enabled ?? true
  );
  const [weeklyDigestDay, setWeeklyDigestDay] = useState<0 | 1>(
    preferences.weekly_digest_day === 0 ? 0 : 1
  );
  const [satTaxEnabled, setSatTaxEnabled] = useState(
    Boolean(preferences.sat_tax_enabled)
  );
  const [satTaxRegime, setSatTaxRegime] = useState<SatTaxRegime>(
    preferences.sat_tax_regime ?? "pequeno_contribuyente"
  );
  const [satTaxRatePct, setSatTaxRatePct] = useState(
    String(preferences.sat_tax_rate_pct ?? 5)
  );
  const [satReminderCadence, setSatReminderCadence] = useState<
    "last_day" | "early_and_last_day"
  >(() => {
    const days = preferences.sat_reminder_days ?? [31];
    return days.length === 1 && days[0] === 31
      ? "last_day"
      : "early_and_last_day";
  });
  const [recurrenteAccountId, setRecurrenteAccountId] = useState(
    preferences.recurrente_holding_account_id ?? ""
  );
  const [recurrenteInvoiceMode, setRecurrenteInvoiceMode] =
    useState<RecurrenteInvoiceMode>(
      preferences.recurrente_invoice_mode ?? "all_card_charges"
    );
  const [creatingRecurrente, setCreatingRecurrente] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const liquidAccounts = accounts.filter(
    (a) =>
      a.account_type === "checking" ||
      a.account_type === "savings" ||
      a.account_type === "cash"
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const rate = Number(usdRate);
    if (!Number.isFinite(rate) || rate <= 0) {
      setErr("Ingresa una tasa de cambio USD válida.");
      return;
    }
    const taxRate = Number(satTaxRatePct);
    if (satTaxEnabled && (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 50)) {
      setErr("Ingresa un porcentaje SAT válido (0% a 50%).");
      return;
    }
    setErr(null);
    try {
      await onSubmit({
        base_currency: baseCurrency,
        fx_rates: { ...preferences.fx_rates, USD: rate },
        reminder_hour_local: reminderHour,
        sync_due_dates_to_calendar: syncCalendar,
        weekly_digest_enabled: weeklyDigestEnabled,
        weekly_digest_day: weeklyDigestDay,
        sat_tax_enabled: satTaxEnabled,
        sat_tax_regime: satTaxRegime,
        sat_tax_rate_pct: Number.isFinite(taxRate) ? taxRate : 5,
        sat_reminder_days:
          satReminderCadence === "last_day" ? [31] : [25, 28, 31],
        recurrente_holding_account_id: recurrenteAccountId || null,
        recurrente_invoice_mode: recurrenteInvoiceMode,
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

        {/* Device Web Push activation (iPhone Home Screen PWA, Android & Desktop) */}
        <PushToggleCard variant="finance" compact />

        <label className="flex items-center gap-2 text-xs text-muted cursor-pointer">
          <input
            type="checkbox"
            checked={syncCalendar}
            onChange={(e) => setSyncCalendar(e.target.checked)}
            className="rounded border-line"
          />
          <span>
            {isSaasCustomer
              ? "Sincronizar fechas límite de pagos y cobros en mi Calendario"
              : "Mostrar fechas límite de tarjetas y gastos recurrentes en /calendario"}
          </span>
        </label>

        <div className="space-y-2 rounded-xl border border-line bg-surface-soft/50 p-3">
          <label className="flex items-center gap-2 text-xs text-ink font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={weeklyDigestEnabled}
              onChange={(e) => setWeeklyDigestEnabled(e.target.checked)}
              className="rounded border-line"
            />
            <span>Resumen semanal de cobros programados</span>
          </label>
          {weeklyDigestEnabled && (
            <label className="block space-y-1">
              <span className="text-[11px] text-muted">Día de envío al iniciar la semana</span>
              <select
                value={weeklyDigestDay}
                onChange={(e) => setWeeklyDigestDay(Number(e.target.value) === 0 ? 0 : 1)}
                className="input-field text-xs"
              >
                <option value={1}>Lunes (inicio de semana)</option>
                <option value={0}>Domingo</option>
              </select>
            </label>
          )}
          <p className="text-[11px] text-subtle">
            Cada gasto recurrente además te avisa 1 día antes y el mismo día del cobro.
          </p>
        </div>

        {/* Guatemala SAT Tax Reminders & Dedicated Recurrente Holding Account */}
        <div className="space-y-2.5 rounded-xl border border-line bg-surface-soft/50 p-3">
          <label className="flex items-center gap-2 text-xs text-ink font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={satTaxEnabled}
              onChange={(e) => setSatTaxEnabled(e.target.checked)}
              className="rounded border-line"
            />
            <span>Recordarme declarar impuestos SAT a fin de mes</span>
          </label>

          {satTaxEnabled && (
            <div className="space-y-2.5 pt-1">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label className="space-y-1">
                  <span className="text-[11px] text-muted">Régimen SAT</span>
                  <select
                    value={satTaxRegime}
                    onChange={(e) => {
                      const next = e.target.value as SatTaxRegime;
                      setSatTaxRegime(next);
                      if (next === "pequeno_contribuyente") setSatTaxRatePct("5");
                      else if (next === "regimen_general") setSatTaxRatePct("12");
                    }}
                    className="input-field text-xs"
                  >
                    {SAT_TAX_REGIMES.map((r) => (
                      <option key={r} value={r}>
                        {SAT_TAX_REGIME_LABELS[r]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-muted">Tasa estimada (%)</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.5"
                    min="0"
                    max="50"
                    value={satTaxRatePct}
                    onChange={(e) => setSatTaxRatePct(e.target.value)}
                    className="input-field text-xs tabular-nums"
                  />
                </label>
              </div>

              {!isSaasCustomer && (
                <>
                  <div className="space-y-1">
                    <span className="block text-[11px] text-muted">
                      Cuenta temporal de Recurrente (cobros con tarjeta antes de retirar)
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={recurrenteAccountId}
                        onChange={(e) => setRecurrenteAccountId(e.target.value)}
                        className="input-field flex-1 min-w-[160px] text-xs"
                      >
                        <option value="">Automático (buscar o crear Recurrente)</option>
                        {liquidAccounts.map((acc) => (
                          <option key={acc.id} value={acc.id}>
                            {formatAccountDisplayName(acc)} ({acc.currency})
                          </option>
                        ))}
                      </select>
                      {onEnsureRecurrenteAccount && (
                        <button
                          type="button"
                          disabled={creatingRecurrente || saving}
                          onClick={async () => {
                            setCreatingRecurrente(true);
                            try {
                              const id = await onEnsureRecurrenteAccount();
                              if (id) setRecurrenteAccountId(id);
                            } finally {
                              setCreatingRecurrente(false);
                            }
                          }}
                          className="btn-secondary min-h-9 px-3 text-[11px] shrink-0 cursor-pointer disabled:opacity-50"
                        >
                          {creatingRecurrente ? "Creando…" : "Abrir Cuenta Recurrente"}
                        </button>
                      )}
                    </div>
                  </div>

                  <label className="block space-y-1">
                    <span className="text-[11px] text-muted">
                      Facturación automática en suscripciones Recurrente
                    </span>
                    <select
                      value={recurrenteInvoiceMode}
                      onChange={(e) =>
                        setRecurrenteInvoiceMode(
                          e.target.value as RecurrenteInvoiceMode
                        )
                      }
                      className="input-field text-xs"
                    >
                      <option value="all_card_charges">
                        Marcar siempre como facturado (FEL automático en Recurrente)
                      </option>
                      <option value="only_with_fel">
                        Marcar solo cuando exista enlace FEL adjunto
                      </option>
                    </select>
                  </label>
                </>
              )}

              <label className="block space-y-1">
                <span className="text-[11px] text-muted">
                  Cuándo recordarte declarar ante la SAT
                </span>
                <select
                  value={satReminderCadence}
                  onChange={(e) =>
                    setSatReminderCadence(
                      e.target.value === "early_and_last_day"
                        ? "early_and_last_day"
                        : "last_day"
                    )
                  }
                  className="input-field text-xs"
                >
                  <option value="last_day">
                    Último día del mes (recomendado — evita rectificar formulario)
                  </option>
                  <option value="early_and_last_day">
                    Anticipado (días 25, 28 y último día del mes)
                  </option>
                </select>
              </label>

              <p className="text-[11px] text-subtle">
                {satReminderCadence === "last_day"
                  ? "Te avisa el último día calendario de cada mes (28/29 en feb, 30 o 31) y los días 1, 3 y 5 si quedó pendiente. Solo suma ingresos facturados."
                  : "Te avisa los días 25, 28 y cierre de mes (y los primeros días del mes siguiente si quedó pendiente). Solo suma ingresos facturados."}
              </p>
            </div>
          )}
        </div>

        {err && <p role="alert" className="text-xs text-danger-text">{err}</p>}

        <div className="flex justify-end gap-2 pt-2 border-t border-line">
          <button type="button" onClick={onClose} className="btn-secondary min-h-11 sm:min-h-9 text-xs !py-2 !px-3.5 cursor-pointer">
            Cancelar
          </button>
          <button type="submit" disabled={saving} className="btn-primary min-h-11 sm:min-h-9 text-xs !py-2 !px-4 cursor-pointer">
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

        {err && <p role="alert" className="text-xs text-danger-text">{err}</p>}

        <div className="flex justify-end gap-2 pt-2 border-t border-line">
          <button type="button" onClick={onClose} className="btn-secondary min-h-11 sm:min-h-9 text-xs !py-2 !px-3.5 cursor-pointer">
            Cancelar
          </button>
          <button type="submit" disabled={saving} className="btn-primary min-h-11 sm:min-h-9 text-xs !py-2 !px-4 cursor-pointer">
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

        {err && <p role="alert" className="text-xs text-danger-text">{err}</p>}

        <div className="flex justify-end gap-2 pt-2 border-t border-line">
          <button type="button" onClick={onClose} className="btn-secondary min-h-11 sm:min-h-9 text-xs !py-2 !px-3.5 cursor-pointer">
            Cancelar
          </button>
          <button type="submit" disabled={saving} className="btn-primary min-h-11 sm:min-h-9 text-xs !py-2 !px-4 cursor-pointer">
            {saving ? "Registrando…" : "Confirmar abono"}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}

export function CardPaymentModal({
  card,
  initialTier = "full",
  baseCurrency = "GTQ",
  fxRates = { USD: 7.75 },
  accounts,
  saving,
  onClose,
  onOpenScanner,
  onSubmit,
}: {
  card: FinanceAccountWithCycle;
  initialTier?: "full" | "minimum" | "custom";
  baseCurrency?: string;
  fxRates?: Record<string, number>;
  accounts: FinanceAccountWithCycle[];
  saving: boolean;
  onClose: () => void;
  onOpenScanner?: () => void;
  onSubmit: (payload: {
    payment_tier: "full" | "minimum" | "custom";
    paid_amount: number;
    secondary_paid_amount: number;
    fx_rate_override?: number | null;
    from_account_id: string | null;
  }) => Promise<void>;
}) {
  const cyc = card.cycle;
  const hasSecondary = Boolean(card.secondary_currency);
  const liquidAccounts = accounts.filter(
    (a) =>
      a.account_type === "checking" ||
      a.account_type === "savings" ||
      a.account_type === "cash"
  );
  const defaultLiquidId =
    liquidAccounts.find((a) => a.is_default)?.id ?? liquidAccounts[0]?.id ?? "";

  const fullPrimary =
    cyc?.amountDueEstimate ?? card.statement_balance ?? card.current_balance;
  const fullSecondary = hasSecondary
    ? cyc?.secondaryAmountDueEstimate ??
      card.secondary_statement_balance ??
      card.secondary_balance ??
      0
    : 0;
  const minPrimary = cyc?.minimumDueEstimate ?? card.minimum_payment ?? 0;
  const minSecondary = hasSecondary
    ? cyc?.secondaryMinimumDueEstimate ?? card.secondary_minimum_payment ?? 0
    : 0;
  const secCur = card.secondary_currency ?? "USD";
  const defaultSecFxRate =
    fxRates[secCur] && Number.isFinite(fxRates[secCur]) && fxRates[secCur] > 0
      ? fxRates[secCur]
      : 7.75;

  const [tier, setTier] = useState<"full" | "minimum" | "custom">(initialTier);
  const [primaryAmt, setPrimaryAmt] = useState(
    String(
      initialTier === "minimum"
        ? minPrimary
        : initialTier === "full"
          ? fullPrimary
          : fullPrimary
    )
  );
  const [secondaryAmt, setSecondaryAmt] = useState(
    hasSecondary
      ? String(initialTier === "minimum" ? minSecondary : fullSecondary)
      : "0"
  );
  const [fxRateInput, setFxRateInput] = useState(String(defaultSecFxRate));
  const [fromAccountId, setFromAccountId] = useState(defaultLiquidId);
  const [err, setErr] = useState<string | null>(null);

  const selectTier = (nextTier: "full" | "minimum" | "custom") => {
    setTier(nextTier);
    if (nextTier === "full") {
      setPrimaryAmt(String(fullPrimary));
      if (hasSecondary) setSecondaryAmt(String(fullSecondary));
    } else if (nextTier === "minimum") {
      setPrimaryAmt(String(minPrimary));
      if (hasSecondary) setSecondaryAmt(String(minSecondary));
    }
  };

  const pNum = Math.max(0, Number(primaryAmt) || 0);
  const sNum = hasSecondary ? Math.max(0, Number(secondaryAmt) || 0) : 0;
  const selectedSourceAcc =
    liquidAccounts.find((a) => a.id === fromAccountId) ?? null;
  const needsCrossCurrencyFx = Boolean(
    hasSecondary &&
      card.secondary_currency &&
      sNum > 0 &&
      (!selectedSourceAcc || selectedSourceAcc.currency !== card.secondary_currency)
  );
  const parsedFxRate = Number(fxRateInput);
  const effectiveSecFx =
    Number.isFinite(parsedFxRate) && parsedFxRate > 0 && parsedFxRate <= 1000
      ? parsedFxRate
      : defaultSecFxRate;
  const effectiveFxRates = needsCrossCurrencyFx
    ? { ...fxRates, [secCur]: effectiveSecFx }
    : fxRates;
  const secondaryInBase =
    hasSecondary && card.secondary_currency
      ? convertAmountBetweenCurrencies(
          sNum,
          card.secondary_currency,
          baseCurrency,
          baseCurrency,
          effectiveFxRates
        )
      : 0;
  const combinedInBase =
    convertAmountBetweenCurrencies(
      pNum,
      card.currency,
      baseCurrency,
      baseCurrency,
      effectiveFxRates
    ) + secondaryInBase;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pNum <= 0 && sNum <= 0) {
      setErr("Ingresa al menos un monto mayor a cero para registrar el pago.");
      return;
    }
    setErr(null);
    try {
      await onSubmit({
        payment_tier: tier,
        paid_amount: pNum,
        secondary_paid_amount: sNum,
        fx_rate_override: needsCrossCurrencyFx ? effectiveSecFx : null,
        from_account_id: fromAccountId || null,
      });
      onClose();
    } catch (submitErr) {
      setErr(submitErr instanceof Error ? submitErr.message : "No se pudo registrar el pago.");
    }
  };

  return (
    <ModalFrame
      title={`Pagar tarjeta · ${formatAccountDisplayName(card)}`}
      subtitle={
        cyc?.nextDueDate
          ? `Fecha límite: ${cyc.nextDueDate}${card.cut_off_day ? ` · Corte día ${card.cut_off_day}` : ""}`
          : "Registra el pago sin duplicar gastos del mes."
      }
      onClose={onClose}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
        {cyc?.needsFreshStatementCapture && onOpenScanner && (
          <div className="rounded-xl border border-warning-line bg-warning-soft/50 px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
            <span className="text-warning font-medium">
              Aún no subes la captura del corte actual.
            </span>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenScanner();
              }}
              className="shrink-0 rounded-lg border border-warning-line bg-surface-raised px-2 py-1 text-[10px] font-semibold text-ink hover:border-primary cursor-pointer"
            >
              Subir captura
            </button>
          </div>
        )}

        {/* 3 Tactile Payment Tier Pills */}
        <div className="space-y-1.5">
          <span className="block text-xs font-medium text-muted">¿Qué tipo de pago harás?</span>
          <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-line bg-surface-soft p-1">
            {(
              [
                {
                  id: "full",
                  label: "Pago Contado",
                  hint:
                    fullPrimary > 0 || fullSecondary > 0
                      ? formatMoney(fullPrimary, card.currency)
                      : "Sin saldo",
                },
                {
                  id: "minimum",
                  label: "Pago Mínimo",
                  hint:
                    minPrimary > 0 || minSecondary > 0
                      ? formatMoney(minPrimary, card.currency)
                      : "Sin dato",
                },
                {
                  id: "custom",
                  label: "Otro monto",
                  hint: "Abono libre",
                },
              ] as const
            ).map((opt) => {
              const active = tier === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => selectTier(opt.id)}
                  aria-pressed={active}
                  className={`rounded-lg px-2 py-2 text-left transition cursor-pointer ${
                    active
                      ? "bg-primary text-on-primary shadow-sm"
                      : "text-muted hover:text-ink hover:bg-hover"
                  }`}
                >
                  <span className="block text-xs font-semibold leading-tight">{opt.label}</span>
                  <span
                    className={`block text-[10px] tabular-nums mt-0.5 truncate ${
                      active ? "opacity-90" : "text-subtle"
                    }`}
                  >
                    {opt.hint}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Amounts (primary + optional secondary USD) */}
        <div className={`grid gap-2 ${hasSecondary ? "grid-cols-2" : "grid-cols-1"}`}>
          <label className="space-y-1">
            <span className="text-xs font-medium text-muted">
              Monto en {card.currency}
            </span>
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0"
              value={primaryAmt}
              onChange={(e) => setPrimaryAmt(e.target.value)}
              className="input-field text-sm font-bold tabular-nums"
            />
          </label>
          {hasSecondary && card.secondary_currency && (
            <label className="space-y-1">
              <span className="text-xs font-medium text-muted">
                Monto en {card.secondary_currency}
              </span>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                value={secondaryAmt}
                onChange={(e) => setSecondaryAmt(e.target.value)}
                className="input-field text-sm font-bold tabular-nums"
              />
            </label>
          )}
        </div>

        {needsCrossCurrencyFx && (
          <label className="block space-y-1">
            <span className="text-xs font-medium text-muted">
              Tipo de cambio aplicado por el banco (1 {secCur} = {baseCurrency})
            </span>
            <div className="flex items-center gap-2">
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                max="1000"
                value={fxRateInput}
                onChange={(e) => setFxRateInput(e.target.value)}
                className="input-field text-sm font-bold tabular-nums w-28"
              />
              <span className="text-[11px] text-muted tabular-nums">
                {formatMoney(sNum, secCur)} × {effectiveSecFx.toFixed(2)} ={" "}
                <strong className="text-ink">{formatMoney(secondaryInBase, baseCurrency)}</strong>
              </span>
            </div>
          </label>
        )}

        {hasSecondary && (
          <div className="rounded-xl border border-primary/25 bg-primary/8 px-3 py-2 text-[11px] text-ink flex items-center justify-between tabular-nums">
            <span className="text-muted">Total equivalente del pago</span>
            <strong>{formatMoney(combinedInBase, baseCurrency)}</strong>
          </div>
        )}

        <label className="block space-y-1">
          <span className="text-xs font-medium text-muted">
            ¿Desde qué cuenta / capital sale el pago?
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

        <div className="rounded-xl border border-line bg-surface-soft/50 px-3 py-2 text-[11px] text-muted">
          {tier === "full"
            ? "Silencia los recordatorios de este ciclo y descuenta el pago de tu cuenta origen sin duplicar gastos del mes."
            : tier === "minimum"
              ? "Marca el Pago Mínimo como cubierto para evitar mora. Seguiremos avisándote si decides completar el Pago Contado antes del vencimiento."
              : "Abona el monto indicado a la tarjeta y actualiza su saldo pendiente y tu capital actual."}
        </div>

        {err && <p role="alert" className="text-xs text-danger-text">{err}</p>}

        <div className="flex justify-end gap-2 pt-2 border-t border-line">
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary min-h-11 sm:min-h-9 text-xs !py-2 !px-3.5 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="btn-primary min-h-11 sm:min-h-9 text-xs !py-2 !px-4 cursor-pointer"
          >
            {saving
              ? "Registrando…"
              : tier === "full"
                ? "Confirmar Pago Contado"
                : tier === "minimum"
                  ? "Confirmar Pago Mínimo"
                  : "Registrar pago"}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}
