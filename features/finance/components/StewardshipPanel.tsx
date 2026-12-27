"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronUp,
  Compass,
  ExternalLink,
  ListChecks,
  Loader2,
  Lock,
  Mic,
  ShieldAlert,
  ShieldCheck,
  Unlock,
} from "lucide-react";
import { ColibriMark } from "@/features/finance-saas/components/ColibriMark";
import { GlassCard } from "@/components/ui/Glass";
import {
  computeStewardshipSnapshot,
  evaluateSpendDecision,
  getStewardshipStageForAudience,
  getStewardshipStageOrder,
  simulateIncomeAllocation,
} from "../engine/stewardship-engine";
import { convertAmountBetweenCurrencies } from "../engine/billing-cycle";
import { DebtPayoffPanel } from "./DebtPayoffPanel";
import {
  type FinanceAccountWithCycle,
  type FinanceCoachBriefing,
  type FinanceCoachReport,
  type FinanceDebtWithMetrics,
  type FinanceOverviewPayload,
  type StewardshipSnapshot,
} from "../types";

export interface StewardshipPanelProps {
  overview: FinanceOverviewPayload;
  displayCur: string;
  fxRates: Record<string, number>;
  saving: boolean;
  isSaasCustomer?: boolean;
  fmtDisplay: (amountInBase: number, opts?: { signed?: boolean; compact?: boolean }) => string;
  onFetchReports: () => Promise<{
    snapshot: StewardshipSnapshot;
    reports: FinanceCoachReport[];
  }>;
  onRunCoach: (opts?: {
    triggerKind?: "manual" | "income_event";
    incomingAmountInBase?: number | null;
  }) => Promise<{
    snapshot: StewardshipSnapshot;
    report: FinanceCoachReport | null;
    briefing: FinanceCoachBriefing;
  }>;
  onUpdatePreferences: (payload: Record<string, unknown>) => Promise<unknown>;
  onOpenCardPayment: (card: FinanceAccountWithCycle, tier: "full" | "minimum" | "custom") => void;
  onOpenDebtPayment: (debt: FinanceDebtWithMetrics) => void;
  onOpenCardsTab?: () => void;
  onOpenAutopilot?: (amountInBase: number) => void;
  onAskColibri: () => void;
  onToast: (msg: string) => void;
}

type PlanSubView = "ruta" | "reparto" | "deudas";

const QUICK_INCOME_PRESETS_GTQ = [500, 1500, 3500, 5000, 10000];
const QUICK_INCOME_PRESETS_USD = [100, 250, 500, 1000, 2500];

function formatCoachDateLocal(iso: string): string {
  try {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return iso.slice(0, 16).replace("T", " ");
    return new Intl.DateTimeFormat("es-GT", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(dt);
  } catch {
    return iso.slice(0, 16).replace("T", " ");
  }
}

export function StewardshipPanel({
  overview,
  displayCur,
  fxRates,
  saving,
  isSaasCustomer = false,
  fmtDisplay,
  onFetchReports,
  onRunCoach,
  onUpdatePreferences,
  onOpenCardPayment,
  onOpenDebtPayment,
  onOpenCardsTab,
  onOpenAutopilot,
  onAskColibri,
  onToast,
}: StewardshipPanelProps) {
  const baseCur = overview.preferences.base_currency || "GTQ";
  const snapshot = useMemo(
    () => computeStewardshipSnapshot(overview, { isSaasCustomer }),
    [overview, isSaasCustomer]
  );
  const stageOrder = useMemo(
    () => getStewardshipStageOrder(isSaasCustomer),
    [isSaasCustomer]
  );
  const displayStage = useMemo(
    () => getStewardshipStageForAudience(snapshot.stage, isSaasCustomer),
    [snapshot.stage, isSaasCustomer]
  );

  const [subView, setSubView] = useState<PlanSubView>("ruta");
  const subTabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [showRulesConfig, setShowRulesConfig] = useState(false);

  // Saved AI Coach reports state
  const [reports, setReports] = useState<FinanceCoachReport[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [runningCoach, setRunningCoach] = useState(false);
  const [coachError, setCoachError] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);

  // Live Income Allocation Simulator state
  const initialInputCur: "GTQ" | "USD" = displayCur === "USD" ? "USD" : "GTQ";
  const [simAmount, setSimAmount] = useState(initialInputCur === "USD" ? "500" : "2500");
  const [simCur, setSimCur] = useState<"GTQ" | "USD">(initialInputCur);
  const [simIsNewIncome, setSimIsNewIncome] = useState(
    (overview.preferences.giving_pct ?? (isSaasCustomer ? 0 : 10)) > 0
  );

  // Live Spend Guard state
  const [spendAmount, setSpendAmount] = useState("");
  const [spendCur, setSpendCur] = useState<"GTQ" | "USD">(initialInputCur);
  const [spendIsProductive, setSpendIsProductive] = useState(false);

  // Stewardship preferences quick form
  const [essentialInput, setEssentialInput] = useState(
    String(overview.preferences.monthly_essential_expenses ?? 2500)
  );
  const [givingInput, setGivingInput] = useState(
    String(overview.preferences.giving_pct ?? (isSaasCustomer ? 0 : 10))
  );
  const [emergencyMonthsInput, setEmergencyMonthsInput] = useState(
    String(overview.preferences.emergency_fund_months ?? 3)
  );
  const [autoScheduleEnabled, setAutoScheduleEnabled] = useState(
    overview.preferences.stewardship_enabled !== false
  );

  useEffect(() => {
    let active = true;
    onFetchReports()
      .then((res) => {
        if (!active) return;
        setReports(res.reports);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoadingHistory(false);
      });
    return () => {
      active = false;
    };
  }, [onFetchReports]);

  const simAmountInBase = useMemo(() => {
    const n = Number(simAmount);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return convertAmountBetweenCurrencies(n, simCur, baseCur, baseCur, fxRates);
  }, [simAmount, simCur, baseCur, fxRates]);

  const allocationPlan = useMemo(
    () =>
      simulateIncomeAllocation(overview, simAmountInBase, {
        isNewIncome: simIsNewIncome,
        isSaasCustomer,
      }),
    [overview, simAmountInBase, simIsNewIncome, isSaasCustomer]
  );

  const spendAmountInBase = useMemo(() => {
    const n = Number(spendAmount);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return convertAmountBetweenCurrencies(n, spendCur, baseCur, baseCur, fxRates);
  }, [spendAmount, spendCur, baseCur, fxRates]);

  const spendVerdict = useMemo(
    () =>
      spendAmountInBase > 0
        ? evaluateSpendDecision(overview, spendAmountInBase, {
            isBusinessProductive: spendIsProductive,
            isSaasCustomer,
          })
        : null,
    [overview, spendAmountInBase, spendIsProductive, isSaasCustomer]
  );

  const handleRunCoach = async () => {
    setCoachError(null);
    setRunningCoach(true);
    try {
      const res = await onRunCoach({
        triggerKind: "manual",
        incomingAmountInBase: simAmountInBase > 0 ? simAmountInBase : null,
      });
      if (res.report) {
        setReports((prev) => [res.report!, ...prev.filter((r) => r.id !== res.report!.id)]);
      }
      onToast("Diagnóstico financiero IA actualizado.");
    } catch (err) {
      setCoachError(
        err instanceof Error ? err.message : "No se pudo generar el diagnóstico."
      );
    } finally {
      setRunningCoach(false);
    }
  };

  const handleSaveStewardshipPrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    const ess = Math.max(0, Number(essentialInput) || 0);
    const giv = Math.max(0, Math.min(50, Number(givingInput) || 0));
    const mos = Math.max(1, Math.min(24, Math.round(Number(emergencyMonthsInput) || 3)));
    await onUpdatePreferences({
      monthly_essential_expenses: ess,
      giving_pct: giv,
      emergency_fund_months: mos,
      stewardship_enabled: autoScheduleEnabled,
    });
    onToast(isSaasCustomer ? "Reglas de tu plan guardadas." : "Reglas de mayordomía guardadas.");
  };

  const latestReport = reports[0] ?? null;
  const accountsById = useMemo(
    () => new Map(overview.accounts.map((a) => [a.id, a])),
    [overview.accounts]
  );
  const debtsById = useMemo(
    () => new Map(overview.debts.map((d) => [d.id, d])),
    [overview.debts]
  );

  return (
    <div className="space-y-4">
      {/* Clean 3-view Segmented Sub-Navigation (eliminates endless vertical scrolling) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Vistas de Plan IA"
          className="grid grid-cols-3 w-full sm:inline-flex sm:w-auto max-w-full rounded-xl border border-line bg-surface-soft p-1 gap-1"
        >
          {(
            [
              { id: "ruta", label: "Ruta y Coach" },
              { id: "reparto", label: "Reparto y Gasto" },
              { id: "deudas", label: "Salida de deudas" },
            ] as const
          ).map((item, idx, arr) => {
            const active = subView === item.id;
            return (
              <button
                key={item.id}
                ref={(el) => {
                  subTabRefs.current[idx] = el;
                }}
                id={`plan-subtab-${item.id}`}
                role="tab"
                type="button"
                aria-selected={active}
                aria-controls={`plan-subpanel-${item.id}`}
                tabIndex={active ? 0 : -1}
                onClick={() => setSubView(item.id)}
                onKeyDown={(e) => {
                  let nextIdx: number | null = null;
                  if (e.key === "ArrowRight") nextIdx = (idx + 1) % arr.length;
                  else if (e.key === "ArrowLeft")
                    nextIdx = (idx - 1 + arr.length) % arr.length;
                  else if (e.key === "Home") nextIdx = 0;
                  else if (e.key === "End") nextIdx = arr.length - 1;
                  if (nextIdx !== null) {
                    e.preventDefault();
                    setSubView(arr[nextIdx]!.id);
                    subTabRefs.current[nextIdx]?.focus();
                  }
                }}
                className={`min-h-11 sm:min-h-9 rounded-lg px-2.5 sm:px-3 py-1.5 text-xs font-semibold transition cursor-pointer truncate ${
                  active
                    ? "bg-primary text-on-primary shadow-sm"
                    : "text-muted hover:text-ink"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <span className="text-[11px] text-subtle inline-flex items-center gap-1.5">
          <Compass size={12} className="text-primary-bright" aria-hidden="true" />
          Etapa {displayStage.stageNumber}/6 ·{" "}
          <strong className="text-ink">{displayStage.shortTitle}</strong>
        </span>
      </div>

      {/* VIEW 1: RUTA Y COACH IA */}
      {subView === "ruta" && (
        <div
          id="plan-subpanel-ruta"
          role="tabpanel"
          aria-labelledby="plan-subtab-ruta"
          className="space-y-4"
        >
      {/* 1. 6-Stage Roadmap Card */}
      <GlassCard className="border-primary/35 space-y-3.5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-0.5">
            <h2 className="text-base sm:text-lg font-bold text-ink flex items-center gap-1.5">
              <Compass size={16} className="text-primary-bright shrink-0" aria-hidden="true" />
              <span>{displayStage.title}</span>
            </h2>
            <p className="text-xs text-muted max-w-2xl">{displayStage.goalSummary}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onAskColibri}
              className="btn-secondary min-h-11 sm:min-h-9 !py-1.5 !px-3 text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Mic size={13} />
              Preguntar a Colibrí
            </button>
            <button
              type="button"
              disabled={runningCoach}
              onClick={() => void handleRunCoach()}
              className="btn-primary min-h-11 sm:min-h-9 !py-1.5 !px-3.5 text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {runningCoach ? (
                <>
                  <Loader2 size={13} className="animate-spin" />
                  Analizando…
                </>
              ) : (
                <>
                  <ColibriMark size={14} />
                  Analizar ahora con IA
                </>
              )}
            </button>
          </div>
        </div>

        {/* 6 Visual Stage Pills */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1.5">
          {stageOrder.map((st) => {
            const isCurrent = st.stageNumber === displayStage.stageNumber;
            const isPassed = st.stageNumber < displayStage.stageNumber;
            return (
              <div
                key={st.code}
                className={`rounded-xl border px-2.5 py-2 text-[11px] transition ${
                  isCurrent
                    ? "border-primary bg-primary/14 text-ink shadow-sm"
                    : isPassed
                      ? "border-success-line bg-success-soft/45 text-success"
                      : "border-line bg-surface-soft/35 text-subtle"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-mono text-[10px] font-bold">
                    {isPassed ? "✓" : `${st.stageNumber}/6`}
                  </span>
                  {isCurrent && (
                    <span className="rounded-full bg-primary px-1.5 py-0.2 text-[9px] font-bold text-on-primary">
                      Hoy
                    </span>
                  )}
                </div>
                <p className="font-semibold truncate mt-0.5">{st.shortTitle}</p>
              </div>
            );
          })}
        </div>

        <div className="rounded-xl border border-line bg-surface-soft/50 px-3 py-2 text-xs text-ink flex flex-wrap items-center justify-between gap-2">
          <span>
            <strong className="text-primary-bright">Siguiente hito:</strong>{" "}
            {snapshot.nextStageMilestone}
          </span>
          <span className="text-[11px] text-subtle inline-flex items-center gap-1">
            <CalendarClock size={12} aria-hidden="true" />
            {isSaasCustomer ? "Resumen automático:" : "Workflow automático:"}{" "}
            <strong className="text-ink">
              {autoScheduleEnabled ? "Lun y Jue · 7:30 a.m." : "Pausado"}
            </strong>
          </span>
        </div>
      </GlassCard>

      {/* 2. Latest AI Coach Briefing + History */}
      <GlassCard className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-ink flex items-center gap-1.5">
              <Activity size={14} className="text-primary-bright" aria-hidden="true" />
              Último diagnóstico del Coach IA
            </h3>
            <p className="text-[11px] text-subtle">
              {latestReport
                ? `Generado el ${formatCoachDateLocal(latestReport.created_at)} (${
                    latestReport.trigger_kind === "scheduled"
                      ? isSaasCustomer
                        ? "Resumen automático"
                        : "Workflow automático"
                      : latestReport.trigger_kind === "income_event"
                        ? "Por ingreso nuevo"
                        : "Manual"
                  })`
                : "Presiona «Analizar ahora con IA» para generar tu primer plan personalizado."}
            </p>
          </div>
          {reports.length > 1 && (
            <button
              type="button"
              onClick={() => setShowHistory((v) => !v)}
              className="min-h-11 sm:min-h-9 px-2.5 text-xs font-medium text-primary-bright hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              Historial ({reports.length - 1})
              {showHistory ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            </button>
          )}
        </div>

        {coachError && (
          <div
            role="alert"
            className="rounded-xl border border-danger-line bg-danger-soft/50 px-3 py-2 text-xs text-danger-text"
          >
            {coachError}
          </div>
        )}

        {loadingHistory ? (
          <p className="text-xs text-subtle">Cargando historial…</p>
        ) : latestReport ? (
          <div className="space-y-3">
            <div className="rounded-xl border border-primary/30 bg-primary/8 p-3 space-y-1">
              <p className="text-sm font-bold text-ink">{latestReport.briefing.headline}</p>
              <p className="text-xs text-muted leading-relaxed">
                {latestReport.briefing.stewardshipPerspective}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {latestReport.briefing.priorityActions.map((act, idx) => (
                <div
                  key={`${act.title}-${idx}`}
                  className="rounded-xl border border-line bg-surface-soft/45 p-3 space-y-1"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] font-mono font-bold text-primary-bright">
                      PASO {idx + 1}
                    </span>
                    <span className="rounded-md bg-surface-raised border border-line px-1.5 py-0.5 text-[11px] font-bold text-ink tabular-nums">
                      {act.amountLabel}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-ink">{act.title}</p>
                  <p className="text-[11px] text-subtle">{act.why}</p>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs">
              <div className="rounded-xl border border-success-line/60 bg-success-soft/35 p-3 space-y-1">
                <p className="text-[10px] uppercase tracking-wider font-semibold text-success">
                  {isSaasCustomer
                    ? "Meta de ingreso adicional"
                    : "Meta de ingreso por proyecto digital"}
                </p>
                <p className="text-ink">{latestReport.briefing.incomeMilestone}</p>
              </div>
              {latestReport.briefing.watchouts.length > 0 && (
                <div className="rounded-xl border border-warning-line/60 bg-warning-soft/35 p-3 space-y-1">
                  <p className="text-[10px] uppercase tracking-wider font-semibold text-warning">
                    Puntos de cuidado
                  </p>
                  <ul className="space-y-1 text-[11px] text-ink list-disc pl-4">
                    {latestReport.briefing.watchouts.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {showHistory && reports.length > 1 && (
              <div className="divide-y divide-line border-t border-line pt-2">
                {reports.slice(1).map((rep) => (
                  <div key={rep.id} className="py-2 text-xs space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-ink">{rep.briefing.headline}</span>
                      <span className="text-[10px] font-mono text-subtle shrink-0">
                        {rep.created_at.slice(0, 10)}
                      </span>
                    </div>
                    <p className="text-[11px] text-subtle">
                      {rep.briefing.incomeMilestone}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-line bg-surface-soft/35 p-5 text-center space-y-2">
            <p className="text-xs font-semibold text-ink">
              Tu Coach IA revisará tus finanzas automáticamente cada Lunes y Jueves (7:30 a.m.)
            </p>
            <p className="text-[11px] text-subtle max-w-lg mx-auto">
              También puedes tocar «Analizar ahora con IA» en este momento para recibir tu primera hoja de ruta personalizada basada en tus cifras reales.
            </p>
          </div>
        )}
      </GlassCard>

      {/* Investing & Options Discipline Gate (owner-only — hidden for Colibrí Finanzas SaaS customers) */}
      {!isSaasCustomer && (
      <GlassCard className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-ink flex items-center gap-1.5">
            {snapshot.investingGate.optionsRealCapitalUnlocked ? (
              <Unlock size={14} className="text-success" />
            ) : (
              <Lock size={14} className="text-warning" />
            )}
            Candado: Acciones y Opciones (/trading)
          </h3>
          <span
            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
              snapshot.investingGate.optionsRealCapitalUnlocked
                ? "border-success-line bg-success-soft text-success"
                : "border-warning-line bg-warning-soft text-warning"
            }`}
          >
            {snapshot.investingGate.optionsRealCapitalUnlocked
              ? "Desbloqueado"
              : "Solo Paper Trading"}
          </span>
        </div>

        <p className="text-xs text-muted leading-relaxed">
          {snapshot.investingGate.gateMessage}
        </p>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-[11px] tabular-nums">
          <div className="flex flex-wrap items-center gap-4 text-subtle">
            <span>
              Deuda restante:{" "}
              <strong className="text-ink">
                {fmtDisplay(snapshot.investingGate.remainingDebtToUnlockInBase)}
              </strong>
            </span>
            <span>
              Fondo pendiente:{" "}
              <strong className="text-ink">
                {fmtDisplay(snapshot.investingGate.remainingEmergencyToUnlockInBase)}
              </strong>
            </span>
          </div>
          <Link
            href="/trading"
            className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface-soft px-3 py-1.5 text-xs font-medium text-ink hover:border-primary/50"
          >
            <span>Practicar en /trading (Paper)</span>
            <ExternalLink size={12} />
          </Link>
        </div>
      </GlassCard>
      )}
        </div>
      )}

      {/* VIEW 2: REPARTO Y GASTO */}
      {subView === "reparto" && (
      <div
        id="plan-subpanel-reparto"
        role="tabpanel"
        aria-labelledby="plan-subtab-reparto"
        className="grid grid-cols-1 gap-4 lg:grid-cols-12"
      >
        {/* Left: Waterfall Income Allocation Simulator */}
        <GlassCard className="lg:col-span-7 space-y-3">
          <div>
            <h2 className="text-sm font-semibold text-ink">
              Simulador: «Me ingresó dinero, ¿cómo lo reparto?»
            </h2>
            <p className="text-xs text-subtle">
              Escribe lo que esperas cobrar o lo que acaba de ingresar para ver el orden exacto sin caer en mora ni descuidar tu sustento.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Moneda del monto a repartir"
              className="inline-flex rounded-xl border border-line bg-surface-soft p-1 text-xs font-semibold"
            >
              {(["GTQ", "USD"] as const).map((cur) => (
                <button
                  key={cur}
                  type="button"
                  aria-pressed={simCur === cur}
                  onClick={() => setSimCur(cur)}
                  className={`min-h-11 sm:min-h-9 rounded-lg px-2.5 py-1 transition cursor-pointer ${
                    simCur === cur
                      ? "bg-primary text-on-primary"
                      : "text-muted hover:text-ink"
                  }`}
                >
                  {cur === "GTQ" ? "Q" : "$"}
                </button>
              ))}
            </div>
            <input
              type="number"
              aria-label={`Monto de ingreso a repartir en ${simCur}`}
              inputMode="decimal"
              step="10"
              min="0"
              value={simAmount}
              onChange={(e) => setSimAmount(e.target.value)}
              placeholder="Ej. 2500"
              className="input-field !w-36 !py-1.5 text-sm font-bold tabular-nums"
            />
            <div className="flex flex-wrap gap-1.5">
              {(simCur === "USD" ? QUICK_INCOME_PRESETS_USD : QUICK_INCOME_PRESETS_GTQ).map(
                (preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setSimAmount(String(preset))}
                    className="min-h-11 sm:min-h-9 rounded-lg border border-line bg-surface-soft px-2.5 py-1 text-xs font-medium text-muted hover:border-primary/50 hover:text-ink tabular-nums cursor-pointer"
                  >
                    {simCur === "USD"
                      ? `$${preset.toLocaleString("en-US")}`
                      : `Q${preset.toLocaleString("es-GT")}`}
                  </button>
                )
              )}
            </div>
          </div>

          {snapshot.givingPct > 0 && (
          <label className="flex items-center gap-2 text-xs text-muted cursor-pointer">
            <input
              type="checkbox"
              checked={simIsNewIncome}
              onChange={(e) => setSimIsNewIncome(e.target.checked)}
              className="rounded border-line"
            />
            <span>
              {isSaasCustomer
                ? `Es ingreso nuevo (aplicar apartado de ${snapshot.givingPct}% configurado)`
                : `Es ingreso nuevo (apartar ${snapshot.givingPct}% de diezmo / generosidad al inicio)`}
            </span>
          </label>
          )}

          {allocationPlan.steps.length === 0 ? (
            <p className="text-xs text-subtle py-3">
              Ingresa un monto mayor a cero para calcular la cascada exacta de reparto.
            </p>
          ) : (
            <div className="divide-y divide-line border-t border-line">
              {allocationPlan.steps.map((step) => {
                const matchedCard =
                  step.targetKind === "card" && step.targetId
                    ? accountsById.get(step.targetId) ?? null
                    : null;
                const matchedDebt =
                  step.targetKind === "debt" && step.targetId
                    ? debtsById.get(step.targetId) ?? null
                    : null;
                return (
                  <div
                    key={step.id}
                    className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/14 text-[10px] font-bold text-primary-bright">
                          {step.order}
                        </span>
                        <span className="font-semibold text-ink truncate">{step.label}</span>
                      </div>
                      <p className="text-[11px] text-subtle pl-7">{step.impactNote}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 tabular-nums">
                      <div className="text-right">
                        <p className="font-bold text-ink">
                          {fmtDisplay(step.allocatedInBase)}
                        </p>
                        <p className="text-[10px] text-subtle">
                          Quedan {fmtDisplay(step.remainingCashAfterInBase)}
                        </p>
                      </div>
                      {matchedCard && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenCardPayment(
                              matchedCard,
                              step.bucket === "card_minimum" ? "minimum" : "full"
                            )
                          }
                          className="min-h-11 sm:min-h-9 rounded-lg border border-primary/40 bg-primary/12 px-3 py-1 text-xs sm:text-[11px] font-semibold text-primary-bright hover:bg-primary hover:text-on-primary transition cursor-pointer"
                        >
                          Pagar
                        </button>
                      )}
                      {matchedDebt && (
                        <button
                          type="button"
                          onClick={() => onOpenDebtPayment(matchedDebt)}
                          className="min-h-11 sm:min-h-9 rounded-lg border border-primary/40 bg-primary/12 px-3 py-1 text-xs sm:text-[11px] font-semibold text-primary-bright hover:bg-primary hover:text-on-primary transition cursor-pointer"
                        >
                          Abonar
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {allocationPlan.steps.length > 0 && onOpenAutopilot && (
            <div className="pt-2 border-t border-line flex justify-end">
              <button
                type="button"
                onClick={() => onOpenAutopilot(simAmountInBase)}
                className="btn-primary min-h-11 sm:min-h-9 !py-2 !px-3.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ListChecks size={13} aria-hidden="true" />
                Aplicar este reparto en 1 toque
              </button>
            </div>
          )}
        </GlassCard>

        {/* Right: Spend Guard + Investing/Options Gate */}
        <div className="lg:col-span-5 space-y-4">
          {/* Spend Guard */}
          <GlassCard className="space-y-3">
            <div>
              <h2 className="text-sm font-semibold text-ink">
                Filtro rápido: «¿Puedo hacer este gasto?»
              </h2>
              <p className="text-xs text-subtle">
                Compara el gasto contra tu capital actual ({fmtDisplay(snapshot.liquidAssetsInBase)}) y compromisos obligatorios de los próximos 14 días ({fmtDisplay(snapshot.obligations14dInBase)}).
              </p>
            </div>

            <div className="flex items-center gap-2">
              <div
                role="group"
                aria-label="Moneda del gasto a evaluar"
                className="inline-flex rounded-xl border border-line bg-surface-soft p-1 text-xs font-semibold"
              >
                {(["GTQ", "USD"] as const).map((cur) => (
                  <button
                    key={cur}
                    type="button"
                    aria-pressed={spendCur === cur}
                    onClick={() => setSpendCur(cur)}
                    className={`min-h-11 sm:min-h-9 rounded-lg px-2.5 py-1 transition cursor-pointer ${
                      spendCur === cur
                        ? "bg-primary text-on-primary"
                        : "text-muted hover:text-ink"
                    }`}
                  >
                    {cur === "GTQ" ? "Q" : "$"}
                  </button>
                ))}
              </div>
              <input
                type="number"
                aria-label={`Monto de gasto a evaluar en ${spendCur}`}
                inputMode="decimal"
                step="1"
                min="0"
                value={spendAmount}
                onChange={(e) => setSpendAmount(e.target.value)}
                placeholder="Monto a evaluar (ej. 150)"
                className="input-field !py-1.5 text-sm font-bold tabular-nums flex-1"
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-muted cursor-pointer">
              <input
                type="checkbox"
                checked={spendIsProductive}
                onChange={(e) => setSpendIsProductive(e.target.checked)}
                className="rounded border-line"
              />
              <span>
                {isSaasCustomer
                  ? "Es gasto productivo o laboral necesario para generar ingresos"
                  : "Es gasto productivo para entregar o cobrar un proyecto"}
              </span>
            </label>

            {spendVerdict && (
              <div
                className={`rounded-xl border p-3 space-y-1.5 text-xs ${
                  spendVerdict.verdict === "NO_RECOMENDADO"
                    ? "border-danger-line bg-danger-soft/45"
                    : spendVerdict.verdict === "SOLO_SI_GENERA_INGRESO"
                      ? "border-warning-line bg-warning-soft/45"
                      : "border-success-line bg-success-soft/45"
                }`}
              >
                <p
                  className={`font-bold flex items-center gap-1.5 ${
                    spendVerdict.verdict === "NO_RECOMENDADO"
                      ? "text-danger-text"
                      : spendVerdict.verdict === "SOLO_SI_GENERA_INGRESO"
                        ? "text-warning"
                        : "text-success"
                  }`}
                >
                  {spendVerdict.verdict === "NO_RECOMENDADO" ? (
                    <ShieldAlert size={14} />
                  ) : spendVerdict.verdict === "SOLO_SI_GENERA_INGRESO" ? (
                    <AlertTriangle size={14} />
                  ) : (
                    <ShieldCheck size={14} />
                  )}
                  {spendVerdict.headline}
                </p>
                <p className="text-ink">{spendVerdict.reason}</p>
                <p className="text-[11px] text-muted">{spendVerdict.suggestedAlternative}</p>
              </div>
            )}
          </GlassCard>
        </div>
      </div>
      )}

      {/* VIEW 3: SALIDA DE DEUDAS E INTERESES */}
      {subView === "deudas" && (
        <div
          id="plan-subpanel-deudas"
          role="tabpanel"
          aria-labelledby="plan-subtab-deudas"
        >
          <DebtPayoffPanel
            overview={overview}
            fmtDisplay={fmtDisplay}
            onEditCardRates={onOpenCardsTab}
          />
        </div>
      )}

      {/* 4. Collapsible Plan Rules Configuration (stays quiet until needed) */}
      <GlassCard className="space-y-3">
        <button
          type="button"
          aria-expanded={showRulesConfig}
          onClick={() => setShowRulesConfig((v) => !v)}
          className="w-full min-h-11 flex items-center justify-between gap-2 text-left cursor-pointer"
        >
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-ink">
              {isSaasCustomer
                ? "Reglas de tu plan y diagnóstico automático"
                : "Reglas de mayordomía y workflow automático"}
            </h2>
            <p className="text-xs text-subtle">
              Esenciales {fmtDisplay(overview.preferences.monthly_essential_expenses ?? 2500)}/mes ·{" "}
              {isSaasCustomer ? "Apartado" : "Diezmo"}{" "}
              {overview.preferences.giving_pct ?? (isSaasCustomer ? 0 : 10)}% · Fondo{" "}
              {overview.preferences.emergency_fund_months ?? 3} meses
            </p>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-medium text-primary-bright shrink-0">
            <span>{showRulesConfig ? "Ocultar" : "Configurar"}</span>
            {showRulesConfig ? (
              <ChevronUp size={14} aria-hidden="true" />
            ) : (
              <ChevronDown size={14} aria-hidden="true" />
            )}
          </span>
        </button>

        {showRulesConfig && (
          <>
        <p className="text-xs text-subtle pt-2 border-t border-line">
          Personaliza tus metas en {displayCur} (guardadas en {baseCur}). El simulador y Colibrí usan estas reglas al instante.
        </p>
        <form
          onSubmit={(e) => void handleSaveStewardshipPrefs(e)}
          className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
        >
          <label className="space-y-1">
            <span className="text-xs font-medium text-muted">
              Esenciales mínimos / mes ({baseCur})
            </span>
            <input
              type="number"
              inputMode="decimal"
              step="50"
              min="0"
              value={essentialInput}
              onChange={(e) => setEssentialInput(e.target.value)}
              className="input-field !py-1.5 text-xs font-semibold tabular-nums"
            />
          </label>

          <label className="space-y-1">
            <span className="text-xs font-medium text-muted">
              {isSaasCustomer
                ? "Apartado ahorro / generosidad (%)"
                : "Diezmo / Generosidad (%)"}
            </span>
            <input
              type="number"
              inputMode="decimal"
              step="1"
              min="0"
              max="50"
              value={givingInput}
              onChange={(e) => setGivingInput(e.target.value)}
              className="input-field !py-1.5 text-xs font-semibold tabular-nums"
            />
          </label>

          <label className="space-y-1">
            <span className="text-xs font-medium text-muted">
              Meses fondo de emergencia
            </span>
            <input
              type="number"
              inputMode="numeric"
              min="1"
              max="24"
              value={emergencyMonthsInput}
              onChange={(e) => setEmergencyMonthsInput(e.target.value)}
              className="input-field !py-1.5 text-xs font-semibold tabular-nums"
            />
          </label>

          <div className="flex flex-col gap-2">
            <label className="flex items-center gap-2 text-xs text-muted cursor-pointer">
              <input
                type="checkbox"
                checked={autoScheduleEnabled}
                onChange={(e) => setAutoScheduleEnabled(e.target.checked)}
                className="rounded border-line"
              />
              <span>
                {isSaasCustomer
                  ? "Resumen automático Lun/Jue activo"
                  : "Workflow Lun/Jue activo"}
              </span>
            </label>
            <button
              type="submit"
              disabled={saving}
              className="btn-primary min-h-11 sm:min-h-9 !py-2 !px-3.5 text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Check size={13} />
              Guardar reglas
            </button>
          </div>
        </form>

        <div className="pt-2 border-t border-line flex flex-wrap items-center justify-between gap-2 text-[11px] text-subtle">
          <span>
            Prueba preguntarle a Colibrí: «¿Qué me recomiendas pagar hoy?», «Me entraron Q2,500 ¿cómo los reparto?» o «¿Puedo gastar Q120 hoy?».
          </span>
          <button
            type="button"
            onClick={onAskColibri}
            className="min-h-11 sm:min-h-9 px-2.5 text-primary-bright font-semibold hover:underline inline-flex items-center gap-1 cursor-pointer"
          >
            Abrir Colibrí <ArrowRight size={11} />
          </button>
        </div>
          </>
        )}
      </GlassCard>
    </div>
  );
}
