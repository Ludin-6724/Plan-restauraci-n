import { TRIAL_DURATION_DAYS } from "../types";
import { resolveSubscriberMonthlyBudgetGtq } from "./ai-quota-alerts";
import type { UnifiedSubscriptionItem } from "./saas-hub-metrics";

export type PortfolioSliceKey = "active" | "trial" | "attention" | "paused";

export interface PortfolioDonutSlice {
  key: PortfolioSliceKey;
  label: string;
  count: number;
  pct: number;
  mrrGtq: number;
  /** Semantic CSS custom property (e.g. `var(--chart-gain)`). */
  colorVar: string;
}

export interface SubscriberPortfolioDonutData {
  totalClients: number;
  totalActiveMrrGtq: number;
  slices: PortfolioDonutSlice[];
}

export interface SubscriberAiUsageBar {
  userId: string;
  name: string;
  initials: string;
  tier: "paid" | "provisional" | "trial" | "expired";
  tierLabel: string;
  usagePct: number;
  costGtq: number;
  budgetGtq: number;
  tokens: number;
  chatUsed: number;
  ocrUsed: number;
  coachUsed: number;
  isHigh: boolean;
  isExhausted: boolean;
}

export type AiChartTierFilter = "all" | "paid" | "trial";

export interface SubscriberAiUsageChartData {
  bars: SubscriberAiUsageBar[];
  totalAiCostGtq: number;
  totalColibriMrrGtq: number;
  aiCostShareOfMrrPct: number;
  totalTokens: number;
  nearLimitCount: number;
  paidCount: number;
  trialCount: number;
  nonAiSystemsCount: number;
}

export interface SubscriberRevenueBar {
  id: string;
  name: string;
  systemLabel: string;
  amountGtq: number;
  sharePct: number;
  statusLabel: string;
  isActive: boolean;
  contractId: string | null;
}

export interface CycleTimelineProgress {
  showBar: boolean;
  elapsedPct: number;
  leftLabel: string;
  rightLabel: string;
  tone: "success" | "primary" | "warning" | "danger" | "muted";
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function computeInitials(name: string, email: string): string {
  const src = (name || email || "?").trim();
  const parts = src.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
  }
  return src.slice(0, 2).toUpperCase();
}

/**
 * Partitions all scoped subscriptions into mutually exclusive status slices
 * so donut counts always sum cleanly to `items.length`.
 */
export function buildSubscriberPortfolioDonut(
  items: ReadonlyArray<UnifiedSubscriptionItem>
): SubscriberPortfolioDonutData {
  const buckets: Record<
    PortfolioSliceKey,
    { label: string; count: number; mrrGtq: number; colorVar: string }
  > = {
    active: {
      label: "Activos",
      count: 0,
      mrrGtq: 0,
      colorVar: "var(--chart-gain)",
    },
    trial: {
      label: "En prueba",
      count: 0,
      mrrGtq: 0,
      colorVar: "var(--chart-cat-1)",
    },
    attention: {
      label: "Atención / Vencidos",
      count: 0,
      mrrGtq: 0,
      colorVar: "var(--chart-loss)",
    },
    paused: {
      label: "Pausados",
      count: 0,
      mrrGtq: 0,
      colorVar: "var(--text-subtle)",
    },
  };

  let totalActiveMrrGtq = 0;

  for (const item of items) {
    if (item.isPaused) {
      buckets.paused.count += 1;
      continue;
    }
    if (
      item.status === "past_due" ||
      item.status === "expired" ||
      item.status === "expired_trial" ||
      item.status === "pending_activation"
    ) {
      buckets.attention.count += 1;
      buckets.attention.mrrGtq += item.amountGtqNormalized30d;
      continue;
    }
    if (item.status === "active") {
      buckets.active.count += 1;
      buckets.active.mrrGtq += item.amountGtqNormalized30d;
      totalActiveMrrGtq += item.amountGtqNormalized30d;
      continue;
    }
    buckets.trial.count += 1;
    buckets.trial.mrrGtq += item.amountGtqNormalized30d;
  }

  const totalClients = items.length;
  const order: PortfolioSliceKey[] = ["active", "trial", "attention", "paused"];
  const slices: PortfolioDonutSlice[] = order
    .map((key) => {
      const b = buckets[key];
      return {
        key,
        label: b.label,
        count: b.count,
        pct: totalClients > 0 ? Math.round((b.count / totalClients) * 100) : 0,
        mrrGtq: round2(b.mrrGtq),
        colorVar: b.colorVar,
      };
    })
    .filter((s) => s.count > 0);

  return {
    totalClients,
    totalActiveMrrGtq: round2(totalActiveMrrGtq),
    slices,
  };
}

/**
 * Ranks non-suspended Colibrí Finanzas subscribers by active cycle AI budget consumption
 * and aggregates total AI COGS against active Colibrí MRR.
 *
 * Ordering priority:
 * 1) Subscribers at >= 80% threshold always surface first.
 * 2) In `"all"` mode, paid subscribers appear before free trials so paying accounts
 *    (e.g. Q5.00 budget) are never buried under Q1.00 trial accounts.
 * 3) Higher usagePct -> higher costGtq -> higher tokens -> name.
 */
export function buildSubscriberAiUsageChart(
  items: ReadonlyArray<UnifiedSubscriptionItem>,
  options?: { tierFilter?: AiChartTierFilter }
): SubscriberAiUsageChartData {
  const tierFilter = options?.tierFilter ?? "all";
  const allBars: SubscriberAiUsageBar[] = [];
  let totalAiCostGtq = 0;
  let totalColibriMrrGtq = 0;
  let totalTokens = 0;
  let nearLimitCount = 0;
  let paidCount = 0;
  let trialCount = 0;
  let nonAiSystemsCount = 0;

  for (const item of items) {
    const sub = item.colibriSubscriber;
    if (!sub) {
      if (!item.isPaused) nonAiSystemsCount += 1;
      continue;
    }
    if (sub.is_suspended) continue;

    if (sub.effective_tier === "paid") {
      paidCount += 1;
      if (!item.isCourtesy) {
        totalColibriMrrGtq += item.amountGtqNormalized30d;
      }
    } else if (
      sub.effective_tier === "trial" ||
      sub.effective_tier === "provisional"
    ) {
      trialCount += 1;
    }

    const budgetGtq =
      sub.monthly_usage.budgetGtq ??
      resolveSubscriberMonthlyBudgetGtq(
        sub.effective_tier,
        sub.monthly_ai_budget_gtq
      );
    const costGtq = round2(sub.monthly_usage.estimatedCostGtq ?? 0);
    const tokens = Math.max(0, Math.round(sub.monthly_usage.totalTokens ?? 0));
    const usagePct =
      typeof sub.monthly_usage.usagePct === "number"
        ? Math.min(100, Math.max(0, Math.round(sub.monthly_usage.usagePct)))
        : budgetGtq > 0
          ? Math.min(100, Math.round((costGtq / budgetGtq) * 100))
          : 0;

    const isHigh = usagePct >= 80;
    const isExhausted = usagePct >= 100;

    totalAiCostGtq += costGtq;
    totalTokens += tokens;
    if (isHigh) nearLimitCount += 1;

    const tierLabel =
      sub.effective_tier === "paid"
        ? "Fundador"
        : sub.effective_tier === "provisional"
          ? "Provisional"
          : sub.effective_tier === "trial"
            ? "Prueba"
            : "Vencido";

    allBars.push({
      userId: sub.user_id,
      name: item.clientName,
      initials: computeInitials(item.clientName, item.clientEmail),
      tier: sub.effective_tier,
      tierLabel,
      usagePct,
      costGtq,
      budgetGtq,
      tokens,
      chatUsed: sub.monthly_usage.chatUsed,
      ocrUsed: sub.monthly_usage.ocrUsed,
      coachUsed: sub.monthly_usage.coachUsed,
      isHigh,
      isExhausted,
    });
  }

  const filtered = allBars.filter((bar) => {
    if (tierFilter === "paid") return bar.tier === "paid";
    if (tierFilter === "trial") {
      return bar.tier === "trial" || bar.tier === "provisional";
    }
    return true;
  });

  filtered.sort((a, b) => {
    if (a.isHigh !== b.isHigh) return a.isHigh ? -1 : 1;
    if (tierFilter === "all") {
      const aPaid = a.tier === "paid" ? 0 : 1;
      const bPaid = b.tier === "paid" ? 0 : 1;
      if (aPaid !== bPaid) return aPaid - bPaid;
    }
    return (
      b.usagePct - a.usagePct ||
      b.costGtq - a.costGtq ||
      b.tokens - a.tokens ||
      a.name.localeCompare(b.name)
    );
  });

  const safeCost = round2(totalAiCostGtq);
  const safeMrr = round2(totalColibriMrrGtq);
  const aiCostShareOfMrrPct =
    safeMrr > 0 ? Math.round((safeCost / safeMrr) * 1000) / 10 : 0;

  return {
    bars: filtered,
    totalAiCostGtq: safeCost,
    totalColibriMrrGtq: safeMrr,
    aiCostShareOfMrrPct,
    totalTokens,
    nearLimitCount,
    paidCount,
    trialCount,
    nonAiSystemsCount,
  };
}

/**
 * Fallback chart series for non-Colibrí scopes (e.g. Granja la Bendición) showing
 * monthly normalized MRR contribution per client contract.
 */
export function buildSubscriberRevenueBars(
  items: ReadonlyArray<UnifiedSubscriptionItem>
): SubscriberRevenueBar[] {
  const nonPaused = items.filter((i) => !i.isPaused && i.amountGtqNormalized30d > 0);
  const maxAmt = Math.max(1, ...nonPaused.map((i) => i.amountGtqNormalized30d));
  return nonPaused
    .map((i) => ({
      id: i.id,
      name: i.clientName,
      systemLabel: i.systemLabel,
      amountGtq: round2(i.amountGtqNormalized30d),
      sharePct: Math.max(
        6,
        Math.min(100, Math.round((i.amountGtqNormalized30d / maxAmt) * 100))
      ),
      statusLabel: i.statusLabel,
      isActive: i.status === "active",
      contractId: i.maintenanceContract?.id ?? null,
    }))
    .sort((a, b) => b.amountGtq - a.amountGtq || a.name.localeCompare(b.name));
}

/**
 * Computes visual elapsed progress bar telemetry for a subscriber's active billing or trial cycle.
 */
export function computeCycleTimelineProgress(
  item: UnifiedSubscriptionItem
): CycleTimelineProgress {
  if (item.isPaused) {
    return {
      showBar: false,
      elapsedPct: 0,
      leftLabel: "Suscripción pausada",
      rightLabel: "",
      tone: "muted",
    };
  }

  if (
    item.status === "expired" ||
    item.status === "past_due" ||
    item.status === "expired_trial"
  ) {
    return {
      showBar: true,
      elapsedPct: 100,
      leftLabel:
        item.status === "expired_trial"
          ? "Prueba finalizada"
          : item.status === "past_due"
            ? "Cobro vencido"
            : "Acceso vencido",
      rightLabel: item.statusLabel,
      tone: "danger",
    };
  }

  if (item.status === "pending_activation") {
    return {
      showBar: true,
      elapsedPct: 15,
      leftLabel: "Pendiente de activación",
      rightLabel: "Sin cobro inicial",
      tone: "warning",
    };
  }

  if (item.status === "provisional") {
    const hrsLeft = Math.max(0, Math.min(48, item.hoursRemaining ?? 48));
    const elapsedPct = Math.max(4, Math.min(100, Math.round(((48 - hrsLeft) / 48) * 100)));
    return {
      showBar: true,
      elapsedPct,
      leftLabel: `Pase provisional · ${hrsLeft}h restantes`,
      rightLabel: `${elapsedPct}%`,
      tone: "warning",
    };
  }

  if (item.status === "trialing") {
    const totalDays = TRIAL_DURATION_DAYS;
    const daysLeft = Math.max(0, Math.min(totalDays, item.daysRemaining ?? totalDays));
    const dayNum = Math.max(1, totalDays - daysLeft + 1);
    const elapsedPct = Math.max(
      5,
      Math.min(100, Math.round(((totalDays - daysLeft) / totalDays) * 100))
    );
    return {
      showBar: true,
      elapsedPct,
      leftLabel: `Prueba · día ${Math.min(totalDays, dayNum)} de ${totalDays}`,
      rightLabel: `${daysLeft}d restantes`,
      tone: daysLeft <= 3 ? "warning" : "primary",
    };
  }

  // Active paid cycle
  const totalDays = Math.max(1, item.billingIntervalDays || 30);
  const daysLeft =
    item.daysRemaining !== null
      ? Math.max(0, Math.min(totalDays, item.daysRemaining))
      : null;
  if (daysLeft === null) {
    return {
      showBar: true,
      elapsedPct: 25,
      leftLabel: "Ciclo activo",
      rightLabel: item.statusLabel,
      tone: "success",
    };
  }
  const dayNum = Math.max(1, totalDays - daysLeft + 1);
  const elapsedPct = Math.max(
    4,
    Math.min(100, Math.round(((totalDays - daysLeft) / totalDays) * 100))
  );
  return {
    showBar: true,
    elapsedPct,
    leftLabel: `Ciclo activo · día ${Math.min(totalDays, dayNum)} de ${totalDays}`,
    rightLabel: `${daysLeft}d restantes`,
    tone: daysLeft <= 3 ? "warning" : "success",
  };
}
