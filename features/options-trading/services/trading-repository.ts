import { createHash, randomUUID } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import type {
  AlertStatus,
  AlertType,
  ComputedContractMetrics,
  NormalizedOptionsChain,
  QuantEvaluationResult,
  SizingMode,
  TradeDirection,
  TradeHorizon,
  TradeStatus,
  TrafficVerdict,
  VerticalSpreadSuggestion,
} from "../types";
import type { OptionsChainWire } from "../schemas/vision-schema";
import { computePositionSizing } from "../engine/position-sizing";
import { buildDiscardedAuditAlert, buildOpenTradeAlerts } from "../engine/market-schedule";
import { roundTo } from "../engine/number-normalizer";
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

export interface DisciplineSummaryStats {
  openCount: number;
  closedCount: number;
  winCount: number;
  lossCount: number;
  netRealizedPnlUsd: number;
  discardedCount: number;
  discardedAuditedCount: number;
  totalMoneySavedUsd: number;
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
}): Promise<{ analysisId: string }> {
  const admin = createAdminClient();
  const analysisId = params.analysisId ?? randomUUID();

  const { error: analysisErr } = await admin.from("options_chain_analyses").insert({
    id: analysisId,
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

function mapTradeRow(row: Record<string, unknown>, signedUrl: string | null): OptionsTradeRecord {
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
  };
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
      analysis:options_chain_analyses(image_storage_path)
    `
    )
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    throw new Error(`Error cargando bitácora de opciones: ${error.message}`);
  }

  const rows = (data ?? []) as Array<
    Record<string, unknown> & { analysis?: { image_storage_path?: string } | null }
  >;

  // Generate signed URLs in parallel only for rows that actually have stored captures
  const signedUrls = await Promise.all(
    rows.map((r) => createCaptureSignedUrl(r.analysis?.image_storage_path ?? ""))
  );

  const trades = rows.map((r, i) => mapTradeRow(r, signedUrls[i]));

  const stats: DisciplineSummaryStats = {
    openCount: 0,
    closedCount: 0,
    winCount: 0,
    lossCount: 0,
    netRealizedPnlUsd: 0,
    discardedCount: 0,
    discardedAuditedCount: 0,
    totalMoneySavedUsd: 0,
  };

  for (const t of trades) {
    if (t.status === "OPEN") {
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

  return { trades, stats };
}

export async function createOptionsTrade(params: {
  userId: string;
  analysisId: string;
  action: "OPEN" | "DISCARDED";
  useVerticalSpread?: boolean;
  invalidationUnderlyingPrice?: number;
  contractsOpened?: number;
  entryFillPrice?: number;
  thesisNotes?: string;
  discardReason?: string;
  emotionScore?: number | null;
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

  // Server-enforced Circuit Breaker check for OPEN trades (DISCARDED always allowed)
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

  const now = new Date();
  const tradeId = randomUUID();

  if (params.action === "OPEN") {
    if (verdict === "RED") {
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
      maxRiskUsd: config.max_risk_per_trade_usd,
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
        `Contratos permitidos para tu riesgo ($${config.max_risk_per_trade_usd}): entre 1 y ${sizing.recommendedContracts}.`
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
        max_risk_usd: config.max_risk_per_trade_usd,
        estimated_risk_per_contract_usd: sizing.estimatedRiskPerContractUsd,
        total_planned_risk_usd: totalPlannedRisk,
        partial_target_price_40: sizing.partialTargetPrice40,
        partial_target_price_50: sizing.partialTargetPrice50,
        opened_at: now.toISOString(),
        thesis_notes: (params.thesisNotes ?? "").trim(),
        emotion_score: params.emotionScore ?? null,
        verdict_at_entry: verdict,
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
      partialTargetPrice40: sizing.partialTargetPrice40,
      partialTargetPrice50: sizing.partialTargetPrice50,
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
      trade: mapTradeRow(inserted as Record<string, unknown>, signedUrl),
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
    trade: mapTradeRow(inserted as Record<string, unknown>, signedUrl),
    alertsCreated: alertErr ? 0 : 1,
    circuitBreaker,
  };
}

export async function updateOptionsTrade(params: {
  userId: string;
  tradeId: string;
  action: "TAKE_PARTIAL" | "CLOSE" | "AUDIT_DISCARDED";
  partialContractsClosed?: number;
  partialExitPrice?: number;
  stopMovedToBreakeven?: boolean;
  exitPrice?: number;
  realizedPnlUsd?: number;
  closeReason?: string;
  lessonNotes?: string;
  discardEodOptionPrice?: number;
  discardMoneySavedUsd?: number;
}): Promise<{
  trade: OptionsTradeRecord;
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

  const nowIso = new Date().toISOString();
  const signedUrl = await createCaptureSignedUrl(
    (existing.analysis as { image_storage_path?: string } | null)?.image_storage_path ?? ""
  );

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
      trade: mapTradeRow(updated as Record<string, unknown>, signedUrl),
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
      trade: mapTradeRow(updated as Record<string, unknown>, signedUrl),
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
    trade: mapTradeRow(updated as Record<string, unknown>, signedUrl),
    circuitBreakerTripped: false,
    circuitBreaker: await getCircuitBreakerStatus(params.userId),
  };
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
