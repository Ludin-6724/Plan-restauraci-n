import type { Part, Schema } from "@google/genai";
import { z } from "zod";
import {
  createAgentResponseSchema,
  type AgentEnvelope,
  type AiRequestUsageMeta,
  type ChatTurn,
} from "../types/envelope";
import {
  estimateGeminiCostUsd,
  normalizeGeminiTokenUsage,
} from "../utils/usage-pricing";
import {
  FALLBACK_GEMINI_MODEL,
  getGeminiClient,
  getGeminiModel,
} from "@/lib/gemini/client";

const PER_CALL_TIMEOUT_MS = 10_000;

export class AiParseError extends Error {
  usage?: AiRequestUsageMeta;
  constructor(message: string, usage?: AiRequestUsageMeta) {
    super(message);
    this.name = "AiParseError";
    this.usage = usage;
  }
}

export class AiTimeoutError extends Error {
  model: string;
  usedFallback: boolean;
  latencyMs: number;
  constructor(
    message = "El asistente tardó demasiado en responder. Intenta de nuevo.",
    meta?: { model?: string; usedFallback?: boolean; latencyMs?: number }
  ) {
    super(message);
    this.name = "AiTimeoutError";
    this.model = meta?.model ?? getGeminiModel();
    this.usedFallback = meta?.usedFallback ?? false;
    this.latencyMs = meta?.latencyMs ?? PER_CALL_TIMEOUT_MS;
  }
}

function isTransientError(err: unknown): boolean {
  if (err instanceof AiTimeoutError) return true;
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes("503") ||
    msg.includes("429") ||
    msg.includes("UNAVAILABLE") ||
    msg.includes("RESOURCE_EXHAUSTED") ||
    msg.includes("fetch") ||
    msg.includes("timeout")
  );
}

/**
 * Keeps the static rules byte-identical at the start of `systemInstruction`
 * so Gemini Implicit Context Caching reuses the prefix (~90% input discount).
 * Dynamic per-request user context sits strictly at the tail.
 */
export function buildCacheFriendlySystemPrompt(
  staticRulesPrefix: string,
  dynamicContextLines: string[]
): string {
  if (dynamicContextLines.length === 0) return staticRulesPrefix;
  return `${staticRulesPrefix}\n\nCURRENT USER CONTEXT:\n${dynamicContextLines.join("\n")}`;
}

function buildConversationText<TOperation>(input: {
  message: string;
  history: ChatTurn[];
  draftQueue: TOperation[];
  activeDraftIndex: number | null;
  serializeDraft?: (draft: TOperation) => Record<string, unknown>;
}): string {
  const parts: string[] = [];

  if (input.draftQueue.length > 0) {
    const resolvedIdx =
      input.activeDraftIndex !== null &&
      input.activeDraftIndex >= 0 &&
      input.activeDraftIndex < input.draftQueue.length
        ? input.activeDraftIndex
        : 0;
    const queueLines = input.draftQueue.map((draft, idx) => {
      const marker = idx === resolvedIdx ? " [ACTIVE]" : "";
      const payload = input.serializeDraft ? input.serializeDraft(draft) : draft;
      return `[${idx}]${marker} ${JSON.stringify(payload)}`;
    });
    parts.push(
      `OPEN DRAFT QUEUE (use UPDATE_DRAFT only if the message refers to an open draft; use CREATE_OPERATIONS for new/multiple topics without merging into old drafts; use REPLACE_DRAFT when correcting an operation's type; use CONVERSATION for questions or chat):\n${queueLines.join("\n")}`
    );
  }

  const recent = input.history.slice(-6);
  if (recent.length > 0) {
    const lines = recent.map(
      (turn) => `${turn.role === "user" ? "User" : "Assistant"}: ${turn.text}`
    );
    parts.push(`RECENT HISTORY:\n${lines.join("\n")}`);
  }

  parts.push(`CURRENT USER MESSAGE:\n${input.message}`);
  return parts.join("\n\n");
}

async function generateWithTimeout(params: {
  model: string;
  contents: string | Part[];
  systemInstruction: string;
  responseSchema: Schema;
  usedFallback: boolean;
  startedAtMs: number;
  timeoutMs: number;
}) {
  const ai = getGeminiClient();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const requestPromise = ai.models.generateContent({
      model: params.model,
      contents: params.contents,
      config: {
        systemInstruction: params.systemInstruction,
        responseMimeType: "application/json",
        responseSchema: params.responseSchema,
        temperature: 0.1,
      },
    });
    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () =>
          reject(
            new AiTimeoutError(undefined, {
              model: params.model,
              usedFallback: params.usedFallback,
              latencyMs: Math.round(performance.now() - params.startedAtMs),
            })
          ),
        params.timeoutMs
      );
    });
    return await Promise.race([requestPromise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export interface RunAgentRouterInput<TOperationSchema extends z.ZodTypeAny> {
  message: string;
  image?: { mimeType: string; base64Data: string } | null;
  staticRulesPrefix: string;
  dynamicContextLines: string[];
  responseSchema: Schema;
  operationSchema: TOperationSchema;
  history?: ChatTurn[];
  draftQueue?: Array<z.infer<TOperationSchema>>;
  activeDraftIndex?: number | null;
  serializeDraft?: (draft: z.infer<TOperationSchema>) => Record<string, unknown>;
  normalizeOperation?: (
    op: z.infer<TOperationSchema>
  ) => z.infer<TOperationSchema>;
  defaultConversationFallback?: string;
  timeoutMs?: number;
}

export interface RunAgentRouterResult<TOperation> {
  data: AgentEnvelope<TOperation>;
  usage: AiRequestUsageMeta;
}

/**
 * Multi-topic & multimodal Intent Router runner using @google/genai:
 * - Prompt-cache-friendly static prefix + dynamic tail
 * - Native inlineData image attachment when screenshot is provided
 * - 10s per-call timeout + automatic fallback on 429/503/timeout
 * - Double validation (Gemini responseSchema + Zod superRefine)
 * - Defensive server normalization & degenerate-state coercion
 */
export async function runAgentIntentRouter<
  TOperationSchema extends z.ZodTypeAny,
>(
  input: RunAgentRouterInput<TOperationSchema>
): Promise<RunAgentRouterResult<z.infer<TOperationSchema>>> {
  const systemInstruction = buildCacheFriendlySystemPrompt(
    input.staticRulesPrefix,
    input.dynamicContextLines
  );
  const history = input.history ?? [];
  const draftQueue = input.draftQueue ?? [];
  const textPayload =
    history.length > 0 || draftQueue.length > 0
      ? buildConversationText({
          message: input.message,
          history,
          draftQueue,
          activeDraftIndex: input.activeDraftIndex ?? null,
          serializeDraft: input.serializeDraft,
        })
      : input.message;

  const contents: string | Part[] = input.image
    ? [
        { text: textPayload },
        {
          inlineData: {
            mimeType: input.image.mimeType,
            data: input.image.base64Data,
          },
        },
      ]
    : textPayload;

  const primaryModel = getGeminiModel();
  const timeoutMs = input.timeoutMs ?? PER_CALL_TIMEOUT_MS;
  const startedAtMs = performance.now();

  let modelUsed = primaryModel;
  let usedFallback = false;
  let response;

  try {
    response = await generateWithTimeout({
      model: primaryModel,
      contents,
      systemInstruction,
      responseSchema: input.responseSchema,
      usedFallback: false,
      startedAtMs,
      timeoutMs,
    });
  } catch (err) {
    if (primaryModel !== FALLBACK_GEMINI_MODEL && isTransientError(err)) {
      modelUsed = FALLBACK_GEMINI_MODEL;
      usedFallback = true;
      response = await generateWithTimeout({
        model: FALLBACK_GEMINI_MODEL,
        contents,
        systemInstruction,
        responseSchema: input.responseSchema,
        usedFallback: true,
        startedAtMs,
        timeoutMs,
      });
    } else {
      throw err;
    }
  }

  const latencyMs = Math.max(1, Math.round(performance.now() - startedAtMs));
  const resolvedModel = response.modelVersion?.trim() || modelUsed;
  const tokens = normalizeGeminiTokenUsage(response.usageMetadata);
  const usage: AiRequestUsageMeta = {
    model: resolvedModel,
    usedFallback,
    promptTokens: tokens.promptTokens,
    cachedTokens: tokens.cachedTokens,
    candidatesTokens: tokens.candidatesTokens,
    thoughtsTokens: tokens.thoughtsTokens,
    totalTokens: tokens.totalTokens,
    estimatedCostUsd: estimateGeminiCostUsd(tokens, resolvedModel),
    latencyMs,
  };

  const rawText = response.text?.trim();
  if (!rawText) {
    throw new AiParseError(
      "El asistente devolvió una respuesta vacía. Intenta reformular.",
      usage
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch {
    throw new AiParseError(
      "La respuesta estructurada no fue JSON válido.",
      usage
    );
  }

  const envelopeSchema = createAgentResponseSchema(input.operationSchema);
  const validated = envelopeSchema.safeParse(parsedJson);
  if (!validated.success) {
    throw new AiParseError(
      "La respuesta estructurada no cumplió el esquema esperado.",
      usage
    );
  }

  const envelope = validated.data as AgentEnvelope<z.infer<TOperationSchema>>;
  const normalizedOps = input.normalizeOperation
    ? envelope.operations.map(input.normalizeOperation)
    : envelope.operations;

  // Coerce degenerate operation-mutating actions with 0 operations cleanly to CONVERSATION
  const action =
    (envelope.conversation_action === "CREATE_OPERATIONS" ||
      envelope.conversation_action === "UPDATE_DRAFT" ||
      envelope.conversation_action === "REPLACE_DRAFT") &&
    normalizedOps.length === 0
      ? "CONVERSATION"
      : envelope.conversation_action;

  return {
    data: {
      conversation_action: action,
      target_draft_index: envelope.target_draft_index ?? null,
      assistant_reply:
        envelope.assistant_reply?.trim() ||
        (action === "CONVERSATION"
          ? (input.defaultConversationFallback ?? "¿En qué te puedo ayudar?")
          : null),
      operations:
        action === "CONVERSATION" || action === "DISCARD_DRAFT"
          ? []
          : normalizedOps,
    },
    usage,
  };
}
