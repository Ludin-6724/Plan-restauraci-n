import { createAdminClient } from "@/lib/supabase/admin";
import { getGeminiModel, isGeminiConfigured } from "@/lib/gemini/client";
import type { AiRequestUsageMeta } from "../types/envelope";
import {
  AI_FEATURE_SOURCE_LABELS,
  computeCreditBudgetSummary,
  estimateCacheSavingsUsd,
  formatUsd,
  roundUsd6,
  type AiFeatureSource,
  type CreditBudgetSummary,
} from "../utils/usage-pricing";

export interface AiUsageDashboardData {
  apiKeyConfigured: boolean;
  configuredModel: string;
  budgetUsd: number | null;
  budgetStartDate: string;
  usdToLocalRate: number;
  localCurrencyCode: string;
  billingProjectLabel: string;
  budget: CreditBudgetSummary;
  today: {
    requests: number;
    costUsd: number;
    totalTokens: number;
  };
  last30d: {
    requests: number;
    costUsd: number;
    costLocal: number;
    promptTokens: number;
    cachedTokens: number;
    totalTokens: number;
    cacheHitPct: number;
    cacheSavingsUsd: number;
    avgLatencyMs: number;
    avgCostPerRequestUsd: number;
  };
  allTime: {
    requests: number;
    costUsd: number;
  };
  dailySeries: Array<{
    date: string;
    requests: number;
    totalTokens: number;
    costUsd: number;
  }>;
  byModel: Array<{
    label: string;
    requests: number;
    totalTokens: number;
    costUsd: number;
  }>;
  byFeature: Array<{
    source: string;
    label: string;
    requests: number;
    totalTokens: number;
    costUsd: number;
  }>;
}

export interface CompactAiSpendSummary {
  todayRequests: number;
  todayCostUsd: number;
  last30dRequests: number;
  last30dCostUsd: number;
  cacheHitPct: number;
  budgetUsd: number | null;
  remainingUsd: number | null;
  localCurrencyCode: string;
  usdToLocalRate: number;
  promptLine: string;
}

/**
 * Silent, non-blocking append-only telemetry writer meant to run inside `after()`.
 */
export async function logAiUsageSafely(params: {
  userId: string;
  status: "ok" | "error" | "timeout" | "parse_error";
  featureSource?: AiFeatureSource;
  conversationAction?: string | null;
  operationsCount?: number;
  usage?: Partial<AiRequestUsageMeta>;
  hasImage?: boolean;
}): Promise<void> {
  try {
    const admin = createAdminClient();
    await admin.from("ai_usage_logs").insert({
      user_id: params.userId,
      feature_source: params.featureSource ?? "colibri_chat",
      model: params.usage?.model || getGeminiModel(),
      used_fallback: Boolean(params.usage?.usedFallback),
      status: params.status,
      conversation_action: params.conversationAction ?? null,
      operations_count: Math.max(0, params.operationsCount ?? 0),
      prompt_tokens: Math.max(0, params.usage?.promptTokens ?? 0),
      cached_tokens: Math.max(0, params.usage?.cachedTokens ?? 0),
      candidates_tokens: Math.max(0, params.usage?.candidatesTokens ?? 0),
      thoughts_tokens: Math.max(0, params.usage?.thoughtsTokens ?? 0),
      total_tokens: Math.max(0, params.usage?.totalTokens ?? 0),
      estimated_cost_usd: roundUsd6(params.usage?.estimatedCostUsd ?? 0),
      latency_ms: Math.max(0, Math.round(params.usage?.latencyMs ?? 0)),
      has_image: Boolean(params.hasImage),
    });
  } catch (err) {
    console.warn(
      "[ai-agent] telemetry insert skipped:",
      err instanceof Error ? err.message : "unknown"
    );
  }
}

export async function getAiUsageDashboardData(
  userId: string
): Promise<AiUsageDashboardData> {
  const admin = createAdminClient();
  const todayIso = new Date().toISOString().slice(0, 10);

  const [settingsRes, logsRes] = await Promise.all([
    admin
      .from("ai_usage_settings")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle(),
    admin
      .from("ai_usage_logs")
      .select(
        "feature_source, model, prompt_tokens, cached_tokens, candidates_tokens, thoughts_tokens, total_tokens, estimated_cost_usd, latency_ms, created_at"
      )
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(2000),
  ]);

  const s = settingsRes.data;
  const budgetUsd =
    s?.ai_credit_budget_usd !== null && s?.ai_credit_budget_usd !== undefined
      ? Number(s.ai_credit_budget_usd)
      : 100;
  const budgetStartDate = s?.ai_credit_budget_start_date
    ? String(s.ai_credit_budget_start_date)
    : todayIso;
  const usdToLocalRate = s?.ai_usd_to_local_rate ? Number(s.ai_usd_to_local_rate) : 1;
  const localCurrencyCode = s?.ai_local_currency_code ? String(s.ai_local_currency_code) : "USD";
  const billingProjectLabel = s?.ai_billing_project_label
    ? String(s.ai_billing_project_label)
    : "";

  const nowMs = Date.now();
  const cutoff30dMs = nowMs - 30 * 24 * 60 * 60 * 1000;
  const budgetStartMs = new Date(`${budgetStartDate}T00:00:00.000Z`).getTime();

  const dailyMap = new Map<
    string,
    { date: string; requests: number; totalTokens: number; costUsd: number }
  >();
  for (let i = 13; i >= 0; i -= 1) {
    const d = new Date(nowMs - i * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    dailyMap.set(d, { date: d, requests: 0, totalTokens: 0, costUsd: 0 });
  }

  let allTimeRequests = 0;
  let allTimeCostUsd = 0;
  let spentSinceStartUsd = 0;

  let todayRequests = 0;
  let todayCostUsd = 0;
  let todayTokens = 0;

  let r30Requests = 0;
  let r30CostUsd = 0;
  let r30Prompt = 0;
  let r30Cached = 0;
  let r30Total = 0;
  let r30LatencySum = 0;
  let r30CacheSavings = 0;

  const modelMap = new Map<
    string,
    { label: string; requests: number; totalTokens: number; costUsd: number }
  >();
  const featureMap = new Map<
    string,
    { source: string; label: string; requests: number; totalTokens: number; costUsd: number }
  >();

  for (const row of logsRes.data ?? []) {
    const createdIso = String(row.created_at);
    const dayKey = createdIso.slice(0, 10);
    const createdMs = new Date(createdIso).getTime();
    const cost = Number(row.estimated_cost_usd ?? 0);
    const total = Number(row.total_tokens ?? 0);
    const prompt = Number(row.prompt_tokens ?? 0);
    const cached = Number(row.cached_tokens ?? 0);
    const latency = Number(row.latency_ms ?? 0);
    const model = String(row.model || "unknown");
    const rawSource = String(row.feature_source || "colibri_chat");
    const featureLabel =
      AI_FEATURE_SOURCE_LABELS[rawSource as AiFeatureSource] ?? rawSource;

    allTimeRequests += 1;
    allTimeCostUsd += cost;

    if (createdMs >= budgetStartMs) {
      spentSinceStartUsd += cost;
    }
    if (dayKey === todayIso) {
      todayRequests += 1;
      todayCostUsd += cost;
      todayTokens += total;
    }
    if (createdMs >= cutoff30dMs) {
      r30Requests += 1;
      r30CostUsd += cost;
      r30Prompt += prompt;
      r30Cached += cached;
      r30Total += total;
      r30LatencySum += latency;
      r30CacheSavings += estimateCacheSavingsUsd(
        {
          promptTokens: prompt,
          cachedTokens: cached,
          candidatesTokens: Number(row.candidates_tokens ?? 0),
          thoughtsTokens: Number(row.thoughts_tokens ?? 0),
          totalTokens: total,
        },
        model
      );

      const mEntry = modelMap.get(model) ?? {
        label: model,
        requests: 0,
        totalTokens: 0,
        costUsd: 0,
      };
      mEntry.requests += 1;
      mEntry.totalTokens += total;
      mEntry.costUsd = roundUsd6(mEntry.costUsd + cost);
      modelMap.set(model, mEntry);

      const fEntry = featureMap.get(rawSource) ?? {
        source: rawSource,
        label: featureLabel,
        requests: 0,
        totalTokens: 0,
        costUsd: 0,
      };
      fEntry.requests += 1;
      fEntry.totalTokens += total;
      fEntry.costUsd = roundUsd6(fEntry.costUsd + cost);
      featureMap.set(rawSource, fEntry);
    }

    const dEntry = dailyMap.get(dayKey);
    if (dEntry) {
      dEntry.requests += 1;
      dEntry.totalTokens += total;
      dEntry.costUsd = roundUsd6(dEntry.costUsd + cost);
    }
  }

  const budget = computeCreditBudgetSummary({
    budgetUsd,
    spentSinceStartUsd,
    spentLast30dUsd: r30CostUsd,
    usdToLocalRate,
  });

  return {
    apiKeyConfigured: isGeminiConfigured(),
    configuredModel: getGeminiModel(),
    budgetUsd,
    budgetStartDate,
    usdToLocalRate,
    localCurrencyCode,
    billingProjectLabel,
    budget,
    today: {
      requests: todayRequests,
      costUsd: roundUsd6(todayCostUsd),
      totalTokens: todayTokens,
    },
    last30d: {
      requests: r30Requests,
      costUsd: roundUsd6(r30CostUsd),
      costLocal: Math.round(r30CostUsd * usdToLocalRate * 100) / 100,
      promptTokens: r30Prompt,
      cachedTokens: r30Cached,
      totalTokens: r30Total,
      cacheHitPct:
        r30Prompt > 0 ? Math.round((r30Cached / r30Prompt) * 1000) / 10 : 0,
      cacheSavingsUsd: roundUsd6(r30CacheSavings),
      avgLatencyMs: r30Requests > 0 ? Math.round(r30LatencySum / r30Requests) : 0,
      avgCostPerRequestUsd:
        r30Requests > 0 ? roundUsd6(r30CostUsd / r30Requests) : 0,
    },
    allTime: {
      requests: allTimeRequests,
      costUsd: roundUsd6(allTimeCostUsd),
    },
    dailySeries: [...dailyMap.values()],
    byModel: [...modelMap.values()].sort((a, b) => b.costUsd - a.costUsd || b.requests - a.requests),
    byFeature: [...featureMap.values()].sort(
      (a, b) => b.costUsd - a.costUsd || b.requests - a.requests
    ),
  };
}

/**
 * Compact 1-line summary for conversational hydration when the user asks
 * Colibrí how much they have spent on AI credits/tokens.
 */
export async function getCompactAiSpendSummary(
  userId: string
): Promise<CompactAiSpendSummary> {
  const data = await getAiUsageDashboardData(userId);
  const featureParts = data.byFeature
    .map((f) => `${f.label}=${formatUsd(f.costUsd)} (${f.requests} req)`)
    .join("; ");
  const budgetPart =
    data.budget.budgetUsd !== null && data.budget.remainingUsd !== null
      ? `budget=${formatUsd(data.budget.budgetUsd, 2)}, remaining=${formatUsd(data.budget.remainingUsd, 2)} (since ${data.budgetStartDate})`
      : "budget=unconfigured";
  const localPart =
    data.localCurrencyCode !== "USD" && data.usdToLocalRate !== 1
      ? ` | local_30d=${data.localCurrencyCode} ${data.last30d.costLocal.toFixed(2)}`
      : "";

  const promptLine = `AI_SPEND_SUMMARY: today=${formatUsd(data.today.costUsd)} (${data.today.requests} req, ${data.today.totalTokens} tok) | 30d=${formatUsd(data.last30d.costUsd)} (${data.last30d.requests} req, ${data.last30d.totalTokens} tok, cache=${data.last30d.cacheHitPct}%)${localPart} | all_time=${formatUsd(data.allTime.costUsd)} (${data.allTime.requests} req) | ${budgetPart}${featureParts ? ` | by_feature: ${featureParts}` : ""}`;

  return {
    todayRequests: data.today.requests,
    todayCostUsd: data.today.costUsd,
    last30dRequests: data.last30d.requests,
    last30dCostUsd: data.last30d.costUsd,
    cacheHitPct: data.last30d.cacheHitPct,
    budgetUsd: data.budget.budgetUsd,
    remainingUsd: data.budget.remainingUsd,
    localCurrencyCode: data.localCurrencyCode,
    usdToLocalRate: data.usdToLocalRate,
    promptLine,
  };
}

export async function updateAiUsageSettings(
  userId: string,
  patch: {
    aiCreditBudgetUsd: number | null;
    aiCreditBudgetStartDate: string;
    aiUsdToLocalRate: number;
    aiLocalCurrencyCode: string;
    aiBillingProjectLabel: string;
  }
): Promise<void> {
  const admin = createAdminClient();
  const { error } = await admin.from("ai_usage_settings").upsert(
    {
      user_id: userId,
      ai_credit_budget_usd: patch.aiCreditBudgetUsd,
      ai_credit_budget_start_date: patch.aiCreditBudgetStartDate,
      ai_usd_to_local_rate: patch.aiUsdToLocalRate,
      ai_local_currency_code: patch.aiLocalCurrencyCode.trim().toUpperCase() || "USD",
      ai_billing_project_label: patch.aiBillingProjectLabel.trim(),
    },
    { onConflict: "user_id" }
  );

  if (error) {
    throw new Error(`No se pudo guardar el presupuesto IA: ${error.message}`);
  }
}
