import type {
  NormalizedOptionsChain,
  QuantEvaluationResult,
  SizingMode,
  TradeDirection,
  TradeHorizon,
} from "../types";
import type {
  DisciplineSummaryStats,
  OptionsAlertRecord,
  OptionsTradeRecord,
  RiskConfigRecord,
} from "./trading-repository";
import type { CircuitBreakerStatus } from "./circuit-breaker";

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
}): Promise<AnalyzeApiResponse> {
  const form = new FormData();
  form.append("image", params.file);
  form.append("direction", params.direction);
  form.append("horizon", params.horizon);

  const res = await fetch("/api/trading/analyze", {
    method: "POST",
    body: form,
  });
  return parseJsonOrThrow<AnalyzeApiResponse>(res);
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
  }
): Promise<{
  trade: OptionsTradeRecord;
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

export async function fetchTradingAlerts(): Promise<AlertsApiResponse> {
  const res = await fetch("/api/trading/alerts", { cache: "no-store" });
  return parseJsonOrThrow<AlertsApiResponse>(res);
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
