import { createAdminClient } from "@/lib/supabase/admin";
import { getGeminiModel, isGeminiConfigured } from "@/lib/gemini/client";
import {
  getConfiguredOwnerEmail,
  resolveOwnerUserId,
} from "@/lib/auth/owner";
import {
  evaluateSubscriptionAccess,
  isInternalDemoEmail,
} from "@/features/finance-saas/utils/access-rules";
import {
  AI_QUOTA_ALERT_THRESHOLD_PCT,
  buildOwnerAiQuota80AlertCopy,
  convertAiUsdToGtq,
  DEFAULT_USD_TO_GTQ_RATE,
  evaluateAiBudgetThreshold,
  evaluateAiStudioLowBalance,
  getGuatemalaDayStartIso,
  isAiStudioBillingOrQuotaError,
  resolveSubscriberMonthlyBudgetGtq,
  resolveSubscriberUsageWindow,
} from "@/features/finance-saas/utils/ai-quota-alerts";
import {
  getFinanceSubscriptionByUserId,
  getMonthlyAiUsageCounts,
  getOwnerUsdToGtqRate,
} from "@/features/finance-saas/services/saas-service";
import {
  notifyOwnerAiQuota80Pct,
  notifyOwnerAiStudioApiError,
  notifyOwnerAiStudioLowBalance,
} from "@/features/finance-saas/services/saas-notifications";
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

export interface AiCreditTopupEntry {
  kind: "sync" | "topup";
  amountUsd: number;
  resultingBalanceUsd: number;
  at: string;
  note: string;
}

export interface AiUsageDashboardData {
  apiKeyConfigured: boolean;
  configuredModel: string;
  /** True once the operator has saved/synced a real Google AI Studio balance. */
  isConfigured: boolean;
  budgetUsd: number | null;
  budgetStartDate: string;
  balanceSyncedAt: string | null;
  lowBalanceAlertUsd: number;
  topupHistory: AiCreditTopupEntry[];
  usdToLocalRate: number;
  localCurrencyCode: string;
  billingProjectLabel: string;
  budget: CreditBudgetSummary;
  recentApiErrors24h: number;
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
  byAudience: {
    owner: {
      requests: number;
      totalTokens: number;
      costUsd: number;
      costLocal: number;
    };
    subscribers: {
      requests: number;
      totalTokens: number;
      costUsd: number;
      costLocal: number;
      activeUsersCount: number;
    };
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

const METERED_COLIBRI_FEATURES = new Set<string>([
  "colibri_chat",
  "finance_statement_ocr",
  "finance_stewardship_coach",
]);

function parseTopupHistory(raw: unknown): AiCreditTopupEntry[] {
  if (!Array.isArray(raw)) return [];
  const entries: AiCreditTopupEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const kind = rec.kind === "topup" ? "topup" : "sync";
    const amountUsd = Number(rec.amountUsd ?? 0);
    const resultingBalanceUsd = Number(rec.resultingBalanceUsd ?? 0);
    const at = typeof rec.at === "string" ? rec.at : "";
    if (!at || !Number.isFinite(amountUsd) || !Number.isFinite(resultingBalanceUsd)) {
      continue;
    }
    entries.push({
      kind,
      amountUsd: Math.round(amountUsd * 100) / 100,
      resultingBalanceUsd: Math.round(resultingBalanceUsd * 100) / 100,
      at,
      note: typeof rec.note === "string" ? rec.note.slice(0, 120) : "",
    });
  }
  return entries.slice(0, 20);
}

function todayGuatemalaYmd(now: Date = new Date()): string {
  const gt = new Date(now.getTime() - 6 * 60 * 60 * 1000);
  return gt.toISOString().slice(0, 10);
}

/**
 * Atomically claims a notification slot in `finance_reminder_log`.
 * Returns true ONLY for the first caller (Postgres unique index blocks concurrent duplicates).
 */
async function claimOwnerAiAlertSlot(params: {
  ownerUserId: string;
  targetKind: "saas_ai_quota_80" | "ai_studio_low_balance" | "ai_studio_api_error";
  targetId: string;
  cycleKey: string;
  daysBefore: number;
  title: string;
  body: string;
  actionUrl: string;
}): Promise<boolean> {
  const admin = createAdminClient();
  const { error } = await admin.from("finance_reminder_log").insert({
    user_id: params.ownerUserId,
    target_kind: params.targetKind,
    target_id: params.targetId,
    cycle_key: params.cycleKey,
    days_before: params.daysBefore,
    title: params.title,
    body: params.body,
    action_url: params.actionUrl,
    status: "SENT",
    execution_id: "ai-telemetry",
  });
  if (error) {
    if (error.code === "23505") return false; // already delivered
    console.warn("[ai-agent] alert slot insert skipped:", error.message);
    return false;
  }
  return true;
}

/**
 * Owner-only check: fires once per `(subscriber, Guatemala month)` when a real
 * Colibrí subscriber reaches >= 80% of their monthly GTQ AI budget.
 */
async function checkAndNotifySubscriberAiQuota80Pct(userId: string): Promise<void> {
  const sub = await getFinanceSubscriptionByUserId(userId);
  if (!sub || isInternalDemoEmail(sub.customer_email)) return;

  const now = new Date();
  const access = evaluateSubscriptionAccess(sub, now);
  if (!access.hasAiAccess) return;

  const budgetGtq = resolveSubscriberMonthlyBudgetGtq(
    access.effectiveTier,
    sub.monthly_ai_budget_gtq
  );
  if (budgetGtq <= 0) return;

  const usageWindow = resolveSubscriberUsageWindow(sub, access, now);
  const [usage, fxUsdToGtq] = await Promise.all([
    getMonthlyAiUsageCounts(userId, now, usageWindow),
    getOwnerUsdToGtqRate(),
  ]);
  const costGtq = convertAiUsdToGtq(usage.estimatedCostUsd, fxUsdToGtq);
  const check = evaluateAiBudgetThreshold({
    costGtq,
    budgetGtq,
    thresholdPct: AI_QUOTA_ALERT_THRESHOLD_PCT,
  });
  if (!check.crossed) return;

  const ownerId = await resolveOwnerUserId();
  if (!ownerId) return;

  const copy = buildOwnerAiQuota80AlertCopy({
    customerName: sub.customer_name || sub.customer_email || "Cliente Colibrí",
    monthKey: usageWindow.cycleKey,
    usagePct: check.usagePct,
    costGtq,
    budgetGtq,
    costUsd: usage.estimatedCostUsd,
    totalTokens: usage.totalTokens,
    chatUsed: usage.chatUsed,
    ocrUsed: usage.ocrUsed,
    coachUsed: usage.coachUsed,
    planPriceGtq: sub.price_gtq,
    effectiveTier: access.effectiveTier,
  });

  const claimed = await claimOwnerAiAlertSlot({
    ownerUserId: ownerId,
    targetKind: "saas_ai_quota_80",
    targetId: userId,
    cycleKey: usageWindow.cycleKey,
    daysBefore: AI_QUOTA_ALERT_THRESHOLD_PCT,
    title: copy.title,
    body: copy.body,
    actionUrl: "/suscriptores",
  });
  if (!claimed) return;

  await notifyOwnerAiQuota80Pct({
    ownerId,
    ownerEmail: getConfiguredOwnerEmail(),
    customerId: userId,
    monthKey: usageWindow.cycleKey,
    title: copy.title,
    body: copy.body,
    emailLines: copy.emailLines,
  });
}

/**
 * Owner-only check: fires when global Google AI Studio remaining balance crosses
 * <= 20% / <= lowBalanceAlertUsd (warning) or <= 5% / <= $1.00 (critical).
 * Automatically re-arms when the owner syncs a new balance or records a top-up.
 */
async function checkAndNotifyAiStudioLowBalance(): Promise<void> {
  const ownerId = await resolveOwnerUserId();
  if (!ownerId) return;

  const admin = createAdminClient();
  const { data: settings } = await admin
    .from("ai_usage_settings")
    .select(
      "ai_credit_budget_usd, ai_credit_balance_synced_at, ai_low_balance_alert_usd, ai_usd_to_local_rate"
    )
    .eq("user_id", ownerId)
    .maybeSingle();

  if (
    !settings ||
    settings.ai_credit_budget_usd === null ||
    settings.ai_credit_budget_usd === undefined ||
    !settings.ai_credit_balance_synced_at
  ) {
    return;
  }

  const budgetUsd = Number(settings.ai_credit_budget_usd);
  const syncedAt = String(settings.ai_credit_balance_synced_at);
  const lowBalanceAlertUsd = Number(settings.ai_low_balance_alert_usd ?? 2);
  if (!Number.isFinite(budgetUsd) || budgetUsd <= 0) return;

  const cutoff30dIso = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const minIso = syncedAt < cutoff30dIso ? syncedAt : cutoff30dIso;
  const { data: logRows } = await admin
    .from("ai_usage_logs")
    .select("created_at, estimated_cost_usd")
    .gte("created_at", minIso)
    .limit(10000);

  let spentSinceSyncUsd = 0;
  let spentLast30dUsd = 0;
  for (const row of logRows ?? []) {
    const cost = Number(row.estimated_cost_usd ?? 0) || 0;
    const ts = String(row.created_at ?? "");
    if (ts >= syncedAt) spentSinceSyncUsd += cost;
    if (ts >= cutoff30dIso) spentLast30dUsd += cost;
  }

  const remainingUsd = Math.max(0, roundUsd6(budgetUsd - spentSinceSyncUsd));
  const check = evaluateAiStudioLowBalance({
    budgetUsd,
    remainingUsd,
    lowBalanceAlertUsd,
    balanceSyncedAt: syncedAt,
  });
  if (check.level === "none" || check.thresholdKey === null) return;

  const fxRate =
    Number(settings.ai_usd_to_local_rate) > 1
      ? Number(settings.ai_usd_to_local_rate)
      : await getOwnerUsdToGtqRate();
  const remainingGtq = convertAiUsdToGtq(remainingUsd, fxRate);
  const burnDailyUsd = spentLast30dUsd / 30;
  const projectedDaysRemaining =
    burnDailyUsd > 0 && remainingUsd > 0
      ? Math.max(1, Math.round(remainingUsd / burnDailyUsd))
      : null;

  const title =
    check.level === "critical"
      ? `Saldo crítico Google AI Studio (${check.remainingPct}% · $${remainingUsd.toFixed(2)})`
      : `Saldo bajo Google AI Studio (${check.remainingPct}% · $${remainingUsd.toFixed(2)})`;
  const body = `Quedan $${remainingUsd.toFixed(2)} (Q${remainingGtq.toFixed(2)}) de $${budgetUsd.toFixed(2)}${
    projectedDaysRemaining !== null ? ` · ~${projectedDaysRemaining} días estimados` : ""
  }. Abona saldo para evitar interrupciones.`;

  const claimed = await claimOwnerAiAlertSlot({
    ownerUserId: ownerId,
    targetKind: "ai_studio_low_balance",
    targetId: ownerId,
    cycleKey: syncedAt,
    daysBefore: check.thresholdKey,
    title,
    body,
    actionUrl: "/suscriptores",
  });
  if (!claimed) return;

  await notifyOwnerAiStudioLowBalance({
    ownerId,
    ownerEmail: getConfiguredOwnerEmail(),
    level: check.level,
    remainingUsd,
    remainingGtq,
    budgetUsd,
    remainingPct: check.remainingPct,
    projectedDaysRemaining,
    tagKey: `${syncedAt.slice(0, 19)}-${check.thresholdKey}`,
  });
}

/**
 * Instant outage sentinel: notifies the owner at most once per 6-hour bucket
 * when Gemini returns a 429 / RESOURCE_EXHAUSTED / billing failure.
 */
async function checkAndNotifyAiStudioApiError(params: {
  featureSource: string;
  model: string;
  errorMessage?: string | null;
  errorStatus?: number | null;
}): Promise<void> {
  if (!isAiStudioBillingOrQuotaError(params)) return;
  const ownerId = await resolveOwnerUserId();
  if (!ownerId) return;

  const now = new Date();
  const bucketHour = Math.floor(now.getUTCHours() / 6) * 6;
  const bucketKey = `${now.toISOString().slice(0, 10)}-H${String(bucketHour).padStart(2, "0")}`;
  const errorSummary =
    (params.errorMessage ?? "").trim() ||
    (params.errorStatus ? `HTTP ${params.errorStatus}` : "Cuota o facturación agotada");

  const title = "Alerta Google AI Studio · Posible saldo o cuota agotada";
  const body = `Gemini devolvió error en ${params.featureSource} (${params.model}): ${errorSummary.slice(0, 140)}.`;

  const claimed = await claimOwnerAiAlertSlot({
    ownerUserId: ownerId,
    targetKind: "ai_studio_api_error",
    targetId: ownerId,
    cycleKey: bucketKey,
    daysBefore: 0,
    title,
    body,
    actionUrl: "/suscriptores",
  });
  if (!claimed) return;

  await notifyOwnerAiStudioApiError({
    ownerId,
    ownerEmail: getConfiguredOwnerEmail(),
    featureSource: params.featureSource,
    model: params.model,
    errorSummary,
    bucketKey,
  });
}

/**
 * Silent, non-blocking append-only telemetry writer meant to run inside `after()`.
 * Also evaluates owner-only 80% subscriber quota alerts, global AI Studio low-balance alerts,
 * and Gemini 429/billing outage sentinel notifications.
 */
export async function logAiUsageSafely(params: {
  userId: string;
  status: "ok" | "error" | "timeout" | "parse_error";
  featureSource?: AiFeatureSource;
  conversationAction?: string | null;
  operationsCount?: number;
  usage?: Partial<AiRequestUsageMeta>;
  hasImage?: boolean;
  errorMessage?: string | null;
  errorStatus?: number | null;
}): Promise<void> {
  const featureSource = params.featureSource ?? "colibri_chat";
  const model = params.usage?.model || getGeminiModel();

  try {
    const admin = createAdminClient();
    await admin.from("ai_usage_logs").insert({
      user_id: params.userId,
      feature_source: featureSource,
      model,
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

  // Non-blocking owner alerts (never throw)
  try {
    if (params.status === "ok") {
      await Promise.all([
        METERED_COLIBRI_FEATURES.has(featureSource)
          ? checkAndNotifySubscriberAiQuota80Pct(params.userId).catch((e) =>
              console.warn(
                "[ai-agent] 80% subscriber alert skipped:",
                e instanceof Error ? e.message : "unknown"
              )
            )
          : Promise.resolve(),
        checkAndNotifyAiStudioLowBalance().catch((e) =>
          console.warn(
            "[ai-agent] AI Studio low-balance check skipped:",
            e instanceof Error ? e.message : "unknown"
          )
        ),
      ]);
    } else if (params.status === "error") {
      await checkAndNotifyAiStudioApiError({
        featureSource,
        model,
        errorMessage: params.errorMessage,
        errorStatus: params.errorStatus,
      }).catch((e) =>
        console.warn(
          "[ai-agent] AI Studio outage sentinel skipped:",
          e instanceof Error ? e.message : "unknown"
        )
      );
    }
  } catch {
    /* strictly silent */
  }
}

/**
 * Operator-level global AI spend & Google AI Studio balance telemetry across ALL users
 * sharing the server's `GEMINI_API_KEY` (split cleanly between owner and Colibrí subscribers).
 */
export async function getAiUsageDashboardData(
  ownerUserId: string
): Promise<AiUsageDashboardData> {
  const admin = createAdminClient();
  const now = new Date();
  const todayGtYmd = todayGuatemalaYmd(now);
  const todayGtStartIso = getGuatemalaDayStartIso(now);

  const [settingsRes, logsRes, defaultFx] = await Promise.all([
    admin
      .from("ai_usage_settings")
      .select("*")
      .eq("user_id", ownerUserId)
      .maybeSingle(),
    admin
      .from("ai_usage_logs")
      .select(
        "user_id, status, feature_source, model, prompt_tokens, cached_tokens, candidates_tokens, thoughts_tokens, total_tokens, estimated_cost_usd, latency_ms, created_at"
      )
      .order("created_at", { ascending: false })
      .limit(10000),
    getOwnerUsdToGtqRate(),
  ]);

  const s = settingsRes.data;
  const isConfigured = Boolean(
    s &&
      s.ai_credit_budget_usd !== null &&
      s.ai_credit_budget_usd !== undefined
  );
  const budgetUsd =
    s?.ai_credit_budget_usd !== null && s?.ai_credit_budget_usd !== undefined
      ? Number(s.ai_credit_budget_usd)
      : null;
  const budgetStartDate = s?.ai_credit_budget_start_date
    ? String(s.ai_credit_budget_start_date)
    : todayGtYmd;
  const balanceSyncedAt =
    typeof s?.ai_credit_balance_synced_at === "string"
      ? s.ai_credit_balance_synced_at
      : null;
  const lowBalanceAlertUsd =
    s?.ai_low_balance_alert_usd !== null &&
    s?.ai_low_balance_alert_usd !== undefined
      ? Number(s.ai_low_balance_alert_usd)
      : 2;
  const topupHistory = parseTopupHistory(s?.ai_credit_topup_history);
  const usdToLocalRate = s?.ai_usd_to_local_rate
    ? Number(s.ai_usd_to_local_rate)
    : defaultFx;
  const localCurrencyCode = s?.ai_local_currency_code
    ? String(s.ai_local_currency_code)
    : "GTQ";
  const billingProjectLabel = s?.ai_billing_project_label
    ? String(s.ai_billing_project_label)
    : "Bosque resstauracion";

  const nowMs = now.getTime();
  const cutoff24hMs = nowMs - 24 * 60 * 60 * 1000;
  const cutoff30dMs = nowMs - 30 * 24 * 60 * 60 * 1000;
  const budgetStartMs = balanceSyncedAt
    ? new Date(balanceSyncedAt).getTime()
    : new Date(`${budgetStartDate}T06:00:00.000Z`).getTime();

  const dailyMap = new Map<
    string,
    { date: string; requests: number; totalTokens: number; costUsd: number }
  >();
  for (let i = 13; i >= 0; i -= 1) {
    const d = todayGuatemalaYmd(new Date(nowMs - i * 24 * 60 * 60 * 1000));
    dailyMap.set(d, { date: d, requests: 0, totalTokens: 0, costUsd: 0 });
  }

  let allTimeRequests = 0;
  let allTimeCostUsd = 0;
  let spentSinceStartUsd = 0;
  let recentApiErrors24h = 0;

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

  let owner30Requests = 0;
  let owner30Tokens = 0;
  let owner30CostUsd = 0;
  let subs30Requests = 0;
  let subs30Tokens = 0;
  let subs30CostUsd = 0;
  const activeSubscriberIds30d = new Set<string>();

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
    const createdMs = new Date(createdIso).getTime();
    const rowUserId = String(row.user_id ?? "");
    const status = String(row.status ?? "ok");
    const dayKeyGt = todayGuatemalaYmd(new Date(createdMs));
    const cost = Number(row.estimated_cost_usd ?? 0);
    const total = Number(row.total_tokens ?? 0);
    const prompt = Number(row.prompt_tokens ?? 0);
    const cached = Number(row.cached_tokens ?? 0);
    const latency = Number(row.latency_ms ?? 0);
    const model = String(row.model || "unknown");
    const rawSource = String(row.feature_source || "colibri_chat");
    const featureLabel =
      AI_FEATURE_SOURCE_LABELS[rawSource as AiFeatureSource] ?? rawSource;

    if (status === "error" && createdMs >= cutoff24hMs) {
      recentApiErrors24h += 1;
    }

    allTimeRequests += 1;
    allTimeCostUsd += cost;

    if (Number.isFinite(budgetStartMs) && createdMs >= budgetStartMs) {
      spentSinceStartUsd += cost;
    }
    if (createdIso >= todayGtStartIso) {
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

      if (rowUserId === ownerUserId) {
        owner30Requests += 1;
        owner30Tokens += total;
        owner30CostUsd += cost;
      } else if (rowUserId) {
        subs30Requests += 1;
        subs30Tokens += total;
        subs30CostUsd += cost;
        activeSubscriberIds30d.add(rowUserId);
      }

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

    const dEntry = dailyMap.get(dayKeyGt);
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
    isConfigured,
    budgetUsd,
    budgetStartDate,
    balanceSyncedAt,
    lowBalanceAlertUsd,
    topupHistory,
    usdToLocalRate,
    localCurrencyCode,
    billingProjectLabel,
    budget,
    recentApiErrors24h,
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
    byAudience: {
      owner: {
        requests: owner30Requests,
        totalTokens: owner30Tokens,
        costUsd: roundUsd6(owner30CostUsd),
        costLocal: Math.round(owner30CostUsd * usdToLocalRate * 100) / 100,
      },
      subscribers: {
        requests: subs30Requests,
        totalTokens: subs30Tokens,
        costUsd: roundUsd6(subs30CostUsd),
        costLocal: Math.round(subs30CostUsd * usdToLocalRate * 100) / 100,
        activeUsersCount: activeSubscriberIds30d.size,
      },
    },
    allTime: {
      requests: allTimeRequests,
      costUsd: roundUsd6(allTimeCostUsd),
    },
    dailySeries: [...dailyMap.values()],
    byModel: [...modelMap.values()].sort(
      (a, b) => b.costUsd - a.costUsd || b.requests - a.requests
    ),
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

  const promptLine = `AI_SPEND_SUMMARY: today=${formatUsd(data.today.costUsd)} (${data.today.requests} req, ${data.today.totalTokens} tok) | 30d=${formatUsd(data.last30d.costUsd)} (${data.last30d.requests} req, ${data.last30d.totalTokens} tok, cache=${data.last30d.cacheHitPct}%)${localPart} | owner_30d=${formatUsd(data.byAudience.owner.costUsd)}, subscribers_30d=${formatUsd(data.byAudience.subscribers.costUsd)} | all_time=${formatUsd(data.allTime.costUsd)} (${data.allTime.requests} req) | ${budgetPart}${featureParts ? ` | by_feature: ${featureParts}` : ""}`;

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
    aiLowBalanceAlertUsd?: number;
  }
): Promise<void> {
  const admin = createAdminClient();
  const payload: Record<string, unknown> = {
    user_id: userId,
    ai_credit_budget_usd: patch.aiCreditBudgetUsd,
    ai_credit_budget_start_date: patch.aiCreditBudgetStartDate,
    ai_usd_to_local_rate: patch.aiUsdToLocalRate,
    ai_local_currency_code:
      patch.aiLocalCurrencyCode.trim().toUpperCase() || "GTQ",
    ai_billing_project_label: patch.aiBillingProjectLabel.trim(),
  };
  if (
    typeof patch.aiLowBalanceAlertUsd === "number" &&
    Number.isFinite(patch.aiLowBalanceAlertUsd) &&
    patch.aiLowBalanceAlertUsd >= 0
  ) {
    payload.ai_low_balance_alert_usd =
      Math.round(patch.aiLowBalanceAlertUsd * 100) / 100;
  }
  const { error } = await admin
    .from("ai_usage_settings")
    .upsert(payload, { onConflict: "user_id" });

  if (error) {
    throw new Error(`No se pudo guardar el presupuesto IA: ${error.message}`);
  }
}

/**
 * Anchors the operator's exact Google AI Studio USD balance at `now()` so every
 * subsequent token across owner + all subscribers deducts cleanly in real time.
 */
export async function syncAiStudioBalance(
  userId: string,
  params: {
    exactBalanceUsd: number;
    lowBalanceAlertUsd?: number;
    note?: string;
    aiUsdToLocalRate?: number;
    aiLocalCurrencyCode?: string;
    aiBillingProjectLabel?: string;
  }
): Promise<void> {
  const admin = createAdminClient();
  const now = new Date();
  const nowIso = now.toISOString();
  const todayGt = todayGuatemalaYmd(now);

  const [{ data: existing }, defaultFx] = await Promise.all([
    admin
      .from("ai_usage_settings")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle(),
    getOwnerUsdToGtqRate(),
  ]);

  const roundedBalance = Math.max(0, Math.round(params.exactBalanceUsd * 100) / 100);
  const prevHistory = parseTopupHistory(existing?.ai_credit_topup_history);
  const nextHistory: AiCreditTopupEntry[] = [
    {
      kind: "sync" as const,
      amountUsd: roundedBalance,
      resultingBalanceUsd: roundedBalance,
      at: nowIso,
      note: (params.note ?? "").trim().slice(0, 120) || "Saldo sincronizado con AI Studio",
    },
    ...prevHistory,
  ].slice(0, 20);

  const { error } = await admin.from("ai_usage_settings").upsert(
    {
      user_id: userId,
      ai_credit_budget_usd: roundedBalance,
      ai_credit_budget_start_date: todayGt,
      ai_credit_balance_synced_at: nowIso,
      ai_low_balance_alert_usd:
        typeof params.lowBalanceAlertUsd === "number" &&
        Number.isFinite(params.lowBalanceAlertUsd) &&
        params.lowBalanceAlertUsd >= 0
          ? Math.round(params.lowBalanceAlertUsd * 100) / 100
          : Number(existing?.ai_low_balance_alert_usd ?? 2),
      ai_usd_to_local_rate:
        params.aiUsdToLocalRate && params.aiUsdToLocalRate > 0
          ? params.aiUsdToLocalRate
          : Number(existing?.ai_usd_to_local_rate ?? defaultFx ?? DEFAULT_USD_TO_GTQ_RATE),
      ai_local_currency_code:
        (params.aiLocalCurrencyCode?.trim().toUpperCase()) ||
        (existing?.ai_local_currency_code ? String(existing.ai_local_currency_code) : "GTQ"),
      ai_billing_project_label:
        params.aiBillingProjectLabel !== undefined
          ? params.aiBillingProjectLabel.trim()
          : existing?.ai_billing_project_label
            ? String(existing.ai_billing_project_label)
            : "Bosque resstauracion",
      ai_credit_topup_history: nextHistory,
    },
    { onConflict: "user_id" }
  );

  if (error) {
    throw new Error(`No se pudo sincronizar el saldo de AI Studio: ${error.message}`);
  }
}

/**
 * Records a new credit deposit/top-up (+USD) in Google AI Studio.
 * Re-anchors `ai_credit_balance_synced_at = now()` at `remaining + topup`, which both
 * preserves exact remaining balance and automatically re-arms low-balance alerts.
 */
export async function recordAiStudioTopup(
  userId: string,
  params: {
    topupAmountUsd: number;
    note?: string;
  }
): Promise<void> {
  const current = await getAiUsageDashboardData(userId);
  const addUsd = Math.max(0, Math.round(params.topupAmountUsd * 100) / 100);
  const baseRemaining = current.budget.remainingUsd ?? 0;
  const nextBalance = Math.round((baseRemaining + addUsd) * 100) / 100;

  const admin = createAdminClient();
  const now = new Date();
  const nowIso = now.toISOString();
  const todayGt = todayGuatemalaYmd(now);

  const nextHistory: AiCreditTopupEntry[] = [
    {
      kind: "topup" as const,
      amountUsd: addUsd,
      resultingBalanceUsd: nextBalance,
      at: nowIso,
      note: (params.note ?? "").trim().slice(0, 120) || `Abono +$${addUsd.toFixed(2)} USD`,
    },
    ...current.topupHistory,
  ].slice(0, 20);

  const { error } = await admin.from("ai_usage_settings").upsert(
    {
      user_id: userId,
      ai_credit_budget_usd: nextBalance,
      ai_credit_budget_start_date: todayGt,
      ai_credit_balance_synced_at: nowIso,
      ai_low_balance_alert_usd: current.lowBalanceAlertUsd,
      ai_usd_to_local_rate: current.usdToLocalRate,
      ai_local_currency_code: current.localCurrencyCode,
      ai_billing_project_label: current.billingProjectLabel,
      ai_credit_topup_history: nextHistory,
    },
    { onConflict: "user_id" }
  );

  if (error) {
    throw new Error(`No se pudo registrar el abono de AI Studio: ${error.message}`);
  }
}
