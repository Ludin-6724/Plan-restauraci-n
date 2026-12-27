"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Camera,
  Check,
  CreditCard,
  Loader2,
  MessageSquare,
  RotateCcw,
  Send,
  Undo2,
} from "lucide-react";
import {
  SIMULATED_OCR_RECEIPT,
  SIMULATOR_QUICK_PROMPTS,
  applySimulatedOcrReceipt,
  applySimulatorCommand,
  computeDebtSnowballPreview,
  computeSimulatorMetrics,
  createInitialSimulatorState,
  formatGtq,
  formatUsd,
  parseSimulatorCommand,
  type ParsedSimulatorCommand,
  type SimulatorState,
} from "../utils/simulator-engine";

type SimulatorTab = "voice" | "ocr" | "radar";

const TABS: Array<{
  id: SimulatorTab;
  label: string;
  shortLabel: string;
  icon: typeof MessageSquare;
}> = [
  { id: "voice", label: "Chat IA", shortLabel: "Chat IA", icon: MessageSquare },
  { id: "ocr", label: "OCR Bancario", shortLabel: "OCR", icon: Camera },
  { id: "radar", label: "Radar 30d", shortLabel: "Radar 30d", icon: BarChart3 },
];

const EXTRA_PAYMENT_OPTIONS = [250, 500, 1000] as const;

export function ColibriLiveSimulator({
  onStartTrial,
}: {
  onStartTrial: () => void;
}) {
  const [activeTab, setActiveTab] = useState<SimulatorTab>("voice");
  const [simState, setSimState] = useState<SimulatorState>(() =>
    createInitialSimulatorState()
  );
  const [historyStack, setHistoryStack] = useState<SimulatorState[]>([]);
  const [inputText, setInputText] = useState("");
  const [lastReceipt, setLastReceipt] = useState<ParsedSimulatorCommand | null>(
    null
  );
  const [inputHint, setInputHint] = useState<string | null>(null);
  const [processingCmd, setProcessingCmd] = useState(false);

  // OCR tab interactive state
  const [ocrStatus, setOcrStatus] = useState<"idle" | "scanning" | "done">("idle");
  const [ocrDeltaGtq, setOcrDeltaGtq] = useState<number | null>(null);

  // Radar tab interactive extra payment
  const [extraMonthlyGtq, setExtraMonthlyGtq] = useState<number>(500);

  const counterRef = useRef(0);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const cmdTimerRef = useRef<number | null>(null);
  const ocrTimerRef = useRef<number | null>(null);
  const simStateRef = useRef(simState);

  useEffect(() => {
    simStateRef.current = simState;
  }, [simState]);

  const isBusy = processingCmd || ocrStatus === "scanning";

  useEffect(() => {
    return () => {
      if (cmdTimerRef.current !== null) window.clearTimeout(cmdTimerRef.current);
      if (ocrTimerRef.current !== null) window.clearTimeout(ocrTimerRef.current);
    };
  }, []);

  const metrics = useMemo(() => computeSimulatorMetrics(simState), [simState]);
  const snowball = useMemo(
    () => computeDebtSnowballPreview(metrics.totalCardDebtGtq, extraMonthlyGtq),
    [metrics.totalCardDebtGtq, extraMonthlyGtq]
  );

  const clearPendingTimers = () => {
    if (cmdTimerRef.current !== null) {
      window.clearTimeout(cmdTimerRef.current);
      cmdTimerRef.current = null;
    }
    if (ocrTimerRef.current !== null) {
      window.clearTimeout(ocrTimerRef.current);
      ocrTimerRef.current = null;
    }
  };

  const executeCommand = (raw: string) => {
    if (isBusy) return;
    const parsed = parseSimulatorCommand(raw, simStateRef.current.fxUsdToGtq);
    if (!parsed.ok) {
      setInputHint(parsed.hint);
      inputRef.current?.focus();
      return;
    }

    setInputHint(null);
    setProcessingCmd(true);
    counterRef.current += 1;
    const movementId = `user-sim-${counterRef.current}`;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const delayMs = prefersReduced ? 0 : 200;

    const commit = () => {
      cmdTimerRef.current = null;
      const current = simStateRef.current;
      const { nextState } = applySimulatorCommand(current, parsed.command, movementId);
      setHistoryStack((prev) => [...prev.slice(-9), current]);
      setSimState(nextState);
      setLastReceipt(parsed.command);
      setInputText("");
      setProcessingCmd(false);
    };

    if (delayMs === 0) {
      commit();
      return;
    }
    cmdTimerRef.current = window.setTimeout(commit, delayMs);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    executeCommand(inputText);
  };

  const handleUndo = () => {
    if (isBusy || historyStack.length === 0) return;
    clearPendingTimers();
    const previous = historyStack[historyStack.length - 1]!;
    setSimState(previous);
    setHistoryStack((prev) => prev.slice(0, -1));
    setLastReceipt(null);
    setInputHint(null);
    setOcrStatus("idle");
    setOcrDeltaGtq(null);
  };

  const handleReset = () => {
    if (isBusy) return;
    clearPendingTimers();
    setSimState(createInitialSimulatorState());
    setHistoryStack([]);
    setLastReceipt(null);
    setInputHint(null);
    setInputText("");
    setOcrStatus("idle");
    setOcrDeltaGtq(null);
  };

  const handleSimulateOcr = () => {
    if (isBusy) return;
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    const commitOcr = () => {
      ocrTimerRef.current = null;
      counterRef.current += 1;
      const current = simStateRef.current;
      const { nextState, deltaGtq } = applySimulatedOcrReceipt(
        current,
        `ocr-sim-${counterRef.current}`
      );
      setHistoryStack((prev) => [...prev.slice(-9), current]);
      setSimState(nextState);
      setOcrDeltaGtq(deltaGtq);
      setOcrStatus("done");
    };

    if (prefersReduced) {
      commitOcr();
      return;
    }
    setOcrStatus("scanning");
    ocrTimerRef.current = window.setTimeout(commitOcr, 340);
  };

  return (
    <div className="rounded-2xl border border-line-strong bg-surface-raised overflow-hidden">
      {/* Instrument Top Chrome */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-line bg-surface-soft px-3.5 py-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <span
            aria-hidden="true"
            className="h-2 w-2 rounded-full bg-brand-accent shrink-0"
          />
          <span className="text-xs font-semibold text-muted truncate">
            Prueba en vivo · Sin registro
          </span>
        </div>

        <div
          role="tablist"
          aria-label="Modos de simulación de Colibrí Finanzas"
          className="grid grid-cols-3 w-full sm:inline-flex sm:w-auto items-center rounded-xl border border-line bg-canvas p-0.5 gap-0.5"
        >
          {TABS.map((t, idx) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                ref={(el) => {
                  tabRefs.current[idx] = el;
                }}
                id={`sim-tab-${t.id}`}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls={`sim-panel-${t.id}`}
                tabIndex={active ? 0 : -1}
                onClick={() => setActiveTab(t.id)}
                onKeyDown={(e) => {
                  let nextIdx: number | null = null;
                  if (e.key === "ArrowRight") nextIdx = (idx + 1) % TABS.length;
                  else if (e.key === "ArrowLeft")
                    nextIdx = (idx - 1 + TABS.length) % TABS.length;
                  else if (e.key === "Home") nextIdx = 0;
                  else if (e.key === "End") nextIdx = TABS.length - 1;
                  if (nextIdx !== null) {
                    e.preventDefault();
                    setActiveTab(TABS[nextIdx]!.id);
                    tabRefs.current[nextIdx]?.focus();
                  }
                }}
                className={`inline-flex min-h-11 sm:min-h-9 items-center justify-center gap-1.5 rounded-lg px-2 sm:px-2.5 text-xs font-semibold transition-colors motion-reduce:transition-none cursor-pointer ${
                  active
                    ? "bg-surface-raised border border-line-strong text-ink"
                    : "border border-transparent text-muted hover:text-ink hover:bg-hover"
                }`}
              >
                <Icon
                  size={13}
                  aria-hidden="true"
                  className={active ? "text-brand-accent shrink-0" : "shrink-0"}
                />
                <span className="sm:hidden">{t.shortLabel}</span>
                <span className="hidden sm:inline">{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Live Financial KPI Strip (with transparent 30d formula hint) */}
      <div className="grid grid-cols-3 divide-x divide-line border-b border-line bg-canvas">
        <div className="px-3 py-2.5 sm:px-4">
          <p className="text-xs font-medium text-subtle">Capital</p>
          <p
            translate="no"
            className="mt-0.5 font-mono text-xs sm:text-sm font-bold text-ink tabular-nums"
          >
            {formatGtq(metrics.liquidCapitalGtq)}
          </p>
        </div>
        <div className="px-3 py-2.5 sm:px-4">
          <p className="text-xs font-medium text-subtle">Tarjetas</p>
          <p
            translate="no"
            className="mt-0.5 font-mono text-xs sm:text-sm font-bold text-warning tabular-nums"
          >
            {formatGtq(metrics.totalCardDebtGtq)}
          </p>
        </div>
        <div className="px-3 py-2.5 sm:px-4">
          <p className="text-xs font-medium text-subtle">Libre 30d</p>
          <p
            translate="no"
            className={`mt-0.5 font-mono text-xs sm:text-sm font-bold tabular-nums ${
              metrics.freeLiquidity30dGtq >= 0 ? "text-success" : "text-danger-text"
            }`}
          >
            {formatGtq(metrics.freeLiquidity30dGtq)}
          </p>
          <button
            type="button"
            onClick={() => setActiveTab("radar")}
            className="mt-0.5 text-left text-xs text-subtle hover:text-brand-accent underline decoration-line-strong transition-colors motion-reduce:transition-none cursor-pointer"
          >
            Ver fórmula
          </button>
        </div>
      </div>

      {/* TAB 1: CHAT / NATURAL-LANGUAGE PARSER */}
      {activeTab === "voice" && (
        <div
          id="sim-panel-voice"
          role="tabpanel"
          aria-labelledby="sim-tab-voice"
          className="p-3.5 sm:p-4 space-y-3.5"
        >
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-ink">
                Toca un ejemplo o escribe un gasto{" "}
                <span className="text-muted font-normal">(en la app también dictas por voz):</span>
              </p>
              {historyStack.length > 0 && (
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={handleUndo}
                    className="inline-flex min-h-11 sm:min-h-9 items-center gap-1 rounded-lg border border-line bg-surface-soft px-2.5 text-xs font-medium text-muted hover:text-ink transition-colors motion-reduce:transition-none cursor-pointer disabled:opacity-50"
                  >
                    <Undo2 size={12} aria-hidden="true" />
                    <span>Deshacer</span>
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={handleReset}
                    aria-label="Reiniciar demo"
                    title="Reiniciar cifras de ejemplo"
                    className="inline-flex min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 items-center justify-center rounded-lg border border-line bg-surface-soft text-muted hover:text-ink transition-colors motion-reduce:transition-none cursor-pointer disabled:opacity-50"
                  >
                    <RotateCcw size={13} aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {SIMULATOR_QUICK_PROMPTS.map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  disabled={isBusy}
                  onClick={() => executeCommand(chip.text)}
                  className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-full border border-line bg-surface-soft px-3 py-1 text-xs font-medium text-ink hover:border-brand-accent-line hover:text-brand-accent transition-colors motion-reduce:transition-none cursor-pointer disabled:opacity-60"
                >
                  <ArrowUpRight size={12} className="text-brand-accent shrink-0" aria-hidden="true" />
                  <span>{chip.label}</span>
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleSubmit} className="flex items-center gap-2">
            <input
              ref={inputRef}
              type="text"
              name="simulatorCommand"
              autoComplete="off"
              value={inputText}
              onChange={(e) => {
                setInputText(e.target.value);
                if (inputHint) setInputHint(null);
              }}
              aria-label="Escribe un gasto, ingreso o abono de prueba"
              aria-invalid={Boolean(inputHint)}
              aria-describedby={inputHint ? "sim-input-hint" : undefined}
              placeholder="Ej: Gasté Q85 en café o $20 Amazon…"
              className="input-field min-h-11 flex-1 text-xs sm:text-sm"
            />
            <button
              type="submit"
              disabled={isBusy}
              aria-busy={processingCmd}
              aria-label="Simular registro"
              className={`${
                inputText.trim() ? "btn-primary" : "btn-secondary"
              } min-h-11 px-3.5 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-60`}
            >
              {processingCmd ? (
                <Loader2 size={13} className="animate-spin" aria-hidden="true" />
              ) : (
                <Send size={13} aria-hidden="true" />
              )}
              <span className="hidden sm:inline">
                {processingCmd ? "Guardando…" : "Registrar"}
              </span>
            </button>
          </form>

          {inputHint && (
            <p
              id="sim-input-hint"
              role="alert"
              className="rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning"
            >
              {inputHint}
            </p>
          )}

          {lastReceipt && (
            <div
              role="status"
              aria-live="polite"
              className="border-t border-brand-accent-line bg-brand-accent-soft -mx-3.5 sm:-mx-4 px-3.5 sm:px-4 py-3 space-y-1"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-accent">
                  <Check size={13} aria-hidden="true" />
                  <span>
                    Colibrí clasificó:{" "}
                    {lastReceipt.kind === "income"
                      ? "Ingreso"
                      : lastReceipt.kind === "card_payment"
                        ? "Abono a tarjeta"
                        : "Gasto"}
                  </span>
                </span>
                <span
                  translate="no"
                  className="font-mono text-xs font-bold text-ink tabular-nums"
                >
                  {lastReceipt.currency === "USD"
                    ? `${formatUsd(lastReceipt.amount)} (≈ ${formatGtq(lastReceipt.amountGtq)})`
                    : formatGtq(lastReceipt.amountGtq)}
                </span>
              </div>
              <p className="text-xs text-muted">
                <strong className="text-ink">{lastReceipt.merchant}</strong> ·{" "}
                {lastReceipt.category} · {lastReceipt.accountLabel}
              </p>
              <p className="text-xs text-subtle">{lastReceipt.impactSummary}</p>
            </div>
          )}

          {/* Live Recent Movements Feed (flat hairlines — zero nested cards) */}
          <div className="space-y-1.5 pt-1 border-t border-line">
            <div className="flex items-center justify-between text-xs font-medium text-subtle pt-1">
              <span>Movimientos en vivo</span>
              <span translate="no" className="font-mono tabular-nums">
                1 US$ = Q{simState.fxUsdToGtq.toFixed(2)}
              </span>
            </div>
            <ul className="divide-y divide-line">
              {simState.movements.slice(0, 4).map((mov) => {
                const isIncome = mov.kind === "income";
                const isCardPay = mov.kind === "card_payment";
                return (
                  <li
                    key={mov.id}
                    className={`flex items-center justify-between gap-2 py-2.5 text-xs ${
                      mov.isUserAdded ? "bg-brand-accent-soft/60 -mx-3.5 sm:-mx-4 px-3.5 sm:px-4" : ""
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                          isIncome
                            ? "bg-success-soft text-success"
                            : isCardPay
                              ? "bg-brand-accent-soft text-brand-accent"
                              : "bg-surface-soft text-muted"
                        }`}
                      >
                        {isIncome ? (
                          <ArrowDownLeft size={13} aria-hidden="true" />
                        ) : isCardPay ? (
                          <CreditCard size={13} aria-hidden="true" />
                        ) : (
                          <ArrowUpRight size={13} aria-hidden="true" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <p className="font-medium text-ink truncate">{mov.merchant}</p>
                        <p className="text-xs text-subtle truncate">
                          {mov.accountLabel} · {mov.category} · {mov.timestampLabel}
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <span
                        translate="no"
                        className={`font-mono text-xs font-semibold tabular-nums ${
                          isIncome
                            ? "text-success"
                            : isCardPay
                              ? "text-brand-accent"
                              : "text-ink"
                        }`}
                      >
                        {isIncome
                          ? formatGtq(mov.amountGtq, { signed: true })
                          : isCardPay
                            ? formatGtq(mov.amountGtq)
                            : `\u2212${formatGtq(mov.amountGtq)}`}
                      </span>
                      {isCardPay && (
                        <span className="block text-xs text-subtle">Abono</span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}

      {/* TAB 2: BANK STATEMENT OCR SIMULATION (REAL STATE UPDATE + FLAT STRUCTURE) */}
      {activeTab === "ocr" && (
        <div
          id="sim-panel-ocr"
          role="tabpanel"
          aria-labelledby="sim-tab-ocr"
          className="p-3.5 sm:p-4 space-y-4"
        >
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2.5">
              <div>
                <p className="text-xs text-subtle">Captura bancaria de ejemplo</p>
                <p className="text-sm font-semibold text-ink">
                  {SIMULATED_OCR_RECEIPT.institution}
                </p>
              </div>
              <span className="font-mono text-xs text-muted">
                {SIMULATED_OCR_RECEIPT.cardName}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 bg-canvas/70 rounded-lg px-3.5 py-2.5 font-mono text-xs tabular-nums">
              <div>
                <span className="block font-sans text-xs text-subtle">
                  Saldo en Quetzales
                </span>
                <span translate="no" className="text-sm font-bold text-ink">
                  {formatGtq(SIMULATED_OCR_RECEIPT.balanceGtq)}
                </span>
              </div>
              <div>
                <span className="block font-sans text-xs text-subtle">
                  Saldo en Dólares
                </span>
                <span translate="no" className="text-sm font-bold text-ink">
                  {formatUsd(SIMULATED_OCR_RECEIPT.balanceUsd)}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSimulateOcr}
                disabled={isBusy}
                aria-busy={ocrStatus === "scanning"}
                className="btn-primary flex-1 min-h-11 text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {ocrStatus === "scanning" ? (
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                ) : (
                  <Camera size={14} aria-hidden="true" />
                )}
                <span>
                  {ocrStatus === "scanning"
                    ? "Leyendo saldos, corte y pago contado…"
                    : ocrStatus === "done"
                      ? "Captura aplicada a KPIs · Repetir OCR"
                      : "Aplicar escaneo OCR a BI Clásica"}
                </span>
              </button>
              {ocrStatus === "done" && historyStack.length > 0 && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={handleUndo}
                  className="btn-secondary min-h-11 px-3 text-xs font-medium inline-flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <Undo2 size={13} aria-hidden="true" />
                  <span>Deshacer</span>
                </button>
              )}
            </div>
          </div>

          {ocrStatus === "done" ? (
            <div
              role="status"
              aria-live="polite"
              className="border-t border-brand-accent-line pt-3.5 space-y-3"
            >
              <p className="text-xs font-semibold text-brand-accent flex items-center gap-1.5">
                <Check size={14} aria-hidden="true" />
                <span>
                  BI Clásica actualizada arriba sin digitar nada
                  {ocrDeltaGtq && ocrDeltaGtq !== 0
                    ? ` (${formatGtq(ocrDeltaGtq, { signed: true })} en tarjetas)`
                    : ""}
                </span>
              </p>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
                <div>
                  <dt className="text-subtle">Pago contado total</dt>
                  <dd translate="no" className="font-mono font-bold text-ink tabular-nums">
                    {formatGtq(SIMULATED_OCR_RECEIPT.fullPayGtq)}
                  </dd>
                </div>
                <div>
                  <dt className="text-subtle">Pago mínimo</dt>
                  <dd translate="no" className="font-mono font-semibold text-warning tabular-nums">
                    {formatGtq(SIMULATED_OCR_RECEIPT.minimumGtq)}
                  </dd>
                </div>
                <div>
                  <dt className="text-subtle">Fecha de corte</dt>
                  <dd className="font-medium text-ink">
                    {SIMULATED_OCR_RECEIPT.cutDateLabel}
                  </dd>
                </div>
                <div>
                  <dt className="text-subtle">Límite de pago</dt>
                  <dd className="font-medium text-ink">
                    {SIMULATED_OCR_RECEIPT.payDateLabel}
                  </dd>
                </div>
              </dl>
              <p className="rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning leading-relaxed">
                Evitar el pago mínimo este mes ahorra{" "}
                <strong translate="no" className="font-mono tabular-nums">
                  ~{formatGtq(SIMULATED_OCR_RECEIPT.estimatedInterestAvoidedGtq)}
                </strong>{" "}
                en intereses. Mejor tarjeta hoy:{" "}
                <strong>{SIMULATED_OCR_RECEIPT.bestCardToday}</strong>.
              </p>
            </div>
          ) : (
            <p className="text-xs text-subtle leading-relaxed">
              Nunca pedimos usuario ni contraseña bancaria. Subes una captura de BI, BAC o
              Banrural y Colibrí actualiza tus saldos bimoneda y tu libre a 30 días al instante.
            </p>
          )}
        </div>
      )}

      {/* TAB 3: 30-DAY REAL LIQUIDITY RADAR & SNOWBALL (FLAT HIERARCHY) */}
      {activeTab === "radar" && (
        <div
          id="sim-panel-radar"
          role="tabpanel"
          aria-labelledby="sim-tab-radar"
          className="p-3.5 sm:p-4 space-y-4"
        >
          <div className="space-y-2 text-xs">
            <p className="text-xs font-semibold text-ink">
              Fórmula de tu liquidez libre a 30 días
            </p>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-muted">Capital en bancos y efectivo</span>
                <span translate="no" className="font-mono font-semibold text-ink tabular-nums">
                  +{formatGtq(metrics.liquidCapitalGtq)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted">Cuentas por cobrar este mes</span>
                <span translate="no" className="font-mono font-semibold text-success tabular-nums">
                  +{formatGtq(metrics.receivablesGtq)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted">Tarjetas bimoneda al corte</span>
                <span translate="no" className="font-mono font-semibold text-warning tabular-nums">
                  {"\u2212"}{formatGtq(metrics.totalCardDebtGtq)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted">Gastos fijos pendientes</span>
                <span translate="no" className="font-mono font-semibold text-muted tabular-nums">
                  {"\u2212"}{formatGtq(metrics.fixedExpensesGtq)}
                </span>
              </div>
              <div className="flex items-center justify-between border-t border-line pt-2 mt-1">
                <span className="font-semibold text-ink">Libre real disponible</span>
                <span
                  translate="no"
                  className={`font-mono text-sm font-bold tabular-nums ${
                    metrics.freeLiquidity30dGtq >= 0 ? "text-success" : "text-danger-text"
                  }`}
                >
                  {formatGtq(metrics.freeLiquidity30dGtq)}
                </span>
              </div>
            </div>
          </div>

          <div className="border-t border-line pt-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-ink">
                ¿Y si abonas extra a tu tarjeta más cara?
              </p>
              <div className="inline-flex items-center gap-1">
                {EXTRA_PAYMENT_OPTIONS.map((amount) => {
                  const selected = extraMonthlyGtq === amount;
                  return (
                    <button
                      key={amount}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setExtraMonthlyGtq(amount)}
                      className={`min-h-11 sm:min-h-9 rounded-lg border px-2.5 font-mono text-xs font-semibold tabular-nums transition-colors motion-reduce:transition-none cursor-pointer ${
                        selected
                          ? "border-brand-accent-line bg-brand-accent-soft text-brand-accent"
                          : "border-line bg-canvas text-muted hover:text-ink"
                      }`}
                    >
                      +Q{amount}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 bg-canvas/70 rounded-lg px-3.5 py-2.5 text-xs">
              <div>
                <span className="block text-subtle">Tiempo hasta Q0</span>
                <span className="font-mono font-bold text-ink tabular-nums">
                  {snowball.acceleratedMonths} meses{" "}
                  <span className="font-normal text-success">
                    ({"\u2212"}{snowball.monthsSaved}m)
                  </span>
                </span>
              </div>
              <div>
                <span className="block text-subtle">Intereses evitados</span>
                <span translate="no" className="font-mono font-bold text-success tabular-nums">
                  ~{formatGtq(snowball.interestSavedGtq)}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Conversion Bridge Footer inside Simulator */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface-soft px-3.5 py-2.5">
        <span className="text-xs text-muted">
          Esto mismo corre con tus cuentas reales en 2 minutos.
        </span>
        <button
          type="button"
          onClick={onStartTrial}
          className="inline-flex min-h-11 sm:min-h-9 items-center gap-1 text-xs font-semibold text-brand-accent hover:underline cursor-pointer"
        >
          <span>Probar con mis números</span>
          <ArrowRight size={13} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
