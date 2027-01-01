export const AI_FEATURE_SOURCES = [
  "colibri_chat",
  "options_chain_ocr",
  "options_fill_ocr",
  "options_health_advisor",
  "finance_statement_ocr",
  "finance_stewardship_coach",
] as const;

export type AiFeatureSource = (typeof AI_FEATURE_SOURCES)[number];

export const AI_FEATURE_SOURCE_LABELS: Record<AiFeatureSource, string> = {
  colibri_chat: "Colibrí (chat / voz / capturas)",
  options_chain_ocr: "OCR Cadena de opciones",
  options_fill_ocr: "OCR Compras / cotizaciones",
  options_health_advisor: "Asesor rentabilidad trade",
  finance_statement_ocr: "OCR Estados de cuenta / tarjetas",
  finance_stewardship_coach: "Coach y plan financiero IA",
};

export interface GeminiTokenUsage {
  promptTokens: number;
  cachedTokens: number;
  candidatesTokens: number;
  thoughtsTokens: number;
  totalTokens: number;
}

export interface GeminiModelTariff {
  /** Standard uncached input price in USD per 1,000,000 tokens. */
  inputPer1MUsd: number;
  /** Implicit/explicit cached input price in USD per 1,000,000 tokens. */
  cachedInputPer1MUsd: number;
  /** Output (candidates + thoughts) price in USD per 1,000,000 tokens. */
  outputPer1MUsd: number;
}

const MODEL_TARIFFS: Array<{ match: string; tariff: GeminiModelTariff }> = [
  {
    match: "gemini-3.8-flash",
    tariff: { inputPer1MUsd: 0.75, cachedInputPer1MUsd: 0.075, outputPer1MUsd: 3.75 },
  },
  {
    match: "gemini-3.5-flash-lite",
    tariff: { inputPer1MUsd: 0.3, cachedInputPer1MUsd: 0.03, outputPer1MUsd: 2.5 },
  },
  {
    match: "gemini-3.1-flash-lite",
    tariff: { inputPer1MUsd: 0.25, cachedInputPer1MUsd: 0.025, outputPer1MUsd: 1.5 },
  },
  {
    match: "gemini-3-flash",
    tariff: { inputPer1MUsd: 0.5, cachedInputPer1MUsd: 0.05, outputPer1MUsd: 3.0 },
  },
  {
    match: "gemini-3.1-pro",
    tariff: { inputPer1MUsd: 2.0, cachedInputPer1MUsd: 0.2, outputPer1MUsd: 12.0 },
  },
  {
    match: "gemini-2.5-flash-lite",
    tariff: { inputPer1MUsd: 0.1, cachedInputPer1MUsd: 0.03, outputPer1MUsd: 0.4 },
  },
  {
    match: "gemini-2.5-flash",
    tariff: { inputPer1MUsd: 0.3, cachedInputPer1MUsd: 0.03, outputPer1MUsd: 2.5 },
  },
  {
    match: "gemini-2.0-flash-lite",
    tariff: { inputPer1MUsd: 0.075, cachedInputPer1MUsd: 0.01875, outputPer1MUsd: 0.3 },
  },
  {
    match: "gemini-helium",
    tariff: { inputPer1MUsd: 0.5, cachedInputPer1MUsd: 0.05, outputPer1MUsd: 3.0 },
  },
  {
    match: "gemini-4-hydrogen",
    tariff: { inputPer1MUsd: 1.5, cachedInputPer1MUsd: 0.15, outputPer1MUsd: 7.5 },
  },
  {
    match: "gemini-4-neon",
    tariff: { inputPer1MUsd: 3.0, cachedInputPer1MUsd: 0.3, outputPer1MUsd: 15.0 },
  },
];

const DEFAULT_TARIFF: GeminiModelTariff = {
  inputPer1MUsd: 0.3,
  cachedInputPer1MUsd: 0.03,
  outputPer1MUsd: 2.5,
};

export function getGeminiModelTariff(model: string): GeminiModelTariff {
  const normalized = model.trim().toLowerCase().replace(/^google\//, "");
  for (const entry of MODEL_TARIFFS) {
    if (normalized.includes(entry.match)) {
      return entry.tariff;
    }
  }
  return DEFAULT_TARIFF;
}

function clampNonNegativeInt(value: number | undefined | null): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return 0;
  }
  return Math.round(value);
}

export function normalizeGeminiTokenUsage(raw?: {
  promptTokenCount?: number | null;
  cachedContentTokenCount?: number | null;
  candidatesTokenCount?: number | null;
  thoughtsTokenCount?: number | null;
  totalTokenCount?: number | null;
}): GeminiTokenUsage {
  const promptTokens = clampNonNegativeInt(raw?.promptTokenCount);
  const cachedTokens = Math.min(
    promptTokens,
    clampNonNegativeInt(raw?.cachedContentTokenCount)
  );
  const candidatesTokens = clampNonNegativeInt(raw?.candidatesTokenCount);
  const thoughtsTokens = clampNonNegativeInt(raw?.thoughtsTokenCount);
  const computedTotal = promptTokens + candidatesTokens + thoughtsTokens;
  const totalTokens = Math.max(
    clampNonNegativeInt(raw?.totalTokenCount),
    computedTotal
  );

  return {
    promptTokens,
    cachedTokens,
    candidatesTokens,
    thoughtsTokens,
    totalTokens,
  };
}

/**
 * Normalizes Vercel AI SDK (`generateText`) `result.usage` payloads into our
 * unified `GeminiTokenUsage` shape across v5/v6 SDK field naming.
 */
export function normalizeAiSdkTokenUsage(raw?: {
  inputTokens?: number | null;
  outputTokens?: number | null;
  totalTokens?: number | null;
  cachedInputTokens?: number | null;
  reasoningTokens?: number | null;
  inputTokenDetails?: { cacheReadTokens?: number | null } | null;
  outputTokenDetails?: {
    textTokens?: number | null;
    reasoningTokens?: number | null;
  } | null;
}): GeminiTokenUsage {
  const promptTokens = clampNonNegativeInt(raw?.inputTokens);
  const cachedTokens = Math.min(
    promptTokens,
    clampNonNegativeInt(
      raw?.inputTokenDetails?.cacheReadTokens ?? raw?.cachedInputTokens
    )
  );
  const thoughtsTokens = clampNonNegativeInt(
    raw?.outputTokenDetails?.reasoningTokens ?? raw?.reasoningTokens
  );
  const rawOutput = clampNonNegativeInt(raw?.outputTokens);
  const explicitTextOutput = clampNonNegativeInt(
    raw?.outputTokenDetails?.textTokens
  );
  const candidatesTokens =
    explicitTextOutput > 0
      ? explicitTextOutput
      : Math.max(0, rawOutput - thoughtsTokens);
  const computedTotal = promptTokens + candidatesTokens + thoughtsTokens;
  const totalTokens = Math.max(
    clampNonNegativeInt(raw?.totalTokens),
    computedTotal
  );

  return {
    promptTokens,
    cachedTokens,
    candidatesTokens,
    thoughtsTokens,
    totalTokens,
  };
}

export function roundUsd6(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.round(value * 1_000_000) / 1_000_000;
}

/**
 * Estimates real USD cost for a single Gemini API call.
 * Per @google/genai UsageMetadata, promptTokens already includes cachedTokens.
 */
export function estimateGeminiCostUsd(
  usage: GeminiTokenUsage,
  model: string
): number {
  const tariff = getGeminiModelTariff(model);
  const cachedTokens = Math.min(usage.promptTokens, Math.max(0, usage.cachedTokens));
  const uncachedInputTokens = Math.max(0, usage.promptTokens - cachedTokens);
  const outputTokens =
    Math.max(0, usage.candidatesTokens) + Math.max(0, usage.thoughtsTokens);

  const usd =
    (uncachedInputTokens / 1_000_000) * tariff.inputPer1MUsd +
    (cachedTokens / 1_000_000) * tariff.cachedInputPer1MUsd +
    (outputTokens / 1_000_000) * tariff.outputPer1MUsd;

  return roundUsd6(usd);
}

export function estimateCacheSavingsUsd(
  usage: GeminiTokenUsage,
  model: string
): number {
  const tariff = getGeminiModelTariff(model);
  const cachedTokens = Math.min(usage.promptTokens, Math.max(0, usage.cachedTokens));
  const deltaPer1M = Math.max(0, tariff.inputPer1MUsd - tariff.cachedInputPer1MUsd);
  return roundUsd6((cachedTokens / 1_000_000) * deltaPer1M);
}

export interface CreditBudgetSummary {
  budgetUsd: number | null;
  spentSinceStartUsd: number;
  spentSinceStartLocal: number;
  remainingUsd: number | null;
  remainingLocal: number | null;
  usedPct: number | null;
  estimatedMonthlyBurnUsd: number;
  estimatedMonthlyBurnLocal: number;
  burnRateDailyUsd: number;
  projectedDaysRemaining: number | null;
  projectedMonthsRemaining: number | null;
}

export function computeCreditBudgetSummary(input: {
  budgetUsd: number | null;
  spentSinceStartUsd: number;
  spentLast30dUsd: number;
  usdToLocalRate?: number;
}): CreditBudgetSummary {
  const rate =
    input.usdToLocalRate && input.usdToLocalRate > 0 ? input.usdToLocalRate : 1;
  const spentSinceStartUsd = roundUsd6(input.spentSinceStartUsd);
  const spentSinceStartLocal = Math.round(spentSinceStartUsd * rate * 100) / 100;
  const estimatedMonthlyBurnUsd = roundUsd6(input.spentLast30dUsd);
  const estimatedMonthlyBurnLocal =
    Math.round(estimatedMonthlyBurnUsd * rate * 100) / 100;
  const burnRateDailyUsd = roundUsd6(estimatedMonthlyBurnUsd / 30);

  if (input.budgetUsd === null || !Number.isFinite(input.budgetUsd)) {
    return {
      budgetUsd: null,
      spentSinceStartUsd,
      spentSinceStartLocal,
      remainingUsd: null,
      remainingLocal: null,
      usedPct: null,
      estimatedMonthlyBurnUsd,
      estimatedMonthlyBurnLocal,
      burnRateDailyUsd,
      projectedDaysRemaining: null,
      projectedMonthsRemaining: null,
    };
  }

  const budgetUsd = Math.max(0, Math.round(input.budgetUsd * 100) / 100);
  const remainingUsd = Math.max(0, roundUsd6(budgetUsd - spentSinceStartUsd));
  const remainingLocal = Math.round(remainingUsd * rate * 100) / 100;
  const usedPct =
    budgetUsd > 0
      ? Math.min(100, Math.round((spentSinceStartUsd / budgetUsd) * 1000) / 10)
      : 0;
  const projectedDaysRemaining =
    burnRateDailyUsd > 0 && remainingUsd > 0
      ? Math.max(1, Math.round(remainingUsd / burnRateDailyUsd))
      : null;
  const projectedMonthsRemaining =
    estimatedMonthlyBurnUsd > 0 && remainingUsd > 0
      ? Math.round((remainingUsd / estimatedMonthlyBurnUsd) * 10) / 10
      : null;

  return {
    budgetUsd,
    spentSinceStartUsd,
    spentSinceStartLocal,
    remainingUsd,
    remainingLocal,
    usedPct,
    estimatedMonthlyBurnUsd,
    estimatedMonthlyBurnLocal,
    burnRateDailyUsd,
    projectedDaysRemaining,
    projectedMonthsRemaining,
  };
}

export function formatUsd(amountUsd: number, maxDecimals = 4): string {
  if (!Number.isFinite(amountUsd)) return "$0.00";
  const abs = Math.abs(amountUsd);
  const decimals = abs >= 1 ? 2 : abs >= 0.01 ? 3 : maxDecimals;
  return `$${amountUsd.toFixed(decimals)}`;
}

export function formatLocalCurrency(
  amountUsd: number,
  rate: number,
  currencyCode: string
): string {
  const safeRate = Number.isFinite(rate) && rate > 0 ? rate : 1;
  const code = currencyCode.trim().toUpperCase() || "USD";
  if (code === "USD" || safeRate === 1) {
    return formatUsd(amountUsd);
  }
  const local = amountUsd * safeRate;
  const decimals = Math.abs(local) >= 1 ? 2 : 3;
  if (code === "GTQ" || code === "Q") return `Q${local.toFixed(decimals)}`;
  if (code === "MXN") return `MX$${local.toFixed(decimals)}`;
  return `${code} ${local.toFixed(decimals)}`;
}
