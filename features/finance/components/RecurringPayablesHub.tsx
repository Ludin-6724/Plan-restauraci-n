"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  History,
  Lightbulb,
  Link2,
  Mic,
  Pause,
  Pencil,
  Play,
  Plus,
  Repeat,
  X,
} from "lucide-react";
import { GlassCard } from "@/components/ui/Glass";
import {
  FINANCE_RECURRING_FREQUENCY_LABELS,
  FINANCE_RECURRING_KIND_LABELS,
  formatAccountDisplayName,
  formatMoney,
  type FinanceAccountWithCycle,
  type FinanceRecurringAmountMode,
  type FinanceRecurringKind,
  type FinanceRecurringWithMetrics,
  type FinanceTransaction,
} from "../types";
import {
  isContextualHintSeen,
  markContextualHintSeen,
  subscribeContextualHints,
} from "@/features/finance-saas/utils/contextual-hints";
import { resolveAccountColorKey } from "../utils/account-colors";
import {
  classifyRecurringCycleStatus,
  findUnlinkedMatchingTransaction,
  summarizeRecurringPayables,
  type RecurringCycleClassification,
} from "../utils/recurring-cycle-status";
import { ConfirmDeleteButton } from "./ConfirmDeleteButton";

type PayablesFilter = "all" | "pending" | "paid" | "variable" | "paused";

const SHORT_MONTHS_ES = [
  "ene",
  "feb",
  "mar",
  "abr",
  "may",
  "jun",
  "jul",
  "ago",
  "sep",
  "oct",
  "nov",
  "dic",
] as const;

const LONG_MONTHS_ES = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
] as const;

function formatShortDateEs(ymd: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return ymd;
  const monthIdx = Number(m[2]) - 1;
  const day = Number(m[3]);
  const monthName = SHORT_MONTHS_ES[monthIdx] ?? m[2];
  return `${day} ${monthName}`;
}

function formatMonthTitleEs(ym: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(ym);
  if (!m) return ym;
  const monthIdx = Number(m[2]) - 1;
  return `${LONG_MONTHS_ES[monthIdx] ?? m[2]} ${m[1]}`;
}

function formatCountdownLabel(daysUntilDue: number): string {
  if (daysUntilDue < 0) {
    const overdue = Math.abs(daysUntilDue);
    return overdue === 1 ? "vencido hace 1d" : `vencido hace ${overdue}d`;
  }
  if (daysUntilDue === 0) return "hoy";
  if (daysUntilDue === 1) return "mañana";
  return `en ${daysUntilDue}d`;
}

interface EnrichedRecurringRow {
  item: FinanceRecurringWithMetrics;
  cycle: RecurringCycleClassification;
  unlinkedMatch: FinanceTransaction | null;
}

export interface RecurringPayablePreset {
  name: string;
  kind: FinanceRecurringKind;
  amount_mode: FinanceRecurringAmountMode;
  billing_day: number;
}

const QUICK_PAYABLE_TEMPLATES: readonly RecurringPayablePreset[] = [
  { name: "Alquiler", kind: "bill", amount_mode: "fixed", billing_day: 1 },
  { name: "Internet", kind: "bill", amount_mode: "fixed", billing_day: 10 },
  {
    name: "Energía eléctrica",
    kind: "bill",
    amount_mode: "variable",
    billing_day: 15,
  },
  {
    name: "Plan celular",
    kind: "subscription",
    amount_mode: "fixed",
    billing_day: 20,
  },
] as const;

export interface RecurringPayablesHubProps {
  items: FinanceRecurringWithMetrics[];
  accounts: FinanceAccountWithCycle[];
  monthTransactions: FinanceTransaction[];
  month: string;
  today: string;
  displayCur: string;
  saving: boolean;
  monthlyVariableEstimateInBase?: number;
  userId?: string | null;
  isSampleMode?: boolean;
  fmtDisplay: (amountInBase: number) => string;
  fmtEquivalentInDisplay: (amount: number, currency: string) => string;
  onOpenNew: () => void;
  onOpenNewPreset?: (preset: RecurringPayablePreset) => void;
  onStartVoice?: () => void;
  onOpenPayModal: (item: FinanceRecurringWithMetrics) => void;
  onLinkExistingTransaction: (
    item: FinanceRecurringWithMetrics,
    tx: FinanceTransaction
  ) => Promise<void>;
  onTogglePause: (item: FinanceRecurringWithMetrics) => Promise<void>;
  onEdit: (item: FinanceRecurringWithMetrics) => void;
  onDelete: (item: FinanceRecurringWithMetrics) => Promise<void>;
  onOpenMovimientos: () => void;
}

export function RecurringPayablesHub({
  items,
  accounts,
  monthTransactions,
  month,
  today,
  displayCur,
  saving,
  monthlyVariableEstimateInBase = 0,
  userId,
  isSampleMode = false,
  fmtDisplay,
  fmtEquivalentInDisplay,
  onOpenNew,
  onOpenNewPreset,
  onStartVoice,
  onOpenPayModal,
  onLinkExistingTransaction,
  onTogglePause,
  onEdit,
  onDelete,
  onOpenMovimientos,
}: RecurringPayablesHubProps) {
  const payablesHintSeen = useSyncExternalStore(
    subscribeContextualHints,
    () => isContextualHintSeen(userId, "payables-voice-tip"),
    () => true
  );
  const [filter, setFilter] = useState<PayablesFilter>("all");
  const [expandedHistoryIds, setExpandedHistoryIds] = useState<Record<string, boolean>>({});
  const [linkingId, setLinkingId] = useState<string | null>(null);

  const accountById = useMemo(
    () => new Map(accounts.map((acc) => [acc.id, acc])),
    [accounts]
  );

  const payables = useMemo(
    () => items.filter((item) => item.kind !== "income"),
    [items]
  );

  const summary = useMemo(
    () => summarizeRecurringPayables(payables, { today, month }),
    [payables, today, month]
  );

  const enriched = useMemo<EnrichedRecurringRow[]>(() => {
    return payables.map((item) => {
      const cycle = classifyRecurringCycleStatus(item, { today, month });
      const unlinkedMatch =
        cycle.state === "paid_current" || cycle.state === "paused"
          ? null
          : findUnlinkedMatchingTransaction(item, monthTransactions, month);
      return { item, cycle, unlinkedMatch };
    });
  }, [payables, monthTransactions, today, month]);

  const pendingRows = useMemo(
    () =>
      enriched
        .filter(
          (r) =>
            r.cycle.state === "overdue" ||
            r.cycle.state === "due_soon" ||
            r.cycle.state === "upcoming"
        )
        .sort((a, b) => a.item.daysUntilDue - b.item.daysUntilDue),
    [enriched]
  );

  const paidRows = useMemo(
    () =>
      enriched
        .filter((r) => r.cycle.state === "paid_current")
        .sort((a, b) => {
          const da = a.cycle.latestPaidDate ?? "";
          const db = b.cycle.latestPaidDate ?? "";
          return db.localeCompare(da);
        }),
    [enriched]
  );

  const pausedRows = useMemo(
    () => enriched.filter((r) => r.cycle.state === "paused"),
    [enriched]
  );

  const variableRows = useMemo(
    () =>
      enriched
        .filter((r) => r.item.isVariable || r.item.amount_mode === "variable")
        .sort((a, b) => a.item.daysUntilDue - b.item.daysUntilDue),
    [enriched]
  );

  const toggleHistory = (id: string) => {
    setExpandedHistoryIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleLink = async (
    item: FinanceRecurringWithMetrics,
    tx: FinanceTransaction
  ) => {
    setLinkingId(item.id);
    try {
      await onLinkExistingTransaction(item, tx);
    } finally {
      setLinkingId(null);
    }
  };

  const monthTitle = formatMonthTitleEs(month);

  const renderRow = (row: EnrichedRecurringRow) => {
    const { item: rec, cycle, unlinkedMatch } = row;
    const paused = cycle.state === "paused";
    const isPaid = cycle.state === "paid_current";
    const isOverdue = cycle.state === "overdue";
    const isDueSoon = cycle.state === "due_soon";
    const isVar = rec.isVariable || rec.amount_mode === "variable";
    const recentPayments = rec.recentPayments ?? [];
    const historyCount = recentPayments.length;
    const hasHistory = historyCount > 0 || Boolean(cycle.latestPaidDate);
    const isExpanded = Boolean(expandedHistoryIds[rec.id]);
    const linkedAcc = rec.account_id ? accountById.get(rec.account_id) ?? null : null;
    const accColorKey = linkedAcc ? resolveAccountColorKey(linkedAcc) : null;

    const iconBoxClass = isPaid
      ? "border-success-line bg-success-soft text-success"
      : isOverdue
        ? "border-danger-line bg-danger-soft text-danger-text"
        : isDueSoon
          ? "border-warning-line bg-warning-soft text-warning"
          : paused
            ? "border-line bg-surface-soft text-subtle"
            : "border-line bg-surface-soft text-muted";

    const StatusIcon = isPaid
      ? CheckCircle2
      : isOverdue
        ? AlertCircle
        : isDueSoon
          ? Clock
          : paused
            ? Pause
            : Repeat;

    const matchAcc = unlinkedMatch?.account_id
      ? accountById.get(unlinkedMatch.account_id) ?? null
      : null;

    return (
      <div
        key={rec.id}
        className={`rounded-2xl border p-3.5 transition-colors ${
          paused
            ? "border-line bg-surface-soft/40 opacity-70"
            : isPaid
              ? "border-success-line/70 bg-success-soft/25"
              : isOverdue
                ? "border-danger-line/80 bg-danger-soft/20"
                : "border-line bg-surface-raised/60"
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3 text-xs">
          <div className="flex min-w-0 flex-1 items-start gap-2.5">
            <div
              className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${iconBoxClass}`}
              aria-hidden="true"
            >
              <StatusIcon size={16} />
            </div>

            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold text-ink">{rec.name}</span>

                {isPaid && cycle.latestPaidDate && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-success-line bg-success-soft px-2 py-0.5 text-[10px] font-semibold text-success">
                    <Check size={10} aria-hidden="true" />
                    Pagado {formatShortDateEs(cycle.latestPaidDate)}
                  </span>
                )}

                {isOverdue && (
                  <span className="rounded-full border border-danger-line bg-danger-soft px-2 py-0.5 text-[10px] font-semibold text-danger-text">
                    {formatCountdownLabel(rec.daysUntilDue)}
                  </span>
                )}

                {isDueSoon && (
                  <span className="rounded-full border border-warning-line bg-warning-soft px-2 py-0.5 text-[10px] font-semibold text-warning">
                    {rec.daysUntilDue === 0
                      ? "Vence hoy"
                      : rec.daysUntilDue === 1
                        ? "Vence mañana"
                        : `En ${rec.daysUntilDue}d`}
                  </span>
                )}

                {paused && (
                  <span className="rounded-full border border-warning-line bg-warning-soft px-2 py-0.5 text-[10px] font-semibold text-warning">
                    Pausada
                  </span>
                )}

                <span className="rounded-full border border-line bg-surface-soft px-2 py-0.5 text-[10px] text-muted">
                  {FINANCE_RECURRING_KIND_LABELS[rec.kind]} ·{" "}
                  {FINANCE_RECURRING_FREQUENCY_LABELS[rec.frequency]}
                </span>

                {isVar ? (
                  <span className="rounded-full border border-warning-line/70 bg-warning-soft/60 px-2 py-0.5 text-[10px] font-medium text-warning">
                    Variable
                  </span>
                ) : (
                  <span className="rounded-full border border-line bg-surface-soft px-2 py-0.5 text-[10px] font-medium text-muted">
                    Fijo
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-subtle">
                <span>
                  {isVar ? "Próx. aviso:" : "Próx. cobro:"}{" "}
                  <strong className="font-medium text-ink">
                    {formatShortDateEs(rec.next_due_date)}
                  </strong>{" "}
                  ({formatCountdownLabel(rec.daysUntilDue)})
                </span>

                {rec.accountLabel && (
                  <span
                    className="inline-flex items-center gap-1 text-muted"
                    data-account-color={accColorKey ?? undefined}
                  >
                    <span aria-hidden="true">·</span>
                    {accColorKey && (
                      <span
                        className="acct-dot inline-block h-1.5 w-1.5 rounded-full"
                        aria-hidden="true"
                      />
                    )}
                    <span className="truncate max-w-[160px]">{rec.accountLabel}</span>
                  </span>
                )}

                {rec.total_installments !== null && (
                  <span>
                    · Cuota{" "}
                    <strong className="font-medium text-ink tabular-nums">
                      {rec.paid_installments}/{rec.total_installments}
                    </strong>
                  </span>
                )}
              </div>

              {cycle.latestPaidDate && (
                <p className="text-[11px] text-muted">
                  <span className="font-medium text-success">Último pago:</span>{" "}
                  <span className="tabular-nums font-semibold text-ink">
                    {cycle.latestPaidAmount !== null
                      ? formatMoney(cycle.latestPaidAmount, cycle.latestPaidCurrency)
                      : "Registrado"}
                  </span>{" "}
                  el {formatShortDateEs(cycle.latestPaidDate)}
                  {cycle.latestPayment?.account_label
                    ? ` · ${cycle.latestPayment.account_label}`
                    : ""}
                </p>
              )}
            </div>
          </div>

          <div className="w-full sm:w-auto flex flex-wrap items-center justify-between sm:justify-end gap-2">
            <div className="flex items-center gap-2">
              <span className="rounded-lg border border-line bg-surface-soft px-2 py-0.5 text-[10px] font-mono font-semibold text-muted">
                {rec.currency}
              </span>
              <div className="text-right tabular-nums">
                {isVar ? (
                  rec.effectiveAmount > 0 ? (
                    <>
                      <p className="font-bold text-ink">
                        ~{formatMoney(rec.effectiveAmount, rec.currency)}
                      </p>
                      <p className="text-[10px] text-subtle">
                        {rec.amount ? "Estimado" : "Último pago"}
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="font-semibold text-muted">Variable</p>
                      <p className="text-[10px] text-subtle">Ingresar al pagar</p>
                    </>
                  )
                ) : (
                  <>
                    <p className="font-bold text-ink">
                      {formatMoney(rec.amount ?? 0, rec.currency)}
                    </p>
                    {(rec.currency !== displayCur || rec.frequency !== "monthly") && (
                      <p className="text-[10px] text-subtle">
                        ≈{" "}
                        {rec.frequency !== "monthly"
                          ? `${fmtDisplay(rec.monthlyNormalizedInBase)}/mes`
                          : fmtEquivalentInDisplay(rec.amount ?? 0, rec.currency)}
                      </p>
                    )}
                  </>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1 sm:gap-1.5">
              {hasHistory && (
                <button
                  type="button"
                  onClick={() => toggleHistory(rec.id)}
                  aria-expanded={isExpanded}
                  className="inline-flex min-h-11 sm:min-h-9 items-center gap-1 rounded-xl border border-line bg-surface-soft px-2.5 py-1.5 text-[11px] font-medium text-muted hover:text-ink hover:border-line-strong transition cursor-pointer"
                >
                  <History size={12} aria-hidden="true" />
                  <span>
                    Historial{historyCount > 0 ? ` (${historyCount})` : ""}
                  </span>
                  {isExpanded ? (
                    <ChevronUp size={12} aria-hidden="true" />
                  ) : (
                    <ChevronDown size={12} aria-hidden="true" />
                  )}
                </button>
              )}

              {!paused &&
                (isPaid ? (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => onOpenPayModal(rec)}
                    className="btn-secondary min-h-11 sm:min-h-9 !py-1.5 !px-2.5 text-[11px] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus size={12} aria-hidden="true" />
                    Registrar otro
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => onOpenPayModal(rec)}
                    className="inline-flex min-h-11 sm:min-h-9 items-center gap-1 rounded-xl border border-primary/40 bg-primary/14 px-3 py-1.5 text-[11px] font-semibold text-primary-bright hover:bg-primary hover:text-on-primary transition cursor-pointer"
                  >
                    <Check size={12} aria-hidden="true" />
                    {isVar ? "Registrar monto" : "Pagar"}
                  </button>
                ))}

              <button
                type="button"
                disabled={saving}
                onClick={() => void onTogglePause(rec)}
                aria-label={paused ? "Reactivar" : "Pausar"}
                className="inline-flex min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 items-center justify-center rounded-xl text-muted hover:bg-hover hover:text-ink transition cursor-pointer"
              >
                {paused ? (
                  <Play size={14} aria-hidden="true" />
                ) : (
                  <Pause size={14} aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                onClick={() => onEdit(rec)}
                aria-label="Editar compromiso"
                className="inline-flex min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 items-center justify-center rounded-xl text-muted hover:bg-hover hover:text-ink transition cursor-pointer"
              >
                <Pencil size={14} aria-hidden="true" />
              </button>

              <ConfirmDeleteButton
                disabled={saving}
                ariaLabel="Eliminar compromiso"
                onConfirm={() => onDelete(rec)}
              />
            </div>
          </div>
        </div>

        {/* Smart 1-tap linking banner for payments already logged in Movimientos */}
        {unlinkedMatch && (
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand-accent-line bg-brand-accent-soft/70 px-3 py-2 text-[11px]">
            <div className="flex min-w-0 flex-1 items-center gap-2 text-ink">
              <Link2
                size={13}
                className="shrink-0 text-brand-accent"
                aria-hidden="true"
              />
              <span className="min-w-0">
                Pago detectado en Movimientos:{" "}
                <strong className="tabular-nums">
                  {formatMoney(unlinkedMatch.amount, unlinkedMatch.currency)}
                </strong>{" "}
                ({formatShortDateEs(unlinkedMatch.tx_date)}
                {matchAcc ? ` · ${formatAccountDisplayName(matchAcc)}` : ""})
              </span>
            </div>
            <button
              type="button"
              disabled={saving || linkingId === rec.id}
              onClick={() => void handleLink(rec, unlinkedMatch)}
              className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-brand-accent-line bg-surface-raised px-2.5 py-1 text-[11px] font-semibold text-brand-accent hover:bg-brand-accent hover:text-on-primary transition cursor-pointer"
            >
              <Link2 size={11} aria-hidden="true" />
              {linkingId === rec.id ? "Vinculando…" : "Vincular sin duplicar"}
            </button>
          </div>
        )}

        {/* Expandable payment history drawer */}
        {isExpanded && hasHistory && (
          <div className="mt-2.5 rounded-xl border border-line bg-surface-soft/70 px-3 py-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-ink">
                Historial de pagos registrados
              </span>
              <button
                type="button"
                onClick={onOpenMovimientos}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-brand-accent hover:underline cursor-pointer"
              >
                Ver en Movimientos
                <ArrowRight size={11} aria-hidden="true" />
              </button>
            </div>

            {recentPayments.length > 0 ? (
              <div className="divide-y divide-line/70">
                {recentPayments.map((payment) => {
                  const payAcc = payment.account_id
                    ? accountById.get(payment.account_id) ?? null
                    : null;
                  const payAccColor = payAcc
                    ? resolveAccountColorKey(payAcc)
                    : null;

                  return (
                    <div
                      key={payment.id}
                      className="flex items-center justify-between gap-2 py-1.5 text-[11px]"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                          <span className="font-mono font-medium text-ink tabular-nums">
                            {payment.tx_date}
                          </span>
                          {payment.account_label && (
                            <span
                              className="inline-flex items-center gap-1 text-muted"
                              data-account-color={payAccColor ?? undefined}
                            >
                              <span aria-hidden="true">·</span>
                              {payAccColor && (
                                <span
                                  className="acct-dot inline-block h-1.5 w-1.5 rounded-full"
                                  aria-hidden="true"
                                />
                              )}
                              <span className="truncate max-w-[160px]">
                                {payment.account_label}
                              </span>
                            </span>
                          )}
                        </div>
                        {payment.description && (
                          <p className="truncate text-[10px] text-subtle">
                            {payment.description}
                          </p>
                        )}
                      </div>
                      <span className="shrink-0 font-semibold text-ink tabular-nums">
                        {formatMoney(payment.amount, payment.currency)}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              cycle.latestPaidDate && (
                <div className="flex items-center justify-between gap-2 py-1 text-[11px]">
                  <span className="text-muted">
                    Marcado pagado el{" "}
                    <strong className="font-mono text-ink">
                      {cycle.latestPaidDate}
                    </strong>{" "}
                    (sin movimiento vinculado)
                  </span>
                  {cycle.latestPaidAmount !== null && (
                    <span className="font-semibold text-ink tabular-nums">
                      {formatMoney(cycle.latestPaidAmount, cycle.latestPaidCurrency)}
                    </span>
                  )}
                </div>
              )
            )}
          </div>
        )}
      </div>
    );
  };

  const filterPills: Array<{ id: PayablesFilter; label: string; count: number }> = [
    { id: "all", label: "Todas", count: payables.length },
    { id: "pending", label: "Por pagar", count: pendingRows.length },
    { id: "paid", label: "Al día", count: paidRows.length },
    ...(variableRows.length > 0
      ? [{ id: "variable" as const, label: "Variables", count: variableRows.length }]
      : []),
    ...(pausedRows.length > 0
      ? [{ id: "paused" as const, label: "Pausadas", count: pausedRows.length }]
      : []),
  ];

  const activeFilteredRows =
    filter === "pending"
      ? pendingRows
      : filter === "paid"
        ? paidRows
        : filter === "variable"
          ? variableRows
          : filter === "paused"
            ? pausedRows
            : [];

  return (
    <GlassCard className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-ink">
            Pagos fijos · Cuentas por pagar
          </h2>
          <p className="text-xs text-subtle">
            Fijos:{" "}
            <strong className="text-ink tabular-nums">
              {fmtDisplay(summary.monthlyFixedInBase)}
            </strong>
            /mes
            {monthlyVariableEstimateInBase > 0 && (
              <>
                {" "}
                · Variables est.:{" "}
                <strong className="text-ink tabular-nums">
                  ~{fmtDisplay(monthlyVariableEstimateInBase)}
                </strong>
                /mes
              </>
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenNew}
          className="btn-primary min-h-11 sm:min-h-9 !py-2 !px-3.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Plus size={14} aria-hidden="true" />
          Nuevo pago fijo
        </button>
      </div>

      {payables.length === 0 ? (
        <div className="py-7 text-center space-y-4">
          <Repeat size={24} className="mx-auto text-subtle" aria-hidden="true" />
          <div className="space-y-1 max-w-md mx-auto">
            <p className="text-sm font-semibold text-ink">
              Aún no tienes pagos fijos registrados
            </p>
            <p className="text-xs text-subtle leading-relaxed">
              Agrega alquiler, internet, luz o suscripciones para verlos por estado
              (Vencidos, Próximos y Pagados) y calcular tu{" "}
              <strong className="text-ink">Libre a 30 días</strong>.
            </p>
          </div>

          {onOpenNewPreset && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-medium text-muted">
                Plantillas rápidas (1 toque · 0 cuota):
              </p>
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                {QUICK_PAYABLE_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.name}
                    type="button"
                    onClick={() => onOpenNewPreset(tpl)}
                    className="min-h-9 rounded-full border border-line bg-surface-soft px-3 text-xs font-semibold text-ink hover:border-primary/50 hover:bg-hover transition cursor-pointer"
                  >
                    + {tpl.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5">
            {onStartVoice && (
              <button
                type="button"
                onClick={onStartVoice}
                className="btn-primary min-h-11 sm:min-h-9 px-4 text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Mic size={14} aria-hidden="true" />
                Dictar por nota de voz
              </button>
            )}
            <button
              type="button"
              onClick={onOpenNew}
              className={`${
                onStartVoice ? "btn-secondary" : "btn-primary"
              } min-h-11 sm:min-h-9 px-4 text-xs inline-flex items-center gap-1.5 cursor-pointer`}
            >
              <Plus size={14} aria-hidden="true" />
              Nuevo pago fijo (0 cuota)
            </button>
          </div>
        </div>
      ) : (
        <>
          {!isSampleMode && !payablesHintSeen && (
            <div className="rounded-xl border border-line bg-surface-soft/75 px-3 py-2 flex items-start justify-between gap-2.5 text-xs">
              <div className="flex items-start gap-2 min-w-0">
                <Lightbulb
                  size={14}
                  className="text-primary-bright shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <p className="text-[11px] text-muted leading-relaxed">
                  <strong className="text-ink">Tip:</strong> también puedes dictar
                  un pago fijo por nota de voz («Pago internet Q295 cada día 10») o
                  vincular pagos ya registrados sin duplicar gastos.
                </p>
              </div>
              <button
                type="button"
                aria-label="Ocultar consejo de pagos fijos"
                onClick={() => markContextualHintSeen(userId, "payables-voice-tip")}
                className="inline-flex min-h-8 min-w-8 shrink-0 items-center justify-center rounded-lg text-muted hover:text-ink hover:bg-hover transition cursor-pointer"
              >
                <X size={13} aria-hidden="true" />
              </button>
            </div>
          )}

          {/* Monthly Status Progress Summary */}
          <div className="rounded-2xl border border-line bg-surface-soft/70 p-3.5 space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-0.5">
                <span className="text-[11px] font-medium text-subtle">
                  Pagado en {monthTitle}
                </span>
                <div className="flex flex-wrap items-baseline gap-2">
                  <span className="text-lg font-bold text-success tabular-nums">
                    {fmtDisplay(summary.paidThisMonthInBase)}
                  </span>
                  <span className="text-xs text-muted tabular-nums">
                    {summary.paidCount} de {summary.totalActiveCount} al día
                  </span>
                </div>
              </div>

              <div className="space-y-0.5 sm:text-right">
                <span className="text-[11px] font-medium text-subtle">
                  Por pagar (próx. 30d)
                </span>
                <div className="flex flex-wrap items-baseline gap-2 sm:justify-end">
                  <span className="text-lg font-bold text-ink tabular-nums">
                    {fmtDisplay(summary.pendingNext30dInBase)}
                  </span>
                  {summary.variablePendingCount > 0 && (
                    <span className="text-xs text-warning tabular-nums">
                      +{summary.variablePendingCount}{" "}
                      {summary.variablePendingCount === 1
                        ? "variable"
                        : "variables"}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <div
                className="h-2 w-full overflow-hidden rounded-full bg-surface"
                role="progressbar"
                aria-valuenow={summary.completionPct}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Progreso de pagos fijos cubiertos"
              >
                <div
                  className="h-full rounded-full bg-success transition-all duration-300"
                  style={{ width: `${summary.completionPct}%` }}
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-subtle">
                <span className="tabular-nums font-medium text-muted">
                  {summary.completionPct}% de tus cuentas fijas al día
                </span>
                {summary.overdueCount > 0 ? (
                  <span className="font-semibold text-danger-text tabular-nums">
                    {summary.overdueCount}{" "}
                    {summary.overdueCount === 1 ? "vencida" : "vencidas"}
                  </span>
                ) : summary.dueSoonCount > 0 ? (
                  <span className="font-medium text-warning tabular-nums">
                    {summary.dueSoonCount} por vencer en 7d
                  </span>
                ) : (
                  <span className="font-medium text-success">
                    Sin vencimientos urgentes
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Filter Pills */}
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="tablist"
            aria-label="Filtrar cuentas por pagar"
          >
            {filterPills.map((pill) => {
              const active = filter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilter(pill.id)}
                  className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition cursor-pointer ${
                    active
                      ? "border-primary bg-primary text-on-primary"
                      : "border-line bg-surface-soft text-muted hover:text-ink hover:border-line-strong"
                  }`}
                >
                  <span>{pill.label}</span>
                  <span className="tabular-nums opacity-80">({pill.count})</span>
                </button>
              );
            })}
          </div>

          {/* Grouped View (Default: "all") */}
          {filter === "all" ? (
            <div className="space-y-5">
              {/* Group 1: Por pagar / Próximos */}
              <section className="space-y-2.5" aria-label="Cuentas por pagar y próximas">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
                    <Clock size={14} className="text-warning" aria-hidden="true" />
                    <span>Por pagar y próximos</span>
                    <span className="text-subtle tabular-nums">
                      ({pendingRows.length})
                    </span>
                  </h3>
                </div>

                {pendingRows.length === 0 ? (
                  <div className="flex items-center gap-2 rounded-2xl border border-success-line bg-success-soft/40 px-3.5 py-3 text-xs text-success">
                    <CheckCircle2 size={15} className="shrink-0" aria-hidden="true" />
                    <span className="font-medium">
                      Todas tus cuentas activas están al día en este ciclo.
                    </span>
                  </div>
                ) : (
                  <div className="space-y-2.5">{pendingRows.map(renderRow)}</div>
                )}
              </section>

              {/* Group 2: Al día · Pagados en este ciclo */}
              {paidRows.length > 0 && (
                <section
                  className="space-y-2.5"
                  aria-label="Cuentas pagadas en este ciclo"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold text-success">
                      <CheckCircle2 size={14} aria-hidden="true" />
                      <span>Al día · Pagados en este ciclo</span>
                      <span className="text-subtle tabular-nums">
                        ({paidRows.length})
                      </span>
                    </h3>
                  </div>
                  <div className="space-y-2.5">{paidRows.map(renderRow)}</div>
                </section>
              )}

              {/* Group 3: Pausadas */}
              {pausedRows.length > 0 && (
                <section className="space-y-2.5" aria-label="Cuentas pausadas">
                  <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted">
                    <Pause size={13} aria-hidden="true" />
                    <span>Pausadas</span>
                    <span className="text-subtle tabular-nums">
                      ({pausedRows.length})
                    </span>
                  </h3>
                  <div className="space-y-2.5">{pausedRows.map(renderRow)}</div>
                </section>
              )}
            </div>
          ) : activeFilteredRows.length === 0 ? (
            <div className="rounded-2xl border border-line bg-surface-soft/50 py-6 text-center text-xs text-subtle">
              No hay cuentas en esta vista.
            </div>
          ) : (
            <div className="space-y-2.5">{activeFilteredRows.map(renderRow)}</div>
          )}
        </>
      )}
    </GlassCard>
  );
}
