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
  BosqueOperation,
  CalendarAgentCategory,
} from "../types/bosque-operations";
import {
  CALENDAR_CATEGORIES,
  CALENDAR_CATEGORY_META,
  CALENDAR_REMINDER_PRESETS,
} from "@/features/calendar/types";
import type { MappedBosqueDraft } from "../utils/map-to-domain";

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
          ? "border-primary/60 bg-surface-raised shadow-md"
          : "border-line bg-surface-raised/70 opacity-90"
      }`}
    >
      {/* Card Header */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-full border border-primary/40 bg-primary/14 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-primary-bright">
              {draft.badgeLabel}
            </span>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                draft.isReadyToConfirm
                  ? "bg-success-soft text-success"
                  : "bg-warning-soft text-warning"
              }`}
            >
              {draft.isReadyToConfirm ? "Listo para confirmar" : "Faltan datos"}
            </span>
          </div>
          <p className="mt-1 text-xs sm:text-sm font-semibold text-ink">{draft.title}</p>
          <p className="text-[11px] text-subtle">{draft.subtitle}</p>
        </div>

        <button
          type="button"
          onClick={onDiscard}
          disabled={executing}
          aria-label="Descartar borrador"
          className="rounded-lg p-1 text-subtle hover:text-danger-text transition"
        >
          <Trash2 size={14} />
        </button>
      </div>

      {/* Structured Detail Rows */}
      {draft.detailRows.length > 0 && (
        <div className="grid grid-cols-1 gap-1.5 rounded-xl border border-line/80 bg-surface-soft/45 p-2.5 sm:grid-cols-2">
          {draft.detailRows.map((row, idx) => (
            <div key={`${row.label}-${idx}`} className="text-[11px]">
              <span className="text-subtle">{row.label}: </span>
              <span className="font-medium text-ink">{row.value}</span>
            </div>
          ))}
        </div>
      )}

      {/* Zero-Token Inline Quick-Edit Inputs for Direct IBKR Trade Creation */}
      {op.operation_type === "TRADE_CREATE" && op.trade_create_data && (
        <div className="grid grid-cols-1 gap-2 rounded-xl border border-primary/35 bg-surface-soft/55 p-2.5 sm:grid-cols-2">
          <label className="block space-y-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-primary-bright">
              Stop técnico en {op.trade_create_data.symbol || "acción"} ($) *
            </span>
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0.01"
              value={op.trade_create_data.invalidation_underlying_price ?? ""}
              onChange={(e) => {
                const raw = e.target.value.trim();
                const parsed = raw ? Number(raw) : null;
                onPatchDraft({
                  ...op,
                  trade_create_data: {
                    ...op.trade_create_data!,
                    invalidation_underlying_price:
                      parsed !== null && Number.isFinite(parsed) && parsed > 0 ? parsed : null,
                  },
                });
              }}
              placeholder="Ej. 245.00"
              className="input-field !py-1.5 text-xs tabular-nums"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-subtle">
              Target venta opción ($)
            </span>
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0.01"
              value={op.trade_create_data.target_exit_price ?? ""}
              onChange={(e) => {
                const raw = e.target.value.trim();
                const parsed = raw ? Number(raw) : null;
                onPatchDraft({
                  ...op,
                  trade_create_data: {
                    ...op.trade_create_data!,
                    target_exit_price:
                      parsed !== null && Number.isFinite(parsed) && parsed > 0 ? parsed : null,
                  },
                });
              }}
              placeholder="Opcional (+50% auto)"
              className="input-field !py-1.5 text-xs tabular-nums"
            />
          </label>
        </div>
      )}

      {op.operation_type === "TRADE_HEALTH_CHECK" && op.trade_health_data && (
        <div className="grid grid-cols-1 gap-2 rounded-xl border border-primary/35 bg-surface-soft/55 p-2.5 sm:grid-cols-2">
          <label className="block space-y-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-primary-bright">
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
              className="input-field !py-1.5 text-xs tabular-nums"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-subtle">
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
              className="input-field !py-1.5 text-xs tabular-nums"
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
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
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
                  className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-soft px-2.5 py-0.5 text-[10px] font-medium text-ink hover:border-primary"
                >
                  <Clock size={10} />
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
              className="input-field !py-1.5 text-xs font-mono tabular-nums"
            />
          </div>
        )}

      {/* 1-Tap Direct Hour Picker when user ALREADY gave the date (e.g. "lunes 22 de diciembre") */}
      {isCalendarMissingOnlyTime && op.calendar_event_data?.local_date && (
        <div className="space-y-2 rounded-xl border border-primary/40 bg-surface-soft/55 p-2.5">
          <p className="text-[11px] font-medium text-ink">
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
                className="inline-flex items-center gap-1 rounded-full border border-primary/45 bg-primary/14 px-2.5 py-1 text-[11px] font-mono font-semibold text-ink hover:bg-primary hover:text-on-primary transition"
              >
                <Clock size={10} />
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
              className="rounded-full border border-line bg-surface-raised px-2.5 py-1 text-[11px] font-medium text-muted hover:text-ink hover:border-primary/50 transition"
            >
              Todo el día
            </button>
          </div>
          <div className="flex items-center gap-1.5 pt-0.5">
            <input
              type="time"
              aria-label="Otra hora"
              value={customTime}
              onChange={(e) => setCustomTime(e.target.value)}
              className="input-field !py-1 !px-2 text-xs font-mono tabular-nums w-28"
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
              className="rounded-lg border border-primary/50 bg-primary px-2.5 py-1 text-[11px] font-semibold text-on-primary hover:opacity-95 transition"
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
              className="inline-flex items-center gap-1 text-[11px] font-medium text-primary-bright hover:underline"
            >
              {showCalendarDetails ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
              <span>{showCalendarDetails ? "Ocultar ajustes" : "Ajustar fecha, categoría o aviso"}</span>
            </button>
            {(showCalendarDetails || !draft.isReadyToConfirm) && (
          <div className="space-y-2 rounded-xl border border-primary/30 bg-surface-soft/50 p-2.5">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-subtle">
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
                  className="input-field !py-1.5 text-xs font-mono tabular-nums"
                />
              </label>
              <div className="space-y-1">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-subtle block">
                  Duración
                </span>
                <div className="flex flex-wrap gap-1">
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
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-medium transition ${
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
              <span className="text-[10px] font-semibold uppercase tracking-wider text-subtle block">
                Categoría
              </span>
              <div className="flex flex-wrap gap-1">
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
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium transition ${
                        active
                          ? "border-primary bg-primary text-on-primary"
                          : "border-line bg-surface-raised text-muted hover:text-ink"
                      }`}
                    >
                      <span
                        className="h-1.5 w-1.5 rounded-full shrink-0"
                        style={{ backgroundColor: active ? "var(--on-primary)" : meta.dotColor }}
                      />
                      {meta.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="space-y-1">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-subtle block">
                Recordatorio push
              </span>
              <div className="flex flex-wrap gap-1">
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
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-medium transition ${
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

      {op.operation_type === "EXERCISE_LOG" && op.exercise_data && (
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
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-mono font-medium tabular-nums ${
                op.exercise_data?.minutes === mins
                  ? "border-primary bg-primary text-on-primary"
                  : "border-line bg-surface-soft text-muted hover:text-ink"
              }`}
            >
              {mins}m
            </button>
          ))}
          <button
            type="button"
            onClick={() =>
              onPatchDraft({
                ...op,
                exercise_data: {
                  ...op.exercise_data!,
                  circuit_done: !op.exercise_data!.circuit_done,
                  walk_only: false,
                },
              })
            }
            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
              op.exercise_data.circuit_done
                ? "border-primary bg-primary text-on-primary"
                : "border-line bg-surface-soft text-muted"
            }`}
          >
            Circuito
          </button>
          <button
            type="button"
            onClick={() =>
              onPatchDraft({
                ...op,
                exercise_data: {
                  ...op.exercise_data!,
                  walk_only: !op.exercise_data!.walk_only,
                  circuit_done: false,
                },
              })
            }
            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
              op.exercise_data.walk_only
                ? "border-primary bg-primary text-on-primary"
                : "border-line bg-surface-soft text-muted"
            }`}
          >
            Solo caminata
          </button>
        </div>
      )}

      {op.operation_type === "WORK_SESSION" &&
        op.work_session_data &&
        op.work_session_data.sub_action !== "SET_WEEKLY_GOAL" && (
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
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-mono font-medium tabular-nums ${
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

      {op.operation_type === "PANIC_LOG" && op.panic_log_data && (
        <div className="space-y-1">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-subtle">
            Intensidad inicial (1–10)
          </span>
          <div className="flex flex-wrap items-center gap-1">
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
                  className={`h-7 w-7 rounded-lg border text-[11px] font-mono font-semibold tabular-nums transition ${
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

      {/* Warnings */}
      {draft.warnings.length > 0 && (
        <div className="space-y-1">
          {draft.warnings.map((w, idx) => (
            <div
              key={idx}
              className="rounded-lg border border-warning-line bg-warning-soft px-2.5 py-1.5 text-[11px] text-warning flex items-start gap-1.5"
            >
              <AlertTriangle size={12} className="mt-0.5 shrink-0" />
              <span>{w}</span>
            </div>
          ))}
        </div>
      )}

      {/* Missing data guidance */}
      {!draft.isReadyToConfirm && draft.followUpQuestion && (
        <p className="rounded-lg border border-warning-line bg-warning-soft px-2.5 py-1.5 text-xs text-ink">
          {draft.followUpQuestion}
        </p>
      )}

      {/* Footer Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-line/70">
        <button
          type="button"
          onClick={() => onOpenManual(draft.manualHref)}
          className="inline-flex items-center gap-1 text-[11px] text-subtle hover:text-ink"
        >
          Abrir vista manual <ExternalLink size={11} />
        </button>

        <button
          type="button"
          disabled={!draft.isReadyToConfirm || executing}
          onClick={onConfirm}
          className="btn-primary !py-1.5 !px-3.5 text-xs font-semibold"
        >
          {executing ? (
            <>
              <Loader2 size={13} className="animate-spin" />
              Guardando…
            </>
          ) : (
            <>
              <CheckCircle2 size={13} />
              Confirmar
            </>
          )}
        </button>
      </div>
    </div>
  );
}
