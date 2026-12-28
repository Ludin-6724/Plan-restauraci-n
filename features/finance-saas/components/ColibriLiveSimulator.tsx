"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Camera,
  Check,
  CreditCard,
  Loader2,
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

const EXTRA_PAYMENT_OPTIONS = [250, 500, 1000] as const;

type FeedbackBanner =
  | { type: "command"; command: ParsedSimulatorCommand }
  | { type: "ocr"; deltaGtq: number };

export function ColibriLiveSimulator({
  onStartTrial,
}: {
  onStartTrial: () => void;
}) {
  const [simState, setSimState] = useState<SimulatorState>(() =>
    createInitialSimulatorState()
  );
  const [historyStack, setHistoryStack] = useState<SimulatorState[]>([]);
  const [inputText, setInputText] = useState("");
  const [feedback, setFeedback] = useState<FeedbackBanner | null>(null);
  const [inputHint, setInputHint] = useState<string | null>(null);
  const [processingCmd, setProcessingCmd] = useState(false);
  const [ocrScanning, setOcrScanning] = useState(false);
  const [extraMonthlyGtq, setExtraMonthlyGtq] = useState<number>(500);

  const counterRef = useRef(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const cmdTimerRef = useRef<number | null>(null);
  const ocrTimerRef = useRef<number | null>(null);
  const simStateRef = useRef(simState);

  useEffect(() => {
    simStateRef.current = simState;
  }, [simState]);

  useEffect(() => {
    return () => {
      if (cmdTimerRef.current !== null) window.clearTimeout(cmdTimerRef.current);
      if (ocrTimerRef.current !== null) window.clearTimeout(ocrTimerRef.current);
    };
  }, []);

  const isBusy = processingCmd || ocrScanning;
  const metrics = useMemo(() => computeSimulatorMetrics(simState), [simState]);
  const snowball = useMemo(
    () => computeDebtSnowballPreview(metrics.totalCardDebtGtq, extraMonthlyGtq),
    [metrics.totalCardDebtGtq, extraMonthlyGtq]
  );

  // Proportional bar math (Capital + Receivables vs Cards + Fixed)
  const scaleMax = Math.max(
    metrics.totalAvailableGtq,
    metrics.totalCommittedGtq,
    1
  );
  const capitalPct = Math.round((metrics.liquidCapitalGtq / scaleMax) * 100);
  const receivablesPct = Math.max(
    0,
    Math.min(100 - capitalPct, Math.round((metrics.receivablesGtq / scaleMax) * 100))
  );
  const cardsPct = Math.round((metrics.totalCardDebtGtq / scaleMax) * 100);
  const fixedPct = Math.max(
    0,
    Math.min(100 - cardsPct, Math.round((metrics.fixedExpensesGtq / scaleMax) * 100))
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
    const delayMs = prefersReduced ? 0 : 180;

    const commit = () => {
      cmdTimerRef.current = null;
      const current = simStateRef.current;
      const { nextState } = applySimulatorCommand(current, parsed.command, movementId);
      setHistoryStack((prev) => [...prev.slice(-9), current]);
      setSimState(nextState);
      setFeedback({ type: "command", command: parsed.command });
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

  const handleSimulateOcr = () => {
    if (isBusy) return;
    setInputHint(null);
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
      setFeedback({ type: "ocr", deltaGtq });
      setOcrScanning(false);
    };

    if (prefersReduced) {
      commitOcr();
      return;
    }
    setOcrScanning(true);
    ocrTimerRef.current = window.setTimeout(commitOcr, 320);
  };

  const handleUndo = () => {
    if (isBusy || historyStack.length === 0) return;
    clearPendingTimers();
    const previous = historyStack[historyStack.length - 1]!;
    setSimState(previous);
    setHistoryStack((prev) => prev.slice(0, -1));
    setFeedback(null);
    setInputHint(null);
  };

  const handleReset = () => {
    if (isBusy) return;
    clearPendingTimers();
    setSimState(createInitialSimulatorState());
    setHistoryStack([]);
    setFeedback(null);
    setInputHint(null);
    setInputText("");
  };

  return (
    <div className="rounded-2xl border border-line-strong bg-surface-1 overflow-hidden">
      {/* 1. Workspace Cockpit Window Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface px-4 sm:px-5 py-2.5">
        <div className="flex items-center gap-2 min-w-0 text-xs">
          <span
            aria-hidden="true"
            className="h-2 w-2 rounded-full bg-success shrink-0"
          />
          <span className="font-semibold text-ink truncate">
            Vista interactiva en vivo
          </span>
          <span className="hidden sm:inline text-subtle">
            · Datos de ejemplo en Guatemala (TC 1 US$ = Q{simState.fxUsdToGtq.toFixed(2)})
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {historyStack.length > 0 ? (
            <>
              <button
                type="button"
                disabled={isBusy}
                onClick={handleUndo}
                className="inline-flex min-h-10 sm:min-h-8 items-center gap-1 rounded-lg border border-line bg-surface-raised px-2.5 text-xs font-medium text-muted hover:text-ink transition-colors motion-reduce:transition-none cursor-pointer disabled:opacity-50"
              >
                <Undo2 size={12} aria-hidden="true" />
                <span>Deshacer</span>
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={handleReset}
                aria-label="Reiniciar cifras de ejemplo"
                title="Reiniciar cifras de ejemplo"
                className="inline-flex min-h-10 min-w-10 sm:min-h-8 sm:min-w-8 items-center justify-center rounded-lg border border-line bg-surface-raised text-muted hover:text-ink transition-colors motion-reduce:transition-none cursor-pointer disabled:opacity-50"
              >
                <RotateCcw size={12} aria-hidden="true" />
              </button>
            </>
          ) : (
            <span className="text-xs text-subtle">Sin registro · Toca para probar</span>
          )}
        </div>
      </div>

      {/* 2. Primary Financial Telemetry + Visual 30-Day Liquidity Bar */}
      <div className="grid grid-cols-1 gap-5 border-b border-line bg-canvas px-4 sm:px-6 py-4 sm:py-5 lg:grid-cols-12 lg:items-center">
        {/* Hero KPIs: 30d Free Liquidity & Daily Safe-to-Spend */}
        <div className="lg:col-span-6 grid grid-cols-2 divide-x divide-line">
          <div className="pr-4">
            <p className="text-xs font-medium text-muted">Liquidez libre a 30 días</p>
            <p
              translate="no"
              className={`mt-1 font-mono text-xl sm:text-2xl font-bold tracking-tight tabular-nums ${
                metrics.freeLiquidity30dGtq >= 0 ? "text-success" : "text-danger-text"
              }`}
            >
              {formatGtq(metrics.freeLiquidity30dGtq)}
            </p>
            <p className="mt-0.5 text-xs text-subtle">
              Dinero real libre este mes
            </p>
          </div>

          <div className="pl-4">
            <p className="text-xs font-medium text-muted">Disponible por día</p>
            <p
              translate="no"
              className="mt-1 font-mono text-xl sm:text-2xl font-bold tracking-tight text-ink tabular-nums"
            >
              {formatGtq(metrics.dailySafeToSpendGtq)}
            </p>
            <p className="mt-0.5 text-xs text-subtle">
              Cupo diario seguro (30d)
            </p>
          </div>
        </div>

        {/* Visual Liquidity Equation Bars (Makes Q9,250 - Q5,700 = Q3,550 instantly clear) */}
        <div className="lg:col-span-6 space-y-2.5 lg:border-l lg:border-line lg:pl-6">
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-muted">
                Banco ({formatGtq(metrics.liquidCapitalGtq)}) + Por cobrar (
                {formatGtq(metrics.receivablesGtq)})
              </span>
              <span
                translate="no"
                className="font-mono font-semibold text-ink tabular-nums shrink-0"
              >
                {formatGtq(metrics.totalAvailableGtq)}
              </span>
            </div>
            <div
              aria-hidden="true"
              className="flex h-2 w-full overflow-hidden rounded-full bg-surface-soft"
            >
              <div
                style={{ width: `${capitalPct}%` }}
                className="bg-primary transition-[width] duration-300 motion-reduce:transition-none"
              />
              <div
                style={{ width: `${receivablesPct}%` }}
                className="bg-success transition-[width] duration-300 motion-reduce:transition-none"
              />
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-muted">
                Tarjetas ({formatGtq(metrics.totalCardDebtGtq)}) + Fijos (
                {formatGtq(metrics.fixedExpensesGtq)})
              </span>
              <span
                translate="no"
                className="font-mono font-semibold text-warning tabular-nums shrink-0"
              >
                {"\u2212"}
                {formatGtq(metrics.totalCommittedGtq)}
              </span>
            </div>
            <div
              aria-hidden="true"
              className="flex h-2 w-full overflow-hidden rounded-full bg-surface-soft"
            >
              <div
                style={{ width: `${cardsPct}%` }}
                className="bg-warning transition-[width] duration-300 motion-reduce:transition-none"
              />
              <div
                style={{ width: `${fixedPct}%` }}
                className="bg-subtle/60 transition-[width] duration-300 motion-reduce:transition-none"
              />
            </div>
          </div>
        </div>
      </div>

      {/* 3. 12-Column Split Workspace Body: Left Command/Movements (7) + Right Cards/Snowball (5) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-line">
        {/* LEFT 7 COLS: Natural Language Capture + 1-Tap OCR + Live Movements */}
        <div className="lg:col-span-7 p-4 sm:p-5 space-y-4 bg-surface-1">
          <div className="space-y-2">
            <p className="text-xs font-medium text-muted text-pretty">
              Toca un ejemplo o simula una captura bancaria:
            </p>
            <div className="flex flex-wrap gap-1.5">
              {SIMULATOR_QUICK_PROMPTS.map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  disabled={isBusy}
                  onClick={() => executeCommand(chip.text)}
                  className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-full border border-line bg-surface-raised px-3 py-1 text-xs font-medium text-ink hover:border-line-strong hover:bg-surface-soft transition-colors motion-reduce:transition-none cursor-pointer disabled:opacity-60"
                >
                  <ArrowUpRight size={12} className="text-muted shrink-0" aria-hidden="true" />
                  <span>{chip.label}</span>
                </button>
              ))}

              <button
                type="button"
                disabled={isBusy}
                aria-busy={ocrScanning}
                onClick={handleSimulateOcr}
                className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-full border border-line-strong bg-surface-soft px-3 py-1 text-xs font-semibold text-ink hover:bg-hover transition-colors motion-reduce:transition-none cursor-pointer disabled:opacity-60"
              >
                {ocrScanning ? (
                  <Loader2 size={12} className="animate-spin shrink-0" aria-hidden="true" />
                ) : (
                  <Camera size={12} className="text-ink shrink-0" aria-hidden="true" />
                )}
                <span>{ocrScanning ? "Leyendo captura BI…" : "Escanear captura BI (OCR)"}</span>
              </button>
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
              placeholder="Ej: Gasté Q85 en café o Compré $20 en Amazon…"
              className="input-field min-h-11 flex-1 text-xs sm:text-sm"
            />
            <button
              type="submit"
              disabled={isBusy}
              aria-busy={processingCmd}
              aria-label="Simular registro"
              className={`${
                inputText.trim() ? "btn-primary" : "btn-secondary"
              } min-h-11 px-4 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-60`}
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

          {feedback?.type === "command" && (
            <div
              role="status"
              aria-live="polite"
              className="border-y border-line-strong bg-surface-soft/55 -mx-4 sm:-mx-5 px-4 sm:px-5 py-2.5 space-y-1"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
                  <Check size={13} className="text-success" aria-hidden="true" />
                  <span>
                    Clasificado:{" "}
                    {feedback.command.kind === "income"
                      ? "Ingreso"
                      : feedback.command.kind === "card_payment"
                        ? "Abono a tarjeta"
                        : "Gasto"}
                  </span>
                </span>
                <span
                  translate="no"
                  className="font-mono font-bold text-ink tabular-nums"
                >
                  {feedback.command.currency === "USD"
                    ? `${formatUsd(feedback.command.amount)} (≈ ${formatGtq(feedback.command.amountGtq)})`
                    : formatGtq(feedback.command.amountGtq)}
                </span>
              </div>
              <p className="text-xs text-muted">
                <strong className="text-ink">{feedback.command.merchant}</strong> ·{" "}
                {feedback.command.category} · {feedback.command.accountLabel}
              </p>
            </div>
          )}

          {feedback?.type === "ocr" && (
            <div
              role="status"
              aria-live="polite"
              className="border-y border-line-strong bg-surface-soft/55 -mx-4 sm:-mx-5 px-4 sm:px-5 py-2.5 space-y-1 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
                  <Check size={13} className="text-success" aria-hidden="true" />
                  <span>OCR leyó estado de cuenta BI Clásica</span>
                </span>
                <span translate="no" className="font-mono font-bold text-ink tabular-nums">
                  {formatGtq(SIMULATED_OCR_RECEIPT.balanceGtq)} +{" "}
                  {formatUsd(SIMULATED_OCR_RECEIPT.balanceUsd)}
                </span>
              </div>
              <p className="text-muted">
                Corte {SIMULATED_OCR_RECEIPT.cutDateLabel.toLowerCase()} · Contado{" "}
                <strong translate="no" className="font-mono text-ink tabular-nums">
                  {formatGtq(SIMULATED_OCR_RECEIPT.fullPayGtq)}
                </strong>{" "}
                (evitas ~{formatGtq(SIMULATED_OCR_RECEIPT.estimatedInterestAvoidedGtq)} de interés).
              </p>
            </div>
          )}

          {/* Live Movements Ledger */}
          <div className="space-y-1 pt-1">
            <div className="flex items-center justify-between text-xs font-medium text-subtle pb-1">
              <span>Movimientos recientes</span>
              <span>En vivo</span>
            </div>
            <ul className="divide-y divide-line border-t border-line">
              {simState.movements.slice(0, 3).map((mov) => {
                const isIncome = mov.kind === "income";
                const isCardPay = mov.kind === "card_payment";
                return (
                  <li
                    key={mov.id}
                    className={`flex items-center justify-between gap-2 py-2.5 text-xs ${
                      mov.isUserAdded
                        ? "bg-surface-soft/50 -mx-4 sm:-mx-5 px-4 sm:px-5"
                        : ""
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                          isIncome
                            ? "bg-success-soft text-success"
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
                          {mov.accountLabel} · {mov.category}
                        </p>
                      </div>
                    </div>
                    <span
                      translate="no"
                      className={`font-mono text-xs font-semibold tabular-nums shrink-0 ${
                        isIncome
                          ? "text-success"
                          : isCardPay
                            ? "text-muted"
                            : "text-ink"
                      }`}
                    >
                      {isIncome
                        ? formatGtq(mov.amountGtq, { signed: true })
                        : isCardPay
                          ? `${formatGtq(mov.amountGtq)} · Abono`
                          : `\u2212${formatGtq(mov.amountGtq)}`}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>

        {/* RIGHT 5 COLS: Bimoneda Cards Radar + Debt Payoff Accelerator */}
        <div className="lg:col-span-5 p-4 sm:p-5 space-y-4 bg-surface/65 flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-ink">
                Tarjetas bimoneda (Q y US$)
              </p>
              <span className="rounded-full border border-line bg-surface-raised px-2.5 py-0.5 text-xs text-muted">
                Usar hoy: <strong className="text-ink font-medium">{metrics.recommendedCardName}</strong>{" "}
                ({metrics.recommendedCardWindowLabel})
              </span>
            </div>

            <div className="divide-y divide-line border-y border-line">
              {simState.cards.map((card) => {
                const cardTotalGtq =
                  card.balanceGtq + card.balanceUsd * simState.fxUsdToGtq;
                const utilPct = Math.min(
                  100,
                  Math.max(4, Math.round((cardTotalGtq / card.limitGtq) * 100))
                );
                return (
                  <div key={card.id} className="py-3 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-ink">{card.name}</span>
                        <span className="ml-2 text-subtle">
                          Corte {card.cutDay} · Pago {card.payDay}
                        </span>
                      </div>
                      <span
                        translate="no"
                        className="font-mono font-bold text-ink tabular-nums"
                      >
                        {formatGtq(cardTotalGtq)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-subtle font-mono tabular-nums">
                      <span translate="no">
                        {formatGtq(card.balanceGtq)} · {formatUsd(card.balanceUsd)}
                      </span>
                      <span>{utilPct}% de límite</span>
                    </div>

                    <div
                      aria-hidden="true"
                      className="h-1.5 w-full overflow-hidden rounded-full bg-surface-soft"
                    >
                      <div
                        style={{ width: `${utilPct}%` }}
                        className={`h-full transition-[width] duration-300 motion-reduce:transition-none ${
                          utilPct >= 45 ? "bg-warning" : "bg-primary"
                        }`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Debt Snowball Mini-Accelerator */}
          <div className="space-y-2.5 pt-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-muted">
                Si abonas extra al mes:
              </span>
              <div className="inline-flex items-center gap-1">
                {EXTRA_PAYMENT_OPTIONS.map((amount) => {
                  const selected = extraMonthlyGtq === amount;
                  return (
                    <button
                      key={amount}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setExtraMonthlyGtq(amount)}
                      className={`min-h-9 rounded-lg border px-2 font-mono text-xs font-semibold tabular-nums transition-colors motion-reduce:transition-none cursor-pointer ${
                        selected
                          ? "border-line-strong bg-surface-raised text-ink"
                          : "border-transparent text-subtle hover:text-ink"
                      }`}
                    >
                      +Q{amount}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 bg-canvas/80 rounded-xl px-3.5 py-2.5 text-xs">
              <div>
                <span className="block text-subtle">Sales de tarjetas en</span>
                <span className="font-mono font-bold text-ink tabular-nums">
                  {snowball.acceleratedMonths} meses{" "}
                  <span className="font-normal text-success">
                    ({"\u2212"}
                    {snowball.monthsSaved}m)
                  </span>
                </span>
              </div>
              <div className="text-right">
                <span className="block text-subtle">Intereses evitados</span>
                <span
                  translate="no"
                  className="font-mono font-bold text-success tabular-nums"
                >
                  ~{formatGtq(snowball.interestSavedGtq)}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 4. Cockpit Conversion Bridge Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-surface px-4 sm:px-6 py-3">
        <span className="text-xs text-muted">
          Conecta tus saldos reales en 2 minutos, sin dar claves bancarias.
        </span>
        <button
          type="button"
          onClick={onStartTrial}
          className="inline-flex min-h-10 sm:min-h-8 items-center gap-1.5 text-xs font-semibold text-ink hover:text-primary-bright transition-colors motion-reduce:transition-none cursor-pointer"
        >
          <span>Usar con mis cuentas reales</span>
          <ArrowRight size={13} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
