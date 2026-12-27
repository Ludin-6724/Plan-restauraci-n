import { Type, type Schema } from "@google/genai";
import { z } from "zod";
import {
  FALLBACK_GEMINI_MODEL,
  getGeminiClient,
  getGeminiModel,
} from "@/lib/gemini/client";
import { buildThinkingConfigForModel } from "@/features/ai-agent/services/agent-router";
import {
  estimateGeminiCostUsd,
  normalizeGeminiTokenUsage,
} from "@/features/ai-agent/utils/usage-pricing";
import type { AiRequestUsageMeta } from "@/features/ai-agent/types/envelope";
import {
  formatMoney,
  type FinanceCoachBriefing,
  type FinanceOverviewPayload,
  type StewardshipSnapshot,
} from "../types";
import {
  computeStewardshipSnapshot,
  simulateIncomeAllocation,
} from "../engine/stewardship-engine";

const COACH_TIMEOUT_MS = 16_000;

const briefingZodSchema = z.object({
  headline: z.string().min(1).max(200),
  stewardshipPerspective: z.string().min(1).max(400),
  priorityActions: z
    .array(
      z.object({
        title: z.string().min(1).max(120),
        amountLabel: z.string().min(1).max(60),
        why: z.string().min(1).max(240),
      })
    )
    .min(1)
    .max(4),
  watchouts: z.array(z.string().min(1).max(200)).max(4),
  incomeMilestone: z.string().min(1).max(260),
});

const COACH_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: [
    "headline",
    "stewardshipPerspective",
    "priorityActions",
    "watchouts",
    "incomeMilestone",
  ],
  properties: {
    headline: { type: Type.STRING },
    stewardshipPerspective: { type: Type.STRING },
    priorityActions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: ["title", "amountLabel", "why"],
        properties: {
          title: { type: Type.STRING },
          amountLabel: { type: Type.STRING },
          why: { type: Type.STRING },
        },
      },
    },
    watchouts: { type: Type.ARRAY, items: { type: Type.STRING } },
    incomeMilestone: { type: Type.STRING },
  },
};

const COACH_SYSTEM_PROMPT = `
Eres un mentor financiero senior y consejero de mayordomía sabia en español neutro profesional (cálido, honesto, directo, sin clichés ni sermones largos).

RECIBES un diagnóstico matemático YA CALCULADO (etapa 1..6, capital líquido, tarjetas, deudas con personas, cola de prioridades ordenada y candado de inversiones/opciones).
REGLAS INQUEBRANTABLES:
1. USA EXCLUSIVAMENTE las cifras exactas del diagnóstico recibido. NUNCA inventes montos, fechas ni tasas.
2. NUNCA recomiendes invertir dinero real en acciones u opciones mientras el candado esté activo (deudas de tarjeta o sin fondo de tranquilidad); en ese caso reafirma Paper Trading como entrenamiento sin riesgo mientras construye ingresos por soluciones digitales.
3. Prioriza en este orden: oxígeno básico y mínimos de tarjeta (evitar mora 45-60% anual) -> sobregiros y pago contado de tarjetas -> acuerdos con personas y bola de nieve -> fondo de tranquilidad -> ETFs/acciones -> opciones disciplinadas (máx 10% excedente).
4. Incluye un "incomeMilestone" concreto y alentador: por ejemplo qué desbloquea el próximo ingreso de un proyecto de software o cliente (usando los montos reales de sus mínimos/deudas).
5. Devuelve SIEMPRE JSON válido siguiendo el esquema, conciso y accionable.
`.trim();

const SAAS_COACH_SYSTEM_PROMPT = `
Eres un asesor financiero personal senior en español neutro profesional (claro, práctico, directo y sin clichés).

RECIBES un diagnóstico matemático YA CALCULADO (etapa 1..6, capital líquido, tarjetas, deudas generales, cola de prioridades ordenada y meta de fondo de tranquilidad).
REGLAS INQUEBRANTABLES:
1. USA EXCLUSIVAMENTE las cifras exactas del diagnóstico recibido. NUNCA inventes montos, fechas ni tasas.
2. Prioriza en este orden: liquidez básica y mínimos de tarjeta (evitar mora 45-60% anual) -> sobregiros y pago contado de tarjetas -> cuotas acordadas y salida de deudas -> fondo de tranquilidad (3-6 meses) -> ahorro productivo e inversión patrimonial.
3. NUNCA menciones trading de opciones, Paper Trading, /trading, diezmo ni proyectos de software salvo que el diagnóstico contenga datos de ese tipo.
4. Incluye un "incomeMilestone" concreto y accionable usando los montos reales del usuario (qué desbloquea el próximo ingreso adicional o cobro).
5. Devuelve SIEMPRE JSON válido siguiendo el esquema, conciso y accionable.
`.trim();

/**
 * Deterministic fallback briefing if Gemini times out or is unavailable,
 * guaranteeing scheduled workflows and manual checks never fail silently.
 */
export function buildDeterministicFallbackBriefing(
  snapshot: StewardshipSnapshot,
  isSaasCustomer = false
): FinanceCoachBriefing {
  const cur = snapshot.baseCurrency;
  const top3 = snapshot.priorityQueue.slice(0, 3);

  const priorityActions =
    top3.length > 0
      ? top3.map((item) => ({
          title: item.label,
          amountLabel: formatMoney(item.amountInBase, cur),
          why: item.reason,
        }))
      : [
          {
            title: "Proteger tu fondo y fortalecer tu liquidez",
            amountLabel: formatMoney(snapshot.emergencyFundTargetInBase, cur),
            why: snapshot.nextStageMilestone,
          },
        ];

  const watchouts: string[] = [];
  if (snapshot.hasOverLimitCards) {
    watchouts.push(
      "Tienes al menos una tarjeta sobregirada (disponible negativo): no hagas cargos nuevos y prioriza cubrir mínimo y sobregiro."
    );
  }
  if (snapshot.obligations14dInBase > snapshot.liquidAssetsInBase) {
    watchouts.push(
      `Tus compromisos de los próximos 14 días (${formatMoney(snapshot.obligations14dInBase, cur)}) superan tu capital líquido actual (${formatMoney(snapshot.liquidAssetsInBase, cur)}).`
    );
  }
  if (!isSaasCustomer && !snapshot.investingGate.optionsRealCapitalUnlocked) {
    watchouts.push(
      "Candado de capital activo: mantén /trading en Paper Trading mientras limpias deudas y armas tu fondo."
    );
  } else if (isSaasCustomer && snapshot.totalCardDebtInBase > 0.01) {
    watchouts.push(
      `Prioriza liquidar ${formatMoney(snapshot.totalCardDebtInBase, cur)} en tarjetas para cortar intereses anuales altos antes de comprometer excedentes.`
    );
  }

  const nextWin = Math.max(
    1000,
    Math.ceil(
      (snapshot.unpaidCardMinimums30dInBase + snapshot.essentialReserveTargetInBase) / 500
    ) * 500
  );

  return {
    headline: `${snapshot.stage.title}: enfoque total en orden y flujo`,
    stewardshipPerspective: isSaasCustomer
      ? "El orden financiero se construye paso a paso: cubre primero tus compromisos críticos de los próximos 14 días y dirige cada excedente a eliminar intereses altos y fortalecer tu colchón líquido."
      : "La fidelidad en lo poco abre camino hacia lo mucho: primero protege tu palabra y tus compromisos urgentes, y deja que cada proyecto nuevo reduzca tu carga paso a paso.",
    priorityActions,
    watchouts:
      watchouts.length > 0
        ? watchouts
        : ["Mantén actualizado tu capital actual y sube capturas nuevas tras cada corte de tarjeta."],
    incomeMilestone: isSaasCustomer
      ? `Un ingreso adicional de ${formatMoney(nextWin, cur)} cubre tu reserva inmediata y protege tus pagos críticos del mes.`
      : `Un ingreso nuevo de ${formatMoney(nextWin, cur)} por un proyecto digital cubre tu reserva inmediata y protege tus pagos críticos del mes.`,
  };
}

export async function generateStewardshipBriefing(params: {
  overview: FinanceOverviewPayload;
  incomingAmountInBase?: number | null;
  isSaasCustomer?: boolean;
}): Promise<{
  snapshot: StewardshipSnapshot;
  briefing: FinanceCoachBriefing;
  usage: AiRequestUsageMeta | null;
  usedDeterministicFallback: boolean;
}> {
  const isSaasCustomer = Boolean(params.isSaasCustomer);
  const snapshot = computeStewardshipSnapshot(params.overview, { isSaasCustomer });
  const cur = snapshot.baseCurrency;
  const sampleAllocation =
    params.incomingAmountInBase && params.incomingAmountInBase > 0
      ? simulateIncomeAllocation(params.overview, params.incomingAmountInBase, {
          isNewIncome: true,
          isSaasCustomer,
        })
      : null;

  const queueSummary = snapshot.priorityQueue
    .slice(0, 6)
    .map(
      (q) =>
        `${q.rank}. ${q.label}: ${formatMoney(q.amountInBase, cur)}${q.dueDate ? ` (vence ${q.dueDate}, ${q.daysUntil}d)` : ""} — ${q.reason}`
    )
    .join("\n");

  const allocSummary = sampleAllocation
    ? `\nSIMULACION_INGRESO_NUEVO (${formatMoney(sampleAllocation.incomingAmountInBase, cur)}):\n${sampleAllocation.steps
        .map(
          (s) =>
            `- ${s.order}. ${s.label}: ${formatMoney(s.allocatedInBase, cur)} (${s.impactNote})`
        )
        .join("\n")}`
    : "";

  const prompt = `
DIAGNOSTICO FINANCIERO DETERMINISTA (${snapshot.asOfDate}, moneda base=${cur}):
- Etapa actual: ${snapshot.stage.title} (${snapshot.stage.stageNumber}/6)
- Siguiente hito: ${snapshot.nextStageMilestone}
- Capital actual líquido: ${formatMoney(snapshot.liquidAssetsInBase, cur)}
- Piso esencial mensual: ${formatMoney(snapshot.monthlyEssentialExpenses, cur)} | Reserva oxígeno 15d: ${formatMoney(snapshot.essentialReserveTargetInBase, cur)} | Meta fondo emergencia: ${formatMoney(snapshot.emergencyFundTargetInBase, cur)}
${isSaasCustomer ? `- Apartado configurado sobre ingresos nuevos: ${snapshot.givingPct}%` : `- Generosidad/diezmo configurado sobre ingresos nuevos: ${snapshot.givingPct}%`}
- Deuda total tarjetas: ${formatMoney(snapshot.totalCardDebtInBase, cur)} (sobregiro=${snapshot.hasOverLimitCards ? "SI" : "NO"}, mínimos 30d=${formatMoney(snapshot.unpaidCardMinimums30dInBase, cur)}, contado 30d=${formatMoney(snapshot.unpaidCardContado30dInBase, cur)})
- Deudas generales (personas/préstamos): ${formatMoney(snapshot.totalGeneralDebtInBase, cur)}
- Deuda total consolidada: ${formatMoney(snapshot.totalDebtInBase, cur)}
- Compromisos innegociables próximos 14d: ${formatMoney(snapshot.obligations14dInBase, cur)} | Margen libre 14d: ${formatMoney(snapshot.freeCashAbove14dInBase, cur)}
- Estado de meta de inversión: ${snapshot.investingGate.gateMessage}

COLA DE PRIORIDADES DE PAGO:
${queueSummary || "(Sin pagos urgentes pendientes)"}
${allocSummary}

Redacta el diagnóstico financiero en JSON estricto.
`.trim();

  const startedAt = performance.now();
  const primaryModel = getGeminiModel();
  const fallbackModel = FALLBACK_GEMINI_MODEL;

  try {
    const ai = getGeminiClient();
    const runModel = async (model: string) => {
      const thinkingConfig = buildThinkingConfigForModel(model);
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const reqPromise = ai.models.generateContent({
          model,
          contents: [{ text: prompt }],
          config: {
            systemInstruction: isSaasCustomer
              ? SAAS_COACH_SYSTEM_PROMPT
              : COACH_SYSTEM_PROMPT,
            responseMimeType: "application/json",
            responseSchema: COACH_RESPONSE_SCHEMA,
            temperature: 0.25,
            maxOutputTokens: 900,
            ...(thinkingConfig ? { thinkingConfig } : {}),
          },
        });
        const timeoutPromise = new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error("Coach IA timeout")),
            COACH_TIMEOUT_MS
          );
        });
        return await Promise.race([reqPromise, timeoutPromise]);
      } finally {
        if (timer) clearTimeout(timer);
      }
    };

    let response;
    let usedFallbackModel = false;
    let modelUsed = primaryModel;
    try {
      response = await runModel(primaryModel);
    } catch {
      if (primaryModel !== fallbackModel) {
        usedFallbackModel = true;
        modelUsed = fallbackModel;
        response = await runModel(fallbackModel);
      } else {
        throw new Error("Coach IA unavailable");
      }
    }

    const rawText = response.text?.trim();
    if (!rawText) throw new Error("Empty coach response");
    const parsed = briefingZodSchema.parse(JSON.parse(rawText));

    const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));
    const resolvedModel = response.modelVersion?.trim() || modelUsed;
    const tokens = normalizeGeminiTokenUsage(response.usageMetadata);
    const usage: AiRequestUsageMeta = {
      model: resolvedModel,
      usedFallback: usedFallbackModel,
      promptTokens: tokens.promptTokens,
      cachedTokens: tokens.cachedTokens,
      candidatesTokens: tokens.candidatesTokens,
      thoughtsTokens: tokens.thoughtsTokens,
      totalTokens: tokens.totalTokens,
      estimatedCostUsd: estimateGeminiCostUsd(tokens, resolvedModel),
      latencyMs,
    };

    return {
      snapshot,
      briefing: parsed,
      usage,
      usedDeterministicFallback: false,
    };
  } catch {
    return {
      snapshot,
      briefing: buildDeterministicFallbackBriefing(snapshot, isSaasCustomer),
      usage: null,
      usedDeterministicFallback: true,
    };
  }
}
