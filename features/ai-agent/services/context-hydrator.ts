import { createAdminClient } from "@/lib/supabase/admin";
import { MORNING_PILLAR_KEYS, ROUTINE_ITEMS } from "@/lib/seeds/content";
import { getCircuitBreakerStatus } from "@/features/options-trading/services/circuit-breaker";
import { getOrInitRiskConfig } from "@/features/options-trading/services/trading-repository";
import { computeDailyScore, findPreviousDayScore } from "@/lib/scoring";
import { phaseForDay, phaseLabel, planDayNumber } from "@/lib/plan-calendar";
import type { AppData, BodyMetricEntry, ExerciseLog, FitnessRaceGoal } from "@/lib/types";
import {
  buildFitnessCoachSnapshot,
  formatExerciseContextLine,
} from "@/features/fitness/engine/coach-brief";
import { listResponsibilities } from "@/features/responsibilities/services/responsibilities-repository";
import { formatResponsibilitiesContextLines } from "@/features/responsibilities/utils/responsibility-buckets";
import type { ResponsibilityItem } from "@/features/responsibilities/types";
import type {
  AgentContextCatalogs,
  AgentRoutineBlock,
  AgentRoutineStatus,
  CalendarAgentCategory,
  HydratedAlertItem,
  HydratedBookItem,
  HydratedCalendarEventItem,
  HydratedMemoryFactItem,
  HydratedPartnerItem,
  HydratedPushPrefs,
  HydratedRecentAnalysisItem,
  HydratedResponsibilityItem,
  HydratedRoutineItem,
  HydratedTradeItem,
  MemoryFactCategory,
} from "../types/bosque-operations";
import type { AgentContextScope } from "../utils/context-scope";
import { buildBosqueDynamicContextLines } from "../utils/prompt-and-schema";
import { getCompactAiSpendSummary } from "./usage-service";
import { getFinanceOverview } from "@/features/finance/services/finance-repository";
import { computeStewardshipSnapshot } from "@/features/finance/engine/stewardship-engine";
import {
  formatYmShortEs,
  simulateDebtPayoffPlan,
} from "@/features/finance/engine/debt-payoff-engine";
import {
  computeUpcomingObligationsWindows,
  formatFinanceAccountContextLine,
  formatUpcomingObligationLine,
  formatUpcomingTotalsBlock,
} from "@/features/finance/engine/upcoming-obligations-summary";
import { formatWeeklyCloseContextBlock } from "@/features/finance/engine/weekly-close-brief";
import {
  buildFeesAndSpendingSummary,
  formatFeesAndSpendingContextLines,
  type ExpenseSummaryTxInput,
} from "@/features/finance/engine/fees-and-spending-summary";
import {
  formatAccountDisplayName,
  formatMoney,
  getFinanceCategoryLabel,
  SAT_TAX_REGIME_LABELS,
} from "@/features/finance/types";
import type { HydratedFinanceCatalog } from "../types/bosque-operations";

const PILLAR_SET = new Set<string>(MORNING_PILLAR_KEYS);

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
  responsibilities: true,
  palabra: true,
  partner: true,
  settings: true,
  progress: true,
  spend: false,
  finance: true,
  compactOverview: false,
};

/**
 * Intent-scoped parallel `Promise.all` server hydration of real user records.
 * Queries ONLY the domains required by `scope`, strictly scoped by `userId`.
 */
export async function hydrateAgentContext(params: {
  userId: string;
  today: string;
  nowIso: string;
  clientTimezoneOffsetMin: number;
  scope?: AgentContextScope;
  isSaasCustomer?: boolean;
}): Promise<HydratedAgentPayload> {
  const { userId, today } = params;
  const scope = params.scope ?? FULL_SCOPE;
  const isSaasCustomer = Boolean(params.isSaasCustomer);
  const admin = createAdminClient();
  const yesterday = subtractDaysIso(today, 1);
  const sevenDaysAgo = subtractDaysIso(today, 7);
  const thirtyDaysAgo = subtractDaysIso(today, 30);
  const weekStart = weekStartForIso(today);
  const nowMs = Date.parse(params.nowIso) || Date.now();
  const recentAnalysisCutoffIso = new Date(nowMs - 72 * 60 * 60_000).toISOString();
  const calendarFromIso = new Date(nowMs - 36 * 60 * 60_000).toISOString();
  const calendarToIso = new Date(
    nowMs + (scope.activity ? 120 : 35) * 86_400_000
  ).toISOString();
  const needsSnapshot =
    scope.progress || scope.routines || scope.palabra || scope.reflection || scope.activity;

  const [
    tradesRes,
    recentAnalysesRes,
    recentChartsRes,
    alertsRes,
    checkinsRes,
    riskConfig,
    routinesRes,
    customItemsRes,
    exerciseRes,
    bodyMetricsRes,
    raceGoalsRes,
    workSessRes,
    workWeeklyRes,
    journalRes,
    panicRes,
    booksRes,
    bookNotesRes,
    calendarRes,
    responsibilitiesRaw,
    sermonIdeasRes,
    scriptureRes,
    truthSessionsRes,
    partnershipsRes,
    pushPrefsRes,
    memoryFactsRes,
    snapshotRes,
    spendSummary,
    financeOverview,
    financeYtdExpensesRes,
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
          .from("options_chain_analyses")
          .select(
            "id, symbol, direction, underlying_price, expiration_date, recommended_strategy, optimal_contract_json, vertical_spread_json, combined_verdict, created_at"
          )
          .eq("user_id", userId)
          .neq("vision_model_used", "agent-direct-ibkr-ocr")
          .gte("created_at", recentAnalysisCutoffIso)
          .order("created_at", { ascending: false })
          .limit(6)
      : Promise.resolve({ data: [] as Array<Record<string, unknown>> }),
    scope.trading
      ? admin
          .from("options_chart_analyses")
          .select("symbol, setup_analysis, created_at")
          .eq("user_id", userId)
          .gte("created_at", recentAnalysisCutoffIso)
          .order("created_at", { ascending: false })
          .limit(6)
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
          .select("id, date, minutes, circuit_done, walk_only, rpe, notes, discipline, session_title, routine_id, details")
          .eq("user_id", userId)
          .gte("date", thirtyDaysAgo)
          .order("date", { ascending: false })
          .limit(25)
      : Promise.resolve({ data: [] as Array<Record<string, unknown>> }),
    scope.activity
      ? admin
          .from("body_metrics")
          .select("id, date, weight_kg, body_fat_pct, waist_cm, notes")
          .eq("user_id", userId)
          .order("date", { ascending: false })
          .limit(10)
      : Promise.resolve({ data: [] as Array<Record<string, unknown>> }),
    scope.activity
      ? admin
          .from("fitness_race_goals")
          .select("id, title, race_date, target_distance_km, target_elevation_m, location, notes, calendar_event_id, status, created_at, updated_at")
          .eq("user_id", userId)
          .eq("status", "active")
          .order("race_date", { ascending: true })
          .limit(5)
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
    scope.reflection && !scope.compactOverview
      ? admin
          .from("book_notes")
          .select("book_id, content, created_at")
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .limit(4)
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
    scope.responsibilities
      ? listResponsibilities({
          userId,
          includeDone: true,
          includeArchived: false,
          limit: 150,
        }).catch(() => [] as ResponsibilityItem[])
      : Promise.resolve([] as ResponsibilityItem[]),
    scope.palabra
      ? admin
          .from("sermon_ideas")
          .select("id, title, book_key, chapter, status")
          .eq("user_id", userId)
          .order("updated_at", { ascending: false })
          .limit(scope.compactOverview ? 4 : 10)
      : Promise.resolve({ data: [] as Array<Record<string, unknown>> }),
    scope.palabra
      ? admin
          .from("scripture_logs")
          .select("date, passage_key, done, highlight_phrase")
          .eq("user_id", userId)
          .order("date", { ascending: false })
          .limit(4)
      : Promise.resolve({ data: [] as Array<Record<string, unknown>> }),
    scope.reflection
      ? admin
          .from("truth_sessions")
          .select("date, slot, completed")
          .eq("user_id", userId)
          .eq("date", today)
      : Promise.resolve({ data: [] as Array<Record<string, unknown>> }),
    scope.partner
      ? admin
          .from("routine_invitations")
          .select(
            "id, token, owner_id, owner_display_name, invitee_user_id, invitee_display_name, invitee_email"
          )
          .eq("status", "accepted")
          .is("revoked_at", null)
          .or(`owner_id.eq.${userId},invitee_user_id.eq.${userId}`)
          .limit(10)
      : Promise.resolve({ data: [] as Array<Record<string, unknown>> }),
    scope.settings
      ? admin
          .from("push_preferences")
          .select(
            "timezone, morning_enabled, morning_time, night_enabled, night_time, partner_rescue_enabled, partner_rescue_time"
          )
          .eq("user_id", userId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    // Compact personal memory facts are always hydrated (capped at 20 small rows) for disambiguation
    admin
      .from("agent_memory_facts")
      .select("id, category, fact_key, content")
      .eq("user_id", userId)
      .order("updated_at", { ascending: false })
      .limit(20),
    needsSnapshot
      ? admin
          .from("app_snapshots")
          .select("data")
          .eq("user_id", userId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    scope.spend ? getCompactAiSpendSummary(userId) : Promise.resolve(null),
    scope.finance
      ? getFinanceOverview({ userId, today }).catch(() => null)
      : Promise.resolve(null),
    scope.finance
      ? admin
          .from("finance_transactions")
          .select("tx_date, amount_in_base, category_slug, merchant, description, tags")
          .eq("user_id", userId)
          .eq("tx_type", "expense")
          .gte("tx_date", `${today.slice(0, 4)}-01-01`)
          .lte("tx_date", today)
          .limit(3000)
      : Promise.resolve({ data: [] as Array<Record<string, unknown>> }),
  ]);

  const circuitBreaker =
    scope.trading && riskConfig
      ? await getCircuitBreakerStatus(userId, { config: riskConfig })
      : { isCoolOffActive: false, coolOffReason: "" };

  // Hydrate partner today's pillar count if partner scope is active
  const partners: HydratedPartnerItem[] = [];
  if (scope.partner && partnershipsRes.data?.length) {
    const partnerIds = partnershipsRes.data
      .map((p) =>
        String(p.owner_id) === userId ? String(p.invitee_user_id ?? "") : String(p.owner_id ?? "")
      )
      .filter(Boolean);

    const { data: partnerRoutines } = partnerIds.length
      ? await admin
          .from("daily_routines")
          .select("user_id, item_key, status")
          .in("user_id", partnerIds)
          .eq("date", today)
      : { data: [] as Array<Record<string, unknown>> };

    const doneByPartner = new Map<string, number>();
    for (const r of partnerRoutines ?? []) {
      if (
        PILLAR_SET.has(String(r.item_key)) &&
        (r.status === "done" || r.status === "partial")
      ) {
        const uid = String(r.user_id);
        doneByPartner.set(uid, (doneByPartner.get(uid) ?? 0) + 1);
      }
    }

    for (const p of partnershipsRes.data) {
      const isOwner = String(p.owner_id) === userId;
      const partnerUserId = isOwner
        ? String(p.invitee_user_id ?? "")
        : String(p.owner_id ?? "");
      if (!partnerUserId) continue;
      const partnerName = isOwner
        ? String(p.invitee_display_name || String(p.invitee_email ?? "").split("@")[0] || "Acompañante")
        : String(p.owner_display_name || "Acompañante");
      partners.push({
        partnershipId: String(p.id),
        partnerUserId,
        partnerName,
        role: isOwner ? "owner" : "invitee",
        token: String(p.token),
        partnerPillarsDoneToday: doneByPartner.get(partnerUserId) ?? 0,
      });
    }
  }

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

  const responsibilities: HydratedResponsibilityItem[] = responsibilitiesRaw.map((r) => ({
    id: r.id,
    title: r.title,
    notes: r.notes,
    horizon: r.horizon,
    dueDate: r.due_date,
    targetWeekStart: r.target_week_start,
    targetMonth: r.target_month,
    category: r.category,
    status: r.status,
    sourceJournalDate: r.source_journal_date,
  }));

  const memoryFacts: HydratedMemoryFactItem[] = (memoryFactsRes.data ?? []).map((m) => ({
    id: String(m.id),
    category: (m.category as MemoryFactCategory) || "general",
    factKey: String(m.fact_key),
    content: String(m.content),
  }));

  const pushPrefs: HydratedPushPrefs | null = pushPrefsRes.data
    ? {
        timezone: String(pushPrefsRes.data.timezone ?? "America/Mexico_City"),
        morningEnabled: Boolean(pushPrefsRes.data.morning_enabled ?? true),
        morningTime: String(pushPrefsRes.data.morning_time ?? "06:30"),
        nightEnabled: Boolean(pushPrefsRes.data.night_enabled ?? true),
        nightTime: String(pushPrefsRes.data.night_time ?? "21:30"),
        partnerRescueEnabled: Boolean(pushPrefsRes.data.partner_rescue_enabled ?? true),
        partnerRescueTime: String(pushPrefsRes.data.partner_rescue_time ?? "11:30"),
      }
    : null;

  const chartStopBySymbolDir = new Map<string, number>();
  for (const ch of (recentChartsRes.data ?? []) as Array<Record<string, unknown>>) {
    const sym = String(ch.symbol ?? "").trim().toUpperCase();
    const setup = ch.setup_analysis as
      | { best?: { direction?: string; invalidationUnderlyingPrice?: number | null } | null }
      | null
      | undefined;
    const dir = setup?.best?.direction;
    const stop = setup?.best?.invalidationUnderlyingPrice;
    if (sym && (dir === "BULLISH" || dir === "BEARISH") && typeof stop === "number" && stop > 0) {
      const key = `${sym}:${dir}`;
      if (!chartStopBySymbolDir.has(key)) {
        chartStopBySymbolDir.set(key, stop);
      }
    }
  }

  const recentAnalyses: HydratedRecentAnalysisItem[] = (
    (recentAnalysesRes.data ?? []) as Array<Record<string, unknown>>
  ).map((a) => {
    const sym = String(a.symbol ?? "").trim().toUpperCase();
    const dir = (a.direction === "BEARISH" ? "BEARISH" : "BULLISH") as "BULLISH" | "BEARISH";
    const cv = a.combined_verdict as { invalidationUnderlyingPrice?: number | null } | null | undefined;
    const spread = a.vertical_spread_json as
      | { longLeg?: { strike?: number }; shortLeg?: { strike?: number } }
      | null
      | undefined;
    const opt = a.optimal_contract_json as { strike?: number } | null | undefined;
    const cvStop =
      typeof cv?.invalidationUnderlyingPrice === "number" && cv.invalidationUnderlyingPrice > 0
        ? cv.invalidationUnderlyingPrice
        : null;
    const fallbackChartStop = chartStopBySymbolDir.get(`${sym}:${dir}`) ?? null;
    const strat = String(a.recommended_strategy ?? "");
    const isSpreadRec = strat === "BEAR_PUT_SPREAD" || strat === "BULL_CALL_SPREAD";

    return {
      id: String(a.id),
      symbol: sym,
      direction: dir,
      recommendedStrategy: strat,
      underlyingPrice: Number(a.underlying_price ?? 0),
      invalidationUnderlyingPrice: cvStop ?? fallbackChartStop,
      expirationDate: a.expiration_date ? String(a.expiration_date) : null,
      longStrike: isSpreadRec
        ? (spread?.longLeg?.strike ?? opt?.strike ?? null)
        : (opt?.strike ?? spread?.longLeg?.strike ?? null),
      shortStrike: isSpreadRec ? (spread?.shortLeg?.strike ?? null) : null,
      createdAt: String(a.created_at ?? ""),
    };
  });

  let financeCatalog: HydratedFinanceCatalog | null = null;
  if (scope.finance && financeOverview) {
    const baseCur = financeOverview.preferences.base_currency;
    const fx = financeOverview.preferences.fx_rates;
    const accountLabelById = new Map(
      financeOverview.accounts.map((a) => [a.id, formatAccountDisplayName(a)])
    );
    const s = financeOverview.summary;
    const fxLine = Object.entries(fx)
      .map(([code, rate]) => `1 ${code}=${rate} ${baseCur}`)
      .join(", ");

    const debtByCurLine =
      s.debtByCurrency.length > 0
        ? ` | debt_by_cur=[${s.debtByCurrency
            .map((d) =>
              d.currency === baseCur
                ? `${d.currency}:${formatMoney(d.nativeTotal, d.currency)}`
                : `${d.currency}:${formatMoney(d.nativeTotal, d.currency)}->${formatMoney(d.equivalentInBase, baseCur)}`
            )
            .join(", ")}]`
        : "";
    const cardDueSummary =
      s.totalCardContadoInBase > 0 || s.totalCardMinimumInBase > 0
        ? ` | cards_contado=${formatMoney(s.totalCardContadoInBase, baseCur)} | cards_min=${formatMoney(s.totalCardMinimumInBase, baseCur)}`
        : "";

    const receivableSummaryPart =
      (s.totalReceivablesInBase ?? 0) > 0
        ? ` | receivables_pending=${formatMoney(s.totalReceivablesInBase ?? 0, baseCur)} (30d=${formatMoney(s.receivables30dInBase ?? 0, baseCur)})`
        : "";

    const summaryLines: string[] = [
      `FINANCE_SUMMARY (${financeOverview.month}, base=${baseCur}, fx: ${fxLine || "1:1"}): capital_actual=${formatMoney(s.liquidAssetsInBase, baseCur)} (libre_30d=${formatMoney(s.projectedFreeLiquidityInBase, baseCur)}) | month_income=${formatMoney(s.monthIncomeInBase, baseCur)} (inv_yield=${formatMoney(s.monthInvestmentYieldInBase, baseCur)}) | month_expense=${formatMoney(s.monthExpenseInBase, baseCur)} | net_cashflow=${formatMoney(s.monthNetCashflowInBase, baseCur, { signed: true })} | month_debt_payments=${formatMoney(s.monthDebtPaymentsInBase, baseCur)} | card_debt=${formatMoney(s.totalCardDebtInBase, baseCur)} | general_debt=${formatMoney(s.totalGeneralDebtInBase, baseCur)} | total_debt=${formatMoney(s.totalDebtInBase, baseCur)}${debtByCurLine}${cardDueSummary}${receivableSummaryPart} | investments=${formatMoney(s.totalInvestmentsValueInBase, baseCur)} (return=${formatMoney(s.totalInvestmentsReturnInBase, baseCur, { signed: true })}) | monthly_recurring=${formatMoney(s.monthlyRecurringExpensesInBase, baseCur)} | net_worth=${formatMoney(s.netWorthInBase, baseCur)}`,
    ];

    const stewardship = computeStewardshipSnapshot(financeOverview, {
      isSaasCustomer,
    });
    const payoffPreview = simulateDebtPayoffPlan({
      accounts: financeOverview.accounts,
      debts: financeOverview.debts,
      extraMonthlyInBase: 0,
      strategy: "avalanche",
      today,
      baseCurrency: baseCur,
      fxRates: fx,
    });
    const interestPart =
      payoffPreview.currentMonthlyInterestBleedInBase > 0
        ? ` | card_interest_bleed_month=${formatMoney(payoffPreview.currentMonthlyInterestBleedInBase, baseCur)}${payoffPreview.hasEstimatedRates ? "(est.4%/mes)" : ""} | card_free_min_plan=${payoffPreview.cardFreeYm ? formatYmShortEs(payoffPreview.cardFreeYm) : ">10a"}`
        : "";
    const topQueueCompact = stewardship.priorityQueue
      .slice(0, scope.compactOverview ? 3 : 6)
      .map(
        (q) =>
          `${q.rank}.${q.label}=${formatMoney(q.amountInBase, baseCur)}${q.dueDate ? `(${q.dueDate})` : ""}`
      )
      .join(" | ");
    const givingPart =
      !isSaasCustomer || stewardship.givingPct > 0
        ? ` | ${isSaasCustomer ? "apartado_pct_new_income" : "giving_pct_new_income"}=${stewardship.givingPct}%`
        : "";
    const investingGatePart = isSaasCustomer
      ? ""
      : ` | investing_gate=${stewardship.investingGate.optionsRealCapitalUnlocked ? "OPTIONS_UNLOCKED" : stewardship.investingGate.etfStocksUnlocked ? "ETF_ONLY" : "LOCKED_PAPER_ONLY"}`;
    summaryLines.push(
      `FINANCE_STEWARDSHIP: stage=${stewardship.stage.stageNumber}/6 (${stewardship.stage.shortTitle}) | essential_month=${formatMoney(stewardship.monthlyEssentialExpenses, baseCur)} | oxygen_floor_15d=${formatMoney(stewardship.essentialReserveTargetInBase, baseCur)} | emergency_target=${formatMoney(stewardship.emergencyFundTargetInBase, baseCur)}${givingPart} | obligations_14d=${formatMoney(stewardship.obligations14dInBase, baseCur)} | free_margin_14d=${formatMoney(stewardship.freeCashAbove14dInBase, baseCur)} | overlimit_cards=${stewardship.hasOverLimitCards}${interestPart}${investingGatePart} | next_milestone="${stewardship.nextStageMilestone}"${topQueueCompact ? ` | payment_queue=[${topQueueCompact}]` : ""}`
    );

    if (isSaasCustomer) {
      const liquidCount = financeOverview.accounts.filter(
        (a) =>
          a.account_type === "cash" ||
          a.account_type === "checking" ||
          a.account_type === "savings"
      ).length;
      const cardCount = financeOverview.accounts.filter(
        (a) => a.account_type === "credit_card"
      ).length;
      const debtCount = financeOverview.debts.length;
      const recCount = financeOverview.recurring.length;
      if (liquidCount === 0 || cardCount === 0 || (debtCount === 0 && recCount === 0)) {
        summaryLines.push(
          `FINANCE_ONBOARDING_STATE: liquid_accounts=${liquidCount} | credit_cards=${cardCount} | debts=${debtCount} | recurring=${recCount}`
        );
      }
    }

    if (
      !isSaasCustomer &&
      (financeOverview.tradingBridge.openTradesCount > 0 ||
        financeOverview.tradingBridge.allTimeRealizedPnlUsd !== 0)
    ) {
      const tb = financeOverview.tradingBridge;
      summaryLines.push(
        `FINANCE_IBKR_BRIDGE: open_options=${tb.openTradesCount} (${formatMoney(tb.openPremiumUsd, "USD")}) | month_pnl=${formatMoney(tb.monthRealizedPnlUsd, "USD", { signed: true })} | all_time_pnl=${formatMoney(tb.allTimeRealizedPnlUsd, "USD", { signed: true })}`
      );
    }

    if (financeOverview.bestCardToday) {
      const bc = financeOverview.bestCardToday;
      summaryLines.push(
        `BEST_CARD_TODAY: ${bc.name}${bc.last4 ? ` ••••${bc.last4}` : ""} (${bc.daysOfFinancing} días de financiamiento, próximo corte ${bc.nextCutOffDate})`
      );
    }

    const cardMonthExpensesByAccountId = new Map<
      string,
      { primary: number; secondary: number }
    >();
    const accountById = new Map(financeOverview.accounts.map((a) => [a.id, a]));
    for (const tx of financeOverview.transactions) {
      if (tx.tx_type !== "expense" || !tx.account_id) continue;
      const acc = accountById.get(tx.account_id);
      if (!acc || acc.account_type !== "credit_card") continue;
      const curBucket = cardMonthExpensesByAccountId.get(acc.id) ?? {
        primary: 0,
        secondary: 0,
      };
      const txCur = tx.currency.trim().toUpperCase();
      const secCur = acc.secondary_currency?.trim().toUpperCase() ?? null;
      if (secCur && txCur === secCur && txCur !== acc.currency.trim().toUpperCase()) {
        curBucket.secondary = Math.round((curBucket.secondary + tx.amount) * 100) / 100;
      } else {
        curBucket.primary = Math.round((curBucket.primary + tx.amount) * 100) / 100;
      }
      cardMonthExpensesByAccountId.set(acc.id, curBucket);
    }

    if (financeOverview.accounts.length > 0) {
      const accLines = financeOverview.accounts
        .slice(0, scope.compactOverview ? 8 : 20)
        .map((a) => {
          const exp = cardMonthExpensesByAccountId.get(a.id);
          return formatFinanceAccountContextLine(a, baseCur, fx, {
            monthExpensesPrimary: exp?.primary ?? 0,
            monthExpensesSecondary: exp?.secondary ?? 0,
          });
        });
      summaryLines.push(`FINANCE_ACCOUNTS:\n${accLines.join("\n")}`);
    } else {
      summaryLines.push("FINANCE_ACCOUNTS: none");
    }

    if (financeOverview.upcomingObligations.length > 0) {
      const upcomingWindows = computeUpcomingObligationsWindows({
        obligations: financeOverview.upcomingObligations,
        today,
        baseCurrency: baseCur,
        fxRates: fx,
      });
      const totalsBlock = formatUpcomingTotalsBlock(upcomingWindows, baseCur, fx);
      if (totalsBlock) {
        summaryLines.push(totalsBlock);
      }

      const upLines = financeOverview.upcomingObligations
        .filter((u) => !u.isPaid && u.kind !== "card_cutoff")
        .slice(0, scope.compactOverview ? 10 : 25)
        .map((u) => formatUpcomingObligationLine(u, baseCur, fx));
      if (upLines.length > 0) {
        summaryLines.push(
          `FINANCE_UPCOMING_PAYMENTS (próximos 30 días, sin pagar; en tarjetas bimonetarias los saldos en distintas monedas SE SUMAN):\n${upLines.join("\n")}`
        );
      }
    }

    if (!scope.compactOverview) {
      summaryLines.push(formatWeeklyCloseContextBlock(financeOverview));
    }

    if (financeOverview.expensesByCategory.length > 0) {
      const catLines = financeOverview.expensesByCategory
        .slice(0, scope.compactOverview ? 6 : 12)
        .map(
          (c) =>
            `${c.name}=${formatMoney(c.totalInBase, baseCur)} (${c.sharePct}%, ${c.txCount} mov)`
        );
      summaryLines.push(`FINANCE_MONTH_EXPENSES_BY_CATEGORY: ${catLines.join(" | ")}`);
    }

    const ytdExpenseRows: ExpenseSummaryTxInput[] = (
      (financeYtdExpensesRes?.data ?? []) as Array<Record<string, unknown>>
    ).map((r) => ({
      tx_date: String(r.tx_date ?? ""),
      amount_in_base: Number(r.amount_in_base ?? 0),
      category_slug: typeof r.category_slug === "string" ? r.category_slug : null,
      merchant: typeof r.merchant === "string" ? r.merchant : null,
      description: typeof r.description === "string" ? r.description : null,
      tags: Array.isArray(r.tags)
        ? r.tags.filter((t): t is string => typeof t === "string")
        : null,
    }));
    const feesAndSpending = buildFeesAndSpendingSummary({
      ytdExpenses: ytdExpenseRows,
      currentMonth: financeOverview.month,
      categories: financeOverview.categories,
    });
    summaryLines.push(
      ...formatFeesAndSpendingContextLines({
        summary: feesAndSpending,
        baseCur,
        monthlyCashflow: financeOverview.monthlyTrend,
        compact: scope.compactOverview,
      })
    );

    if (financeOverview.incomeByCategory.length > 0) {
      const incLines = financeOverview.incomeByCategory
        .slice(0, scope.compactOverview ? 5 : 8)
        .map((c) => `${c.name}=${formatMoney(c.totalInBase, baseCur)} (${c.txCount} mov)`);
      summaryLines.push(`FINANCE_MONTH_INCOME_BY_CATEGORY: ${incLines.join(" | ")}`);
    }

    if (financeOverview.recurring.length > 0 && !scope.compactOverview) {
      const recLines = financeOverview.recurring.slice(0, 15).map((r) => {
        const inst = r.total_installments
          ? ` cuotas=${r.paid_installments}/${r.total_installments}`
          : "";
        const baseEquiv =
          r.currency !== baseCur && r.amountInBase > 0
            ? ` (≈ ${formatMoney(r.amountInBase, baseCur)})`
            : "";
        const amountLabel = r.isVariable
          ? r.last_paid_amount
            ? `variable (último ${formatMoney(r.last_paid_amount, r.currency)}${baseEquiv})`
            : r.amount
              ? `variable (est. ~${formatMoney(r.amount, r.currency)}${baseEquiv})`
              : `variable (${r.currency}, sin monto)`
          : `${formatMoney(r.amount ?? 0, r.currency)}${baseEquiv}`;
        return `- [${r.id.slice(0, 8)}|${r.kind}|${r.amount_mode}|${r.status}] ${r.name}: ${amountLabel}/${r.frequency} prox=${r.next_due_date}${r.accountLabel ? ` (${r.accountLabel})` : ""}${inst}`;
      });
      summaryLines.push(`FINANCE_RECURRING:\n${recLines.join("\n")}`);
    }

    if (financeOverview.debts.length > 0) {
      const debtLines = financeOverview.debts
        .filter((d) => d.status === "active")
        .slice(0, scope.compactOverview ? 6 : 15)
        .map((d) => {
          const baseEquiv =
            d.currency !== baseCur && d.remainingInBase > 0
              ? ` (≈ ${formatMoney(d.remainingInBase, baseCur)})`
              : "";
          const installmentPart =
            d.monthly_payment && d.monthly_payment > 0
              ? ` cuota=${formatMoney(d.monthly_payment, d.currency)}/mes`
              : "";
          return `- [${d.id.slice(0, 8)}|${d.category}] ${d.creditor} (${d.title}): pendiente=${formatMoney(d.remaining_balance, d.currency)}${baseEquiv} de ${formatMoney(d.original_amount, d.currency)}${installmentPart}${d.due_date ? ` vence=${d.due_date}` : ""}`;
        });
      if (debtLines.length > 0) {
        summaryLines.push(`FINANCE_DEBTS:\n${debtLines.join("\n")}`);
      }
    }

    if (financeOverview.receivables && financeOverview.receivables.length > 0) {
      const receivableLines = financeOverview.receivables
        .filter((r) => r.status === "pending" || r.status === "partial")
        .slice(0, scope.compactOverview ? 6 : 15)
        .map((r) => {
          const baseEquiv =
            r.currency !== baseCur && r.remainingInBase > 0
              ? ` (≈ ${formatMoney(r.remainingInBase, baseCur)})`
              : "";
          return `- [${r.id.slice(0, 8)}|${r.category}] ${r.client_name} (${r.project_title}): por_cobrar=${formatMoney(r.remaining_amount, r.currency)}${baseEquiv} de ${formatMoney(r.original_amount, r.currency)}${r.expected_date ? ` esperado=${r.expected_date}` : ""}`;
        });
      if (receivableLines.length > 0) {
        summaryLines.push(`FINANCE_RECEIVABLES:\n${receivableLines.join("\n")}`);
      }
    }

    if (financeOverview.investments.length > 0) {
      const invLines = financeOverview.investments
        .slice(0, scope.compactOverview ? 5 : 15)
        .map((i) => {
          const baseValPart =
            i.currency !== baseCur ? ` (≈ ${formatMoney(i.currentValueInBase, baseCur)})` : "";
          const baseRetPart =
            i.currency !== baseCur
              ? ` / ≈ ${formatMoney(i.totalReturnInBase, baseCur, { signed: true })}`
              : "";
          const monthPart = ` este_mes=${formatMoney(i.monthNetCashflow, i.currency, { signed: i.monthNetCashflow !== 0 })}`;
          const avgPart =
            i.activeMonthsCount > 0
              ? ` prom_mensual=${formatMoney(i.avgMonthlyNet, i.currency, { signed: i.avgMonthlyNet < 0 })}/mes(${i.activeMonthsCount}m)`
              : "";
          const expectedPart =
            typeof i.expected_monthly_yield === "number" && i.expected_monthly_yield > 0
              ? ` esperado_mes=${formatMoney(i.expected_monthly_yield, i.currency)}/mes`
              : "";
          const paybackEtaPart =
            i.estimatedPaybackMonths !== null && i.estimatedPaybackMonths > 0
              ? ` faltan=${formatMoney(i.remainingToPayback, i.currency)}(~${i.estimatedPaybackMonths}m)`
              : i.paybackPct !== null && i.paybackPct >= 100
                ? " capital_recuperado=100%"
                : "";
          const productiveDetail = i.isProductive
            ? ` ingresos=${formatMoney(i.realized_gains + i.dividends_received, i.currency)} gastos=${formatMoney(i.operating_expenses, i.currency)} flujo_acumulado=${formatMoney(i.operatingCashflowNet, i.currency, { signed: true })}${i.paybackPct !== null ? ` recuperado=${i.paybackPct}%` : ""}`
            : ` flujo_acumulado=${formatMoney(i.operatingCashflowNet, i.currency, { signed: true })}`;
          return `- [${i.id.slice(0, 8)}|${i.asset_type}] ${i.name}${i.ticker ? ` (${i.ticker})` : ""}: valor=${formatMoney(i.current_value, i.currency)}${baseValPart} invertido=${formatMoney(i.invested_capital, i.currency)}${monthPart}${avgPart}${expectedPart}${productiveDetail}${paybackEtaPart} retorno_total=${formatMoney(i.totalReturn, i.currency, { signed: true })}${baseRetPart}${i.roiPct !== null ? ` ROI=${i.roiPct >= 0 ? "+" : ""}${i.roiPct}%` : ""}`;
        });
      summaryLines.push(`FINANCE_INVESTMENTS:\n${invLines.join("\n")}`);
      const mGains = financeOverview.summary.monthInvestmentGainsInBase ?? 0;
      const mLosses = financeOverview.summary.monthInvestmentLossesInBase ?? 0;
      const mNet = financeOverview.summary.monthInvestmentNetPnlInBase ?? 0;
      const pAvg = financeOverview.summary.portfolioAvgMonthlyCashflowInBase ?? 0;
      const pExp = financeOverview.summary.portfolioExpectedMonthlyCashflowInBase ?? 0;
      const pCum = financeOverview.summary.portfolioCumulativeCashflowNetInBase ?? 0;
      summaryLines.push(
        `FINANCE_INVESTMENTS_CASHFLOW: este_mes_neto=${formatMoney(mNet, baseCur, { signed: mNet !== 0 })} (ingresos=${formatMoney(mGains, baseCur)}, gastos_o_perdidas=${formatMoney(mLosses, baseCur)}) | prom_mensual=${formatMoney(pAvg, baseCur)}/mes${pExp > 0 ? ` | esperado_mensual=${formatMoney(pExp, baseCur)}/mes` : ""} | flujo_acumulado_total=${formatMoney(pCum, baseCur, { signed: pCum !== 0 })}`
      );
    }

    if (financeOverview.transactions.length > 0 && !scope.compactOverview) {
      const recentTxLines = financeOverview.transactions.slice(0, 12).map((tx) => {
        const acc = tx.account_id ? accountLabelById.get(tx.account_id) : null;
        const cat = getFinanceCategoryLabel(tx.category_slug, financeOverview.categories);
        const label = tx.merchant || tx.description || cat;
        return `- [${tx.id.slice(0, 8)}|${tx.tx_type}] ${tx.tx_date} ${formatMoney(tx.amount, tx.currency)} · ${cat} · ${label}${acc ? ` (${acc})` : ""}`;
      });
      summaryLines.push(`FINANCE_RECENT_TX:\n${recentTxLines.join("\n")}`);
    }

    const sat = financeOverview.satOverview;
    if (
      sat &&
      (sat.enabled ||
        sat.currentMonth.totalInvoicedGtq > 0 ||
        sat.previousMonth.totalInvoicedGtq > 0 ||
        sat.recurrentePendingWithdrawalGtq > 0)
    ) {
      const cur = sat.currentMonth;
      const prev = sat.previousMonth;
      const regimeLabel = SAT_TAX_REGIME_LABELS[sat.regime] ?? sat.regime;
      const recPart = sat.recurrenteAccountName
        ? ` | ${sat.recurrenteAccountName}_por_retirar=${formatMoney(sat.recurrentePendingWithdrawalGtq, "GTQ")}`
        : "";
      const receiptPart = cur.declaration?.receipt_storage_path
        ? " | comprobante_pago=subido"
        : cur.status === "paid" || cur.status === "declared"
          ? " | comprobante_pago=sin_subir"
          : "";
      const prevPart =
        prev.status === "pending" && (sat.enabled || prev.totalInvoicedGtq > 0)
          ? ` | mes_anterior(${prev.periodMonth})=${formatMoney(prev.totalInvoicedGtq, "GTQ")} est=${formatMoney(prev.estimatedTaxGtq, "GTQ")} status=pending`
          : "";
      summaryLines.push(
        `FINANCE_SAT_TAX (${cur.periodMonth}, ${regimeLabel}, rate=${sat.taxRatePct}%): facturado_total=${formatMoney(cur.totalInvoicedGtq, "GTQ")} (desarrollos=${formatMoney(cur.invoicedDevelopmentsGtq, "GTQ")}, suscripciones=${formatMoney(cur.invoicedSubscriptionsGtq, "GTQ")}, otros=${formatMoney(cur.invoicedOtherGtq, "GTQ")}) | impuesto_estimado=${formatMoney(cur.estimatedTaxGtq, "GTQ")} | status=${cur.status}${receiptPart} | ingresos_sin_factura=${formatMoney(cur.uninvoicedIncomeGtq, "GTQ")}${recPart}${prevPart}`
      );
    }

    financeCatalog = {
      baseCurrency: baseCur,
      fxRates: fx,
      accounts: financeOverview.accounts.map((a) => ({
        id: a.id,
        name: a.name,
        accountType: a.account_type,
        institution: a.institution,
        last4: a.last4,
        currency: a.currency,
        currentBalance: a.current_balance,
        secondaryCurrency: a.secondary_currency ?? null,
        secondaryBalance: a.secondary_balance ?? 0,
        secondaryStatementBalance: a.secondary_statement_balance ?? null,
        secondaryMinimumPayment: a.secondary_minimum_payment ?? null,
        creditLimit: a.credit_limit,
        statementBalance: a.statement_balance,
        minimumPayment: a.minimum_payment,
        cutOffDay: a.cut_off_day,
        paymentDueDay: a.payment_due_day,
        nextDueDate: a.cycle?.nextDueDate ?? null,
        daysUntilDue: a.cycle?.daysUntilDue ?? null,
        isPaidThisCycle: a.cycle?.isPaidThisCycle ?? false,
        isMinimumPaidThisCycle: a.cycle?.isMinimumPaidThisCycle ?? false,
        needsFreshStatementCapture: a.cycle?.needsFreshStatementCapture ?? false,
        monthExpensesPrimary: cardMonthExpensesByAccountId.get(a.id)?.primary ?? 0,
        monthExpensesSecondary: cardMonthExpensesByAccountId.get(a.id)?.secondary ?? 0,
        reminderDaysBefore: a.reminder_days_before,
        lastStatementCapturedAt: a.last_statement_captured_at ?? null,
        isDefault: a.is_default,
      })),
      recurring: financeOverview.recurring.map((r) => ({
        id: r.id,
        kind: r.kind,
        amountMode: r.amount_mode,
        name: r.name,
        amount: r.amount,
        lastPaidAmount: r.last_paid_amount,
        currency: r.currency,
        frequency: r.frequency,
        nextDueDate: r.next_due_date,
        daysUntilDue: r.daysUntilDue,
        status: r.status,
        accountId: r.account_id,
        accountLabel: r.accountLabel,
        totalInstallments: r.total_installments,
        paidInstallments: r.paid_installments,
      })),
      investments: financeOverview.investments.map((i) => ({
        id: i.id,
        name: i.name,
        ticker: i.ticker,
        assetType: i.asset_type,
        platform: i.platform,
        currency: i.currency,
        investedCapital: i.invested_capital,
        currentValue: i.current_value,
        realizedGains: i.realized_gains,
        dividendsReceived: i.dividends_received,
        operatingExpenses: i.operating_expenses,
        operatingCashflowNet: i.operatingCashflowNet,
        paybackPct: i.paybackPct,
        roiPct: i.roiPct,
      })),
      debts: financeOverview.debts.map((d) => ({
        id: d.id,
        creditor: d.creditor,
        title: d.title,
        category: d.category,
        currency: d.currency,
        originalAmount: d.original_amount,
        remainingBalance: d.remaining_balance,
        dueDate: d.due_date,
        status: d.status,
      })),
      receivables: (financeOverview.receivables ?? []).map((r) => ({
        id: r.id,
        clientName: r.client_name,
        projectTitle: r.project_title,
        category: r.category,
        currency: r.currency,
        originalAmount: r.original_amount,
        receivedAmount: r.received_amount,
        remainingAmount: r.remaining_amount,
        expectedDate: r.expected_date,
        status: r.status,
      })),
      recentTransactions: financeOverview.transactions.slice(0, 15).map((tx) => ({
        id: tx.id,
        txType: tx.tx_type,
        amount: tx.amount,
        currency: tx.currency,
        amountInBase: tx.amount_in_base,
        txDate: tx.tx_date,
        categorySlug: tx.category_slug,
        merchant: tx.merchant,
        description: tx.description,
        accountId: tx.account_id,
        accountLabel: tx.account_id ? accountLabelById.get(tx.account_id) ?? null : null,
        createdAt: tx.created_at,
      })),
      summaryLines,
    };
  }

  const catalogs: AgentContextCatalogs = {
    today,
    trades,
    recentAnalyses,
    alerts,
    routineItems,
    books,
    calendarEvents,
    responsibilities,
    partners,
    memoryFacts,
    pushPrefs,
    finance: financeCatalog,
    coolOffActive: circuitBreaker.isCoolOffActive,
    coolOffReason: circuitBreaker.coolOffReason,
    maxRiskPerTradeUsd: riskConfig?.max_risk_per_trade_usd ?? 200,
  };

  // Derive live Progress + Morning Ritual summary from snapshot when hydrated
  const snapshotData = (snapshotRes?.data?.data ?? null) as AppData | null;
  let progressSummaryLine: string | null = null;
  let morningRitualSummaryLine: string | null = null;
  let todayTruthSlotsLine: string | null = null;

  if (snapshotData) {
    if (scope.progress) {
      const prevScore = findPreviousDayScore(snapshotData.daily_scores, today);
      const liveScore = computeDailyScore(snapshotData, today, prevScore);
      const dayNum = planDayNumber(snapshotData.profile?.plan_start_date || today, today);
      const phase = phaseForDay(dayNum);
      const downTop = liveScore.reasons_down.slice(0, 3).join("; ");
      progressSummaryLine = `PROGRESS_TODAY: score=${liveScore.score}/100 (delta=${liveScore.delta >= 0 ? `+${liveScore.delta}` : liveScore.delta}) | day=${dayNum} (${phaseLabel(phase)}) | missing=${downTop || "ninguno"}`;
    }

    if (scope.routines || scope.progress) {
      const todayRitual = (snapshotData.morning_rituals ?? []).find((m) => m.date === today);
      if (todayRitual) {
        const actions = (todayRitual.p4_actions ?? [])
          .filter((a) => a.action.trim())
          .map((a) => `${a.time || "--:--"} ${a.action} [${a.completed ? "DONE" : "TODO"}]`)
          .join("; ");
        morningRitualSummaryLine = `TODAY_MORNING_RITUAL: mode=${todayRitual.mode} | top3="${(todayRitual.p1_top3 || "").slice(0, 90)}" | declaration="${(todayRitual.p5_declaration || "").slice(0, 90)}"${actions ? ` | actions=${actions}` : ""}`;
      }
    }
  }

  if (scope.reflection) {
    const dbSlots = (truthSessionsRes.data ?? [])
      .filter((s) => s.completed)
      .map((s) => String(s.slot));
    const snapSlots = (snapshotData?.truth_sessions ?? [])
      .filter((s) => s.date === today && s.completed)
      .map((s) => s.slot);
    const mergedSlots = [...new Set([...dbSlots, ...snapSlots])];
    todayTruthSlotsLine = `TODAY_TRUTH_SESSIONS: ${mergedSlots.length > 0 ? mergedSlots.join(", ") : "none"}`;
  }

  const tradeLabelById = new Map(trades.map((t) => [t.id, `${t.symbol} ${t.strikeLabel}`]));
  const recentCheckinsLines = (checkinsRes.data ?? []).map((c) => {
    const label = tradeLabelById.get(String(c.trade_id)) ?? String(c.trade_id).slice(0, 8);
    return `- ${label} @$${Number(c.current_option_price).toFixed(2)} (${Number(c.unrealized_pnl_pct) >= 0 ? "+" : ""}${Number(c.unrealized_pnl_pct).toFixed(1)}%) -> ${c.deterministic_action} (${String(c.created_at).slice(0, 16)})`;
  });

  const hydratedExerciseLogs: ExerciseLog[] = (exerciseRes.data ?? []).map((e, i) => ({
    id: String(e.id ?? `ex-${i}`),
    date: String(e.date),
    minutes: Number(e.minutes ?? 0),
    circuit_done: Boolean(e.circuit_done),
    walk_only: Boolean(e.walk_only),
    rpe: Number(e.rpe ?? 0),
    notes: String(e.notes ?? ""),
    discipline:
      e.discipline === "calisthenics" ||
      e.discipline === "mtb" ||
      e.discipline === "mobility" ||
      e.discipline === "walk" ||
      e.discipline === "other"
        ? e.discipline
        : undefined,
    session_title: e.session_title ? String(e.session_title) : "",
    routine_id: e.routine_id ? String(e.routine_id) : null,
    details: (e.details as ExerciseLog["details"]) ?? null,
  }));

  const hydratedBodyMetrics: BodyMetricEntry[] = bodyMetricsRes.data?.length
    ? bodyMetricsRes.data.map((m, i) => ({
        id: String(m.id ?? `bm-${i}`),
        date: String(m.date),
        weight_kg: Number(m.weight_kg),
        body_fat_pct: m.body_fat_pct != null ? Number(m.body_fat_pct) : null,
        waist_cm: m.waist_cm != null ? Number(m.waist_cm) : null,
        notes: String(m.notes ?? ""),
      }))
    : (snapshotData?.body_metrics ?? []);

  const hydratedRaceGoals: FitnessRaceGoal[] = raceGoalsRes.data?.length
    ? raceGoalsRes.data.map((g, i) => ({
        id: String(g.id ?? `rg-${i}`),
        title: String(g.title),
        race_date: String(g.race_date),
        target_distance_km: Number(g.target_distance_km ?? 0),
        target_elevation_m: Number(g.target_elevation_m ?? 0),
        location: String(g.location ?? ""),
        notes: String(g.notes ?? ""),
        calendar_event_id: g.calendar_event_id ? String(g.calendar_event_id) : null,
        status:
          g.status === "completed" || g.status === "cancelled" ? g.status : "active",
        created_at: String(g.created_at ?? params.nowIso),
        updated_at: String(g.updated_at ?? params.nowIso),
      }))
    : (snapshotData?.fitness_race_goals ?? []);

  const recentExerciseLines = hydratedExerciseLogs.map(formatExerciseContextLine);
  const fitnessCoachSnapshot = scope.activity
    ? buildFitnessCoachSnapshot({
        logs: hydratedExerciseLogs,
        bodyMetrics: hydratedBodyMetrics,
        raceGoals: hydratedRaceGoals,
        profile: snapshotData?.fitness_profile ?? null,
        todayIso: today,
      })
    : null;

  const recentWorkLines = (workSessRes.data ?? []).map(
    (w) =>
      `- ${w.date}: ${w.minutes}m · "${w.deliverable}"${w.notes ? ` (${w.notes})` : ""}`
  );

  const weeklyGoalLine = workWeeklyRes.data
    ? `${workWeeklyRes.data.deliverable_text} (${workWeeklyRes.data.done ? "COMPLETADA" : "EN PROGRESO"})`
    : null;

  const recentJournalLines = (journalRes.data ?? []).map((j) => {
    const mananaText = String(j.manana_hare ?? "").trim();
    const mananaSnippet = mananaText
      ? ` · manana_hare="${mananaText.slice(0, 80)}"`
      : "";
    return `- ${j.date}: gracias=${Boolean(j.gracias)}, verdad=${Boolean(j.verdad)}, manana_hare=${Boolean(j.manana_hare)}${mananaSnippet}`;
  });

  const responsibilitiesLines = scope.responsibilities
    ? formatResponsibilitiesContextLines(
        responsibilitiesRaw,
        today,
        scope.compactOverview
      )
    : [];

  const recentPanicLines = (panicRes.data ?? []).map(
    (p) =>
      `- ${String(p.started_at).slice(0, 16)}: intensidad ${p.intensity_before}${p.intensity_after ? `->${p.intensity_after}` : ""}/10${p.trigger ? ` · detonante: ${p.trigger}` : ""}`
  );

  const bookTitleById = new Map(books.map((b) => [b.id, b.title]));
  const recentBookNotesLines = (bookNotesRes.data ?? []).map((n) => {
    const title = bookTitleById.get(String(n.book_id)) ?? "Libro";
    return `- ${title}: "${String(n.content ?? "").slice(0, 90)}"`;
  });

  const activeBookTitles = books.map((b) =>
    b.author ? `[${b.id.slice(0, 8)}] ${b.title} (${b.author})` : `[${b.id.slice(0, 8)}] ${b.title}`
  );

  const sermonIdeaLines = (sermonIdeasRes.data ?? []).map(
    (s) =>
      `- [${String(s.id).slice(0, 8)}|${s.status}] ${s.title}${s.book_key ? ` (${s.book_key} ${s.chapter})` : ""}`
  );

  const scriptureLines = (scriptureRes.data ?? []).map(
    (s) =>
      `- ${s.date}: ${s.passage_key || "Estudio"} (${s.done ? "leído" : "pendiente"})${s.highlight_phrase ? ` · "${String(s.highlight_phrase).slice(0, 60)}"` : ""}`
  );

  const dynamicContextLines = buildBosqueDynamicContextLines({
    catalogs,
    nowIso: params.nowIso,
    clientTimezoneOffsetMin: params.clientTimezoneOffsetMin,
    scope,
    aiSpendSummaryLine: spendSummary?.promptLine ?? null,
    tradingExposureLine,
    progressSummaryLine,
    morningRitualSummaryLine,
    todayTruthSlotsLine,
    recentCheckinsLines,
    recentExerciseLines,
    fitnessCoachSnapshot,
    recentWorkLines,
    weeklyGoalLine,
    recentJournalLines,
    responsibilitiesLines,
    recentPanicLines,
    recentBookNotesLines,
    activeBookTitles,
    sermonIdeaLines,
    scriptureLines,
  });

  return { catalogs, dynamicContextLines };
}
