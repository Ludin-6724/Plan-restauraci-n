"use client";

import { useMemo, useState } from "react";
import { Check, ChevronDown, Circle, Clock, Code2, Target } from "lucide-react";
import { format, parseISO, addDays } from "date-fns";
import { es } from "date-fns/locale";
import { useData } from "@/lib/data-context";
import { todayISO, weekStartISO } from "@/lib/plan-calendar";
import { purposeLabelFor } from "@/lib/purpose";
import { usePersist } from "@/lib/use-persist";
import { GlassCard, PageHeader, PrimaryButton, TextArea, TextInput } from "@/components/ui/Glass";
import { SaveBanner } from "@/components/ui/Archive";
import {
  computeSoftwareSummary,
  DURATION_PRESETS,
  formatMinutesCompact,
} from "@/features/software/utils/software-summary";
import { AssetActionPlanPanel } from "@/features/action-plan/components/AssetActionPlanPanel";

function weekLabel(weekStart: string) {
  try {
    const start = parseISO(weekStart);
    const end = addDays(start, 6);
    return `${format(start, "d MMM", { locale: es })} – ${format(end, "d MMM yyyy", { locale: es })}`;
  } catch {
    return weekStart;
  }
}

export default function SoftwarePage() {
  const { data, updateSettings, addSoftwareSession, saveSoftwareWeekly } = useData();
  const { persist, msg, busy } = usePersist();

  const today = todayISO();
  const week = weekStartISO(today);
  const dynLabel = purposeLabelFor(data.profile.settings);
  const isDefaultSoftware = dynLabel === "Software";

  const summary = useMemo(
    () => computeSoftwareSummary(data.software_sessions, data.software_weekly, today, week),
    [data.software_sessions, data.software_weekly, today, week]
  );

  const [minutes, setMinutes] = useState("60");
  const [deliverable, setDeliverable] = useState("");
  const [notes, setNotes] = useState("");
  const [showNotes, setShowNotes] = useState(false);
  const [routeOpen, setRouteOpen] = useState(false);

  // Weekly goal draft edits: fall back to current activeWeekly until user types
  const [weekTextDraft, setWeekTextDraft] = useState<string | null>(null);
  const [weekDoneDraft, setWeekDoneDraft] = useState<boolean | null>(null);

  const weekText = weekTextDraft ?? summary.activeWeekly?.deliverable_text ?? "";
  const weekDone = weekDoneDraft ?? Boolean(summary.activeWeekly?.done);

  const clearSessionForm = () => {
    setDeliverable("");
    setNotes("");
    setMinutes("60");
    setShowNotes(false);
  };

  const handleSaveSession = () => {
    const parsedMin = Number(minutes) || 0;
    if (!deliverable.trim() && !notes.trim() && parsedMin <= 0) return;
    void persist(
      () => {
        addSoftwareSession({
          date: today,
          minutes: parsedMin,
          deliverable: deliverable.trim() || `Bloque de ${dynLabel.toLowerCase()}`,
          notes: notes.trim(),
        });
      },
      "Sesión guardada en la nube.",
      { clear: clearSessionForm }
    );
  };

  const handleToggleActiveGoal = () => {
    if (!summary.activeWeekly) return;
    const nextDone = !summary.activeWeekly.done;
    void persist(
      () => {
        saveSoftwareWeekly({
          week_start: week,
          deliverable_text: summary.activeWeekly!.deliverable_text,
          done: nextDone,
        });
      },
      nextDone ? "Meta semanal completada." : "Meta semanal marcada en curso.",
      {
        clear: () => {
          setWeekDoneDraft(null);
        },
      }
    );
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      <PageHeader
        title={isDefaultSoftware ? "Software e ingeniería" : dynLabel}
        subtitle={`Semana ${weekLabel(week)}`}
      />

      {/* 1. Consulta inmediata: KPIs de la semana + meta activa */}
      <GlassCard className="border-primary/35 space-y-3">
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-xl border border-line bg-surface-soft/55 px-2.5 py-2">
            <p className="text-[10px] uppercase tracking-wider text-subtle">Esta semana</p>
            <p className="text-lg font-bold text-primary-bright tabular-nums mt-0.5">
              {formatMinutesCompact(summary.weekMinutes)}
            </p>
          </div>
          <div className="rounded-xl border border-line bg-surface-soft/55 px-2.5 py-2">
            <p className="text-[10px] uppercase tracking-wider text-subtle">Hoy</p>
            <p className="text-lg font-bold text-ink tabular-nums mt-0.5">
              {formatMinutesCompact(summary.todayMinutes)}
            </p>
          </div>
          <div className="rounded-xl border border-line bg-surface-soft/55 px-2.5 py-2">
            <p className="text-[10px] uppercase tracking-wider text-subtle">Sesiones</p>
            <p className="text-lg font-bold text-ink tabular-nums mt-0.5">
              {summary.weekSessionCount}
              <span className="text-[11px] font-normal text-subtle ml-1">
                /{summary.totalSessionCount}
              </span>
            </p>
          </div>
        </div>

        {summary.activeWeekly && summary.activeWeekly.deliverable_text.trim() ? (
          <div className="rounded-xl border border-line bg-surface-soft/45 px-3 py-2.5 flex items-start justify-between gap-2.5">
            <div className="flex items-start gap-2 min-w-0">
              <Target size={15} className="mt-0.5 shrink-0 text-primary-bright" />
              <div className="min-w-0">
                <p className="text-[10px] uppercase tracking-wider text-subtle font-semibold">
                  Meta semanal activa
                </p>
                <p
                  className={`text-sm leading-snug mt-0.5 ${
                    summary.activeWeekly.done ? "line-through text-muted" : "text-ink font-medium"
                  }`}
                >
                  {summary.activeWeekly.deliverable_text}
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={handleToggleActiveGoal}
              className={`shrink-0 inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition active:scale-95 ${
                summary.activeWeekly.done
                  ? "border-primary/45 bg-primary/15 text-primary-bright"
                  : "border-line bg-surface-raised text-muted hover:text-ink"
              }`}
            >
              {summary.activeWeekly.done ? (
                <>
                  <Check size={12} strokeWidth={2.5} />
                  Lista
                </>
              ) : (
                <>
                  <Circle size={12} />
                  En curso
                </>
              )}
            </button>
          </div>
        ) : (
          <p className="text-xs text-subtle flex items-center gap-1.5">
            <Target size={13} className="text-primary-bright shrink-0" />
            Define tu meta semanal abajo para tener foco claro toda la semana.
          </p>
        )}
      </GlassCard>

      {/* 1.5. Plan de Acción por Activos (comercial + técnico + desbloqueo Entrega B) */}
      <AssetActionPlanPanel />

      {/* 2. Registro rápido de sesión */}
      <GlassCard className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-ink flex items-center gap-1.5">
            <Clock size={14} className="text-primary-bright" />
            Registrar sesión
          </h2>
          <span className="text-[11px] text-subtle">{today}</span>
        </div>

        <div className="space-y-1.5">
          <span className="text-xs text-muted">Duración rápida</span>
          <div className="flex flex-wrap items-center gap-1.5">
            {DURATION_PRESETS.map((preset) => {
              const active = Number(minutes) === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setMinutes(String(preset))}
                  className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition active:scale-95 ${
                    active
                      ? "border-primary bg-primary text-on-primary"
                      : "border-line bg-surface-soft text-muted hover:text-ink"
                  }`}
                >
                  {preset} min
                </button>
              );
            })}
            <input
              type="number"
              min={1}
              max={600}
              value={minutes}
              onChange={(e) => setMinutes(e.target.value)}
              aria-label="Minutos personalizados"
              className="input-field !w-20 !py-1.5 text-xs text-center tabular-nums"
            />
          </div>
        </div>

        <TextInput
          label={isDefaultSoftware ? "Entregable / qué construí" : "Entregable / qué logré"}
          value={deliverable}
          onChange={setDeliverable}
          placeholder="Ej. Auth, pantalla de progreso, endpoint API…"
        />

        {showNotes ? (
          <TextArea
            label="Notas (opcional)"
            value={notes}
            onChange={setNotes}
            rows={2}
            placeholder="Decisiones técnicas, bloqueos o siguiente paso…"
          />
        ) : (
          <button
            type="button"
            onClick={() => setShowNotes(true)}
            className="text-xs text-primary-bright hover:underline"
          >
            + Agregar notas opcionales
          </button>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          <PrimaryButton disabled={busy} onClick={handleSaveSession} className="w-full sm:w-auto">
            {busy ? "Guardando…" : "Guardar sesión"}
          </PrimaryButton>
        </div>
        <SaveBanner msg={msg} busy={busy} />
      </GlassCard>

      {/* 3. Historial de sesiones SIEMPRE visible y legible en todos los temas */}
      <GlassCard className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm sm:text-base font-semibold text-ink">Sesiones guardadas</h2>
          <span className="tag tag--accent">{summary.totalSessionCount}</span>
        </div>
        {summary.sortedSessions.length === 0 ? (
          <p className="text-sm text-subtle text-center py-4 border border-dashed border-line rounded-xl">
            Aún no hay sesiones. Registra la primera arriba.
          </p>
        ) : (
          <ul className="space-y-2.5 max-h-80 overflow-y-auto pr-0.5">
            {summary.sortedSessions.map((s) => (
              <li
                key={s.id}
                className="rounded-xl border border-line bg-surface-soft/55 px-3 py-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-primary-bright tabular-nums">
                    {formatMinutesCompact(s.minutes)}
                  </span>
                  <span className="text-[11px] text-subtle tabular-nums">{s.date}</span>
                </div>
                {s.deliverable && (
                  <p className="text-sm text-ink font-medium mt-1 leading-snug">{s.deliverable}</p>
                )}
                {s.notes && (
                  <p className="text-xs text-muted mt-1 whitespace-pre-wrap leading-relaxed">
                    {s.notes}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </GlassCard>

      {/* 4. Editor de meta semanal */}
      <GlassCard className="space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-ink">Meta semanal</h2>
          <p className="text-xs text-subtle">{weekLabel(week)}</p>
        </div>
        <TextArea
          label="Qué debe funcionar esta semana"
          value={weekText}
          onChange={(v) => setWeekTextDraft(v)}
          rows={2}
          placeholder="Ej. Cerrar flujo móvil de notificaciones y deploy estable…"
        />
        <label className="flex items-center gap-2 text-sm text-ink cursor-pointer">
          <input
            type="checkbox"
            checked={weekDone}
            onChange={(e) => setWeekDoneDraft(e.target.checked)}
            className="accent-primary"
          />
          Completada
        </label>
        <PrimaryButton
          disabled={busy || !weekText.trim()}
          className="w-full sm:w-auto"
          onClick={() =>
            void persist(
              () => {
                saveSoftwareWeekly({
                  week_start: week,
                  deliverable_text: weekText.trim(),
                  done: weekDone,
                });
              },
              "Meta semanal guardada.",
              {
                clear: () => {
                  setWeekTextDraft(null);
                  setWeekDoneDraft(null);
                },
              }
            )
          }
        >
          {busy ? "Guardando…" : "Guardar meta semanal"}
        </PrimaryButton>
      </GlassCard>

      {/* 5. Historial de metas semanales */}
      <GlassCard className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm sm:text-base font-semibold text-ink">Metas semanales</h2>
          <span className="rounded-full border border-line bg-surface-soft px-2 py-0.5 text-xs text-muted tabular-nums">
            {summary.sortedWeekly.length}
          </span>
        </div>
        {summary.sortedWeekly.length === 0 ? (
          <p className="text-sm text-subtle text-center py-4">Sin metas semanales aún.</p>
        ) : (
          <ul className="space-y-2.5 max-h-64 overflow-y-auto pr-0.5">
            {summary.sortedWeekly.map((w) => (
              <li
                key={w.id || w.week_start}
                className="rounded-xl border border-line bg-surface-soft/55 px-3 py-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-subtle">{weekLabel(w.week_start)}</span>
                  <span className={w.done ? "tag tag--ok" : "tag tag--muted"}>
                    {w.done ? "Completada" : "En curso"}
                  </span>
                </div>
                <p className="text-sm text-ink mt-1 whitespace-pre-wrap leading-snug">
                  {w.deliverable_text}
                </p>
              </li>
            ))}
          </ul>
        )}
      </GlassCard>

      {/* 6. Ruta 90 días (colapsable para no saturar móvil) */}
      <GlassCard className="space-y-2">
        <button
          type="button"
          onClick={() => setRouteOpen((v) => !v)}
          className="flex w-full items-center justify-between gap-2 text-left"
          aria-expanded={routeOpen}
        >
          <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink">
            <Code2 size={14} className="text-primary-bright" />
            {isDefaultSoftware ? "Ruta 90 días (stack / meta)" : "Ruta 90 días (meta / plan)"}
          </span>
          <ChevronDown
            size={15}
            className={`text-muted transition-transform ${routeOpen ? "rotate-180" : ""}`}
          />
        </button>
        {!routeOpen && data.profile.settings.software_route?.trim() && (
          <p className="text-xs text-muted truncate">{data.profile.settings.software_route}</p>
        )}
        {routeOpen && (
          <div className="pt-1">
            <TextInput
              label="Stack o meta de 90 días"
              value={data.profile.settings.software_route}
              onChange={(v) => updateSettings({ software_route: v })}
              placeholder="Ej. Next.js full-stack, Python backend…"
            />
          </div>
        )}
      </GlassCard>
    </div>
  );
}
