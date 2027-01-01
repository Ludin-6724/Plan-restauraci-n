"use client";

import {
  AlertCircle,
  CheckCircle2,
  Clock,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { formatMoney } from "@/features/finance/types";
import type {
  SaasHubScopedKpis,
  SaasSystemBreakdown,
} from "../utils/saas-hub-metrics";

export type KpiDrilldownKey = "collected" | "mrr" | "trial" | "attention";

interface SaasKpiStripProps {
  kpis: SaasHubScopedKpis;
  systems: SaasSystemBreakdown[];
  activeDrilldown: KpiDrilldownKey | null;
  onSelectDrilldown: (key: KpiDrilldownKey) => void;
}

function shortSystemName(label: string): string {
  if (label === "Colibrí Finanzas") return "Colibrí";
  if (label === "Contratos directos") return "Directos";
  return label;
}

export function SaasKpiStrip({
  kpis,
  systems,
  activeDrilldown,
  onSelectDrilldown,
}: SaasKpiStripProps) {
  const isAllScope = kpis.scope === "all" && systems.length > 1;

  // 1) Cobrado (Mes seleccionado)
  const collectedParts = isAllScope
    ? systems
        .filter((s) => s.collectedGrossGtq > 0)
        .map(
          (s) =>
            `${shortSystemName(s.label)} ${formatMoney(s.collectedGrossGtq, "GTQ")}`
        )
    : [];

  const collectedPrimarySub =
    collectedParts.length > 0
      ? collectedParts.join(" · ")
      : kpis.paymentsCount > 0
        ? `${kpis.paymentsCount} ${kpis.paymentsCount === 1 ? "cobro confirmado" : "cobros confirmados"}`
        : "Sin cobros en este período";

  const collectedSecondarySub =
    kpis.collectedGrossGtq > 0 && kpis.totalFeesGtq > 0
      ? `Neto ${formatMoney(kpis.collectedNetGtq, "GTQ")} · Comisiones −${formatMoney(kpis.totalFeesGtq, "GTQ")}`
      : kpis.collectedGrossGtq > 0
        ? "Bruto SAT · sin comisiones de pasarela"
        : null;

  // 2) MRR activo
  const mrrParts = isAllScope
    ? systems
        .filter((s) => s.activeMrrGtq > 0)
        .map(
          (s) =>
            `${shortSystemName(s.label)} ${formatMoney(s.activeMrrGtq, "GTQ")}`
        )
    : [];

  const mrrPrimarySub =
    mrrParts.length > 0
      ? mrrParts.join(" · ")
      : `${kpis.activeCount} ${kpis.activeCount === 1 ? "activo" : "activos"}${
          kpis.autoRenewCount > 0 ? ` · ${kpis.autoRenewCount} tarjeta auto` : ""
        }`;

  const mrrSecondarySub =
    kpis.activeMrrGtq > 0
      ? `${kpis.collectionRatePct}% cobrado en ${kpis.selectedMonthLabel}`
      : "Suscripciones pagadas activas (eq. 30d)";

  // 3) En prueba (tiempo real)
  const trialParts = isAllScope
    ? systems
        .filter((s) => s.trialingCount > 0 || s.kind === "colibri" || s.kind === "app")
        .slice(0, 3)
        .map((s) => `${s.trialingCount} ${shortSystemName(s.label)}`)
    : [];

  const trialPrimarySub =
    trialParts.length > 0
      ? trialParts.join(" · ")
      : kpis.expiringSoonCount > 0
        ? `${kpis.expiringSoonCount} por vencer (≤3d)`
        : "Pruebas vigentes hoy";

  const trialSecondarySub =
    kpis.expiringSoonCount > 0
      ? `${kpis.expiringSoonCount} por vencer en ≤3 días`
      : kpis.expiredTrialCount > 0
        ? `${kpis.expiredTrialCount} ${kpis.expiredTrialCount === 1 ? "prueba vencida" : "pruebas vencidas"}`
        : "Evaluado en tiempo real";

  // 4) Requiere atención
  const attentionParts: string[] = [];
  if (kpis.pastDueCount > 0) {
    attentionParts.push(
      `${kpis.pastDueCount} ${kpis.pastDueCount === 1 ? "atrasado" : "atrasados"}`
    );
  }
  if (kpis.expiredTrialCount > 0) {
    attentionParts.push(
      `${kpis.expiredTrialCount} ${kpis.expiredTrialCount === 1 ? "prueba vencida" : "pruebas vencidas"}`
    );
  }
  if (kpis.pendingProofsCount > 0) {
    attentionParts.push(
      `${kpis.pendingProofsCount} ${kpis.pendingProofsCount === 1 ? "boleta" : "boletas"}`
    );
  }
  if (kpis.unclaimedEventsCount > 0) {
    attentionParts.push(`${kpis.unclaimedEventsCount} sin vincular`);
  }
  if (kpis.expiredCount > 0) {
    attentionParts.push(
      `${kpis.expiredCount} ${kpis.expiredCount === 1 ? "vencido" : "vencidos"}`
    );
  }
  if (kpis.unreviewedFeedbackCount > 0) {
    attentionParts.push(`${kpis.unreviewedFeedbackCount} feedback`);
  }

  const attentionPrimarySub =
    attentionParts.length > 0
      ? attentionParts.slice(0, 2).join(" · ")
      : kpis.pausedCount > 0
        ? `Todo al día (${kpis.pausedCount} pausados)`
        : "Todo al día";

  const attentionSecondarySub =
    attentionParts.length > 2
      ? `+${attentionParts.slice(2).join(" · ")}`
      : kpis.attentionCount > 0 && kpis.pausedCount > 0
        ? `${kpis.pausedCount} pausados/cancelados`
        : null;

  const attentionTone: "success" | "warning" | "danger" =
    kpis.pastDueCount > 0 || kpis.expiredCount > 0
      ? "danger"
      : kpis.attentionCount > 0
        ? "warning"
        : "success";

  return (
    <div
      aria-label="Indicadores clave de suscripciones y cobros SaaS"
      className="grid grid-cols-2 gap-2.5 lg:grid-cols-4 tabular-nums"
    >
      <KpiDrillCard
        label={`Cobrado (${kpis.selectedMonthLabel})`}
        value={formatMoney(kpis.collectedGrossGtq, "GTQ")}
        sub={collectedPrimarySub}
        meta={collectedSecondarySub}
        icon={Wallet}
        tone={kpis.collectedGrossGtq > 0 ? "success" : "neutral"}
        selected={activeDrilldown === "collected"}
        onClick={() => onSelectDrilldown("collected")}
      />

      <KpiDrillCard
        label="MRR activo"
        value={formatMoney(kpis.activeMrrGtq, "GTQ")}
        sub={mrrPrimarySub}
        meta={mrrSecondarySub}
        icon={TrendingUp}
        tone={kpis.activeMrrGtq > 0 ? "success" : "neutral"}
        selected={activeDrilldown === "mrr"}
        onClick={() => onSelectDrilldown("mrr")}
      />

      <KpiDrillCard
        label="En prueba"
        value={String(kpis.trialingCount)}
        sub={trialPrimarySub}
        meta={trialSecondarySub}
        icon={Clock}
        tone={kpis.expiringSoonCount > 0 ? "warning" : "neutral"}
        selected={activeDrilldown === "trial"}
        onClick={() => onSelectDrilldown("trial")}
      />

      <KpiDrillCard
        label="Requiere atención"
        value={String(kpis.attentionCount)}
        sub={attentionPrimarySub}
        meta={attentionSecondarySub}
        icon={kpis.attentionCount > 0 ? AlertCircle : CheckCircle2}
        tone={attentionTone}
        selected={activeDrilldown === "attention"}
        onClick={() => onSelectDrilldown("attention")}
      />
    </div>
  );
}

function KpiDrillCard({
  label,
  value,
  sub,
  meta,
  icon: Icon,
  tone,
  selected,
  onClick,
}: {
  label: string;
  value: string;
  sub: string;
  meta?: string | null;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  tone: "neutral" | "success" | "warning" | "danger";
  selected: boolean;
  onClick: () => void;
}) {
  const valueTone =
    tone === "success"
      ? "text-success"
      : tone === "warning"
        ? "text-warning"
        : tone === "danger"
          ? "text-danger-text"
          : "text-ink";

  const iconTone =
    tone === "success"
      ? "text-success"
      : tone === "warning"
        ? "text-warning"
        : tone === "danger"
          ? "text-danger-text"
          : "text-subtle";

  return (
    <button
      type="button"
      onClick={onClick}
      className={`group text-left rounded-2xl border bg-surface-raised px-3.5 py-3 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 ${
        selected
          ? "border-primary bg-surface-soft/80"
          : "border-line hover:border-line-strong"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium text-muted leading-tight">
          {label}
        </span>
        <Icon
          size={14}
          className={`shrink-0 ${iconTone} transition-transform group-hover:scale-105`}
          aria-hidden="true"
        />
      </div>
      <p className={`mt-1 text-lg font-bold tracking-tight leading-snug ${valueTone}`}>
        {value}
      </p>
      <p className="mt-0.5 text-[11px] text-muted leading-snug">{sub}</p>
      {meta && (
        <p className="mt-0.5 text-[10px] text-subtle leading-snug">{meta}</p>
      )}
    </button>
  );
}
