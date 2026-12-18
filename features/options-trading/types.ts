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
export type TradeStatus = "OPEN" | "CLOSED" | "DISCARDED";
export type AlertType =
  | "ANTI_THETA_30PCT"
  | "PARTIAL_TAKE_PROFIT"
  | "GAMMA_THETA_RED_ZONE"
  | "DISCARDED_EOD_AUDIT";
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
