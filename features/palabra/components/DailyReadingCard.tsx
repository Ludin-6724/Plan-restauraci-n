"use client";

import { useMemo, useState } from "react";
import { useData } from "@/lib/data-context";
import { PASSAGES } from "@/lib/seeds/content";
import { CHAPTERS } from "@/lib/seeds/bible-chapters";
import { todayISO, weekdayIndex } from "@/lib/plan-calendar";
import { usePersist } from "@/lib/use-persist";
import { GlassCard, PrimaryButton, SecondaryButton, TextArea } from "@/components/ui/Glass";
import { ArchiveItem, ArchiveSection, SaveBanner } from "@/components/ui/Archive";
import type { ReaderPrefs, ReaderView } from "../hooks/use-reader-storage";
import { readerTextClass } from "./BibleReader";
import { scriptureLogTitle } from "../utils/scripture-log-title";

type Props = { view: ReaderView; prefs: ReaderPrefs };

/** Weekly plan reading + "phrase of the day" capture, independent from the study book. */
export function DailyReadingCard({ view, prefs }: Props) {
  const { data, saveScripture } = useData();
  const { persist, msg, busy } = usePersist();
  const date = todayISO();
  const dayIdx = weekdayIndex(date);
  const passage = PASSAGES.find((p) => p.dayIndex === dayIdx) ?? PASSAGES[0];
  const chapter = CHAPTERS[passage.key];
  const existing = data.scripture_logs.find((s) => s.date === date);
  const [phrase, setPhrase] = useState("");
  const done = Boolean(existing?.done);
  const textClass = readerTextClass(prefs);
  const planVerses = chapter?.versions[view === "paralela" ? "rvr1960" : view] ?? [];

  const history = useMemo(
    () =>
      [...data.scripture_logs]
        .filter((s) => s.done || s.highlight_phrase)
        .sort((a, b) => b.date.localeCompare(a.date)),
    [data.scripture_logs]
  );

  return (
    <>
      <div id="lectura-del-dia" className="scroll-mt-24">
        <h2 className="text-lg font-semibold text-ink">Lectura del día</h2>
        <p className="text-sm text-muted">Una lectura del plan semanal, independiente del libro que estás estudiando.</p>
      </div>
      <GlassCard className="space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs text-primary uppercase tracking-wide font-medium">
              {passage.dayLabel} · {passage.focus}
            </p>
            <h2 className="text-xl font-semibold text-ink">{passage.title}</h2>
            <p className="text-sm text-muted">{passage.reference} · capítulo completo abajo</p>
          </div>
          {done && <span className="tag tag--ok shrink-0">Palabra ✓ hoy</span>}
        </div>

        <div className="bible-reader rounded-xl border border-reader-line bg-reader text-reader-ink px-4 py-5 sm:px-6 sm:py-6">
          {planVerses.length === 0 ? (
            <p className="text-sm text-reader-muted max-w-[65ch] mx-auto">Texto no disponible para este pasaje.</p>
          ) : (
            <div className="max-w-[65ch] mx-auto space-y-2.5">
              {planVerses.map((v) => (
                <p key={v.n} className={`${textClass} text-reader-ink`}>
                  <sup className="mr-1.5 text-[11px] font-semibold font-sans text-reader-muted select-none">{v.n}</sup>
                  {v.t}
                </p>
              ))}
            </div>
          )}
        </div>

        <TextArea
          label="Frase que se me quedó / verdad del día"
          value={phrase}
          onChange={setPhrase}
          rows={3}
          placeholder="Escribe aquí la frase…"
        />
        <div className="flex flex-wrap gap-2">
          <PrimaryButton
            disabled={busy}
            className="min-h-11 text-on-primary"
            onClick={() =>
              void persist(
                () => {
                  saveScripture({
                    date,
                    passage_key: passage.key,
                    done: true,
                    highlight_phrase: phrase,
                  });
                },
                "Frase archivada. Cuadro limpio.",
                { clear: () => setPhrase("") }
              )
            }
          >
            {busy ? "Guardando…" : "Guardar y limpiar"}
          </PrimaryButton>
          {existing?.highlight_phrase && (
            <SecondaryButton onClick={() => setPhrase(existing.highlight_phrase)} className="min-h-11">
              Cargar frase de hoy
            </SecondaryButton>
          )}
        </div>
        <SaveBanner msg={msg} busy={busy} />
      </GlassCard>

      <GlassCard className="space-y-2">
        <h3 className="text-sm font-semibold text-ink">Plan de la semana</h3>
        <ul className="space-y-1">
          {PASSAGES.map((p) => (
            <li
              key={p.key}
              className={`text-sm flex justify-between gap-2 py-1 ${
                p.dayIndex === dayIdx ? "text-primary font-medium" : "text-muted"
              }`}
            >
              <span>
                {p.dayLabel}: {p.title}
              </span>
              <span className="text-xs text-subtle">{p.focus}</span>
            </li>
          ))}
        </ul>
      </GlassCard>

      <ArchiveSection title="Archivo de frases" count={history.length}>
        {history.map((h) => (
          <ArchiveItem
            key={h.id}
            date={h.date}
            title={scriptureLogTitle(h.passage_key)}
            body={h.highlight_phrase || "(sin frase)"}
            badge={h.done ? "Leído" : undefined}
          />
        ))}
      </ArchiveSection>
    </>
  );
}
