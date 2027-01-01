import { after, NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { GeminiConfigError, getGeminiVisionModel } from "@/lib/gemini/client";
import { parseAndValidateImageDataUrl } from "@/lib/security/image-validation";
import { chatTurnSchema } from "@/features/ai-agent/types/envelope";
import { bosqueOperationSchema } from "@/features/ai-agent/types/bosque-operations";
import { localDateIsoFromUtc } from "@/features/ai-agent/utils/spanish-datetime-parser";
import {
  buildAgentResponseSchema,
  buildScopedAgentRules,
  extractExplicitAccountOpeningBalance,
  hasExplicitZeroBalancePhrase,
  normalizeBosqueOperation,
} from "@/features/ai-agent/utils/prompt-and-schema";
import {
  AiParseError,
  AiTimeoutError,
  runAgentIntentRouter,
} from "@/features/ai-agent/services/agent-router";
import { hydrateAgentContext } from "@/features/ai-agent/services/context-hydrator";
import {
  executeBosqueOperation,
  type ExecutionReceiptResult,
} from "@/features/ai-agent/services/operation-executor";
import {
  buildBosqueActionDraft,
  isAutoExecutableOperation,
} from "@/features/ai-agent/utils/map-to-domain";
import { logAiUsageSafely } from "@/features/ai-agent/services/usage-service";
import { ONBOARDING_FREE_ACTION_PREFIX } from "@/features/finance-saas/services/saas-service";
import {
  resolveContextScope,
  resolveFinanceSaasAgentScope,
} from "@/features/ai-agent/utils/context-scope";
import {
  AiQuotaError,
  assertAiQuota,
  isFinanceSaasAllowedOperation,
} from "@/features/ai-agent/services/quota-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const MAX_IMAGE_BASE64_CHARS = 7 * 1024 * 1024; // ~5 MB binary (single image)
const MAX_IMAGE_BINARY_BYTES = 5 * 1024 * 1024;
const MAX_IMAGES_PER_TURN = 4;
const MAX_TOTAL_IMAGES_BASE64_CHARS = 4_200_000; // safely under Vercel's 4.5 MB body cap
const DEFAULT_DAILY_AI_REQUEST_QUOTA = 200;

function resolveDailyAiQuota(): number {
  const raw = Number(process.env.AI_MAX_REQUESTS_PER_DAY_PER_USER ?? "");
  if (Number.isFinite(raw) && raw > 0) return Math.floor(raw);
  return DEFAULT_DAILY_AI_REQUEST_QUOTA;
}

async function isDailyAiQuotaExceeded(userId: string): Promise<boolean> {
  try {
    const quota = resolveDailyAiQuota();
    const startOfDayIso = `${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`;
    const admin = createAdminClient();
    const { count, error } = await admin
      .from("ai_usage_logs")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .gte("created_at", startOfDayIso);
    if (error || typeof count !== "number") return false;
    return count >= quota;
  } catch {
    return false;
  }
}

const requestBodySchema = z.object({
  message: z.string().trim().min(1).max(1500),
  history: z.array(chatTurnSchema).max(8).optional().default([]),
  draftQueue: z.array(bosqueOperationSchema).max(5).optional().default([]),
  activeDraftIndex: z.number().int().min(0).max(4).nullable().optional().default(null),
  clientDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  clientTimezoneOffsetMin: z.number().int().min(-840).max(840).optional().default(360),
  imageDataUrl: z.string().max(MAX_IMAGE_BASE64_CHARS).nullable().optional().default(null),
  imageDataUrls: z
    .array(z.string().max(MAX_IMAGE_BASE64_CHARS))
    .max(MAX_IMAGES_PER_TURN)
    .optional()
    .default([]),
  source: z.enum(["default", "onboarding"]).optional().default("default"),
});

function parseImageDataUrl(
  dataUrl: string | null | undefined
): { mimeType: string; base64Data: string } | null {
  const validated = parseAndValidateImageDataUrl(dataUrl, MAX_IMAGE_BINARY_BYTES);
  if (!validated) return null;
  return {
    mimeType: validated.mimeType,
    base64Data: validated.base64Data,
  };
}

export async function POST(request: Request) {
  const startedAt = performance.now();
  let userId: string | null = null;
  let hasImage = false;
  let outcome = "error";

  try {
    const sb = await createClient();
    const {
      data: { user },
      error: authError,
    } = await sb.auth.getUser();
    if (authError || !user) {
      outcome = "unauthorized";
      return NextResponse.json({ error: "No autenticado." }, { status: 401 });
    }
    userId = user.id;
    const displayName =
      typeof user.user_metadata?.full_name === "string"
        ? user.user_metadata.full_name
        : typeof user.user_metadata?.name === "string"
          ? user.user_metadata.name
          : null;

    const rawBody = await request.json().catch(() => null);
    const parsedBody = requestBodySchema.safeParse(rawBody);
    if (!parsedBody.success) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "Solicitud inválida.", issues: parsedBody.error.issues },
        { status: 400 }
      );
    }

    const {
      message,
      history,
      draftQueue,
      activeDraftIndex,
      clientTimezoneOffsetMin,
      imageDataUrl,
      imageDataUrls,
    } = parsedBody.data;

    // Validate image attachments synchronously before spending any DB round-trips
    const rawImageUrls =
      imageDataUrls.length > 0
        ? imageDataUrls
        : imageDataUrl
          ? [imageDataUrl]
          : [];

    if (rawImageUrls.length > MAX_IMAGES_PER_TURN) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: `Puedes adjuntar máximo ${MAX_IMAGES_PER_TURN} imágenes a la vez.` },
        { status: 400 }
      );
    }

    const totalBase64Chars = rawImageUrls.reduce((sum, u) => sum + u.length, 0);
    if (totalBase64Chars > MAX_TOTAL_IMAGES_BASE64_CHARS) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "Las imágenes juntas exceden el tamaño permitido. Intenta con menos capturas." },
        { status: 400 }
      );
    }

    const parsedImages: Array<{ mimeType: string; base64Data: string }> = [];
    for (const url of rawImageUrls) {
      const parsedImg = parseImageDataUrl(url);
      if (!parsedImg) {
        outcome = "bad_request";
        return NextResponse.json(
          { error: "Imagen inválida. Usa PNG, JPEG o WEBP." },
          { status: 400 }
        );
      }
      parsedImages.push(parsedImg);
    }
    hasImage = parsedImages.length > 0;

    const { isOwner, onboardingExempt, dailyTotalCount } = await assertAiQuota({
      userId: user.id,
      email: user.email,
      displayName,
      feature: "colibri_chat",
      source: parsedBody.data.source,
    });

    const dailyLimit = resolveDailyAiQuota();
    if (typeof dailyTotalCount === "number" && dailyTotalCount >= dailyLimit) {
      outcome = "rate_limited";
      return NextResponse.json(
        {
          error:
            "Alcanzaste el límite diario de solicitudes al asistente IA. Intenta de nuevo mañana.",
        },
        { status: 429 }
      );
    }

    const now = new Date();
    const today =
      parsedBody.data.clientDate ??
      localDateIsoFromUtc(now.toISOString(), clientTimezoneOffsetMin);
    const scopeInput = {
      message,
      hasImage,
      draftQueueTypes: draftQueue.map((d) => d.operation_type),
      recentHistoryText: history.slice(-2).map((h) => h.text).join(" "),
    };
    const scope = isOwner
      ? resolveContextScope(scopeInput)
      : resolveFinanceSaasAgentScope(scopeInput);

    // Parallelize owner daily quota check with context hydration (SaaS already checked above in 0 extra queries)
    const [dailyExceeded, hydrated] = await Promise.all([
      typeof dailyTotalCount === "number"
        ? Promise.resolve(false)
        : isDailyAiQuotaExceeded(user.id),
      hydrateAgentContext({
        userId: user.id,
        today,
        nowIso: now.toISOString(),
        clientTimezoneOffsetMin,
        scope,
        isSaasCustomer: !isOwner,
      }),
    ]);

    if (dailyExceeded) {
      outcome = "rate_limited";
      return NextResponse.json(
        {
          error:
            "Alcanzaste el límite diario de solicitudes al asistente IA. Intenta de nuevo mañana.",
        },
        { status: 429 }
      );
    }

    const scopedSchema = buildAgentResponseSchema(scope);
    const messageHasNumericAmount = /\d+/.test(message);
    const explicitOpeningMoney = extractExplicitAccountOpeningBalance(message);
    const explicitZeroBalance = hasExplicitZeroBalancePhrase(message);

    const result = await runAgentIntentRouter({
      message,
      images: parsedImages,
      staticRulesPrefix: buildScopedAgentRules(scope, {
        isSaasCustomer: !isOwner,
      }),
      dynamicContextLines: hydrated.dynamicContextLines,
      responseSchema: scopedSchema.schema,
      operationSchema: bosqueOperationSchema,
      history,
      draftQueue,
      activeDraftIndex,
      escalationModel: getGeminiVisionModel(),
      validateSemanticCompleteness: (envelope) => {
        for (const op of envelope.operations) {
          if (op.operation_type === "FINANCE_ACCOUNT") {
            const d = op.finance_account_data;
            if (!d) return "FINANCE_ACCOUNT sin payload finance_account_data.";
            const sub = d.sub_action ?? "CREATE";
            if (
              (sub === "SET_BALANCE" ||
                sub === "UPDATE" ||
                sub === "RECONCILE_BALANCE") &&
              !d.account_ref &&
              !d.name &&
              d.current_balance === null
            ) {
              return `FINANCE_ACCOUNT (${sub}) sin cuenta ni saldo.`;
            }
            if (sub === "CREATE" && !d.name && d.current_balance === null) {
              return "FINANCE_ACCOUNT (CREATE) sin nombre ni saldo.";
            }
            if (
              (sub === "CREATE" ||
                sub === "SET_BALANCE" ||
                sub === "RECONCILE_BALANCE") &&
              explicitOpeningMoney !== null &&
              !explicitZeroBalance &&
              (d.current_balance === null || d.current_balance === 0)
            ) {
              return `FINANCE_ACCOUNT (${sub}) omitió el saldo explícito (${explicitOpeningMoney}).`;
            }
            if (sub === "MARK_CARD_PAID" && !d.account_ref && !d.name && !d.last4) {
              return "FINANCE_ACCOUNT (MARK_CARD_PAID) sin tarjeta objetivo.";
            }
          }
          if (op.operation_type === "FINANCE_TX") {
            const d = op.finance_tx_data;
            if (!d) return "FINANCE_TX sin payload finance_tx_data.";
            const sub = d.sub_action ?? "CREATE";
            if (sub === "CREATE" && d.amount === null && messageHasNumericAmount) {
              return "FINANCE_TX (CREATE) sin monto pese a cifra explícita.";
            }
          }
        }
        return null;
      },
      normalizeOperation: (op, meta) =>
        normalizeBosqueOperation(op, today, {
          rawMessage: message,
          assistantReply: meta?.assistantReply,
          nowIso: now.toISOString(),
          clientTimezoneOffsetMin,
          operationCount: meta?.total ?? 1,
          knownTradeSymbols: hydrated.catalogs.trades.map((t) => t.symbol),
          recentAnalyses: hydrated.catalogs.recentAnalyses,
          knownFinanceAccounts: hydrated.catalogs.finance?.accounts,
          knownFinanceFxRates: hydrated.catalogs.finance?.fxRates,
        }),
      defaultConversationFallback: !isOwner
        ? hasImage
          ? "No pude extraer los montos o fechas de la captura con suficiente claridad. Intenta con una imagen más nítida o díctame el gasto, ingreso, saldo o evento."
          : "Puedo registrar tus gastos, ingresos, tarjetas bimoneda, deudas, cobros, eventos o recordatorios en tu calendario y hacer tu cierre semanal. ¿Qué deseas registrar?"
        : hasImage
          ? "No pude extraer los campos de la imagen con suficiente claridad. Intenta recortarla un poco más cerca o indícame el símbolo, strike y precio de entrada."
          : "Puedo revisar tus tickets y trades de IBKR, programar recordatorios, evaluar rentabilidad o registrar tus actividades del día. ¿Qué necesitas?",
    });

    const allowedOperations = isOwner
      ? result.data.operations
      : result.data.operations.filter((op) =>
          isFinanceSaasAllowedOperation(op.operation_type)
        );

    // Direct single-round-trip auto-execution for conflict-free text/voice ops.
    // Multimodal turns with attached/shared images ALWAYS require explicit 1-click
    // Draft confirmation to neutralize indirect visual prompt injection (OWASP LLM01/LLM06).
    const autoExecutedReceipts: ExecutionReceiptResult[] = [];
    const remainingOperations: typeof result.data.operations = [];
    const canAutoExecAction =
      !hasImage &&
      (result.data.conversation_action === "CREATE_OPERATIONS" ||
        result.data.conversation_action === "UPDATE_DRAFT" ||
        result.data.conversation_action === "REPLACE_DRAFT");

    if (canAutoExecAction && allowedOperations.length > 0) {
      let currentCatalogs = hydrated.catalogs;
      for (let i = 0; i < allowedOperations.length; i++) {
        const op = allowedOperations[i]!;
        const mapped = buildBosqueActionDraft(op, currentCatalogs, today);
        if (isAutoExecutableOperation(op, mapped)) {
          try {
            const receipt = await executeBosqueOperation({
              userId: user.id,
              operation: op,
              catalogs: currentCatalogs,
              clientTimezoneOffsetMin,
              isSaasCustomer: !isOwner,
            });
            autoExecutedReceipts.push(receipt);
            metric("ai_agent.auto_execute.completed", 1, {
              outcome: "success",
              operation_type: op.operation_type,
            });
            // Re-hydrate catalogs between chained multi-op finance turns (e.g. create account -> pay card, or pass-through income -> expense)
            if (
              i < allowedOperations.length - 1 &&
              (op.operation_type === "FINANCE_ACCOUNT" ||
                op.operation_type === "FINANCE_TX" ||
                op.operation_type === "FINANCE_DEBT")
            ) {
              const refreshed = await hydrateAgentContext({
                userId: user.id,
                today,
                nowIso: now.toISOString(),
                clientTimezoneOffsetMin,
                scope,
              });
              currentCatalogs = refreshed.catalogs;
              hydrated.catalogs = refreshed.catalogs;
            }
            continue;
          } catch {
            metric("ai_agent.auto_execute.completed", 1, {
              outcome: "fallback_to_draft",
              operation_type: op.operation_type,
            });
          }
        }
        remainingOperations.push(op);
      }
    } else {
      remainingOperations.push(...allowedOperations);
    }

    const finalEnvelope = {
      ...result.data,
      operations: remainingOperations,
    };

    const uid = user.id;
    after(async () => {
      await logAiUsageSafely({
        userId: uid,
        status: "ok",
        featureSource: "colibri_chat",
        conversationAction: onboardingExempt
          ? `${ONBOARDING_FREE_ACTION_PREFIX}${result.data.conversation_action}`
          : result.data.conversation_action,
        operationsCount: result.data.operations.length,
        usage: result.usage,
        hasImage,
      });
    });

    outcome = "success";
    metric("ai_agent.parse_intent.completed", 1, {
      outcome: "success",
      action: result.data.conversation_action,
      fallback: String(result.usage.usedFallback),
      multimodal: String(hasImage),
      schema_mode: result.schemaMode,
    });

    return NextResponse.json({
      envelope: finalEnvelope,
      autoExecutedReceipts,
      catalogs: hydrated.catalogs,
      usage: result.usage,
    });
  } catch (err) {
    if (err instanceof AiQuotaError) {
      outcome = err.status === 402 ? "payment_required" : "quota_exceeded";
      metric("ai_agent.parse_intent.completed", 1, { outcome });
      return NextResponse.json(
        {
          error: err.message,
          quota: { used: err.used, limit: err.limit, resetsAt: err.resetsAt },
        },
        { status: err.status }
      );
    }

    if (err instanceof GeminiConfigError) {
      outcome = "config_error";
      return NextResponse.json({ error: err.message }, { status: 503 });
    }

    if (err instanceof AiTimeoutError) {
      outcome = "timeout";
      if (userId) {
        const uid = userId;
        after(async () => {
          await logAiUsageSafely({
            userId: uid,
            status: "timeout",
            usage: {
              model: err.model,
              usedFallback: err.usedFallback,
              latencyMs: err.latencyMs,
            },
            hasImage,
          });
        });
      }
      metric("ai_agent.parse_intent.completed", 1, { outcome: "timeout" });
      return NextResponse.json({ error: err.message }, { status: 504 });
    }

    if (err instanceof AiParseError) {
      outcome = "parse_error";
      if (userId) {
        const uid = userId;
        after(async () => {
          await logAiUsageSafely({
            userId: uid,
            status: "parse_error",
            usage: err.usage,
            hasImage,
          });
        });
      }
      metric("ai_agent.parse_intent.completed", 1, { outcome: "parse_error" });
      return NextResponse.json({ error: err.message }, { status: 422 });
    }

    if (userId) {
      const uid = userId;
      const errMsg = err instanceof Error ? err.message : String(err);
      const errStatus =
        typeof (err as { status?: unknown })?.status === "number"
          ? ((err as { status: number }).status)
          : null;
      after(async () => {
        await logAiUsageSafely({
          userId: uid,
          status: "error",
          usage: { latencyMs: Math.round(performance.now() - startedAt) },
          hasImage,
          errorMessage: errMsg,
          errorStatus: errStatus,
        });
      });
    }

    console.error("[ai/parse-intent] unhandled error:", err);
    metric("ai_agent.parse_intent.completed", 1, { outcome: "error" });
    return NextResponse.json(
      {
        error: "Error inesperado procesando tu solicitud.",
      },
      { status: 500 }
    );
  } finally {
    metric(
      "ai_agent.parse_intent.duration_ms",
      Math.round(performance.now() - startedAt),
      { outcome }
    );
  }
}
