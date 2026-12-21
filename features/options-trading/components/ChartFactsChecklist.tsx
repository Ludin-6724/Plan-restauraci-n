"use client";

import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  Loader2,
  SlidersHorizontal,
} from "lucide-react";
import type {
  BollingerPosition,
  CandleColor,
  CardonaCandlePattern,
  ChartFacts,
  ChartSlot,
  ChartTimeframe,
  GapKind,
  MaRelation,
  PriceMaRelation,
  SetupUserInputs,
  TrendStructure,
  VolumeLevel,
} from "../types";
import type { ChartAnalysisRecord } from "../services/chart-repository";
import { parseLocaleNumber } from "../engine/number-normalizer";

interface ChartFactsChecklistProps {
  record: ChartAnalysisRecord;
  auditIssues?: Record<string, string[]>;
  confirming: boolean;
  onConfirm: (body: { facts: ChartFacts[]; userInputs: SetupUserInputs }) => Promise<unknown>;
}

const SLOT_TITLES: Record<ChartSlot, string> = {
  SIGNAL: "Señal (1H)",
  CONTEXT: "Contexto (Diario / Semanal)",
  MARKET: "Filtro SPY",
};

const TRI_OPTIONS = [
  { value: "null", label: "No visible" },
  { value: "true", label: "Sí" },
  { value: "false", label: "No" },
] as const;

function toTriStr(v: boolean | null): string {
  return v === null ? "null" : v ? "true" : "false";
}
function fromTriStr(s: string): boolean | null {
  return s === "true" ? true : s === "false" ? false : null;
}

export function ChartFactsChecklist({
  record,
  auditIssues = {},
  confirming,
  onConfirm,
}: ChartFactsChecklistProps) {
  // Keyed by record.id from parent so local edits reset cleanly on new chart upload
  const [drafts, setDrafts] = useState<ChartFacts[]>(record.facts);
  const [userInputs, setUserInputs] = useState<SetupUserInputs>(record.userInputs);
  const [dirty, setDirty] = useState(false);

  const updateFact = (slot: ChartSlot, patch: Partial<ChartFacts>) => {
    setDirty(true);
    setDrafts((prev) => prev.map((f) => (f.slot === slot ? { ...f, ...patch } : f)));
  };

  const updateLastCandle = (
    slot: ChartSlot,
    patch: Partial<ChartFacts["lastCandle"]>
  ) => {
    setDirty(true);
    setDrafts((prev) =>
      prev.map((f) =>
        f.slot === slot ? { ...f, lastCandle: { ...f.lastCandle, ...patch } } : f
      )
    );
  };

  const isConfirmedAndClean = Boolean(record.confirmedAt) && !dirty;

  return (
    <details
      open={!isConfirmedAndClean}
      className="group rounded-2xl border border-line bg-surface-raised/90"
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-2xl px-4 py-3 text-xs sm:text-sm font-semibold text-ink hover:bg-hover transition [&::-webkit-details-marker]:hidden">
        <div className="flex flex-wrap items-center gap-2">
          <SlidersHorizontal size={15} className="text-primary-bright shrink-0" />
          <span>Confirmar lectura del gráfico ({record.symbol})</span>
          {isConfirmedAndClean ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-success-line bg-success-soft px-2 py-0.5 text-[11px] font-semibold text-success">
              <CheckCircle2 size={11} />
              Confirmada
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full border border-warning-line bg-warning-soft px-2 py-0.5 text-[11px] font-semibold text-warning">
              Revisa y confirma lo que ves
            </span>
          )}
        </div>
        <ChevronDown
          size={16}
          aria-hidden="true"
          className="shrink-0 text-subtle transition-transform duration-200 group-open:rotate-180"
        />
      </summary>

      <div className="space-y-4 border-t border-line p-4">
        <p className="text-xs text-muted">
          La IA solo transcribe lo visible; corrige cualquier lectura antes de pasar a la cadena.
          Comparar tu lectura con la IA cada día es lo que entrena tu ojo.
        </p>

        {/* Pre-flight switches synced with server */}
        <div className="flex flex-wrap gap-3">
          <label className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface-soft/60 px-3 py-2 text-xs text-ink cursor-pointer">
            <input
              type="checkbox"
              checked={userInputs.signalCandleClosed}
              onChange={(e) => {
                setDirty(true);
                setUserInputs((u) => ({ ...u, signalCandleClosed: e.target.checked }));
              }}
            />
            <span>Vela de la hora ya cerró</span>
          </label>
          <label className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface-soft/60 px-3 py-2 text-xs text-ink cursor-pointer">
            <input
              type="checkbox"
              checked={userInputs.eventWithinOptionLife}
              onChange={(e) => {
                setDirty(true);
                setUserInputs((u) => ({ ...u, eventWithinOptionLife: e.target.checked }));
              }}
            />
            <span>Hay Fed / IPC / empleo / resultados</span>
          </label>
        </div>

        {/* Editable card per chart slot */}
        <div className="space-y-4">
          {drafts.map((f) => {
            const signedUrl = record.imageSignedUrls[f.slot] ?? null;
            const issues = auditIssues[f.slot] ?? [];
            const isContextOrMarket = f.slot === "CONTEXT" || f.slot === "MARKET";

            return (
              <div
                key={f.slot}
                className="rounded-xl border border-line bg-surface-soft/35 p-3.5 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-ink">
                      {SLOT_TITLES[f.slot]}
                    </span>
                    <span className="rounded-md border border-line bg-surface-raised px-2 py-0.5 font-mono text-[11px] font-semibold text-ink">
                      {f.symbol} · {f.timeframe}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        f.extractionConfidence === "high"
                          ? "border border-success-line bg-success-soft text-success"
                          : f.extractionConfidence === "medium"
                            ? "border border-warning-line bg-warning-soft text-warning"
                            : "border border-danger-line bg-danger-soft text-danger-text"
                      }`}
                    >
                      Confianza: {f.extractionConfidence}
                    </span>
                  </div>
                  {signedUrl && (
                    <a
                      href={signedUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-primary-bright hover:underline"
                    >
                      Ver imagen <ExternalLink size={11} />
                    </a>
                  )}
                </div>

                {f.crosshairOnOlderBar && (
                  <div className="rounded-lg border border-danger-line bg-danger-soft/70 px-3 py-2 text-[11px] text-ink">
                    <strong className="text-danger-text">Cursor sobre vela vieja detectado:</strong>{" "}
                    se ignoraron los números del encabezado (medias/MFI/OHLC) para evitar datos
                    desactualizados. Si quieres cifras exactas, mueve el mouse fuera del gráfico y
                    vuelve a capturar.
                  </div>
                )}

                {(issues.length > 0 || f.ocrNotes.length > 0) && (
                  <div className="rounded-lg border border-warning-line bg-warning-soft/70 px-3 py-2 text-[11px] text-ink space-y-0.5">
                    <p className="inline-flex items-center gap-1 font-semibold text-warning">
                      <AlertTriangle size={12} />
                      Notas de lectura
                    </p>
                    {[...issues, ...f.ocrNotes].map((n, idx) => (
                      <p key={idx} className="text-muted">
                        · {n}
                      </p>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
                  <FieldSelect
                    label="Temporalidad"
                    value={f.timeframe}
                    onChange={(v) => updateFact(f.slot, { timeframe: v as ChartTimeframe })}
                    options={[
                      ["H1", "1H (Hora)"],
                      ["D1", "1D (Diario)"],
                      ["W1", "1W (Semanal)"],
                      ["H4", "4H"],
                      ["M30", "30m"],
                      ["M15", "15m"],
                      ["M5", "5m"],
                      ["UNKNOWN", "Desconocida"],
                    ]}
                  />
                  <FieldSelect
                    label="Color última vela"
                    value={f.lastCandle.color}
                    onChange={(v) => updateLastCandle(f.slot, { color: v as CandleColor })}
                    options={[
                      ["RED", "Roja"],
                      ["GREEN", "Verde"],
                      ["NEUTRAL", "Neutral / Doji"],
                    ]}
                  />
                  <FieldSelect
                    label="Patrón de vela"
                    value={f.candlePattern}
                    onChange={(v) =>
                      updateFact(f.slot, { candlePattern: v as CardonaCandlePattern })
                    }
                    options={[
                      ["NONE", "Ninguno"],
                      ["HANGER", "Hanger (cola arriba ≥1.8×)"],
                      ["HAMMER", "Martillo (cola abajo ≥2×)"],
                      ["RED_ENGULFING", "Envolvente roja"],
                      ["STRONG_RED", "Roja fuerte"],
                      ["STRONG_GREEN", "Verde fuerte"],
                      ["DOJI", "Doji"],
                    ]}
                  />
                  <FieldSelect
                    label="¿Hanger reciente (5 velas)?"
                    value={toTriStr(f.recentHangerWithin5Bars ?? null)}
                    onChange={(v) =>
                      updateFact(f.slot, { recentHangerWithin5Bars: fromTriStr(v) })
                    }
                    options={TRI_OPTIONS.map((o) => [o.value, o.label])}
                  />
                  <FieldSelect
                    label="Volumen vs promedio"
                    value={f.volumeVsAverage}
                    onChange={(v) => updateFact(f.slot, { volumeVsAverage: v as VolumeLevel })}
                    options={[
                      ["HIGH", "Alto (spike)"],
                      ["NORMAL", "Normal"],
                      ["LOW", "Bajo"],
                      ["NOT_VISIBLE", "No visible"],
                    ]}
                  />

                  <FieldSelect
                    label="Precio vs PM40"
                    value={f.priceVsSma40}
                    onChange={(v) => updateFact(f.slot, { priceVsSma40: v as PriceMaRelation })}
                    options={[
                      ["ABOVE", "Encima"],
                      ["TOUCHING", "Tocando"],
                      ["BELOW", "Debajo"],
                      ["NOT_VISIBLE", "No visible"],
                    ]}
                  />
                  <FieldSelect
                    label="¿Lejos del PM40?"
                    value={toTriStr(f.farFromSma40)}
                    onChange={(v) => updateFact(f.slot, { farFromSma40: fromTriStr(v) })}
                    options={TRI_OPTIONS.map((o) => [o.value, o.label])}
                  />

                  {!isContextOrMarket ? (
                    <FieldSelect
                      label="PM20 vs PM40"
                      value={f.sma20VsSma40}
                      onChange={(v) => updateFact(f.slot, { sma20VsSma40: v as MaRelation })}
                      options={[
                        ["ABOVE", "PM20 arriba (alcista)"],
                        ["BELOW", "PM40 arriba (bajista)"],
                        ["CROSSING", "Cruzando"],
                        ["NOT_VISIBLE", "No visible"],
                      ]}
                    />
                  ) : (
                    <FieldSelect
                      label="PM100 vs PM200"
                      value={f.sma100VsSma200}
                      onChange={(v) => updateFact(f.slot, { sma100VsSma200: v as MaRelation })}
                      options={[
                        ["ABOVE", "PM100 arriba (piso)"],
                        ["BELOW", "PM200 arriba (techo)"],
                        ["CROSSING", "Cruzando"],
                        ["NOT_VISIBLE", "No visible"],
                      ]}
                    />
                  )}

                  <FieldSelect
                    label="Estructura"
                    value={f.trendStructure}
                    onChange={(v) => updateFact(f.slot, { trendStructure: v as TrendStructure })}
                    options={[
                      ["HH_HL", "Alcista (HH/HL)"],
                      ["LH_LL", "Bajista (LH/LL)"],
                      ["RANGE", "Lateral / rango"],
                      ["UNCLEAR", "Confusa"],
                    ]}
                  />

                  <FieldSelect
                    label="¿En techo?"
                    value={toTriStr(f.nearCeiling)}
                    onChange={(v) => updateFact(f.slot, { nearCeiling: fromTriStr(v) })}
                    options={TRI_OPTIONS.map((o) => [o.value, o.label])}
                  />
                  <FieldSelect
                    label="¿En piso?"
                    value={toTriStr(f.nearFloor)}
                    onChange={(v) => updateFact(f.slot, { nearFloor: fromTriStr(v) })}
                    options={TRI_OPTIONS.map((o) => [o.value, o.label])}
                  />
                  <FieldSelect
                    label="¿Cerró sobre techo?"
                    value={toTriStr(f.closedAboveCeiling)}
                    onChange={(v) => updateFact(f.slot, { closedAboveCeiling: fromTriStr(v) })}
                    options={TRI_OPTIONS.map((o) => [o.value, o.label])}
                  />
                  <FieldSelect
                    label="¿Cerró bajo piso del gap?"
                    value={toTriStr(f.closedBelowGapFloor)}
                    onChange={(v) => updateFact(f.slot, { closedBelowGapFloor: fromTriStr(v) })}
                    options={TRI_OPTIONS.map((o) => [o.value, o.label])}
                  />

                  {isContextOrMarket && (
                    <>
                      <FieldSelect
                        label="Precio vs PM100"
                        value={f.priceVsSma100}
                        onChange={(v) =>
                          updateFact(f.slot, { priceVsSma100: v as PriceMaRelation })
                        }
                        options={[
                          ["ABOVE", "Encima"],
                          ["TOUCHING", "Tocando"],
                          ["BELOW", "Debajo"],
                          ["NOT_VISIBLE", "No visible"],
                        ]}
                      />
                      <FieldSelect
                        label="Precio vs PM200"
                        value={f.priceVsSma200}
                        onChange={(v) =>
                          updateFact(f.slot, { priceVsSma200: v as PriceMaRelation })
                        }
                        options={[
                          ["ABOVE", "Encima"],
                          ["TOUCHING", "Tocando"],
                          ["BELOW", "Debajo"],
                          ["NOT_VISIBLE", "No visible"],
                        ]}
                      />
                      <FieldSelect
                        label="¿Rojas rompieron PM200?"
                        value={toTriStr(f.redCandlesBrokeSma200)}
                        onChange={(v) =>
                          updateFact(f.slot, { redCandlesBrokeSma200: fromTriStr(v) })
                        }
                        options={TRI_OPTIONS.map((o) => [o.value, o.label])}
                      />
                    </>
                  )}

                  {!isContextOrMarket && (
                    <FieldSelect
                      label="Gap de apertura"
                      value={f.gap}
                      onChange={(v) => updateFact(f.slot, { gap: v as GapKind })}
                      options={[
                        ["NONE", "Sin gap"],
                        ["GAP_UP", "Gap alcista"],
                        ["GAP_DOWN", "Gap bajista"],
                        ["NOT_VISIBLE", "No visible"],
                      ]}
                    />
                  )}

                  <FieldSelect
                    label="Bollinger (opcional)"
                    value={f.bollingerPosition}
                    onChange={(v) =>
                      updateFact(f.slot, { bollingerPosition: v as BollingerPosition })
                    }
                    options={[
                      ["NOT_VISIBLE", "No visible"],
                      ["ABOVE_UPPER", "Sobre banda sup."],
                      ["AT_UPPER", "En banda sup."],
                      ["INSIDE", "Dentro"],
                      ["AT_LOWER", "En banda inf."],
                      ["BELOW_LOWER", "Bajo banda inf."],
                    ]}
                  />
                </div>

                {/* Key numeric inputs (feed distance-to-PM40, invalidation, target & MFI) */}
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-6 pt-1">
                  <FieldNumber
                    label="Cierre"
                    value={f.lastClose}
                    onChange={(n) => updateFact(f.slot, { lastClose: n })}
                  />
                  <FieldNumber
                    label="PM40"
                    value={f.sma40}
                    onChange={(n) => updateFact(f.slot, { sma40: n })}
                  />
                  <FieldNumber
                    label="Máx. vela (stop Put)"
                    value={f.lastCandle.high}
                    onChange={(n) => updateLastCandle(f.slot, { high: n })}
                  />
                  <FieldNumber
                    label="Mín. vela (stop Call)"
                    value={f.lastCandle.low}
                    onChange={(n) => updateLastCandle(f.slot, { low: n })}
                  />
                  <FieldNumber
                    label="MFI (0–100)"
                    value={f.mfiValue}
                    onChange={(n) =>
                      updateFact(f.slot, {
                        mfiValue: n !== null && n >= 0 && n <= 100 ? n : null,
                      })
                    }
                  />
                  <FieldNumber
                    label="Ratio vol. vs ant."
                    value={f.volumeVsPreviousRatio}
                    onChange={(n) =>
                      updateFact(f.slot, {
                        volumeVsPreviousRatio: n !== null && n > 0 ? Math.min(20, n) : null,
                      })
                    }
                  />
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <p className="text-[11px] text-subtle">
            El motor determinista recalcula las 6 señales en el servidor con tus datos confirmados.
          </p>
          <button
            type="button"
            disabled={confirming}
            onClick={() => {
              void onConfirm({ facts: drafts, userInputs }).then((res) => {
                if (res) setDirty(false);
              });
            }}
            className="btn-primary !py-2 !px-4 text-xs"
          >
            {confirming ? (
              <>
                <Loader2 size={14} className="animate-spin" />
                Recalculando…
              </>
            ) : (
              "Confirmar lectura y recalcular setup"
            )}
          </button>
        </div>
      </div>
    </details>
  );
}

function FieldSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: Array<readonly [string, string]>;
}) {
  return (
    <label className="block space-y-1">
      <span className="text-[11px] text-subtle">{label}</span>
      <select
        className="input-field !py-1.5 text-xs"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {options.map(([val, text]) => (
          <option key={val} value={val}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}

function FieldNumber({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number | null;
  onChange: (n: number | null) => void;
}) {
  const [text, setText] = useState(value !== null ? String(value) : "");
  return (
    <label className="block space-y-1">
      <span className="text-[11px] text-subtle">{label}</span>
      <input
        type="text"
        inputMode="decimal"
        value={text}
        placeholder="—"
        onChange={(e) => {
          const raw = e.target.value;
          setText(raw);
          if (!raw.trim()) {
            onChange(null);
            return;
          }
          const num = parseLocaleNumber(raw);
          if (num !== null && num > 0) onChange(num);
        }}
        className="input-field !py-1.5 text-xs font-mono tabular-nums"
      />
    </label>
  );
}
