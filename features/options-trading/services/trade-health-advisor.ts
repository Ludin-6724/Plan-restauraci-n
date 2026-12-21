import { generateText, Output } from "ai";
import { google } from "@ai-sdk/google";
import { z } from "zod";
import type { AiRequestUsageMeta } from "@/features/ai-agent/types/envelope";
import {
  estimateGeminiCostUsd,
  normalizeAiSdkTokenUsage,
} from "@/features/ai-agent/utils/usage-pricing";
import type { TradeHealthAiAdvice, TradeHealthEvaluation } from "../types";
import { resolveTextAdvisorModelChain } from "./vision-extractor";

export const TradeHealthAdviceSchema = z.object({
  headline: z
    .string()
    .min(5)
    .max(140)
    .describe("Short direct verdict headline in neutral Spanish."),
  is_still_profitable: z
    .boolean()
    .describe(
      "Must match deterministic isStillProfitableForward: whether holding from the CURRENT price still offers positive forward edge."
    ),
  verdict_summary: z
    .string()
    .min(10)
    .max(450)
    .describe(
      "Direct 2-3 sentence answer to the user's question referencing ONLY the verified numbers provided in the prompt."
    ),
  key_reasons: z
    .array(z.string().min(4).max(200))
    .min(2)
    .max(4)
    .describe("2 to 4 concise quantitative reasons explaining why it is or isn't worth holding now."),
  tws_next_steps: z
    .array(z.string().min(4).max(200))
    .min(1)
    .max(3)
    .describe("1 to 3 concrete, copyable next actions to take in Interactive Brokers TWS."),
  discipline_warning: z
    .string()
    .max(220)
    .nullable()
    .describe(
      "Firm discipline reminder if risk rules are threatened (stop breach, red zone, averaging down temptation), or null."
    ),
});

const ADVISOR_SYSTEM_PROMPT = `
You are a disciplined options risk-management coach translating verified deterministic trade-health metrics into direct, plain, professional Spanish advice for an Interactive Brokers trader.

HARD ARCHITECTURAL & RISK GUARDRAILS:
1. NEVER calculate new numbers or contradict any metric inside the provided JSON payload. Cite ONLY the exact verified figures provided.
2. NEVER contradict deterministic exit actions:
   - If deterministic_action is "EXIT_STOP_HIT", "EXIT_OR_ROLL_RED_ZONE", or "EXIT_ANTI_THETA", you MUST recommend exiting/closing (or rolling for Red Zone) immediately. Never argue to "wait and hope".
   - If deterministic_action is "TAKE_PARTIAL_NOW", you MUST recommend taking the 50% partial with a Limit order and moving stop to breakeven.
3. NEVER recommend averaging down (buying more contracts on a losing position), moving the invalidation stop further away, using Market orders on options, or turning a losing Intraday trade into a Swing trade.
4. Answer the user's specific question directly from a forward-looking perspective ("holding at today's price is mathematically identical to opening here").
5. Write in clear, warm, concise neutral Spanish without regional slang.
`.trim();

function stripGooglePrefix(modelId: string): string {
  return modelId.replace(/^google\//i, "").trim();
}

export async function generateTradeHealthAdvice(params: {
  userId: string;
  tradeSummary: {
    symbol: string;
    strategyType: string;
    direction: string;
    horizon: string;
    strikeLabel: string;
    expirationDate: string | null;
    thesisNotes: string;
    partialTaken: boolean;
    stopMovedToBreakeven: boolean;
  };
  evaluation: TradeHealthEvaluation;
  userNote?: string;
}): Promise<{
  advice: TradeHealthAiAdvice | null;
  modelUsed: string;
  usage?: AiRequestUsageMeta;
}> {
  const startedAt = performance.now();
  try {
    const { transport, models } = resolveTextAdvisorModelChain();

    const payload = {
      trade: params.tradeSummary,
      deterministic_action: params.evaluation.action,
      deterministic_severity: params.evaluation.severity,
      is_still_profitable_forward: params.evaluation.isStillProfitableForward,
      deterministic_headline: params.evaluation.headline,
      deterministic_reasons: params.evaluation.reasons,
      metrics: params.evaluation.metrics,
      user_question_or_note: params.userNote?.trim() || "Revisa si sigue siendo rentable y qué me recomiendas hacer ahora.",
    };

    const userPrompt = `Analiza este estado verificado del trade y responde directamente la consulta del trader:\n\n${JSON.stringify(payload, null, 2)}`;

    const abortController = new AbortController();
    const timeout = setTimeout(() => abortController.abort(), 14000);

    try {
      let lastErr: unknown = null;
      for (let i = 0; i < models.length; i++) {
        const candidateModel = models[i];
        try {
          const result =
            transport === "google-direct"
              ? await generateText({
                  model: google(stripGooglePrefix(candidateModel)),
                  maxRetries: 1,
                  temperature: 0.2,
                  reasoning: "minimal",
                  system: ADVISOR_SYSTEM_PROMPT,
                  prompt: userPrompt,
                  output: Output.object({ schema: TradeHealthAdviceSchema }),
                  abortSignal: abortController.signal,
                  providerOptions: {
                    google: { structuredOutputs: true },
                  },
                })
              : await generateText({
                  model: candidateModel,
                  maxRetries: 1,
                  temperature: 0.2,
                  reasoning: "minimal",
                  system: ADVISOR_SYSTEM_PROMPT,
                  prompt: userPrompt,
                  output: Output.object({ schema: TradeHealthAdviceSchema }),
                  abortSignal: abortController.signal,
                  providerOptions: {
                    gateway: {
                      tags: ["feature:options-trade-health-advisor"],
                      user: params.userId,
                    },
                  },
                });

          const out = result.output;
          const modelUsed = result.response?.modelId || candidateModel;
          const tokens = normalizeAiSdkTokenUsage(result.usage);
          const usage: AiRequestUsageMeta = {
            model: modelUsed,
            usedFallback: i > 0,
            promptTokens: tokens.promptTokens,
            cachedTokens: tokens.cachedTokens,
            candidatesTokens: tokens.candidatesTokens,
            thoughtsTokens: tokens.thoughtsTokens,
            totalTokens: tokens.totalTokens,
            estimatedCostUsd: estimateGeminiCostUsd(tokens, modelUsed),
            latencyMs: Math.max(1, Math.round(performance.now() - startedAt)),
          };

          // Enforce hard invariant: AI cannot override deterministic profitability/exit rules
          const isForcedExit =
            params.evaluation.action === "EXIT_STOP_HIT" ||
            params.evaluation.action === "EXIT_OR_ROLL_RED_ZONE" ||
            params.evaluation.action === "EXIT_ANTI_THETA";

          return {
            modelUsed,
            usage,
            advice: {
              headline: out.headline,
              isStillProfitable: isForcedExit ? false : params.evaluation.isStillProfitableForward,
              verdictSummary: out.verdict_summary,
              keyReasons: out.key_reasons,
              twsNextSteps: out.tws_next_steps,
              disciplineWarning: out.discipline_warning,
            },
          };
        } catch (err) {
          lastErr = err;
        }
      }
      throw lastErr ?? new Error("All advisor models failed");
    } finally {
      clearTimeout(timeout);
    }
  } catch (err) {
    console.warn(
      "[options-trading] trade health AI advisor degraded gracefully:",
      err instanceof Error ? err.message : "unknown error"
    );
    return { advice: null, modelUsed: "" };
  }
}
