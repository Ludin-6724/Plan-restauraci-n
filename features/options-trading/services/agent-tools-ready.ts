import type { AiRequestUsageMeta } from "@/features/ai-agent/types/envelope";
import type { TradeHealthAiAdvice, TradeHealthEvaluation } from "../types";
import { evaluateTradeHealth } from "../engine/trade-health";
import { generateTradeHealthAdvice } from "./trade-health-advisor";
import {
  createCustomTradeReminder,
  DisciplineGateError,
  getTradeByIdForUser,
  listTradeCheckins,
  listTradeExecutions,
  listUserAlerts,
  listUserTradesWithStats,
  persistTradeCheckin,
  type OptionsAlertRecord,
  type OptionsTradeCheckinRecord,
  type OptionsTradeExecutionRecord,
  type OptionsTradeRecord,
} from "./trading-repository";

export interface TradeContextBundle {
  trade: OptionsTradeRecord;
  executions: OptionsTradeExecutionRecord[];
  checkins: OptionsTradeCheckinRecord[];
  alerts: OptionsAlertRecord[];
}

/**
 * Agent-ready facade: retrieves the full structured lifecycle context for a specific trade
 * (or the latest active/planned trade matching a ticker symbol). Ready to be wired directly
 * into an AI SDK v7 `tool()` for the upcoming conversational trading agent.
 */
export async function getTradeContextBundle(params: {
  userId: string;
  tradeId?: string;
  symbol?: string;
}): Promise<TradeContextBundle | null> {
  let trade: OptionsTradeRecord | null = null;

  if (params.tradeId) {
    trade = await getTradeByIdForUser(params.userId, params.tradeId);
  } else if (params.symbol) {
    const cleanSymbol = params.symbol.trim().toUpperCase();
    const { trades } = await listUserTradesWithStats(params.userId);
    trade =
      trades.find((t) => t.symbol === cleanSymbol && t.status === "OPEN") ??
      trades.find((t) => t.symbol === cleanSymbol && t.status === "PLANNED") ??
      trades.find((t) => t.symbol === cleanSymbol) ??
      null;
  }

  if (!trade) return null;

  const [executions, checkins, allAlerts] = await Promise.all([
    listTradeExecutions(params.userId, trade.id),
    listTradeCheckins(params.userId, trade.id),
    listUserAlerts(params.userId),
  ]);

  return {
    trade,
    executions,
    checkins,
    alerts: allAlerts.filter((a) => a.trade_id === trade.id),
  };
}

/**
 * Agent-ready facade: executes deterministic profitability re-evaluation + structured
 * Spanish AI coaching on an OPEN trade and persists the check-in record.
 */
export async function runTradeProfitabilityCheckin(params: {
  userId: string;
  tradeId: string;
  currentOptionPrice: number;
  currentUnderlyingPrice?: number | null;
  currentBid?: number | null;
  currentAsk?: number | null;
  currentDelta?: number | null;
  currentTheta?: number | null;
  currentIvPct?: number | null;
  userNote?: string;
  captureStoragePath?: string;
  source?: "MANUAL" | "SCREENSHOT_OCR" | "AGENT";
  skipAiAdvice?: boolean;
}): Promise<{
  trade: OptionsTradeRecord;
  checkin: OptionsTradeCheckinRecord;
  health: TradeHealthEvaluation;
  aiAdvice: TradeHealthAiAdvice | null;
  advisorUsage?: AiRequestUsageMeta;
}> {
  const trade = await getTradeByIdForUser(params.userId, params.tradeId);
  if (!trade) {
    throw new DisciplineGateError("Trade no encontrado para tu cuenta.");
  }
  if (trade.status !== "OPEN") {
    throw new DisciplineGateError(
      "Solo puedes revisar rentabilidad en vivo sobre un trade en estado OPEN."
    );
  }

  const entryPrice = trade.entry_fill_price ?? trade.entry_limit_mid;
  const health = evaluateTradeHealth({
    symbol: trade.symbol,
    direction: trade.direction,
    horizon: trade.horizon,
    strategyType: trade.strategy_type,
    longStrike: trade.long_strike,
    shortStrike: trade.short_strike,
    entryPrice,
    contractsOpened: trade.contracts_opened,
    partialTakenAt: trade.partial_taken_at,
    partialContractsClosed: trade.partial_contracts_closed,
    partialExitPrice: trade.partial_exit_price,
    stopMovedToBreakeven: trade.stop_moved_to_breakeven,
    openedAt: trade.opened_at,
    expirationDate: trade.expiration_date,
    dteAtDecision: trade.dte_at_decision,
    underlyingPriceAtEntry: trade.underlying_price_at_entry,
    invalidationUnderlyingPrice: trade.invalidation_underlying_price,
    partialTargetPrice40: trade.partial_target_price_40,
    partialTargetPrice50: trade.partial_target_price_50,
    entryGreeks: trade.entry_greeks_json,
    currentOptionPrice: params.currentOptionPrice,
    currentUnderlyingPrice: params.currentUnderlyingPrice ?? null,
    currentDelta: params.currentDelta ?? null,
    currentTheta: params.currentTheta ?? null,
  });

  const strikeLabel = trade.short_strike
    ? `${trade.long_strike}/${trade.short_strike}${trade.direction === "BULLISH" ? "C" : "P"}`
    : `${trade.long_strike}${trade.direction === "BULLISH" ? "C" : "P"}`;

  const advisorRes = params.skipAiAdvice
    ? { advice: null, modelUsed: "", usage: undefined }
    : await generateTradeHealthAdvice({
        userId: params.userId,
        tradeSummary: {
          symbol: trade.symbol,
          strategyType: trade.strategy_type,
          direction: trade.direction,
          horizon: trade.horizon,
          strikeLabel,
          expirationDate: trade.expiration_date,
          thesisNotes: trade.thesis_notes,
          partialTaken: Boolean(trade.partial_taken_at),
          stopMovedToBreakeven: trade.stop_moved_to_breakeven,
        },
        evaluation: health,
        userNote: params.userNote,
      });

  const checkin = await persistTradeCheckin({
    userId: params.userId,
    tradeId: trade.id,
    source: params.source ?? "MANUAL",
    currentOptionPrice: params.currentOptionPrice,
    currentUnderlyingPrice: params.currentUnderlyingPrice ?? null,
    currentBid: params.currentBid ?? null,
    currentAsk: params.currentAsk ?? null,
    currentDelta: params.currentDelta ?? null,
    currentTheta: params.currentTheta ?? null,
    currentIvPct: params.currentIvPct ?? null,
    evaluation: health,
    aiAdvice: advisorRes.advice,
    aiModelUsed: advisorRes.modelUsed,
    userNote: params.userNote,
    captureStoragePath: params.captureStoragePath,
  });

  return {
    trade,
    checkin,
    health,
    aiAdvice: advisorRes.advice,
    advisorUsage: advisorRes.usage,
  };
}

/**
 * Agent-ready facade: schedules a user or agent custom reminder on a PLANNED/OPEN trade.
 */
export async function scheduleCustomReminderForTrade(params: {
  userId: string;
  tradeId: string;
  scheduledForIso: string;
  title: string;
  body?: string;
}): Promise<OptionsAlertRecord> {
  return createCustomTradeReminder(params);
}
