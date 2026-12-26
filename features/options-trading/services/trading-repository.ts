import { createHash, randomUUID } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { MIN_SETUP_SAMPLE } from "../types";
import type {
  AlertStatus,
  AlertType,
  CardonaSetupId,
  CombinedVerdict,
  ComputedContractMetrics,
  EntryGreeksSnapshot,
  ExtractedExecutionFill,
  NormalizedOptionsChain,
  QuantEvaluationResult,
  ReconciliationWarning,
  SetupGrade,
  SizingMode,
  TradeDirection,
  TradeHealthAction,
  TradeHealthAiAdvice,
  TradeHealthEvaluation,
  TradeHorizon,
  TradeStatus,
  TrafficVerdict,
  VerticalSpreadSuggestion,
} from "../types";
import type { OptionsChainWire } from "../schemas/vision-schema";
import type { ExecutionFillWire } from "../schemas/execution-vision-schema";
import { buildIbkrOrderTicket, type IbkrOrderTicketSpec } from "../engine/ibkr-ticket";
import { computePositionSizing } from "../engine/position-sizing";
import {
  buildDiscardedAuditAlert,
  buildOpenTradeAlerts,
  buildTicketFillCheckAlert,
} from "../engine/market-schedule";
import { roundTo, roundToTick } from "../engine/number-normalizer";
import { isTradeableAction } from "../engine/combined-verdict";
import { SETUP_LABELS } from "../engine/cardona-playbook";
import type { SupportedImageMediaType } from "./vision-extractor";
import {
  evaluateAndTripCircuitBreaker,
  getCircuitBreakerStatus,
  type CircuitBreakerStatus,
} from "./circuit-breaker";

export const OPTIONS_CAPTURES_BUCKET = "options-captures";

const EXT_BY_MIME: Record<SupportedImageMediaType, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

export class CircuitBreakerLockedError extends Error {
  status: CircuitBreakerStatus;
  constructor(status: CircuitBreakerStatus) {
    super(
      status.coolOffReason ||
        "Circuit Breaker activo (COOL-OFF 24h). Puedes analizar en modo estudio o descartar, pero no abrir nuevos trades."
    );
    this.name = "CircuitBreakerLockedError";
    this.status = status;
  }
}

export class DisciplineGateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DisciplineGateError";
  }
}

export interface RiskConfigRecord {
  user_id: string;
  account_equity_usd: number;
  max_risk_per_trade_usd: number;
  max_daily_loss_usd: number;
  max_weekly_loss_usd: number;
  max_losing_trades_per_day: number;
  cool_off_hours: number;
  sizing_mode: SizingMode;
  max_contracts_hard_limit: number;
  panic_lock_enabled: boolean;
  market_timezone: string;
  cool_off_until: string | null;
  cool_off_reason: string;
  rules_notes: string;
}

export interface OptionsTradeRecord {
  id: string;
  analysis_id: string;
  status: TradeStatus;
  strategy_type: "LONG_CALL" | "LONG_PUT" | "BULL_CALL_SPREAD" | "BEAR_PUT_SPREAD";
  direction: TradeDirection;
  horizon: TradeHorizon;
  symbol: string;
  expiration_date: string | null;
  dte_at_decision: number;
  long_strike: number;
  short_strike: number | null;
  entry_limit_mid: number;
  entry_fill_price: number | null;
  contracts_recommended: number;
  contracts_opened: number;
  underlying_price_at_entry: number;
  invalidation_underlying_price: number | null;
  max_risk_usd: number;
  estimated_risk_per_contract_usd: number;
  total_planned_risk_usd: number;
  partial_target_price_40: number | null;
  partial_target_price_50: number | null;
  partial_taken_at: string | null;
  partial_contracts_closed: number;
  partial_exit_price: number | null;
  stop_moved_to_breakeven: boolean;
  opened_at: string | null;
  closed_at: string | null;
  exit_price: number | null;
  realized_pnl_usd: number | null;
  close_reason: string;
  discard_reason: string;
  discard_audited_at: string | null;
  discard_eod_option_price: number | null;
  discard_money_saved_usd: number | null;
  thesis_notes: string;
  lesson_notes: string;
  emotion_score: number | null;
  verdict_at_entry: TrafficVerdict;
  created_at: string;
  image_signed_url: string | null;
  ticket_snapshot_json: IbkrOrderTicketSpec | null;
  entry_greeks_json: EntryGreeksSnapshot | null;
  planned_expires_at: string | null;
  commission_usd: number;
  execution_capture_path: string;
  execution_capture_signed_url: string | null;
  cool_off_override_warning: boolean;
  last_checkin_at: string | null;
  last_checked_option_price: number | null;
  setup_id: CardonaSetupId | null;
  setup_grade: SetupGrade | null;
  chart_analysis_id: string | null;
  chart_signal_signed_url: string | null;
  chart_context_signed_url: string | null;
}

export interface OptionsTradeExecutionRecord {
  id: string;
  trade_id: string;
  execution_kind: "ENTRY_FILL" | "PARTIAL_EXIT" | "FULL_EXIT" | "PORTFOLIO_SYNC";
  image_storage_path: string;
  image_signed_url: string | null;
  vision_model_used: string;
  used_fallback_model: boolean;
  extraction_confidence: "high" | "medium" | "low";
  extracted_symbol: string;
  extracted_option_type: "CALL" | "PUT" | null;
  extracted_strike: number | null;
  extracted_short_strike: number | null;
  extracted_expiration_date: string | null;
  extracted_quantity: number | null;
  extracted_fill_price: number | null;
  extracted_commission_usd: number | null;
  slippage_vs_planned_usd: number | null;
  reconciliation_warnings: ReconciliationWarning[];
  confirmed_at: string | null;
  created_at: string;
}

export interface OptionsTradeCheckinRecord {
  id: string;
  trade_id: string;
  source: "MANUAL" | "SCREENSHOT_OCR" | "AGENT";
  current_option_price: number;
  current_underlying_price: number | null;
  current_bid: number | null;
  current_ask: number | null;
  current_delta: number | null;
  current_theta: number | null;
  current_iv_pct: number | null;
  remaining_dte: number;
  unrealized_pnl_usd: number;
  unrealized_pnl_pct: number;
  deterministic_action: TradeHealthAction;
  deterministic_severity: TrafficVerdict;
  metrics_json: TradeHealthEvaluation["metrics"];
  ai_recommendation_json: TradeHealthAiAdvice | null;
  ai_model_used: string;
  user_note: string;
  capture_storage_path: string;
  capture_signed_url: string | null;
  created_at: string;
}

export interface OptionsAlertRecord {
  id: string;
  trade_id: string;
  alert_type: AlertType;
  status: AlertStatus;
  scheduled_for: string;
  title: string;
  body: string;
  action_url: string;
  metadata: Record<string, unknown>;
  sent_at: string | null;
  acknowledged_at: string | null;
  created_at: string;
}

export interface SetupPerformanceStats {
  setupId: CardonaSetupId | "NONE";
  label: string;
  closedCount: number;
  winCount: number;
  lossCount: number;
  winRatePct: number;
  avgWinR: number;
  avgLossR: number;
  /** (win% x avg win R) - (loss% x avg loss R), in multiples of planned risk. */
  expectancyR: number;
  netRealizedPnlUsd: number;
  /** Fewer than 20 closed trades: the numbers are noise, not an edge. */
  insufficientSample: boolean;
}

export interface DisciplineSummaryStats {
  plannedCount: number;
  openCount: number;
  closedCount: number;
  winCount: number;
  lossCount: number;
  netRealizedPnlUsd: number;
  discardedCount: number;
  discardedAuditedCount: number;
  totalMoneySavedUsd: number;
  bySetup: SetupPerformanceStats[];
}

export { MIN_SETUP_SAMPLE };

export function computeSetupPerformance(trades: OptionsTradeRecord[]): SetupPerformanceStats[] {
  const buckets = new Map<CardonaSetupId | "NONE", OptionsTradeRecord[]>();
  for (const t of trades) {
    if (t.status !== "CLOSED") continue;
    const key = t.setup_id ?? "NONE";
    buckets.set(key, [...(buckets.get(key) ?? []), t]);
  }
  const out: SetupPerformanceStats[] = [];
  for (const [setupId, list] of buckets) {
    const rMultiples = list.map((t) => {
      const risk =
        t.total_planned_risk_usd > 0 ? t.total_planned_risk_usd : Math.max(1, t.max_risk_usd);
      return (t.realized_pnl_usd ?? 0) / risk;
    });
    const wins = rMultiples.filter((r) => r >= 0);
    const losses = rMultiples.filter((r) => r < 0);
    const winRate = list.length > 0 ? wins.length / list.length : 0;
    const avgWinR = wins.length ? wins.reduce((a, b) => a + b, 0) / wins.length : 0;
    const avgLossR = losses.length
      ? Math.abs(losses.reduce((a, b) => a + b, 0) / losses.length)
      : 0;
    out.push({
      setupId,
      label: setupId === "NONE" ? "Sin setup (antes del método)" : SETUP_LABELS[setupId],
      closedCount: list.length,
      winCount: wins.length,
      lossCount: losses.length,
      winRatePct: roundTo(winRate * 100, 1),
      avgWinR: roundTo(avgWinR, 2),
      avgLossR: roundTo(avgLossR, 2),
      expectancyR: roundTo(winRate * avgWinR - (1 - winRate) * avgLossR, 2),
      netRealizedPnlUsd: roundTo(
        list.reduce((acc, t) => acc + (t.realized_pnl_usd ?? 0), 0),
        2
      ),
      insufficientSample: list.length < MIN_SETUP_SAMPLE,
    });
  }
  return out.sort((a, b) => b.closedCount - a.closedCount);
}

export async function uploadOptionChainCapture(params: {
  userId: string;
  analysisId: string;
  imageBuffer: Buffer;
  mediaType: SupportedImageMediaType;
}): Promise<{ storagePath: string; sha256: string }> {
  const admin = createAdminClient();
  const ext = EXT_BY_MIME[params.mediaType];
  const storagePath = `${params.userId}/${params.analysisId}.${ext}`;
  const sha256 = createHash("sha256").update(params.imageBuffer).digest("hex");

  const { error } = await admin.storage
    .from(OPTIONS_CAPTURES_BUCKET)
    .upload(storagePath, params.imageBuffer, {
      contentType: params.mediaType,
      upsert: true,
    });

  if (error) {
    console.warn("[options-trading] screenshot upload failed:", error.message);
    return { storagePath: "", sha256 };
  }

  return { storagePath, sha256 };
}

export async function uploadTradeArtifactCapture(params: {
  userId: string;
  tradeId: string;
  folder: "fills" | "checkins";
  imageBuffer: Buffer;
  mediaType: SupportedImageMediaType;
}): Promise<{ storagePath: string; sha256: string }> {
  const admin = createAdminClient();
  const ext = EXT_BY_MIME[params.mediaType];
  const captureId = randomUUID();
  const storagePath = `${params.userId}/${params.folder}/${params.tradeId}_${captureId}.${ext}`;
  const sha256 = createHash("sha256").update(params.imageBuffer).digest("hex");

  const { error } = await admin.storage
    .from(OPTIONS_CAPTURES_BUCKET)
    .upload(storagePath, params.imageBuffer, {
      contentType: params.mediaType,
      upsert: true,
    });

  if (error) {
    console.warn(`[options-trading] ${params.folder} screenshot upload failed:`, error.message);
    return { storagePath: "", sha256 };
  }

  return { storagePath, sha256 };
}

export async function createCaptureSignedUrl(storagePath: string): Promise<string | null> {
  if (!storagePath) return null;
  const admin = createAdminClient();
  const { data, error } = await admin.storage
    .from(OPTIONS_CAPTURES_BUCKET)
    .createSignedUrl(storagePath, 60 * 60);
  if (error || !data?.signedUrl) return null;
  return data.signedUrl;
}

export async function persistChainAnalysis(params: {
  analysisId?: string;
  userId: string;
  direction: TradeDirection;
  horizon: TradeHorizon;
  imageStoragePath: string;
  imageSha256: string;
  visionModelUsed: string;
  usedFallbackModel: boolean;
  chain: NormalizedOptionsChain;
  rawWire: OptionsChainWire;
  evaluation: QuantEvaluationResult;
  chartAnalysisId?: string | null;
  combinedVerdict?: CombinedVerdict | null;
}): Promise<{ analysisId: string }> {
  const admin = createAdminClient();
  const analysisId = params.analysisId ?? randomUUID();

  const { error: analysisErr } = await admin.from("options_chain_analyses").insert({
    id: analysisId,
    ...(params.chartAnalysisId
      ? {
          chart_analysis_id: params.chartAnalysisId,
          combined_verdict: params.combinedVerdict ?? null,
        }
      : {}),
    user_id: params.userId,
    direction: params.direction,
    horizon: params.horizon,
    image_storage_path: params.imageStoragePath,
    image_sha256: params.imageSha256,
    vision_model_used: params.visionModelUsed,
    used_fallback_model: params.usedFallbackModel,
    extraction_confidence: params.chain.extractionConfidence,
    extraction_warnings: [
      ...params.chain.ocrNotes,
      ...params.chain.normalizationWarnings,
    ],
    raw_extracted_json: params.rawWire,
    symbol: params.chain.symbol,
    underlying_price: params.chain.underlyingPrice,
    vwap: params.chain.vwap,
    expiration_label: params.chain.expirationLabel,
    expiration_date: params.chain.expirationDate,
    dte_days: params.chain.dteDays,
    iv_general_pct: params.chain.ivGeneralPct,
    iv_series_pct: params.chain.ivSeriesPct,
    iv_rank_52w: params.chain.ivRank52w,
    iv_percentile_52w: params.chain.ivPercentile52w,
    verdict: params.evaluation.verdict,
    verdict_reasons: params.evaluation.reasons,
    execution_warnings: params.evaluation.executionWarnings,
    recommended_strategy: params.evaluation.recommendedStrategy,
    optimal_contract_json: params.evaluation.optimalContract,
    vertical_spread_json: params.evaluation.verticalSpread,
    engine_version: params.evaluation.engineVersion,
  });

  if (analysisErr) {
    throw new Error(`Error guardando análisis en Supabase: ${analysisErr.message}`);
  }

  const optimal = params.evaluation.optimalContract;
  const spread = params.evaluation.verticalSpread;

  const contractRows = [...params.evaluation.allCalls, ...params.evaluation.allPuts].map((c) => {
    const isOptimal =
      optimal !== null &&
      c.optionType === optimal.optionType &&
      c.strike === optimal.strike;

    let spreadRole: "LONG_LEG" | "SHORT_LEG" | null = null;
    if (spread) {
      if (c.optionType === spread.longLeg.optionType && c.strike === spread.longLeg.strike) {
        spreadRole = "LONG_LEG";
      } else if (
        c.optionType === spread.shortLeg.optionType &&
        c.strike === spread.shortLeg.strike
      ) {
        spreadRole = "SHORT_LEG";
      }
    }

    return {
      analysis_id: analysisId,
      user_id: params.userId,
      option_type: c.optionType,
      strike: c.strike,
      bid: c.bid,
      ask: c.ask,
      last_price: c.last,
      delta: c.delta,
      theta: c.theta,
      gamma: c.gamma,
      vega: c.vega,
      mid_price: c.midPrice,
      spread_abs: c.spreadAbs,
      spread_pct: c.spreadPct,
      theta_delta_ratio_raw: c.thetaDeltaRatioRaw,
      theta_delta_norm_100: c.thetaDeltaNorm100,
      daily_theta_burn_pct: c.dailyThetaBurnPct,
      breakeven_price: c.breakevenPrice,
      breakeven_move_pct: c.breakevenMovePct,
      is_optimal: isOptimal,
      spread_role: spreadRole,
    };
  });

  if (contractRows.length > 0) {
    const { error: contractsErr } = await admin
      .from("options_chain_contracts")
      .insert(contractRows);
    if (contractsErr) {
      throw new Error(`Error guardando contratos extraídos: ${contractsErr.message}`);
    }
  }

  return { analysisId };
}

function mapRiskConfig(row: Record<string, unknown>): RiskConfigRecord {
  return {
    user_id: String(row.user_id),
    account_equity_usd: Number(row.account_equity_usd),
    max_risk_per_trade_usd: Number(row.max_risk_per_trade_usd),
    max_daily_loss_usd: Number(row.max_daily_loss_usd),
    max_weekly_loss_usd: Number(row.max_weekly_loss_usd),
    max_losing_trades_per_day: Number(row.max_losing_trades_per_day),
    cool_off_hours: Number(row.cool_off_hours),
    sizing_mode: (row.sizing_mode as SizingMode) || "stop_estimated",
    max_contracts_hard_limit: Number(row.max_contracts_hard_limit),
    panic_lock_enabled: Boolean(row.panic_lock_enabled),
    market_timezone: String(row.market_timezone || "America/New_York"),
    cool_off_until: row.cool_off_until ? String(row.cool_off_until) : null,
    cool_off_reason: String(row.cool_off_reason ?? ""),
    rules_notes: String(row.rules_notes ?? ""),
  };
}

export async function getOrInitRiskConfig(userId: string): Promise<RiskConfigRecord> {
  const admin = createAdminClient();
  const { data: existing } = await admin
    .from("options_risk_config")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();

  if (existing) {
    return mapRiskConfig(existing as Record<string, unknown>);
  }

  const { data: legacy } = await admin
    .from("trading_rules")
    .select("max_daily_loss, max_weekly_loss, rules_text")
    .eq("user_id", userId)
    .maybeSingle();

  const dailyLoss = Number(legacy?.max_daily_loss || 0) > 0 ? Number(legacy?.max_daily_loss) : 400;
  const weeklyLoss =
    Number(legacy?.max_weekly_loss || 0) > 0 ? Number(legacy?.max_weekly_loss) : 1000;
  const maxRiskPerTrade = Math.max(50, Math.round(dailyLoss / 2));

  const { data: created, error } = await admin
    .from("options_risk_config")
    .upsert(
      {
        user_id: userId,
        account_equity_usd: 10000,
        max_risk_per_trade_usd: maxRiskPerTrade,
        max_daily_loss_usd: dailyLoss,
        max_weekly_loss_usd: weeklyLoss,
        max_losing_trades_per_day: 2,
        cool_off_hours: 24,
        sizing_mode: "stop_estimated",
        max_contracts_hard_limit: 10,
        panic_lock_enabled: false,
        market_timezone: "America/New_York",
        rules_notes: legacy?.rules_text ?? "",
      },
      { onConflict: "user_id" }
    )
    .select("*")
    .single();

  if (error || !created) {
    throw new Error(`No se pudo inicializar configuración de riesgo: ${error?.message ?? "error"}`);
  }

  return mapRiskConfig(created as Record<string, unknown>);
}

export async function updateRiskConfig(
  userId: string,
  patch: Partial<
    Pick<
      RiskConfigRecord,
      | "account_equity_usd"
      | "max_risk_per_trade_usd"
      | "max_daily_loss_usd"
      | "max_weekly_loss_usd"
      | "max_losing_trades_per_day"
      | "cool_off_hours"
      | "sizing_mode"
      | "max_contracts_hard_limit"
      | "panic_lock_enabled"
      | "rules_notes"
    >
  >
): Promise<RiskConfigRecord> {
  const current = await getOrInitRiskConfig(userId);
  const admin = createAdminClient();

  // Never allow client updates to clear cool_off_until / cool_off_reason
  const { data, error } = await admin
    .from("options_risk_config")
    .update({
      account_equity_usd: patch.account_equity_usd ?? current.account_equity_usd,
      max_risk_per_trade_usd: patch.max_risk_per_trade_usd ?? current.max_risk_per_trade_usd,
      max_daily_loss_usd: patch.max_daily_loss_usd ?? current.max_daily_loss_usd,
      max_weekly_loss_usd: patch.max_weekly_loss_usd ?? current.max_weekly_loss_usd,
      max_losing_trades_per_day:
        patch.max_losing_trades_per_day ?? current.max_losing_trades_per_day,
      cool_off_hours: patch.cool_off_hours ?? current.cool_off_hours,
      sizing_mode: patch.sizing_mode ?? current.sizing_mode,
      max_contracts_hard_limit:
        patch.max_contracts_hard_limit ?? current.max_contracts_hard_limit,
      panic_lock_enabled: patch.panic_lock_enabled ?? current.panic_lock_enabled,
      rules_notes: patch.rules_notes ?? current.rules_notes,
    })
    .eq("user_id", userId)
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(`No se pudo actualizar configuración de riesgo: ${error?.message ?? "error"}`);
  }

  return mapRiskConfig(data as Record<string, unknown>);
}

function mapTradeRow(
  row: Record<string, unknown>,
  signedUrl: string | null,
  executionSignedUrl: string | null = null,
  chartSignalSignedUrl: string | null = null,
  chartContextSignedUrl: string | null = null
): OptionsTradeRecord {
  return {
    id: String(row.id),
    analysis_id: String(row.analysis_id),
    status: row.status as TradeStatus,
    strategy_type: row.strategy_type as OptionsTradeRecord["strategy_type"],
    direction: row.direction as TradeDirection,
    horizon: row.horizon as TradeHorizon,
    symbol: String(row.symbol),
    expiration_date: row.expiration_date ? String(row.expiration_date) : null,
    dte_at_decision: Number(row.dte_at_decision),
    long_strike: Number(row.long_strike),
    short_strike: row.short_strike !== null ? Number(row.short_strike) : null,
    entry_limit_mid: Number(row.entry_limit_mid),
    entry_fill_price: row.entry_fill_price !== null ? Number(row.entry_fill_price) : null,
    contracts_recommended: Number(row.contracts_recommended),
    contracts_opened: Number(row.contracts_opened),
    underlying_price_at_entry: Number(row.underlying_price_at_entry),
    invalidation_underlying_price:
      row.invalidation_underlying_price !== null
        ? Number(row.invalidation_underlying_price)
        : null,
    max_risk_usd: Number(row.max_risk_usd),
    estimated_risk_per_contract_usd: Number(row.estimated_risk_per_contract_usd),
    total_planned_risk_usd: Number(row.total_planned_risk_usd),
    partial_target_price_40:
      row.partial_target_price_40 !== null ? Number(row.partial_target_price_40) : null,
    partial_target_price_50:
      row.partial_target_price_50 !== null ? Number(row.partial_target_price_50) : null,
    partial_taken_at: row.partial_taken_at ? String(row.partial_taken_at) : null,
    partial_contracts_closed: Number(row.partial_contracts_closed ?? 0),
    partial_exit_price: row.partial_exit_price !== null ? Number(row.partial_exit_price) : null,
    stop_moved_to_breakeven: Boolean(row.stop_moved_to_breakeven),
    opened_at: row.opened_at ? String(row.opened_at) : null,
    closed_at: row.closed_at ? String(row.closed_at) : null,
    exit_price: row.exit_price !== null ? Number(row.exit_price) : null,
    realized_pnl_usd: row.realized_pnl_usd !== null ? Number(row.realized_pnl_usd) : null,
    close_reason: String(row.close_reason ?? ""),
    discard_reason: String(row.discard_reason ?? ""),
    discard_audited_at: row.discard_audited_at ? String(row.discard_audited_at) : null,
    discard_eod_option_price:
      row.discard_eod_option_price !== null ? Number(row.discard_eod_option_price) : null,
    discard_money_saved_usd:
      row.discard_money_saved_usd !== null ? Number(row.discard_money_saved_usd) : null,
    thesis_notes: String(row.thesis_notes ?? ""),
    lesson_notes: String(row.lesson_notes ?? ""),
    emotion_score: row.emotion_score !== null ? Number(row.emotion_score) : null,
    verdict_at_entry: row.verdict_at_entry as TrafficVerdict,
    created_at: String(row.created_at),
    image_signed_url: signedUrl,
    ticket_snapshot_json: (row.ticket_snapshot_json as IbkrOrderTicketSpec | null) ?? null,
    entry_greeks_json: (row.entry_greeks_json as EntryGreeksSnapshot | null) ?? null,
    planned_expires_at: row.planned_expires_at ? String(row.planned_expires_at) : null,
    commission_usd: Number(row.commission_usd ?? 0),
    execution_capture_path: String(row.execution_capture_path ?? ""),
    execution_capture_signed_url: executionSignedUrl,
    cool_off_override_warning: Boolean(row.cool_off_override_warning),
    last_checkin_at: row.last_checkin_at ? String(row.last_checkin_at) : null,
    last_checked_option_price:
      row.last_checked_option_price !== null && row.last_checked_option_price !== undefined
        ? Number(row.last_checked_option_price)
        : null,
    setup_id: (row.setup_id as CardonaSetupId | null | undefined) ?? null,
    setup_grade: (row.setup_grade as SetupGrade | null | undefined) ?? null,
    chart_analysis_id: row.chart_analysis_id ? String(row.chart_analysis_id) : null,
    chart_signal_signed_url: chartSignalSignedUrl,
    chart_context_signed_url: chartContextSignedUrl,
  };
}

function findChartImagePath(
  chart: { images?: Array<{ slot?: string; storage_path?: string }> } | null | undefined,
  slot: "SIGNAL" | "CONTEXT"
): string {
  const list = Array.isArray(chart?.images) ? chart.images : [];
  return list.find((img) => img?.slot === slot)?.storage_path ?? "";
}

export async function listUserTradesWithStats(userId: string): Promise<{
  trades: OptionsTradeRecord[];
  stats: DisciplineSummaryStats;
}> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("options_trades")
    .select(
      `
      *,
      analysis:options_chain_analyses(image_storage_path),
      chart:options_chart_analyses(images)
    `
    )
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    throw new Error(`Error cargando bitácora de opciones: ${error.message}`);
  }

  const rows = (data ?? []) as Array<
    Record<string, unknown> & {
      analysis?: { image_storage_path?: string } | null;
      chart?: { images?: Array<{ slot?: string; storage_path?: string }> } | null;
    }
  >;

  // Generate signed URLs in parallel only for rows that actually have stored captures
  const [signedUrls, executionSignedUrls, chartSignalUrls, chartContextUrls] = await Promise.all([
    Promise.all(rows.map((r) => createCaptureSignedUrl(r.analysis?.image_storage_path ?? ""))),
    Promise.all(rows.map((r) => createCaptureSignedUrl(String(r.execution_capture_path ?? "")))),
    Promise.all(rows.map((r) => createCaptureSignedUrl(findChartImagePath(r.chart, "SIGNAL")))),
    Promise.all(rows.map((r) => createCaptureSignedUrl(findChartImagePath(r.chart, "CONTEXT")))),
  ]);

  const trades = rows.map((r, i) =>
    mapTradeRow(
      r,
      signedUrls[i],
      executionSignedUrls[i],
      chartSignalUrls[i],
      chartContextUrls[i]
    )
  );

  const stats: DisciplineSummaryStats = {
    plannedCount: 0,
    openCount: 0,
    closedCount: 0,
    winCount: 0,
    lossCount: 0,
    netRealizedPnlUsd: 0,
    discardedCount: 0,
    discardedAuditedCount: 0,
    totalMoneySavedUsd: 0,
    bySetup: [],
  };

  for (const t of trades) {
    if (t.status === "PLANNED") {
      stats.plannedCount += 1;
    } else if (t.status === "OPEN") {
      stats.openCount += 1;
    } else if (t.status === "CLOSED") {
      stats.closedCount += 1;
      const pnl = t.realized_pnl_usd ?? 0;
      stats.netRealizedPnlUsd += pnl;
      if (pnl >= 0) stats.winCount += 1;
      else stats.lossCount += 1;
    } else if (t.status === "DISCARDED") {
      stats.discardedCount += 1;
      if (t.discard_audited_at) {
        stats.discardedAuditedCount += 1;
        stats.totalMoneySavedUsd += t.discard_money_saved_usd ?? 0;
      }
    }
  }

  stats.netRealizedPnlUsd = roundTo(stats.netRealizedPnlUsd, 2);
  stats.totalMoneySavedUsd = roundTo(stats.totalMoneySavedUsd, 2);
  stats.bySetup = computeSetupPerformance(trades);

  return { trades, stats };
}

export async function getTradeByIdForUser(
  userId: string,
  tradeId: string
): Promise<OptionsTradeRecord | null> {
  const admin = createAdminClient();
  const { data } = await admin
    .from("options_trades")
    .select("*, analysis:options_chain_analyses(image_storage_path)")
    .eq("id", tradeId)
    .eq("user_id", userId)
    .maybeSingle();

  if (!data) return null;
  const row = data as Record<string, unknown> & {
    analysis?: { image_storage_path?: string } | null;
  };
  const [signedUrl, executionSignedUrl] = await Promise.all([
    createCaptureSignedUrl(row.analysis?.image_storage_path ?? ""),
    createCaptureSignedUrl(String(row.execution_capture_path ?? "")),
  ]);
  return mapTradeRow(row, signedUrl, executionSignedUrl);
}

function buildEntryGreeksSnapshot(params: {
  chooseSpread: boolean;
  optimal: ComputedContractMetrics | null;
  spread: VerticalSpreadSuggestion | null;
  ivSeriesPct: number | null;
  ivPercentile52w: number | null;
}): EntryGreeksSnapshot | null {
  if (params.chooseSpread && params.spread) {
    return {
      delta: params.spread.netDelta,
      theta: params.spread.netTheta,
      gamma: params.spread.netGamma,
      vega: params.spread.netVega,
      ivSeriesPct: params.ivSeriesPct,
      ivPercentile52w: params.ivPercentile52w,
      breakevenPrice: params.spread.breakevenPrice,
      midPrice: params.spread.netDebitPerShare,
      spreadAbs: params.spread.combinedSpreadAbs,
    };
  }
  if (params.optimal) {
    return {
      delta: params.optimal.delta,
      theta: params.optimal.theta,
      gamma: params.optimal.gamma,
      vega: params.optimal.vega,
      ivSeriesPct: params.ivSeriesPct,
      ivPercentile52w: params.ivPercentile52w,
      breakevenPrice: params.optimal.breakevenPrice,
      midPrice: params.optimal.limitOrderPrice,
      spreadAbs: params.optimal.spreadAbs,
    };
  }
  return null;
}

export async function createOptionsTrade(params: {
  userId: string;
  analysisId: string;
  action: "PLAN" | "OPEN" | "DISCARDED";
  useVerticalSpread?: boolean;
  invalidationUnderlyingPrice?: number;
  contractsOpened?: number;
  entryFillPrice?: number;
  thesisNotes?: string;
  discardReason?: string;
  emotionScore?: number | null;
  createFillReminder?: boolean;
  plannedExpiresAt?: string;
  customReminderAt?: string;
}): Promise<{
  trade: OptionsTradeRecord;
  alertsCreated: number;
  circuitBreaker: CircuitBreakerStatus;
}> {
  const admin = createAdminClient();
  const [config, analysisRes] = await Promise.all([
    getOrInitRiskConfig(params.userId),
    admin
      .from("options_chain_analyses")
      .select("*")
      .eq("id", params.analysisId)
      .eq("user_id", params.userId)
      .maybeSingle(),
  ]);

  const analysis = analysisRes.data;
  if (!analysis) {
    throw new DisciplineGateError("Análisis no encontrado para tu cuenta.");
  }

  const circuitBreaker = await getCircuitBreakerStatus(params.userId, { config });

  // Server-enforced Circuit Breaker check strictly for immediate OPEN trades (PLAN & DISCARDED always allowed)
  if (params.action === "OPEN" && circuitBreaker.isCoolOffActive) {
    throw new CircuitBreakerLockedError(circuitBreaker);
  }

  const direction = analysis.direction as TradeDirection;
  const horizon = analysis.horizon as TradeHorizon;
  const verdict = analysis.verdict as TrafficVerdict;
  const underlyingPrice = Number(analysis.underlying_price);
  const optimal = analysis.optimal_contract_json as ComputedContractMetrics | null;
  const spread = analysis.vertical_spread_json as VerticalSpreadSuggestion | null;

  const chooseSpread = Boolean(params.useVerticalSpread && spread);
  if (!chooseSpread && !optimal) {
    throw new DisciplineGateError("Este análisis no tiene un contrato cotizable válido.");
  }

  // Cardona chart gate: new tickets/trades require an aligned chart signal (server-enforced).
  const combined = (analysis.combined_verdict as CombinedVerdict | null | undefined) ?? null;
  if (params.action !== "DISCARDED") {
    if (!combined) {
      throw new DisciplineGateError(
        "Primero analiza el gráfico (hora + diario) y luego la cadena. Sin señal del método no se guardan tickets ni se abren trades."
      );
    }
    if (!isTradeableAction(combined.action)) {
      throw new DisciplineGateError(
        `${combined.headline} ${combined.reasons[0] ?? ""}`.trim() +
          " Puedes guardarlo como DESCARTADO para tu bitácora."
      );
    }
    if (combined.requireSpread && !chooseSpread) {
      throw new DisciplineGateError(
        "Esta señal exige spread vertical (cadena en ÁMBAR, setup B o la opción simple no cabe en tu riesgo)."
      );
    }
  }
  const effectiveMaxRisk =
    combined && isTradeableAction(combined.action)
      ? roundTo(config.max_risk_per_trade_usd * combined.riskMultiplier, 2)
      : config.max_risk_per_trade_usd;
  const setupColumns = combined
    ? {
        setup_id: combined.setupId,
        setup_grade: combined.setupGrade,
        chart_analysis_id: analysis.chart_analysis_id ?? null,
      }
    : {};

  const strategyType: OptionsTradeRecord["strategy_type"] = chooseSpread
    ? spread!.strategyType
    : direction === "BULLISH"
      ? "LONG_CALL"
      : "LONG_PUT";

  const longStrike = chooseSpread ? spread!.longLeg.strike : optimal!.strike;
  const shortStrike = chooseSpread ? spread!.shortLeg.strike : null;
  const entryLimitMid = chooseSpread ? spread!.netDebitPerShare : optimal!.limitOrderPrice;
  const netDelta = chooseSpread ? spread!.netDelta : optimal!.delta;
  const netGamma = chooseSpread ? (spread!.netGamma ?? 0) : (optimal!.gamma ?? 0);
  const slippageBuf = chooseSpread ? spread!.combinedSpreadAbs : optimal!.spreadAbs;
  const strikeLabel = shortStrike
    ? `${longStrike}/${shortStrike}${direction === "BULLISH" ? "C" : "P"}`
    : `${longStrike}${direction === "BULLISH" ? "C" : "P"}`;

  const entryGreeks = buildEntryGreeksSnapshot({
    chooseSpread,
    optimal,
    spread,
    ivSeriesPct:
      analysis.iv_series_pct !== null ? Number(analysis.iv_series_pct) : null,
    ivPercentile52w:
      analysis.iv_percentile_52w !== null ? Number(analysis.iv_percentile_52w) : null,
  });

  const ticketSnapshot = buildIbkrOrderTicket({
    chain: {
      brokerLayout: "UNKNOWN",
      symbol: String(analysis.symbol),
      underlyingPrice,
      vwap: analysis.vwap !== null ? Number(analysis.vwap) : null,
      expirationLabel: String(analysis.expiration_label ?? ""),
      expirationDate: analysis.expiration_date ? String(analysis.expiration_date) : null,
      dteDays: Number(analysis.dte_days),
      ivGeneralPct: analysis.iv_general_pct !== null ? Number(analysis.iv_general_pct) : null,
      ivSeriesPct: analysis.iv_series_pct !== null ? Number(analysis.iv_series_pct) : null,
      ivRank52w: analysis.iv_rank_52w !== null ? Number(analysis.iv_rank_52w) : null,
      ivPercentile52w:
        analysis.iv_percentile_52w !== null ? Number(analysis.iv_percentile_52w) : null,
      isDelayedData: null,
      extractionConfidence: "high",
      ocrNotes: [],
      normalizationWarnings: [],
      rows: [],
    },
    evaluation: {
      engineVersion: String(analysis.engine_version ?? "1.1.0"),
      direction,
      horizon,
      verdict,
      recommendedStrategy: analysis.recommended_strategy,
      reasons: [],
      executionWarnings: [],
      vwapDistancePct: null,
      expected1dMovePct: null,
      optimalContract: optimal,
      verticalSpread: spread,
      verticalSpreadUnavailableReason: null,
      allCalls: [],
      allPuts: [],
    },
    selectedMode: chooseSpread ? "SPREAD" : "SINGLE",
    invalidationPrice:
      params.invalidationUnderlyingPrice && params.invalidationUnderlyingPrice > 0
        ? params.invalidationUnderlyingPrice
        : null,
    maxRiskUsd: effectiveMaxRisk,
    sizingMode: config.sizing_mode,
    maxContractsHardLimit: config.max_contracts_hard_limit,
  });

  const now = new Date();
  const tradeId = randomUUID();

  if (params.action === "PLAN") {
    if (verdict === "RED" && !chooseSpread) {
      throw new DisciplineGateError(
        "El semáforo está en ROJO (BLOQUEADO). No puedes guardar un ticket ejecutable de compra simple; usa Vertical Spread o analiza un vencimiento más largo."
      );
    }

    const inv =
      params.invalidationUnderlyingPrice && params.invalidationUnderlyingPrice > 0
        ? params.invalidationUnderlyingPrice
        : null;

    const sizing =
      inv !== null
        ? computePositionSizing({
            direction,
            underlyingPrice,
            invalidationUnderlyingPrice: inv,
            entryMidPrice: entryLimitMid,
            netDelta,
            netGamma,
            spreadSlippageBuffer: slippageBuf,
            maxRiskUsd: effectiveMaxRisk,
            sizingMode: config.sizing_mode,
            maxContractsHardLimit: config.max_contracts_hard_limit,
          })
        : null;

    const plannedContracts = sizing?.valid ? sizing.recommendedContracts : 0;
    const estRiskPerContract =
      sizing && sizing.estimatedRiskPerContractUsd > 0
        ? sizing.estimatedRiskPerContractUsd
        : roundTo(Math.max(0.01, entryLimitMid) * 100 * 0.35, 2);
    const totalPlannedRisk =
      sizing?.valid ? sizing.totalEstimatedRiskUsd : 0;

    const { data: inserted, error: insertErr } = await admin
      .from("options_trades")
      .insert({
        id: tradeId,
        user_id: params.userId,
        analysis_id: params.analysisId,
        status: "PLANNED",
        ...setupColumns,
        strategy_type: strategyType,
        direction,
        horizon,
        symbol: analysis.symbol,
        expiration_date: analysis.expiration_date,
        dte_at_decision: Number(analysis.dte_days),
        long_strike: longStrike,
        short_strike: shortStrike,
        entry_limit_mid: Math.max(0.01, entryLimitMid),
        contracts_recommended: plannedContracts,
        contracts_opened: 0,
        underlying_price_at_entry: underlyingPrice,
        invalidation_underlying_price: inv,
        max_risk_usd: effectiveMaxRisk,
        estimated_risk_per_contract_usd: estRiskPerContract,
        total_planned_risk_usd: totalPlannedRisk,
        partial_target_price_40: roundToTick(entryLimitMid * 1.4, 0.01),
        partial_target_price_50: roundToTick(entryLimitMid * 1.5, 0.01),
        thesis_notes: (params.thesisNotes ?? "").trim(),
        emotion_score: params.emotionScore ?? null,
        verdict_at_entry: verdict,
        ticket_snapshot_json: ticketSnapshot,
        entry_greeks_json: entryGreeks,
        planned_expires_at: params.plannedExpiresAt ?? null,
      })
      .select("*")
      .single();

    if (insertErr || !inserted) {
      throw new Error(`Error guardando ticket planeado: ${insertErr?.message ?? "error"}`);
    }

    let alertsCreated = 0;
    if (params.createFillReminder !== false) {
      const customAt = params.customReminderAt ? new Date(params.customReminderAt) : null;
      const validCustomAt =
        customAt && !Number.isNaN(customAt.getTime()) ? customAt : null;

      const fillCheckAlert = buildTicketFillCheckAlert({
        tradeId,
        symbol: String(analysis.symbol),
        strikeLabel,
        limitPrice: entryLimitMid,
        savedAt: now,
        customScheduledFor: validCustomAt,
      });

      const { error: alertErr } = await admin.from("options_alerts").insert({
        user_id: params.userId,
        trade_id: tradeId,
        alert_type: fillCheckAlert.alertType,
        status: "PENDING",
        scheduled_for: fillCheckAlert.scheduledFor,
        title: fillCheckAlert.title,
        body: fillCheckAlert.body,
        action_url: fillCheckAlert.actionUrl,
        metadata: fillCheckAlert.metadata,
      });

      if (!alertErr) {
        alertsCreated = 1;
      } else {
        console.warn("[options-trading] failed scheduling ticket fill check alert:", alertErr.message);
      }
    }

    const signedUrl = await createCaptureSignedUrl(String(analysis.image_storage_path ?? ""));
    return {
      trade: mapTradeRow(inserted as Record<string, unknown>, signedUrl, null),
      alertsCreated,
      circuitBreaker,
    };
  }

  if (params.action === "OPEN") {
    if (verdict === "RED" && !chooseSpread) {
      throw new DisciplineGateError(
        "El semáforo está en ROJO (BLOQUEADO). No puedes abrir compra simple sobre esta estructura; guárdalo como DESCARTADO POR FILTRO."
      );
    }

    const inv = Number(params.invalidationUnderlyingPrice ?? 0);
    const sizing = computePositionSizing({
      direction,
      underlyingPrice,
      invalidationUnderlyingPrice: inv,
      entryMidPrice: entryLimitMid,
      netDelta,
      netGamma,
      spreadSlippageBuffer: slippageBuf,
      maxRiskUsd: effectiveMaxRisk,
      sizingMode: config.sizing_mode,
      maxContractsHardLimit: config.max_contracts_hard_limit,
    });

    if (!sizing.valid || sizing.recommendedContracts < 1) {
      throw new DisciplineGateError(
        sizing.validationError ||
          "Compuerta de disciplina rechazada: ingresa un precio de invalidación válido dentro de tu riesgo máximo."
      );
    }

    const requestedContracts = Math.floor(params.contractsOpened ?? sizing.recommendedContracts);
    if (requestedContracts < 1 || requestedContracts > sizing.recommendedContracts) {
      throw new DisciplineGateError(
        `Contratos permitidos para tu riesgo ($${effectiveMaxRisk}): entre 1 y ${sizing.recommendedContracts}.`
      );
    }

    const entryFill =
      params.entryFillPrice && params.entryFillPrice > 0 ? params.entryFillPrice : entryLimitMid;
    const totalPlannedRisk = roundTo(
      requestedContracts * sizing.estimatedRiskPerContractUsd,
      2
    );

    const { data: inserted, error: insertErr } = await admin
      .from("options_trades")
      .insert({
        id: tradeId,
        user_id: params.userId,
        analysis_id: params.analysisId,
        status: "OPEN",
        ...setupColumns,
        strategy_type: strategyType,
        direction,
        horizon,
        symbol: analysis.symbol,
        expiration_date: analysis.expiration_date,
        dte_at_decision: Number(analysis.dte_days),
        long_strike: longStrike,
        short_strike: shortStrike,
        entry_limit_mid: entryLimitMid,
        entry_fill_price: entryFill,
        contracts_recommended: sizing.recommendedContracts,
        contracts_opened: requestedContracts,
        underlying_price_at_entry: underlyingPrice,
        invalidation_underlying_price: inv,
        max_risk_usd: effectiveMaxRisk,
        estimated_risk_per_contract_usd: sizing.estimatedRiskPerContractUsd,
        total_planned_risk_usd: totalPlannedRisk,
        partial_target_price_40: roundToTick(entryFill * 1.4, 0.01),
        partial_target_price_50: roundToTick(entryFill * 1.5, 0.01),
        opened_at: now.toISOString(),
        thesis_notes: (params.thesisNotes ?? "").trim(),
        emotion_score: params.emotionScore ?? null,
        verdict_at_entry: verdict,
        ticket_snapshot_json: ticketSnapshot,
        entry_greeks_json: entryGreeks,
      })
      .select("*")
      .single();

    if (insertErr || !inserted) {
      throw new Error(`Error registrando trade abierto: ${insertErr?.message ?? "error"}`);
    }

    const alertDrafts = buildOpenTradeAlerts({
      tradeId,
      symbol: String(analysis.symbol),
      strikeLabel,
      horizon,
      dteAtOpen: Number(analysis.dte_days),
      expirationDate: analysis.expiration_date ? String(analysis.expiration_date) : null,
      entryPrice: entryFill,
      invalidationUnderlyingPrice: inv,
      partialTargetPrice40: roundToTick(entryFill * 1.4, 0.01),
      partialTargetPrice50: roundToTick(entryFill * 1.5, 0.01),
      openedAt: now,
    });

    const { error: alertErr } = await admin.from("options_alerts").insert(
      alertDrafts.map((a) => ({
        user_id: params.userId,
        trade_id: tradeId,
        alert_type: a.alertType,
        status: "PENDING",
        scheduled_for: a.scheduledFor,
        title: a.title,
        body: a.body,
        action_url: a.actionUrl,
        metadata: a.metadata,
      }))
    );

    if (alertErr) {
      console.warn("[options-trading] failed scheduling open trade alerts:", alertErr.message);
    }

    const signedUrl = await createCaptureSignedUrl(String(analysis.image_storage_path ?? ""));
    return {
      trade: mapTradeRow(inserted as Record<string, unknown>, signedUrl, null),
      alertsCreated: alertErr ? 0 : alertDrafts.length,
      circuitBreaker,
    };
  }

  // DISCARDED flow (Study / Discipline audit)
  const fallbackReason =
    (params.discardReason ?? "").trim() ||
    (verdict === "RED"
      ? "Bloqueado por semáforo ROJO"
      : verdict === "AMBER"
        ? "Descartado en ÁMBAR por riesgo de IV/Theta"
        : "Descartado conscientemente por disciplina");

  const { data: inserted, error: insertErr } = await admin
    .from("options_trades")
    .insert({
      id: tradeId,
      user_id: params.userId,
      analysis_id: params.analysisId,
      status: "DISCARDED",
      ...setupColumns,
      strategy_type: strategyType,
      direction,
      horizon,
      symbol: analysis.symbol,
      expiration_date: analysis.expiration_date,
      dte_at_decision: Number(analysis.dte_days),
      long_strike: longStrike,
      short_strike: shortStrike,
      entry_limit_mid: Math.max(0.01, entryLimitMid),
      contracts_recommended: 0,
      contracts_opened: 0,
      underlying_price_at_entry: underlyingPrice,
      invalidation_underlying_price: params.invalidationUnderlyingPrice ?? null,
      max_risk_usd: config.max_risk_per_trade_usd,
      estimated_risk_per_contract_usd: roundTo(Math.max(0.01, entryLimitMid) * 100, 2),
      total_planned_risk_usd: 0,
      discard_reason: fallbackReason,
      thesis_notes: (params.thesisNotes ?? "").trim(),
      emotion_score: params.emotionScore ?? null,
      verdict_at_entry: verdict,
      entry_greeks_json: entryGreeks,
    })
    .select("*")
    .single();

  if (insertErr || !inserted) {
    throw new Error(`Error guardando operación descartada: ${insertErr?.message ?? "error"}`);
  }

  const auditAlert = buildDiscardedAuditAlert({
    tradeId,
    symbol: String(analysis.symbol),
    strikeLabel,
    discardedAt: now,
  });

  const { error: alertErr } = await admin.from("options_alerts").insert({
    user_id: params.userId,
    trade_id: tradeId,
    alert_type: auditAlert.alertType,
    status: "PENDING",
    scheduled_for: auditAlert.scheduledFor,
    title: auditAlert.title,
    body: auditAlert.body,
    action_url: auditAlert.actionUrl,
    metadata: auditAlert.metadata,
  });

  if (alertErr) {
    console.warn("[options-trading] failed scheduling discarded audit alert:", alertErr.message);
  }

  const signedUrl = await createCaptureSignedUrl(String(analysis.image_storage_path ?? ""));
  return {
    trade: mapTradeRow(inserted as Record<string, unknown>, signedUrl, null),
    alertsCreated: alertErr ? 0 : 1,
    circuitBreaker,
  };
}

export async function updateOptionsTrade(params: {
  userId: string;
  tradeId: string;
  action:
    | "TAKE_PARTIAL"
    | "CLOSE"
    | "AUDIT_DISCARDED"
    | "CONFIRM_FILL"
    | "DISCARD_PLANNED"
    | "UPDATE_PLANNED";
  partialContractsClosed?: number;
  partialExitPrice?: number;
  stopMovedToBreakeven?: boolean;
  exitPrice?: number;
  realizedPnlUsd?: number;
  closeReason?: string;
  lessonNotes?: string;
  discardEodOptionPrice?: number;
  discardMoneySavedUsd?: number;
  executionId?: string;
  entryFillPrice?: number;
  contractsOpened?: number;
  commissionUsd?: number;
  invalidationUnderlyingPrice?: number;
  thesisNotes?: string;
  discardReason?: string;
  plannedExpiresAt?: string | null;
}): Promise<{
  trade: OptionsTradeRecord;
  alertsCreated?: number;
  circuitBreakerTripped: boolean;
  circuitBreaker: CircuitBreakerStatus;
}> {
  const admin = createAdminClient();
  const { data: existing } = await admin
    .from("options_trades")
    .select("*, analysis:options_chain_analyses(image_storage_path)")
    .eq("id", params.tradeId)
    .eq("user_id", params.userId)
    .maybeSingle();

  if (!existing) {
    throw new DisciplineGateError("Operación no encontrada.");
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const signedUrl = await createCaptureSignedUrl(
    (existing.analysis as { image_storage_path?: string } | null)?.image_storage_path ?? ""
  );
  const existingExecUrl = await createCaptureSignedUrl(
    String(existing.execution_capture_path ?? "")
  );

  if (params.action === "CONFIRM_FILL") {
    if (existing.status !== "PLANNED" && existing.status !== "OPEN") {
      throw new DisciplineGateError(
        "Solo puedes confirmar una compra sobre un ticket PLANNED o un trade OPEN."
      );
    }

    const [config, circuitBreaker] = await Promise.all([
      getOrInitRiskConfig(params.userId),
      getCircuitBreakerStatus(params.userId),
    ]);

    const inv =
      params.invalidationUnderlyingPrice !== undefined && params.invalidationUnderlyingPrice > 0
        ? params.invalidationUnderlyingPrice
        : existing.invalidation_underlying_price !== null
          ? Number(existing.invalidation_underlying_price)
          : 0;

    const underlyingEntry = Number(existing.underlying_price_at_entry);
    const direction = existing.direction as TradeDirection;
    if (!Number.isFinite(inv) || inv <= 0) {
      throw new DisciplineGateError(
        `Ingresa tu precio técnico de invalidación en ${existing.symbol} para activar el trade con disciplina.`
      );
    }
    if (direction === "BULLISH" && inv >= underlyingEntry) {
      throw new DisciplineGateError(
        `En tesis ALCISTA, la invalidación debe estar POR DEBAJO del precio de entrada ($${underlyingEntry.toFixed(2)}).`
      );
    }
    if (direction === "BEARISH" && inv <= underlyingEntry) {
      throw new DisciplineGateError(
        `En tesis BAJISTA, la invalidación debe estar POR ENCIMA del precio de entrada ($${underlyingEntry.toFixed(2)}).`
      );
    }

    const fillPrice =
      params.entryFillPrice !== undefined && params.entryFillPrice > 0
        ? roundToTick(params.entryFillPrice, 0.01)
        : Number(existing.entry_fill_price ?? existing.entry_limit_mid);
    if (!Number.isFinite(fillPrice) || fillPrice <= 0) {
      throw new DisciplineGateError("Ingresa un precio de compra (fill) mayor a $0.");
    }

    const contracts = Math.floor(
      params.contractsOpened ??
        (Number(existing.contracts_opened) > 0
          ? Number(existing.contracts_opened)
          : Math.max(1, Number(existing.contracts_recommended) || 1))
    );
    if (contracts < 1) {
      throw new DisciplineGateError("La cantidad de contratos debe ser al menos 1.");
    }

    const commission = roundTo(Math.max(0, params.commissionUsd ?? Number(existing.commission_usd ?? 0)), 2);

    // Optional execution screenshot linkage
    let executionStoragePath = String(existing.execution_capture_path ?? "");
    if (params.executionId) {
      const { data: execRow } = await admin
        .from("options_trade_executions")
        .select("id, image_storage_path")
        .eq("id", params.executionId)
        .eq("trade_id", params.tradeId)
        .eq("user_id", params.userId)
        .maybeSingle();

      if (execRow) {
        if (execRow.image_storage_path) {
          executionStoragePath = String(execRow.image_storage_path);
        }
        await admin
          .from("options_trade_executions")
          .update({
            confirmed_at: nowIso,
            extracted_fill_price: fillPrice,
            extracted_quantity: contracts,
            extracted_commission_usd: commission,
            slippage_vs_planned_usd: roundTo((fillPrice - Number(existing.entry_limit_mid)) * 100 * contracts, 4),
          })
          .eq("id", execRow.id);
      }
    }

    // Recompute real risk & profit-taker targets anchored to actual fill price
    const entryGreeks = (existing.entry_greeks_json as EntryGreeksSnapshot | null) ?? null;
    let estRiskPerContract = Number(existing.estimated_risk_per_contract_usd);
    let recommendedContracts = Number(existing.contracts_recommended);
    if (entryGreeks) {
      const sizing = computePositionSizing({
        direction,
        underlyingPrice: underlyingEntry,
        invalidationUnderlyingPrice: inv,
        entryMidPrice: fillPrice,
        netDelta: entryGreeks.delta,
        netGamma: entryGreeks.gamma ?? 0,
        spreadSlippageBuffer: entryGreeks.spreadAbs,
        maxRiskUsd: config.max_risk_per_trade_usd,
        sizingMode: config.sizing_mode,
        maxContractsHardLimit: config.max_contracts_hard_limit,
      });
      if (sizing.estimatedRiskPerContractUsd > 0) {
        estRiskPerContract = sizing.estimatedRiskPerContractUsd;
      }
      if (sizing.valid) {
        recommendedContracts = sizing.recommendedContracts;
      }
    }
    const totalPlannedRisk = roundTo(estRiskPerContract * contracts + commission, 2);
    const partialTarget40 = roundToTick(fillPrice * 1.4, 0.01);
    const partialTarget50 = roundToTick(fillPrice * 1.5, 0.01);

    const wasPlanned = existing.status === "PLANNED";
    const coolOffOverride =
      Boolean(existing.cool_off_override_warning) ||
      (wasPlanned && circuitBreaker.isCoolOffActive);

    const { data: updated, error } = await admin
      .from("options_trades")
      .update({
        status: "OPEN",
        entry_fill_price: fillPrice,
        contracts_opened: contracts,
        contracts_recommended: recommendedContracts,
        commission_usd: commission,
        invalidation_underlying_price: inv,
        estimated_risk_per_contract_usd: estRiskPerContract,
        total_planned_risk_usd: totalPlannedRisk,
        partial_target_price_40: partialTarget40,
        partial_target_price_50: partialTarget50,
        opened_at: existing.opened_at ? String(existing.opened_at) : nowIso,
        execution_capture_path: executionStoragePath,
        cool_off_override_warning: coolOffOverride,
        thesis_notes:
          params.thesisNotes !== undefined
            ? params.thesisNotes.trim()
            : String(existing.thesis_notes ?? ""),
      })
      .eq("id", params.tradeId)
      .eq("user_id", params.userId)
      .select("*")
      .single();

    if (error || !updated) {
      throw new Error(`No se pudo confirmar la compra del trade: ${error?.message ?? "error"}`);
    }

    // Cancel pending TICKET_FILL_CHECK alerts now that the trade is OPEN
    await admin
      .from("options_alerts")
      .update({ status: "CANCELLED" })
      .eq("trade_id", params.tradeId)
      .eq("alert_type", "TICKET_FILL_CHECK")
      .eq("status", "PENDING");

    // Schedule the 3 mandatory OPEN trade alerts when promoting from PLANNED
    let alertsCreated = 0;
    if (wasPlanned) {
      const strikeLabel = existing.short_strike
        ? `${existing.long_strike}/${existing.short_strike}${direction === "BULLISH" ? "C" : "P"}`
        : `${existing.long_strike}${direction === "BULLISH" ? "C" : "P"}`;

      const alertDrafts = buildOpenTradeAlerts({
        tradeId: params.tradeId,
        symbol: String(existing.symbol),
        strikeLabel,
        horizon: existing.horizon as TradeHorizon,
        dteAtOpen: Number(existing.dte_at_decision),
        expirationDate: existing.expiration_date ? String(existing.expiration_date) : null,
        entryPrice: fillPrice,
        invalidationUnderlyingPrice: inv,
        partialTargetPrice40: partialTarget40,
        partialTargetPrice50: partialTarget50,
        openedAt: now,
      });

      const { error: alertErr } = await admin.from("options_alerts").insert(
        alertDrafts.map((a) => ({
          user_id: params.userId,
          trade_id: params.tradeId,
          alert_type: a.alertType,
          status: "PENDING",
          scheduled_for: a.scheduledFor,
          title: a.title,
          body: a.body,
          action_url: a.actionUrl,
          metadata: a.metadata,
        }))
      );

      if (!alertErr) {
        alertsCreated = alertDrafts.length;
      } else {
        console.warn("[options-trading] failed scheduling alerts on confirm fill:", alertErr.message);
      }
    }

    const newExecSignedUrl = await createCaptureSignedUrl(executionStoragePath);
    return {
      trade: mapTradeRow(updated as Record<string, unknown>, signedUrl, newExecSignedUrl),
      alertsCreated,
      circuitBreakerTripped: false,
      circuitBreaker,
    };
  }

  if (params.action === "DISCARD_PLANNED") {
    if (existing.status !== "PLANNED") {
      throw new DisciplineGateError("Solo puedes descartar tickets en estado PLANNED.");
    }

    const { data: updated, error } = await admin
      .from("options_trades")
      .update({
        status: "DISCARDED",
        discard_reason:
          (params.discardReason ?? "").trim() || "Ticket guardado descartado (no ejecutado)",
      })
      .eq("id", params.tradeId)
      .eq("user_id", params.userId)
      .select("*")
      .single();

    if (error || !updated) {
      throw new Error(`No se pudo descartar el ticket: ${error?.message ?? "error"}`);
    }

    await admin
      .from("options_alerts")
      .update({ status: "CANCELLED" })
      .eq("trade_id", params.tradeId)
      .eq("status", "PENDING");

    return {
      trade: mapTradeRow(updated as Record<string, unknown>, signedUrl, existingExecUrl),
      circuitBreakerTripped: false,
      circuitBreaker: await getCircuitBreakerStatus(params.userId),
    };
  }

  if (params.action === "UPDATE_PLANNED") {
    if (existing.status !== "PLANNED") {
      throw new DisciplineGateError("Solo puedes editar tickets en estado PLANNED.");
    }

    const inv =
      params.invalidationUnderlyingPrice !== undefined
        ? params.invalidationUnderlyingPrice
        : existing.invalidation_underlying_price !== null
          ? Number(existing.invalidation_underlying_price)
          : null;

    const { data: updated, error } = await admin
      .from("options_trades")
      .update({
        invalidation_underlying_price: inv,
        thesis_notes:
          params.thesisNotes !== undefined
            ? params.thesisNotes.trim()
            : String(existing.thesis_notes ?? ""),
        planned_expires_at:
          params.plannedExpiresAt !== undefined
            ? params.plannedExpiresAt
            : existing.planned_expires_at,
      })
      .eq("id", params.tradeId)
      .eq("user_id", params.userId)
      .select("*")
      .single();

    if (error || !updated) {
      throw new Error(`No se pudo actualizar el ticket: ${error?.message ?? "error"}`);
    }

    return {
      trade: mapTradeRow(updated as Record<string, unknown>, signedUrl, existingExecUrl),
      circuitBreakerTripped: false,
      circuitBreaker: await getCircuitBreakerStatus(params.userId),
    };
  }

  if (params.action === "TAKE_PARTIAL") {
    if (existing.status !== "OPEN") {
      throw new DisciplineGateError("Solo puedes registrar toma parcial en un trade OPEN.");
    }
    const opened = Number(existing.contracts_opened);
    const closedCount = Math.min(
      opened,
      Math.max(1, Math.floor(params.partialContractsClosed ?? Math.ceil(opened / 2)))
    );

    const { data: updated, error } = await admin
      .from("options_trades")
      .update({
        partial_taken_at: nowIso,
        partial_contracts_closed: closedCount,
        partial_exit_price: params.partialExitPrice ?? existing.partial_target_price_40,
        stop_moved_to_breakeven: params.stopMovedToBreakeven !== false,
      })
      .eq("id", params.tradeId)
      .eq("user_id", params.userId)
      .select("*")
      .single();

    if (error || !updated) {
      throw new Error(`No se pudo registrar toma parcial: ${error?.message ?? "error"}`);
    }

    await admin
      .from("options_alerts")
      .update({ status: "ACKNOWLEDGED", acknowledged_at: nowIso })
      .eq("trade_id", params.tradeId)
      .eq("alert_type", "PARTIAL_TAKE_PROFIT")
      .in("status", ["PENDING", "SENT"]);

    return {
      trade: mapTradeRow(updated as Record<string, unknown>, signedUrl, existingExecUrl),
      circuitBreakerTripped: false,
      circuitBreaker: await getCircuitBreakerStatus(params.userId),
    };
  }

  if (params.action === "CLOSE") {
    if (existing.status !== "OPEN") {
      throw new DisciplineGateError("Solo se pueden cerrar operaciones en estado OPEN.");
    }
    if (
      params.realizedPnlUsd === undefined ||
      !Number.isFinite(params.realizedPnlUsd)
    ) {
      throw new DisciplineGateError("Ingresa el PnL realizado en USD para cerrar la operación.");
    }

    const { data: updated, error } = await admin
      .from("options_trades")
      .update({
        status: "CLOSED",
        closed_at: nowIso,
        exit_price: params.exitPrice ?? null,
        realized_pnl_usd: roundTo(params.realizedPnlUsd, 2),
        close_reason: (params.closeReason ?? "").trim(),
        lesson_notes: (params.lessonNotes ?? existing.lesson_notes ?? "").trim(),
      })
      .eq("id", params.tradeId)
      .eq("user_id", params.userId)
      .select("*")
      .single();

    if (error || !updated) {
      throw new Error(`No se pudo cerrar la operación: ${error?.message ?? "error"}`);
    }

    // Cancel all remaining pending alerts for this closed trade
    await admin
      .from("options_alerts")
      .update({ status: "CANCELLED" })
      .eq("trade_id", params.tradeId)
      .eq("status", "PENDING");

    const breakerRes = await evaluateAndTripCircuitBreaker(params.userId);

    return {
      trade: mapTradeRow(updated as Record<string, unknown>, signedUrl, existingExecUrl),
      circuitBreakerTripped: breakerRes.trippedNow,
      circuitBreaker: breakerRes.status,
    };
  }

  // AUDIT_DISCARDED
  if (existing.status !== "DISCARDED") {
    throw new DisciplineGateError("Solo puedes auditar al cierre operaciones en estado DISCARDED.");
  }

  const entryMid = Number(existing.entry_limit_mid);
  const eodPrice =
    params.discardEodOptionPrice !== undefined && Number.isFinite(params.discardEodOptionPrice)
      ? Math.max(0, params.discardEodOptionPrice)
      : null;

  // If user didn't pass explicit money saved, derive 1-contract savings: (entryMid - eodPrice) * 100
  const moneySaved =
    params.discardMoneySavedUsd !== undefined && Number.isFinite(params.discardMoneySavedUsd)
      ? roundTo(params.discardMoneySavedUsd, 2)
      : eodPrice !== null
        ? roundTo((entryMid - eodPrice) * 100, 2)
        : 0;

  const { data: updated, error } = await admin
    .from("options_trades")
    .update({
      discard_audited_at: nowIso,
      discard_eod_option_price: eodPrice,
      discard_money_saved_usd: moneySaved,
      lesson_notes: (params.lessonNotes ?? existing.lesson_notes ?? "").trim(),
    })
    .eq("id", params.tradeId)
    .eq("user_id", params.userId)
    .select("*")
    .single();

  if (error || !updated) {
    throw new Error(`No se pudo guardar auditoría de descartado: ${error?.message ?? "error"}`);
  }

  await admin
    .from("options_alerts")
    .update({ status: "ACKNOWLEDGED", acknowledged_at: nowIso })
    .eq("trade_id", params.tradeId)
    .eq("alert_type", "DISCARDED_EOD_AUDIT")
    .in("status", ["PENDING", "SENT"]);

  return {
    trade: mapTradeRow(updated as Record<string, unknown>, signedUrl, existingExecUrl),
    circuitBreakerTripped: false,
    circuitBreaker: await getCircuitBreakerStatus(params.userId),
  };
}

export async function createDraftExecutionRecord(params: {
  userId: string;
  tradeId: string;
  executionKind?: "ENTRY_FILL" | "PARTIAL_EXIT" | "FULL_EXIT" | "PORTFOLIO_SYNC";
  imageStoragePath: string;
  imageSha256: string;
  visionModelUsed: string;
  usedFallbackModel: boolean;
  extracted: ExtractedExecutionFill;
  rawWire: ExecutionFillWire;
  slippageTotalUsd: number;
  warnings: ReconciliationWarning[];
}): Promise<OptionsTradeExecutionRecord> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("options_trade_executions")
    .insert({
      trade_id: params.tradeId,
      user_id: params.userId,
      execution_kind: params.executionKind ?? "ENTRY_FILL",
      image_storage_path: params.imageStoragePath,
      image_sha256: params.imageSha256,
      vision_model_used: params.visionModelUsed,
      used_fallback_model: params.usedFallbackModel,
      extraction_confidence: params.extracted.extractionConfidence,
      raw_extracted_json: params.rawWire,
      extracted_symbol: params.extracted.symbol ?? "",
      extracted_option_type: params.extracted.optionType,
      extracted_strike: params.extracted.strike,
      extracted_short_strike: params.extracted.shortStrike,
      extracted_expiration_date: params.extracted.expirationDate,
      extracted_quantity: params.extracted.quantity,
      extracted_fill_price: params.extracted.avgFillPrice ?? params.extracted.currentMarkPrice,
      extracted_commission_usd: params.extracted.commissionUsd,
      slippage_vs_planned_usd: params.slippageTotalUsd,
      reconciliation_warnings: params.warnings,
    })
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(`No se pudo registrar la captura de compra: ${error?.message ?? "error"}`);
  }

  const imageSignedUrl = await createCaptureSignedUrl(String(data.image_storage_path ?? ""));
  return {
    id: String(data.id),
    trade_id: String(data.trade_id),
    execution_kind: data.execution_kind as OptionsTradeExecutionRecord["execution_kind"],
    image_storage_path: String(data.image_storage_path ?? ""),
    image_signed_url: imageSignedUrl,
    vision_model_used: String(data.vision_model_used ?? ""),
    used_fallback_model: Boolean(data.used_fallback_model),
    extraction_confidence: data.extraction_confidence as "high" | "medium" | "low",
    extracted_symbol: String(data.extracted_symbol ?? ""),
    extracted_option_type: (data.extracted_option_type as "CALL" | "PUT" | null) ?? null,
    extracted_strike: data.extracted_strike !== null ? Number(data.extracted_strike) : null,
    extracted_short_strike:
      data.extracted_short_strike !== null ? Number(data.extracted_short_strike) : null,
    extracted_expiration_date: data.extracted_expiration_date
      ? String(data.extracted_expiration_date)
      : null,
    extracted_quantity: data.extracted_quantity !== null ? Number(data.extracted_quantity) : null,
    extracted_fill_price:
      data.extracted_fill_price !== null ? Number(data.extracted_fill_price) : null,
    extracted_commission_usd:
      data.extracted_commission_usd !== null ? Number(data.extracted_commission_usd) : null,
    slippage_vs_planned_usd:
      data.slippage_vs_planned_usd !== null ? Number(data.slippage_vs_planned_usd) : null,
    reconciliation_warnings: (data.reconciliation_warnings as ReconciliationWarning[]) ?? [],
    confirmed_at: data.confirmed_at ? String(data.confirmed_at) : null,
    created_at: String(data.created_at),
  };
}

export async function listTradeExecutions(
  userId: string,
  tradeId: string
): Promise<OptionsTradeExecutionRecord[]> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("options_trade_executions")
    .select("*")
    .eq("user_id", userId)
    .eq("trade_id", tradeId)
    .order("created_at", { ascending: false })
    .limit(20);

  if (error) {
    throw new Error(`Error cargando ejecuciones del trade: ${error.message}`);
  }

  const rows = (data ?? []) as Array<Record<string, unknown>>;
  const urls = await Promise.all(
    rows.map((r) => createCaptureSignedUrl(String(r.image_storage_path ?? "")))
  );

  return rows.map((row, idx) => ({
    id: String(row.id),
    trade_id: String(row.trade_id),
    execution_kind: row.execution_kind as OptionsTradeExecutionRecord["execution_kind"],
    image_storage_path: String(row.image_storage_path ?? ""),
    image_signed_url: urls[idx],
    vision_model_used: String(row.vision_model_used ?? ""),
    used_fallback_model: Boolean(row.used_fallback_model),
    extraction_confidence: row.extraction_confidence as "high" | "medium" | "low",
    extracted_symbol: String(row.extracted_symbol ?? ""),
    extracted_option_type: (row.extracted_option_type as "CALL" | "PUT" | null) ?? null,
    extracted_strike: row.extracted_strike !== null ? Number(row.extracted_strike) : null,
    extracted_short_strike:
      row.extracted_short_strike !== null ? Number(row.extracted_short_strike) : null,
    extracted_expiration_date: row.extracted_expiration_date
      ? String(row.extracted_expiration_date)
      : null,
    extracted_quantity: row.extracted_quantity !== null ? Number(row.extracted_quantity) : null,
    extracted_fill_price:
      row.extracted_fill_price !== null ? Number(row.extracted_fill_price) : null,
    extracted_commission_usd:
      row.extracted_commission_usd !== null ? Number(row.extracted_commission_usd) : null,
    slippage_vs_planned_usd:
      row.slippage_vs_planned_usd !== null ? Number(row.slippage_vs_planned_usd) : null,
    reconciliation_warnings: (row.reconciliation_warnings as ReconciliationWarning[]) ?? [],
    confirmed_at: row.confirmed_at ? String(row.confirmed_at) : null,
    created_at: String(row.created_at),
  }));
}

export async function persistTradeCheckin(params: {
  userId: string;
  tradeId: string;
  source: "MANUAL" | "SCREENSHOT_OCR" | "AGENT";
  currentOptionPrice: number;
  currentUnderlyingPrice?: number | null;
  currentBid?: number | null;
  currentAsk?: number | null;
  currentDelta?: number | null;
  currentTheta?: number | null;
  currentIvPct?: number | null;
  evaluation: TradeHealthEvaluation;
  aiAdvice: TradeHealthAiAdvice | null;
  aiModelUsed: string;
  userNote?: string;
  captureStoragePath?: string;
}): Promise<OptionsTradeCheckinRecord> {
  const admin = createAdminClient();
  const nowIso = new Date().toISOString();

  const { data, error } = await admin
    .from("options_trade_checkins")
    .insert({
      trade_id: params.tradeId,
      user_id: params.userId,
      source: params.source,
      current_option_price: params.currentOptionPrice,
      current_underlying_price: params.currentUnderlyingPrice ?? null,
      current_bid: params.currentBid ?? null,
      current_ask: params.currentAsk ?? null,
      current_delta: params.currentDelta ?? null,
      current_theta: params.currentTheta ?? null,
      current_iv_pct: params.currentIvPct ?? null,
      remaining_dte: params.evaluation.metrics.remainingDte,
      unrealized_pnl_usd: params.evaluation.metrics.unrealizedPnlUsd,
      unrealized_pnl_pct: params.evaluation.metrics.unrealizedPnlPct,
      deterministic_action: params.evaluation.action,
      deterministic_severity: params.evaluation.severity,
      metrics_json: params.evaluation.metrics,
      ai_recommendation_json: params.aiAdvice,
      ai_model_used: params.aiModelUsed,
      user_note: (params.userNote ?? "").trim(),
      capture_storage_path: params.captureStoragePath ?? "",
    })
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(`Error guardando revisión de rentabilidad: ${error?.message ?? "error"}`);
  }

  await admin
    .from("options_trades")
    .update({
      last_checkin_at: nowIso,
      last_checked_option_price: params.currentOptionPrice,
    })
    .eq("id", params.tradeId)
    .eq("user_id", params.userId);

  const captureSignedUrl = await createCaptureSignedUrl(String(data.capture_storage_path ?? ""));

  return {
    id: String(data.id),
    trade_id: String(data.trade_id),
    source: data.source as OptionsTradeCheckinRecord["source"],
    current_option_price: Number(data.current_option_price),
    current_underlying_price:
      data.current_underlying_price !== null ? Number(data.current_underlying_price) : null,
    current_bid: data.current_bid !== null ? Number(data.current_bid) : null,
    current_ask: data.current_ask !== null ? Number(data.current_ask) : null,
    current_delta: data.current_delta !== null ? Number(data.current_delta) : null,
    current_theta: data.current_theta !== null ? Number(data.current_theta) : null,
    current_iv_pct: data.current_iv_pct !== null ? Number(data.current_iv_pct) : null,
    remaining_dte: Number(data.remaining_dte),
    unrealized_pnl_usd: Number(data.unrealized_pnl_usd),
    unrealized_pnl_pct: Number(data.unrealized_pnl_pct),
    deterministic_action: data.deterministic_action as TradeHealthAction,
    deterministic_severity: data.deterministic_severity as TrafficVerdict,
    metrics_json: data.metrics_json as TradeHealthEvaluation["metrics"],
    ai_recommendation_json: (data.ai_recommendation_json as TradeHealthAiAdvice | null) ?? null,
    ai_model_used: String(data.ai_model_used ?? ""),
    user_note: String(data.user_note ?? ""),
    capture_storage_path: String(data.capture_storage_path ?? ""),
    capture_signed_url: captureSignedUrl,
    created_at: String(data.created_at),
  };
}

export async function listTradeCheckins(
  userId: string,
  tradeId: string
): Promise<OptionsTradeCheckinRecord[]> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("options_trade_checkins")
    .select("*")
    .eq("user_id", userId)
    .eq("trade_id", tradeId)
    .order("created_at", { ascending: false })
    .limit(25);

  if (error) {
    throw new Error(`Error cargando historial de revisiones: ${error.message}`);
  }

  const rows = (data ?? []) as Array<Record<string, unknown>>;
  const urls = await Promise.all(
    rows.map((r) => createCaptureSignedUrl(String(r.capture_storage_path ?? "")))
  );

  return rows.map((row, idx) => ({
    id: String(row.id),
    trade_id: String(row.trade_id),
    source: row.source as OptionsTradeCheckinRecord["source"],
    current_option_price: Number(row.current_option_price),
    current_underlying_price:
      row.current_underlying_price !== null ? Number(row.current_underlying_price) : null,
    current_bid: row.current_bid !== null ? Number(row.current_bid) : null,
    current_ask: row.current_ask !== null ? Number(row.current_ask) : null,
    current_delta: row.current_delta !== null ? Number(row.current_delta) : null,
    current_theta: row.current_theta !== null ? Number(row.current_theta) : null,
    current_iv_pct: row.current_iv_pct !== null ? Number(row.current_iv_pct) : null,
    remaining_dte: Number(row.remaining_dte),
    unrealized_pnl_usd: Number(row.unrealized_pnl_usd),
    unrealized_pnl_pct: Number(row.unrealized_pnl_pct),
    deterministic_action: row.deterministic_action as TradeHealthAction,
    deterministic_severity: row.deterministic_severity as TrafficVerdict,
    metrics_json: row.metrics_json as TradeHealthEvaluation["metrics"],
    ai_recommendation_json: (row.ai_recommendation_json as TradeHealthAiAdvice | null) ?? null,
    ai_model_used: String(row.ai_model_used ?? ""),
    user_note: String(row.user_note ?? ""),
    capture_storage_path: String(row.capture_storage_path ?? ""),
    capture_signed_url: urls[idx],
    created_at: String(row.created_at),
  }));
}

export async function createCustomTradeReminder(params: {
  userId: string;
  tradeId: string;
  scheduledForIso: string;
  title: string;
  body?: string;
}): Promise<OptionsAlertRecord> {
  const admin = createAdminClient();
  const { data: trade } = await admin
    .from("options_trades")
    .select("id, symbol, status, long_strike, short_strike, direction")
    .eq("id", params.tradeId)
    .eq("user_id", params.userId)
    .maybeSingle();

  if (!trade) {
    throw new DisciplineGateError("Trade o ticket no encontrado para crear recordatorio.");
  }
  if (trade.status !== "PLANNED" && trade.status !== "OPEN") {
    throw new DisciplineGateError(
      "Solo puedes agregar recordatorios a tickets guardados o trades abiertos."
    );
  }

  const schedDate = new Date(params.scheduledForIso);
  if (Number.isNaN(schedDate.getTime())) {
    throw new DisciplineGateError("Fecha y hora de recordatorio inválidas.");
  }

  const strikeLabel = trade.short_strike
    ? `${trade.long_strike}/${trade.short_strike}${trade.direction === "BULLISH" ? "C" : "P"}`
    : `${trade.long_strike}${trade.direction === "BULLISH" ? "C" : "P"}`;

  const cleanTitle = params.title.trim() || `🔔 Recordatorio · ${trade.symbol} ${strikeLabel}`;
  const cleanBody =
    (params.body ?? "").trim() ||
    `Revisar ${trade.symbol} ${strikeLabel} en Interactive Brokers y actualizar tu seguimiento en Bosque.`;

  const { data, error } = await admin
    .from("options_alerts")
    .insert({
      user_id: params.userId,
      trade_id: params.tradeId,
      alert_type: "CUSTOM_REMINDER",
      status: "PENDING",
      scheduled_for: schedDate.toISOString(),
      title: cleanTitle,
      body: cleanBody,
      action_url: `/trading?trade=${params.tradeId}`,
      metadata: {
        custom: true,
        symbol: trade.symbol,
        strikeLabel,
      },
    })
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(`No se pudo crear el recordatorio: ${error?.message ?? "error"}`);
  }

  return {
    id: String(data.id),
    trade_id: String(data.trade_id),
    alert_type: data.alert_type as AlertType,
    status: data.status as AlertStatus,
    scheduled_for: String(data.scheduled_for),
    title: String(data.title),
    body: String(data.body),
    action_url: String(data.action_url || "/trading"),
    metadata: (data.metadata as Record<string, unknown>) ?? {},
    sent_at: data.sent_at ? String(data.sent_at) : null,
    acknowledged_at: data.acknowledged_at ? String(data.acknowledged_at) : null,
    created_at: String(data.created_at),
  };
}

export async function deleteUserAlert(params: {
  userId: string;
  alertId: string;
}): Promise<void> {
  const admin = createAdminClient();
  const { error } = await admin
    .from("options_alerts")
    .delete()
    .eq("id", params.alertId)
    .eq("user_id", params.userId);

  if (error) {
    throw new Error(`No se pudo eliminar el recordatorio: ${error.message}`);
  }
}

export async function listUserAlerts(userId: string): Promise<OptionsAlertRecord[]> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("options_alerts")
    .select("*")
    .eq("user_id", userId)
    .in("status", ["PENDING", "SENT", "ACKNOWLEDGED"])
    .order("scheduled_for", { ascending: true })
    .limit(60);

  if (error) {
    throw new Error(`Error cargando alertas: ${error.message}`);
  }

  return (data ?? []).map((r) => ({
    id: String(r.id),
    trade_id: String(r.trade_id),
    alert_type: r.alert_type as AlertType,
    status: r.status as AlertStatus,
    scheduled_for: String(r.scheduled_for),
    title: String(r.title),
    body: String(r.body),
    action_url: String(r.action_url || "/trading"),
    metadata: (r.metadata as Record<string, unknown>) ?? {},
    sent_at: r.sent_at ? String(r.sent_at) : null,
    acknowledged_at: r.acknowledged_at ? String(r.acknowledged_at) : null,
    created_at: String(r.created_at),
  }));
}

export async function updateUserAlertStatus(params: {
  userId: string;
  alertId: string;
  status: "ACKNOWLEDGED" | "DISMISSED";
}): Promise<void> {
  const admin = createAdminClient();
  const { error } = await admin
    .from("options_alerts")
    .update({
      status: params.status,
      acknowledged_at: new Date().toISOString(),
    })
    .eq("id", params.alertId)
    .eq("user_id", params.userId);

  if (error) {
    throw new Error(`No se pudo actualizar la alerta: ${error.message}`);
  }
}

/**
 * Creates a brand-new OPEN options trade directly from Colibrí (e.g. an IBKR mobile
 * Orders/Fill screenshot or voice dictation) without requiring a prior Options Chain
 * analyzer ticket. Automatically schedules all 3 mandatory NY-market alerts
 * (ANTI_THETA_30PCT, PARTIAL_TAKE_PROFIT, GAMMA_THETA_RED_ZONE) plus an optional
 * user custom reminder.
 */
export async function createDirectOpenTradeFromAgent(params: {
  userId: string;
  symbol: string;
  optionType: "CALL" | "PUT";
  strategyType?: "LONG_CALL" | "LONG_PUT" | "BULL_CALL_SPREAD" | "BEAR_PUT_SPREAD" | null;
  strike: number;
  shortStrike?: number | null;
  expirationDate: string | null;
  contracts: number;
  entryFillPrice: number;
  limitPrice?: number | null;
  targetExitPrice?: number | null;
  currentOptionPrice?: number | null;
  underlyingPrice?: number | null;
  invalidationUnderlyingPrice: number;
  commissionUsd?: number | null;
  horizon?: TradeHorizon | null;
  isPaperTrade?: boolean;
  thesisNotes?: string | null;
  customReminderIso?: string | null;
  customReminderTitle?: string | null;
}): Promise<{
  trade: OptionsTradeRecord;
  analysisId: string;
  scheduledAlerts: OptionsAlertRecord[];
}> {
  if (!(params.entryFillPrice > 0)) {
    throw new DisciplineGateError("El precio de entrada ejecutado debe ser mayor a 0.");
  }
  if (!(params.contracts >= 1)) {
    throw new DisciplineGateError("La cantidad de contratos debe ser al menos 1.");
  }
  if (!(params.invalidationUnderlyingPrice > 0)) {
    throw new DisciplineGateError(
      "Debes definir un stop técnico (precio de invalidación del subyacente) antes de abrir el trade."
    );
  }

  const resolvedShortStrike =
    params.shortStrike !== null &&
    params.shortStrike !== undefined &&
    Number.isFinite(params.shortStrike) &&
    params.shortStrike > 0
      ? roundTo(params.shortStrike, 4)
      : null;

  const isSpreadRequested =
    params.strategyType === "BEAR_PUT_SPREAD" ||
    params.strategyType === "BULL_CALL_SPREAD" ||
    resolvedShortStrike !== null;

  const direction: TradeDirection =
    params.strategyType === "BEAR_PUT_SPREAD" || params.strategyType === "LONG_PUT"
      ? "BEARISH"
      : params.strategyType === "BULL_CALL_SPREAD" || params.strategyType === "LONG_CALL"
        ? "BULLISH"
        : params.optionType === "PUT"
          ? "BEARISH"
          : "BULLISH";

  const strategyType: OptionsTradeRecord["strategy_type"] = isSpreadRequested
    ? direction === "BEARISH"
      ? "BEAR_PUT_SPREAD"
      : "BULL_CALL_SPREAD"
    : direction === "BEARISH"
      ? "LONG_PUT"
      : "LONG_CALL";

  if (isSpreadRequested) {
    if (resolvedShortStrike === null) {
      throw new DisciplineGateError(
        "Debes indicar el strike vendido (pata corta) para registrar un Vertical Spread."
      );
    }
    if (strategyType === "BEAR_PUT_SPREAD" && !(params.strike > resolvedShortStrike)) {
      throw new DisciplineGateError(
        `En un Bear Put Spread el strike comprado ($${params.strike}) debe ser mayor al strike vendido ($${resolvedShortStrike}).`
      );
    }
    if (strategyType === "BULL_CALL_SPREAD" && !(params.strike < resolvedShortStrike)) {
      throw new DisciplineGateError(
        `En un Bull Call Spread el strike comprado ($${params.strike}) debe ser menor al strike vendido ($${resolvedShortStrike}).`
      );
    }
  }

  const admin = createAdminClient();
  const [riskConfig, coolOff] = await Promise.all([
    getOrInitRiskConfig(params.userId),
    getCircuitBreakerStatus(params.userId),
  ]);

  const now = new Date();
  const nowIso = now.toISOString();
  const cleanSymbol = params.symbol.trim().toUpperCase();

  let dteAtDecision = 14;
  if (params.expirationDate && /^\d{4}-\d{2}-\d{2}$/.test(params.expirationDate)) {
    const todayMs = Date.parse(`${nowIso.slice(0, 10)}T00:00:00Z`);
    const expMs = Date.parse(`${params.expirationDate}T00:00:00Z`);
    if (!Number.isNaN(todayMs) && !Number.isNaN(expMs)) {
      dteAtDecision = Math.max(0, Math.round((expMs - todayMs) / 86_400_000));
    }
  }

  const horizon: TradeHorizon =
    params.horizon ??
    (dteAtDecision <= 2 ? "INTRADAY" : dteAtDecision <= 21 ? "SHORT" : "SWING");

  // Use explicit underlying price if provided, otherwise derive a direction-consistent positive reference
  const underlyingPriceAtEntry =
    params.underlyingPrice && params.underlyingPrice > 0
      ? roundTo(params.underlyingPrice, 4)
      : roundTo(
          params.invalidationUnderlyingPrice * (params.optionType === "CALL" ? 1.03 : 0.97),
          2
        );

  const entryFill = roundTo(params.entryFillPrice, 4);
  const entryLimit =
    params.limitPrice && params.limitPrice > 0 ? roundTo(params.limitPrice, 4) : entryFill;

  const spreadWidth =
    resolvedShortStrike !== null ? Math.abs(params.strike - resolvedShortStrike) : null;
  const rawPt40 = roundToTick(entryFill * 1.4, 0.01);
  const rawPt50 =
    params.targetExitPrice && params.targetExitPrice > entryFill
      ? roundToTick(params.targetExitPrice, 0.01)
      : roundToTick(entryFill * 1.5, 0.01);

  const partialTarget40 =
    spreadWidth !== null && entryFill < spreadWidth
      ? Math.min(rawPt40, roundToTick(spreadWidth * 0.85, 0.01))
      : rawPt40;
  const partialTarget50 =
    spreadWidth !== null && entryFill < spreadWidth
      ? Math.min(rawPt50, roundToTick(spreadWidth * 0.9, 0.01))
      : rawPt50;

  const estimatedRiskPerContract = roundTo(entryFill * 100, 2);
  const totalPlannedRisk = roundTo(estimatedRiskPerContract * params.contracts, 2);

  const noteParts = [
    params.isPaperTrade ? "[Paper Trading]" : null,
    params.thesisNotes?.trim() || null,
    params.targetExitPrice ? `Target IBKR: $${params.targetExitPrice.toFixed(2)}` : null,
  ].filter(Boolean);
  const finalThesisNotes = noteParts.join(" · ");

  const analysisId = randomUUID();
  const { error: analysisErr } = await admin.from("options_chain_analyses").insert({
    id: analysisId,
    user_id: params.userId,
    direction,
    horizon,
    image_storage_path: "",
    image_sha256: "",
    vision_model_used: "agent-direct-ibkr-ocr",
    used_fallback_model: false,
    extraction_confidence: "high",
    extraction_warnings: params.isPaperTrade ? ["Cuenta simulada (Paper Trading)"] : [],
    raw_extracted_json: {
      source: "agent_trade_create",
      symbol: cleanSymbol,
      strategyType,
      optionType: params.optionType,
      strike: params.strike,
      shortStrike: resolvedShortStrike,
      expirationDate: params.expirationDate,
      contracts: params.contracts,
      entryFillPrice: entryFill,
      limitPrice: entryLimit,
      targetExitPrice: params.targetExitPrice ?? null,
      currentOptionPrice: params.currentOptionPrice ?? null,
      isPaperTrade: Boolean(params.isPaperTrade),
    },
    symbol: cleanSymbol,
    underlying_price: underlyingPriceAtEntry,
    expiration_label: params.expirationDate ?? `${dteAtDecision} DTE`,
    expiration_date: params.expirationDate,
    dte_days: dteAtDecision,
    verdict: "AMBER",
    verdict_reasons: ["Registrado directamente desde captura/orden de IBKR vía Colibrí."],
    execution_warnings: coolOff.isCoolOffActive
      ? [`Cool-Off 24h activo al registrar (${coolOff.coolOffReason || "disciplina"})`]
      : [],
    recommended_strategy: strategyType,
    engine_version: "1.2.0",
  });

  if (analysisErr) {
    throw new Error(`No se pudo crear el registro de auditoría del trade: ${analysisErr.message}`);
  }

  const tradeId = randomUUID();
  const { data: insertedTrade, error: tradeErr } = await admin
    .from("options_trades")
    .insert({
      id: tradeId,
      user_id: params.userId,
      analysis_id: analysisId,
      status: "OPEN",
      strategy_type: strategyType,
      direction,
      horizon,
      symbol: cleanSymbol,
      expiration_date: params.expirationDate,
      dte_at_decision: dteAtDecision,
      long_strike: params.strike,
      short_strike: resolvedShortStrike,
      entry_limit_mid: entryLimit,
      entry_fill_price: entryFill,
      contracts_recommended: params.contracts,
      contracts_opened: params.contracts,
      underlying_price_at_entry: underlyingPriceAtEntry,
      invalidation_underlying_price: roundTo(params.invalidationUnderlyingPrice, 4),
      max_risk_usd: riskConfig.max_risk_per_trade_usd,
      estimated_risk_per_contract_usd: estimatedRiskPerContract,
      total_planned_risk_usd: totalPlannedRisk,
      partial_target_price_40: partialTarget40,
      partial_target_price_50: partialTarget50,
      opened_at: nowIso,
      commission_usd: params.commissionUsd ?? 0,
      thesis_notes: finalThesisNotes,
      verdict_at_entry: "AMBER",
      cool_off_override_warning: coolOff.isCoolOffActive,
      last_checked_option_price:
        params.currentOptionPrice !== null && params.currentOptionPrice !== undefined
          ? roundTo(params.currentOptionPrice, 4)
          : null,
      last_checkin_at:
        params.currentOptionPrice !== null && params.currentOptionPrice !== undefined
          ? nowIso
          : null,
    })
    .select("*")
    .single();

  if (tradeErr || !insertedTrade) {
    // Clean up orphaned synthetic analysis row on failure
    await admin
      .from("options_chain_analyses")
      .delete()
      .eq("id", analysisId)
      .eq("user_id", params.userId);
    throw new Error(`No se pudo guardar el trade abierto: ${tradeErr?.message ?? "error"}`);
  }

  const sideSuffix = direction === "BEARISH" ? "P" : "C";
  const strikeLabel = resolvedShortStrike
    ? `${params.strike}/${resolvedShortStrike}${sideSuffix}`
    : `$${params.strike}${sideSuffix}`;
  const mandatoryDrafts = buildOpenTradeAlerts({
    tradeId,
    symbol: cleanSymbol,
    strikeLabel,
    horizon,
    dteAtOpen: dteAtDecision,
    expirationDate: params.expirationDate,
    entryPrice: entryFill,
    invalidationUnderlyingPrice: params.invalidationUnderlyingPrice,
    partialTargetPrice40: partialTarget40,
    partialTargetPrice50: partialTarget50,
    openedAt: now,
  });

  const alertRows = mandatoryDrafts.map((a) => ({
    user_id: params.userId,
    trade_id: tradeId,
    alert_type: a.alertType,
    status: "PENDING" as const,
    scheduled_for: a.scheduledFor,
    title: a.title,
    body: a.body,
    action_url: a.actionUrl,
    metadata: a.metadata,
  }));

  if (
    params.customReminderIso &&
    !Number.isNaN(new Date(params.customReminderIso).getTime())
  ) {
    alertRows.push({
      user_id: params.userId,
      trade_id: tradeId,
      alert_type: "CUSTOM_REMINDER" as AlertType,
      status: "PENDING" as const,
      scheduled_for: new Date(params.customReminderIso).toISOString(),
      title: params.customReminderTitle?.trim() || `Revisar ${cleanSymbol} ${strikeLabel}`,
      body: `Recordatorio para tu trade ${cleanSymbol} ${strikeLabel} (@ $${entryFill.toFixed(2)}, stop $${params.invalidationUnderlyingPrice.toFixed(2)}).`,
      action_url: `/trading?trade=${tradeId}`,
      metadata: { custom: true },
    });
  }

  const { data: insertedAlerts } = await admin
    .from("options_alerts")
    .insert(alertRows)
    .select("*");

  const scheduledAlerts: OptionsAlertRecord[] = (insertedAlerts ?? []).map((r) => ({
    id: String(r.id),
    trade_id: String(r.trade_id),
    alert_type: r.alert_type as AlertType,
    status: r.status as AlertStatus,
    scheduled_for: String(r.scheduled_for),
    title: String(r.title),
    body: String(r.body),
    action_url: String(r.action_url || "/trading"),
    metadata: (r.metadata as Record<string, unknown>) ?? {},
    sent_at: r.sent_at ? String(r.sent_at) : null,
    acknowledged_at: r.acknowledged_at ? String(r.acknowledged_at) : null,
    created_at: String(r.created_at),
  }));

  return {
    trade: mapTradeRow(insertedTrade as Record<string, unknown>, null, null),
    analysisId,
    scheduledAlerts,
  };
}
