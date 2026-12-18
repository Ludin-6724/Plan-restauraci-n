export type TradeDirection = "BULLISH" | "BEARISH";
export type TradeHorizon = "INTRADAY" | "SHORT" | "SWING";
export type OptionSide = "CALL" | "PUT";
export type TrafficVerdict = "RED" | "AMBER" | "GREEN";
export type RecommendedStrategy =
  | "BLOCKED"
  | "LONG_CALL"
  | "LONG_PUT"
  | "BULL_CALL_SPREAD"
  | "BEAR_PUT_SPREAD";

export type BrokerLayout = "IBKR_DESKTOP" | "IBKR_TWS_CLASSIC" | "UNKNOWN";
export type ExtractionConfidence = "high" | "medium" | "low";
export type SizingMode = "stop_estimated" | "full_premium";
export type TradeStatus = "PLANNED" | "OPEN" | "CLOSED" | "DISCARDED";
export type AlertType =
  | "TICKET_FILL_CHECK"
  | "ANTI_THETA_30PCT"
  | "PARTIAL_TAKE_PROFIT"
  | "GAMMA_THETA_RED_ZONE"
  | "DISCARDED_EOD_AUDIT"
  | "CUSTOM_REMINDER";
export type AlertStatus =
  | "PENDING"
  | "PROCESSING"
  | "SENT"
  | "ACKNOWLEDGED"
  | "DISMISSED"
  | "CANCELLED"
  | "FAILED";

export interface OptionLegRaw {
  bid: number;
  ask: number;
  last: number | null;
  delta: number;
  theta: number;
  gamma: number | null;
  vega: number | null;
}

export interface StrikeRowRaw {
  strike: number;
  call: OptionLegRaw | null;
  put: OptionLegRaw | null;
}

export interface NormalizedOptionsChain {
  brokerLayout: BrokerLayout;
  symbol: string;
  underlyingPrice: number;
  vwap: number | null;
  expirationLabel: string;
  expirationDate: string | null; // YYYY-MM-DD
  dteDays: number;
  ivGeneralPct: number | null;
  ivSeriesPct: number | null;
  ivRank52w: number | null;
  ivPercentile52w: number | null;
  isDelayedData?: boolean | null;
  extractionConfidence: ExtractionConfidence;
  ocrNotes: string[];
  normalizationWarnings: string[];
  rows: StrikeRowRaw[];
}

export interface ComputedContractMetrics {
  optionType: OptionSide;
  strike: number;
  bid: number;
  ask: number;
  last: number | null;
  delta: number;
  theta: number;
  gamma: number | null;
  vega: number | null;
  isQuotable: boolean;
  midPrice: number;
  limitOrderPrice: number;
  spreadAbs: number;
  spreadPct: number;
  intrinsicValue: number;
  extrinsicValue: number;
  /** Raw |theta| / |delta| in underlying USD move required per day ($/day). */
  thetaDeltaRatioRaw: number;
  /** Scale-invariant daily underlying breakeven move: (|theta| / (|delta| * S)) * 100 (%/day). */
  thetaDeltaNorm100: number;
  /** Daily theta decay as percentage of option mid price: (|theta| / mid) * 100 (%/day). */
  dailyThetaBurnPct: number;
  breakevenPrice: number;
  /** Positive percentage move in trade direction required by expiration. */
  breakevenMovePct: number;
  /** Share of 1-sigma 1-day implied move consumed by one day of theta, or null if IV missing. */
  thetaShareOf1dMovePct: number | null;
}

export interface VerdictReason {
  code:
    | "NO_QUOTABLE_CONTRACTS"
    | "LOW_DTE_HIGH_IV"
    | "DTE_INCOMPATIBLE_WITH_HORIZON"
    | "SEVERE_THETA_DRAG"
    | "SEVERE_THETA_BURN"
    | "ILLIQUID_SPREAD"
    | "HIGH_IV_CRUSH_RISK"
    | "MODERATE_THETA_DRAG"
    | "MODERATE_THETA_BURN"
    | "DTE_BELOW_IDEAL"
    | "MODERATE_SPREAD"
    | "DELTA_OUT_OF_BAND"
    | "OPTIMAL_STRUCTURE";
  severity: TrafficVerdict;
  title: string;
  detail: string;
}

export interface ExecutionWarning {
  code:
    | "DELAYED_DATA"
    | "EXTENDED_ABOVE_VWAP"
    | "EXTENDED_BELOW_VWAP"
    | "LOW_OCR_CONFIDENCE"
    | "MISSING_IV_METRICS";
  title: string;
  detail: string;
}

export interface VerticalSpreadSuggestion {
  strategyType: "BULL_CALL_SPREAD" | "BEAR_PUT_SPREAD";
  longLeg: ComputedContractMetrics;
  shortLeg: ComputedContractMetrics;
  width: number;
  netDebitPerShare: number;
  netDebitUsd: number;
  maxProfitPerShare: number;
  maxProfitUsd: number;
  rewardToRiskRatio: number;
  netDelta: number;
  netTheta: number;
  netVega: number | null;
  netGamma: number | null;
  combinedSpreadAbs: number;
  breakevenPrice: number;
  costReductionPct: number;
  thetaReductionPct: number;
  vegaReductionPct: number | null;
  narrowChainWarning: string | null;
}

export interface QuantEvaluationResult {
  engineVersion: string;
  direction: TradeDirection;
  horizon: TradeHorizon;
  verdict: TrafficVerdict;
  recommendedStrategy: RecommendedStrategy;
  reasons: VerdictReason[];
  executionWarnings: ExecutionWarning[];
  vwapDistancePct: number | null;
  expected1dMovePct: number | null;
  optimalContract: ComputedContractMetrics | null;
  verticalSpread: VerticalSpreadSuggestion | null;
  verticalSpreadUnavailableReason: string | null;
  allCalls: ComputedContractMetrics[];
  allPuts: ComputedContractMetrics[];
}

export interface PositionSizingInput {
  direction: TradeDirection;
  underlyingPrice: number;
  invalidationUnderlyingPrice: number;
  entryMidPrice: number;
  netDelta: number;
  netGamma: number;
  spreadSlippageBuffer: number;
  maxRiskUsd: number;
  sizingMode: SizingMode;
  maxContractsHardLimit: number;
}

export interface PositionSizingResult {
  valid: boolean;
  validationError: string | null;
  underlyingDistanceAbs: number;
  underlyingDistancePct: number;
  estimatedRiskPerContractUsd: number;
  maxLossPerContractUsd: number;
  recommendedContracts: number;
  totalEstimatedRiskUsd: number;
  totalCapitalAtRiskUsd: number;
  partialTargetPrice40: number;
  partialTargetPrice50: number;
}

export interface ScheduledAlertDraft {
  alertType: AlertType;
  scheduledFor: string; // ISO-8601 UTC timestamp
  title: string;
  body: string;
  actionUrl: string;
  metadata: Record<string, unknown>;
}

export interface EntryGreeksSnapshot {
  delta: number;
  theta: number;
  gamma: number | null;
  vega: number | null;
  ivSeriesPct: number | null;
  ivPercentile52w: number | null;
  breakevenPrice: number;
  midPrice: number;
  spreadAbs: number;
}

export type ExecutionOrderType = "LMT" | "MKT" | "STP" | "UNKNOWN";
export type ExecutionScreenshotType =
  | "ORDER_CONFIRMATION"
  | "TRADE_LOG"
  | "PORTFOLIO_POSITION"
  | "OPTION_QUOTE"
  | "UNKNOWN";

export interface ExtractedExecutionFill {
  screenshotType: ExecutionScreenshotType;
  symbol: string | null;
  optionType: OptionSide | null;
  strike: number | null;
  shortStrike: number | null;
  expirationLabel: string | null;
  expirationDate: string | null; // YYYY-MM-DD
  action: "BUY" | "SELL" | null;
  quantity: number | null;
  avgFillPrice: number | null;
  currentMarkPrice: number | null;
  bid: number | null;
  ask: number | null;
  underlyingPrice: number | null;
  commissionUsd: number | null;
  orderType: ExecutionOrderType;
  delta: number | null;
  theta: number | null;
  ivPct: number | null;
  unrealizedPnlUsd: number | null;
  fillTimestampLabel: string | null;
  extractionConfidence: ExtractionConfidence;
  ocrNotes: string[];
  normalizationWarnings: string[];
}

export interface ReconciliationWarning {
  code:
    | "SYMBOL_MISMATCH"
    | "SIDE_MISMATCH"
    | "STRIKE_MISMATCH"
    | "EXPIRATION_MISMATCH"
    | "MARKET_ORDER_USED"
    | "CHASED_ASK_SLIPPAGE"
    | "OVERSIZED_FILL"
    | "MISSING_FILL_PRICE"
    | "MISSING_QUANTITY"
    | "LOW_OCR_CONFIDENCE";
  severity: "RED" | "AMBER";
  title: string;
  detail: string;
}

export interface FillReconciliationResult {
  hasBlockingMismatch: boolean;
  isSymbolMatch: boolean;
  isSideMatch: boolean;
  isStrikeMatch: boolean;
  isExpirationMatch: boolean;
  resolvedFillPrice: number;
  resolvedContracts: number;
  resolvedCommissionUsd: number;
  slippagePerShare: number;
  slippagePct: number;
  slippageTotalUsd: number;
  updatedPartialTarget40: number;
  updatedPartialTarget45: number;
  updatedPartialTarget50: number;
  updatedRiskPerContractUsd: number;
  updatedTotalPlannedRiskUsd: number;
  exceedsMaxRisk: boolean;
  warnings: ReconciliationWarning[];
}

export type TradeHealthAction =
  | "EXIT_STOP_HIT"
  | "EXIT_OR_ROLL_RED_ZONE"
  | "EXIT_ANTI_THETA"
  | "TAKE_PARTIAL_NOW"
  | "TRAIL_OR_PROTECT"
  | "HOLD_WITH_CAUTION"
  | "HOLD_ON_PLAN";

export interface TradeHealthMetrics {
  entryPrice: number;
  currentOptionPrice: number;
  contractsOpened: number;
  remainingContracts: number;
  unrealizedPnlPerShare: number;
  unrealizedPnlPct: number;
  unrealizedPnlUsd: number;
  realizedPartialPnlUsd: number;
  totalCombinedPnlUsd: number;
  partialTargetPrice40: number;
  partialTargetPrice45: number;
  partialTargetPrice50: number;
  progressToPartial45Pct: number;
  upsideToTarget45Usd: number;
  invalidationUnderlyingPrice: number | null;
  currentUnderlyingPrice: number | null;
  isStopBreached: boolean;
  distanceToStopPct: number | null;
  estimatedDownsideToStopUsd: number;
  forwardRewardToRisk: number | null;
  remainingDte: number;
  elapsedMarketMinutes: number;
  antiThetaLimitMinutes: number;
  antiThetaElapsedPct: number;
  effectiveTheta: number | null;
  currentDailyThetaBurnPct: number | null;
  breakevenPrice: number | null;
  distanceToBreakevenPct: number | null;
}

export interface TradeHealthEvaluation {
  action: TradeHealthAction;
  severity: TrafficVerdict;
  isStillProfitableForward: boolean;
  headline: string;
  deterministicSummary: string;
  reasons: string[];
  twsRuleChecklist: string[];
  metrics: TradeHealthMetrics;
}

export interface TradeHealthAiAdvice {
  headline: string;
  isStillProfitable: boolean;
  verdictSummary: string;
  keyReasons: string[];
  twsNextSteps: string[];
  disciplineWarning: string | null;
}
