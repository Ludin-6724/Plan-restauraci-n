"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, ExternalLink, ShieldCheck } from "lucide-react";
import type { TradingEntry } from "@/lib/types";
import type {
  DisciplineSummaryStats,
  OptionsTradeRecord,
} from "../services/trading-repository";
import { parseLocaleNumber } from "../engine/number-normalizer";

interface JournalAndDiscardedTabProps {
  trades: OptionsTradeRecord[];
  stats: DisciplineSummaryStats;
  legacyEntries: TradingEntry[];
  submitting: boolean;
  onAuditDiscarded: (
    tradeId: string,
    payload: {
      action: "AUDIT_DISCARDED";
      discardEodOptionPrice?: number;
      discardMoneySavedUsd?: number;
      lessonNotes?: string;
    }
  ) => Promise<unknown>;
}

export function JournalAndDiscardedTab({
  trades,
  stats,
  legacyEntries,
  submitting,
  onAuditDiscarded,
}: JournalAndDiscardedTabProps) {
  const [filter, setFilter] = useState<"ALL" | "DISCARDED" | "CLOSED">("ALL");
  const [auditingId, setAuditingId] = useState<string | null>(null);
  const [eodPriceInput, setEodPriceInput] = useState("");
  const [savedUsdInput, setSavedUsdInput] = useState("");
  const [auditLesson, setAuditLesson] = useState("");
  const [showLegacy, setShowLegacy] = useState(false);

  const historyTrades = trades.filter((t) => {
    if (t.status === "OPEN" || t.status === "PLANNED") return false;
    if (filter === "DISCARDED") return t.status === "DISCARDED";
    if (filter === "CLOSED") return t.status === "CLOSED";
    return true;
  });

  const winRate =
    stats.closedCount > 0 ? Math.round((stats.winCount / stats.closedCount) * 100) : 0;

  const handleEodChange = (t: OptionsTradeRecord, raw: string) => {
    setEodPriceInput(raw);
    const eod = parseLocaleNumber(raw);
    if (eod !== null) {
      const saved = (t.entry_limit_mid - eod) * 100;
      setSavedUsdInput(saved.toFixed(2));
    }
  };

  return (
    <div className="space-y-4">
      {/* Compact 4-KPI Discipline Strip */}
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <div className="rounded-2xl border border-emerald-600/35 bg-emerald-600/[0.06] p-3.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-subtle">
            Dinero ahorrado (Filtro)
          </p>
          <p className="mt-1 font-mono text-xl font-bold text-emerald-700 dark:text-emerald-400">
            ${stats.totalMoneySavedUsd.toFixed(0)}
          </p>
          <p className="text-[10px] text-subtle">
            {stats.discardedAuditedCount}/{stats.discardedCount} descartados auditados
          </p>
        </div>

        <div className="rounded-2xl border border-line bg-surface-raised p-3.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-subtle">
            PnL Realizado
          </p>
          <p
            className={`mt-1 font-mono text-xl font-bold ${
              stats.netRealizedPnlUsd >= 0
                ? "text-emerald-700 dark:text-emerald-400"
                : "text-rose-700 dark:text-rose-400"
            }`}
          >
            {stats.netRealizedPnlUsd >= 0 ? "+" : ""}${stats.netRealizedPnlUsd.toFixed(0)}
          </p>
          <p className="text-[10px] text-subtle">{stats.closedCount} trades cerrados</p>
        </div>

        <div className="rounded-2xl border border-line bg-surface-raised p-3.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-subtle">
            Win Rate
          </p>
          <p className="mt-1 font-mono text-xl font-bold text-ink">{winRate}%</p>
          <p className="text-[10px] text-subtle">
            {stats.winCount}W / {stats.lossCount}L
          </p>
        </div>

        <div className="rounded-2xl border border-line bg-surface-raised p-3.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-subtle">
            Disciplina Activa
          </p>
          <p className="mt-1 font-mono text-xl font-bold text-ink">{stats.discardedCount}</p>
          <p className="text-[10px] text-subtle">Setups rechazados a tiempo</p>
        </div>
      </div>

      {/* Filter Pills */}
      <div className="flex items-center gap-2">
        {(
          [
            ["ALL", "Todos"],
            ["DISCARDED", "Descartados (Filtro)"],
            ["CLOSED", "Cerrados"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setFilter(id)}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
              filter === id
                ? "border-primary bg-primary/14 text-ink"
                : "border-line bg-surface-soft/50 text-muted hover:text-ink"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* History List */}
      {historyTrades.length === 0 ? (
        <div className="glass-card text-center py-8">
          <p className="text-xs text-subtle">Sin registros en esta vista todavía.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {historyTrades.map((t) => {
            const strikeLabel = t.short_strike
              ? `${t.long_strike}/${t.short_strike}`
              : `${t.long_strike}`;
            const isAuditing = auditingId === t.id;

            return (
              <article key={t.id} className="glass-card space-y-2.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-ink">
                        {t.symbol} {strikeLabel}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          t.status === "DISCARDED"
                            ? "border border-amber-500/45 bg-amber-500/12 text-amber-800 dark:text-amber-300"
                            : (t.realized_pnl_usd ?? 0) >= 0
                              ? "border border-emerald-600/45 bg-emerald-600/12 text-emerald-700 dark:text-emerald-300"
                              : "border border-rose-600/45 bg-rose-600/12 text-rose-700 dark:text-rose-300"
                        }`}
                      >
                        {t.status === "DISCARDED"
                          ? `DESCARTADO · ${t.verdict_at_entry}`
                          : `CERRADO · ${(t.realized_pnl_usd ?? 0) >= 0 ? "+" : ""}$${(t.realized_pnl_usd ?? 0).toFixed(2)}`}
                      </span>
                      <span className="text-[10px] font-mono text-subtle">
                        {t.created_at.slice(0, 10)} · {t.dte_at_decision} DTE
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-muted">
                      {t.status === "DISCARDED"
                        ? t.discard_reason
                        : t.close_reason || t.thesis_notes || "Operación cerrada."}
                    </p>
                    {t.lesson_notes && (
                      <p className="mt-1 text-xs text-subtle">Lección: {t.lesson_notes}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {t.image_signed_url && (
                      <a
                        href={t.image_signed_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface-soft px-2.5 py-1 text-[11px] font-medium text-ink hover:border-primary"
                      >
                        Captura <ExternalLink size={11} />
                      </a>
                    )}
                    {t.status === "DISCARDED" && !t.discard_audited_at && !isAuditing && (
                      <button
                        type="button"
                        onClick={() => {
                          setAuditingId(t.id);
                          setEodPriceInput("");
                          setSavedUsdInput("");
                          setAuditLesson("");
                        }}
                        className="btn-secondary !py-1 !px-2.5 text-[11px] font-semibold"
                      >
                        Auditar cierre 16:05 ET
                      </button>
                    )}
                    {t.status === "DISCARDED" && t.discard_audited_at && (
                      <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-600/40 bg-emerald-600/10 px-2.5 py-1 font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                        <ShieldCheck size={13} />
                        Ahorro: ${(t.discard_money_saved_usd ?? 0).toFixed(0)}
                      </span>
                    )}
                  </div>
                </div>

                {isAuditing && (
                  <div className="rounded-xl border border-line bg-surface-raised p-3 space-y-2.5">
                    <p className="text-[11px] text-muted">
                      Mid al descartar: <strong className="font-mono">${t.entry_limit_mid.toFixed(2)}</strong>.
                      Ingresa el precio del contrato al cierre (16:05 ET) para medir cuánto dinero
                      salvó el filtro.
                    </p>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={eodPriceInput}
                        onChange={(e) => handleEodChange(t, e.target.value)}
                        placeholder="Precio cierre contrato"
                        className="input-field !py-1.5 text-xs font-mono"
                      />
                      <input
                        type="text"
                        inputMode="decimal"
                        value={savedUsdInput}
                        onChange={(e) => setSavedUsdInput(e.target.value)}
                        placeholder="Dinero ahorrado (USD)"
                        className="input-field !py-1.5 text-xs font-mono"
                      />
                      <input
                        type="text"
                        value={auditLesson}
                        onChange={(e) => setAuditLesson(e.target.value)}
                        placeholder="Conclusión (opcional)"
                        className="input-field !py-1.5 text-xs"
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setAuditingId(null)}
                        className="btn-secondary !py-1.5 !px-3 text-xs"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={async () => {
                          await onAuditDiscarded(t.id, {
                            action: "AUDIT_DISCARDED",
                            discardEodOptionPrice: parseLocaleNumber(eodPriceInput) ?? undefined,
                            discardMoneySavedUsd: parseLocaleNumber(savedUsdInput) ?? undefined,
                            lessonNotes: auditLesson.trim() || undefined,
                          });
                          setAuditingId(null);
                        }}
                        className="btn-primary !py-1.5 !px-3.5 text-xs"
                      >
                        Guardar auditoría
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Non-destructive read-only archive for legacy trading_entries if present */}
      {legacyEntries.length > 0 && (
        <div className="rounded-2xl border border-line bg-surface-raised/60 overflow-hidden">
          <button
            type="button"
            onClick={() => setShowLegacy((v) => !v)}
            className="flex w-full items-center justify-between px-4 py-3 text-xs font-medium text-muted hover:text-ink"
          >
            <span>Historial anterior de journal ({legacyEntries.length} entradas)</span>
            {showLegacy ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
          {showLegacy && (
            <ul className="divide-y divide-line border-t border-line px-4 py-2 space-y-2">
              {legacyEntries.slice(0, 20).map((e) => (
                <li key={e.id} className="pt-2 first:pt-0 text-xs">
                  <span className="font-mono text-subtle">{e.date}</span> ·{" "}
                  <span className="font-medium text-ink">
                    {e.skipped_reason ? `No operé: ${e.skipped_reason}` : e.thesis || "—"}
                  </span>
                  {e.result && <span className="text-muted"> ({e.result})</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
