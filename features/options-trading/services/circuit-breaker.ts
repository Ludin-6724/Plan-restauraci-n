import { createAdminClient } from "@/lib/supabase/admin";
import { getNyClock } from "../engine/market-schedule";
import { getOrInitRiskConfig, type RiskConfigRecord } from "./trading-repository";

export interface CircuitBreakerStatus {
  isCoolOffActive: boolean;
  coolOffUntil: string | null;
  coolOffReason: string;
  remainingSeconds: number;
  todayDateNy: string;
  todayClosedCount: number;
  todayLossesCount: number;
  todayConsecutiveLosses: number;
  todayNetPnlUsd: number;
  maxLosingTradesPerDay: number;
  maxDailyLossUsd: number;
}

export interface ClosedTradePnlSample {
  closedAt: string;
  realizedPnlUsd: number;
}

/**
 * Pure deterministic evaluator for daily circuit breaker rules (unit-tested).
 * Trips when:
 *  - today's closed losing trades >= maxLosingTradesPerDay (default 2), OR
 *  - maxDailyLossUsd > 0 AND today's net realized PnL <= -maxDailyLossUsd.
 */
export function evaluateDailyBreakerMetrics(params: {
  closedTrades: ClosedTradePnlSample[];
  now: Date;
  maxLosingTradesPerDay: number;
  maxDailyLossUsd: number;
}): {
  todayDateNy: string;
  todayClosedCount: number;
  todayLossesCount: number;
  todayConsecutiveLosses: number;
  todayNetPnlUsd: number;
  shouldTrip: boolean;
  tripReason: string;
} {
  const todayDateNy = getNyClock(params.now).dateISO;

  // Filter strictly to trades closed on the current America/New_York trading day
  const todayTrades = params.closedTrades
    .filter((t) => getNyClock(new Date(t.closedAt)).dateISO === todayDateNy)
    .sort((a, b) => new Date(b.closedAt).getTime() - new Date(a.closedAt).getTime());

  let todayLossesCount = 0;
  let todayNetPnlUsd = 0;
  for (const t of todayTrades) {
    todayNetPnlUsd += t.realizedPnlUsd;
    if (t.realizedPnlUsd < 0) todayLossesCount += 1;
  }

  let todayConsecutiveLosses = 0;
  for (const t of todayTrades) {
    if (t.realizedPnlUsd < 0) todayConsecutiveLosses += 1;
    else break;
  }

  todayNetPnlUsd = Math.round(todayNetPnlUsd * 100) / 100;

  let shouldTrip = false;
  let tripReason = "";

  if (todayLossesCount >= params.maxLosingTradesPerDay) {
    shouldTrip = true;
    tripReason = `Circuit Breaker activado: ${todayLossesCount} operaciones cerradas en pérdida hoy (límite ${params.maxLosingTradesPerDay}). Modo estudio por 24h.`;
  } else if (params.maxDailyLossUsd > 0 && todayNetPnlUsd <= -params.maxDailyLossUsd) {
    shouldTrip = true;
    tripReason = `Circuit Breaker activado: pérdida diaria alcanzada ($${Math.abs(todayNetPnlUsd).toFixed(2)} >= límite $${params.maxDailyLossUsd.toFixed(2)}). Modo estudio por 24h.`;
  }

  return {
    todayDateNy,
    todayClosedCount: todayTrades.length,
    todayLossesCount,
    todayConsecutiveLosses,
    todayNetPnlUsd,
    shouldTrip,
    tripReason,
  };
}

async function fetchRecentClosedTrades(userId: string, now: Date): Promise<ClosedTradePnlSample[]> {
  const admin = createAdminClient();
  // Fetch last 48h UTC to cover any NY timezone boundary cleanly
  const sinceIso = new Date(now.getTime() - 48 * 60 * 60 * 1000).toISOString();
  const { data } = await admin
    .from("options_trades")
    .select("closed_at, realized_pnl_usd")
    .eq("user_id", userId)
    .eq("status", "CLOSED")
    .gte("closed_at", sinceIso);

  return (data ?? [])
    .filter((r) => r.closed_at && r.realized_pnl_usd !== null)
    .map((r) => ({
      closedAt: String(r.closed_at),
      realizedPnlUsd: Number(r.realized_pnl_usd),
    }));
}

export async function getCircuitBreakerStatus(
  userId: string,
  opts?: { config?: RiskConfigRecord; now?: Date }
): Promise<CircuitBreakerStatus> {
  const now = opts?.now ?? new Date();
  const [config, closedTrades] = await Promise.all([
    opts?.config ? Promise.resolve(opts.config) : getOrInitRiskConfig(userId),
    fetchRecentClosedTrades(userId, now),
  ]);

  const metrics = evaluateDailyBreakerMetrics({
    closedTrades,
    now,
    maxLosingTradesPerDay: config.max_losing_trades_per_day,
    maxDailyLossUsd: config.max_daily_loss_usd,
  });

  const coolOffMs = config.cool_off_until ? new Date(config.cool_off_until).getTime() : 0;
  const remainingMs = Math.max(0, coolOffMs - now.getTime());
  const isCoolOffActive = remainingMs > 0;

  return {
    isCoolOffActive,
    coolOffUntil: isCoolOffActive ? config.cool_off_until : null,
    coolOffReason: isCoolOffActive ? config.cool_off_reason : "",
    remainingSeconds: Math.ceil(remainingMs / 1000),
    todayDateNy: metrics.todayDateNy,
    todayClosedCount: metrics.todayClosedCount,
    todayLossesCount: metrics.todayLossesCount,
    todayConsecutiveLosses: metrics.todayConsecutiveLosses,
    todayNetPnlUsd: metrics.todayNetPnlUsd,
    maxLosingTradesPerDay: config.max_losing_trades_per_day,
    maxDailyLossUsd: config.max_daily_loss_usd,
  };
}

/**
 * Evaluates today's closed trades after a trade closure and locks the account
 * into 24h COOL_OFF in Postgres if daily loss count or USD threshold is breached.
 */
export async function evaluateAndTripCircuitBreaker(
  userId: string,
  now = new Date()
): Promise<{ trippedNow: boolean; status: CircuitBreakerStatus }> {
  const config = await getOrInitRiskConfig(userId);
  const closedTrades = await fetchRecentClosedTrades(userId, now);

  const metrics = evaluateDailyBreakerMetrics({
    closedTrades,
    now,
    maxLosingTradesPerDay: config.max_losing_trades_per_day,
    maxDailyLossUsd: config.max_daily_loss_usd,
  });

  const alreadyLocked =
    config.cool_off_until !== null && new Date(config.cool_off_until).getTime() > now.getTime();

  if (metrics.shouldTrip && !alreadyLocked) {
    const coolOffUntil = new Date(
      now.getTime() + config.cool_off_hours * 60 * 60 * 1000
    ).toISOString();

    const admin = createAdminClient();
    await admin
      .from("options_risk_config")
      .update({
        cool_off_until: coolOffUntil,
        cool_off_reason: metrics.tripReason,
      })
      .eq("user_id", userId);

    const updatedConfig: RiskConfigRecord = {
      ...config,
      cool_off_until: coolOffUntil,
      cool_off_reason: metrics.tripReason,
    };

    return {
      trippedNow: true,
      status: await getCircuitBreakerStatus(userId, { config: updatedConfig, now }),
    };
  }

  return {
    trippedNow: false,
    status: await getCircuitBreakerStatus(userId, { config, now }),
  };
}
