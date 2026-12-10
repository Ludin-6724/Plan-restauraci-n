"use client";

import { useState } from "react";
import {
  BookOpenText,
  Check,
  ChevronDown,
  ChevronUp,
  Circle,
  Handshake,
  MoonStar,
  Users,
  Volume2,
} from "lucide-react";
import { GlassCard, SecondaryButton } from "@/components/ui/Glass";
import type {
  MorningRitualConfig,
  MorningRitualEntry,
  MorningSanctuaryChecks,
} from "@/lib/types";
import { createEmptyMorningRitual } from "@/lib/storage";

const SANCTUARY_ITEMS: { key: keyof MorningSanctuaryChecks; label: string }[] = [
  {
    key: "phone_away",
    label: "Teléfono en modo avión o en otra habitación antes de dormir",
  },
  {
    key: "clean_space",
    label: "Espacio físico limpio y designado (silla, mesa pequeña, ambiente en calma)",
  },
  {
    key: "tools_ready",
    label: "Cuaderno, bolígrafo y agua listos (opcional: vela o música suave)",
  },
  {
    key: "plan_visible",
    label: "Plan de los 5 pilares anotado junto a la cama",
  },
];

export function MorningSanctuaryCard({
  date,
  entry,
  config,
  defaultOpen = false,
  onSaveEntry,
  onUpdateConfig,
  onOpenAccompaniment,
}: {
  date: string;
  entry: MorningRitualEntry | undefined;
  config: MorningRitualConfig;
  defaultOpen?: boolean;
  onSaveEntry: (next: MorningRitualEntry) => void;
  onUpdateConfig: (patch: Partial<MorningRitualConfig>) => void;
  onOpenAccompaniment: () => void;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [readMode, setReadMode] = useState(false);

  const current = entry ?? createEmptyMorningRitual(date, config.default_mode);
  const checks = current.sanctuary_checks;
  const sanctuaryCount = Object.values(checks).filter(Boolean).length;

  const toggleSanctuary = (key: keyof MorningSanctuaryChecks) => {
    onSaveEntry({
      ...current,
      sanctuary_checks: {
        ...checks,
        [key]: !checks[key],
      },
    });
  };

  return (
    <GlassCard className="space-y-3">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between gap-3 text-left"
      >
        <div>
          <p className="text-sm font-semibold text-ink flex items-center gap-2">
            <MoonStar size={16} className="text-primary-bright" />
            Entorno, Carta del «Yo futuro» y Compromiso de 30 días
          </p>
          <p className="text-xs text-subtle mt-0.5">
            Santuario nocturno ({sanctuaryCount}/4) ·{" "}
            {config.future_self_letter.trim() ? "Carta escrita" : "Carta pendiente"} ·{" "}
            {config.verbal_commitment_signed_at
              ? "Compromiso 30 días firmado"
              : "Compromiso verbal pendiente"}
          </p>
        </div>
        {open ? (
          <ChevronUp size={18} className="text-muted shrink-0" />
        ) : (
          <ChevronDown size={18} className="text-muted shrink-0" />
        )}
      </button>

      {open && (
        <div className="space-y-5 pt-3 border-t border-line">
          {/* 1. Preparación nocturna ("Santuario matutino") */}
          <section className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-primary-bright">
              1 · Preparación nocturna («Santuario matutino»)
            </h3>
            <p className="text-xs text-muted">
              Dejar el entorno listo la noche anterior elimina la fricción al despertar. Al marcar los 4 puntos se completa automáticamente en tu bloque Noche.
            </p>
            <div className="space-y-1.5">
              {SANCTUARY_ITEMS.map((item) => {
                const done = checks[item.key];
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => toggleSanctuary(item.key)}
                    className={`check-row w-full text-left ${done ? "done" : ""}`}
                  >
                    {done ? (
                      <Check size={17} className="text-primary-bright shrink-0" />
                    ) : (
                      <Circle size={17} className="text-subtle shrink-0" />
                    )}
                    <span className="text-sm text-ink">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 2. Carta del "Yo futuro" */}
          <section className="space-y-2 pt-3 border-t border-line">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-primary-bright flex items-center gap-1.5">
                <BookOpenText size={13} /> 2 · Carta del «Yo futuro» (en 1 año)
              </h3>
              {config.future_self_letter.trim() && (
                <button
                  type="button"
                  onClick={() => setReadMode((v) => !v)}
                  className="text-xs text-primary-bright hover:underline"
                >
                  {readMode ? "Editar carta" : "Modo lectura matutina"}
                </button>
              )}
            </div>
            <p className="text-xs text-muted">
              Escribe desde la perspectiva de quien eliges ser dentro de un año: cómo piensas, sientes, actúas, manejas desafíos y te relacionas. Su fragmento aparecerá cada mañana en Visualización e Identidad.
            </p>

            {readMode && config.future_self_letter.trim() ? (
              <div className="rounded-xl border border-primary/30 bg-primary/10 p-4 text-sm text-ink whitespace-pre-wrap leading-relaxed">
                {config.future_self_letter}
              </div>
            ) : (
              <textarea
                rows={4}
                className="input-field text-sm"
                placeholder="Hoy, un año después, me levanto con claridad y paz. Pienso con calma frente a los retos, cuido mi cuerpo y mis relaciones…"
                value={config.future_self_letter}
                onChange={(e) =>
                  onUpdateConfig({
                    future_self_letter: e.target.value,
                    future_self_updated_at: new Date().toISOString(),
                  })
                }
              />
            )}
          </section>

          {/* 3. Compromiso verbal de 30 días + Acuerdos y compañero */}
          <section className="space-y-3 pt-3 border-t border-line">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-primary-bright flex items-center gap-1.5">
              <Handshake size={13} /> 3 · Compromiso verbal (30 días) y acuerdos
            </h3>

            <div className="rounded-xl border border-line bg-surface-raised p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs text-muted">Hora de despertar (25 min antes):</span>
                <input
                  type="time"
                  className="input-field !py-1 !px-2 text-xs !w-auto"
                  value={config.verbal_commitment_wake_time || "06:00"}
                  onChange={(e) =>
                    onUpdateConfig({ verbal_commitment_wake_time: e.target.value })
                  }
                />
              </div>

              <p className="text-sm text-ink italic leading-relaxed">
                «Me comprometo en voz alta a levantarme 25 minutos antes (a las{" "}
                <strong>{config.verbal_commitment_wake_time || "06:00"}</strong>) durante los próximos{" "}
                <strong>30 días</strong> para practicar mis 5 pilares del ritual matutino, priorizando constancia sobre perfección.»
              </p>

              <button
                type="button"
                onClick={() =>
                  onUpdateConfig({
                    verbal_commitment_signed_at: config.verbal_commitment_signed_at
                      ? null
                      : new Date().toISOString(),
                  })
                }
                className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium border transition ${
                  config.verbal_commitment_signed_at
                    ? "border-primary-bright bg-primary/20 text-ink"
                    : "border-line bg-surface-soft text-muted hover:text-ink"
                }`}
              >
                <Volume2 size={14} className="text-primary-bright" />
                {config.verbal_commitment_signed_at
                  ? `Compromiso verbal confirmado (${config.verbal_commitment_signed_at.slice(0, 10)})`
                  : "Leí y confirmé mi compromiso en voz alta"}
              </button>
            </div>

            <button
              type="button"
              onClick={() =>
                onUpdateConfig({ family_agreement_done: !config.family_agreement_done })
              }
              className={`check-row w-full text-left ${config.family_agreement_done ? "done" : ""}`}
            >
              {config.family_agreement_done ? (
                <Check size={17} className="text-primary-bright shrink-0" />
              ) : (
                <Circle size={17} className="text-subtle shrink-0" />
              )}
              <span className="text-sm text-ink">
                Comuniqué a mi familia o pareja que estos 25 minutos matutinos son sin interrupciones.
              </span>
            </button>

            <div className="flex items-center justify-between gap-2 flex-wrap rounded-xl border border-primary/30 bg-primary/10 p-3">
              <div className="text-xs text-muted flex-1 min-w-[200px]">
                <strong className="text-ink">Compañero de responsabilidad (primeras 2 semanas):</strong>{" "}
                invita a alguien por correo para que vea solo tus 5 pilares y te dé OK cada mañana.
              </div>
              <SecondaryButton
                onClick={onOpenAccompaniment}
                className="!py-1.5 !px-3 text-xs inline-flex items-center gap-1.5 shrink-0"
              >
                <Users size={13} />
                Ir a Acompañamiento
              </SecondaryButton>
            </div>
          </section>
        </div>
      )}
    </GlassCard>
  );
}
