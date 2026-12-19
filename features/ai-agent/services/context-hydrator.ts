import { createAdminClient } from "@/lib/supabase/admin";
import { ROUTINE_ITEMS } from "@/lib/seeds/content";
import { getCircuitBreakerStatus } from "@/features/options-trading/services/circuit-breaker";
import { getOrInitRiskConfig } from "@/features/options-trading/services/trading-repository";
import type {
  AgentContextCatalogs,
  AgentRoutineBlock,
  AgentRoutineStatus,
  CalendarAgentCategory,
  HydratedAlertItem,
  HydratedBookItem,
  HydratedCalendarEventItem,
  HydratedRoutineItem,
  HydratedTradeItem,
} from "../types/bosque-operations";
import type { AgentContextScope } from "../utils/context-scope";
import { buildBosqueDynamicContextLines } from "../utils/prompt-and-schema";
import { getCompactAiSpendSummary } from "./usage-service";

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

const FULL_SCOPE: AgentContextScope = {
  trading: true,
  routines: true,
  activity: true,
  reflection: true,
  calendar: true,
  spend: false,
  compactOverview: false,
};

/**
 * Intent-scoped parallel `Promise.all` server hydration of real user records.
 * Queries ONLY the domains required by `scope` (saving DB latency and 40-55% of
 * uncached dynamic prompt tokens), strictly scoped by `userId`.
 */
export async function hydrateAgentContext(params: {
  userId: string;
  today: string;
  nowIso: string;
  clientTimezoneOffsetMin: number;
  scope?: AgentContextScope;
}): Promise<HydratedAgentPayload> {
  const { userId, today } = params;
  const scope = params.scope ?? FULL_SCOPE;
  const admin = createAdminClient();
  const yesterday = subtractDaysIso(today, 1);
  const sevenDaysAgo = subtractDaysIso(today, 7);
  const weekStart = weekStartForIso(today);
  const nowMs = Date.parse(params.nowIso) || Date.now();
  const calendarFromIso = new Date(nowMs - 36 * 60 * 60_000).toISOString();
  const calendarToIso = new Date(nowMs + 35 * 86_400_000).toISOString();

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
    panicRes,
    booksRes,
    calendarRes,
    spendSummary,
  ] = await Promise.all([
    scope.trading
      ? admin
          .from("options_trades")
          .select(
            "id, symbol, status, strategy_type, direction, horizon, long_strike, short_strike, expiration_date, dte_at_decision, entry_limit_mid, entry_fill_price, contracts_recommended, contracts_opened, partial_contracts_closed, partial_taken_at, underlying_price_at_entry, invalidation_underlying_price, partial_target_price_40, partial_target_price_50, last_checked_option_price, last_checkin_at, realized_pnl_usd, thesis_notes, created_at"
          )
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .limit(scope.compactOverview ? 20 : 40)
      : Promise.resolve({ data: [] as Array<Record<string, unknown>> }),
    scope.trading
      ? admin
          .from("options_alerts")
          .select("id, trade_id, alert_type, status, scheduled_for, title")
          .eq("user_id", userId)
          .in("status", ["PENDING", "SENT"])
          .order("scheduled_for", { ascending: true })
          .limit(scope.compactOverview ? 12 : 25)
      : Promise.resolve({ data: [] as Array<Record<string, unknown>> }),
    scope.trading && !scope.compactOverview
      ? admin
          .from("options_trade_checkins")
          .select(
            "trade_id, current_option_price, unrealized_pnl_pct, deterministic_action, created_at"
          )
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .limit(6)
      : Promise.resolve({ data: [] as Array<Record<string, unknown>> }),
    scope.trading ? getOrInitRiskConfig(userId) : Promise.resolve(null),
    scope.routines
      ? admin
          .from("daily_routines")
          .select("date, item_key, block, status, notes")
          .eq("user_id", userId)
          .in("date", [today, yesterday])
      : Promise.resolve({ data: [] as Array<Record<string, unknown>> }),
    scope.routines
      ? admin
          .from("routine_items")
          .select("item_key, label, block, is_active, is_custom")
          .eq("user_id", userId)
          .eq("is_active", true)
          .eq("is_custom", true)
          .order("sort_order", { ascending: true })
          .limit(25)
      : Promise.resolve({ data: [] as Array<Record<string, unknown>> }),
    scope.activity
      ? admin
          .from("exercise_logs")
          .select("date, minutes, circuit_done, walk_only, rpe, notes")
          .eq("user_id", userId)
          .gte("date", sevenDaysAgo)
          .order("date", { ascending: false })
          .limit(8)
      : Promise.resolve({ data: [] as Array<Record<string, unknown>> }),
    scope.activity
      ? admin
          .from("software_sessions")
          .select("date, minutes, deliverable, notes")
          .eq("user_id", userId)
          .gte("date", sevenDaysAgo)
          .order("date", { ascending: false })
          .limit(8)
      : Promise.resolve({ data: [] as Array<Record<string, unknown>> }),
    scope.activity
      ? admin
          .from("software_weekly")
          .select("week_start, deliverable_text, done")
          .eq("user_id", userId)
          .eq("week_start", weekStart)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    scope.reflection
      ? admin
          .from("journal_entries")
          .select("date, gracias, verdad, manana_hare")
          .eq("user_id", userId)
          .order("date", { ascending: false })
          .limit(3)
      : Promise.resolve({ data: [] as Array<Record<string, unknown>> }),
    scope.reflection
      ? admin
          .from("panic_episodes")
          .select("started_at, intensity_before, intensity_after, trigger, helped")
          .eq("user_id", userId)
          .order("started_at", { ascending: false })
          .limit(4)
      : Promise.resolve({ data: [] as Array<Record<string, unknown>> }),
    scope.reflection
      ? admin
          .from("books")
          .select("id, title, author, active")
          .eq("user_id", userId)
          .eq("active", true)
          .order("sort_order", { ascending: true })
          .limit(15)
      : Promise.resolve({ data: [] as Array<Record<string, unknown>> }),
    scope.calendar
      ? admin
          .from("calendar_events")
          .select(
            "id, title, starts_at, ends_at, all_day, category, location, notes, status, reminder_minutes_before"
          )
          .eq("user_id", userId)
          .in("status", ["CONFIRMED", "COMPLETED"])
          .gte("ends_at", calendarFromIso)
          .lte("starts_at", calendarToIso)
          .order("starts_at", { ascending: true })
          .limit(scope.compactOverview ? 12 : 40)
      : Promise.resolve({ data: [] as Array<Record<string, unknown>> }),
    scope.spend ? getCompactAiSpendSummary(userId) : Promise.resolve(null),
  ]);

  const circuitBreaker =
    scope.trading && riskConfig
      ? await getCircuitBreakerStatus(userId, { config: riskConfig })
      : { isCoolOffActive: false, coolOffReason: "" };

  const rawTrades = (tradesRes.data ?? []) as Array<Record<string, unknown>>;
  const activeTrades = rawTrades.filter(
    (r) => r.status === "PLANNED" || r.status === "OPEN"
  );
  const recentClosed = rawTrades
    .filter((r) => r.status === "CLOSED" || r.status === "DISCARDED")
    .slice(0, 6);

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

  // Compute open options capital exposure & realized PnL without extra DB queries
  let tradingExposureLine: string | null = null;
  if (scope.trading) {
    const openTrades = trades.filter((t) => t.status === "OPEN");
    const openPremiumUsd = openTrades.reduce((sum, t) => {
      const rem = Math.max(0, t.contractsOpened - t.partialContractsClosed);
      const px = t.entryFillPrice ?? t.entryLimitMid;
      return sum + rem * px * 100;
    }, 0);
    const closedPnlUsd = trades
      .filter((t) => t.status === "CLOSED" && t.realizedPnlUsd !== null)
      .reduce((sum, t) => sum + (t.realizedPnlUsd ?? 0), 0);
    tradingExposureLine = `TRADING_EXPOSURE: open_count=${openTrades.length} | open_premium_usd=$${openPremiumUsd.toFixed(2)} | recent_realized_pnl=$${closedPnlUsd.toFixed(2)}`;
  }

  const alerts: HydratedAlertItem[] = (alertsRes.data ?? []).map((a) => ({
    id: String(a.id),
    tradeId: String(a.trade_id),
    alertType: String(a.alert_type),
    status: String(a.status),
    scheduledFor: String(a.scheduled_for),
    title: String(a.title),
  }));

  const routineItems: HydratedRoutineItem[] = [];
  if (scope.routines) {
    const todayStatusByKey = new Map<string, AgentRoutineStatus>();
    for (const row of routinesRes.data ?? []) {
      if (String(row.date) === today) {
        todayStatusByKey.set(String(row.item_key), row.status as AgentRoutineStatus);
      }
    }

    for (const item of ROUTINE_ITEMS) {
      routineItems.push({
        key: item.key,
        label: item.label,
        block: item.block as AgentRoutineBlock,
        todayStatus: todayStatusByKey.get(item.key) ?? "pending",
        isCustom: false,
      });
    }

    for (const c of customItemsRes.data ?? []) {
      routineItems.push({
        key: String(c.item_key),
        label: String(c.label),
        block: (c.block as AgentRoutineBlock) || "manana",
        todayStatus: todayStatusByKey.get(String(c.item_key)) ?? "pending",
        isCustom: true,
      });
    }
  }

  const books: HydratedBookItem[] = (booksRes.data ?? []).map((b) => ({
    id: String(b.id),
    title: String(b.title),
    author: String(b.author ?? ""),
  }));

  const calendarEvents: HydratedCalendarEventItem[] = (calendarRes.data ?? []).map((c) => ({
    id: String(c.id),
    title: String(c.title),
    startsAt: String(c.starts_at),
    endsAt: String(c.ends_at),
    allDay: Boolean(c.all_day),
    category: (c.category as CalendarAgentCategory) || "empresa",
    location: String(c.location ?? ""),
    notes: String(c.notes ?? ""),
    status: (c.status as HydratedCalendarEventItem["status"]) || "CONFIRMED",
    reminderMinutesBefore:
      c.reminder_minutes_before !== null && c.reminder_minutes_before !== undefined
        ? Number(c.reminder_minutes_before)
        : null,
  }));

  const catalogs: AgentContextCatalogs = {
    today,
    trades,
    alerts,
    routineItems,
    books,
    calendarEvents,
    coolOffActive: circuitBreaker.isCoolOffActive,
    coolOffReason: circuitBreaker.coolOffReason,
    maxRiskPerTradeUsd: riskConfig?.max_risk_per_trade_usd ?? 200,
  };

  const tradeLabelById = new Map(trades.map((t) => [t.id, `${t.symbol} ${t.strikeLabel}`]));
  const recentCheckinsLines = (checkinsRes.data ?? []).map((c) => {
    const label = tradeLabelById.get(String(c.trade_id)) ?? String(c.trade_id).slice(0, 8);
    return `- ${label} @$${Number(c.current_option_price).toFixed(2)} (${Number(c.unrealized_pnl_pct) >= 0 ? "+" : ""}${Number(c.unrealized_pnl_pct).toFixed(1)}%) -> ${c.deterministic_action} (${String(c.created_at).slice(0, 16)})`;
  });

  const recentExerciseLines = (exerciseRes.data ?? []).map(
    (e) =>
      `- ${e.date}: ${e.minutes}m (${e.walk_only ? "caminata" : e.circuit_done ? "circuito" : "sesión"}, RPE ${e.rpe})${e.notes ? ` · ${e.notes}` : ""}`
  );

  const recentWorkLines = (workSessRes.data ?? []).map(
    (w) =>
      `- ${w.date}: ${w.minutes}m · "${w.deliverable}"${w.notes ? ` (${w.notes})` : ""}`
  );

  const weeklyGoalLine = workWeeklyRes.data
    ? `${workWeeklyRes.data.deliverable_text} (${workWeeklyRes.data.done ? "COMPLETADA" : "EN PROGRESO"})`
    : null;

  const recentJournalLines = (journalRes.data ?? []).map(
    (j) =>
      `- ${j.date}: gracias=${Boolean(j.gracias)}, verdad=${Boolean(j.verdad)}, manana_hare=${Boolean(j.manana_hare)}`
  );

  const recentPanicLines = (panicRes.data ?? []).map(
    (p) =>
      `- ${String(p.started_at).slice(0, 16)}: intensidad ${p.intensity_before}${p.intensity_after ? `->${p.intensity_after}` : ""}/10${p.trigger ? ` · detonante: ${p.trigger}` : ""}`
  );

  const activeBookTitles = books.map((b) =>
    b.author ? `[${b.id.slice(0, 8)}] ${b.title} (${b.author})` : `[${b.id.slice(0, 8)}] ${b.title}`
  );

  const dynamicContextLines = buildBosqueDynamicContextLines({
    catalogs,
    nowIso: params.nowIso,
    clientTimezoneOffsetMin: params.clientTimezoneOffsetMin,
    scope,
    aiSpendSummaryLine: spendSummary?.promptLine ?? null,
    tradingExposureLine,
    recentCheckinsLines,
    recentExerciseLines,
    recentWorkLines,
    weeklyGoalLine,
    recentJournalLines,
    recentPanicLines,
    activeBookTitles,
  });

  return { catalogs, dynamicContextLines };
}
