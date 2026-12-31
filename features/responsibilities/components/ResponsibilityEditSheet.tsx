"use client";

import { useState } from "react";
import { CalendarDays, Check, Trash2 } from "lucide-react";
import { PrimaryButton, SecondaryButton } from "@/components/ui/Glass";
import { SlideSheet } from "@/components/ui/SlideSheet";
import {
  CALENDAR_CATEGORIES,
  CALENDAR_CATEGORY_META,
  type CalendarCategory,
} from "@/features/calendar/types";
import {
  RESPONSIBILITY_HORIZONS,
  RESPONSIBILITY_HORIZON_META,
  type ResponsibilityHorizon,
  type ResponsibilityItem,
} from "../types";
import type { ResponsibilityUpdatePayload } from "../hooks/use-responsibilities";

type Props = {
  item: ResponsibilityItem;
  saving: boolean;
  onSave: (id: string, patch: ResponsibilityUpdatePayload) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onClose: () => void;
};

/** Reusable SlideSheet to edit a responsibility from /diario or /calendario. */
export function ResponsibilityEditSheet({
  item,
  saving,
  onSave,
  onDelete,
  onClose,
}: Props) {
  const [title, setTitle] = useState(item.title);
  const [horizon, setHorizon] = useState<ResponsibilityHorizon>(item.horizon);
  const [dueDate, setDueDate] = useState(item.due_date ?? "");
  const [category, setCategory] = useState<CalendarCategory>(item.category);
  const [notes, setNotes] = useState(item.notes);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const canSave = title.trim().length > 0 && !saving;

  const handleSelectHorizon = (next: ResponsibilityHorizon) => {
    setHorizon(next);
    if (next === "season") {
      setDueDate("");
    }
  };

  const handleSubmit = async () => {
    if (!canSave) return;
    setErrMsg(null);
    try {
      await onSave(item.id, {
        title: title.trim(),
        horizon,
        due_date: horizon === "season" ? null : dueDate.trim() || null,
        category,
        notes: notes.trim(),
      });
      onClose();
    } catch (err) {
      setErrMsg(
        err instanceof Error
          ? err.message
          : "No se pudieron guardar los cambios."
      );
    }
  };

  const handleDelete = async () => {
    if (saving) return;
    setErrMsg(null);
    try {
      await onDelete(item.id);
      onClose();
    } catch (err) {
      setErrMsg(
        err instanceof Error ? err.message : "No se pudo eliminar."
      );
    }
  };

  return (
    <SlideSheet
      open
      title="Editar responsabilidad"
      subtitle={
        item.source_journal_date
          ? `Nacida en tu diario · ${item.source_journal_date}`
          : "Ajusta horizonte, fecha fija o detalles"
      }
      onClose={onClose}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleDelete()}
            className="inline-flex items-center gap-1.5 min-h-10 px-3 rounded-xl border border-danger-line bg-danger-soft text-xs font-medium text-danger-text hover:brightness-110 transition disabled:opacity-50"
          >
            <Trash2 size={13} aria-hidden="true" />
            Eliminar
          </button>
          <div className="flex items-center gap-2">
            <SecondaryButton onClick={onClose} className="min-h-10">
              Cancelar
            </SecondaryButton>
            <PrimaryButton
              disabled={!canSave}
              onClick={() => void handleSubmit()}
              className="min-h-10 inline-flex items-center gap-1.5"
            >
              <Check size={14} aria-hidden="true" />
              {saving ? "Guardando…" : "Guardar"}
            </PrimaryButton>
          </div>
        </div>
      }
    >
      {errMsg && (
        <div className="rounded-xl border border-danger-line bg-danger-soft px-3 py-2 text-xs text-danger-text">
          {errMsg}
        </div>
      )}

      <label className="block space-y-1.5">
        <span className="text-xs font-medium text-muted">Responsabilidad</span>
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="¿Qué necesitas hacer?"
          className="input-field text-sm"
          maxLength={200}
        />
      </label>

      <fieldset className="space-y-1.5">
        <legend className="text-xs font-medium text-muted">Horizonte</legend>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          {RESPONSIBILITY_HORIZONS.map((h) => {
            const meta = RESPONSIBILITY_HORIZON_META[h];
            const active = horizon === h;
            return (
              <button
                key={h}
                type="button"
                aria-pressed={active}
                onClick={() => handleSelectHorizon(h)}
                className={`min-h-10 rounded-xl border px-2.5 text-xs transition-colors ${
                  active
                    ? "border-primary bg-primary text-on-primary font-semibold"
                    : "border-line bg-surface-soft text-ink hover:bg-hover"
                }`}
              >
                {meta.label}
              </button>
            );
          })}
        </div>
        <p className="text-[11px] text-subtle">
          {RESPONSIBILITY_HORIZON_META[horizon].description}
        </p>
      </fieldset>

      {horizon !== "season" && (
        <label className="block space-y-1.5">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted">
            <CalendarDays size={13} aria-hidden="true" className="text-primary-bright" />
            Fecha específica en calendario (opcional)
          </span>
          <div className="flex items-center gap-2">
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="input-field !py-2 text-xs tabular-nums flex-1"
            />
            {dueDate && (
              <button
                type="button"
                onClick={() => setDueDate("")}
                className="min-h-9 rounded-xl border border-line bg-surface-soft px-2.5 text-xs text-muted hover:text-ink transition"
              >
                Quitar fecha
              </button>
            )}
          </div>
          <p className="text-[11px] text-subtle">
            Con fecha fija aparece en ese día del calendario; sin fecha aparece en el bloque de responsabilidades de la temporada/horizonte.
          </p>
        </label>
      )}

      <fieldset className="space-y-1.5">
        <legend className="text-xs font-medium text-muted">Área</legend>
        <div className="flex flex-wrap gap-1.5">
          {CALENDAR_CATEGORIES.map((cat) => {
            const meta = CALENDAR_CATEGORY_META[cat];
            const active = category === cat;
            return (
              <button
                key={cat}
                type="button"
                aria-pressed={active}
                onClick={() => setCategory(cat)}
                className={`inline-flex items-center gap-1.5 min-h-9 rounded-full border px-3 text-xs font-medium transition-colors ${
                  active
                    ? "border-primary bg-primary/15 text-ink font-semibold"
                    : "border-line bg-surface-soft text-muted hover:text-ink hover:bg-hover"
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
      </fieldset>

      <label className="block space-y-1.5">
        <span className="text-xs font-medium text-muted">Notas o contexto (opcional)</span>
        <textarea
          rows={3}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Detalles clave o extracto del diario…"
          className="input-field text-sm resize-y"
          maxLength={1500}
        />
      </label>
    </SlideSheet>
  );
}
