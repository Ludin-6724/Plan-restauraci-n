"use client";

import { useState } from "react";
import { CalendarPlus, Check, Flag, Minus, Plus } from "lucide-react";
import { SlideSheet } from "@/components/ui/SlideSheet";
import { PrimaryButton } from "@/components/ui/Glass";
import type {
  FitnessEquipment,
  FitnessProfile,
  FitnessRaceGoal,
  FitnessSplitMode,
  WeightUnit,
} from "@/lib/types";
import type { CalendarRaceCandidate } from "../engine/race-readiness";

const SPLIT_OPTIONS: { id: FitnessSplitMode; label: string; desc: string }[] = [
  { id: "hybrid_ppl", label: "Empuje / Tirón / Pierna", desc: "3 bloques de fuerza + Post-MTB" },
  { id: "hybrid_ul", label: "Superior / Inferior", desc: "Alterna tren superior y piernas" },
  { id: "full_body", label: "Full Body Híbrido", desc: "Ideal si haces 3+ rodadas MTB por semana" },
];

const EQUIPMENT_OPTIONS: { key: keyof FitnessEquipment; label: string }[] = [
  { key: "pullup_bar", label: "Barra de dominadas" },
  { key: "dip_bars", label: "Paralelas / fondos" },
  { key: "rings", label: "Anillas" },
  { key: "bands", label: "Bandas elásticas" },
];

export interface RaceFormPayload {
  id?: string;
  title: string;
  race_date: string;
  target_distance_km: number;
  target_elevation_m: number;
  location: string;
  notes: string;
  calendar_event_id: string | null;
}

export function PlanSettingsSheet({
  open,
  initialSection = "plan",
  profile,
  activeRace,
  calendarCandidates,
  prefillCandidate,
  syncingCalendar,
  onClose,
  onUpdateProfile,
  onSaveRace,
  onDeleteRace,
}: {
  open: boolean;
  initialSection?: "plan" | "race";
  profile: FitnessProfile;
  activeRace: FitnessRaceGoal | null;
  calendarCandidates: CalendarRaceCandidate[];
  prefillCandidate?: CalendarRaceCandidate | null;
  syncingCalendar: boolean;
  onClose: () => void;
  onUpdateProfile: (patch: Partial<FitnessProfile>) => void;
  onSaveRace: (payload: RaceFormPayload) => Promise<void>;
  onDeleteRace: (id: string) => void;
}) {
  const [section, setSection] = useState<"plan" | "race">(initialSection);
  const weightUnit: WeightUnit = profile.weight_unit ?? "lb";

  // Seed race inputs from prefillCandidate or activeRace
  const defaultFutureDate = () => {
    const dt = new Date();
    dt.setDate(dt.getDate() + 35);
    return dt.toISOString().slice(0, 10);
  };

  const [raceTitle, setRaceTitle] = useState(
    prefillCandidate?.title ?? activeRace?.title ?? ""
  );
  const [raceDate, setRaceDate] = useState(
    prefillCandidate?.date ?? activeRace?.race_date ?? defaultFutureDate()
  );
  const [raceDistKm, setRaceDistKm] = useState(
    String(
      prefillCandidate
        ? prefillCandidate.inferredDistanceKm || 45
        : activeRace?.target_distance_km ?? 50
    )
  );
  const [raceElevM, setRaceElevM] = useState(
    String(
      prefillCandidate
        ? prefillCandidate.inferredElevationM || 1000
        : activeRace?.target_elevation_m ?? 1400
    )
  );
  const [raceLocation, setRaceLocation] = useState(
    prefillCandidate?.location ?? activeRace?.location ?? ""
  );
  const [raceNotes, setRaceNotes] = useState(
    prefillCandidate?.notes ?? activeRace?.notes ?? ""
  );
  const [linkedCalEventId, setLinkedCalEventId] = useState<string | null>(
    prefillCandidate?.eventId ?? activeRace?.calendar_event_id ?? null
  );

  const applyCandidate = (cand: CalendarRaceCandidate) => {
    setRaceTitle(cand.title);
    setRaceDate(cand.date);
    setRaceDistKm(String(cand.inferredDistanceKm || 45));
    setRaceElevM(String(cand.inferredElevationM || 1000));
    setRaceLocation(cand.location);
    setRaceNotes(cand.notes);
    setLinkedCalEventId(cand.eventId);
  };

  const handleSubmitRace = async () => {
    const cleanTitle = raceTitle.trim();
    if (!cleanTitle || !raceDate) return;
    await onSaveRace({
      id: prefillCandidate ? undefined : activeRace?.id,
      title: cleanTitle,
      race_date: raceDate,
      target_distance_km: Math.max(0, Number(raceDistKm) || 0),
      target_elevation_m: Math.max(0, Math.round(Number(raceElevM) || 0)),
      location: raceLocation.trim(),
      notes: raceNotes.trim(),
      calendar_event_id: linkedCalEventId,
    });
    onClose();
  };

  return (
    <SlideSheet
      open={open}
      title="Ajustar mi plan"
      subtitle="Equipo, rotación semanal y metas MTB"
      onClose={onClose}
      footer={
        section === "race" ? (
          <div className="flex items-center justify-between gap-3">
            {activeRace && !prefillCandidate ? (
              <button
                type="button"
                onClick={() => {
                  onDeleteRace(activeRace.id);
                  onClose();
                }}
                className="min-h-11 px-2 text-xs font-medium text-danger-text hover:underline"
              >
                Eliminar meta
              </button>
            ) : (
              <span className="text-xs text-subtle">Aviso push 24h antes</span>
            )}
            <PrimaryButton
              disabled={syncingCalendar || !raceTitle.trim() || !raceDate}
              onClick={() => void handleSubmitRace()}
              className="min-h-12 px-5 text-sm"
            >
              <Check size={16} />
              {syncingCalendar ? "Guardando…" : "Guardar y agendar"}
            </PrimaryButton>
          </div>
        ) : (
          <PrimaryButton onClick={onClose} className="w-full min-h-12 text-sm">
            Listo
          </PrimaryButton>
        )
      }
    >
      {/* Simple 2-option section switch inside settings */}
      <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-line bg-sunken p-1">
        <button
          type="button"
          onClick={() => setSection("plan")}
          className={`min-h-10 rounded-xl text-sm font-semibold transition ${
            section === "plan"
              ? "bg-primary text-on-primary"
              : "text-muted hover:text-ink"
          }`}
        >
          Mi equipo y plan
        </button>
        <button
          type="button"
          onClick={() => setSection("race")}
          className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl text-sm font-semibold transition ${
            section === "race"
              ? "bg-primary text-on-primary"
              : "text-muted hover:text-ink"
          }`}
        >
          <Flag size={14} aria-hidden="true" />
          Competencia MTB
        </button>
      </div>

      {section === "plan" ? (
        <div className="space-y-5 pt-1">
          {/* Equipment */}
          <section className="space-y-2.5">
            <div>
              <h3 className="text-sm font-semibold text-ink">Tu equipo disponible</h3>
              <p className="text-xs text-muted">
                Los ejercicios de calistenia se adaptan automáticamente a lo que tengas.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="flex min-h-11 items-center justify-between rounded-xl border border-success-line bg-success-soft px-3.5 text-sm font-medium text-primary-bright">
                <span>Suelo / casa</span>
                <span className="text-xs">Siempre</span>
              </div>
              {EQUIPMENT_OPTIONS.map((eq) => {
                const enabled = profile.equipment[eq.key];
                return (
                  <button
                    key={eq.key}
                    type="button"
                    aria-pressed={enabled}
                    onClick={() =>
                      onUpdateProfile({
                        equipment: { ...profile.equipment, [eq.key]: !enabled },
                      })
                    }
                    className={`flex min-h-11 items-center justify-between rounded-xl border px-3.5 text-sm font-medium transition ${
                      enabled
                        ? "border-primary bg-primary text-on-primary"
                        : "border-line bg-surface-soft text-ink hover:border-primary-bright"
                    }`}
                  >
                    <span>{eq.label}</span>
                    <span>{enabled ? "✓" : "+"}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Split Mode */}
          <section className="space-y-2.5">
            <div>
              <h3 className="text-sm font-semibold text-ink">Rotación semanal</h3>
              <p className="text-xs text-muted">
                Cómo alternan tus bloques de calistenia entre salidas MTB.
              </p>
            </div>
            <div className="space-y-2">
              {SPLIT_OPTIONS.map((sp) => {
                const active = profile.split_mode === sp.id;
                return (
                  <button
                    key={sp.id}
                    type="button"
                    onClick={() =>
                      onUpdateProfile({ split_mode: sp.id, rotation_offset: 0 })
                    }
                    className={`w-full rounded-xl border p-3.5 text-left transition ${
                      active
                        ? "border-primary bg-primary/14"
                        : "border-line bg-sunken hover:border-line-strong"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-ink">{sp.label}</span>
                      {active && (
                        <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-on-primary">
                          Activo
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-muted">{sp.desc}</p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Weekly goal & Weight Unit */}
          <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-xl border border-line bg-sunken p-3.5 space-y-2">
              <p className="text-xs font-semibold text-muted">Meta de días por semana</p>
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  aria-label="Reducir meta semanal"
                  onClick={() =>
                    onUpdateProfile({
                      weekly_goal_sessions: Math.max(1, profile.weekly_goal_sessions - 1),
                    })
                  }
                  className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-surface-raised text-ink"
                >
                  <Minus size={16} />
                </button>
                <span className="text-xl font-bold font-mono text-ink">
                  {profile.weekly_goal_sessions} días
                </span>
                <button
                  type="button"
                  aria-label="Aumentar meta semanal"
                  onClick={() =>
                    onUpdateProfile({
                      weekly_goal_sessions: Math.min(7, profile.weekly_goal_sessions + 1),
                    })
                  }
                  className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-surface-raised text-ink"
                >
                  <Plus size={16} />
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-line bg-sunken p-3.5 space-y-2">
              <p className="text-xs font-semibold text-muted">Unidad de peso</p>
              <div className="grid grid-cols-2 gap-2">
                {(["lb", "kg"] as WeightUnit[]).map((u) => (
                  <button
                    key={u}
                    type="button"
                    onClick={() => onUpdateProfile({ weight_unit: u })}
                    className={`min-h-11 rounded-xl border text-sm font-mono font-semibold transition ${
                      weightUnit === u
                        ? "border-primary bg-primary text-on-primary"
                        : "border-line bg-surface-raised text-muted hover:text-ink"
                    }`}
                  >
                    {u === "lb" ? "Libras (lb)" : "Kilos (kg)"}
                  </button>
                ))}
              </div>
            </div>
          </section>
        </div>
      ) : (
        <div className="space-y-4 pt-1">
          {calendarCandidates.length > 0 && !activeRace && (
            <div className="rounded-xl border border-info-line bg-info-soft p-3 space-y-2">
              <p className="text-xs font-semibold text-ink inline-flex items-center gap-1.5">
                <CalendarPlus size={14} className="text-info shrink-0" aria-hidden="true" />
                Encontramos en tu Calendario:
              </p>
              <div className="space-y-1.5">
                {calendarCandidates.map((c) => (
                  <button
                    key={c.eventId}
                    type="button"
                    onClick={() => applyCandidate(c)}
                    className="w-full rounded-xl border border-line bg-surface-raised px-3 py-2 text-left text-xs hover:border-primary-bright transition"
                  >
                    <p className="font-semibold text-ink">{c.title}</p>
                    <p className="text-muted">
                      {c.date}
                      {c.inferredDistanceKm > 0 ? ` · ${c.inferredDistanceKm} km` : ""}
                      {c.inferredElevationM > 0 ? ` · +${c.inferredElevationM} m` : ""}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}

          <label className="block space-y-1.5">
            <span className="text-sm font-medium text-ink">Nombre de la competencia o reto</span>
            <input
              type="text"
              value={raceTitle}
              onChange={(e) => setRaceTitle(e.target.value)}
              placeholder="Ej. Maratón MTB Tecpán 50K"
              className="input-field min-h-12 text-base"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-sm font-medium text-ink">Fecha de la competencia</span>
            <input
              type="date"
              value={raceDate}
              onChange={(e) => setRaceDate(e.target.value)}
              className="input-field min-h-12 text-base font-mono"
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1.5">
              <span className="text-sm font-medium text-ink">Distancia (km)</span>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="1"
                value={raceDistKm}
                onChange={(e) => setRaceDistKm(e.target.value)}
                className="input-field min-h-12 text-base font-mono"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-sm font-medium text-ink">Desnivel (+m)</span>
              <input
                type="number"
                inputMode="numeric"
                min="0"
                step="50"
                value={raceElevM}
                onChange={(e) => setRaceElevM(e.target.value)}
                className="input-field min-h-12 text-base font-mono"
              />
            </label>
          </div>

          <label className="block space-y-1.5">
            <span className="text-sm font-medium text-muted">Lugar (opcional)</span>
            <input
              type="text"
              value={raceLocation}
              onChange={(e) => setRaceLocation(e.target.value)}
              placeholder="Ej. Antigua / Chiquimula"
              className="input-field min-h-12 text-sm"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-sm font-medium text-muted">Nota personal (opcional)</span>
            <input
              type="text"
              value={raceNotes}
              onChange={(e) => setRaceNotes(e.target.value)}
              placeholder="Ej. Llegar fuerte en las subidas largas"
              className="input-field min-h-12 text-sm"
            />
          </label>
        </div>
      )}
    </SlideSheet>
  );
}
