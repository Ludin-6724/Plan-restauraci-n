import { MediaResolution, Type, type Schema } from "@google/genai";
import { z } from "zod";
import {
  FALLBACK_GEMINI_MODEL,
  getGeminiClient,
  getGeminiModel,
  getGeminiVisionModel,
} from "@/lib/gemini/client";
import { buildThinkingConfigForModel } from "@/features/ai-agent/services/agent-router";
import {
  estimateGeminiCostUsd,
  normalizeGeminiTokenUsage,
} from "@/features/ai-agent/utils/usage-pricing";
import type { AiRequestUsageMeta } from "@/features/ai-agent/types/envelope";
import {
  FINANCE_ACCOUNT_TYPES,
  FINANCE_DEBT_CATEGORIES,
  normalizeCurrencyCode,
  type FinanceAccountType,
  type FinanceDebtCategory,
} from "../types";
import { round2 } from "../engine/billing-cycle";

const STATEMENT_OCR_TIMEOUT_MS = 30_000;

export interface StatementImageInput {
  base64Data: string;
  mimeType: "image/png" | "image/jpeg" | "image/webp";
}

export const STATEMENT_ITEM_KINDS = ["credit_card", "bank_account", "debt"] as const;
export type StatementItemKind = (typeof STATEMENT_ITEM_KINDS)[number];

export interface ExtractedStatementItem {
  kind: StatementItemKind;
  name: string;
  institution: string;
  last4: string;
  account_type: FinanceAccountType;
  debt_category: FinanceDebtCategory;
  currency: string;
  current_balance: number;
  available_credit: number | null;
  statement_balance: number | null;
  minimum_payment: number | null;
  credit_limit: number | null;
  secondary_currency: string | null;
  secondary_balance: number;
  secondary_available_credit: number | null;
  secondary_statement_balance: number | null;
  secondary_minimum_payment: number | null;
  cut_off_day: number | null;
  payment_due_day: number | null;
  due_date: string | null;
  notes: string;
}

export interface NormalizedStatementExtraction {
  sourceInstitution: string | null;
  summaryNote: string | null;
  extractionConfidence: "high" | "medium" | "low";
  items: ExtractedStatementItem[];
}

const rawItemSchema = z.object({
  kind: z.enum(STATEMENT_ITEM_KINDS).optional().default("credit_card"),
  name: z.string().nullable().optional().default(null),
  institution: z.string().nullable().optional().default(null),
  last4: z.string().nullable().optional().default(null),
  account_type: z.enum(FINANCE_ACCOUNT_TYPES).nullable().optional().default(null),
  debt_category: z.enum(FINANCE_DEBT_CATEGORIES).nullable().optional().default(null),
  currency: z.string().nullable().optional().default(null),
  current_balance: z.number().nullable().optional().default(null),
  available_credit: z.number().nullable().optional().default(null),
  statement_balance: z.number().nullable().optional().default(null),
  minimum_payment: z.number().nullable().optional().default(null),
  credit_limit: z.number().nullable().optional().default(null),
  secondary_currency: z.string().nullable().optional().default(null),
  secondary_balance: z.number().nullable().optional().default(null),
  secondary_available_credit: z.number().nullable().optional().default(null),
  secondary_statement_balance: z.number().nullable().optional().default(null),
  secondary_minimum_payment: z.number().nullable().optional().default(null),
  cut_off_day: z.number().nullable().optional().default(null),
  payment_due_day: z.number().nullable().optional().default(null),
  due_date: z.string().nullable().optional().default(null),
  notes: z.string().nullable().optional().default(null),
});

const rawExtractionSchema = z.object({
  source_institution: z.string().nullable().optional().default(null),
  summary_note: z.string().nullable().optional().default(null),
  extraction_confidence: z.enum(["high", "medium", "low"]).optional().default("medium"),
  items: z.array(rawItemSchema).max(10).optional().default([]),
});

const STATEMENT_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: ["extraction_confidence", "items"],
  properties: {
    source_institution: { type: Type.STRING, nullable: true },
    summary_note: { type: Type.STRING, nullable: true },
    extraction_confidence: { type: Type.STRING, enum: ["high", "medium", "low"] },
    items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: ["kind", "currency", "current_balance"],
        properties: {
          kind: { type: Type.STRING, enum: [...STATEMENT_ITEM_KINDS] },
          name: { type: Type.STRING, nullable: true },
          institution: { type: Type.STRING, nullable: true },
          last4: { type: Type.STRING, nullable: true },
          account_type: { type: Type.STRING, enum: [...FINANCE_ACCOUNT_TYPES], nullable: true },
          debt_category: {
            type: Type.STRING,
            enum: [...FINANCE_DEBT_CATEGORIES],
            nullable: true,
          },
          currency: { type: Type.STRING, nullable: true },
          current_balance: { type: Type.NUMBER, nullable: true },
          available_credit: { type: Type.NUMBER, nullable: true },
          statement_balance: { type: Type.NUMBER, nullable: true },
          minimum_payment: { type: Type.NUMBER, nullable: true },
          credit_limit: { type: Type.NUMBER, nullable: true },
          secondary_currency: { type: Type.STRING, nullable: true },
          secondary_balance: { type: Type.NUMBER, nullable: true },
          secondary_available_credit: { type: Type.NUMBER, nullable: true },
          secondary_statement_balance: { type: Type.NUMBER, nullable: true },
          secondary_minimum_payment: { type: Type.NUMBER, nullable: true },
          cut_off_day: { type: Type.INTEGER, nullable: true },
          payment_due_day: { type: Type.INTEGER, nullable: true },
          due_date: { type: Type.STRING, nullable: true },
          notes: { type: Type.STRING, nullable: true },
        },
      },
    },
  },
};

const STATEMENT_SYSTEM_PROMPT = `
Eres un extractor contable de alta precisión para capturas de banca en línea de Guatemala y Latinoamérica (Banco Industrial / Bi en Línea, BAC Credomatic, Banrural, Promerica, G&T Continental, BAM, Ficohsa) y estados de cuenta / préstamos / facturas.

Devuelve SIEMPRE JSON estricto siguiendo el esquema. NUNCA inventes montos ni fechas no visibles.

REGLAS CRÍTICAS PARA TARJETAS DE CRÉDITO (kind="credit_card"):
1. TARJETAS BIMONEDA (Q y US$ en la MISMA fila de tarjeta, ej. "4487-XXXX-XXXX-3383" con sub-filas "Q" y "US$"):
   - Emite UN SOLO objeto credit_card (NUNCA dupliques la tarjeta en 2 filas).
   - Moneda principal (Q / GTQ): currency="GTQ", current_balance = columna SALDO en Q, statement_balance = columna PAGO CONTADO en Q, minimum_payment = columna PAGO MÍNIMO en Q.
   - Moneda secundaria (US$ / USD): secondary_currency="USD", secondary_balance = columna SALDO en US$, secondary_statement_balance = columna PAGO CONTADO en US$, secondary_minimum_payment = columna PAGO MÍNIMO en US$.
   - Si la tarjeta solo muestra UNA moneda, deja secondary_currency=null y secondary_balance=null.
   - IMPORTANTE (tablas resumen tras fecha de corte, ej. Banco Industrial): si la tabla muestra una sub-fila "US$" o "$" con 0.00 en SALDO/PAGO CONTADO mientras sí hay deuda en Q, agrega en notes: "Tabla resumen muestra US$ 0.00; verificar pantalla de pago en dólares". Nunca inventes montos que no aparezcan en la imagen.
2. FECHAS EN FORMATO LATINO DD/MM/YYYY (ej. "25/12/2026" y "19/12/2026"):
   - El PRIMER número es el DÍA (1..31). "25/12/2026" -> cut_off_day=25. "19/12/2026" -> payment_due_day=19.
   - NUNCA confundas mes con día.
3. IDENTIFICACIÓN DE TARJETA:
   - last4 = últimos 4 dígitos exactos del número enmascarado ("4487-XXXX-XXXX-3383" -> "3383").
   - Si el número empieza con 4 -> Visa; con 5 -> Mastercard; con 3 -> Amex.
   - Si reconoces el portal (ej. encabezado azul oscuro "Tarjetas de Crédito" con columnas NÚMERO DE TARJETA | NOMBRE | FECHA CORTE | FECHA PAGO | MON. | DISPONIBLE | SALDO | PAGO MÍNIMO | PAGO CONTADO), institution="Banco Industrial" (o la institución visible) y name="BI Visa" (o "<Banco> <Red>").
4. SALDOS Y DISPONIBLE:
   - SALDO / "Saldo al día" = current_balance (DEUDA total acumulada, siempre positiva si hay deuda; en secundaria = secondary_balance).
   - DISPONIBLE / "Disponible para compras" = available_credit (en moneda principal) y secondary_available_credit (en moneda secundaria). CONSERVA EL SIGNO NEGATIVO EXACTO cuando esté sobregirada (ej. "Q -890.24" -> available_credit=-890.24, "$ -111.28" -> secondary_available_credit=-111.28, "Q -261.70 / Equivalente a $ -32.71" -> available_credit=-261.70, secondary_available_credit=-32.71). NUNCA confundas DISPONIBLE con SALDO ni con credit_limit.
   - PAGO CONTADO / "Saldo al corte" / Pago para no generar intereses = statement_balance (y secondary_statement_balance).
   - PAGO MÍNIMO = minimum_payment (y secondary_minimum_payment).
   - Solo llena credit_limit si aparece explícitamente como "Límite de crédito" (usa el monto en moneda principal, ej. "Q6,400.00" -> credit_limit=6400).
   - Convierte comas de miles correctamente ("1,768.16" -> 1768.16).
5. MÚLTIPLES CAPTURAS DE UNA MISMA PANTALLA MÓVIL (scroll en app bancaria como Banrural, BAC, BI Móvil, Promerica):
   - Cuando recibas 2 a 4 imágenes que corresponden a la MISMA tarjeta desplazada verticalmente (ej. imagen 1 muestra marca/nombre como "SUEÑA BANRURAL VISA", Saldo al corte, Saldo al día, Disponible, Fecha de corte y Fecha de pago; e imagen 2 muestra las mismas fechas arriba + Pago mínimo y Límite de crédito abajo), FUSIONA todos los campos en UN SOLO objeto credit_card completo. NUNCA emitas dos tarjetas parciales ni dupliques.
   - Si las capturas muestran tarjetas CLARAMENTE distintas (distintos last4, bancos o productos distintos), emite un objeto por cada tarjeta distinta.

OTROS DOCUMENTOS:
- Cuentas monetarias / ahorro / saldo bancario (incluyendo Banrural "Ahorros Banrural" / "Saldo disponible" / "Saldo actual", Bi en Línea, BAC) -> kind="bank_account", account_type="checking"|"savings", institution=(ej. "Banrural", "Banco Industrial"), current_balance=saldo real disponible/actual visible.
- Pasarela Recurrente (capturas del panel de Recurrente mostrando saldo disponible, balance por retirar, actividad o liquidaciones) -> kind="bank_account", account_type="checking", institution="Recurrente", name="Cuenta Recurrente", current_balance=saldo disponible/actual visible; si aparecen comisiones o cargos FEL visibles, inclúyelos brevemente en notes.
- Préstamos, cuotas bancarias, impuestos (SAT) o facturas/deudas pendientes -> kind="debt", name=acreedor/entidad, current_balance=saldo pendiente, minimum_payment=cuota mensual (si visible), due_date="YYYY-MM-DD" (si visible).
`.trim();

function clampDay(v: number | null | undefined): number | null {
  if (v === null || v === undefined || !Number.isFinite(v)) return null;
  const n = Math.round(v);
  if (n < 1 || n > 31) return null;
  return n;
}

function cleanNonNegative(v: number | null | undefined): number | null {
  if (v === null || v === undefined || !Number.isFinite(v)) return null;
  return round2(Math.max(0, v));
}

function cleanSigned(v: number | null | undefined): number | null {
  if (v === null || v === undefined || !Number.isFinite(v)) return null;
  return round2(v);
}

function cleanLast4(raw: string | null | undefined): string {
  if (!raw) return "";
  const digits = raw.replace(/\D/g, "");
  return digits.length >= 4 ? digits.slice(-4) : "";
}

function normalizeMergeKey(raw: string): string {
  return raw
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isGenericCardName(name: string): boolean {
  const n = normalizeMergeKey(name);
  return (
    !n ||
    n === "tarjeta de credito" ||
    n === "tarjeta" ||
    n === "credit card" ||
    n === "visa" ||
    n === "mastercard"
  );
}

function shouldMergeCreditCardItems(
  a: ExtractedStatementItem,
  b: ExtractedStatementItem
): boolean {
  if (a.kind !== "credit_card" || b.kind !== "credit_card") return false;
  // Different explicit last4 -> definitely distinct cards
  if (a.last4 && b.last4 && a.last4 !== b.last4) return false;
  // Same explicit last4 -> definitely same card
  if (a.last4 && b.last4 && a.last4 === b.last4) return true;

  // One partial scrolled screenshot has balance=0 while carrying minimum_payment / credit_limit,
  // and shares matching cut_off/due days or institution/name
  const sameDates =
    (a.cut_off_day !== null && b.cut_off_day !== null && a.cut_off_day === b.cut_off_day) ||
    (a.payment_due_day !== null &&
      b.payment_due_day !== null &&
      a.payment_due_day === b.payment_due_day);
  const nameA = normalizeMergeKey(a.name);
  const nameB = normalizeMergeKey(b.name);
  const sameNamedIdentity =
    Boolean(nameA && nameB) &&
    !isGenericCardName(a.name) &&
    !isGenericCardName(b.name) &&
    (nameA === nameB || nameA.includes(nameB) || nameB.includes(nameA));

  const oneIsPartialComplementary =
    (a.current_balance === 0 && b.current_balance > 0) ||
    (b.current_balance === 0 && a.current_balance > 0);

  if (sameNamedIdentity && (sameDates || oneIsPartialComplementary)) {
    return true;
  }
  if (oneIsPartialComplementary && sameDates) {
    return true;
  }
  return false;
}

function mergeTwoCreditCardItems(
  a: ExtractedStatementItem,
  b: ExtractedStatementItem
): ExtractedStatementItem {
  const primary = a.current_balance >= b.current_balance ? a : b;
  const secondary = primary === a ? b : a;

  const pickName =
    !isGenericCardName(primary.name)
      ? primary.name
      : !isGenericCardName(secondary.name)
        ? secondary.name
        : primary.name;

  const secondaryCurrency = primary.secondary_currency || secondary.secondary_currency;
  const secondaryBalance =
    primary.secondary_balance > 0 ? primary.secondary_balance : secondary.secondary_balance;

  const mergedNotes = [primary.notes, secondary.notes]
    .map((s) => s.trim())
    .filter(Boolean)
    .filter((v, idx, arr) => arr.indexOf(v) === idx)
    .join(" · ")
    .slice(0, 500);

  return {
    ...primary,
    name: pickName,
    institution: primary.institution || secondary.institution,
    last4: primary.last4 || secondary.last4,
    current_balance:
      primary.current_balance > 0 ? primary.current_balance : secondary.current_balance,
    available_credit: primary.available_credit ?? secondary.available_credit,
    statement_balance: primary.statement_balance ?? secondary.statement_balance,
    minimum_payment: primary.minimum_payment ?? secondary.minimum_payment,
    credit_limit: primary.credit_limit ?? secondary.credit_limit,
    secondary_currency: secondaryCurrency,
    secondary_balance: secondaryCurrency ? secondaryBalance : 0,
    secondary_available_credit: secondaryCurrency
      ? primary.secondary_available_credit ?? secondary.secondary_available_credit
      : null,
    secondary_statement_balance: secondaryCurrency
      ? primary.secondary_statement_balance ?? secondary.secondary_statement_balance
      : null,
    secondary_minimum_payment: secondaryCurrency
      ? primary.secondary_minimum_payment ?? secondary.secondary_minimum_payment
      : null,
    cut_off_day: primary.cut_off_day ?? secondary.cut_off_day,
    payment_due_day: primary.payment_due_day ?? secondary.payment_due_day,
    due_date: primary.due_date ?? secondary.due_date,
    notes: mergedNotes,
  };
}

function mergeScrolledDuplicates(items: ExtractedStatementItem[]): ExtractedStatementItem[] {
  const merged: ExtractedStatementItem[] = [];
  for (const item of items) {
    const matchIdx = merged.findIndex((existing) =>
      shouldMergeCreditCardItems(existing, item)
    );
    if (matchIdx >= 0) {
      merged[matchIdx] = mergeTwoCreditCardItems(merged[matchIdx]!, item);
    } else {
      merged.push(item);
    }
  }
  return merged;
}

/**
 * Pure deterministic normalizer for Gemini Vision output (100% unit-testable).
 */
export function normalizeExtractedStatementPayload(
  rawJson: unknown,
  baseCurrency = "GTQ"
): NormalizedStatementExtraction {
  const parsed = rawExtractionSchema.parse(rawJson);
  const sourceInstitution = parsed.source_institution?.trim().slice(0, 100) || null;
  const summaryNote = parsed.summary_note?.trim().slice(0, 300) || null;

  const items: ExtractedStatementItem[] = [];

  for (const raw of parsed.items) {
    const kind = raw.kind ?? "credit_card";
    const last4 = cleanLast4(raw.last4);
    const institution = (raw.institution?.trim() || sourceInstitution || "").slice(0, 100);
    const primaryCurrency = normalizeCurrencyCode(raw.currency, baseCurrency);

    const rawSecCur = raw.secondary_currency
      ? normalizeCurrencyCode(raw.secondary_currency, "USD")
      : null;
    const hasSecondaryNumbers =
      (raw.secondary_balance !== null && raw.secondary_balance !== undefined && raw.secondary_balance > 0) ||
      (raw.secondary_available_credit !== null &&
        raw.secondary_available_credit !== undefined &&
        raw.secondary_available_credit !== 0) ||
      (raw.secondary_statement_balance !== null &&
        raw.secondary_statement_balance !== undefined &&
        raw.secondary_statement_balance > 0) ||
      (raw.secondary_minimum_payment !== null &&
        raw.secondary_minimum_payment !== undefined &&
        raw.secondary_minimum_payment > 0);

    const secondaryCurrency =
      kind === "credit_card" && rawSecCur && rawSecCur !== primaryCurrency && hasSecondaryNumbers
        ? rawSecCur
        : null;

    const currentBalance =
      raw.current_balance !== null && raw.current_balance !== undefined && Number.isFinite(raw.current_balance)
        ? kind === "bank_account"
          ? round2(raw.current_balance)
          : round2(Math.max(0, raw.current_balance))
        : 0;

    const availableCredit = kind === "credit_card" ? cleanSigned(raw.available_credit) : null;
    const statementBalance = cleanNonNegative(raw.statement_balance);
    const minimumPayment = cleanNonNegative(raw.minimum_payment);
    const creditLimit = cleanNonNegative(raw.credit_limit);

    const secondaryBalance = secondaryCurrency
      ? round2(Math.max(0, raw.secondary_balance ?? 0))
      : 0;
    const secondaryAvailableCredit = secondaryCurrency
      ? cleanSigned(raw.secondary_available_credit)
      : null;
    const secondaryStatementBalance = secondaryCurrency
      ? cleanNonNegative(raw.secondary_statement_balance)
      : null;
    const secondaryMinimumPayment = secondaryCurrency
      ? cleanNonNegative(raw.secondary_minimum_payment)
      : null;

    const derivedName =
      raw.name?.trim() ||
      (kind === "credit_card"
        ? institution && last4
          ? `${institution} ••••${last4}`
          : last4
            ? `Tarjeta ••••${last4}`
            : institution || "Tarjeta de crédito"
        : kind === "bank_account"
          ? institution || "Cuenta bancaria"
          : institution || "Deuda pendiente");

    const accountType: FinanceAccountType =
      kind === "credit_card"
        ? "credit_card"
        : kind === "bank_account"
          ? raw.account_type === "savings" || raw.account_type === "cash"
            ? raw.account_type
            : "checking"
          : "loan";

    const dueDate =
      raw.due_date && /^\d{4}-\d{2}-\d{2}$/.test(raw.due_date.trim())
        ? raw.due_date.trim()
        : null;

    items.push({
      kind,
      name: derivedName.slice(0, 120),
      institution,
      last4,
      account_type: accountType,
      debt_category: raw.debt_category ?? "loan",
      currency: primaryCurrency,
      current_balance: currentBalance,
      available_credit: availableCredit,
      statement_balance: statementBalance,
      minimum_payment: minimumPayment,
      credit_limit: creditLimit,
      secondary_currency: secondaryCurrency,
      secondary_balance: secondaryBalance,
      secondary_available_credit: secondaryAvailableCredit,
      secondary_statement_balance: secondaryStatementBalance,
      secondary_minimum_payment: secondaryMinimumPayment,
      cut_off_day: clampDay(raw.cut_off_day),
      payment_due_day: clampDay(raw.payment_due_day),
      due_date: dueDate,
      notes: (raw.notes ?? "").trim().slice(0, 500),
    });
  }

  return {
    sourceInstitution,
    summaryNote,
    extractionConfidence: parsed.extraction_confidence,
    items: mergeScrolledDuplicates(items),
  };
}

export async function extractFinanceStatementFromImage(params: {
  images?: StatementImageInput[];
  imageBase64?: string;
  mimeType?: "image/png" | "image/jpeg" | "image/webp";
  baseCurrency: string;
  hintText?: string | null;
}): Promise<{
  extracted: NormalizedStatementExtraction;
  usage: AiRequestUsageMeta;
  modelUsed: string;
  usedFallbackModel: boolean;
}> {
  const imageList: StatementImageInput[] =
    params.images && params.images.length > 0
      ? params.images
      : params.imageBase64 && params.mimeType
        ? [{ base64Data: params.imageBase64, mimeType: params.mimeType }]
        : [];

  if (imageList.length === 0) {
    throw new Error("Debes adjuntar al menos una captura bancaria.");
  }

  const ai = getGeminiClient();
  const primaryModel = getGeminiVisionModel();
  const fallbackModel =
    getGeminiModel() !== primaryModel ? getGeminiModel() : FALLBACK_GEMINI_MODEL;
  const startedAt = performance.now();

  const multiLead =
    imageList.length > 1
      ? `Recibes ${imageList.length} capturas bancarias juntas. Si son partes desplazadas (scroll) de la MISMA tarjeta de crédito, fusiona todos los campos (deuda/saldo al día, saldo al corte/pago contado, disponible con signo, pago mínimo, límite de crédito, fechas de corte y pago) en UN SOLO registro bimoneda sin duplicar.`
      : "Extrae todas las tarjetas de crédito (incluyendo saldos bimoneda Q y US$, disponible con signo, corte, pago, pago mínimo, límite y pago contado), cuentas bancarias o deudas visibles en esta captura.";

  const promptText = params.hintText
    ? `${multiLead}\nContexto del usuario: ${params.hintText}`
    : multiLead;

  const runModel = async (model: string, includeOptionalHints: boolean) => {
    const thinkingConfig = includeOptionalHints
      ? buildThinkingConfigForModel(model)
      : undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const reqPromise = ai.models.generateContent({
        model,
        contents: [
          { text: promptText },
          ...imageList.map((img) => ({
            inlineData: {
              mimeType: img.mimeType,
              data: img.base64Data,
            },
          })),
        ],
        config: {
          systemInstruction: STATEMENT_SYSTEM_PROMPT,
          responseMimeType: "application/json",
          responseSchema: STATEMENT_RESPONSE_SCHEMA,
          temperature: 0.05,
          maxOutputTokens: 1800,
          ...(thinkingConfig ? { thinkingConfig } : {}),
          ...(includeOptionalHints
            ? { mediaResolution: MediaResolution.MEDIA_RESOLUTION_HIGH }
            : {}),
        },
      });
      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("Tiempo agotado al leer la captura bancaria.")),
          STATEMENT_OCR_TIMEOUT_MS
        );
      });
      return await Promise.race([reqPromise, timeoutPromise]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  };

  let response;
  let modelUsed = primaryModel;
  let usedFallbackModel = false;

  try {
    try {
      response = await runModel(primaryModel, true);
    } catch (firstErr) {
      const msg = (firstErr instanceof Error ? firstErr.message : String(firstErr)).toLowerCase();
      if (
        (msg.includes("thinking") || msg.includes("media_resolution")) &&
        msg.includes("400")
      ) {
        response = await runModel(primaryModel, false);
      } else {
        throw firstErr;
      }
    }
  } catch (err) {
    if (primaryModel !== fallbackModel) {
      modelUsed = fallbackModel;
      usedFallbackModel = true;
      response = await runModel(fallbackModel, true);
    } else {
      throw err;
    }
  }

  const rawText = response.text?.trim();
  if (!rawText) {
    throw new Error("No se pudieron leer datos de la captura. Intenta con una imagen más nítida.");
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch {
    throw new Error("La lectura de la captura no devolvió un formato estructurado válido.");
  }

  const extracted = normalizeExtractedStatementPayload(parsedJson, params.baseCurrency);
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

  return { extracted, usage, modelUsed: resolvedModel, usedFallbackModel };
}
