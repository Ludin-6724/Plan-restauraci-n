"use client";

import { useState } from "react";
import { BellPlus, Clock, X } from "lucide-react";

interface CustomReminderPopoverProps {
  tradeId: string;
  symbol: string;
  strikeLabel: string;
  submitting: boolean;
  onCreate: (payload: {
    tradeId: string;
    scheduledFor: string;
    title: string;
    body?: string;
  }) => Promise<unknown>;
  onClose: () => void;
}

function toLocalDateTimeInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function nextWeekdayAtNyHour(hour: number, minute: number, addDays = 0): Date {
  const now = new Date();
  const target = new Date(now.getTime() + addDays * 24 * 60 * 60 * 1000);
  // Shift weekend to Monday
  const day = target.getDay();
  if (day === 6) target.setDate(target.getDate() + 2);
  else if (day === 0) target.setDate(target.getDate() + 1);
  // Approximate America/New_York offset cleanly via Intl parts
  const nyParts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(target);
  const get = (t: string) => Number(nyParts.find((p) => p.type === t)?.value ?? "0");
  let guess = new Date(Date.UTC(get("year"), get("month") - 1, get("day"), hour + 5, minute));
  for (let i = 0; i < 2; i++) {
    const actual = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(guess);
    const aGet = (t: string) => Number(actual.find((p) => p.type === t)?.value ?? "0");
    const desiredMin = Date.UTC(get("year"), get("month") - 1, get("day"), hour, minute) / 60000;
    const actualMin =
      Date.UTC(aGet("year"), aGet("month") - 1, aGet("day"), aGet("hour") % 24, aGet("minute")) /
      60000;
    const diff = desiredMin - actualMin;
    if (diff === 0) break;
    guess = new Date(guess.getTime() + diff * 60000);
  }
  return guess;
}

export function CustomReminderPopover({
  tradeId,
  symbol,
  strikeLabel,
  submitting,
  onCreate,
  onClose,
}: CustomReminderPopoverProps) {
  const [dateTimeLocal, setDateTimeLocal] = useState(() =>
    toLocalDateTimeInput(new Date(Date.now() + 60 * 60 * 1000))
  );
  const [title, setTitle] = useState(`Revisar ${symbol} ${strikeLabel}`);
  const [body, setBody] = useState("");

  const applyPreset = (d: Date, suggestedTitle?: string) => {
    setDateTimeLocal(toLocalDateTimeInput(d));
    if (suggestedTitle) setTitle(suggestedTitle);
  };

  const handleSubmit = async () => {
    const parsed = new Date(dateTimeLocal);
    if (Number.isNaN(parsed.getTime())) return;
    const res = await onCreate({
      tradeId,
      scheduledFor: parsed.toISOString(),
      title: title.trim() || `Revisar ${symbol} ${strikeLabel}`,
      body: body.trim() || undefined,
    });
    if (res) onClose();
  };

  return (
    <div className="rounded-xl border border-primary/40 bg-surface-raised p-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
          <BellPlus size={14} className="text-primary-bright" />
          Programar recordatorio · {symbol} {strikeLabel}
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar recordatorio"
          className="rounded-md p-1 text-subtle hover:text-ink"
        >
          <X size={13} />
        </button>
      </div>

      {/* 1-click NY presets */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => applyPreset(new Date(Date.now() + 60 * 60 * 1000))}
          className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface-soft px-2 py-1 text-[10px] font-medium text-ink hover:border-primary"
        >
          <Clock size={10} /> En 1 hora
        </button>
        <button
          type="button"
          onClick={() =>
            applyPreset(
              nextWeekdayAtNyHour(15, 30, 0),
              `Revisión pre-cierre · ${symbol} ${strikeLabel}`
            )
          }
          className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface-soft px-2 py-1 text-[10px] font-medium text-ink hover:border-primary"
        >
          <Clock size={10} /> Hoy 15:30 ET
        </button>
        <button
          type="button"
          onClick={() =>
            applyPreset(
              nextWeekdayAtNyHour(9, 40, 1),
              `Apertura NY · ${symbol} ${strikeLabel}`
            )
          }
          className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface-soft px-2 py-1 text-[10px] font-medium text-ink hover:border-primary"
        >
          <Clock size={10} /> Mañana 09:40 ET
        </button>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <label className="block space-y-1">
          <span className="text-[10px] uppercase tracking-wider text-subtle">Fecha y hora</span>
          <input
            type="datetime-local"
            value={dateTimeLocal}
            onChange={(e) => setDateTimeLocal(e.target.value)}
            className="input-field !py-1.5 text-xs font-mono"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-[10px] uppercase tracking-wider text-subtle">Título</span>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={`Revisar ${symbol} ${strikeLabel}`}
            className="input-field !py-1.5 text-xs"
          />
        </label>
      </div>

      <input
        type="text"
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder="Nota del recordatorio (ej. Verificar si rompió resistencia o subir captura de precio)"
        className="input-field !py-1.5 text-xs"
      />

      <div className="flex items-center justify-between gap-2 pt-0.5">
        <span className="text-[10px] text-subtle">
          Entrega vía Web Push + Campana (Lun–Vie 09:00–16:45 ET).
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary !py-1 !px-2.5 text-[11px]"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={submitting || !dateTimeLocal}
            onClick={() => void handleSubmit()}
            className="btn-primary !py-1 !px-3 text-[11px] font-semibold"
          >
            Guardar recordatorio
          </button>
        </div>
      </div>
    </div>
  );
}
