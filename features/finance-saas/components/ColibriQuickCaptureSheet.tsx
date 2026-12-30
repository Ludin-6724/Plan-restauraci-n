"use client";

import { useMemo, useState } from "react";
import {
  ArrowLeftRight,
  Briefcase,
  CalendarPlus,
  Camera,
  Check,
  ChevronDown,
  CreditCard,
  HandCoins,
  Loader2,
  Mic,
  ReceiptText,
  Repeat,
  TrendingUp,
  Wallet,
  Zap,
} from "lucide-react";
import { useData } from "@/lib/data-context";
import { todayISO } from "@/lib/plan-calendar";
import { FinanceModalFrame } from "@/features/finance/components/FinanceModalFrame";
import {
  getCachedLatestFinanceOverview,
  notifyFinanceUpdated,
  openColibriForFinance,
} from "@/features/finance/hooks/use-finance-overview";
import { formatMoney } from "@/features/finance/types";
import {
  computeFrequentExpenseShortcuts,
  type FrequentExpenseShortcut,
} from "@/features/finance/utils/daily-safe-to-spend";
import {
  dispatchFinanceShellAction,
  type FinanceShellAction,
} from "../navigation";

const PATRIMONIO_ACTIONS: ReadonlyArray<{
  label: string;
  hint: string;
  icon: typeof Wallet;
  action: FinanceShellAction;
}> = [
  {
    label: "Cuenta / efectivo",
    hint: "Banco o caja",
    icon: Wallet,
    action: "new-account",
  },
  {
    label: "Tarjeta de crédito",
    hint: "Corte y pago",
    icon: CreditCard,
    action: "new-card",
  },
  {
    label: "Deuda",
    hint: "Persona o préstamo",
    icon: HandCoins,
    action: "new-debt",
  },
  {
    label: "Por cobrar",
    hint: "Próximo ingreso",
    icon: Briefcase,
    action: "new-receivable",
  },
  {
    label: "Gasto recurrente",
    hint: "Fijo o variable",
    icon: Repeat,
    action: "new-recurring",
  },
  {
    label: "Inversión",
    hint: "Portafolio o activo",
    icon: TrendingUp,
    action: "new-investment",
  },
];

export function ColibriQuickCaptureSheet({
  onClose,
}: {
  onClose: () => void;
}) {
  const { user } = useData();
  const [moreOpen, setMoreOpen] = useState(false);
  const [loggingKey, setLoggingKey] = useState<string | null>(null);
  const [loggedFeedback, setLoggedFeedback] = useState<string | null>(null);
  const [shortcutError, setShortcutError] = useState<string | null>(null);

  const frequentShortcuts = useMemo(() => {
    const cached = getCachedLatestFinanceOverview(user?.id);
    if (!cached?.transactions?.length) return [];
    return computeFrequentExpenseShortcuts(cached.transactions, 4);
  }, [user?.id]);

  const triggerAction = (action: FinanceShellAction) => {
    onClose();
    window.requestAnimationFrame(() => dispatchFinanceShellAction(action));
  };

  const handleOneTapShortcut = async (shortcut: FrequentExpenseShortcut) => {
    setLoggingKey(shortcut.key);
    setShortcutError(null);
    setLoggedFeedback(null);
    try {
      const res = await fetch("/api/finance/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tx_type: "expense",
          amount: shortcut.amount,
          currency: shortcut.currency,
          tx_date: todayISO(),
          account_id: shortcut.accountId,
          category_slug: shortcut.categorySlug,
          merchant: shortcut.merchant,
          description: shortcut.label,
          source: "MANUAL",
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error || "No se pudo registrar el gasto rápido.");
      }
      notifyFinanceUpdated();
      setLoggedFeedback(
        `Registrado: ${shortcut.label} (${formatMoney(shortcut.amount, shortcut.currency)})`
      );
      window.setTimeout(() => {
        onClose();
      }, 650);
    } catch (err) {
      setShortcutError(
        err instanceof Error ? err.message : "Error registrando atajo rápido."
      );
    } finally {
      setLoggingKey(null);
    }
  };

  return (
    <FinanceModalFrame
      title="Registrar en segundos"
      subtitle="Elige cómo agregar un gasto, ingreso o ticket de compra."
      onClose={onClose}
      maxWidthClass="max-w-md"
    >
      <div className="space-y-3.5">
        {/* 1-Tap Frequent Expense Shortcuts (zero AI quota spent) */}
        {frequentShortcuts.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-[11px] text-subtle">
              <span className="inline-flex items-center gap-1 font-semibold text-ink">
                <Zap size={12} className="text-primary-bright" aria-hidden="true" />
                <span>Atajos frecuentes (1 toque)</span>
              </span>
              <span>Sin gastar cuota IA</span>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {frequentShortcuts.map((s) => {
                const isBusy = loggingKey === s.key;
                return (
                  <button
                    key={s.key}
                    type="button"
                    disabled={loggingKey !== null}
                    onClick={() => void handleOneTapShortcut(s)}
                    className="min-h-11 rounded-xl border border-line bg-surface-soft/60 px-2.5 py-2 text-left hover:border-line-strong hover:bg-hover transition flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <span className="min-w-0 truncate text-xs font-medium text-ink">
                      {s.label}
                    </span>
                    <span className="shrink-0 text-[11px] font-semibold text-primary-bright tabular-nums inline-flex items-center gap-1">
                      {isBusy ? (
                        <Loader2 size={12} className="animate-spin" aria-hidden="true" />
                      ) : (
                        formatMoney(s.amount, s.currency)
                      )}
                    </span>
                  </button>
                );
              })}
            </div>

            {loggedFeedback && (
              <p
                role="status"
                className="rounded-lg border border-success-line bg-success-soft px-2.5 py-1.5 text-xs font-medium text-success inline-flex items-center gap-1.5 w-full"
              >
                <Check size={13} aria-hidden="true" />
                <span>{loggedFeedback}</span>
              </p>
            )}
            {shortcutError && (
              <p
                role="alert"
                className="rounded-lg border border-danger-line bg-danger-soft px-2.5 py-1.5 text-xs text-danger-text"
              >
                {shortcutError}
              </p>
            )}
          </div>
        )}

        {/* Focused daily capture actions */}
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => {
              onClose();
              window.requestAnimationFrame(() =>
                openColibriForFinance({ voice: true })
              );
            }}
            className="btn-primary w-full min-h-13 px-4 text-sm font-semibold flex items-center justify-between gap-3 cursor-pointer"
          >
            <span className="inline-flex items-center gap-2.5 text-left">
              <Mic size={18} aria-hidden="true" />
              <span>Nota de voz como WhatsApp</span>
            </span>
            <span className="rounded-full bg-on-primary-soft px-2 py-0.5 text-[11px] font-medium shrink-0">
              Offline
            </span>
          </button>

          {/* Instant 0-quota financial queries */}
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => {
                onClose();
                window.requestAnimationFrame(() =>
                  openColibriForFinance({
                    autoSendPrompt: "¿Qué tarjeta o pago vence pronto?",
                  })
                );
              }}
              className="min-h-10 rounded-xl border border-success-line/70 bg-success-soft/50 px-2.5 py-1.5 text-left flex items-center gap-1.5 text-[11px] font-semibold text-success hover:bg-success-soft transition cursor-pointer"
            >
              <Zap size={12} className="shrink-0" aria-hidden="true" />
              <span className="truncate">¿Qué vence pronto? · 0 cuota</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                window.requestAnimationFrame(() =>
                  openColibriForFinance({
                    autoSendPrompt: "¿Cuánto llevo gastado este mes?",
                  })
                );
              }}
              className="min-h-10 rounded-xl border border-success-line/70 bg-success-soft/50 px-2.5 py-1.5 text-left flex items-center gap-1.5 text-[11px] font-semibold text-success hover:bg-success-soft transition cursor-pointer"
            >
              <Zap size={12} className="shrink-0" aria-hidden="true" />
              <span className="truncate">Gasto del mes · 0 cuota</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                window.requestAnimationFrame(() =>
                  openColibriForFinance({ camera: true })
                );
              }}
              className="min-h-12 rounded-xl border border-line bg-surface-soft px-3 py-2.5 text-left flex items-center gap-2.5 text-xs font-semibold text-ink hover:border-line-strong hover:bg-hover transition cursor-pointer"
            >
              <ReceiptText size={16} className="shrink-0 text-primary-bright" aria-hidden="true" />
              <span>Foto de ticket / chat IA</span>
            </button>

            <button
              type="button"
              onClick={() => triggerAction("open-scanner")}
              className="min-h-12 rounded-xl border border-line bg-surface-soft px-3 py-2.5 text-left flex items-center gap-2.5 text-xs font-semibold text-ink hover:border-line-strong hover:bg-hover transition cursor-pointer"
            >
              <Camera size={16} className="shrink-0 text-primary-bright" aria-hidden="true" />
              <span>Estado de tarjeta OCR</span>
            </button>

            <button
              type="button"
              onClick={() => triggerAction("new-tx")}
              className="min-h-12 rounded-xl border border-line bg-surface-soft px-3 py-2.5 text-left flex items-center gap-2.5 text-xs font-semibold text-ink hover:border-line-strong hover:bg-hover transition cursor-pointer"
            >
              <ArrowLeftRight size={16} className="shrink-0 text-primary-bright" aria-hidden="true" />
              <span>Gasto / ingreso manual</span>
            </button>

            <button
              type="button"
              onClick={() => triggerAction("new-event")}
              className="min-h-12 rounded-xl border border-line bg-surface-soft px-3 py-2.5 text-left flex items-center gap-2.5 text-xs font-semibold text-ink hover:border-line-strong hover:bg-hover transition cursor-pointer"
            >
              <CalendarPlus size={16} className="shrink-0 text-primary-bright" aria-hidden="true" />
              <span>Evento en calendario</span>
            </button>
          </div>
        </div>

        {/* Progressive disclosure for less frequent Patrimonio setup items */}
        <div className="border-t border-line pt-2.5">
          <button
            type="button"
            aria-expanded={moreOpen}
            onClick={() => setMoreOpen((v) => !v)}
            className="w-full min-h-11 rounded-xl px-2.5 flex items-center justify-between gap-2 text-xs font-semibold text-muted hover:text-ink hover:bg-hover transition cursor-pointer"
          >
            <span>Agregar cuenta, tarjeta, deuda o compromiso</span>
            <ChevronDown
              size={15}
              aria-hidden="true"
              className={`shrink-0 transition-transform ${moreOpen ? "rotate-180" : ""}`}
            />
          </button>

          {moreOpen && (
            <div className="grid grid-cols-2 gap-2 pt-2">
              {PATRIMONIO_ACTIONS.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.action}
                    type="button"
                    onClick={() => triggerAction(item.action)}
                    className="min-h-12 rounded-xl border border-line bg-surface-soft/50 px-3 py-2 text-left flex items-center gap-2.5 hover:border-line-strong hover:bg-hover transition cursor-pointer"
                  >
                    <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/12 text-primary-bright">
                      <Icon size={15} aria-hidden="true" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-xs font-semibold text-ink truncate">
                        {item.label}
                      </span>
                      <span className="block text-[10px] text-subtle truncate">
                        {item.hint}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </FinanceModalFrame>
  );
}
