import { createAdminClient } from "@/lib/supabase/admin";
import { ROUTINE_ITEMS } from "@/lib/seeds/content";
import { getCircuitBreakerStatus } from "@/features/options-trading/services/circuit-breaker";
import { getOrInitRiskConfig } from "@/features/options-trading/services/trading-repository";
import type {
  AgentContextCatalogs,
  AgentRoutineBlock,
  AgentRoutineStatus,
  HydratedAlertItem,
  HydratedRoutineItem,
  HydratedTradeItem,
} from "../types/bosque-operations";
import { buildBosqueDynamicContextLines } from "../utils/prompt-and-schema";

function subtractDaysIso(dateIso: string, days: number): string {
  const [y, m, d] = dateIso.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d! - days));
  return dt.toISOString().slice(0, 10);
}

function weekStartForIso(dateIso: string): string {
  const [y, m, d] = dateIso.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  const day = dt.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  dt.setUTCDate(dt.getUTCDate() + diff);
  return dt.toISOString().slice(0, 10);
}

export interface HydratedAgentPayload {
  catalogs: AgentContextCatalogs;
  dynamicContextLines: string[];
}

/**
 * Single parallel `Promise.all` server hydration of real tickets (IBKR options),
 * reminders, live check-ins, routines, exercise, software sessions, journal, and books.
 * Strictly scoped by `userId` and bounded to keep prompt tokens compact.
 */
export async function hydrateAgentContext(params: {
  userId: string;
  today: string;
  nowIso: string;
  clientTimezoneOffsetMin: number;
}): Promise<HydratedAgentPayload> {
  const { userId, today } = params;
  const admin = createAdminClient();
  const yesterday = subtractDaysIso(today, 1);
  const sevenDaysAgo = subtractDaysIso(today, 7);
  const weekStart = weekStartForIso(today);

  const [
    tradesRes,
    alertsRes,
    checkinsRes,
    riskConfig,
    routinesRes,
    customItemsRes,
    exerciseRes,
    workSessRes,
    workWeeklyRes,
    journalRes,
    booksRes,
  ] = await Promise.all([
    admin
      .from("options_trades")
      .select(
        "id, symbol, status, strategy_type, direction, horizon, long_strike, short_strike, expiration_date, dte_at_decision, entry_limit_mid, entry_fill_price, contracts_recommended, contracts_opened, partial_contracts_closed, partial_taken_at, underlying_price_at_entry, invalidation_underlying_price, partial_target_price_40, partial_target_price_50, last_checked_option_price, last_checkin_at, realized_pnl_usd, thesis_notes, created_at"
      )
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(40),
    admin
      .from("options_alerts")
      .select("id, trade_id, alert_type, status, scheduled_for, title")
      .eq("user_id", userId)
      .in("status", ["PENDING", "SENT"])
      .order("scheduled_for", { ascending: true })
      .limit(25),
    admin
      .from("options_trade_checkins")
      .select(
        "trade_id, current_option_price, unrealized_pnl_pct, deterministic_action, created_at"
      )
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(10),
    getOrInitRiskConfig(userId),
    admin
      .from("daily_routines")
      .select("date, item_key, block, status, notes")
      .eq("user_id", userId)
      .in("date", [today, yesterday]),
    admin
      .from("routine_items")
      .select("item_key, label, block, is_active, is_custom")
      .eq("user_id", userId)
      .eq("is_active", true)
      .eq("is_custom", true)
      .order("sort_order", { ascending: true })
      .limit(25),
    admin
      .from("exercise_logs")
      .select("date, minutes, circuit_done, walk_only, rpe, notes")
      .eq("user_id", userId)
      .gte("date", sevenDaysAgo)
      .order("date", { ascending: false })
      .limit(10),
    admin
      .from("software_sessions")
      .select("date, minutes, deliverable, notes")
      .eq("user_id", userId)
      .gte("date", sevenDaysAgo)
      .order("date", { ascending: false })
      .limit(10),
    admin
      .from("software_weekly")
      .select("week_start, deliverable_text, done")
      .eq("user_id", userId)
      .eq("week_start", weekStart)
      .maybeSingle(),
    admin
      .from("journal_entries")
      .select("date, gracias, verdad, manana_hare")
      .eq("user_id", userId)
      .order("date", { ascending: false })
      .limit(3),
    admin
      .from("books")
      .select("title, author, active")
      .eq("user_id", userId)
      .eq("active", true)
      .order("sort_order", { ascending: true })
      .limit(15),
  ]);

  const circuitBreaker = await getCircuitBreakerStatus(userId, { config: riskConfig });

  const rawTrades = (tradesRes.data ?? []) as Array<Record<string, unknown>>;
  const activeTrades = rawTrades.filter(
    (r) => r.status === "PLANNED" || r.status === "OPEN"
  );
  const recentClosed = rawTrades
    .filter((r) => r.status === "CLOSED" || r.status === "DISCARDED")
    .slice(0, 8);

  const trades: HydratedTradeItem[] = [...activeTrades, ...recentClosed].map((r) => {
    const dir = r.direction as "BULLISH" | "BEARISH";
    const longStrike = Number(r.long_strike);
    const shortStrike = r.short_strike !== null ? Number(r.short_strike) : null;
    const suffix = dir === "BULLISH" ? "C" : "P";
    const strikeLabel = shortStrike
      ? `${longStrike}/${shortStrike}${suffix}`
      : `${longStrike}${suffix}`;

    return {
      id: String(r.id),
      symbol: String(r.symbol),
      status: r.status as HydratedTradeItem["status"],
      strategyType: String(r.strategy_type),
      direction: dir,
      horizon: String(r.horizon),
      longStrike,
      shortStrike,
      strikeLabel,
      expirationDate: r.expiration_date ? String(r.expiration_date) : null,
      dteAtDecision: Number(r.dte_at_decision),
      entryLimitMid: Number(r.entry_limit_mid),
      entryFillPrice: r.entry_fill_price !== null ? Number(r.entry_fill_price) : null,
      contractsRecommended: Number(r.contracts_recommended ?? 0),
      contractsOpened: Number(r.contracts_opened ?? 0),
      partialContractsClosed: Number(r.partial_contracts_closed ?? 0),
      partialTaken: Boolean(r.partial_taken_at),
      underlyingPriceAtEntry: Number(r.underlying_price_at_entry),
      invalidationUnderlyingPrice:
        r.invalidation_underlying_price !== null
          ? Number(r.invalidation_underlying_price)
          : null,
      partialTargetPrice40:
        r.partial_target_price_40 !== null ? Number(r.partial_target_price_40) : null,
      partialTargetPrice50:
        r.partial_target_price_50 !== null ? Number(r.partial_target_price_50) : null,
      lastCheckedOptionPrice:
        r.last_checked_option_price !== null && r.last_checked_option_price !== undefined
          ? Number(r.last_checked_option_price)
          : null,
      lastCheckinAt: r.last_checkin_at ? String(r.last_checkin_at) : null,
      realizedPnlUsd: r.realized_pnl_usd !== null ? Number(r.realized_pnl_usd) : null,
      thesisNotes: String(r.thesis_notes ?? ""),
    };
  });

  const alerts: HydratedAlertItem[] = (alertsRes.data ?? []).map((a) => ({
    id: String(a.id),
    tradeId: String(a.trade_id),
    alertType: String(a.alert_type),
    status: String(a.status),
    scheduledFor: String(a.scheduled_for),
    title: String(a.title),
  }));

  const todayStatusByKey = new Map<string, AgentRoutineStatus>();
  for (const row of routinesRes.data ?? []) {
    if (String(row.date) === today) {
      todayStatusByKey.set(String(row.item_key), row.status as AgentRoutineStatus);
    }
  }

  const baseRoutineItems: HydratedRoutineItem[] = ROUTINE_ITEMS.map((item) => ({
    key: item.key,
    label: item.label,
    block: item.block as AgentRoutineBlock,
    todayStatus: todayStatusByKey.get(item.key) ?? "pending",
    isCustom: false,
  }));

  const customRoutineItems: HydratedRoutineItem[] = (customItemsRes.data ?? []).map((c) => ({
    key: String(c.item_key),
    label: String(c.label),
    block: (c.block as AgentRoutineBlock) || "manana",
    todayStatus: todayStatusByKey.get(String(c.item_key)) ?? "pending",
    isCustom: true,
  }));

  const routineItems = [...baseRoutineItems, ...customRoutineItems];

  const catalogs: AgentContextCatalogs = {
    today,
    trades,
    alerts,
    routineItems,
    coolOffActive: circuitBreaker.isCoolOffActive,
    coolOffReason: circuitBreaker.coolOffReason,
    maxRiskPerTradeUsd: riskConfig.max_risk_per_trade_usd,
  };

  const tradeLabelById = new Map(trades.map((t) => [t.id, `${t.symbol} ${t.strikeLabel}`]));
  const recentCheckinsLines = (checkinsRes.data ?? []).map((c) => {
    const label = tradeLabelById.get(String(c.trade_id)) ?? String(c.trade_id).slice(0, 8);
    return `- ${label} @ $${Number(c.current_option_price).toFixed(2)} (${Number(c.unrealized_pnl_pct) >= 0 ? "+" : ""}${Number(c.unrealized_pnl_pct).toFixed(1)}%) → ${c.deterministic_action} (${String(c.created_at).slice(0, 16)})`;
  });

  const recentExerciseLines = (exerciseRes.data ?? []).map(
    (e) =>
      `- ${e.date}: ${e.minutes} min (${e.walk_only ? "caminata" : e.circuit_done ? "circuito" : "sesión"}, RPE ${e.rpe})${e.notes ? ` · ${e.notes}` : ""}`
  );

  const recentWorkLines = (workSessRes.data ?? []).map(
    (w) =>
      `- ${w.date}: ${w.minutes} min · "${w.deliverable}"${w.notes ? ` (${w.notes})` : ""}`
  );

  const weeklyGoalLine = workWeeklyRes.data
    ? `${workWeeklyRes.data.deliverable_text} (${workWeeklyRes.data.done ? "COMPLETADA" : "EN PROGRESO"})`
    : null;

  const recentJournalLines = (journalRes.data ?? []).map(
    (j) =>
      `- ${j.date}: gracias=${Boolean(j.gracias)}, verdad=${Boolean(j.verdad)}, manana_hare=${Boolean(j.manana_hare)}`
  );

  const activeBookTitles = (booksRes.data ?? []).map((b) =>
    b.author ? `${b.title} (${b.author})` : String(b.title)
  );

  const dynamicContextLines = buildBosqueDynamicContextLines({
    catalogs,
    nowIso: params.nowIso,
    clientTimezoneOffsetMin: params.clientTimezoneOffsetMin,
    recentCheckinsLines,
    recentExerciseLines,
    recentWorkLines,
    weeklyGoalLine,
    recentJournalLines,
    activeBookTitles,
  });

  return { catalogs, dynamicContextLines };
}
