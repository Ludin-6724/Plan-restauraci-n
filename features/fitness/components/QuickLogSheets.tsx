"use client";

import { useState } from "react";
import {
  Bike,
  Check,
  ChevronDown,
  ChevronUp,
  Dumbbell,
  Footprints,
  Sparkles,
  Wind,
  Zap,
} from "lucide-react";
import { SlideSheet } from "@/components/ui/SlideSheet";
import { PrimaryButton } from "@/components/ui/Glass";
import type {
  CalisthenicsFocus,
  ExerciseDiscipline,
  ExerciseLog,
  MtbRideType,
  MtbTerrain,
  WeightUnit,
} from "@/lib/types";
import {
  displayWeightValue,
  formatWeight,
  formatWeightDelta,
  lbToKg,
} from "../engine/body-metrics";

const INTENSITY_PRESETS: { label: string; rpe: number }[] = [
  { label: "Suave", rpe: 4 },
  { label: "Moderado", rpe: 6 },
  { label: "Duro", rpe: 8 },
  { label: "Máximo", rpe: 9 },
];

const MTB_RIDE_TYPES: { id: MtbRideType; label: string }[] = [
  { id: "zone2", label: "Base Zona 2" },
  { id: "trail", label: "Sendero" },
  { id: "intervals", label: "Intervalos" },
  { id: "long_ride", label: "Fondo largo" },
  { id: "tech", label: "Técnico" },
];

const MTB_TERRAINS: { id: MtbTerrain; label: string }[] = [
  { id: "sendero", label: "Sendero" },
  { id: "pista", label: "Pista" },
  { id: "tecnico", label: "Técnico" },
  { id: "mixto", label: "Mixto" },
];

export function QuickMtbSheet({
  open,
  busy,
  lastMtbRide,
  onClose,
  onSave,
}: {
  open: boolean;
  busy: boolean;
  lastMtbRide?: ExerciseLog;
  onClose: () => void;
  onSave: (payload: {
    minutes: number;
    distanceKm: number;
    elevationM: number;
    rpe: number;
    rideType: MtbRideType;
    terrain: MtbTerrain;
    notes: string;
  }) => void;
}) {
  const [distance, setDistance] = useState(
    String(lastMtbRide?.details?.mtb?.distance_km ?? 18)
  );
  const [elevation, setElevation] = useState(
    String(lastMtbRide?.details?.mtb?.elevation_m ?? 380)
  );
  const [minutes, setMinutes] = useState(String(lastMtbRide?.minutes || 65));
  const [rpe, setRpe] = useState(lastMtbRide?.rpe || 7);
  const [rideType, setRideType] = useState<MtbRideType>(
    lastMtbRide?.details?.mtb?.ride_type ?? "trail"
  );
  const [terrain, setTerrain] = useState<MtbTerrain>(
    lastMtbRide?.details?.mtb?.terrain ?? "sendero"
  );
  const [notes, setNotes] = useState("");
  const [showMore, setShowMore] = useState(false);

  const submit = () => {
    onSave({
      minutes: Math.max(1, Number(minutes) || 45),
      distanceKm: Math.max(0, Number(distance.replace(",", ".")) || 0),
      elevationM: Math.max(0, Math.round(Number(elevation) || 0)),
      rpe,
      rideType,
      terrain,
      notes: notes.trim(),
    });
    setNotes("");
    onClose();
  };

  return (
    <SlideSheet
      open={open}
      title="Registrar salida MTB"
      subtitle="Distancia, desnivel y esfuerzo"
      onClose={onClose}
      footer={
        <PrimaryButton disabled={busy} onClick={submit} className="w-full min-h-12 text-base">
          <Check size={18} />
          {busy ? "Guardando…" : "Guardar rodada"}
        </PrimaryButton>
      }
    >
      {/* 1-tap repeat last ride */}
      {lastMtbRide?.details?.mtb && (
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            onSave({
              minutes: lastMtbRide.minutes || 60,
              distanceKm: lastMtbRide.details!.mtb!.distance_km,
              elevationM: lastMtbRide.details!.mtb!.elevation_m,
              rpe: lastMtbRide.rpe || 7,
              rideType: lastMtbRide.details!.mtb!.ride_type,
              terrain: lastMtbRide.details!.mtb!.terrain,
              notes: "",
            });
            onClose();
          }}
          className="w-full flex items-center justify-between gap-2 rounded-2xl border border-info-line bg-info-soft px-4 py-3 text-left transition hover:brightness-105"
        >
          <div className="min-w-0">
            <p className="text-xs font-semibold text-info inline-flex items-center gap-1">
              <Zap size={13} aria-hidden="true" /> Repetir en 1 toque
            </p>
            <p className="text-sm font-semibold text-ink truncate">
              {lastMtbRide.details.mtb.distance_km} km · +{lastMtbRide.details.mtb.elevation_m} m ·{" "}
              {lastMtbRide.minutes} min
            </p>
          </div>
          <Bike size={18} className="text-info shrink-0" aria-hidden="true" />
        </button>
      )}

      {/* Primary 2 metrics */}
      <div className="grid grid-cols-2 gap-3">
        <label className="block space-y-1.5">
          <span className="text-sm font-medium text-ink">Distancia (km)</span>
          <input
            type="number"
            inputMode="decimal"
            step="0.1"
            min="0"
            value={distance}
            onChange={(e) => setDistance(e.target.value)}
            className="input-field min-h-12 text-lg font-mono font-semibold"
          />
        </label>
        <label className="block space-y-1.5">
          <span className="text-sm font-medium text-ink">Desnivel (+m)</span>
          <input
            type="number"
            inputMode="numeric"
            step="10"
            min="0"
            value={elevation}
            onChange={(e) => setElevation(e.target.value)}
            className="input-field min-h-12 text-lg font-mono font-semibold"
          />
        </label>
      </div>

      {/* Duration + presets */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium text-ink">Tiempo (minutos)</span>
          <div className="flex items-center gap-1.5">
            {[45, 60, 90, 120].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMinutes(String(m))}
                className={`min-h-8 rounded-lg border px-2.5 text-xs font-mono font-semibold transition ${
                  Number(minutes) === m
                    ? "border-primary bg-primary text-on-primary"
                    : "border-line bg-sunken text-muted hover:text-ink"
                }`}
              >
                {m}m
              </button>
            ))}
          </div>
        </div>
        <input
          type="number"
          inputMode="numeric"
          min="1"
          max="600"
          value={minutes}
          onChange={(e) => setMinutes(e.target.value)}
          className="input-field min-h-12 text-lg font-mono font-semibold"
        />
      </div>

      {/* Simple 4-level human intensity */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium text-ink">¿Qué tan exigente fue?</span>
          <span className="text-xs font-mono text-primary-bright">RPE {rpe}/10</span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {INTENSITY_PRESETS.map((opt) => {
            const active =
              (opt.rpe === 4 && rpe <= 4) ||
              (opt.rpe === 6 && rpe >= 5 && rpe <= 6) ||
              (opt.rpe === 8 && rpe >= 7 && rpe <= 8) ||
              (opt.rpe === 9 && rpe >= 9);
            return (
              <button
                key={opt.label}
                type="button"
                onClick={() => setRpe(opt.rpe)}
                className={`min-h-11 rounded-xl border text-sm font-semibold transition ${
                  active
                    ? "border-primary bg-primary text-on-primary"
                    : "border-line bg-sunken text-ink hover:border-line-strong"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Collapsible optional details */}
      <div className="rounded-xl border border-line bg-sunken/70 p-3 space-y-3">
        <button
          type="button"
          onClick={() => setShowMore((v) => !v)}
          className="w-full flex items-center justify-between text-sm font-medium text-muted hover:text-ink"
        >
          <span>Más detalles (tipo, terreno, notas)</span>
          {showMore ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>

        {showMore && (
          <div className="space-y-3 pt-1">
            <div className="space-y-1.5">
              <span className="text-xs font-medium text-muted">Tipo de rodada</span>
              <div className="flex flex-wrap gap-1.5">
                {MTB_RIDE_TYPES.map((rt) => (
                  <button
                    key={rt.id}
                    type="button"
                    onClick={() => setRideType(rt.id)}
                    className={`min-h-9 rounded-full border px-3 text-xs font-semibold transition ${
                      rideType === rt.id
                        ? "border-info bg-info-solid text-on-solid"
                        : "border-line bg-surface-raised text-muted hover:text-ink"
                    }`}
                  >
                    {rt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-xs font-medium text-muted">Terreno</span>
              <div className="flex flex-wrap gap-1.5">
                {MTB_TERRAINS.map((tr) => (
                  <button
                    key={tr.id}
                    type="button"
                    onClick={() => setTerrain(tr.id)}
                    className={`min-h-9 rounded-full border px-3 text-xs font-semibold transition ${
                      terrain === tr.id
                        ? "border-primary bg-primary text-on-primary"
                        : "border-line bg-surface-raised text-muted hover:text-ink"
                    }`}
                  >
                    {tr.label}
                  </button>
                ))}
              </div>
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-muted">Notas</span>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ej. Subida larga al mirador"
                className="input-field min-h-11 text-sm"
              />
            </label>
          </div>
        )}
      </div>

      <p className="text-xs text-muted flex items-start gap-1.5 px-1">
        <Sparkles size={14} className="text-primary-bright shrink-0 mt-0.5" aria-hidden="true" />
        <span>
          Tip: también puedes subir tu captura de Strava directo a Colibrí y llena km, desnivel y pulso solo.
        </span>
      </p>
    </SlideSheet>
  );
}

export function QuickWeightSheet({
  open,
  busy,
  unit,
  currentWeightKg,
  delta30dKg,
  onToggleUnit,
  onClose,
  onSave,
}: {
  open: boolean;
  busy: boolean;
  unit: WeightUnit;
  currentWeightKg: number | null;
  delta30dKg: number | null;
  onToggleUnit: (next: WeightUnit) => void;
  onClose: () => void;
  onSave: (weightKg: number, notes: string) => void;
}) {
  const [rawWeight, setRawWeight] = useState(
    currentWeightKg !== null ? String(displayWeightValue(currentWeightKg, unit)) : ""
  );
  const [notes, setNotes] = useState("");

  const parsed = Number(rawWeight.replace(",", "."));
  const weightKg =
    Number.isFinite(parsed) && parsed > 0
      ? unit === "lb"
        ? lbToKg(parsed)
        : Math.round(parsed * 100) / 100
      : 0;
  const valid = weightKg >= 25 && weightKg <= 300;

  const submit = () => {
    if (!valid) return;
    onSave(weightKg, notes.trim());
    setNotes("");
    onClose();
  };

  return (
    <SlideSheet
      open={open}
      title="Registrar peso actual"
      subtitle={
        currentWeightKg !== null
          ? `Último: ${formatWeight(currentWeightKg, unit)}${
              delta30dKg !== null ? ` (${formatWeightDelta(delta30dKg, unit)} en 30d)` : ""
            }`
          : "Seguimiento para fuerza relativa y subidas MTB"
      }
      onClose={onClose}
      footer={
        <PrimaryButton
          disabled={busy || !valid}
          onClick={submit}
          className="w-full min-h-12 text-base"
        >
          <Check size={18} />
          {busy ? "Guardando…" : "Guardar peso"}
        </PrimaryButton>
      }
    >
      <div className="grid grid-cols-2 gap-2">
        {(["lb", "kg"] as WeightUnit[]).map((u) => (
          <button
            key={u}
            type="button"
            onClick={() => {
              if (u !== unit && valid) {
                setRawWeight(String(displayWeightValue(weightKg, u)));
              }
              onToggleUnit(u);
            }}
            className={`min-h-11 rounded-xl border text-sm font-mono font-semibold transition ${
              unit === u
                ? "border-primary bg-primary text-on-primary"
                : "border-line bg-sunken text-muted hover:text-ink"
            }`}
          >
            {u === "lb" ? "Libras (lb)" : "Kilos (kg)"}
          </button>
        ))}
      </div>

      <label className="block space-y-2 pt-1">
        <span className="text-sm font-medium text-ink">Tu peso de hoy ({unit})</span>
        <input
          type="number"
          inputMode="decimal"
          step="0.1"
          min="30"
          max="600"
          value={rawWeight}
          onChange={(e) => setRawWeight(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && valid) submit();
          }}
          placeholder={unit === "lb" ? "Ej. 165.0" : "Ej. 75.0"}
          className="input-field min-h-14 text-center text-3xl font-bold font-mono"
        />
      </label>

      <label className="block space-y-1.5">
        <span className="text-sm font-medium text-muted">Nota opcional</span>
        <input
          type="text"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Ej. En ayunas / después de rodada"
          className="input-field min-h-11 text-sm"
        />
      </label>
    </SlideSheet>
  );
}

export function QuickActivitySheet({
  open,
  busy,
  onClose,
  onSave,
}: {
  open: boolean;
  busy: boolean;
  onClose: () => void;
  onSave: (payload: {
    discipline: ExerciseDiscipline;
    focus?: CalisthenicsFocus;
    minutes: number;
    rpe: number;
    notes: string;
  }) => void;
}) {
  const [discipline, setDiscipline] = useState<ExerciseDiscipline>("calisthenics");
  const [focus, setFocus] = useState<CalisthenicsFocus>("full_body");
  const [minutes, setMinutes] = useState("30");
  const [rpe, setRpe] = useState(6);
  const [notes, setNotes] = useState("");

  const submit = () => {
    onSave({
      discipline,
      focus: discipline === "calisthenics" ? focus : discipline === "mobility" ? "mobility" : undefined,
      minutes: Math.max(1, Number(minutes) || 20),
      rpe,
      notes: notes.trim(),
    });
    setNotes("");
    onClose();
  };

  return (
    <SlideSheet
      open={open}
      title="Registrar otra actividad"
      subtitle="Calistenia libre, movilidad o caminata"
      onClose={onClose}
      footer={
        <PrimaryButton disabled={busy} onClick={submit} className="w-full min-h-12 text-base">
          <Check size={18} />
          {busy ? "Guardando…" : "Guardar sesión"}
        </PrimaryButton>
      }
    >
      <div className="grid grid-cols-3 gap-2">
        {(
          [
            { id: "calisthenics", label: "Calistenia", icon: Dumbbell, mins: "35" },
            { id: "mobility", label: "Movilidad", icon: Wind, mins: "20" },
            { id: "walk", label: "Caminata", icon: Footprints, mins: "25" },
          ] as const
        ).map((opt) => {
          const Icon = opt.icon;
          const active = discipline === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                setDiscipline(opt.id);
                setMinutes(opt.mins);
              }}
              className={`flex flex-col items-center justify-center gap-1.5 rounded-2xl border py-3 px-2 text-xs font-semibold transition ${
                active
                  ? "border-primary bg-primary text-on-primary"
                  : "border-line bg-sunken text-ink hover:border-line-strong"
              }`}
            >
              <Icon size={18} aria-hidden="true" />
              {opt.label}
            </button>
          );
        })}
      </div>

      {discipline === "calisthenics" && (
        <div className="space-y-1.5">
          <span className="text-sm font-medium text-ink">Enfoque</span>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: "push", label: "Empuje" },
                { id: "pull", label: "Tirón" },
                { id: "legs_core", label: "Pierna + Core" },
                { id: "full_body", label: "Full Body" },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFocus(f.id)}
                className={`min-h-10 rounded-full border px-3.5 text-xs font-semibold transition ${
                  focus === f.id
                    ? "border-primary bg-primary text-on-primary"
                    : "border-line bg-sunken text-muted hover:text-ink"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium text-ink">Minutos</span>
          <div className="flex gap-1.5">
            {[15, 25, 35, 45].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMinutes(String(m))}
                className={`min-h-8 rounded-lg border px-2.5 text-xs font-mono font-semibold ${
                  Number(minutes) === m
                    ? "border-primary bg-primary text-on-primary"
                    : "border-line bg-sunken text-muted"
                }`}
              >
                {m}m
              </button>
            ))}
          </div>
        </div>
        <input
          type="number"
          inputMode="numeric"
          min="1"
          max="300"
          value={minutes}
          onChange={(e) => setMinutes(e.target.value)}
          className="input-field min-h-12 text-lg font-mono font-semibold"
        />
      </div>

      <div className="space-y-2">
        <span className="text-sm font-medium text-ink">Esfuerzo</span>
        <div className="grid grid-cols-2 gap-2">
          {INTENSITY_PRESETS.map((opt) => (
            <button
              key={opt.label}
              type="button"
              onClick={() => setRpe(opt.rpe)}
              className={`min-h-11 rounded-xl border text-sm font-semibold transition ${
                rpe === opt.rpe
                  ? "border-primary bg-primary text-on-primary"
                  : "border-line bg-sunken text-ink"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <label className="block space-y-1">
        <span className="text-sm font-medium text-muted">Notas (opcional)</span>
        <input
          type="text"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Ej. Buena movilidad de cadera"
          className="input-field min-h-11 text-sm"
        />
      </label>
    </SlideSheet>
  );
}
