"use client";

import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Loader2,
  Trash2,
} from "lucide-react";
import type {
  AgentRoutineStatus,
  AgentTradeStrategyType,
  BosqueOperation,
  CalendarAgentCategory,
} from "../types/bosque-operations";
import {
  CALENDAR_CATEGORIES,
  CALENDAR_CATEGORY_META,
  CALENDAR_REMINDER_PRESETS,
} from "@/features/calendar/types";
import {
  DEFAULT_FINANCE_CATEGORIES,
  formatAccountDisplayName,
  formatMoney,
} from "@/features/finance/types";
import {
  NO_ACCOUNT_CHIP_LABEL,
  type MappedBosqueDraft,
} from "../utils/map-to-domain";

interface DraftCardProps {
  draft: MappedBosqueDraft;
  isActive: boolean;
  executing: boolean;
  onPatchDraft: (nextOp: BosqueOperation) => void;
  onPatchAndConfirm?: (nextOp: BosqueOperation) => void;
  onConfirm: () => void;
  onDiscard: () => void;
  onOpenManual: (href: string) => void;
}

const ROUTINE_STATUS_CHIPS: Array<{ value: AgentRoutineStatus; label: string }> = [
  { value: "done", label: "Hecho" },
  { value: "partial", label: "Parcial" },
  { value: "skipped", label: "Omitido" },
  { value: "pending", label: "Pendiente" },
];

function computeIsoHoursAhead(hoursAhead: number): string {
  return new Date(Date.now() + hoursAhead * 60 * 60 * 1000).toISOString();
}

function isoToLocalDatetimeInput(iso?: string | null): string {
  if (!iso) return "";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "";
  const local = new Date(dt.getTime() - dt.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

const QUICK_HOUR_PRESETS = ["09:00", "10:00", "11:00", "14:00", "16:00", "18:00"] as const;

function buildLocalCalendarPatch(
  op: BosqueOperation,
  localDate: string,
  localTime: string | null,
  allDay: boolean
): BosqueOperation {
  const prev = op.calendar_event_data!;
  const [y, m, d] = localDate.split("-").map(Number);
  const dur = prev.duration_minutes ?? (prev.is_reminder ? 30 : 60);
  let startsAtIso: string | null = null;
  let endsAtIso: string | null = null;
  if (allDay) {
    startsAtIso = new Date(y!, m! - 1, d!, 0, 0, 0, 0).toISOString();
    endsAtIso = new Date(y!, m! - 1, d!, 23, 59, 0, 0).toISOString();
  } else if (localTime) {
    const [hh, mm] = localTime.split(":").map(Number);
    const startDt = new Date(y!, m! - 1, d!, hh!, mm!, 0, 0);
    startsAtIso = startDt.toISOString();
    endsAtIso = new Date(startDt.getTime() + dur * 60_000).toISOString();
  }
  return {
    ...op,
    date: localDate,
    calendar_event_data: {
      ...prev,
      local_date: localDate,
      local_time: allDay ? null : localTime,
      all_day: allDay,
      starts_at_iso: startsAtIso,
      ends_at_iso: endsAtIso,
    },
  };
}

export function DraftCard({
  draft,
  isActive,
  executing,
  onPatchDraft,
  onPatchAndConfirm,
  onConfirm,
  onDiscard,
  onOpenManual,
}: DraftCardProps) {
  const op = draft.operation;
  const [showCalendarDetails, setShowCalendarDetails] = useState(false);
  const tradeCreateNeedsCoreFields =
    op.operation_type === "TRADE_CREATE" &&
    draft.missingFields.some((f) =>
      ["symbol", "option_type", "strike", "short_strike", "contracts", "entry_fill_price"].includes(f)
    );
  const [showAllTradeFields, setShowAllTradeFields] = useState(
    () => tradeCreateNeedsCoreFields
  );
  const [showWorkDeliverable] = useState(
    () =>
      op.operation_type === "WORK_SESSION" &&
      draft.missingFields.includes("deliverable")
  );
  const [customTime, setCustomTime] = useState("10:00");
  const isCalendarMissingOnlyTime =
    op.operation_type === "CALENDAR_EVENT" &&
    Boolean(op.calendar_event_data?.local_date) &&
    draft.missingFields.includes("local_time") &&
    !draft.missingFields.includes("local_date");

  const handleApplyReminderPreset = (hoursAhead: number) => {
    if (!op.trade_reminder_data) return;
    onPatchDraft({
      ...op,
      trade_reminder_data: {
        ...op.trade_reminder_data,
        scheduled_for_iso: computeIsoHoursAhead(hoursAhead),
      },
    });
  };

  return (
    <div
      className={`rounded-2xl border p-3.5 space-y-2.5 transition ${
        isActive
          ? "border-line-strong bg-surface-raised shadow-md"
          : "border-line bg-surface-raised/70 opacity-90"
      }`}
    >
      {/* Card Header */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-full border border-line bg-surface-soft px-2.5 py-0.5 text-xs font-semibold tracking-wide text-ink">
              {draft.badgeLabel}
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                draft.isReadyToConfirm
                  ? "bg-success-soft text-success"
                  : "bg-warning-soft text-warning"
              }`}
            >
              {draft.isReadyToConfirm ? "Listo para confirmar" : "Faltan datos"}
            </span>
          </div>
          <p className="mt-1 text-sm font-semibold text-ink">{draft.title}</p>
          <p className="text-xs text-subtle">{draft.subtitle}</p>
        </div>

        <button
          type="button"
          onClick={onDiscard}
          disabled={executing}
          aria-label="Descartar borrador"
          className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl text-subtle hover:bg-hover hover:text-danger-text transition"
        >
          <Trash2 size={16} aria-hidden="true" />
        </button>
      </div>

      {/* Structured Detail Rows (omit fields already rendered inside the inline FINANCE_TX editor to avoid duplicate cards) */}
      {(() => {
        const isInlineFinanceTx =
          op.operation_type === "FINANCE_TX" && Boolean(op.finance_tx_data);
        const visibleDetailRows = isInlineFinanceTx
          ? draft.detailRows.filter(
              (row) =>
                !/^(monto|categor[ií]a|concepto|comercio|fecha)$/i.test(
                  row.label.trim()
                )
            )
          : draft.detailRows;
        if (visibleDetailRows.length === 0) return null;
        return (
          <div className="grid grid-cols-1 gap-1.5 rounded-xl border border-line/80 bg-surface-soft/45 p-2.5 sm:grid-cols-2">
            {visibleDetailRows.map((row, idx) => (
              <div key={`${row.label}-${idx}`} className="text-xs">
                <span className="text-subtle">{row.label}: </span>
                <span className="font-medium text-ink">{row.value}</span>
              </div>
            ))}
          </div>
        );
      })()}

      {/* Zero-Token Inline Quick-Edit Inputs for Direct IBKR Trade Creation (Simple & Spreads) */}
      {op.operation_type === "TRADE_CREATE" && op.trade_create_data && (() => {
        const td = op.trade_create_data;
        const resolvedStrategy: AgentTradeStrategyType | null =
          td.strategy_type ??
          (td.short_strike
            ? td.option_type === "PUT"
              ? "BEAR_PUT_SPREAD"
              : td.option_type === "CALL"
                ? "BULL_CALL_SPREAD"
                : null
            : td.option_type === "PUT"
              ? "LONG_PUT"
              : td.option_type === "CALL"
                ? "LONG_CALL"
                : null);
        const isSpread =
          resolvedStrategy === "BEAR_PUT_SPREAD" || resolvedStrategy === "BULL_CALL_SPREAD";
        const isBearish =
          resolvedStrategy === "BEAR_PUT_SPREAD" ||
          resolvedStrategy === "LONG_PUT" ||
          td.option_type === "PUT";
        const effectiveSpot = td.underlying_price ?? draft.suggestedUnderlyingPrice ?? null;
        const stopPresets: Array<{ label: string; price: number }> = [];
        if (draft.suggestedStop && draft.suggestedStop.price > 0) {
          stopPresets.push({
            label: `${draft.suggestedStop.sourceLabel} ($${draft.suggestedStop.price.toFixed(2)})`,
            price: draft.suggestedStop.price,
          });
        }
        if (effectiveSpot && effectiveSpot > 0) {
          for (const pct of [3, 5, 8]) {
            const rawPx = isBearish
              ? effectiveSpot * (1 + pct / 100)
              : effectiveSpot * (1 - pct / 100);
            const rounded = Math.round(rawPx * 2) / 2;
            if (rounded > 0) {
              stopPresets.push({
                label: `${isBearish ? "+" : "-"}${pct}% ($${rounded.toFixed(2)})`,
                price: rounded,
              });
            }
          }
        }

        const strategyButtons: Array<{
          value: AgentTradeStrategyType;
          optionType: "CALL" | "PUT";
          label: string;
        }> = [
          { value: "LONG_CALL", optionType: "CALL", label: "Call Simple" },
          { value: "LONG_PUT", optionType: "PUT", label: "Put Simple" },
          { value: "BULL_CALL_SPREAD", optionType: "CALL", label: "Bull Call Spread" },
          { value: "BEAR_PUT_SPREAD", optionType: "PUT", label: "Bear Put Spread" },
        ];

        return (
          <div className="space-y-2.5 rounded-xl border border-line bg-surface-soft/55 p-2.5">
            {!tradeCreateNeedsCoreFields && (
              <button
                type="button"
                onClick={() => setShowAllTradeFields((v) => !v)}
                className="inline-flex min-h-8 items-center gap-1 text-xs font-medium text-primary-bright hover:underline"
              >
                {showAllTradeFields ? (
                  <ChevronUp size={13} aria-hidden="true" />
                ) : (
                  <ChevronDown size={13} aria-hidden="true" />
                )}
                <span>
                  {showAllTradeFields
                    ? "Ocultar datos del contrato"
                    : "Editar estrategia, strikes, contratos o prima"}
                </span>
              </button>
            )}

            {(tradeCreateNeedsCoreFields || showAllTradeFields) && (
              <div className="space-y-2">
                {/* 4-way Simple / Vertical Spread Strategy Picker */}
                <div className="space-y-1">
                  <span className="text-xs font-semibold uppercase tracking-wider text-primary-bright block">
                    Estrategia *
                  </span>
                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                    {strategyButtons.map((btn) => {
                      const active = resolvedStrategy === btn.value;
                      const nextIsSpread =
                        btn.value === "BEAR_PUT_SPREAD" || btn.value === "BULL_CALL_SPREAD";
                      return (
                        <button
                          key={btn.value}
                          type="button"
                          onClick={() =>
                            onPatchDraft({
                              ...op,
                              trade_create_data: {
                                ...td,
                                strategy_type: btn.value,
                                option_type: btn.optionType,
                                short_strike: nextIsSpread ? td.short_strike : null,
                              },
                            })
                          }
                          className={`min-h-9 rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
                            active
                              ? "border-primary bg-primary text-on-primary"
                              : "border-line bg-surface-raised text-muted hover:text-ink"
                          }`}
                        >
                          {btn.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  <label className="block space-y-1">
                    <span className="text-xs font-semibold uppercase tracking-wider text-primary-bright">
                      Símbolo *
                    </span>
                    <input
                      type="text"
                      value={td.symbol ?? ""}
                      onChange={(e) => {
                        const clean = e.target.value
                          .toUpperCase()
                          .replace(/[^A-Z0-9./-]/g, "")
                          .slice(0, 12);
                        onPatchDraft({
                          ...op,
                          trade_create_data: {
                            ...td,
                            symbol: clean || null,
                          },
                        });
                      }}
                      placeholder="Ej. NFLX"
                      className="input-field min-h-10 !py-2 text-xs font-mono uppercase"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-semibold uppercase tracking-wider text-primary-bright">
                      {isSpread ? "Strike comprado (Long) *" : "Strike ($) *"}
                    </span>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.5"
                      min="0.01"
                      value={td.strike ?? ""}
                      onChange={(e) => {
                        const raw = e.target.value.trim();
                        const parsed = raw ? Number(raw) : null;
                        onPatchDraft({
                          ...op,
                          trade_create_data: {
                            ...td,
                            strike:
                              parsed !== null && Number.isFinite(parsed) && parsed > 0
                                ? parsed
                                : null,
                          },
                        });
                      }}
                      placeholder={isSpread ? (isBearish ? "Ej. 64" : "Ej. 260") : "Ej. 59"}
                      className="input-field min-h-10 !py-2 text-xs tabular-nums"
                    />
                  </label>

                  {isSpread && (
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold uppercase tracking-wider text-primary-bright">
                        Strike vendido (Short) *
                      </span>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.5"
                        min="0.01"
                        value={td.short_strike ?? ""}
                        onChange={(e) => {
                          const raw = e.target.value.trim();
                          const parsed = raw ? Number(raw) : null;
                          onPatchDraft({
                            ...op,
                            trade_create_data: {
                              ...td,
                              short_strike:
                                parsed !== null && Number.isFinite(parsed) && parsed > 0
                                  ? parsed
                                  : null,
                            },
                          });
                        }}
                        placeholder={isBearish ? "Ej. 62" : "Ej. 265"}
                        className="input-field min-h-10 !py-2 text-xs tabular-nums"
                      />
                    </label>
                  )}

                  <label className="block space-y-1">
                    <span className="text-xs font-semibold uppercase tracking-wider text-primary-bright">
                      Contratos *
                    </span>
                    <input
                      type="number"
                      inputMode="numeric"
                      step="1"
                      min="1"
                      value={td.contracts ?? ""}
                      onChange={(e) => {
                        const raw = e.target.value.trim();
                        const parsed = raw ? Math.round(Number(raw)) : null;
                        onPatchDraft({
                          ...op,
                          trade_create_data: {
                            ...td,
                            contracts:
                              parsed !== null && Number.isFinite(parsed) && parsed >= 1
                                ? parsed
                                : null,
                          },
                        });
                      }}
                      placeholder="Ej. 12"
                      className="input-field min-h-10 !py-2 text-xs tabular-nums"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-semibold uppercase tracking-wider text-primary-bright">
                      {isSpread ? "Débito neto ($) *" : "Prima entrada ($) *"}
                    </span>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      min="0.01"
                      value={td.entry_fill_price ?? ""}
                      onChange={(e) => {
                        const raw = e.target.value.trim();
                        const parsed = raw ? Number(raw) : null;
                        onPatchDraft({
                          ...op,
                          trade_create_data: {
                            ...td,
                            entry_fill_price:
                              parsed !== null && Number.isFinite(parsed) && parsed > 0
                                ? parsed
                                : null,
                          },
                        });
                      }}
                      placeholder={isSpread ? "Ej. 1.06" : "Ej. 0.66"}
                      className="input-field min-h-10 !py-2 text-xs tabular-nums"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-semibold uppercase tracking-wider text-subtle">
                      Vencimiento
                    </span>
                    <input
                      type="date"
                      value={td.expiration_date ?? ""}
                      onChange={(e) =>
                        onPatchDraft({
                          ...op,
                          trade_create_data: {
                            ...td,
                            expiration_date: e.target.value || null,
                          },
                        })
                      }
                      className="input-field min-h-10 !py-2 text-xs font-mono tabular-nums"
                    />
                  </label>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="block space-y-1">
                  <span className="text-xs font-semibold uppercase tracking-wider text-primary-bright">
                    Stop técnico en {td.symbol || "acción"} ($) *
                  </span>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0.01"
                    value={td.invalidation_underlying_price ?? ""}
                    onChange={(e) => {
                      const raw = e.target.value.trim();
                      const parsed = raw ? Number(raw) : null;
                      onPatchDraft({
                        ...op,
                        trade_create_data: {
                          ...td,
                          invalidation_underlying_price:
                            parsed !== null && Number.isFinite(parsed) && parsed > 0
                              ? parsed
                              : null,
                        },
                      });
                    }}
                    placeholder={
                      isBearish
                        ? effectiveSpot
                          ? `Encima de $${effectiveSpot.toFixed(2)}`
                          : "Precio techo de invalidación"
                        : effectiveSpot
                          ? `Debajo de $${effectiveSpot.toFixed(2)}`
                          : "Precio piso de invalidación"
                    }
                    className="input-field min-h-10 !py-2 text-xs tabular-nums"
                  />
                </label>
                {stopPresets.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {stopPresets.map((preset) => {
                      const active =
                        td.invalidation_underlying_price !== null &&
                        Math.abs(td.invalidation_underlying_price - preset.price) < 0.01;
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() =>
                            onPatchDraft({
                              ...op,
                              trade_create_data: {
                                ...td,
                                invalidation_underlying_price: preset.price,
                              },
                            })
                          }
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-mono font-semibold transition ${
                            active
                              ? "border-primary bg-primary text-on-primary"
                              : "border-line bg-surface-raised text-muted hover:border-primary hover:text-ink"
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <label className="block space-y-1">
                <span className="text-xs font-semibold uppercase tracking-wider text-subtle">
                  Target venta {isSpread ? "spread" : "opción"} ($)
                </span>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0.01"
                  value={td.target_exit_price ?? ""}
                  onChange={(e) => {
                    const raw = e.target.value.trim();
                    const parsed = raw ? Number(raw) : null;
                    onPatchDraft({
                      ...op,
                      trade_create_data: {
                        ...td,
                        target_exit_price:
                          parsed !== null && Number.isFinite(parsed) && parsed > 0 ? parsed : null,
                      },
                    });
                  }}
                  placeholder="Opcional (+50% auto)"
                  className="input-field min-h-10 !py-2 text-xs tabular-nums"
                />
              </label>
            </div>
          </div>
        );
      })()}

      {/* Zero-Token Inline Inputs for TRADE_UPDATE (Confirm Fill, Close, Update Planned) */}
      {op.operation_type === "TRADE_UPDATE" && op.trade_update_data && (
        <>
          {op.trade_update_data.sub_action === "CONFIRM_FILL" && (
            <div className="grid grid-cols-1 gap-2 rounded-xl border border-line bg-surface-soft/55 p-2.5 sm:grid-cols-3">
              <label className="block space-y-1">
                <span className="text-xs font-semibold uppercase tracking-wider text-primary-bright">
                  Precio compra ($) *
                </span>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0.01"
                  value={op.trade_update_data.entry_fill_price ?? ""}
                  onChange={(e) => {
                    const raw = e.target.value.trim();
                    const parsed = raw ? Number(raw) : null;
                    onPatchDraft({
                      ...op,
                      trade_update_data: {
                        ...op.trade_update_data!,
                        entry_fill_price:
                          parsed !== null && Number.isFinite(parsed) && parsed > 0 ? parsed : null,
                      },
                    });
                  }}
                  placeholder="Ej. 3.15"
                  className="input-field min-h-10 !py-2 text-xs tabular-nums"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-semibold uppercase tracking-wider text-primary-bright">
                  Contratos *
                </span>
                <input
                  type="number"
                  inputMode="numeric"
                  step="1"
                  min="1"
                  value={
                    op.trade_update_data.contracts_opened ??
                    draft.resolvedTrade?.contractsRecommended ??
                    ""
                  }
                  onChange={(e) => {
                    const raw = e.target.value.trim();
                    const parsed = raw ? Math.round(Number(raw)) : null;
                    onPatchDraft({
                      ...op,
                      trade_update_data: {
                        ...op.trade_update_data!,
                        contracts_opened:
                          parsed !== null && Number.isFinite(parsed) && parsed >= 1 ? parsed : null,
                      },
                    });
                  }}
                  placeholder="Ej. 2"
                  className="input-field min-h-10 !py-2 text-xs tabular-nums"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-semibold uppercase tracking-wider text-primary-bright">
                  Stop técnico ($) *
                </span>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0.01"
                  value={
                    op.trade_update_data.invalidation_underlying_price ??
                    draft.resolvedTrade?.invalidationUnderlyingPrice ??
                    ""
                  }
                  onChange={(e) => {
                    const raw = e.target.value.trim();
                    const parsed = raw ? Number(raw) : null;
                    onPatchDraft({
                      ...op,
                      trade_update_data: {
                        ...op.trade_update_data!,
                        invalidation_underlying_price:
                          parsed !== null && Number.isFinite(parsed) && parsed > 0 ? parsed : null,
                      },
                    });
                  }}
                  placeholder="Ej. 138.00"
                  className="input-field min-h-10 !py-2 text-xs tabular-nums"
                />
              </label>
            </div>
          )}

          {op.trade_update_data.sub_action === "CLOSE" && (
            <div className="grid grid-cols-1 gap-2 rounded-xl border border-line bg-surface-soft/55 p-2.5 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="text-xs font-semibold uppercase tracking-wider text-primary-bright">
                  Precio salida opción ($)
                </span>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0"
                  value={op.trade_update_data.exit_price ?? ""}
                  onChange={(e) => {
                    const raw = e.target.value.trim();
                    const parsed = raw ? Number(raw) : null;
                    onPatchDraft({
                      ...op,
                      trade_update_data: {
                        ...op.trade_update_data!,
                        exit_price:
                          parsed !== null && Number.isFinite(parsed) && parsed >= 0 ? parsed : null,
                      },
                    });
                  }}
                  placeholder="Ej. 6.40"
                  className="input-field min-h-10 !py-2 text-xs tabular-nums"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-semibold uppercase tracking-wider text-subtle">
                  O PnL realizado (USD)
                </span>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  value={op.trade_update_data.realized_pnl_usd ?? ""}
                  onChange={(e) => {
                    const raw = e.target.value.trim();
                    const parsed = raw ? Number(raw) : null;
                    onPatchDraft({
                      ...op,
                      trade_update_data: {
                        ...op.trade_update_data!,
                        realized_pnl_usd: parsed !== null && Number.isFinite(parsed) ? parsed : null,
                      },
                    });
                  }}
                  placeholder="Ej. 240 o -120"
                  className="input-field min-h-10 !py-2 text-xs tabular-nums"
                />
              </label>
            </div>
          )}

          {op.trade_update_data.sub_action === "UPDATE_PLANNED" && (
            <div className="grid grid-cols-1 gap-2 rounded-xl border border-line bg-surface-soft/55 p-2.5 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="text-xs font-semibold uppercase tracking-wider text-primary-bright">
                  Nuevo stop técnico ($)
                </span>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0.01"
                  value={op.trade_update_data.invalidation_underlying_price ?? ""}
                  onChange={(e) => {
                    const raw = e.target.value.trim();
                    const parsed = raw ? Number(raw) : null;
                    onPatchDraft({
                      ...op,
                      trade_update_data: {
                        ...op.trade_update_data!,
                        invalidation_underlying_price:
                          parsed !== null && Number.isFinite(parsed) && parsed > 0 ? parsed : null,
                      },
                    });
                  }}
                  placeholder="Ej. 240.00"
                  className="input-field min-h-10 !py-2 text-xs tabular-nums"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-semibold uppercase tracking-wider text-subtle">
                  Nota / tesis
                </span>
                <input
                  type="text"
                  value={op.trade_update_data.thesis_notes ?? ""}
                  onChange={(e) =>
                    onPatchDraft({
                      ...op,
                      trade_update_data: {
                        ...op.trade_update_data!,
                        thesis_notes: e.target.value || null,
                      },
                    })
                  }
                  placeholder="Opcional"
                  className="input-field min-h-10 !py-2 text-xs"
                />
              </label>
            </div>
          )}
        </>
      )}

      {/* Quick Disambiguation Chips when multiple trades/books/events/partners match */}
      {draft.ambiguousCandidates.length > 0 && (
        <div className="space-y-1.5 rounded-xl border border-warning-line bg-surface-soft/55 p-2.5">
          <span className="text-xs font-semibold uppercase tracking-wider text-subtle block">
            Elige una opción
          </span>
          <div className="flex flex-wrap gap-1.5">
            {draft.ambiguousCandidates.map((cand) => (
              <button
                key={cand}
                type="button"
                onClick={() => {
                  if (op.operation_type === "TRADE_HEALTH_CHECK" && op.trade_health_data) {
                    onPatchDraft({
                      ...op,
                      trade_health_data: { ...op.trade_health_data, trade_ref: cand },
                    });
                  } else if (op.operation_type === "TRADE_UPDATE" && op.trade_update_data) {
                    onPatchDraft({
                      ...op,
                      trade_update_data: { ...op.trade_update_data, trade_ref: cand },
                    });
                  } else if (op.operation_type === "TRADE_REMINDER" && op.trade_reminder_data) {
                    const isAlert = op.trade_reminder_data.sub_action !== "CREATE";
                    onPatchDraft({
                      ...op,
                      trade_reminder_data: isAlert
                        ? { ...op.trade_reminder_data, alert_ref: cand }
                        : { ...op.trade_reminder_data, trade_ref: cand },
                    });
                  } else if (op.operation_type === "ROUTINE_LOG" && op.routine_data) {
                    onPatchDraft({
                      ...op,
                      routine_data: { ...op.routine_data, item_ref: cand },
                    });
                  } else if (op.operation_type === "BOOK_NOTE" && op.book_note_data) {
                    onPatchDraft({
                      ...op,
                      book_note_data: { ...op.book_note_data, book_ref: cand },
                    });
                  } else if (op.operation_type === "CALENDAR_EVENT" && op.calendar_event_data) {
                    onPatchDraft({
                      ...op,
                      calendar_event_data: {
                        ...op.calendar_event_data,
                        event_ref: cand.split(" (")[0] ?? cand,
                      },
                    });
                  } else if (op.operation_type === "PARTNER_ACTION" && op.partner_action_data) {
                    onPatchDraft({
                      ...op,
                      partner_action_data: { ...op.partner_action_data, partner_ref: cand },
                    });
                  } else if (op.operation_type === "FINANCE_TX" && op.finance_tx_data) {
                    const patchField =
                      cand === NO_ACCOUNT_CHIP_LABEL
                        ? { account_ref: null, skip_account_balance: true }
                        : draft.missingFields.includes("counterparty_account_ref")
                          ? { counterparty_account_ref: cand }
                          : draft.missingFields.includes("tx_ref")
                            ? { tx_ref: cand }
                            : { account_ref: cand, skip_account_balance: false };
                    onPatchDraft({
                      ...op,
                      finance_tx_data: { ...op.finance_tx_data, ...patchField },
                    });
                  } else if (op.operation_type === "FINANCE_ACCOUNT" && op.finance_account_data) {
                    const patchField = draft.missingFields.includes("from_account_ref")
                      ? { from_account_ref: cand }
                      : { account_ref: cand };
                    onPatchDraft({
                      ...op,
                      finance_account_data: { ...op.finance_account_data, ...patchField },
                    });
                  } else if (op.operation_type === "FINANCE_RECURRING" && op.finance_recurring_data) {
                    const patchField =
                      cand === NO_ACCOUNT_CHIP_LABEL
                        ? { account_ref: null, skip_account_balance: true }
                        : draft.missingFields.includes("account_ref")
                          ? { account_ref: cand, skip_account_balance: false }
                          : { recurring_ref: cand };
                    onPatchDraft({
                      ...op,
                      finance_recurring_data: { ...op.finance_recurring_data, ...patchField },
                    });
                  } else if (op.operation_type === "FINANCE_INVESTMENT" && op.finance_investment_data) {
                    const patchField =
                      cand === NO_ACCOUNT_CHIP_LABEL
                        ? { account_ref: null, skip_account_balance: true }
                        : draft.missingFields.includes("account_ref")
                          ? { account_ref: cand, skip_account_balance: false }
                          : { investment_ref: cand };
                    onPatchDraft({
                      ...op,
                      finance_investment_data: {
                        ...op.finance_investment_data,
                        ...patchField,
                      },
                    });
                  } else if (op.operation_type === "FINANCE_DEBT" && op.finance_debt_data) {
                    const patchField = draft.missingFields.includes("from_account_ref")
                      ? { from_account_ref: cand }
                      : { debt_ref: cand };
                    onPatchDraft({
                      ...op,
                      finance_debt_data: { ...op.finance_debt_data, ...patchField },
                    });
                  }
                }}
                className="min-h-9 rounded-full border border-primary/45 bg-primary/14 px-3 py-1 text-xs font-medium text-ink hover:bg-primary hover:text-on-primary transition"
              >
                {cand}
              </button>
            ))}
          </div>
        </div>
      )}

      {op.operation_type === "TRADE_HEALTH_CHECK" && op.trade_health_data && (
        <div className="grid grid-cols-1 gap-2 rounded-xl border border-line bg-surface-soft/55 p-2.5 sm:grid-cols-2">
          <label className="block space-y-1">
            <span className="text-xs font-semibold uppercase tracking-wider text-primary-bright">
              Precio actual opción ($) *
            </span>
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0"
              value={op.trade_health_data.current_option_price ?? ""}
              onChange={(e) => {
                const raw = e.target.value.trim();
                const parsed = raw ? Number(raw) : null;
                onPatchDraft({
                  ...op,
                  trade_health_data: {
                    ...op.trade_health_data!,
                    current_option_price:
                      parsed !== null && Number.isFinite(parsed) && parsed >= 0 ? parsed : null,
                  },
                });
              }}
              placeholder="Ej. 5.10"
              className="input-field min-h-10 !py-2 text-xs tabular-nums"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-semibold uppercase tracking-wider text-subtle">
              Precio acción (opcional)
            </span>
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0.01"
              value={op.trade_health_data.current_underlying_price ?? ""}
              onChange={(e) => {
                const raw = e.target.value.trim();
                const parsed = raw ? Number(raw) : null;
                onPatchDraft({
                  ...op,
                  trade_health_data: {
                    ...op.trade_health_data!,
                    current_underlying_price:
                      parsed !== null && Number.isFinite(parsed) && parsed > 0 ? parsed : null,
                  },
                });
              }}
              placeholder="Ej. 262.40"
              className="input-field min-h-10 !py-2 text-xs tabular-nums"
            />
          </label>
        </div>
      )}

      {/* Zero-Token Inline Quick-Edit Chips */}
      {op.operation_type === "ROUTINE_LOG" &&
        op.routine_data?.sub_action !== "ADD_CUSTOM_HABIT" && (
          <div className="flex flex-wrap items-center gap-1.5">
            {ROUTINE_STATUS_CHIPS.map((chip) => {
              const active = op.routine_data?.status === chip.value;
              return (
                <button
                  key={chip.value}
                  type="button"
                  onClick={() =>
                    onPatchDraft({
                      ...op,
                      routine_data: {
                        ...op.routine_data!,
                        status: chip.value,
                      },
                    })
                  }
                  className={`min-h-10 rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
                    active
                      ? "border-primary bg-primary text-on-primary"
                      : "border-line bg-surface-soft text-muted hover:text-ink"
                  }`}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>
        )}

      {op.operation_type === "TRADE_REMINDER" &&
        op.trade_reminder_data &&
        op.trade_reminder_data.sub_action !== "CANCEL" && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { label: "En 1h", hours: 1 },
                { label: "En 3h", hours: 3 },
                { label: "En 24h", hours: 24 },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => handleApplyReminderPreset(preset.hours)}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-line bg-surface-soft px-3.5 py-1.5 text-xs font-medium text-ink hover:border-primary transition"
                >
                  <Clock size={12} aria-hidden="true" />
                  {preset.label}
                </button>
              ))}
            </div>
            <input
              type="datetime-local"
              aria-label="Fecha y hora del recordatorio"
              value={isoToLocalDatetimeInput(op.trade_reminder_data.scheduled_for_iso)}
              onChange={(e) => {
                if (!e.target.value) return;
                const dt = new Date(e.target.value);
                if (Number.isNaN(dt.getTime())) return;
                onPatchDraft({
                  ...op,
                  trade_reminder_data: {
                    ...op.trade_reminder_data!,
                    scheduled_for_iso: dt.toISOString(),
                  },
                });
              }}
              className="input-field min-h-10 !py-2 text-xs font-mono tabular-nums"
            />
          </div>
        )}

      {/* 1-Tap Direct Hour Picker when user ALREADY gave the date (e.g. "lunes 22 de diciembre") */}
      {isCalendarMissingOnlyTime && op.calendar_event_data?.local_date && (
        <div className="space-y-2 rounded-xl border border-line bg-surface-soft/55 p-2.5">
          <p className="text-xs font-medium text-ink">
            Toca una hora para agendar al instante (o dímela por voz/chat):
          </p>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_HOUR_PRESETS.map((hhmm) => (
              <button
                key={hhmm}
                type="button"
                disabled={executing}
                onClick={() => {
                  const nextOp = buildLocalCalendarPatch(
                    op,
                    op.calendar_event_data!.local_date!,
                    hhmm,
                    false
                  );
                  if (onPatchAndConfirm) onPatchAndConfirm(nextOp);
                  else onPatchDraft(nextOp);
                }}
                className="inline-flex min-h-10 items-center gap-1 rounded-full border border-primary/45 bg-primary/14 px-3.5 py-1.5 text-xs font-mono font-semibold text-ink hover:bg-primary hover:text-on-primary transition"
              >
                <Clock size={12} aria-hidden="true" />
                {hhmm}
              </button>
            ))}
            <button
              type="button"
              disabled={executing}
              onClick={() => {
                const nextOp = buildLocalCalendarPatch(
                  op,
                  op.calendar_event_data!.local_date!,
                  null,
                  true
                );
                if (onPatchAndConfirm) onPatchAndConfirm(nextOp);
                else onPatchDraft(nextOp);
              }}
              className="min-h-10 rounded-full border border-line bg-surface-raised px-3.5 py-1.5 text-xs font-medium text-muted hover:text-ink hover:border-primary/50 transition"
            >
              Todo el día
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <input
              type="time"
              aria-label="Otra hora"
              value={customTime}
              onChange={(e) => setCustomTime(e.target.value)}
              className="input-field min-h-10 !py-2 !px-2.5 text-xs font-mono tabular-nums w-32"
            />
            <button
              type="button"
              disabled={executing || !customTime}
              onClick={() => {
                const nextOp = buildLocalCalendarPatch(
                  op,
                  op.calendar_event_data!.local_date!,
                  customTime,
                  false
                );
                if (onPatchAndConfirm) onPatchAndConfirm(nextOp);
                else onPatchDraft(nextOp);
              }}
              className="min-h-10 rounded-lg border border-primary/50 bg-primary px-3.5 py-1.5 text-xs font-semibold text-on-primary hover:opacity-95 transition"
            >
              Agendar a las {customTime}
            </button>
          </div>
        </div>
      )}

      {op.operation_type === "CALENDAR_EVENT" &&
        op.calendar_event_data &&
        !isCalendarMissingOnlyTime &&
        op.calendar_event_data.sub_action !== "CANCEL" &&
        op.calendar_event_data.sub_action !== "COMPLETE" && (
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => setShowCalendarDetails((v) => !v)}
              className="inline-flex min-h-10 items-center gap-1.5 text-xs font-medium text-primary-bright hover:underline"
            >
              {showCalendarDetails ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
              <span>{showCalendarDetails ? "Ocultar ajustes" : "Ajustar fecha, categoría o aviso"}</span>
            </button>
            {(showCalendarDetails || !draft.isReadyToConfirm) && (
          <div className="space-y-2.5 rounded-xl border border-line bg-surface-soft/50 p-2.5">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="text-xs font-semibold uppercase tracking-wider text-subtle">
                  Fecha y hora inicio
                </span>
                <input
                  type="datetime-local"
                  aria-label="Fecha y hora de inicio del evento"
                  value={isoToLocalDatetimeInput(op.calendar_event_data.starts_at_iso)}
                  onChange={(e) => {
                    if (!e.target.value) return;
                    const dt = new Date(e.target.value);
                    if (Number.isNaN(dt.getTime())) return;
                    const dur = op.calendar_event_data?.duration_minutes ?? 60;
                    onPatchDraft({
                      ...op,
                      date: e.target.value.slice(0, 10),
                      calendar_event_data: {
                        ...op.calendar_event_data!,
                        starts_at_iso: dt.toISOString(),
                        ends_at_iso: new Date(dt.getTime() + dur * 60_000).toISOString(),
                      },
                    });
                  }}
                  className="input-field min-h-10 !py-2 text-xs font-mono tabular-nums"
                />
              </label>
              <div className="space-y-1">
                <span className="text-xs font-semibold uppercase tracking-wider text-subtle block">
                  Duración
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {[30, 60, 90, 120].map((mins) => {
                    const active = (op.calendar_event_data?.duration_minutes ?? 60) === mins;
                    return (
                      <button
                        key={mins}
                        type="button"
                        onClick={() => {
                          const startMs = op.calendar_event_data?.starts_at_iso
                            ? Date.parse(op.calendar_event_data.starts_at_iso)
                            : Number.NaN;
                          onPatchDraft({
                            ...op,
                            calendar_event_data: {
                              ...op.calendar_event_data!,
                              duration_minutes: mins,
                              ends_at_iso: !Number.isNaN(startMs)
                                ? new Date(startMs + mins * 60_000).toISOString()
                                : op.calendar_event_data!.ends_at_iso,
                            },
                          });
                        }}
                        className={`min-h-10 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                          active
                            ? "border-primary bg-primary text-on-primary"
                            : "border-line bg-surface-raised text-muted hover:text-ink"
                        }`}
                      >
                        {mins >= 60 && mins % 60 === 0 ? `${mins / 60}h` : `${mins}m`}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
            <div className="space-y-1">
              <span className="text-xs font-semibold uppercase tracking-wider text-subtle block">
                Categoría
              </span>
              <div className="flex flex-wrap gap-1.5">
                {CALENDAR_CATEGORIES.map((cat) => {
                  const active = (op.calendar_event_data?.category ?? "empresa") === cat;
                  const meta = CALENDAR_CATEGORY_META[cat];
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() =>
                        onPatchDraft({
                          ...op,
                          calendar_event_data: {
                            ...op.calendar_event_data!,
                            category: cat as CalendarAgentCategory,
                          },
                        })
                      }
                      className={`inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                        active
                          ? "border-primary bg-primary text-on-primary"
                          : "border-line bg-surface-raised text-muted hover:text-ink"
                      }`}
                    >
                      <span
                        className="h-2 w-2 rounded-full shrink-0"
                        style={{ backgroundColor: active ? "var(--on-primary)" : meta.dotColor }}
                      />
                      {meta.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="space-y-1">
              <span className="text-xs font-semibold uppercase tracking-wider text-subtle block">
                Recordatorio push
              </span>
              <div className="flex flex-wrap gap-1.5">
                {CALENDAR_REMINDER_PRESETS.filter((p) => p.value !== 0).map((preset) => {
                  const current = op.calendar_event_data?.reminder_disabled
                    ? null
                    : op.calendar_event_data?.reminder_minutes_before !== null &&
                        op.calendar_event_data?.reminder_minutes_before !== undefined
                      ? op.calendar_event_data.reminder_minutes_before
                      : op.calendar_event_data?.all_day
                        ? null
                        : 15;
                  const active = current === preset.value;
                  return (
                    <button
                      key={String(preset.value)}
                      type="button"
                      onClick={() =>
                        onPatchDraft({
                          ...op,
                          calendar_event_data: {
                            ...op.calendar_event_data!,
                            reminder_minutes_before: preset.value,
                            reminder_disabled: preset.value === null,
                          },
                        })
                      }
                      className={`min-h-10 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                        active
                          ? "border-primary bg-primary text-on-primary"
                          : "border-line bg-surface-raised text-muted hover:text-ink"
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
            )}
          </div>
        )}

      {op.operation_type === "EXERCISE_LOG" && op.exercise_data && op.exercise_data.sub_action === "LOG_BODY_METRIC" && (
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="number"
            step="0.1"
            min="25"
            max="660"
            aria-label="Peso corporal"
            value={op.exercise_data.weight_value ?? ""}
            onChange={(e) => {
              const raw = e.target.value.trim();
              const parsed = raw ? Number(raw) : null;
              onPatchDraft({
                ...op,
                exercise_data: {
                  ...op.exercise_data!,
                  weight_value: parsed !== null && Number.isFinite(parsed) && parsed > 0 ? parsed : null,
                },
              });
            }}
            placeholder="Peso"
            className="input-field min-h-10 w-28 !py-1.5 !px-2.5 text-xs font-mono tabular-nums"
          />
          {(["lb", "kg"] as const).map((u) => (
            <button
              key={u}
              type="button"
              onClick={() =>
                onPatchDraft({
                  ...op,
                  exercise_data: { ...op.exercise_data!, weight_unit: u },
                })
              }
              className={`min-h-10 rounded-full border px-3.5 py-1.5 text-xs font-mono font-medium transition ${
                (op.exercise_data?.weight_unit ?? "lb") === u
                  ? "border-primary bg-primary text-on-primary"
                  : "border-line bg-surface-soft text-muted hover:text-ink"
              }`}
            >
              {u}
            </button>
          ))}
        </div>
      )}

      {op.operation_type === "EXERCISE_LOG" && op.exercise_data && op.exercise_data.sub_action === "SET_RACE_GOAL" && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          <input
            type="text"
            aria-label="Nombre de competencia"
            value={op.exercise_data.race_title ?? ""}
            onChange={(e) =>
              onPatchDraft({
                ...op,
                exercise_data: { ...op.exercise_data!, race_title: e.target.value || null },
              })
            }
            placeholder="Nombre carrera"
            className="input-field min-h-10 col-span-2 sm:col-span-3 !py-1.5 !px-2.5 text-xs"
          />
          <input
            type="date"
            aria-label="Fecha competencia"
            value={op.exercise_data.race_date ?? op.date ?? ""}
            onChange={(e) =>
              onPatchDraft({
                ...op,
                exercise_data: { ...op.exercise_data!, race_date: e.target.value || null },
              })
            }
            className="input-field min-h-10 !py-1.5 !px-2 text-xs font-mono"
          />
          <input
            type="number"
            min="0"
            aria-label="Distancia km"
            value={op.exercise_data.distance_km ?? ""}
            onChange={(e) => {
              const v = e.target.value.trim();
              onPatchDraft({
                ...op,
                exercise_data: { ...op.exercise_data!, distance_km: v ? Number(v) : null },
              });
            }}
            placeholder="km"
            className="input-field min-h-10 !py-1.5 !px-2.5 text-xs font-mono"
          />
          <input
            type="number"
            min="0"
            aria-label="Desnivel m"
            value={op.exercise_data.elevation_m ?? ""}
            onChange={(e) => {
              const v = e.target.value.trim();
              onPatchDraft({
                ...op,
                exercise_data: { ...op.exercise_data!, elevation_m: v ? Number(v) : null },
              });
            }}
            placeholder="+m desnivel"
            className="input-field min-h-10 !py-1.5 !px-2.5 text-xs font-mono"
          />
        </div>
      )}

      {op.operation_type === "EXERCISE_LOG" &&
        op.exercise_data &&
        (op.exercise_data.sub_action ?? "LOG_SESSION") === "LOG_SESSION" && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {[15, 30, 45, 60].map((mins) => (
              <button
                key={mins}
                type="button"
                onClick={() =>
                  onPatchDraft({
                    ...op,
                    exercise_data: { ...op.exercise_data!, minutes: mins },
                  })
                }
                className={`min-h-10 rounded-full border px-3.5 py-1.5 text-xs font-mono font-medium tabular-nums transition ${
                  op.exercise_data?.minutes === mins
                    ? "border-primary bg-primary text-on-primary"
                    : "border-line bg-surface-soft text-muted hover:text-ink"
                }`}
              >
                {mins}m
              </button>
            ))}
            <input
              type="number"
              inputMode="numeric"
              min="1"
              max="600"
              aria-label="Minutos personalizados"
              value={op.exercise_data.minutes ?? ""}
              onChange={(e) => {
                const raw = e.target.value.trim();
                const parsed = raw ? Math.round(Number(raw)) : null;
                onPatchDraft({
                  ...op,
                  exercise_data: {
                    ...op.exercise_data!,
                    minutes:
                      parsed !== null && Number.isFinite(parsed) && parsed > 0 && parsed <= 600
                        ? parsed
                        : null,
                  },
                });
              }}
              placeholder="Otro (min)"
              className="input-field min-h-10 w-24 !py-1.5 !px-2.5 text-xs font-mono tabular-nums"
            />
            <button
              type="button"
              onClick={() =>
                onPatchDraft({
                  ...op,
                  exercise_data: {
                    ...op.exercise_data!,
                    discipline: "calisthenics",
                    circuit_done: true,
                    walk_only: false,
                  },
                })
              }
              className={`min-h-10 rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
                op.exercise_data.discipline === "calisthenics" ||
                (!op.exercise_data.discipline && op.exercise_data.circuit_done)
                  ? "border-primary bg-primary text-on-primary"
                  : "border-line bg-surface-soft text-muted hover:text-ink"
              }`}
            >
              Calistenia
            </button>
            <button
              type="button"
              onClick={() =>
                onPatchDraft({
                  ...op,
                  exercise_data: {
                    ...op.exercise_data!,
                    discipline: "mtb",
                    circuit_done: false,
                    walk_only: false,
                  },
                })
              }
              className={`min-h-10 rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
                op.exercise_data.discipline === "mtb"
                  ? "border-primary bg-primary text-on-primary"
                  : "border-line bg-surface-soft text-muted hover:text-ink"
              }`}
            >
              MTB
            </button>
            <button
              type="button"
              onClick={() =>
                onPatchDraft({
                  ...op,
                  exercise_data: {
                    ...op.exercise_data!,
                    discipline: "walk",
                    walk_only: true,
                    circuit_done: false,
                  },
                })
              }
              className={`min-h-10 rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
                op.exercise_data.discipline === "walk" || op.exercise_data.walk_only
                  ? "border-primary bg-primary text-on-primary"
                  : "border-line bg-surface-soft text-muted hover:text-ink"
              }`}
            >
              Caminata
            </button>
          </div>

          {op.exercise_data.discipline === "mtb" && (
            <div className="grid grid-cols-3 gap-1.5">
              <input
                type="number"
                step="0.01"
                min="0"
                aria-label="Distancia km"
                value={op.exercise_data.distance_km ?? ""}
                onChange={(e) => {
                  const raw = e.target.value.trim();
                  onPatchDraft({
                    ...op,
                    exercise_data: {
                      ...op.exercise_data!,
                      distance_km: raw ? Number(raw) : null,
                    },
                  });
                }}
                placeholder="km"
                className="input-field min-h-9 !py-1 !px-2 text-xs font-mono tabular-nums"
              />
              <input
                type="number"
                step="1"
                min="0"
                aria-label="Desnivel positivo m"
                value={op.exercise_data.elevation_m ?? ""}
                onChange={(e) => {
                  const raw = e.target.value.trim();
                  onPatchDraft({
                    ...op,
                    exercise_data: {
                      ...op.exercise_data!,
                      elevation_m: raw ? Math.round(Number(raw)) : null,
                    },
                  });
                }}
                placeholder="+m"
                className="input-field min-h-9 !py-1 !px-2 text-xs font-mono tabular-nums"
              />
              <input
                type="number"
                step="1"
                min="30"
                max="240"
                aria-label="FC media ppm"
                value={op.exercise_data.avg_hr_bpm ?? ""}
                onChange={(e) => {
                  const raw = e.target.value.trim();
                  onPatchDraft({
                    ...op,
                    exercise_data: {
                      ...op.exercise_data!,
                      avg_hr_bpm: raw ? Math.round(Number(raw)) : null,
                    },
                  });
                }}
                placeholder="ppm"
                className="input-field min-h-9 !py-1 !px-2 text-xs font-mono tabular-nums"
              />
            </div>
          )}

          <div className="space-y-1">
            <span className="text-xs font-semibold uppercase tracking-wider text-subtle block">
              Esfuerzo (RPE 1–10)
            </span>
            <div className="flex flex-wrap items-center gap-1">
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((lvl) => {
                const active = (op.exercise_data?.rpe ?? 6) === lvl;
                return (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() =>
                      onPatchDraft({
                        ...op,
                        exercise_data: { ...op.exercise_data!, rpe: lvl },
                      })
                    }
                    className={`min-h-9 min-w-9 rounded-lg border text-xs font-mono font-semibold tabular-nums transition ${
                      active
                        ? "border-primary bg-primary text-on-primary"
                        : "border-line bg-surface-soft text-muted hover:text-ink"
                    }`}
                  >
                    {lvl}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {op.operation_type === "WORK_SESSION" && op.work_session_data && (
        <div className="space-y-2">
          {op.work_session_data.sub_action !== "SET_WEEKLY_GOAL" && (
            <div className="flex flex-wrap items-center gap-1.5">
              {[25, 45, 60, 90, 120].map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() =>
                    onPatchDraft({
                      ...op,
                      work_session_data: { ...op.work_session_data!, minutes: mins },
                    })
                  }
                  className={`min-h-10 rounded-full border px-3.5 py-1.5 text-xs font-mono font-medium tabular-nums transition ${
                    op.work_session_data?.minutes === mins
                      ? "border-primary bg-primary text-on-primary"
                      : "border-line bg-surface-soft text-muted hover:text-ink"
                  }`}
                >
                  {mins}m
                </button>
              ))}
            </div>
          )}
          {(showWorkDeliverable || draft.missingFields.includes("deliverable")) && (
            <label className="block space-y-1">
              <span className="text-xs font-semibold uppercase tracking-wider text-primary-bright">
                Entregable *
              </span>
              <input
                type="text"
                value={op.work_session_data.deliverable ?? ""}
                onChange={(e) =>
                  onPatchDraft({
                    ...op,
                    work_session_data: {
                      ...op.work_session_data!,
                      deliverable: e.target.value || null,
                    },
                  })
                }
                placeholder="¿Qué avanzaste o entregas?"
                className="input-field min-h-10 !py-2 text-xs"
              />
            </label>
          )}
        </div>
      )}

      {op.operation_type === "PANIC_LOG" && op.panic_log_data && (
        <div className="space-y-1.5">
          <span className="text-xs font-semibold uppercase tracking-wider text-subtle">
            Intensidad inicial (1–10)
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((lvl) => {
              const active = op.panic_log_data?.intensity_before === lvl;
              return (
                <button
                  key={lvl}
                  type="button"
                  onClick={() =>
                    onPatchDraft({
                      ...op,
                      panic_log_data: {
                        ...op.panic_log_data!,
                        intensity_before: lvl,
                      },
                    })
                  }
                  className={`min-h-10 min-w-10 rounded-lg border text-xs font-mono font-semibold tabular-nums transition ${
                    active
                      ? lvl >= 7
                        ? "border-danger-solid bg-danger-solid text-on-solid"
                        : "border-primary bg-primary text-on-primary"
                      : "border-line bg-surface-soft text-muted hover:text-ink"
                  }`}
                >
                  {lvl}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Inline quick-edit inputs for Finance drafts missing fields */}
      {op.operation_type === "FINANCE_TX" && op.finance_tx_data && (
        <div className="grid grid-cols-1 gap-2 rounded-xl border border-line bg-surface-soft/55 p-2.5 sm:grid-cols-2">
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-1">
              <span className="text-xs font-semibold uppercase tracking-wider text-primary-bright">
                Monto ({op.finance_tx_data.currency || "GTQ"}) *
              </span>
              <div className="inline-flex rounded-lg border border-line bg-surface-raised p-0.5 text-[10px] font-semibold">
                {(["GTQ", "USD"] as const).map((cur) => {
                  const active = (op.finance_tx_data?.currency || "GTQ") === cur;
                  return (
                    <button
                      key={cur}
                      type="button"
                      onClick={() =>
                        onPatchDraft({
                          ...op,
                          finance_tx_data: { ...op.finance_tx_data!, currency: cur },
                        })
                      }
                      className={`min-h-11 sm:min-h-8 min-w-11 sm:min-w-8 rounded-md px-2 py-1 transition cursor-pointer ${
                        active ? "bg-primary text-on-primary" : "text-muted hover:text-ink"
                      }`}
                    >
                      {cur === "GTQ" ? "Q" : "$"}
                    </button>
                  );
                })}
              </div>
            </div>
            <input
              type="number"
              aria-label={`Monto en ${op.finance_tx_data.currency || "GTQ"}`}
              inputMode="decimal"
              step="0.01"
              min="0.01"
              value={op.finance_tx_data.amount ?? ""}
              onChange={(e) => {
                const raw = e.target.value.trim();
                const parsed = raw ? Number(raw) : null;
                onPatchDraft({
                  ...op,
                  finance_tx_data: {
                    ...op.finance_tx_data!,
                    amount: parsed !== null && Number.isFinite(parsed) && parsed > 0 ? parsed : null,
                  },
                });
              }}
              placeholder="Ej. 85.00"
              className="input-field min-h-11 sm:min-h-10 !py-2 text-base sm:text-sm tabular-nums"
            />
          </div>
          <label className="block space-y-1">
            <span className="text-xs font-semibold uppercase tracking-wider text-subtle">
              Concepto / Comercio
            </span>
            <input
              type="text"
              value={op.finance_tx_data.merchant ?? ""}
              onChange={(e) =>
                onPatchDraft({
                  ...op,
                  finance_tx_data: {
                    ...op.finance_tx_data!,
                    merchant: e.target.value || null,
                  },
                })
              }
              placeholder="Ej. Almuerzo, Cliente X"
              className="input-field min-h-11 sm:min-h-10 !py-2 text-base sm:text-sm"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-semibold uppercase tracking-wider text-subtle">
              Categoría
            </span>
            <div className="relative">
              <select
                value={op.finance_tx_data.category_slug ?? ""}
                onChange={(e) =>
                  onPatchDraft({
                    ...op,
                    finance_tx_data: {
                      ...op.finance_tx_data!,
                      category_slug: e.target.value || null,
                    },
                  })
                }
                className="input-field appearance-none min-h-11 sm:min-h-10 !py-2 !pr-9 text-base sm:text-sm"
              >
                <option value="">Automática</option>
                {DEFAULT_FINANCE_CATEGORIES.filter((c) => {
                  const t = op.finance_tx_data?.tx_type ?? "expense";
                  if (t === "income" || t === "investment_yield") return c.kind === "income";
                  if (t === "expense" || t === "debt_payment") return c.kind === "expense";
                  return c.kind === "investment";
                }).map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {c.name}
                  </option>
                ))}
              </select>
              <ChevronDown
                size={15}
                aria-hidden="true"
                className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted"
              />
            </div>
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-semibold uppercase tracking-wider text-subtle">
              Fecha
            </span>
            <input
              type="date"
              value={op.date ?? ""}
              onChange={(e) =>
                onPatchDraft({
                  ...op,
                  date: e.target.value || "",
                })
              }
              className="input-field min-h-11 sm:min-h-10 !py-2 text-base sm:text-sm tabular-nums"
            />
          </label>
        </div>
      )}

      {op.operation_type === "FINANCE_ACCOUNT" &&
        op.finance_account_data &&
        (op.finance_account_data.sub_action === "CREATE" ||
          !op.finance_account_data.sub_action) && (() => {
          const accData = op.finance_account_data!;
          const isCard =
            accData.account_type === "credit_card" ||
            Boolean(
              accData.last4 ||
                accData.cut_off_day ||
                accData.payment_due_day ||
                accData.credit_limit
            );
          const effectiveCur = accData.currency || "GTQ";
          const nextMissing = (fieldToDrop: string) =>
            (op.missing_fields ?? []).filter((f) => f !== fieldToDrop);

          return (
            <div className="grid grid-cols-1 gap-2 rounded-xl border border-line bg-surface-soft/55 p-2.5 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-muted">
                  {isCard ? "Banco / nombre de tarjeta *" : "Nombre de cuenta *"}
                </span>
                <input
                  type="text"
                  value={accData.name ?? accData.institution ?? ""}
                  onChange={(e) => {
                    const val = e.target.value || null;
                    onPatchDraft({
                      ...op,
                      missing_fields: val ? nextMissing("name") : op.missing_fields,
                      finance_account_data: {
                        ...accData,
                        name: val,
                      },
                    });
                  }}
                  placeholder={isCard ? "Ej. Visa BI, BAC Credomatic" : "Ej. Banrural Ahorros, Efectivo"}
                  className="input-field min-h-11 sm:min-h-9 !py-1.5 text-xs"
                />
              </label>

              {isCard && (
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-muted">
                    Últimos 4 dígitos
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    value={accData.last4 ?? ""}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, "").slice(0, 4);
                      onPatchDraft({
                        ...op,
                        missing_fields:
                          digits.length === 4 ? nextMissing("last4") : op.missing_fields,
                        finance_account_data: {
                          ...accData,
                          last4: digits || null,
                        },
                      });
                    }}
                    placeholder="Ej. 4532"
                    className="input-field min-h-11 sm:min-h-9 !py-1.5 text-xs font-mono tabular-nums"
                  />
                </label>
              )}

              <div className="space-y-1">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-medium text-muted">
                    {isCard ? `Deuda actual (${effectiveCur}) *` : `Saldo actual (${effectiveCur})`}
                  </span>
                  <div className="inline-flex rounded-lg border border-line bg-surface-raised p-0.5 text-[10px] font-semibold">
                    {(["GTQ", "USD"] as const).map((cur) => {
                      const active = effectiveCur === cur;
                      return (
                        <button
                          key={cur}
                          type="button"
                          aria-pressed={active}
                          onClick={() =>
                            onPatchDraft({
                              ...op,
                              finance_account_data: { ...accData, currency: cur },
                            })
                          }
                          className={`min-h-11 sm:min-h-8 min-w-11 sm:min-w-8 rounded-md px-2 py-1 transition cursor-pointer ${
                            active
                              ? "bg-primary text-on-primary"
                              : "text-muted hover:text-ink"
                          }`}
                        >
                          {cur === "GTQ" ? "Q" : "$"}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <input
                  type="number"
                  aria-label={isCard ? `Deuda actual en ${effectiveCur}` : `Saldo actual en ${effectiveCur}`}
                  inputMode="decimal"
                  step="0.01"
                  min="0"
                  value={accData.current_balance ?? ""}
                  onChange={(e) => {
                    const raw = e.target.value.trim();
                    const parsed = raw !== "" ? Number(raw) : null;
                    const valid = parsed !== null && Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
                    onPatchDraft({
                      ...op,
                      missing_fields:
                        valid !== null ? nextMissing("current_balance") : op.missing_fields,
                      finance_account_data: {
                        ...accData,
                        current_balance: valid,
                      },
                    });
                  }}
                  placeholder={isCard ? "Ej. 3200.00" : "Ej. 4500.00"}
                  className="input-field min-h-11 sm:min-h-9 !py-1.5 text-xs font-bold tabular-nums"
                />
              </div>

              {isCard && (
                <div className="grid grid-cols-2 gap-2">
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-muted">Día corte</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={31}
                      value={accData.cut_off_day ?? ""}
                      onChange={(e) => {
                        const n = Number(e.target.value);
                        onPatchDraft({
                          ...op,
                          finance_account_data: {
                            ...accData,
                            cut_off_day:
                              e.target.value.trim() && Number.isInteger(n) && n >= 1 && n <= 31
                                ? n
                                : null,
                          },
                        });
                      }}
                      placeholder="1–31"
                      className="input-field min-h-11 sm:min-h-9 !py-1.5 text-xs tabular-nums"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-muted">Día pago</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={31}
                      value={accData.payment_due_day ?? ""}
                      onChange={(e) => {
                        const n = Number(e.target.value);
                        onPatchDraft({
                          ...op,
                          finance_account_data: {
                            ...accData,
                            payment_due_day:
                              e.target.value.trim() && Number.isInteger(n) && n >= 1 && n <= 31
                                ? n
                                : null,
                          },
                        });
                      }}
                      placeholder="1–31"
                      className="input-field min-h-11 sm:min-h-9 !py-1.5 text-xs tabular-nums"
                    />
                  </label>
                </div>
              )}
            </div>
          );
        })()}

      {op.operation_type === "FINANCE_ACCOUNT" &&
        op.finance_account_data &&
        op.finance_account_data.sub_action === "RECONCILE_BALANCE" && (
          <div className="grid grid-cols-1 gap-2 rounded-xl border border-line bg-surface-soft/55 p-2.5 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-xs font-semibold uppercase tracking-wider text-primary-bright">
                Saldo real contado ({op.finance_account_data.currency || "GTQ"}) *
              </span>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                value={op.finance_account_data.current_balance ?? ""}
                onChange={(e) => {
                  const raw = e.target.value.trim();
                  const parsed = raw !== "" ? Number(raw) : null;
                  onPatchDraft({
                    ...op,
                    finance_account_data: {
                      ...op.finance_account_data!,
                      current_balance:
                        parsed !== null && Number.isFinite(parsed) ? parsed : null,
                    },
                  });
                }}
                placeholder="Ej. 140.00"
                className="input-field min-h-10 !py-2 text-xs font-bold tabular-nums"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold uppercase tracking-wider text-subtle">
                Nota de ajuste (opcional)
              </span>
              <input
                type="text"
                value={op.finance_account_data.notes ?? ""}
                onChange={(e) =>
                  onPatchDraft({
                    ...op,
                    finance_account_data: {
                      ...op.finance_account_data!,
                      notes: e.target.value || null,
                    },
                  })
                }
                placeholder="Ej. Gastos menores sin anotar"
                className="input-field min-h-10 !py-2 text-xs"
              />
            </label>
          </div>
        )}

      {op.operation_type === "FINANCE_ACCOUNT" &&
        op.finance_account_data &&
        op.finance_account_data.sub_action === "MARK_CARD_PAID" && (() => {
          const accData = op.finance_account_data!;
          const card = draft.resolvedFinanceAccount;
          const breakdown = draft.cardPaymentBreakdown;
          const discrepancy = draft.cardPaymentDiscrepancy;
          const showAuditVerdict = Boolean(
            discrepancy &&
              ((breakdown?.primaryPaid ?? 0) > 0 ||
                (breakdown?.secondaryPaid ?? 0) > 0)
          );
          const primaryCur =
            card?.currency || accData.currency || draft.financeBaseCurrency || "GTQ";
          const secondaryCur = card?.secondaryCurrency || null;
          const isBimonetary = Boolean(secondaryCur);
          const effectiveCur = accData.currency || primaryCur;
          const activeTier = accData.payment_tier ?? breakdown?.tier ?? "full";
          const liquidAccounts = draft.financeLiquidAccounts ?? [];
          const selectedFromName =
            draft.resolvedFinanceCounterpartyAccount?.name ??
            accData.from_account_ref ??
            "";
          const showFxEditor = Boolean(
            isBimonetary &&
              secondaryCur &&
              (breakdown?.secondaryPaid ?? accData.secondary_paid_amount ?? 0) > 0 &&
              (breakdown?.needsCrossCurrencyFx ?? true)
          );
          const fxDisplayValue =
            accData.fx_rate ??
            breakdown?.effectiveFxRate ??
            draft.financeFxRates?.[secondaryCur ?? "USD"] ??
            7.75;
          const currentSecPaid =
            accData.secondary_paid_amount ??
            (accData.paid_amount === null ? breakdown?.secondaryPaid ?? null : null);

          const handleSelectTier = (nextTier: "full" | "minimum" | "custom") => {
            if (!card || nextTier === "custom") {
              onPatchDraft({
                ...op,
                finance_account_data: {
                  ...accData,
                  payment_tier: nextTier,
                },
              });
              return;
            }
            const nextPrimary =
              nextTier === "minimum"
                ? card.minimumPayment && card.minimumPayment > 0
                  ? card.minimumPayment
                  : null
                : (card.statementBalance && card.statementBalance > 0
                    ? card.statementBalance
                    : card.currentBalance) || null;
            const nextSecondary = isBimonetary
              ? nextTier === "minimum"
                ? card.secondaryMinimumPayment && card.secondaryMinimumPayment > 0
                  ? card.secondaryMinimumPayment
                  : null
                : (card.secondaryStatementBalance && card.secondaryStatementBalance > 0
                    ? card.secondaryStatementBalance
                    : card.secondaryBalance ?? 0) || null
              : null;
            const activeFx = accData.fx_rate ?? null;
            onPatchDraft({
              ...op,
              finance_account_data: {
                ...accData,
                currency: primaryCur,
                payment_tier: nextTier,
                paid_amount: nextPrimary,
                secondary_paid_amount: nextSecondary,
                secondary_source_amount:
                  activeFx && nextSecondary
                    ? Math.round(nextSecondary * activeFx * 100) / 100
                    : null,
              },
            });
          };

          return (
            <div className="space-y-2.5 rounded-xl border border-line bg-surface-soft/55 p-2.5">
              {/* Live Match / Partial / Arqueo Verdict Banner */}
              {showAuditVerdict && discrepancy && (
                <div
                  role="status"
                  className={`rounded-lg border px-2.5 py-2 text-xs flex items-start gap-2 ${
                    discrepancy.auditStatus === "matched"
                      ? "border-success-line bg-success-soft/60 text-success"
                      : "border-warning-line bg-warning-soft/60 text-warning"
                  }`}
                >
                  {discrepancy.auditStatus === "matched" ? (
                    <CheckCircle2
                      size={14}
                      className="mt-0.5 shrink-0"
                      aria-hidden="true"
                    />
                  ) : (
                    <AlertTriangle
                      size={14}
                      className="mt-0.5 shrink-0"
                      aria-hidden="true"
                    />
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="font-semibold leading-snug">
                      {discrepancy.auditTitle}
                    </p>
                    <p className="text-[11px] leading-relaxed text-ink/90">
                      {discrepancy.auditDetail}
                    </p>
                    {discrepancy.auditStatus === "partial_pocket" && card && (
                      <button
                        type="button"
                        disabled={executing}
                        onClick={() => {
                          const hasExistingPrimary =
                            typeof accData.paid_amount === "number" &&
                            accData.paid_amount > 0;
                          const hasExistingSecondary =
                            typeof accData.secondary_paid_amount === "number" &&
                            accData.secondary_paid_amount > 0;
                          const nextPrimary = hasExistingPrimary
                            ? accData.paid_amount
                            : card.minimumPayment && card.minimumPayment > 0
                              ? card.minimumPayment
                              : null;
                          const nextSecondary = isBimonetary
                            ? hasExistingSecondary
                              ? accData.secondary_paid_amount
                              : card.secondaryMinimumPayment &&
                                  card.secondaryMinimumPayment > 0
                                ? card.secondaryMinimumPayment
                                : null
                            : null;
                          const activeFx = accData.fx_rate ?? null;
                          onPatchDraft({
                            ...op,
                            finance_account_data: {
                              ...accData,
                              currency: primaryCur,
                              payment_tier: "minimum",
                              paid_amount: nextPrimary,
                              secondary_paid_amount: nextSecondary,
                              secondary_source_amount:
                                activeFx && nextSecondary
                                  ? Math.round(nextSecondary * activeFx * 100) / 100
                                  : hasExistingSecondary
                                    ? accData.secondary_source_amount ?? null
                                    : null,
                            },
                          });
                        }}
                        className="mt-1 inline-flex min-h-11 sm:min-h-8 items-center gap-1.5 rounded-lg border border-line-strong bg-surface-raised px-2.5 py-1 text-[11px] font-semibold text-ink hover:bg-hover transition cursor-pointer"
                      >
                        Completar ambos mínimos
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Payment tier pills (Contado | Mínimo | Abono) */}
              <div className="space-y-1">
                <span className="text-xs font-semibold uppercase tracking-wider text-subtle">
                  Tipo de pago
                </span>
                <div className="grid grid-cols-3 gap-1 rounded-lg border border-line bg-surface-raised p-0.5 text-[10px] font-semibold">
                  {(
                    [
                      { id: "full", label: "Contado" },
                      { id: "minimum", label: "Mínimo" },
                      { id: "custom", label: "Abono" },
                    ] as const
                  ).map((tier) => {
                    const active = activeTier === tier.id;
                    return (
                      <button
                        key={tier.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => handleSelectTier(tier.id)}
                        className={`min-h-11 sm:min-h-8 rounded-md px-1.5 transition cursor-pointer ${
                          active
                            ? "bg-primary text-on-primary"
                            : "text-muted hover:text-ink"
                        }`}
                      >
                        {tier.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Dual-currency inputs for bimonetary cards OR single-currency toggle */}
              {isBimonetary && secondaryCur ? (
                <div className="grid grid-cols-2 gap-2">
                  <label className="block space-y-1">
                    <span className="text-xs font-semibold uppercase tracking-wider text-primary-bright">
                      Monto pagado ({primaryCur})
                    </span>
                    <input
                      type="number"
                      aria-label={`Monto pagado de tarjeta en ${primaryCur}`}
                      inputMode="decimal"
                      step="0.01"
                      min="0"
                      value={accData.paid_amount ?? ""}
                      onChange={(e) => {
                        const raw = e.target.value.trim();
                        const parsed = raw !== "" ? Number(raw) : null;
                        onPatchDraft({
                          ...op,
                          finance_account_data: {
                            ...accData,
                            currency: primaryCur,
                            paid_amount:
                              parsed !== null && Number.isFinite(parsed) && parsed > 0
                                ? parsed
                                : null,
                          },
                        });
                      }}
                      placeholder="0.00"
                      className="input-field min-h-10 !py-2 text-xs font-bold tabular-nums"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs font-semibold uppercase tracking-wider text-primary-bright">
                      Monto pagado ({secondaryCur})
                    </span>
                    <input
                      type="number"
                      aria-label={`Monto pagado de tarjeta en ${secondaryCur}`}
                      inputMode="decimal"
                      step="0.01"
                      min="0"
                      value={accData.secondary_paid_amount ?? ""}
                      onChange={(e) => {
                        const raw = e.target.value.trim();
                        const parsed = raw !== "" ? Number(raw) : null;
                        const nextSec =
                          parsed !== null && Number.isFinite(parsed) && parsed > 0
                            ? parsed
                            : null;
                        const activeFx = accData.fx_rate ?? null;
                        onPatchDraft({
                          ...op,
                          finance_account_data: {
                            ...accData,
                            currency: primaryCur,
                            secondary_paid_amount: nextSec,
                            secondary_source_amount:
                              activeFx && nextSec
                                ? Math.round(nextSec * activeFx * 100) / 100
                                : null,
                          },
                        });
                      }}
                      placeholder="0.00"
                      className="input-field min-h-10 !py-2 text-xs font-bold tabular-nums"
                    />
                  </label>
                </div>
              ) : (
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-semibold uppercase tracking-wider text-primary-bright">
                      Monto pagado ({effectiveCur})
                    </span>
                    <div className="inline-flex rounded-lg border border-line bg-surface-raised p-0.5 text-[10px] font-semibold">
                      {(["GTQ", "USD"] as const).map((cur) => {
                        const active = effectiveCur === cur;
                        return (
                          <button
                            key={cur}
                            type="button"
                            aria-pressed={active}
                            onClick={() =>
                              onPatchDraft({
                                ...op,
                                finance_account_data: { ...accData, currency: cur },
                              })
                            }
                            className={`min-h-11 sm:min-h-8 min-w-11 sm:min-w-8 rounded-md px-2 py-1 transition cursor-pointer ${
                              active
                                ? "bg-primary text-on-primary"
                                : "text-muted hover:text-ink"
                            }`}
                          >
                            {cur === "GTQ" ? "Q" : "$"}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <input
                    type="number"
                    aria-label={`Monto pagado de tarjeta en ${effectiveCur}`}
                    inputMode="decimal"
                    step="0.01"
                    min="0.01"
                    value={accData.paid_amount ?? ""}
                    onChange={(e) => {
                      const raw = e.target.value.trim();
                      const parsed = raw !== "" ? Number(raw) : null;
                      onPatchDraft({
                        ...op,
                        finance_account_data: {
                          ...accData,
                          paid_amount:
                            parsed !== null && Number.isFinite(parsed) && parsed > 0
                              ? parsed
                              : null,
                        },
                      });
                    }}
                    placeholder="Monto del pago"
                    className="input-field min-h-10 !py-2 text-xs font-bold tabular-nums"
                  />
                </div>
              )}

              {/* Bank FX conversion confirmation row for cross-currency bimonetary payments */}
              {showFxEditor && secondaryCur && breakdown && (
                <div className="rounded-lg border border-line bg-surface-raised/85 p-2 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="flex items-center gap-2 text-xs">
                      <span className="font-semibold uppercase tracking-wider text-subtle text-[10px]">
                        Tipo de cambio (1 {secondaryCur} → {breakdown.sourceCurrency})
                      </span>
                      <input
                        type="number"
                        aria-label={`Tipo de cambio ${secondaryCur} a ${breakdown.sourceCurrency}`}
                        inputMode="decimal"
                        step="0.01"
                        min="0.01"
                        max="1000"
                        value={fxDisplayValue}
                        onChange={(e) => {
                          const raw = e.target.value.trim();
                          const parsed = raw !== "" ? Number(raw) : null;
                          const nextFx =
                            parsed !== null &&
                            Number.isFinite(parsed) &&
                            parsed > 0 &&
                            parsed <= 1000
                              ? parsed
                              : null;
                          onPatchDraft({
                            ...op,
                            finance_account_data: {
                              ...accData,
                              fx_rate: nextFx,
                              secondary_source_amount:
                                nextFx && currentSecPaid
                                  ? Math.round(currentSecPaid * nextFx * 100) / 100
                                  : null,
                            },
                          });
                        }}
                        className="input-field min-h-9 !py-1 !px-2 w-24 text-xs font-bold tabular-nums"
                      />
                    </label>
                    <span className="text-[11px] font-medium text-ink tabular-nums">
                      Total débito:{" "}
                      <strong>
                        {formatMoney(breakdown.totalDebitInSource, breakdown.sourceCurrency)}
                      </strong>
                    </span>
                  </div>
                  <p className="text-[10px] text-muted tabular-nums">
                    {breakdown.primaryPaid > 0
                      ? `${formatMoney(breakdown.primaryPaid, primaryCur)} + `
                      : ""}
                    {formatMoney(breakdown.secondaryPaid, secondaryCur)} ×{" "}
                    {breakdown.effectiveFxRate.toFixed(2)} ={" "}
                    {formatMoney(breakdown.secondaryDebitInSource, breakdown.sourceCurrency)}
                    {!breakdown.hasExplicitFx
                      ? " · Ajusta la tasa si tu banco cobró un tipo de cambio distinto (ej. 7.80)."
                      : ""}
                  </p>
                </div>
              )}

              {/* Inline source account selector */}
              {liquidAccounts.length > 0 && (
                <label className="block space-y-1">
                  <span className="text-xs font-semibold uppercase tracking-wider text-subtle">
                    Cuenta origen del pago
                  </span>
                  <select
                    aria-label="Cuenta origen del pago de tarjeta"
                    value={selectedFromName}
                    onChange={(e) =>
                      onPatchDraft({
                        ...op,
                        finance_account_data: {
                          ...accData,
                          from_account_ref: e.target.value || null,
                        },
                      })
                    }
                    className="input-field min-h-10 !py-2 text-xs"
                  >
                    <option value="">Selecciona cuenta…</option>
                    {liquidAccounts.map((acc) => (
                      <option key={acc.id} value={acc.name}>
                        {formatAccountDisplayName(acc)} · Saldo{" "}
                        {formatMoney(acc.currentBalance, acc.currency)}
                      </option>
                    ))}
                    <option value={NO_ACCOUNT_CHIP_LABEL}>{NO_ACCOUNT_CHIP_LABEL}</option>
                  </select>
                </label>
              )}
            </div>
          );
        })()}

      {op.operation_type === "FINANCE_ACCOUNT" &&
        op.finance_account_data &&
        op.finance_account_data.sub_action !== "RECONCILE_BALANCE" &&
        op.finance_account_data.sub_action !== "MARK_CARD_PAID" && (() => {
          const accData = op.finance_account_data!;
          const isUpdatingExisting =
            accData.sub_action === "UPDATE" || accData.sub_action === "SET_BALANCE";
          const effectiveType =
            accData.account_type ??
            draft.resolvedFinanceAccount?.accountType ??
            "checking";
          const isCard = effectiveType === "credit_card";
          const effectiveCur =
            accData.currency || draft.resolvedFinanceAccount?.currency || "GTQ";

          if (isUpdatingExisting) {
            return (
              <div className="grid grid-cols-1 gap-2 rounded-xl border border-line bg-surface-soft/55 p-2.5 sm:grid-cols-2">
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-semibold uppercase tracking-wider text-primary-bright">
                      Nuevo saldo ({effectiveCur})
                      {accData.sub_action === "SET_BALANCE" ? " *" : ""}
                    </span>
                    <div className="inline-flex rounded-lg border border-line bg-surface-raised p-0.5 text-[10px] font-semibold">
                      {(["GTQ", "USD"] as const).map((cur) => {
                        const active = effectiveCur === cur;
                        return (
                          <button
                            key={cur}
                            type="button"
                            onClick={() =>
                              onPatchDraft({
                                ...op,
                                finance_account_data: { ...accData, currency: cur },
                              })
                            }
                            className={`min-h-11 sm:min-h-8 min-w-11 sm:min-w-8 rounded-md px-2 py-1 transition cursor-pointer ${
                              active
                                ? "bg-primary text-on-primary"
                                : "text-muted hover:text-ink"
                            }`}
                          >
                            {cur === "GTQ" ? "Q" : "$"}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <input
                    type="number"
                    aria-label={`Nuevo saldo en ${effectiveCur}`}
                    inputMode="decimal"
                    step="0.01"
                    value={accData.current_balance ?? ""}
                    onChange={(e) => {
                      const raw = e.target.value.trim();
                      const parsed = raw !== "" ? Number(raw) : null;
                      onPatchDraft({
                        ...op,
                        finance_account_data: {
                          ...accData,
                          current_balance:
                            parsed !== null && Number.isFinite(parsed) ? parsed : null,
                        },
                      });
                    }}
                    placeholder="Ej. 77.15"
                    className="input-field min-h-10 !py-2 text-xs font-bold tabular-nums"
                  />
                </div>
                {isCard ? (
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold uppercase tracking-wider text-subtle">
                        Día corte
                      </span>
                      <input
                        type="number"
                        inputMode="numeric"
                        min="1"
                        max="31"
                        value={accData.cut_off_day ?? ""}
                        onChange={(e) => {
                          const n = e.target.value
                            ? Math.max(1, Math.min(31, Number(e.target.value)))
                            : null;
                          onPatchDraft({
                            ...op,
                            finance_account_data: {
                              ...accData,
                              cut_off_day: n,
                            },
                          });
                        }}
                        placeholder="15"
                        className="input-field min-h-10 !py-2 text-xs tabular-nums"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold uppercase tracking-wider text-subtle">
                        Día pago
                      </span>
                      <input
                        type="number"
                        inputMode="numeric"
                        min="1"
                        max="31"
                        value={accData.payment_due_day ?? ""}
                        onChange={(e) => {
                          const n = e.target.value
                            ? Math.max(1, Math.min(31, Number(e.target.value)))
                            : null;
                          onPatchDraft({
                            ...op,
                            finance_account_data: {
                              ...accData,
                              payment_due_day: n,
                            },
                          });
                        }}
                        placeholder="5"
                        className="input-field min-h-10 !py-2 text-xs tabular-nums"
                      />
                    </label>
                  </div>
                ) : (
                  <label className="block space-y-1">
                    <span className="text-xs font-semibold uppercase tracking-wider text-subtle">
                      Nota (opcional)
                    </span>
                    <input
                      type="text"
                      value={accData.notes ?? ""}
                      onChange={(e) =>
                        onPatchDraft({
                          ...op,
                          finance_account_data: {
                            ...accData,
                            notes: e.target.value || null,
                          },
                        })
                      }
                      placeholder="Ej. Actualización de saldo"
                      className="input-field min-h-10 !py-2 text-xs"
                    />
                  </label>
                )}
              </div>
            );
          }

          const typeOptions = [
            { value: "savings" as const, label: "Ahorro" },
            { value: "checking" as const, label: "Monetaria" },
            { value: "cash" as const, label: "Efectivo" },
            { value: "credit_card" as const, label: "Tarjeta" },
          ];
          return (
            <div className="space-y-2 rounded-xl border border-line bg-surface-soft/55 p-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-subtle">
                  Tipo de cuenta
                </span>
                <div className="inline-flex flex-wrap rounded-lg border border-line bg-surface-raised p-0.5 text-[10px] font-semibold">
                  {typeOptions.map((opt) => {
                    const active = effectiveType === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() =>
                          onPatchDraft({
                            ...op,
                            finance_account_data: {
                              ...accData,
                              account_type: opt.value,
                              ...(opt.value !== "credit_card"
                                ? { cut_off_day: null, payment_due_day: null }
                                : {}),
                            },
                          })
                        }
                        className={`rounded-md px-2 py-0.5 transition cursor-pointer ${
                          active
                            ? "bg-primary text-on-primary"
                            : "text-muted hover:text-ink"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="col-span-2 space-y-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-semibold uppercase tracking-wider text-primary-bright">
                      Nombre / Banco ({accData.currency || "GTQ"}) *
                    </span>
                    <div className="inline-flex rounded-lg border border-line bg-surface-raised p-0.5 text-[10px] font-semibold">
                      {(["GTQ", "USD"] as const).map((cur) => {
                        const active = (accData.currency || "GTQ") === cur;
                        return (
                          <button
                            key={cur}
                            type="button"
                            onClick={() =>
                              onPatchDraft({
                                ...op,
                                finance_account_data: { ...accData, currency: cur },
                              })
                            }
                            className={`min-h-11 sm:min-h-8 min-w-11 sm:min-w-8 rounded-md px-2 py-1 transition cursor-pointer ${
                              active
                                ? "bg-primary text-on-primary"
                                : "text-muted hover:text-ink"
                            }`}
                          >
                            {cur === "GTQ" ? "Q" : "$"}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <input
                    type="text"
                    aria-label="Nombre de cuenta o banco"
                    value={accData.name ?? ""}
                    onChange={(e) =>
                      onPatchDraft({
                        ...op,
                        finance_account_data: {
                          ...accData,
                          name: e.target.value || null,
                        },
                      })
                    }
                    placeholder={isCard ? "Ej. BAC Visa" : "Ej. Ahorros Banrural, Cuenta BI"}
                    className="input-field min-h-10 !py-2 text-xs"
                  />
                </div>

                {isCard ? (
                  <>
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold uppercase tracking-wider text-subtle">
                        Día corte
                      </span>
                      <input
                        type="number"
                        inputMode="numeric"
                        min="1"
                        max="31"
                        value={accData.cut_off_day ?? ""}
                        onChange={(e) => {
                          const n = e.target.value
                            ? Math.max(1, Math.min(31, Number(e.target.value)))
                            : null;
                          onPatchDraft({
                            ...op,
                            finance_account_data: {
                              ...accData,
                              cut_off_day: n,
                            },
                          });
                        }}
                        placeholder="15"
                        className="input-field min-h-10 !py-2 text-xs tabular-nums"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold uppercase tracking-wider text-subtle">
                        Día pago
                      </span>
                      <input
                        type="number"
                        inputMode="numeric"
                        min="1"
                        max="31"
                        value={accData.payment_due_day ?? ""}
                        onChange={(e) => {
                          const n = e.target.value
                            ? Math.max(1, Math.min(31, Number(e.target.value)))
                            : null;
                          onPatchDraft({
                            ...op,
                            finance_account_data: {
                              ...accData,
                              payment_due_day: n,
                            },
                          });
                        }}
                        placeholder="5"
                        className="input-field min-h-10 !py-2 text-xs tabular-nums"
                      />
                    </label>
                  </>
                ) : (
                  <label className="col-span-2 block space-y-1">
                    <span className="text-xs font-semibold uppercase tracking-wider text-subtle">
                      Saldo inicial ({accData.currency || "GTQ"})
                    </span>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      value={accData.current_balance ?? ""}
                      onChange={(e) => {
                        const raw = e.target.value.trim();
                        const parsed = raw !== "" ? Number(raw) : null;
                        onPatchDraft({
                          ...op,
                          finance_account_data: {
                            ...accData,
                            current_balance:
                              parsed !== null && Number.isFinite(parsed) ? parsed : null,
                          },
                        });
                      }}
                      placeholder="0.00"
                      className="input-field min-h-10 !py-2 text-xs tabular-nums"
                    />
                  </label>
                )}
              </div>
            </div>
          );
        })()}

      {(op.operation_type === "FINANCE_RECURRING" && op.finance_recurring_data) && (() => {
        const rec = op.finance_recurring_data!;
        const isMarkPaid = rec.sub_action === "MARK_PAID";
        const isVariable = rec.amount_mode === "variable";
        return (
          <div className="space-y-2 rounded-xl border border-line bg-surface-soft/55 p-2.5">
            {!isMarkPaid && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                  Modalidad
                </span>
                <div className="inline-flex rounded-lg border border-line bg-surface-raised p-0.5 text-[10px] font-semibold">
                  {(
                    [
                      { id: "fixed", label: "Fijo" },
                      { id: "variable", label: "Variable (recordatorio)" },
                    ] as const
                  ).map((mode) => {
                    const active = (rec.amount_mode ?? "fixed") === mode.id;
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() =>
                          onPatchDraft({
                            ...op,
                            finance_recurring_data: {
                              ...rec,
                              amount_mode: mode.id,
                              auto_log: mode.id === "variable" ? false : rec.auto_log,
                            },
                          })
                        }
                        className={`rounded-md px-2 py-0.5 transition cursor-pointer ${
                          active ? "bg-primary text-on-primary" : "text-muted hover:text-ink"
                        }`}
                      >
                        {mode.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {!isMarkPaid && (
                <label className="block space-y-1">
                  <span className="text-xs font-semibold uppercase tracking-wider text-primary-bright">
                    Gasto / Servicio *
                  </span>
                  <input
                    type="text"
                    value={rec.name ?? ""}
                    onChange={(e) =>
                      onPatchDraft({
                        ...op,
                        finance_recurring_data: {
                          ...rec,
                          name: e.target.value || null,
                        },
                      })
                    }
                    placeholder="Ej. Alquiler, Energía eléctrica, Celular"
                    className="input-field min-h-10 !py-2 text-xs"
                  />
                </label>
              )}
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-semibold uppercase tracking-wider text-primary-bright">
                    {isMarkPaid
                      ? `Monto pagado (${rec.currency || "GTQ"}) *`
                      : isVariable
                        ? `Estimado opcional (${rec.currency || "GTQ"})`
                        : `Monto (${rec.currency || "GTQ"}) *`}
                  </span>
                  <div className="inline-flex rounded-lg border border-line bg-surface-raised p-0.5 text-[10px] font-semibold">
                    {(["GTQ", "USD"] as const).map((cur) => {
                      const active = (rec.currency || "GTQ") === cur;
                      return (
                        <button
                          key={cur}
                          type="button"
                          onClick={() =>
                            onPatchDraft({
                              ...op,
                              finance_recurring_data: { ...rec, currency: cur },
                            })
                          }
                          className={`rounded-md px-1.5 py-0.5 transition cursor-pointer ${
                            active ? "bg-primary text-on-primary" : "text-muted hover:text-ink"
                          }`}
                        >
                          {cur === "GTQ" ? "Q" : "$"}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <input
                  type="number"
                  aria-label={`Monto de gasto recurrente en ${rec.currency || "GTQ"}`}
                  inputMode="decimal"
                  step="0.01"
                  min="0.01"
                  value={rec.amount ?? ""}
                  onChange={(e) => {
                    const raw = e.target.value.trim();
                    const parsed = raw ? Number(raw) : null;
                    onPatchDraft({
                      ...op,
                      finance_recurring_data: {
                        ...rec,
                        amount: parsed !== null && Number.isFinite(parsed) && parsed > 0 ? parsed : null,
                      },
                    });
                  }}
                  placeholder={isVariable && !isMarkPaid ? "Vacío = solo recordatorio" : "Ej. 350.00"}
                  className="input-field min-h-10 !py-2 text-xs tabular-nums"
                />
              </div>
              {!isMarkPaid && (
                <label className="block space-y-1">
                  <span className="text-xs font-semibold uppercase tracking-wider text-muted">
                    Día del mes (1–31)
                  </span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min="1"
                    max="31"
                    value={rec.billing_day ?? ""}
                    onChange={(e) => {
                      const raw = e.target.value.trim();
                      const parsed = raw ? Math.max(1, Math.min(31, Math.round(Number(raw)))) : null;
                      onPatchDraft({
                        ...op,
                        finance_recurring_data: {
                          ...rec,
                          billing_day: parsed !== null && Number.isFinite(parsed) ? parsed : null,
                        },
                      });
                    }}
                    placeholder="Ej. 15"
                    className="input-field min-h-10 !py-2 text-xs tabular-nums"
                  />
                </label>
              )}
            </div>
          </div>
        );
      })()}

      {op.operation_type === "FINANCE_INVESTMENT" && op.finance_investment_data && (
        <div className="grid grid-cols-1 gap-2 rounded-xl border border-line bg-surface-soft/55 p-2.5 sm:grid-cols-2">
          <label className="block space-y-1">
            <span className="text-xs font-semibold uppercase tracking-wider text-primary-bright">
              Inversión / Activo *
            </span>
            <input
              type="text"
              value={op.finance_investment_data.name ?? ""}
              onChange={(e) =>
                onPatchDraft({
                  ...op,
                  finance_investment_data: {
                    ...op.finance_investment_data!,
                    name: e.target.value || null,
                  },
                })
              }
              placeholder="Ej. ETF VOO, Plazo fijo BI"
              className="input-field min-h-10 !py-2 text-xs"
            />
          </label>
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-1">
              <span className="text-xs font-semibold uppercase tracking-wider text-primary-bright">
                Monto ({op.finance_investment_data.currency || "USD"}) *
              </span>
              <div className="inline-flex rounded-lg border border-line bg-surface-raised p-0.5 text-[10px] font-semibold">
                {(["GTQ", "USD"] as const).map((cur) => {
                  const active = (op.finance_investment_data?.currency || "USD") === cur;
                  return (
                    <button
                      key={cur}
                      type="button"
                      onClick={() =>
                        onPatchDraft({
                          ...op,
                          finance_investment_data: { ...op.finance_investment_data!, currency: cur },
                        })
                      }
                      className={`min-h-11 sm:min-h-8 min-w-11 sm:min-w-8 rounded-md px-2 py-1 transition cursor-pointer ${
                        active ? "bg-primary text-on-primary" : "text-muted hover:text-ink"
                      }`}
                    >
                      {cur === "GTQ" ? "Q" : "$"}
                    </button>
                  );
                })}
              </div>
            </div>
            <input
              type="number"
              aria-label={`Monto de inversión en ${op.finance_investment_data.currency || "USD"}`}
              inputMode="decimal"
              step="0.01"
              min="0"
              value={op.finance_investment_data.amount ?? ""}
              onChange={(e) => {
                const raw = e.target.value.trim();
                const parsed = raw ? Number(raw) : null;
                onPatchDraft({
                  ...op,
                  finance_investment_data: {
                    ...op.finance_investment_data!,
                    amount: parsed !== null && Number.isFinite(parsed) && parsed >= 0 ? parsed : null,
                  },
                });
              }}
              placeholder="Ej. 500.00"
              className="input-field min-h-10 !py-2 text-xs tabular-nums"
            />
          </div>
        </div>
      )}

      {op.operation_type === "FINANCE_DEBT" && op.finance_debt_data && (
        <div className="grid grid-cols-1 gap-2 rounded-xl border border-line bg-surface-soft/55 p-2.5 sm:grid-cols-2">
          <label className="block space-y-1">
            <span className="text-xs font-semibold uppercase tracking-wider text-primary-bright">
              A quién le debes *
            </span>
            <input
              type="text"
              value={op.finance_debt_data.creditor ?? ""}
              onChange={(e) =>
                onPatchDraft({
                  ...op,
                  finance_debt_data: {
                    ...op.finance_debt_data!,
                    creditor: e.target.value || null,
                  },
                })
              }
              placeholder="Ej. Carlos, Mamá, SAT"
              className="input-field min-h-10 !py-2 text-xs"
            />
          </label>
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-1">
              <span className="text-xs font-semibold uppercase tracking-wider text-primary-bright">
                Monto ({op.finance_debt_data.currency || "GTQ"}) *
              </span>
              <div className="inline-flex rounded-lg border border-line bg-surface-raised p-0.5 text-[10px] font-semibold">
                {(["GTQ", "USD"] as const).map((cur) => {
                  const active = (op.finance_debt_data?.currency || "GTQ") === cur;
                  return (
                    <button
                      key={cur}
                      type="button"
                      onClick={() =>
                        onPatchDraft({
                          ...op,
                          finance_debt_data: { ...op.finance_debt_data!, currency: cur },
                        })
                      }
                      className={`min-h-11 sm:min-h-8 min-w-11 sm:min-w-8 rounded-md px-2 py-1 transition cursor-pointer ${
                        active ? "bg-primary text-on-primary" : "text-muted hover:text-ink"
                      }`}
                    >
                      {cur === "GTQ" ? "Q" : "$"}
                    </button>
                  );
                })}
              </div>
            </div>
            <input
              type="number"
              aria-label={`Monto de deuda en ${op.finance_debt_data.currency || "GTQ"}`}
              inputMode="decimal"
              step="0.01"
              min="0"
              value={op.finance_debt_data.amount ?? ""}
              onChange={(e) => {
                const raw = e.target.value.trim();
                const parsed = raw ? Number(raw) : null;
                onPatchDraft({
                  ...op,
                  finance_debt_data: {
                    ...op.finance_debt_data!,
                    amount: parsed !== null && Number.isFinite(parsed) && parsed >= 0 ? parsed : null,
                  },
                });
              }}
              placeholder="Ej. 2500.00"
              className="input-field min-h-10 !py-2 text-xs tabular-nums"
            />
          </div>
        </div>
      )}

      {op.operation_type === "FINANCE_RECEIVABLE" && op.finance_receivable_data && (
        <div className="grid grid-cols-1 gap-2 rounded-xl border border-line bg-surface-soft/55 p-2.5 sm:grid-cols-3">
          <label className="block space-y-1">
            <span className="text-xs font-semibold uppercase tracking-wider text-primary-bright">
              Cliente / persona *
            </span>
            <input
              type="text"
              value={op.finance_receivable_data.client_name ?? ""}
              onChange={(e) =>
                onPatchDraft({
                  ...op,
                  finance_receivable_data: {
                    ...op.finance_receivable_data!,
                    client_name: e.target.value || null,
                  },
                })
              }
              placeholder="Ej. Cliente X"
              className="input-field min-h-10 !py-2 text-xs"
            />
          </label>
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-1">
              <span className="text-xs font-semibold uppercase tracking-wider text-primary-bright">
                Monto ({op.finance_receivable_data.currency || "GTQ"}) *
              </span>
              <div className="inline-flex rounded-lg border border-line bg-surface-raised p-0.5 text-[10px] font-semibold">
                {(["GTQ", "USD"] as const).map((cur) => {
                  const active = (op.finance_receivable_data?.currency || "GTQ") === cur;
                  return (
                    <button
                      key={cur}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        onPatchDraft({
                          ...op,
                          finance_receivable_data: {
                            ...op.finance_receivable_data!,
                            currency: cur,
                          },
                        })
                      }
                      className={`min-h-11 sm:min-h-8 min-w-11 sm:min-w-8 rounded-md px-2 py-1 transition cursor-pointer ${
                        active ? "bg-primary text-on-primary" : "text-muted hover:text-ink"
                      }`}
                    >
                      {cur === "GTQ" ? "Q" : "$"}
                    </button>
                  );
                })}
              </div>
            </div>
            <input
              type="number"
              aria-label={`Monto por cobrar en ${op.finance_receivable_data.currency || "GTQ"}`}
              inputMode="decimal"
              step="0.01"
              min="0"
              value={op.finance_receivable_data.amount ?? ""}
              onChange={(e) => {
                const raw = e.target.value.trim();
                const parsed = raw ? Number(raw) : null;
                onPatchDraft({
                  ...op,
                  finance_receivable_data: {
                    ...op.finance_receivable_data!,
                    amount:
                      parsed !== null && Number.isFinite(parsed) && parsed >= 0
                        ? parsed
                        : null,
                  },
                });
              }}
              placeholder="Ej. 1500.00"
              className="input-field min-h-10 !py-2 text-xs tabular-nums"
            />
          </div>
          <label className="block space-y-1">
            <span className="text-xs font-semibold uppercase tracking-wider text-subtle">
              Fecha estimada
            </span>
            <input
              type="date"
              value={op.finance_receivable_data.expected_date ?? ""}
              onChange={(e) =>
                onPatchDraft({
                  ...op,
                  finance_receivable_data: {
                    ...op.finance_receivable_data!,
                    expected_date: e.target.value || null,
                  },
                })
              }
              className="input-field min-h-10 !py-2 text-xs font-mono"
            />
          </label>
        </div>
      )}

      {/* Warnings */}
      {(() => {
        const hasRenderedCardAuditBanner = Boolean(
          op.operation_type === "FINANCE_ACCOUNT" &&
            op.finance_account_data?.sub_action === "MARK_CARD_PAID" &&
            draft.cardPaymentDiscrepancy &&
            ((draft.cardPaymentBreakdown?.primaryPaid ?? 0) > 0 ||
              (draft.cardPaymentBreakdown?.secondaryPaid ?? 0) > 0)
        );
        const deduplicatedWarning = hasRenderedCardAuditBanner
          ? draft.cardPaymentDiscrepancy?.warningText ?? null
          : null;
        const visibleWarnings = deduplicatedWarning
          ? draft.warnings.filter((w) => w !== deduplicatedWarning)
          : draft.warnings;
        if (visibleWarnings.length === 0) return null;
        return (
          <div className="space-y-1.5">
            {visibleWarnings.map((w, idx) => (
              <div
                key={idx}
                className="rounded-lg border border-warning-line bg-warning-soft px-2.5 py-2 text-xs text-warning flex items-start gap-1.5"
              >
                <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span>{w}</span>
              </div>
            ))}
            {op.operation_type === "FINANCE_ACCOUNT" &&
              op.finance_account_data &&
              (op.finance_account_data.sub_action === "UPDATE" ||
                op.finance_account_data.sub_action === "SET_BALANCE") &&
              op.finance_account_data.secondary_balance === 0 &&
              draft.resolvedFinanceAccount?.accountType === "credit_card" &&
              draft.resolvedFinanceAccount.secondaryCurrency &&
              (draft.resolvedFinanceAccount.secondaryBalance ?? 0) > 0 && (
                <button
                  type="button"
                  disabled={executing}
                  onClick={() =>
                    onPatchDraft({
                      ...op,
                      warnings: (op.warnings ?? []).filter(
                        (msg) => !/protecci[oó]n|d[oó]lares|usd/i.test(msg)
                      ),
                      finance_account_data: {
                        ...op.finance_account_data!,
                        secondary_balance: null,
                        secondary_statement_balance: null,
                        secondary_minimum_payment: null,
                      },
                    })
                  }
                  className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-lg border border-line-strong bg-surface-raised px-3 py-1.5 text-xs font-semibold text-ink hover:bg-hover transition cursor-pointer"
                >
                  Conservar{" "}
                  {draft.resolvedFinanceAccount.secondaryCurrency}{" "}
                  {(draft.resolvedFinanceAccount.secondaryBalance ?? 0).toFixed(2)}{" "}
                  (no tocar dólares)
                </button>
              )}
          </div>
        );
      })()}

      {/* Missing data guidance */}
      {!draft.isReadyToConfirm && draft.followUpQuestion && (
        <p className="rounded-lg border border-warning-line bg-warning-soft px-2.5 py-2 text-xs text-ink">
          {draft.followUpQuestion}
        </p>
      )}

      {/* Footer Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-line/70">
        <button
          type="button"
          onClick={() => onOpenManual(draft.manualHref)}
          className="inline-flex min-h-10 items-center gap-1.5 text-xs text-subtle hover:text-ink"
        >
          Abrir vista manual <ExternalLink size={12} aria-hidden="true" />
        </button>

        <button
          type="button"
          disabled={!draft.isReadyToConfirm || executing}
          onClick={onConfirm}
          className="btn-primary min-h-11 !py-2 !px-4 text-xs font-semibold"
        >
          {executing ? (
            <>
              <Loader2 size={13} className="animate-spin" />
              Guardando…
            </>
          ) : (
            <>
              <CheckCircle2 size={13} />
              {op.operation_type === "FINANCE_ACCOUNT" &&
              op.finance_account_data?.sub_action === "RECONCILE_BALANCE"
                ? "Confirmar ajuste"
                : "Confirmar"}
            </>
          )}
        </button>
      </div>
    </div>
  );
}
