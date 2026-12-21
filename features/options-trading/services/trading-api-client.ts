import type {
  ChartFacts,
  CombinedVerdict,
  ExtractedExecutionFill,
  FillReconciliationResult,
  NormalizedOptionsChain,
  QuantEvaluationResult,
  SetupUserInputs,
  SizingMode,
  TradeDirection,
  TradeHealthAiAdvice,
  TradeHealthEvaluation,
  TradeHorizon,
} from "../types";
import type {
  DisciplineSummaryStats,
  OptionsAlertRecord,
  OptionsTradeCheckinRecord,
  OptionsTradeExecutionRecord,
  OptionsTradeRecord,
  RiskConfigRecord,
} from "./trading-repository";
import type { CircuitBreakerStatus } from "./circuit-breaker";
import type { ChartAnalysisRecord } from "./chart-repository";

export interface ChartAnalysisApiResponse {
  chartAnalysis: ChartAnalysisRecord;
  auditIssues?: Record<string, string[]>;
}

export interface AnalyzeApiResponse {
  analysisId: string;
  imageStoragePath: string;
  imageSignedUrl: string | null;
  visionMeta: {
    modelUsed: string;
    usedFallbackModel: boolean;
    fallbackReason: string | null;
    extractionConfidence: "high" | "medium" | "low";
    ocrNotes: string[];
    normalizationWarnings: string[];
  };
  chain: NormalizedOptionsChain;
  evaluation: QuantEvaluationResult;
  chartAnalysisId: string | null;
  combinedVerdict: CombinedVerdict | null;
}

export interface TradesApiResponse {
  trades: OptionsTradeRecord[];
  stats: DisciplineSummaryStats;
  circuitBreaker: CircuitBreakerStatus;
}

export interface RiskConfigApiResponse {
  config: RiskConfigRecord;
  circuitBreaker: CircuitBreakerStatus;
}

export interface AlertsApiResponse {
  alerts: OptionsAlertRecord[];
}

export interface FillOcrApiResponse {
  execution: OptionsTradeExecutionRecord;
  extracted: ExtractedExecutionFill;
  reconciliation: FillReconciliationResult;
  imageSignedUrl: string | null;
  visionMeta: {
    modelUsed: string;
    usedFallbackModel: boolean;
    fallbackReason: string | null;
    extractionConfidence: "high" | "medium" | "low";
  };
}

export interface TradeRecheckApiResponse {
  checkin: OptionsTradeCheckinRecord;
  health: TradeHealthEvaluation;
  aiAdvice: TradeHealthAiAdvice | null;
  extractedQuote: ExtractedExecutionFill | null;
}

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const payload = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(payload.error || `Error HTTP ${res.status}`);
  }
  return payload;
}

export async function analyzeOptionsScreenshot(params: {
  file: File;
  direction: TradeDirection;
  horizon: TradeHorizon;
  chartAnalysisId?: string | null;
}): Promise<AnalyzeApiResponse> {
  const form = new FormData();
  form.append("image", params.file);
  form.append("direction", params.direction);
  form.append("horizon", params.horizon);
  if (params.chartAnalysisId) form.append("chartAnalysisId", params.chartAnalysisId);

  const res = await fetch("/api/trading/analyze", {
    method: "POST",
    body: form,
  });
  return parseJsonOrThrow<AnalyzeApiResponse>(res);
}

export async function analyzeChartScreenshots(params: {
  signal: File;
  context?: File | null;
  market?: File | null;
  inputs: SetupUserInputs;
}): Promise<ChartAnalysisApiResponse> {
  const form = new FormData();
  form.append("signal", params.signal);
  if (params.context) form.append("context", params.context);
  if (params.market) form.append("market", params.market);
  form.append("signalCandleClosed", String(params.inputs.signalCandleClosed));
  form.append("eventWithinOptionLife", String(params.inputs.eventWithinOptionLife));
  const res = await fetch("/api/trading/charts", { method: "POST", body: form });
  return parseJsonOrThrow<ChartAnalysisApiResponse>(res);
}

export async function confirmChartAnalysis(
  chartAnalysisId: string,
  body: { facts: ChartFacts[]; userInputs: SetupUserInputs }
): Promise<ChartAnalysisApiResponse> {
  const res = await fetch(`/api/trading/charts/${chartAnalysisId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return parseJsonOrThrow<ChartAnalysisApiResponse>(res);
}

export async function fetchTradesAndBreaker(): Promise<TradesApiResponse> {
  const res = await fetch("/api/trading/trades", { cache: "no-store" });
  return parseJsonOrThrow<TradesApiResponse>(res);
}

export async function fetchRiskConfig(): Promise<RiskConfigApiResponse> {
  const res = await fetch("/api/trading/risk-config", { cache: "no-store" });
  return parseJsonOrThrow<RiskConfigApiResponse>(res);
}

export async function saveRiskConfig(patch: {
  account_equity_usd?: number;
  max_risk_per_trade_usd?: number;
  max_daily_loss_usd?: number;
  max_weekly_loss_usd?: number;
  max_losing_trades_per_day?: number;
  cool_off_hours?: number;
  sizing_mode?: SizingMode;
  max_contracts_hard_limit?: number;
  panic_lock_enabled?: boolean;
  rules_notes?: string;
}): Promise<RiskConfigApiResponse> {
  const res = await fetch("/api/trading/risk-config", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });
  return parseJsonOrThrow<RiskConfigApiResponse>(res);
}

export async function submitTradeDecision(body: {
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
  const res = await fetch("/api/trading/trades", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return parseJsonOrThrow(res);
}

export async function patchOptionsTrade(
  tradeId: string,
  body: {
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
  }
): Promise<{
  trade: OptionsTradeRecord;
  alertsCreated?: number;
  circuitBreakerTripped: boolean;
  circuitBreaker: CircuitBreakerStatus;
}> {
  const res = await fetch(`/api/trading/trades/${tradeId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return parseJsonOrThrow(res);
}

export async function extractFillFromScreenshot(
  tradeId: string,
  file: File
): Promise<FillOcrApiResponse> {
  const form = new FormData();
  form.append("image", file);
  const res = await fetch(`/api/trading/trades/${tradeId}/fill-ocr`, {
    method: "POST",
    body: form,
  });
  return parseJsonOrThrow<FillOcrApiResponse>(res);
}

export async function fetchTradeCheckins(
  tradeId: string
): Promise<{ checkins: OptionsTradeCheckinRecord[] }> {
  const res = await fetch(`/api/trading/trades/${tradeId}/recheck`, { cache: "no-store" });
  return parseJsonOrThrow(res);
}

export async function submitTradeRecheck(
  tradeId: string,
  payload: {
    currentOptionPrice?: number;
    currentUnderlyingPrice?: number | null;
    userNote?: string;
    file?: File | null;
  }
): Promise<TradeRecheckApiResponse> {
  if (payload.file) {
    const form = new FormData();
    form.append("image", payload.file);
    if (payload.currentOptionPrice !== undefined) {
      form.append("currentOptionPrice", String(payload.currentOptionPrice));
    }
    if (payload.currentUnderlyingPrice !== undefined && payload.currentUnderlyingPrice !== null) {
      form.append("currentUnderlyingPrice", String(payload.currentUnderlyingPrice));
    }
    if (payload.userNote) {
      form.append("userNote", payload.userNote);
    }
    const res = await fetch(`/api/trading/trades/${tradeId}/recheck`, {
      method: "POST",
      body: form,
    });
    return parseJsonOrThrow<TradeRecheckApiResponse>(res);
  }

  const res = await fetch(`/api/trading/trades/${tradeId}/recheck`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      currentOptionPrice: payload.currentOptionPrice,
      currentUnderlyingPrice: payload.currentUnderlyingPrice ?? null,
      userNote: payload.userNote ?? "",
    }),
  });
  return parseJsonOrThrow<TradeRecheckApiResponse>(res);
}

export async function fetchTradingAlerts(): Promise<AlertsApiResponse> {
  const res = await fetch("/api/trading/alerts", { cache: "no-store" });
  return parseJsonOrThrow<AlertsApiResponse>(res);
}

export async function createCustomReminder(body: {
  tradeId: string;
  scheduledFor: string;
  title: string;
  body?: string;
}): Promise<{ alert: OptionsAlertRecord }> {
  const res = await fetch("/api/trading/alerts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return parseJsonOrThrow(res);
}

export async function acknowledgeTradingAlert(
  alertId: string,
  status: "ACKNOWLEDGED" | "DISMISSED"
): Promise<void> {
  const res = await fetch("/api/trading/alerts", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ alertId, status }),
  });
  await parseJsonOrThrow(res);
}

export async function deleteTradingAlert(alertId: string): Promise<void> {
  const res = await fetch(`/api/trading/alerts?alertId=${encodeURIComponent(alertId)}`, {
    method: "DELETE",
  });
  await parseJsonOrThrow(res);
}
