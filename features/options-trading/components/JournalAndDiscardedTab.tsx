"use client";

import { useState } from "react";
import {
  BarChart3,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Images,
  ShieldCheck,
} from "lucide-react";
import type { TradingEntry } from "@/lib/types";
import type { CardonaSetupId } from "../types";
import type {
  DisciplineSummaryStats,
  OptionsTradeRecord,
} from "../services/trading-repository";
import { MIN_SETUP_SAMPLE } from "../services/trading-repository";
import { SETUP_LABELS } from "../engine/cardona-playbook";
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
  const [setupFilter, setSetupFilter] = useState<CardonaSetupId | "ALL">("ALL");
  const [viewMode, setViewMode] = useState<"LIST" | "GALLERY">("LIST");
  const [auditingId, setAuditingId] = useState<string | null>(null);
  const [eodPriceInput, setEodPriceInput] = useState("");
  const [savedUsdInput, setSavedUsdInput] = useState("");
  const [auditLesson, setAuditLesson] = useState("");
  const [showLegacy, setShowLegacy] = useState(false);

  const historyTrades = trades.filter((t) => {
    if (t.status === "OPEN" || t.status === "PLANNED") return false;
    if (filter === "DISCARDED" && t.status !== "DISCARDED") return false;
    if (filter === "CLOSED" && t.status !== "CLOSED") return false;
    if (setupFilter !== "ALL" && t.setup_id !== setupFilter) return false;
    return true;
  });

  const galleryTrades = historyTrades.filter(
    (t) => Boolean(t.chart_signal_signed_url || t.image_signed_url)
  );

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
        <div className="rounded-2xl border border-success-line bg-success-soft p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-subtle">
            Dinero ahorrado (Filtro)
          </p>
          <p className="mt-1 font-mono text-xl font-bold text-success">
            ${stats.totalMoneySavedUsd.toFixed(0)}
          </p>
          <p className="text-[11px] text-subtle">
            {stats.discardedAuditedCount}/{stats.discardedCount} descartados auditados
          </p>
        </div>

        <div className="rounded-2xl border border-line bg-surface-raised p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-subtle">
            PnL Realizado
          </p>
          <p
            className={`mt-1 font-mono text-xl font-bold ${
              stats.netRealizedPnlUsd >= 0
                ? "text-success"
                : "text-danger-text"
            }`}
          >
            {stats.netRealizedPnlUsd >= 0 ? "+" : ""}${stats.netRealizedPnlUsd.toFixed(0)}
          </p>
          <p className="text-[11px] text-subtle">{stats.closedCount} trades cerrados</p>
        </div>

        <div className="rounded-2xl border border-line bg-surface-raised p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-subtle">
            Win Rate
          </p>
          <p className="mt-1 font-mono text-xl font-bold text-ink">{winRate}%</p>
          <p className="text-[11px] text-subtle">
            {stats.winCount}W / {stats.lossCount}L
          </p>
        </div>

        <div className="rounded-2xl border border-line bg-surface-raised p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-subtle">
            Disciplina Activa
          </p>
          <p className="mt-1 font-mono text-xl font-bold text-ink">{stats.discardedCount}</p>
          <p className="text-[11px] text-subtle">Setups rechazados a tiempo</p>
        </div>
      </div>

      {/* Per-Setup Expectancy Table (R multiples) */}
      {stats.bySetup.length > 0 && (
        <section className="glass-card space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BarChart3 size={15} className="text-primary-bright" />
              <h3 className="text-xs font-semibold uppercase tracking-wider text-ink">
                Expectativa por Setup (en R)
              </h3>
            </div>
            <p className="text-[11px] text-subtle">
              Expectativa = (% acierto × ganancia prom. R) − (% fallo × pérdida prom. R) · Muestra mínima: {MIN_SETUP_SAMPLE} trades.
            </p>
          </div>
          <div className="overflow-x-auto rounded-xl border border-line bg-surface-raised">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-line bg-surface-soft/60 text-[11px] text-subtle">
                <tr>
                  <th className="px-3 py-2">Setup</th>
                  <th className="px-2.5 py-2 text-right">Trades</th>
                  <th className="px-2.5 py-2 text-right">Acierto</th>
                  <th className="px-2.5 py-2 text-right">Gan. prom.</th>
                  <th className="px-2.5 py-2 text-right">Pérd. prom.</th>
                  <th className="px-2.5 py-2 text-right">Expectativa</th>
                  <th className="px-3 py-2 text-right">PnL Neto</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line font-mono tabular-nums">
                {stats.bySetup.map((row) => (
                  <tr key={row.setupId} className="hover:bg-hover/50">
                    <td className="px-3 py-2 font-sans">
                      <span className="font-semibold text-ink">{row.label}</span>
                      {row.insufficientSample && (
                        <span className="ml-2 rounded-full border border-warning-line bg-warning-soft px-2 py-0.5 text-[10px] font-medium text-warning">
                          Muestra &lt;{MIN_SETUP_SAMPLE}
                        </span>
                      )}
                    </td>
                    <td className="px-2.5 py-2 text-right text-ink">
                      {row.closedCount}{" "}
                      <span className="text-[10px] text-subtle">
                        ({row.winCount}W/{row.lossCount}L)
                      </span>
                    </td>
                    <td className="px-2.5 py-2 text-right text-ink">{row.winRatePct.toFixed(0)}%</td>
                    <td className="px-2.5 py-2 text-right text-success">+{row.avgWinR.toFixed(2)}R</td>
                    <td className="px-2.5 py-2 text-right text-danger-text">-{row.avgLossR.toFixed(2)}R</td>
                    <td
                      className={`px-2.5 py-2 text-right font-bold ${
                        row.expectancyR >= 0 ? "text-success" : "text-danger-text"
                      }`}
                    >
                      {row.expectancyR >= 0 ? "+" : ""}
                      {row.expectancyR.toFixed(2)}R
                    </td>
                    <td
                      className={`px-3 py-2 text-right font-semibold ${
                        row.netRealizedPnlUsd >= 0 ? "text-success" : "text-danger-text"
                      }`}
                    >
                      {row.netRealizedPnlUsd >= 0 ? "+" : ""}${row.netRealizedPnlUsd.toFixed(0)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Filter Pills + Setup Filter + List/Gallery toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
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

          <select
            aria-label="Filtrar por setup"
            value={setupFilter}
            onChange={(e) => setSetupFilter(e.target.value as CardonaSetupId | "ALL")}
            className="input-field !w-auto !py-1 text-xs"
          >
            <option value="ALL">Todos los setups</option>
            {(Object.entries(SETUP_LABELS) as Array<[CardonaSetupId, string]>).map(([id, lbl]) => (
              <option key={id} value={id}>
                {lbl}
              </option>
            ))}
          </select>
        </div>

        <div className="inline-flex rounded-xl border border-line bg-surface-soft/50 p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setViewMode("LIST")}
            className={`rounded-lg px-2.5 py-1 font-medium transition ${
              viewMode === "LIST" ? "bg-surface-raised text-ink shadow-xs" : "text-muted hover:text-ink"
            }`}
          >
            Bitácora
          </button>
          <button
            type="button"
            onClick={() => setViewMode("GALLERY")}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-medium transition ${
              viewMode === "GALLERY"
                ? "bg-surface-raised text-ink shadow-xs"
                : "text-muted hover:text-ink"
            }`}
          >
            <Images size={12} />
            Galería ({galleryTrades.length})
          </button>
        </div>
      </div>

      {/* Winners vs Losers Visual Chart Gallery */}
      {viewMode === "GALLERY" ? (
        galleryTrades.length === 0 ? (
          <div className="glass-card text-center py-8">
            <p className="text-xs text-subtle">
              Todavía no hay trades con capturas en esta vista. Cada trade con gráfico aparecerá aquí
              para comparar tus patrones ganadores y perdedores.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {galleryTrades.map((t) => {
              const thumb = t.chart_signal_signed_url || t.image_signed_url;
              const isWin = t.status === "CLOSED" && (t.realized_pnl_usd ?? 0) >= 0;
              const risk =
                t.total_planned_risk_usd > 0 ? t.total_planned_risk_usd : Math.max(1, t.max_risk_usd);
              const rMult =
                t.status === "CLOSED" && t.realized_pnl_usd !== null
                  ? t.realized_pnl_usd / risk
                  : null;
              return (
                <article
                  key={t.id}
                  className="overflow-hidden rounded-2xl border border-line bg-surface-raised flex flex-col"
                >
                  {thumb && (
                    <a
                      href={thumb}
                      target="_blank"
                      rel="noreferrer"
                      className="block relative overflow-hidden border-b border-line bg-surface-soft"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={thumb}
                        alt={`Gráfico ${t.symbol} ${t.created_at.slice(0, 10)}`}
                        className="h-44 w-full object-cover hover:scale-[1.02] transition"
                      />
                      <span
                        className={`absolute left-2 top-2 rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                          t.status === "DISCARDED"
                            ? "bg-warning-solid text-on-solid"
                            : isWin
                              ? "bg-success-solid text-on-solid"
                              : "bg-danger-solid text-on-solid"
                        }`}
                      >
                        {t.status === "DISCARDED"
                          ? "DESCARTADO"
                          : `${isWin ? "GANADOR" : "PERDEDOR"} · ${rMult !== null ? `${rMult >= 0 ? "+" : ""}${rMult.toFixed(1)}R` : ""}`}
                      </span>
                    </a>
                  )}
                  <div className="p-3 space-y-1 text-xs flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-ink">
                        {t.symbol} · {t.direction === "BEARISH" ? "PUT" : "CALL"}
                      </span>
                      <span className="font-mono text-[11px] text-subtle">
                        {t.created_at.slice(0, 10)}
                      </span>
                    </div>
                    {t.setup_id && (
                      <p className="text-[11px] font-medium text-ink">
                        {SETUP_LABELS[t.setup_id]}
                        {t.setup_grade ? ` (Grado ${t.setup_grade})` : ""}
                      </p>
                    )}
                    <p className="text-[11px] text-muted line-clamp-2">
                      {t.lesson_notes || t.close_reason || t.discard_reason || t.thesis_notes || "—"}
                    </p>
                  </div>
                </article>
              );
            })}
          </div>
        )
      ) : historyTrades.length === 0 ? (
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
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          t.status === "DISCARDED"
                            ? "border border-warning-line bg-warning-soft text-warning"
                            : (t.realized_pnl_usd ?? 0) >= 0
                              ? "border border-success-line bg-success-soft text-success"
                              : "border border-danger-line bg-danger-soft text-danger-text"
                        }`}
                      >
                        {t.status === "DISCARDED"
                          ? `DESCARTADO · ${t.verdict_at_entry}`
                          : `CERRADO · ${(t.realized_pnl_usd ?? 0) >= 0 ? "+" : ""}$${(t.realized_pnl_usd ?? 0).toFixed(2)}`}
                      </span>
                      <span className="text-[11px] font-mono text-subtle">
                        {t.created_at.slice(0, 10)} · {t.dte_at_decision} DTE
                      </span>
                      {t.setup_id && (
                        <span className="rounded-full border border-primary/35 bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-ink">
                          {SETUP_LABELS[t.setup_id]}
                          {t.setup_grade ? ` · ${t.setup_grade}` : ""}
                        </span>
                      )}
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
                    {t.chart_signal_signed_url && (
                      <a
                        href={t.chart_signal_signed_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface-soft px-2.5 py-1 text-[11px] font-medium text-ink hover:border-primary"
                      >
                        Gráfico <ExternalLink size={11} />
                      </a>
                    )}
                    {t.image_signed_url && (
                      <a
                        href={t.image_signed_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface-soft px-2.5 py-1 text-[11px] font-medium text-ink hover:border-primary"
                      >
                        Cadena <ExternalLink size={11} />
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
                      <span className="inline-flex items-center gap-1 rounded-lg border border-success-line bg-success-soft px-2.5 py-1 font-mono text-xs font-semibold text-success">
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
