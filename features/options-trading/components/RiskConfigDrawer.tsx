"use client";

import { useEffect, useRef, useState } from "react";
import { ShieldCheck, X } from "lucide-react";
import type { SizingMode } from "../types";
import type { RiskConfigRecord } from "../services/trading-repository";

const SMALL_ACCOUNT_PRESET = {
  equity: "500",
  maxRisk: "25",
  maxDaily: "50",
  maxWeekly: "100",
  maxLosses: "2",
  coolOffHours: "24",
  sizingMode: "full_premium" as SizingMode,
  hardCap: "2",
  panicLock: true,
  notes:
    "Cuenta pequeña ($500): mínimo 15 DTE, riesgo $25/trade (5%), spread vertical por defecto, vela de la hora cerrada, sin eventos Fed/earnings, máximo 1–2 trades/día.",
};

interface RiskConfigDrawerProps {
  config: RiskConfigRecord;
  submitting: boolean;
  onSave: (patch: {
    account_equity_usd: number;
    max_risk_per_trade_usd: number;
    max_daily_loss_usd: number;
    max_weekly_loss_usd: number;
    max_losing_trades_per_day: number;
    cool_off_hours: number;
    sizing_mode: SizingMode;
    max_contracts_hard_limit: number;
    panic_lock_enabled: boolean;
    rules_notes: string;
  }) => Promise<unknown>;
  onClose: () => void;
}

export function RiskConfigDrawer({
  config,
  submitting,
  onSave,
  onClose,
}: RiskConfigDrawerProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const pointerDownOnBackdropRef = useRef(false);

  const [equity, setEquity] = useState(String(config.account_equity_usd));
  const [maxRisk, setMaxRisk] = useState(String(config.max_risk_per_trade_usd));
  const [maxDaily, setMaxDaily] = useState(String(config.max_daily_loss_usd));
  const [maxWeekly, setMaxWeekly] = useState(String(config.max_weekly_loss_usd));
  const [maxLosses, setMaxLosses] = useState(String(config.max_losing_trades_per_day));
  const [coolOffHours, setCoolOffHours] = useState(String(config.cool_off_hours));
  const [sizingMode, setSizingMode] = useState<SizingMode>(config.sizing_mode);
  const [hardCap, setHardCap] = useState(String(config.max_contracts_hard_limit));
  const [panicLock, setPanicLock] = useState(config.panic_lock_enabled);
  const [notes, setNotes] = useState(config.rules_notes);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open && typeof dialog.showModal === "function") {
      dialog.showModal();
    }
    return () => {
      if (dialog.open) {
        dialog.close();
      }
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSave({
      account_equity_usd: Math.max(0, Number(equity) || 0),
      max_risk_per_trade_usd: Math.max(10, Number(maxRisk) || 200),
      max_daily_loss_usd: Math.max(0, Number(maxDaily) || 0),
      max_weekly_loss_usd: Math.max(0, Number(maxWeekly) || 0),
      max_losing_trades_per_day: Math.min(10, Math.max(1, Number(maxLosses) || 2)),
      cool_off_hours: Math.min(168, Math.max(1, Number(coolOffHours) || 24)),
      sizing_mode: sizingMode,
      max_contracts_hard_limit: Math.min(500, Math.max(1, Number(hardCap) || 10)),
      panic_lock_enabled: panicLock,
      rules_notes: notes.trim(),
    });
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="risk-config-dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onPointerDown={(e) => {
        pointerDownOnBackdropRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && pointerDownOnBackdropRef.current) {
          onClose();
        }
        pointerDownOnBackdropRef.current = false;
      }}
      className="m-auto w-[min(32rem,calc(100vw-2rem))] max-h-[90vh] overflow-visible border-0 bg-transparent p-0 text-ink backdrop:bg-scrim backdrop:backdrop-blur-xs"
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="w-full rounded-2xl border border-line bg-surface-raised p-5 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between border-b border-line pb-3">
          <div>
            <h2 id="risk-config-dialog-title" className="text-base font-semibold text-ink">
              Parámetros de Riesgo y Disciplina
            </h2>
            <p className="text-xs text-subtle">
              Controla el tamaño automático de posición y el Circuit Breaker diario.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="rounded-lg border border-line bg-surface-soft p-1.5 text-muted hover:text-ink"
          >
            <X size={16} />
          </button>
        </div>

        <div className="rounded-xl border border-primary/35 bg-primary/8 p-3 flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs leading-snug">
            <p className="font-semibold text-ink inline-flex items-center gap-1.5">
              <ShieldCheck size={14} className="text-primary-bright" />
              Preset cuenta pequeña ($500)
            </p>
            <p className="text-[11px] text-muted">
              $25 riesgo/trade (5%) · límite diario $50 / semanal $100 · modo conservador 100% prima · máx. 2 contratos.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setEquity(SMALL_ACCOUNT_PRESET.equity);
              setMaxRisk(SMALL_ACCOUNT_PRESET.maxRisk);
              setMaxDaily(SMALL_ACCOUNT_PRESET.maxDaily);
              setMaxWeekly(SMALL_ACCOUNT_PRESET.maxWeekly);
              setMaxLosses(SMALL_ACCOUNT_PRESET.maxLosses);
              setCoolOffHours(SMALL_ACCOUNT_PRESET.coolOffHours);
              setSizingMode(SMALL_ACCOUNT_PRESET.sizingMode);
              setHardCap(SMALL_ACCOUNT_PRESET.hardCap);
              setPanicLock(SMALL_ACCOUNT_PRESET.panicLock);
              setNotes(SMALL_ACCOUNT_PRESET.notes);
            }}
            className="btn-secondary !py-1.5 !px-3 text-xs font-semibold shrink-0"
          >
            Aplicar preset $500
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block space-y-1">
            <span className="text-xs text-muted">Capital cuenta (USD)</span>
            <input
              type="number"
              className="input-field font-mono"
              value={equity}
              onChange={(e) => setEquity(e.target.value)}
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-ink">Riesgo máx. por trade (USD) *</span>
            <input
              type="number"
              min={10}
              className="input-field font-mono"
              value={maxRisk}
              onChange={(e) => setMaxRisk(e.target.value)}
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-muted">Pérdida máx. diaria (USD)</span>
            <input
              type="number"
              min={0}
              className="input-field font-mono"
              value={maxDaily}
              onChange={(e) => setMaxDaily(e.target.value)}
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-muted">Pérdida máx. semanal (USD)</span>
            <input
              type="number"
              min={0}
              className="input-field font-mono"
              value={maxWeekly}
              onChange={(e) => setMaxWeekly(e.target.value)}
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-muted">Pérdidas/día para COOL-OFF</span>
            <input
              type="number"
              min={1}
              max={10}
              className="input-field font-mono"
              value={maxLosses}
              onChange={(e) => setMaxLosses(e.target.value)}
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-muted">Duración COOL-OFF (horas)</span>
            <input
              type="number"
              min={1}
              max={168}
              className="input-field font-mono"
              value={coolOffHours}
              onChange={(e) => setCoolOffHours(e.target.value)}
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-muted">Modo de Position Sizing</span>
            <select
              className="input-field"
              value={sizingMode}
              onChange={(e) => setSizingMode(e.target.value as SizingMode)}
            >
              <option value="stop_estimated">Por Stop Técnico (Delta/Gamma)</option>
              <option value="full_premium">Conservador (100% Prima)</option>
            </select>
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-muted">Tope duro de contratos</span>
            <input
              type="number"
              min={1}
              max={500}
              className="input-field font-mono"
              value={hardCap}
              onChange={(e) => setHardCap(e.target.value)}
            />
          </label>
        </div>

        <label className="flex items-start gap-2.5 rounded-xl border border-line bg-surface-soft/45 p-3 cursor-pointer">
          <input
            type="checkbox"
            checked={panicLock}
            onChange={(e) => setPanicLock(e.target.checked)}
            className="mt-0.5"
          />
          <span className="text-xs text-ink">
            <strong>Bloqueo emocional por pánico:</strong> deshabilitar apertura de trades cuando
            hoy haya un episodio de pánico sobre mi umbral configurado.
          </span>
        </label>

        <label className="block space-y-1">
          <span className="text-xs text-muted">Reglas personales escritas</span>
          <textarea
            rows={2}
            className="input-field text-xs"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </label>

        <div className="flex justify-end gap-2 pt-2 border-t border-line">
          <button type="button" onClick={onClose} className="btn-secondary !py-2 !px-3.5 text-xs">
            Cancelar
          </button>
          <button type="submit" disabled={submitting} className="btn-primary !py-2 !px-4 text-xs">
            {submitting ? "Guardando…" : "Guardar reglas"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
