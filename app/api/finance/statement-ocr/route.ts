import { after, NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { createClient } from "@/lib/supabase/server";
import { parseAndValidateImageDataUrl } from "@/lib/security/image-validation";
import { logAiUsageSafely } from "@/features/ai-agent/services/usage-service";
import { AiQuotaError, assertAiQuota } from "@/features/ai-agent/services/quota-guard";
import { ONBOARDING_FREE_ACTION_PREFIX } from "@/features/finance-saas/services/saas-service";
import {
  getOrInitFinancePreferences,
  listFinanceAccounts,
  listFinanceDebts,
} from "@/features/finance/services/finance-repository";
import {
  extractFinanceStatementFromImage,
  type ExtractedStatementItem,
} from "@/features/finance/services/statement-vision-extractor";
import type { FinanceAccount, FinanceDebt } from "@/features/finance/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 45;

const MAX_IMAGES_PER_SCAN = 4;
const MAX_TOTAL_BASE64_CHARS = 4_200_000;

function normalizeName(raw: string): string {
  return raw
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseImageDataUrl(
  dataUrl: string
): { mimeType: "image/png" | "image/jpeg" | "image/webp"; base64Data: string } | null {
  const validated = parseAndValidateImageDataUrl(dataUrl, 5 * 1024 * 1024);
  if (!validated) return null;
  return {
    mimeType: validated.mimeType,
    base64Data: validated.base64Data,
  };
}

export interface StatementOcrMatchedItem {
  extracted: ExtractedStatementItem;
  action: "create" | "update";
  matchedAccountId: string | null;
  matchedDebtId: string | null;
  existingSnapshot: {
    name: string;
    last4: string;
    currency: string;
    current_balance: number;
    statement_balance: number | null;
    minimum_payment: number | null;
    secondary_currency: string | null;
    secondary_balance: number;
    secondary_statement_balance: number | null;
    secondary_minimum_payment: number | null;
    cut_off_day: number | null;
    payment_due_day: number | null;
  } | null;
}

function matchExtractedItem(
  item: ExtractedStatementItem,
  accounts: FinanceAccount[],
  debts: FinanceDebt[],
  targetAccount: FinanceAccount | null
): StatementOcrMatchedItem {
  if (item.kind === "debt") {
    const normName = normalizeName(item.name);
    const matchedDebt =
      debts.find(
        (d) =>
          d.status === "active" &&
          (normalizeName(d.creditor) === normName ||
            normalizeName(d.creditor).includes(normName) ||
            normName.includes(normalizeName(d.creditor)))
      ) ?? null;

    return {
      extracted: item,
      action: matchedDebt ? "update" : "create",
      matchedAccountId: null,
      matchedDebtId: matchedDebt?.id ?? null,
      existingSnapshot: matchedDebt
        ? {
            name: matchedDebt.creditor,
            last4: "",
            currency: matchedDebt.currency,
            current_balance: matchedDebt.remaining_balance,
            statement_balance: null,
            minimum_payment: matchedDebt.monthly_payment,
            secondary_currency: null,
            secondary_balance: 0,
            secondary_statement_balance: null,
            secondary_minimum_payment: null,
            cut_off_day: null,
            payment_due_day: null,
          }
        : null,
    };
  }

  // Credit card or bank account matching: targetAccount (if compatible) -> last4 -> institution+name
  let matched: FinanceAccount | null = null;
  if (
    targetAccount &&
    ((item.kind === "credit_card" && targetAccount.account_type === "credit_card") ||
      (item.kind === "bank_account" && targetAccount.account_type !== "credit_card"))
  ) {
    if (!item.last4 || !targetAccount.last4 || targetAccount.last4 === item.last4) {
      matched = targetAccount;
    }
  }

  if (!matched && item.last4) {
    matched =
      accounts.find(
        (a) =>
          a.last4 === item.last4 &&
          (item.kind === "credit_card"
            ? a.account_type === "credit_card"
            : a.account_type !== "credit_card")
      ) ?? null;
  }

  if (!matched) {
    const normItem = normalizeName(`${item.institution} ${item.name}`);
    matched =
      accounts.find((a) => {
        if (item.kind === "credit_card" && a.account_type !== "credit_card") return false;
        if (item.kind === "bank_account" && a.account_type === "credit_card") return false;
        const normAcc = normalizeName(`${a.institution} ${a.name}`);
        return normAcc === normItem || (normItem.length >= 4 && normAcc.includes(normItem));
      }) ?? null;
  }

  return {
    extracted: item,
    action: matched ? "update" : "create",
    matchedAccountId: matched?.id ?? null,
    matchedDebtId: null,
    existingSnapshot: matched
      ? {
          name: matched.name,
          last4: matched.last4,
          currency: matched.currency,
          current_balance: matched.current_balance,
          statement_balance: matched.statement_balance,
          minimum_payment: matched.minimum_payment,
          secondary_currency: matched.secondary_currency ?? null,
          secondary_balance: matched.secondary_balance ?? 0,
          secondary_statement_balance: matched.secondary_statement_balance ?? null,
          secondary_minimum_payment: matched.secondary_minimum_payment ?? null,
          cut_off_day: matched.cut_off_day,
          payment_due_day: matched.payment_due_day,
        }
      : null,
  };
}

export async function POST(request: Request) {
  const startedAt = performance.now();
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

    const body = (await request.json().catch(() => null)) as {
      imageDataUrls?: unknown;
      imageDataUrl?: unknown;
      targetAccountId?: unknown;
      hintText?: unknown;
      source?: unknown;
    } | null;

    const requestedSource =
      body?.source === "onboarding" ? "onboarding" : "default";

    const { onboardingExempt } = await assertAiQuota({
      userId: user.id,
      email: user.email,
      displayName:
        typeof user.user_metadata?.full_name === "string"
          ? user.user_metadata.full_name
          : null,
      feature: "finance_statement_ocr",
      source: requestedSource,
    });

    const rawUrls: string[] = [];
    if (body && Array.isArray(body.imageDataUrls)) {
      for (const entry of body.imageDataUrls) {
        if (typeof entry === "string" && entry.trim()) {
          rawUrls.push(entry);
        }
      }
    } else if (body && typeof body.imageDataUrl === "string" && body.imageDataUrl.trim()) {
      rawUrls.push(body.imageDataUrl);
    }

    if (rawUrls.length === 0 || rawUrls.length > MAX_IMAGES_PER_SCAN) {
      outcome = "bad_request";
      return NextResponse.json(
        {
          error: `Adjunta entre 1 y ${MAX_IMAGES_PER_SCAN} capturas válidas (PNG, JPEG o WEBP).`,
        },
        { status: 400 }
      );
    }

    const totalChars = rawUrls.reduce((sum, u) => sum + u.length, 0);
    if (totalChars > MAX_TOTAL_BASE64_CHARS) {
      outcome = "bad_request";
      return NextResponse.json(
        {
          error:
            "Las capturas superan el tamaño máximo conjunto permitido. Intenta con menos capturas o recórtalas un poco.",
        },
        { status: 400 }
      );
    }

    const parsedImages = rawUrls.map((u) => parseImageDataUrl(u));
    if (parsedImages.some((img) => !img)) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "Formato de imagen no soportado. Usa PNG, JPEG o WEBP." },
        { status: 400 }
      );
    }

    const validImages = parsedImages.filter(
      (img): img is NonNullable<typeof img> => Boolean(img)
    );

    const targetAccountId =
      typeof body?.targetAccountId === "string" ? body.targetAccountId.trim() : null;
    const hintText =
      typeof body?.hintText === "string" ? body.hintText.trim().slice(0, 300) : null;

    const [prefs, accounts, debts] = await Promise.all([
      getOrInitFinancePreferences(user.id),
      listFinanceAccounts(user.id, false),
      listFinanceDebts(user.id, false),
    ]);

    const targetAccount = targetAccountId
      ? accounts.find((a) => a.id === targetAccountId) ?? null
      : null;

    const visionRes = await extractFinanceStatementFromImage({
      images: validImages,
      baseCurrency: prefs.base_currency,
      hintText: targetAccount
        ? `Tarjeta/cuenta objetivo: ${targetAccount.name}${targetAccount.last4 ? ` terminación ${targetAccount.last4}` : ""}. ${hintText ?? ""}`.trim()
        : hintText,
    });

    const uid = user.id;
    const usageMeta = visionRes.usage;
    after(async () => {
      await logAiUsageSafely({
        userId: uid,
        status: "ok",
        featureSource: "finance_statement_ocr",
        conversationAction: onboardingExempt
          ? `${ONBOARDING_FREE_ACTION_PREFIX}FINANCE_STATEMENT_OCR`
          : "FINANCE_STATEMENT_OCR",
        operationsCount: visionRes.extracted.items.length,
        usage: usageMeta,
        hasImage: true,
      });
    });

    const items = visionRes.extracted.items.map((item) =>
      matchExtractedItem(item, accounts, debts, targetAccount)
    );

    outcome = "success";
    metric("finance.statement_ocr.completed", 1, {
      outcome: "success",
      images_count: String(validImages.length),
      items_count: String(Math.min(items.length, 5)),
      fallback: String(visionRes.usedFallbackModel),
    });

    return NextResponse.json({
      sourceInstitution: visionRes.extracted.sourceInstitution,
      summaryNote: visionRes.extracted.summaryNote,
      extractionConfidence: visionRes.extracted.extractionConfidence,
      items,
      usage: visionRes.usage,
    });
  } catch (err) {
    if (err instanceof AiQuotaError) {
      outcome = err.status === 402 ? "payment_required" : "quota_exceeded";
      metric("finance.statement_ocr.completed", 1, { outcome });
      return NextResponse.json(
        {
          error: err.message,
          quota: { used: err.used, limit: err.limit, resetsAt: err.resetsAt },
        },
        { status: err.status }
      );
    }
    metric("finance.statement_ocr.completed", 1, { outcome: "error" });
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "No se pudo analizar la captura bancaria.",
      },
      { status: 422 }
    );
  } finally {
    metric(
      "finance.statement_ocr.duration_ms",
      Math.round(performance.now() - startedAt),
      { outcome }
    );
  }
}
