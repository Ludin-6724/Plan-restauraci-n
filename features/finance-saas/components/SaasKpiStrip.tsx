"use client";

import {
  AlertCircle,
  CheckCircle2,
  Clock,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { formatMoney } from "@/features/finance/types";
import type { SaasDashboardSummary } from "../types";

export type KpiDrilldownKey = "mrr" | "collected" | "trial" | "attention";

interface SaasKpiStripProps {
  summary: SaasDashboardSummary;
  pendingProofsCount: number;
  unclaimedEventsCount: number;
  activeDrilldown: KpiDrilldownKey | null;
  onSelectDrilldown: (key: KpiDrilldownKey) => void;
}

export function SaasKpiStrip({
  summary,
  pendingProofsCount,
  unclaimedEventsCount,
  activeDrilldown,
  onSelectDrilldown,
}: SaasKpiStripProps) {
  const maintPastDue = summary.maintenancePastDueCount ?? 0;
  const attentionCount =
    pendingProofsCount +
    unclaimedEventsCount +
    summary.expiredCount +
    summary.unreviewedFeedbackCount +
    maintPastDue;

  const attentionParts: string[] = [];
  if (maintPastDue > 0) {
    attentionParts.push(
      `${maintPastDue} ${maintPastDue === 1 ? "contrato atrasado" : "contratos atrasados"}`
    );
  }
  if (pendingProofsCount > 0) {
    attentionParts.push(
      `${pendingProofsCount} ${pendingProofsCount === 1 ? "boleta" : "boletas"}`
    );
  }
  if (unclaimedEventsCount > 0) {
    attentionParts.push(`${unclaimedEventsCount} sin vincular`);
  }
  if (summary.expiredCount > 0) {
    attentionParts.push(
      `${summary.expiredCount} ${summary.expiredCount === 1 ? "vencido" : "vencidos"}`
    );
  }
  if (summary.unreviewedFeedbackCount > 0) {
    attentionParts.push(`${summary.unreviewedFeedbackCount} feedback`);
  }

  const attentionSub =
    attentionParts.length > 0
      ? attentionParts.slice(0, 2).join(" · ")
      : summary.suspendedCount > 0
        ? `Todo al día (${summary.suspendedCount} pausados)`
        : "Todo al día";

  const maintTrialCount = summary.maintenanceTrialingCount ?? 0;
  const colibriTrialTotal = summary.trialingCount + summary.provisionalCount;
  const totalTrialCount = colibriTrialTotal + maintTrialCount;
  const trialSub =
    maintTrialCount > 0
      ? `${colibriTrialTotal} Colibrí · ${maintTrialCount} Apps SaaS`
      : summary.expiringSoonCount > 0
        ? `${summary.expiringSoonCount} por vencer (≤3d)`
        : summary.provisionalCount > 0
          ? `${summary.provisionalCount} con pase 48h`
          : "Prueba gratis 14 días";

  const totalMrr = summary.totalActiveMrrGtq ?? summary.activeMrrGtq;
  const maintMrr = summary.maintenanceMrrGtq ?? 0;
  const mrrSub =
    maintMrr > 0
      ? `Colibrí ${formatMoney(summary.activeMrrGtq, "GTQ")} · Apps ${formatMoney(maintMrr, "GTQ")}`
      : summary.autoRenewCardCount > 0
        ? `${summary.activePaidCount} activos · ${summary.autoRenewCardCount} tarjeta auto`
        : `${summary.activePaidCount} ${summary.activePaidCount === 1 ? "activo" : "activos"} al día`;

  const totalCollected =
    summary.totalCollectedThisMonthGtq ?? summary.collectedThisMonthGtq;
  const totalFees = summary.totalFeesThisMonthGtq ?? 0;
  const totalNet =
    summary.totalNetCollectedThisMonthGtq ??
    Math.max(0, totalCollected - totalFees);
  const collectedSub =
    totalCollected > 0 && totalFees > 0
      ? `Bruto SAT · Neto est. ${formatMoney(totalNet, "GTQ")}`
      : totalCollected > 0
        ? "Recurrente y transferencias"
        : "Tarjeta y transferencias";

  const attentionTone: "success" | "warning" | "danger" =
    maintPastDue > 0 || summary.expiredCount > 0
      ? "danger"
      : pendingProofsCount > 0 || unclaimedEventsCount > 0
        ? "warning"
        : "success";

  return (
    <div
      aria-label="Resumen operativo unificado de suscripciones SaaS"
      className="grid grid-cols-2 gap-2.5 lg:grid-cols-4 tabular-nums"
    >
      <KpiDrillCard
        label="MRR activo total"
        value={formatMoney(totalMrr, "GTQ")}
        sub={mrrSub}
        icon={TrendingUp}
        tone={totalMrr > 0 ? "success" : "neutral"}
        selected={activeDrilldown === "mrr"}
        onClick={() => onSelectDrilldown("mrr")}
      />

      <KpiDrillCard
        label="Cobrado este mes"
        value={formatMoney(totalCollected, "GTQ")}
        sub={collectedSub}
        icon={Wallet}
        tone={totalCollected > 0 ? "success" : "neutral"}
        selected={activeDrilldown === "collected"}
        onClick={() => onSelectDrilldown("collected")}
      />

      <KpiDrillCard
        label="En prueba"
        value={String(totalTrialCount)}
        sub={trialSub}
        icon={Clock}
        tone={summary.expiringSoonCount > 0 ? "warning" : "neutral"}
        selected={activeDrilldown === "trial"}
        onClick={() => onSelectDrilldown("trial")}
      />

      <KpiDrillCard
        label="Requiere atención"
        value={String(attentionCount)}
        sub={attentionSub}
        icon={attentionCount > 0 ? AlertCircle : CheckCircle2}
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
  icon: Icon,
  tone,
  selected,
  onClick,
}: {
  label: string;
  value: string;
  sub: string;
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
          ? "border-primary/60 bg-surface-soft/80"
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
      <p className="mt-0.5 text-[11px] text-subtle leading-snug">{sub}</p>
    </button>
  );
}
