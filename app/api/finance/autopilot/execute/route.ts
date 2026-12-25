import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import {
  createFinanceTransaction,
  getFinanceAccountById,
  getFinanceDebtById,
  getFinanceRecurringById,
  getOrInitFinancePreferences,
  markRecurringItemPaid,
  recordCreditCardCyclePayment,
  recordFinanceDebtPayment,
} from "@/features/finance/services/finance-repository";
import {
  convertAmountBetweenCurrencies,
  convertToBaseCurrency,
  round2,
} from "@/features/finance/engine/billing-cycle";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const autopilotStepSchema = z.object({
  id: z.string().min(1).max(120),
  bucket: z.enum([
    "giving",
    "card_minimum",
    "card_overlimit",
    "card_contado",
    "card_principal",
    "recurring_essential",
    "person_installment",
    "person_snowball",
  ]),
  targetKind: z.enum(["giving", "card", "debt", "recurring"]),
  targetId: z.string().uuid().nullable(),
  label: z.string().min(1).max(160),
  amountInBase: z.number().finite().positive().max(10_000_000),
});

const executeAutopilotSchema = z.object({
  sourceAccountId: z.string().uuid().nullable(),
  txDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  steps: z.array(autopilotStepSchema).min(1).max(20),
});

export interface AutopilotExecutionStepResult {
  id: string;
  label: string;
  status: "executed" | "failed";
  amountInBase: number;
  createdTxIds: string[];
  error?: string;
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

    const body = await request.json().catch(() => null);
    const parsed = executeAutopilotSchema.safeParse(body);
    if (!parsed.success) {
      outcome = "bad_request";
      return NextResponse.json(
        { error: "Datos inválidos para ejecutar el plan de reparto." },
        { status: 400 }
      );
    }

    const { sourceAccountId, steps } = parsed.data;
    const txDate = parsed.data.txDate ?? new Date().toISOString().slice(0, 10);
    const prefs = await getOrInitFinancePreferences(user.id);
    const baseCur = prefs.base_currency || "GTQ";
    const fx = prefs.fx_rates ?? { USD: 7.75 };

    const results: AutopilotExecutionStepResult[] = [];
    let executedCount = 0;
    let failedCount = 0;
    let totalExecutedInBase = 0;

    for (const step of steps) {
      try {
        if (step.targetKind === "giving" || step.bucket === "giving") {
          const txRes = await createFinanceTransaction(user.id, {
            tx_type: "expense",
            amount: round2(step.amountInBase),
            currency: baseCur,
            tx_date: txDate,
            account_id: sourceAccountId,
            category_slug: "generosidad",
            merchant: "Diezmo / Generosidad",
            description: "Plan de reparto automático",
            source: "MANUAL",
          });
          executedCount += 1;
          totalExecutedInBase = round2(totalExecutedInBase + step.amountInBase);
          results.push({
            id: step.id,
            label: step.label,
            status: "executed",
            amountInBase: round2(step.amountInBase),
            createdTxIds: [txRes.transaction.id],
          });
          continue;
        }

        if (step.targetKind === "card" && step.targetId) {
          const card = await getFinanceAccountById(user.id, step.targetId);
          if (!card) {
            throw new Error("No se encontró la tarjeta.");
          }

          const hasSecondary = Boolean(card.secondary_currency);
          const isMinBucket = step.bucket === "card_minimum";
          const isFullBucket = step.bucket === "card_contado";

          // For bimonetary cards, split accurately between primary & secondary pockets when covering minimum or contado
          if (hasSecondary && card.secondary_currency) {
            const pTarget = isMinBucket
              ? Math.max(0, card.minimum_payment ?? 0)
              : isFullBucket
                ? Math.max(0, card.statement_balance ?? card.current_balance)
                : Math.max(0, card.current_balance);
            const sTarget = isMinBucket
              ? Math.max(0, card.secondary_minimum_payment ?? 0)
              : isFullBucket
                ? Math.max(0, card.secondary_statement_balance ?? card.secondary_balance ?? 0)
                : Math.max(0, card.secondary_balance ?? 0);

            const pTargetBase = convertToBaseCurrency(pTarget, card.currency, baseCur, fx).amountInBase;
            const sTargetBase = convertToBaseCurrency(
              sTarget,
              card.secondary_currency,
              baseCur,
              fx
            ).amountInBase;
            const combinedBase = round2(pTargetBase + sTargetBase);

            let paidPrimary: number;
            let paidSecondary: number;

            if (combinedBase > 0 && step.amountInBase >= combinedBase * 0.995) {
              paidPrimary = round2(pTarget);
              paidSecondary = round2(sTarget);
            } else if (combinedBase > 0) {
              // Allocate to primary first, remainder to secondary
              const allocPrimaryBase = round2(Math.min(step.amountInBase, pTargetBase));
              const allocSecondaryBase = round2(Math.max(0, step.amountInBase - allocPrimaryBase));
              paidPrimary = convertAmountBetweenCurrencies(
                allocPrimaryBase,
                baseCur,
                card.currency,
                baseCur,
                fx
              );
              paidSecondary = convertAmountBetweenCurrencies(
                allocSecondaryBase,
                baseCur,
                card.secondary_currency,
                baseCur,
                fx
              );
            } else {
              paidPrimary = convertAmountBetweenCurrencies(
                step.amountInBase,
                baseCur,
                card.currency,
                baseCur,
                fx
              );
              paidSecondary = 0;
            }

            const payRes = await recordCreditCardCyclePayment(user.id, card.id, {
              payment_tier: isMinBucket ? "minimum" : isFullBucket ? "full" : "custom",
              paid_amount: paidPrimary,
              secondary_paid_amount: paidSecondary,
              from_account_id: sourceAccountId,
              today: txDate,
              source: "MANUAL",
            });
            executedCount += 1;
            totalExecutedInBase = round2(totalExecutedInBase + step.amountInBase);
            results.push({
              id: step.id,
              label: step.label,
              status: "executed",
              amountInBase: round2(step.amountInBase),
              createdTxIds: payRes.createdTxIds,
            });
            continue;
          }

          const paidNative = convertAmountBetweenCurrencies(
            step.amountInBase,
            baseCur,
            card.currency,
            baseCur,
            fx
          );
          const payRes = await recordCreditCardCyclePayment(user.id, card.id, {
            payment_tier: isMinBucket ? "minimum" : isFullBucket ? "full" : "custom",
            paid_amount: paidNative,
            from_account_id: sourceAccountId,
            today: txDate,
            source: "MANUAL",
          });
          executedCount += 1;
          totalExecutedInBase = round2(totalExecutedInBase + step.amountInBase);
          results.push({
            id: step.id,
            label: step.label,
            status: "executed",
            amountInBase: round2(step.amountInBase),
            createdTxIds: payRes.createdTxIds,
          });
          continue;
        }

        if (step.targetKind === "debt" && step.targetId) {
          const debt = await getFinanceDebtById(user.id, step.targetId);
          if (!debt) {
            throw new Error("No se encontró la deuda.");
          }
          const nativeAmt = round2(
            Math.min(
              debt.remaining_balance,
              convertAmountBetweenCurrencies(
                step.amountInBase,
                baseCur,
                debt.currency,
                baseCur,
                fx
              )
            )
          );
          if (nativeAmt <= 0) {
            throw new Error("Esta deuda ya está liquidada.");
          }
          const debtRes = await recordFinanceDebtPayment(user.id, debt.id, {
            amount: nativeAmt,
            currency: debt.currency,
            tx_date: txDate,
            from_account_id: sourceAccountId,
            notes: "Plan de reparto automático",
            source: "MANUAL",
          });
          executedCount += 1;
          totalExecutedInBase = round2(totalExecutedInBase + step.amountInBase);
          results.push({
            id: step.id,
            label: step.label,
            status: "executed",
            amountInBase: round2(step.amountInBase),
            createdTxIds: [debtRes.transaction.id],
          });
          continue;
        }

        if (step.targetKind === "recurring" && step.targetId) {
          const rec = await getFinanceRecurringById(user.id, step.targetId);
          if (!rec) {
            throw new Error("No se encontró el gasto recurrente.");
          }
          const nativeAmt = convertAmountBetweenCurrencies(
            step.amountInBase,
            baseCur,
            rec.currency,
            baseCur,
            fx
          );
          const recRes = await markRecurringItemPaid({
            userId: user.id,
            recurringId: rec.id,
            paidDateYmd: txDate,
            paidAmount: nativeAmt,
            accountId: sourceAccountId,
            currency: rec.currency,
            notes: "Plan de reparto automático",
            logTransaction: true,
            source: "MANUAL",
          });
          executedCount += 1;
          totalExecutedInBase = round2(totalExecutedInBase + step.amountInBase);
          results.push({
            id: step.id,
            label: step.label,
            status: "executed",
            amountInBase: round2(step.amountInBase),
            createdTxIds: recRes.createdTx ? [recRes.createdTx.transaction.id] : [],
          });
          continue;
        }

        throw new Error("Paso de reparto sin destino válido.");
      } catch (stepErr) {
        failedCount += 1;
        results.push({
          id: step.id,
          label: step.label,
          status: "failed",
          amountInBase: round2(step.amountInBase),
          createdTxIds: [],
          error:
            stepErr instanceof Error
              ? stepErr.message
              : "No se pudo ejecutar este paso.",
        });
      }
    }

    outcome = failedCount === 0 ? "success" : executedCount > 0 ? "partial" : "error";
    metric("finance.autopilot.executed", executedCount, { outcome });

    return NextResponse.json({
      ok: executedCount > 0,
      executedCount,
      failedCount,
      totalExecutedInBase,
      results,
    });
  } catch (err) {
    metric("finance.autopilot.executed", 0, { outcome: "error" });
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "No se pudo ejecutar el plan de reparto.",
      },
      { status: 500 }
    );
  } finally {
    metric(
      "finance.autopilot.duration_ms",
      Math.round(performance.now() - startedAt),
      { outcome }
    );
  }
}
