"use client";

import { useState } from "react";
import { Ban, Check, CheckSquare, Clock, Copy, ShieldCheck, Square } from "lucide-react";
import type { OptionsAlertRecord, OptionsTradeRecord } from "../services/trading-repository";
import { computeAntiThetaDeadline } from "../engine/market-schedule";
import { roundToTick } from "../engine/number-normalizer";

interface ActiveTradePlaybookProps {
  trade: OptionsTradeRecord;
  antiThetaAlert?: OptionsAlertRecord | null;
  highlighted?: boolean;
}

interface ChecklistState {
  partialOrderPlaced: boolean;
  watchingInvalidation: boolean;
  antiThetaNoted: boolean;
}

const STORAGE_PREFIX = "bosque-trade-playbook-v1:";

function readChecklist(tradeId: string): ChecklistState {
  if (typeof window === "undefined") {
    return { partialOrderPlaced: false, watchingInvalidation: false, antiThetaNoted: false };
  }
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${tradeId}`);
    if (!raw) {
      return { partialOrderPlaced: false, watchingInvalidation: false, antiThetaNoted: false };
    }
    const parsed = JSON.parse(raw) as Partial<ChecklistState>;
    return {
      partialOrderPlaced: Boolean(parsed.partialOrderPlaced),
      watchingInvalidation: Boolean(parsed.watchingInvalidation),
      antiThetaNoted: Boolean(parsed.antiThetaNoted),
    };
  } catch {
    return { partialOrderPlaced: false, watchingInvalidation: false, antiThetaNoted: false };
  }
}

function formatDateTimeEtAndLocal(iso: string): string {
  try {
    const d = new Date(iso);
    const et = new Intl.DateTimeFormat("es-MX", {
      timeZone: "America/New_York",
      weekday: "short",
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(d);
    return `${et} ET`;
  } catch {
    return iso;
  }
}

export function ActiveTradePlaybook({
  trade,
  antiThetaAlert,
  highlighted = false,
}: ActiveTradePlaybookProps) {
  const [checks, setChecks] = useState<ChecklistState>(() => readChecklist(trade.id));
  const [copiedTarget, setCopiedTarget] = useState(false);

  const toggle = (key: keyof ChecklistState) => {
    setChecks((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        window.localStorage.setItem(`${STORAGE_PREFIX}${trade.id}`, JSON.stringify(next));
      } catch {
        /* ignore storage quota */
      }
      return next;
    });
  };

  const entryPrice = trade.entry_fill_price ?? trade.entry_limit_mid;
  const target45Price = roundToTick(entryPrice * 1.45, 0.01);
  const halfContracts = Math.max(1, Math.floor(trade.contracts_opened / 2));

  const antiThetaIso =
    antiThetaAlert?.scheduled_for ??
    (trade.opened_at
      ? computeAntiThetaDeadline(new Date(trade.opened_at), trade.horizon).toISOString()
      : null);

  const partialDone = Boolean(trade.partial_taken_at) || checks.partialOrderPlaced;

  const copyTarget45 = async () => {
    try {
      await navigator.clipboard.writeText(target45Price.toFixed(2));
      setCopiedTarget(true);
      setTimeout(() => setCopiedTarget(false), 1800);
    } catch {
      /* ignore */
    }
  };

  return (
    <div
      className={`rounded-2xl border p-3.5 space-y-3 transition ${
        highlighted
          ? "border-emerald-600/60 bg-emerald-600/[0.06]"
          : "border-line bg-surface-soft/35"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-ink">
          <ShieldCheck size={14} className="text-emerald-600 dark:text-emerald-400" />
          Plan de ejecución vivo · Disciplina en TWS
        </span>
        {highlighted && (
          <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">
            Trade recién abierto
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {/* QUÉ SÍ HACER (Checkable Checklist) */}
        <div className="rounded-xl border border-emerald-600/35 bg-surface-raised/90 p-3 space-y-2.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            Qué SÍ hacer ahora
          </p>

          {/* Item 1: +45% Limit Sell Order */}
          <div className="flex items-start gap-2 text-xs">
            <button
              type="button"
              onClick={() => toggle("partialOrderPlaced")}
              aria-label="Marcar orden límite +45% colocada"
              className="mt-0.5 shrink-0 text-emerald-700 dark:text-emerald-400"
            >
              {partialDone ? <CheckSquare size={15} /> : <Square size={15} />}
            </button>
            <div className={`space-y-1 flex-1 ${partialDone ? "line-through opacity-70" : ""}`}>
              <p className="text-ink leading-snug">
                {trade.contracts_opened >= 2 ? (
                  <>
                    Deja puesta desde ya en TWS la <strong>orden Límite de venta</strong> de{" "}
                    <strong>
                      {halfContracts} de {trade.contracts_opened} contratos
                    </strong>{" "}
                    en{" "}
                    <strong className="font-mono text-emerald-700 dark:text-emerald-400">
                      ${target45Price.toFixed(2)} (+45%)
                    </strong>
                    .
                  </>
                ) : (
                  <>
                    Deja puesta desde ya en TWS la <strong>orden Límite de venta</strong> en{" "}
                    <strong className="font-mono text-emerald-700 dark:text-emerald-400">
                      ${target45Price.toFixed(2)} (+45%)
                    </strong>{" "}
                    (o sube stop a entrada al +30%).
                  </>
                )}
              </p>
              <button
                type="button"
                onClick={() => void copyTarget45()}
                className="inline-flex items-center gap-1 rounded-md border border-line bg-surface-soft px-2 py-0.5 font-mono text-[10px] font-semibold text-ink hover:border-primary no-underline"
              >
                {copiedTarget ? (
                  <>
                    <Check size={10} className="text-emerald-600" /> Copiado ${target45Price.toFixed(2)}
                  </>
                ) : (
                  <>
                    <Copy size={10} /> Copiar ${target45Price.toFixed(2)}
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Item 2: Watch underlying invalidation */}
          <button
            type="button"
            onClick={() => toggle("watchingInvalidation")}
            className="flex w-full items-start gap-2 text-left text-xs"
          >
            <span className="mt-0.5 shrink-0 text-emerald-700 dark:text-emerald-400">
              {checks.watchingInvalidation ? <CheckSquare size={15} /> : <Square size={15} />}
            </span>
            <span
              className={`text-ink leading-snug ${checks.watchingInvalidation ? "line-through opacity-70" : ""}`}
            >
              Vigila únicamente el nivel de invalidación en <strong>{trade.symbol}</strong> (
              <strong className="font-mono text-rose-700 dark:text-rose-300">
                ${trade.invalidation_underlying_price?.toFixed(2) ?? "—"}
              </strong>
              ): si la acción lo toca, cierra el contrato de inmediato.
            </span>
          </button>

          {/* Item 3: Anti-Theta 30% deadline */}
          <button
            type="button"
            onClick={() => toggle("antiThetaNoted")}
            className="flex w-full items-start gap-2 text-left text-xs"
          >
            <span className="mt-0.5 shrink-0 text-emerald-700 dark:text-emerald-400">
              {checks.antiThetaNoted ? <CheckSquare size={15} /> : <Square size={15} />}
            </span>
            <span
              className={`text-ink leading-snug ${checks.antiThetaNoted ? "line-through opacity-70" : ""}`}
            >
              Respeta la hora límite Anti-Theta (30% del tiempo):{" "}
              <strong className="inline-flex items-center gap-1 font-mono text-ink">
                <Clock size={11} />
                {antiThetaIso ? formatDateTimeEtAndLocal(antiThetaIso) : "—"}
              </strong>
              . Si sigue lateral, sal sin esperar.
            </span>
          </button>
        </div>

        {/* QUÉ NO HACER (Always-visible Red Rules) */}
        <div className="rounded-xl border border-rose-600/45 bg-rose-600/[0.07] p-3 space-y-2">
          <p className="text-[11px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
            <Ban size={13} />
            Qué NO hacer (Reglas inquebrantables)
          </p>
          <ul className="space-y-2 text-xs text-ink leading-snug">
            <li className="flex items-start gap-2">
              <span className="mt-0.5 font-mono text-[10px] font-bold text-rose-700 dark:text-rose-300">
                ✕
              </span>
              <span>
                <strong>PROHIBIDO</strong> comprar más contratos para &ldquo;promediar a la
                baja&rdquo; si entra en pérdida.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <span className="mt-0.5 font-mono text-[10px] font-bold text-rose-700 dark:text-rose-300">
                ✕
              </span>
              <span>
                <strong>PROHIBIDO</strong> bajar o mover el precio de invalidación (
                <strong className="font-mono">
                  ${trade.invalidation_underlying_price?.toFixed(2) ?? "—"}
                </strong>
                ) una vez abierto el trade.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <span className="mt-0.5 font-mono text-[10px] font-bold text-rose-700 dark:text-rose-300">
                ✕
              </span>
              <span>
                <strong>PROHIBIDO</strong> convertir un trade Intradía perdedor en un Swing de
                varios días.
              </span>
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}
