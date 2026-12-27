"use client";

import { useMemo, useRef, useState } from "react";
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Camera,
  Check,
  CreditCard,
  Mic,
  RotateCcw,
  Send,
  Sparkles,
  Undo2,
} from "lucide-react";
import {
  SIMULATED_OCR_RECEIPT,
  SIMULATOR_QUICK_PROMPTS,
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

const TABS: Array<{ id: SimulatorTab; label: string; icon: typeof Mic }> = [
  { id: "voice", label: "Chat IA", icon: Mic },
  { id: "ocr", label: "OCR Bancario", icon: Camera },
  { id: "radar", label: "Radar 30d", icon: BarChart3 },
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

  // Radar tab interactive extra payment
  const [extraMonthlyGtq, setExtraMonthlyGtq] = useState<number>(500);

  const counterRef = useRef(0);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const metrics = useMemo(() => computeSimulatorMetrics(simState), [simState]);
  const snowball = useMemo(
    () => computeDebtSnowballPreview(metrics.totalCardDebtGtq, extraMonthlyGtq),
    [metrics.totalCardDebtGtq, extraMonthlyGtq]
  );

  const executeCommand = (raw: string) => {
    const parsed = parseSimulatorCommand(raw, simState.fxUsdToGtq);
    if (!parsed.ok) {
      setInputHint(parsed.hint);
      return;
    }

    setInputHint(null);
    setProcessingCmd(true);
    counterRef.current += 1;
    const movementId = `user-sim-${counterRef.current}`;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const delayMs = prefersReduced ? 0 : 220;

    window.setTimeout(() => {
      setHistoryStack((prev) => [...prev.slice(-9), simState]);
      const { nextState } = applySimulatorCommand(
        simState,
        parsed.command,
        movementId
      );
      setSimState(nextState);
      setLastReceipt(parsed.command);
      setInputText("");
      setProcessingCmd(false);
    }, delayMs);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (processingCmd) return;
    executeCommand(inputText);
  };

  const handleUndo = () => {
    if (historyStack.length === 0) return;
    const previous = historyStack[historyStack.length - 1]!;
    setSimState(previous);
    setHistoryStack((prev) => prev.slice(0, -1));
    setLastReceipt(null);
    setInputHint(null);
  };

  const handleReset = () => {
    setSimState(createInitialSimulatorState());
    setHistoryStack([]);
    setLastReceipt(null);
    setInputHint(null);
    setInputText("");
  };

  const handleSimulateOcr = () => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) {
      setOcrStatus("done");
      return;
    }
    setOcrStatus("scanning");
    window.setTimeout(() => {
      setOcrStatus("done");
    }, 380);
  };

  return (
    <div className="rounded-2xl border border-line-strong bg-surface-raised shadow-sm overflow-hidden">
      {/* Instrument Top Chrome */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface-soft px-3.5 py-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <span
            aria-hidden="true"
            className="h-2 w-2 rounded-full bg-primary shrink-0"
          />
          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted truncate">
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
                className={`inline-flex min-h-11 sm:min-h-9 items-center justify-center gap-1.5 rounded-lg px-2 sm:px-2.5 text-[11px] font-semibold transition cursor-pointer truncate ${
                  active
                    ? "bg-primary text-on-primary"
                    : "text-muted hover:text-ink hover:bg-hover"
                }`}
              >
                <Icon size={12} aria-hidden="true" className="shrink-0" />
                <span className="truncate">{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Live Financial KPI Strip */}
      <div className="grid grid-cols-3 divide-x divide-line border-b border-line bg-canvas">
        <div className="px-3 py-2.5 sm:px-4">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-subtle">
            Capital
          </p>
          <p className="mt-0.5 font-mono text-xs sm:text-sm font-bold text-ink tabular-nums">
            {formatGtq(metrics.liquidCapitalGtq)}
          </p>
        </div>
        <div className="px-3 py-2.5 sm:px-4">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-subtle">
            Tarjetas Q+US$
          </p>
          <p className="mt-0.5 font-mono text-xs sm:text-sm font-bold text-warning tabular-nums">
            {formatGtq(metrics.totalCardDebtGtq)}
          </p>
        </div>
        <div className="px-3 py-2.5 sm:px-4">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-subtle">
            Libre 30d
          </p>
          <p
            className={`mt-0.5 font-mono text-xs sm:text-sm font-bold tabular-nums ${
              metrics.freeLiquidity30dGtq >= 0 ? "text-success" : "text-danger-text"
            }`}
          >
            {formatGtq(metrics.freeLiquidity30dGtq)}
          </p>
        </div>
      </div>

      {/* TAB 1: VOICE / CHAT LIVE PARSER */}
      {activeTab === "voice" && (
        <div
          id="sim-panel-voice"
          role="tabpanel"
          aria-labelledby="sim-tab-voice"
          className="p-3.5 sm:p-4 space-y-3.5"
        >
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-ink">
                Toca un ejemplo o escribe un gasto real en Q / US$:
              </p>
              {historyStack.length > 0 && (
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={handleUndo}
                    className="inline-flex min-h-11 sm:min-h-9 items-center gap-1 rounded-lg border border-line bg-surface-soft px-2.5 text-[11px] font-medium text-muted hover:text-ink transition cursor-pointer"
                  >
                    <Undo2 size={11} aria-hidden="true" />
                    <span>Deshacer</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleReset}
                    aria-label="Reiniciar demo"
                    title="Reiniciar cifras de ejemplo"
                    className="inline-flex min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 items-center justify-center rounded-lg border border-line bg-surface-soft text-muted hover:text-ink transition cursor-pointer"
                  >
                    <RotateCcw size={12} aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {SIMULATOR_QUICK_PROMPTS.map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  disabled={processingCmd}
                  onClick={() => executeCommand(chip.text)}
                  className="inline-flex min-h-11 sm:min-h-9 items-center gap-1 rounded-full border border-line bg-surface-soft px-3 py-1 text-[11px] font-medium text-ink hover:border-primary hover:text-primary-bright transition cursor-pointer disabled:opacity-60"
                >
                  <Sparkles size={11} className="text-primary-bright shrink-0" aria-hidden="true" />
                  <span>{chip.label}</span>
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleSubmit} className="flex items-center gap-2">
            <input
              type="text"
              value={inputText}
              onChange={(e) => {
                setInputText(e.target.value);
                if (inputHint) setInputHint(null);
              }}
              aria-label="Escribe un gasto, ingreso o abono de prueba"
              placeholder="Ej: Gasté Q120 en gasolina o Compré $20 en Amazon…"
              className="input-field min-h-11 flex-1 text-xs sm:text-sm"
            />
            <button
              type="submit"
              disabled={processingCmd || !inputText.trim()}
              aria-label="Simular registro"
              className="btn-primary min-h-11 px-3.5 text-xs inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
            >
              <Send size={13} aria-hidden="true" />
              <span className="hidden sm:inline">Registrar</span>
            </button>
          </form>

          {inputHint && (
            <p
              role="alert"
              className="rounded-xl border border-warning-line bg-warning-soft px-3 py-2 text-[11px] text-warning"
            >
              {inputHint}
            </p>
          )}

          {lastReceipt && (
            <div
              role="status"
              aria-live="polite"
              className="rounded-xl border border-primary/40 bg-surface-soft p-3 space-y-1.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-primary-bright">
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
                <span className="font-mono text-xs font-bold text-ink tabular-nums">
                  {lastReceipt.currency === "USD"
                    ? `${formatUsd(lastReceipt.amount)} (≈ ${formatGtq(lastReceipt.amountGtq)})`
                    : formatGtq(lastReceipt.amountGtq)}
                </span>
              </div>
              <p className="text-[11px] text-muted">
                <strong className="text-ink">{lastReceipt.merchant}</strong> ·{" "}
                {lastReceipt.category} · {lastReceipt.accountLabel}
              </p>
              <p className="text-[11px] text-subtle">{lastReceipt.impactSummary}</p>
            </div>
          )}

          {/* Live Recent Movements Feed */}
          <div className="space-y-1.5 pt-1">
            <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-subtle">
              <span>Movimientos en vivo</span>
              <span>TC 1 US$ = Q{simState.fxUsdToGtq.toFixed(2)}</span>
            </div>
            <ul className="divide-y divide-line rounded-xl border border-line bg-canvas overflow-hidden">
              {simState.movements.slice(0, 4).map((mov) => {
                const isIncome = mov.kind === "income";
                const isCardPay = mov.kind === "card_payment";
                return (
                  <li
                    key={mov.id}
                    className={`flex items-center justify-between gap-2 px-3 py-2 text-xs ${
                      mov.isUserAdded ? "bg-primary/8" : ""
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg ${
                          isIncome
                            ? "bg-success-soft text-success"
                            : isCardPay
                              ? "bg-primary/14 text-primary-bright"
                              : "bg-surface-soft text-muted"
                        }`}
                      >
                        {isIncome ? (
                          <ArrowDownLeft size={12} aria-hidden="true" />
                        ) : isCardPay ? (
                          <CreditCard size={12} aria-hidden="true" />
                        ) : (
                          <ArrowUpRight size={12} aria-hidden="true" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <p className="font-medium text-ink truncate">{mov.merchant}</p>
                        <p className="text-[10px] text-subtle truncate">
                          {mov.accountLabel} · {mov.category} · {mov.timestampLabel}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`font-mono text-xs font-semibold tabular-nums shrink-0 ${
                        isIncome ? "text-success" : "text-ink"
                      }`}
                    >
                      {isIncome
                        ? formatGtq(mov.amountGtq, { signed: true })
                        : `-${formatGtq(mov.amountGtq)}`}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}

      {/* TAB 2: BANK STATEMENT OCR SIMULATION */}
      {activeTab === "ocr" && (
        <div
          id="sim-panel-ocr"
          role="tabpanel"
          aria-labelledby="sim-tab-ocr"
          className="p-3.5 sm:p-4 space-y-3.5"
        >
          <div className="rounded-xl border border-line bg-surface-soft p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-subtle">
                  Captura bancaria de ejemplo
                </p>
                <p className="text-xs font-semibold text-ink">
                  {SIMULATED_OCR_RECEIPT.institution}
                </p>
              </div>
              <span className="rounded-md border border-line bg-canvas px-2 py-0.5 font-mono text-[10px] text-muted">
                {SIMULATED_OCR_RECEIPT.cardName}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5 font-mono text-xs tabular-nums">
              <div className="rounded-lg border border-line bg-canvas p-2.5">
                <span className="block font-sans text-[10px] text-subtle">
                  Saldo en Quetzales
                </span>
                <span className="font-bold text-ink">
                  {formatGtq(SIMULATED_OCR_RECEIPT.balanceGtq)}
                </span>
              </div>
              <div className="rounded-lg border border-line bg-canvas p-2.5">
                <span className="block font-sans text-[10px] text-subtle">
                  Saldo en Dólares
                </span>
                <span className="font-bold text-ink">
                  {formatUsd(SIMULATED_OCR_RECEIPT.balanceUsd)}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleSimulateOcr}
              disabled={ocrStatus === "scanning"}
              className="btn-primary w-full min-h-11 text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <Camera size={14} aria-hidden="true" />
              <span>
                {ocrStatus === "scanning"
                  ? "Leyendo saldos, corte y pago contado…"
                  : ocrStatus === "done"
                    ? "Captura leída · Repetir simulación OCR"
                    : "Probar escaneo OCR bancario"}
              </span>
            </button>
          </div>

          {ocrStatus === "done" ? (
            <div
              role="status"
              aria-live="polite"
              className="space-y-2.5 rounded-xl border border-primary/40 bg-canvas p-3.5"
            >
              <p className="text-[11px] font-semibold text-primary-bright flex items-center gap-1.5">
                <Check size={13} aria-hidden="true" />
                <span>4 campos actualizados sin digitar nada</span>
              </p>
              <dl className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <dt className="text-[10px] text-subtle">Pago contado total</dt>
                  <dd className="font-mono font-bold text-ink tabular-nums">
                    {formatGtq(SIMULATED_OCR_RECEIPT.fullPayGtq)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[10px] text-subtle">Pago mínimo</dt>
                  <dd className="font-mono font-semibold text-warning tabular-nums">
                    {formatGtq(SIMULATED_OCR_RECEIPT.minimumGtq)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[10px] text-subtle">Fecha de corte</dt>
                  <dd className="font-medium text-ink">
                    {SIMULATED_OCR_RECEIPT.cutDateLabel}
                  </dd>
                </div>
                <div>
                  <dt className="text-[10px] text-subtle">Límite de pago</dt>
                  <dd className="font-medium text-ink">
                    {SIMULATED_OCR_RECEIPT.payDateLabel}
                  </dd>
                </div>
              </dl>
              <div className="rounded-lg border border-warning-line bg-warning-soft px-3 py-2 text-[11px] text-warning leading-relaxed">
                Evitar el pago mínimo este mes te ahorra{" "}
                <strong className="font-mono tabular-nums">
                  ~{formatGtq(SIMULATED_OCR_RECEIPT.estimatedInterestAvoidedGtq)}
                </strong>{" "}
                en intereses. Mejor tarjeta hoy:{" "}
                <strong>{SIMULATED_OCR_RECEIPT.bestCardToday}</strong>.
              </div>
            </div>
          ) : (
            <p className="text-[11px] text-subtle leading-relaxed">
              Nunca te pedimos usuario ni contraseña bancaria. Solo subes una captura de BI, BAC o
              Banrural y Colibrí actualiza tus saldos bimoneda al instante.
            </p>
          )}
        </div>
      )}

      {/* TAB 3: 30-DAY REAL LIQUIDITY RADAR & SNOWBALL */}
      {activeTab === "radar" && (
        <div
          id="sim-panel-radar"
          role="tabpanel"
          aria-labelledby="sim-tab-radar"
          className="p-3.5 sm:p-4 space-y-3.5"
        >
          <div className="rounded-xl border border-line bg-canvas p-3 space-y-1.5 text-xs">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-subtle pb-1">
              Tu liquidez real a 30 días (sin engañarte)
            </p>
            <div className="flex items-center justify-between">
              <span className="text-muted">Capital en bancos y efectivo</span>
              <span className="font-mono font-semibold text-ink tabular-nums">
                +{formatGtq(metrics.liquidCapitalGtq)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted">Cuentas por cobrar este mes</span>
              <span className="font-mono font-semibold text-success tabular-nums">
                +{formatGtq(metrics.receivablesGtq)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted">Tarjetas bimoneda al corte</span>
              <span className="font-mono font-semibold text-warning tabular-nums">
                -{formatGtq(metrics.totalCardDebtGtq)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted">Gastos fijos pendientes</span>
              <span className="font-mono font-semibold text-muted tabular-nums">
                -{formatGtq(metrics.fixedExpensesGtq)}
              </span>
            </div>
            <div className="flex items-center justify-between border-t border-line pt-2 mt-1">
              <span className="font-semibold text-ink">Libre real disponible</span>
              <span
                className={`font-mono text-sm font-bold tabular-nums ${
                  metrics.freeLiquidity30dGtq >= 0 ? "text-success" : "text-danger-text"
                }`}
              >
                {formatGtq(metrics.freeLiquidity30dGtq)}
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-line bg-surface-soft p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-ink">
                ¿Y si abonas extra a tu deuda más cara?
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
                      className={`min-h-11 sm:min-h-9 rounded-lg border px-2.5 font-mono text-[11px] font-semibold tabular-nums transition cursor-pointer ${
                        selected
                          ? "border-primary bg-primary text-on-primary"
                          : "border-line bg-canvas text-muted hover:text-ink"
                      }`}
                    >
                      +Q{amount}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-lg border border-line bg-canvas p-2.5">
                <span className="block text-[10px] text-subtle">Tiempo hasta Q0</span>
                <span className="font-mono font-bold text-ink tabular-nums">
                  {snowball.acceleratedMonths} meses{" "}
                  <span className="text-[11px] font-normal text-success">
                    (−{snowball.monthsSaved}m)
                  </span>
                </span>
              </div>
              <div className="rounded-lg border border-line bg-canvas p-2.5">
                <span className="block text-[10px] text-subtle">Intereses evitados</span>
                <span className="font-mono font-bold text-success tabular-nums">
                  ~{formatGtq(snowball.interestSavedGtq)}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Subtle Conversion Bridge Footer inside Simulator */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface-soft px-3.5 py-2.5">
        <span className="text-[11px] text-muted">
          Esto mismo corre con tus cuentas reales en 2 minutos.
        </span>
        <button
          type="button"
          onClick={onStartTrial}
          className="inline-flex min-h-11 sm:min-h-9 items-center gap-1 text-xs font-semibold text-primary-bright hover:underline cursor-pointer"
        >
          <span>Probar con mis números</span>
          <ArrowRight size={13} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
