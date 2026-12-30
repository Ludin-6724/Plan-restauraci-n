"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, Bell, CalendarDays, Repeat, Trash2, X } from "lucide-react";
import { PrimaryButton, SecondaryButton } from "@/components/ui/Glass";
import {
  CALENDAR_CATEGORIES,
  CALENDAR_CATEGORY_META,
  CALENDAR_DURATION_PRESETS,
  CALENDAR_REMINDER_PRESETS,
  type CalendarCategory,
  type CalendarEvent,
} from "../types";
import {
  combineLocalDateAndTimeToIso,
  detectEventConflicts,
  toLocalDateKey,
  type RecurrenceFrequency,
} from "../utils/calendar-math";
import type {
  CalendarCreatePayload,
  CalendarUpdatePayload,
} from "../hooks/use-calendar-events";

interface EventFormModalProps {
  open: boolean;
  initialDate: string; // YYYY-MM-DD
  defaultCategory?: CalendarCategory;
  editingEvent: CalendarEvent | null;
  existingEvents: CalendarEvent[];
  saving: boolean;
  onClose: () => void;
  onCreate: (payload: CalendarCreatePayload) => Promise<unknown>;
  onUpdate: (eventId: string, patch: CalendarUpdatePayload) => Promise<unknown>;
  onDelete: (eventId: string, scope?: "single" | "series") => Promise<unknown>;
}

function localTimeHHMM(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "09:00";
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function addMinutesHHMM(hhmm: string, mins: number): string {
  const [h, m] = hhmm.split(":").map(Number);
  const total = Math.min(23 * 60 + 55, (h ?? 9) * 60 + (m ?? 0) + mins);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

export function EventFormModal({
  open,
  initialDate,
  defaultCategory = "empresa",
  editingEvent,
  existingEvents,
  saving,
  onClose,
  onCreate,
  onUpdate,
  onDelete,
}: EventFormModalProps) {
  const [title, setTitle] = useState(() => editingEvent?.title ?? "");
  const [date, setDate] = useState(() =>
    editingEvent ? toLocalDateKey(editingEvent.starts_at) || initialDate : initialDate
  );
  const [startTime, setStartTime] = useState(() =>
    editingEvent ? localTimeHHMM(editingEvent.starts_at) : "09:00"
  );
  const [endTime, setEndTime] = useState(() =>
    editingEvent ? localTimeHHMM(editingEvent.ends_at) : "10:00"
  );
  const [allDay, setAllDay] = useState(() => editingEvent?.all_day ?? false);
  const [category, setCategory] = useState<CalendarCategory>(
    () => editingEvent?.category ?? defaultCategory
  );
  const [reminderMinutes, setReminderMinutes] = useState<number | null>(() =>
    editingEvent ? editingEvent.reminder_minutes_before : 15
  );
  const [location, setLocation] = useState(() => editingEvent?.location ?? "");
  const [notes, setNotes] = useState(() => editingEvent?.notes ?? "");
  const [recurrenceFreq, setRecurrenceFreq] = useState<RecurrenceFrequency>("NONE");
  const [recurrenceCount, setRecurrenceCount] = useState(8);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, saving, onClose]);

  const computedIso = useMemo(() => {
    if (!date) return null;
    if (allDay) {
      const startIso = combineLocalDateAndTimeToIso(date, "00:00");
      const endIso = combineLocalDateAndTimeToIso(date, "23:59");
      return { startIso, endIso };
    }
    const startIso = combineLocalDateAndTimeToIso(date, startTime || "09:00");
    let endIso = combineLocalDateAndTimeToIso(date, endTime || "10:00");
    if (Date.parse(endIso) <= Date.parse(startIso)) {
      endIso = new Date(Date.parse(startIso) + 60 * 60_000).toISOString();
    }
    return { startIso, endIso };
  }, [date, startTime, endTime, allDay]);

  const conflicts = useMemo(() => {
    if (!computedIso || allDay) return [];
    return detectEventConflicts({
      startsAtIso: computedIso.startIso,
      endsAtIso: computedIso.endIso,
      allDay,
      excludeEventId: editingEvent?.id ?? null,
      events: existingEvents.map((ev) => ({
        id: ev.id,
        title: ev.title,
        startsAt: ev.starts_at,
        endsAt: ev.ends_at,
        allDay: ev.all_day,
        status: ev.status,
      })),
    });
  }, [computedIso, allDay, editingEvent?.id, existingEvents]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setFormError("Escribe un título para el evento.");
      return;
    }
    if (!computedIso) {
      setFormError("Selecciona una fecha válida.");
      return;
    }

    setFormError(null);
    try {
      if (editingEvent) {
        await onUpdate(editingEvent.id, {
          title: cleanTitle,
          starts_at: computedIso.startIso,
          ends_at: computedIso.endIso,
          all_day: allDay,
          category,
          location: location.trim(),
          notes: notes.trim(),
          reminder_minutes_before: reminderMinutes,
        });
      } else {
        await onCreate({
          title: cleanTitle,
          starts_at: computedIso.startIso,
          ends_at: computedIso.endIso,
          all_day: allDay,
          category,
          location: location.trim(),
          notes: notes.trim(),
          reminder_minutes_before: reminderMinutes,
          ...(recurrenceFreq !== "NONE"
            ? {
                recurrence: {
                  freq: recurrenceFreq,
                  count: recurrenceCount,
                  tzOffsetMin: new Date().getTimezoneOffset(),
                },
              }
            : {}),
        });
      }
      onClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "No se pudo guardar el evento.");
    }
  };

  const handleDelete = async (scope: "single" | "series" = "single") => {
    if (!editingEvent) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setFormError(null);
    try {
      await onDelete(editingEvent.id, scope);
      onClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "No se pudo eliminar el evento.");
    }
  };

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-scrim backdrop-blur-sm p-0 sm:p-4"
      onClick={() => {
        if (!saving) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={editingEvent ? "Editar evento" : "Nuevo evento"}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-line bg-surface-raised shadow-2xl p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CalendarDays size={18} className="text-primary-bright" />
            <h2 className="text-base font-semibold text-ink">
              {editingEvent ? "Editar evento" : "Nuevo evento"}
            </h2>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Cerrar"
            className="rounded-lg p-1.5 text-subtle hover:text-ink hover:bg-surface-soft transition"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-muted">Título *</span>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ej. Reunión con clientes, Cita médica, Bloque estratégico"
              autoFocus
              maxLength={180}
              className="input-field text-sm"
            />
          </label>

          {/* Category pills */}
          <div className="space-y-1.5">
            <span className="text-xs font-medium text-muted block">Categoría</span>
            <div className="flex flex-wrap gap-1.5">
              {CALENDAR_CATEGORIES.map((cat) => {
                const meta = CALENDAR_CATEGORY_META[cat];
                const active = category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    style={
                      active
                        ? {
                            borderColor: meta.accentBorder,
                            backgroundColor: meta.tintBg,
                          }
                        : undefined
                    }
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
                      active
                        ? "text-ink shadow-xs"
                        : "border-line bg-surface-soft/50 text-muted hover:text-ink"
                    }`}
                  >
                    <span
                      className="h-2 w-2 rounded-full shrink-0"
                      style={{ backgroundColor: meta.dotColor }}
                    />
                    {meta.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Date & All-day */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-muted">Fecha *</span>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="input-field text-sm font-mono tabular-nums"
              />
            </label>
            <div className="flex items-end pb-1">
              <label className="inline-flex items-center gap-2 cursor-pointer select-none rounded-xl border border-line bg-surface-soft/50 px-3 py-2 text-xs text-ink w-full">
                <input
                  type="checkbox"
                  checked={allDay}
                  onChange={(e) => {
                    const next = e.target.checked;
                    setAllDay(next);
                    if (next && reminderMinutes === 15) setReminderMinutes(null);
                    if (!next && reminderMinutes === null) setReminderMinutes(15);
                  }}
                  className="accent-primary h-4 w-4"
                />
                <span>Evento de todo el día</span>
              </label>
            </div>
          </div>

          {/* Start / End Time + Duration presets */}
          {!allDay && (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-muted">Inicio</span>
                  <input
                    type="time"
                    value={startTime}
                    onChange={(e) => {
                      const next = e.target.value;
                      setStartTime(next);
                      setEndTime(addMinutesHHMM(next, 60));
                    }}
                    className="input-field text-sm font-mono tabular-nums"
                  />
                </label>
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-muted">Fin</span>
                  <input
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="input-field text-sm font-mono tabular-nums"
                  />
                </label>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-subtle mr-1">Duración rápida:</span>
                {CALENDAR_DURATION_PRESETS.map((p) => (
                  <button
                    key={p.minutes}
                    type="button"
                    onClick={() => setEndTime(addMinutesHHMM(startTime, p.minutes))}
                    className="rounded-full border border-line bg-surface-soft/50 px-2.5 py-0.5 text-[11px] text-muted hover:text-ink hover:border-primary/50 transition"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Conflict Warning */}
          {conflicts.length > 0 && (
            <div className="flex items-start gap-2 rounded-xl border border-warning-line bg-warning-soft px-3 py-2 text-xs text-ink">
              <AlertTriangle size={14} className="text-warning shrink-0 mt-0.5" />
              <span>
                Se traslapa con{" "}
                <strong>{conflicts.map((c) => c.title).join(", ")}</strong>. Puedes
                guardarlo igual o ajustar la hora.
              </span>
            </div>
          )}

          {/* Push Reminder Presets */}
          <div className="space-y-1.5">
            <span className="text-xs font-medium text-muted flex items-center gap-1.5">
              <Bell size={12} className="text-primary-bright" />
              Recordatorio push
            </span>
            <div className="flex flex-wrap gap-1.5">
              {CALENDAR_REMINDER_PRESETS.map((preset) => {
                const active = reminderMinutes === preset.value;
                return (
                  <button
                    key={String(preset.value)}
                    type="button"
                    onClick={() => setReminderMinutes(preset.value)}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                      active
                        ? "border-primary bg-primary text-on-primary"
                        : "border-line bg-surface-soft/50 text-muted hover:text-ink"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          {!editingEvent && (
            <div className="space-y-1.5">
              <span className="text-xs font-medium text-muted flex items-center gap-1.5">
                <Repeat size={12} className="text-primary-bright" />
                Repetición
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { value: "NONE", label: "Una vez" },
                    { value: "DAILY", label: "Diario" },
                    { value: "WEEKDAYS", label: "Lun–Vie" },
                    { value: "WEEKLY", label: "Semanal" },
                    { value: "MONTHLY", label: "Mensual" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setRecurrenceFreq(opt.value)}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                      recurrenceFreq === opt.value
                        ? "border-primary bg-primary text-on-primary"
                        : "border-line bg-surface-soft/50 text-muted hover:text-ink"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
                {recurrenceFreq !== "NONE" && (
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-muted ml-1">
                    <span>Veces:</span>
                    <input
                      type="number"
                      min={2}
                      max={26}
                      value={recurrenceCount}
                      onChange={(e) =>
                        setRecurrenceCount(Math.max(2, Math.min(26, Number(e.target.value) || 2)))
                      }
                      className="input-field !py-0.5 !px-2 !w-14 text-xs font-mono tabular-nums"
                    />
                  </label>
                )}
              </div>
            </div>
          )}

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-muted">Lugar o link de reunión</span>
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Ej. https://meet.google.com/... o Oficina central"
              maxLength={300}
              className="input-field text-sm"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-muted">Notas / agenda</span>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Puntos clave, acuerdos o preparación..."
              maxLength={2000}
              className="input-field min-h-[70px] text-sm"
            />
          </label>

          {formError && (
            <p className="rounded-xl border border-danger-line bg-danger-soft px-3 py-2 text-xs text-danger-text">
              {formError}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-line/70">
            {editingEvent ? (
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleDelete("single")}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition ${
                    confirmDelete
                      ? "border-danger-solid bg-danger-solid text-on-solid"
                      : "border-danger-line text-danger-text hover:bg-danger-soft"
                  }`}
                >
                  <Trash2 size={13} />
                  <span>{confirmDelete ? "Confirmar eliminar" : "Eliminar"}</span>
                </button>
                {confirmDelete && editingEvent.recurrence_group_id && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleDelete("series")}
                    className="inline-flex items-center gap-1 rounded-xl border border-danger-solid bg-danger-soft px-2.5 py-2 text-xs font-medium text-danger-text hover:bg-danger-solid hover:text-on-solid transition"
                  >
                    Eliminar toda la serie
                  </button>
                )}
              </div>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <SecondaryButton onClick={onClose} disabled={saving} className="!py-2 !px-3.5 text-xs">
                Cancelar
              </SecondaryButton>
              <PrimaryButton type="submit" disabled={saving} className="!py-2 !px-4 text-xs">
                {saving
                  ? "Guardando..."
                  : editingEvent
                    ? "Guardar cambios"
                    : "Agendar evento"}
              </PrimaryButton>
            </div>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
