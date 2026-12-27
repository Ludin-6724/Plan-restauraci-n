"use client";

import { useState } from "react";
import {
  ArrowLeftRight,
  Briefcase,
  Camera,
  ChevronDown,
  CreditCard,
  HandCoins,
  MessageSquare,
  Mic,
  Repeat,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { FinanceModalFrame } from "@/features/finance/components/FinanceModalFrame";
import { openColibriForFinance } from "@/features/finance/hooks/use-finance-overview";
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
  const [moreOpen, setMoreOpen] = useState(false);

  const triggerAction = (action: FinanceShellAction) => {
    onClose();
    window.requestAnimationFrame(() => dispatchFinanceShellAction(action));
  };

  return (
    <FinanceModalFrame
      title="Registrar en segundos"
      subtitle="Elige cómo agregar un gasto, ingreso o movimiento."
      onClose={onClose}
      maxWidthClass="max-w-md"
    >
      <div className="space-y-3.5">
        {/* Focused 4-choice daily capture grid (keeps working memory <= 4 options) */}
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
            <span className="inline-flex items-center gap-2.5">
              <Mic size={18} aria-hidden="true" />
              <span>Dictar por voz</span>
            </span>
            <span className="rounded-full bg-on-primary-soft px-2 py-0.5 text-[11px] font-medium">
              5 seg
            </span>
          </button>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <button
              type="button"
              onClick={() => {
                onClose();
                window.requestAnimationFrame(() =>
                  openColibriForFinance({ voice: false })
                );
              }}
              className="min-h-12 rounded-xl border border-primary/35 bg-primary/10 px-3 py-2.5 text-left sm:text-center flex sm:flex-col items-center gap-2.5 sm:gap-1 text-xs font-semibold text-primary-bright hover:bg-primary hover:text-on-primary transition cursor-pointer"
            >
              <MessageSquare size={16} className="shrink-0" aria-hidden="true" />
              <span>Chat / pegar IA</span>
            </button>

            <button
              type="button"
              onClick={() => triggerAction("open-scanner")}
              className="min-h-12 rounded-xl border border-line bg-surface-soft px-3 py-2.5 text-left sm:text-center flex sm:flex-col items-center gap-2.5 sm:gap-1 text-xs font-semibold text-ink hover:border-line-strong hover:bg-hover transition cursor-pointer"
            >
              <Camera size={16} className="shrink-0 text-primary-bright" aria-hidden="true" />
              <span>Escanear captura</span>
            </button>

            <button
              type="button"
              onClick={() => triggerAction("new-tx")}
              className="min-h-12 rounded-xl border border-line bg-surface-soft px-3 py-2.5 text-left sm:text-center flex sm:flex-col items-center gap-2.5 sm:gap-1 text-xs font-semibold text-ink hover:border-line-strong hover:bg-hover transition cursor-pointer"
            >
              <ArrowLeftRight size={16} className="shrink-0 text-primary-bright" aria-hidden="true" />
              <span>Gasto / ingreso</span>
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
