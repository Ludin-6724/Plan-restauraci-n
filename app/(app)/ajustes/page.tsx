"use client";

import { useRef, useState } from "react";
import { useCloudStatus, useData } from "@/lib/data-context";
import { GlassCard, PageHeader, PrimaryButton, SecondaryButton, TextInput } from "@/components/ui/Glass";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { signOut } from "@/lib/supabase/auth";
import { SOUND_SCENES } from "@/components/forest/ForestAudio";
import { ThemePicker } from "@/components/theme/ThemePicker";
import { getPack } from "@/lib/packs";
import { FOCUS_AREAS, buildPlanSummary, type FocusId } from "@/lib/focus-areas";
import { AiUsagePanel } from "@/features/ai-agent/components/ai-usage-panel";
import { ColibriMemoryPanel } from "@/features/ai-agent/components/colibri-memory-panel";
import { InstallColibriAction } from "@/features/ai-agent/components/install-colibri-action";
import { InstallFinanceAppButton } from "@/features/finance-saas/components/InstallFinanceAppButton";
import { PushToggleCard } from "@/features/notifications/components/PushToggleCard";

const CLOUD_STATUS_LABELS: Record<
  "idle" | "syncing" | "saved" | "error" | "offline",
  { label: string; className: string }
> = {
  idle: { label: "Listo para sincronizar", className: "text-subtle" },
  syncing: { label: "Sincronizando…", className: "text-info" },
  saved: { label: "Sincronizado", className: "text-success" },
  error: { label: "Error al sincronizar", className: "text-danger-text" },
  offline: { label: "Sin conexión (solo local)", className: "text-warning" },
};

function clampPanicThreshold(value: number): number {
  if (!Number.isFinite(value)) return 7;
  return Math.min(10, Math.max(1, Math.round(value)));
}

export default function AjustesPage() {
  const { data, user, updateProfile, updateSettings, exportJson, importJson, resetAll, forceSync } =
    useData();
  const cloudStatus = useCloudStatus();
  const fileRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const supabaseOk = isSupabaseConfigured();
  const pack = getPack(data.profile.settings.content_pack_id);
  const focusAreas = (data.profile.settings.focus_areas || []) as FocusId[];
  const primaryFocus = data.profile.settings.primary_focus || "";
  const statusInfo = CLOUD_STATUS_LABELS[cloudStatus];

  const handleForceSync = async () => {
    setSyncing(true);
    setSyncFeedback(null);
    try {
      await forceSync();
      setSyncFeedback({ type: "ok", text: "Sincronizado con la nube." });
    } catch (err) {
      const detail =
        err instanceof Error && err.message
          ? err.message
          : "No se pudo completar la sincronización.";
      setSyncFeedback({ type: "error", text: `Error al sincronizar: ${detail}` });
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader title="Ajustes" subtitle="Perfil, tema y preferencias." />

      <div id="perfil">
      <GlassCard className="space-y-3">
        <h2 className="text-sm font-semibold text-ink">Perfil</h2>
        <TextInput label="Nombre" value={data.profile.name} onCommit={(v) => updateProfile({ name: v })} />
        <TextInput
          label="Inicio del plan"
          type="date"
          value={data.profile.plan_start_date}
          onChange={(v) => updateProfile({ plan_start_date: v })}
        />
        <TextInput
          label="Meta de hora de sueño"
          type="time"
          value={data.profile.settings.sleep_goal}
          onCommit={(v) => updateSettings({ sleep_goal: v })}
        />
        <PanicThresholdInput
          value={data.profile.settings.panic_skip_trade_threshold}
          onChange={(v) => updateSettings({ panic_skip_trade_threshold: v })}
        />
      </GlassCard>
      </div>

      <div id="tema">
      <GlassCard className="space-y-3">
        <h2 className="text-sm font-semibold text-ink">Apariencia</h2>
        <p className="text-xs text-subtle">
          Elige cómo se ve la app. Los cambios se aplican al instante.
        </p>
        <ThemePicker />
      </GlassCard>
      </div>

      <div id="instalar">
        <InstallFinanceAppButton variant="card" />
      </div>

      <div id="colibri">
        <InstallColibriAction variant="settings-card" />
      </div>

      <div id="notificaciones">
        <PushToggleCard />
      </div>

      <div id="memoria">
        <ColibriMemoryPanel />
      </div>

      <GlassCard className="space-y-3">
        <h2 className="text-sm font-semibold text-ink">Sesión</h2>
        {user ? (
          <>
            <p className="text-sm text-muted">
              Conectado: <span className="text-primary-bright">{user.email}</span>
            </p>
            <p className="text-xs text-subtle">
              Estado de nube:{" "}
              <span className={`font-medium ${statusInfo.className}`}>{statusInfo.label}</span>
            </p>
            <div className="flex flex-wrap gap-2">
              <PrimaryButton
                disabled={syncing || cloudStatus === "syncing"}
                onClick={handleForceSync}
              >
                {syncing || cloudStatus === "syncing" ? "Sincronizando…" : "Forzar sincronización"}
              </PrimaryButton>
              <SecondaryButton
                onClick={async () => {
                  await signOut();
                  window.location.href = "/";
                }}
              >
                Cerrar sesión
              </SecondaryButton>
            </div>
            {syncFeedback && (syncFeedback.type === "error" || cloudStatus !== "error") && (
              <p
                role={syncFeedback.type === "error" ? "alert" : "status"}
                className={`text-xs ${
                  syncFeedback.type === "error" ? "text-danger-text" : "text-success"
                }`}
              >
                {syncFeedback.text}
              </p>
            )}
          </>
        ) : (
          <p className="text-sm text-muted">
            {supabaseOk ? "Sin sesión (recarga para login)." : "Supabase no configurado."}
          </p>
        )}
      </GlassCard>

      <GlassCard className="space-y-3">
        <h2 className="text-sm font-semibold text-ink">Plantilla de contenido</h2>
        <p className="text-sm text-muted">
          Plantilla de partida:{" "}
          <strong className="text-ink">{pack.label}</strong>
        </p>
        <p className="text-xs text-subtle">{pack.description}</p>
        <TextInput
          label="Frase de temporada (panel Hoy)"
          value={data.profile.settings.season_phrase || pack.season_phrase}
          onCommit={(v) => updateSettings({ season_phrase: v })}
        />
        <p className="text-[11px] text-subtle">
          Tus verdades y registros no se borran al cambiar la frase. Las plantillas solo se eligen
          al empezar (onboarding). Edita frases en Verdades → Administrar.
        </p>
      </GlassCard>

      <GlassCard className="space-y-3">
        <h2 className="text-sm font-semibold text-ink">Enfoque del plan</h2>
        <p className="text-xs text-subtle">
          Ordena Registrar y tu mensaje de plan. No quita funciones: solo prioriza.
        </p>
        <div className="flex flex-wrap gap-2">
          {FOCUS_AREAS.map((f) => {
            const on = focusAreas.includes(f.id);
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => {
                  const next = on
                    ? focusAreas.filter((x) => x !== f.id)
                    : [...focusAreas, f.id];
                  let pri = primaryFocus;
                  if (pri && !next.includes(pri as FocusId)) pri = next[0] || "";
                  if (!pri && next.length) pri = next[0];
                  updateSettings({ focus_areas: next, primary_focus: pri });
                }}
                className={`text-xs rounded-full border px-3 py-1.5 ${
                  on ? "bg-primary border-primary text-on-primary" : "border-line text-ink bg-surface-soft"
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>
        {focusAreas.length > 0 && (
          <>
            <p className="text-xs font-medium text-ink">Prioridad</p>
            <div className="flex flex-wrap gap-2">
              {focusAreas.map((id) => {
                const f = FOCUS_AREAS.find((x) => x.id === id)!;
                const on = primaryFocus === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => updateSettings({ primary_focus: id })}
                    className={`text-xs rounded-xl border px-3 py-1.5 ${
                      on ? "border-primary bg-primary/12 font-semibold" : "border-line text-muted"
                    }`}
                  >
                    {f.label}
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-muted leading-relaxed">
              {buildPlanSummary(focusAreas, primaryFocus)}
            </p>
          </>
        )}
      </GlassCard>

      <GlassCard className="space-y-3">
        <h2 className="text-sm font-semibold text-ink">Bosque (audio)</h2>
        <label className="flex items-center gap-2 text-sm text-ink cursor-pointer">
          <input
            type="checkbox"
            checked={data.profile.settings.audio_muted}
            onChange={(e) => updateSettings({ audio_muted: e.target.checked })}
            className="accent-primary"
          />
          Silenciado
        </label>
        <label className="block space-y-1.5">
          <span className="text-sm text-muted">Volumen</span>
          <VolumeSlider
            value={data.profile.settings.audio_volume}
            onCommit={(v) => updateSettings({ audio_volume: v })}
          />
        </label>
        <div className="space-y-1.5">
          <span className="text-sm text-muted">Sonido ambiente</span>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
            {SOUND_SCENES.map(({ id, label, icon: Icon }) => {
              const active = (data.profile.settings.audio_scene ?? "bosque") === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => updateSettings({ audio_scene: id })}
                  className={`choice-chip${active ? " choice-chip--active" : ""}`}
                >
                  <Icon size={16} />
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </GlassCard>

      <GlassCard className="space-y-3">
        <h2 className="text-sm font-semibold text-ink">Respaldo local (extra)</h2>
        <div className="flex flex-wrap gap-2">
          <PrimaryButton
            onClick={() => {
              const blob = new Blob([exportJson()], { type: "application/json" });
              const url = URL.createObjectURL(blob);
              const a = document.createElement("a");
              a.href = url;
              a.download = `bosque-restauracion-${new Date().toISOString().slice(0, 10)}.json`;
              a.click();
              URL.revokeObjectURL(url);
              setMsg("Exportado.");
            }}
          >
            Exportar JSON
          </PrimaryButton>
          <SecondaryButton onClick={() => fileRef.current?.click()}>Importar JSON</SecondaryButton>
          <input
            ref={fileRef}
            type="file"
            accept="application/json"
            className="hidden"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              try {
                importJson(await file.text());
                setMsg("Importado.");
              } catch {
                setMsg("Error al importar.");
              }
            }}
          />
        </div>
        {msg && <p className="text-xs text-primary-bright">{msg}</p>}
      </GlassCard>

      <AiUsagePanel />

      <GlassCard className="space-y-2 border-danger/45">
        <h2 className="text-sm font-semibold text-danger-text">Zona de peligro</h2>
        <SecondaryButton
          onClick={() => {
            if (confirm("¿Borrar datos locales y reiniciar? La nube se actualizará al sync.")) {
              resetAll();
              setMsg("Reiniciado.");
            }
          }}
        >
          Reiniciar plan local
        </SecondaryButton>
      </GlassCard>
    </div>
  );
}

/** Clamped 1..10 numeric input for panic trade threshold. */
function PanicThresholdInput({
  value,
  onChange,
}: {
  value: number;
  onChange: (v: number) => void;
}) {
  const safeValue = clampPanicThreshold(value);
  const [draft, setDraft] = useState(String(safeValue));
  const [editing, setEditing] = useState(false);
  const shown = editing ? draft : String(safeValue);

  return (
    <label className="block space-y-1.5">
      <span className="text-sm text-muted">Umbral de pánico para no operar (1–10)</span>
      <input
        className="input-field"
        type="number"
        min={1}
        max={10}
        step={1}
        inputMode="numeric"
        value={shown}
        onFocus={() => {
          setDraft(String(safeValue));
          setEditing(true);
        }}
        onChange={(e) => {
          const raw = e.target.value;
          setDraft(raw);
          if (raw.trim() === "") return;
          const parsed = Number(raw);
          if (!Number.isFinite(parsed)) return;
          const clamped = clampPanicThreshold(parsed);
          setDraft(String(clamped));
          onChange(clamped);
        }}
        onBlur={() => {
          setEditing(false);
          if (draft.trim() === "") {
            setDraft(String(safeValue));
            return;
          }
          const clamped = clampPanicThreshold(Number(draft));
          setDraft(String(clamped));
          if (clamped !== safeValue) onChange(clamped);
        }}
      />
    </label>
  );
}

/** Volume slider: drags locally and commits once on release. */
function VolumeSlider({ value, onCommit }: { value: number; onCommit: (v: number) => void }) {
  const [draft, setDraft] = useState(value);
  const [dirty, setDirty] = useState(false);
  const shown = dirty ? draft : value;
  const commit = () => {
    if (dirty && draft !== value) onCommit(draft);
    setDirty(false);
  };
  return (
    <input
      type="range"
      min={0.05}
      max={0.6}
      step={0.01}
      value={shown}
      onChange={(e) => {
        setDraft(Number(e.target.value));
        setDirty(true);
      }}
      onPointerUp={commit}
      onKeyUp={commit}
      onBlur={commit}
      className="w-full accent-primary"
    />
  );
}
