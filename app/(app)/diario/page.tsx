"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useData } from "@/lib/data-context";
import { todayISO } from "@/lib/plan-calendar";
import { GlassCard, PageHeader, PrimaryButton, TextArea } from "@/components/ui/Glass";
import { SaveBanner } from "@/components/ui/Archive";
import { usePersist } from "@/lib/use-persist";

export default function DiarioPage() {
  const { data, saveJournal } = useData();
  const { persist, msg, busy } = usePersist();
  const date = todayISO();
  const existing = useMemo(
    () => data.journal_entries.find((j) => j.date === date),
    [data.journal_entries, date]
  );

  const [gracias, setGracias] = useState(() => existing?.gracias ?? "");
  const [verdad, setVerdad] = useState(() => existing?.verdad ?? "");
  const [manana, setManana] = useState(() => existing?.manana_hare ?? "");
  const [weekly, setWeekly] = useState(() => existing?.weekly_notes ?? "");
  const [hasUnsavedEdits, setHasUnsavedEdits] = useState(false);

  const syncedSnapshotRef = useRef<string | null>(
    existing
      ? `${existing.id}:${existing.gracias}:${existing.verdad}:${existing.manana_hare}:${existing.weekly_notes}`
      : null
  );

  // Sync today's entry into the form when cloud/local hydration arrives without clobbering user edits
  useEffect(() => {
    if (!existing || hasUnsavedEdits) return;
    const nextSnapshot = `${existing.id}:${existing.gracias}:${existing.verdad}:${existing.manana_hare}:${existing.weekly_notes}`;
    if (syncedSnapshotRef.current === nextSnapshot) return;
    syncedSnapshotRef.current = nextSnapshot;
    setGracias(existing.gracias ?? "");
    setVerdad(existing.verdad ?? "");
    setManana(existing.manana_hare ?? "");
    setWeekly(existing.weekly_notes ?? "");
  }, [existing, hasUnsavedEdits]);

  const history = useMemo(
    () => [...(data.journal_entries ?? [])].sort((a, b) => b.date.localeCompare(a.date)),
    [data.journal_entries]
  );

  const handleSave = () => {
    void persist(
      () => {
        saveJournal({
          date,
          gracias: gracias.trim(),
          verdad: verdad.trim(),
          manana_hare: manana.trim(),
          weekly_notes: weekly.trim(),
        });
      },
      existing ? "Entrada de hoy actualizada." : "Entrada de hoy guardada.",
      {
        clear: () => {
          setHasUnsavedEdits(false);
        },
      }
    );
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Diario de 3 líneas"
        subtitle="Tres notas breves para cerrar el día con gratitud, verdad y enfoque."
      />

      <GlassCard className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-ink">Entrada de hoy ({date})</h2>
          {existing && (
            <span className="tag tag--ok !normal-case !tracking-normal">
              {hasUnsavedEdits ? "Cambios sin guardar" : "Guardada hoy"}
            </span>
          )}
        </div>

        <TextArea
          label="1. Gracias a Dios por…"
          value={gracias}
          onChange={(v) => {
            setGracias(v);
            setHasUnsavedEdits(true);
          }}
          rows={2}
          placeholder="Una cosa real"
        />
        <TextArea
          label="2. Hoy mi mente creyó… / elegí la verdad de…"
          value={verdad}
          onChange={(v) => {
            setVerdad(v);
            setHasUnsavedEdits(true);
          }}
          rows={2}
        />
        <TextArea
          label="3. Mañana haré solo…"
          value={manana}
          onChange={(v) => {
            setManana(v);
            setHasUnsavedEdits(true);
          }}
          rows={2}
          placeholder="Una cosa pequeña"
        />
        <TextArea
          label="Opcional semanal"
          value={weekly}
          onChange={(v) => {
            setWeekly(v);
            setHasUnsavedEdits(true);
          }}
          rows={2}
        />
        <div className="flex flex-wrap items-center gap-2">
          <PrimaryButton disabled={busy} onClick={handleSave}>
            {busy
              ? "Guardando…"
              : existing
                ? "Guardar cambios de hoy"
                : "Guardar entrada de hoy"}
          </PrimaryButton>
        </div>
        <SaveBanner msg={msg} busy={busy} />
      </GlassCard>

      <GlassCard className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-ink">Diario guardado</h2>
          <span className="tag tag--accent">{history.length}</span>
        </div>
        {history.length === 0 ? (
          <p className="text-sm text-subtle text-center py-4 border border-dashed border-line rounded-xl">
            Aún no hay entradas. Guarda arriba y aparecen aquí.
          </p>
        ) : (
          <ul className="space-y-3 max-h-96 overflow-y-auto">
            {history.map((h) => (
              <li key={h.id} className="rounded-xl border border-line bg-sunken px-3 py-2.5 space-y-1">
                <p className="text-xs text-primary-bright">{h.date}</p>
                <p className="text-sm text-ink">
                  <span className="text-subtle">Gracias:</span> {h.gracias || "—"}
                </p>
                <p className="text-sm text-ink">
                  <span className="text-subtle">Verdad:</span> {h.verdad || "—"}
                </p>
                <p className="text-sm text-ink">
                  <span className="text-subtle">Mañana:</span> {h.manana_hare || "—"}
                </p>
                {h.weekly_notes && (
                  <p className="text-sm text-muted">Semanal: {h.weekly_notes}</p>
                )}
              </li>
            ))}
          </ul>
        )}
      </GlassCard>
    </div>
  );
}
