import { randomUUID } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  createCustomTradeReminder,
  createDirectOpenTradeFromAgent,
  deleteUserAlert,
  DisciplineGateError,
  getOrInitRiskConfig,
  updateOptionsTrade,
} from "@/features/options-trading/services/trading-repository";
import { runTradeProfitabilityCheckin } from "@/features/options-trading/services/agent-tools-ready";
import type { AiRequestUsageMeta, ReceiptUndoTarget } from "../types/envelope";
import type {
  AgentContextCatalogs,
  BosqueOperation,
} from "../types/bosque-operations";
import { buildBosqueActionDraft } from "../utils/map-to-domain";
import { sanitizeUndoPatch } from "../utils/undo-sanitizer";
import {
  createCalendarEvent,
  deleteCalendarEvent,
  updateCalendarEvent,
  upsertCalendarEventBySourceRef,
} from "@/features/calendar/services/calendar-repository";
import {
  createResponsibility,
  deleteResponsibility,
  updateResponsibility,
} from "@/features/responsibilities/services/responsibilities-repository";
import { RESPONSIBILITY_HORIZON_META } from "@/features/responsibilities/types";
import { lbToKg } from "@/features/fitness/engine/body-metrics";
import {
  CALENDAR_CATEGORY_META,
  formatReminderLabel,
} from "@/features/calendar/types";
import {
  expandRecurringIntervals,
  formatIsoWithClientOffset,
} from "@/features/calendar/utils/calendar-math";
import { sendPushToUser } from "@/lib/push/web-push";
import {
  createFinanceAccount,
  createFinanceDebt,
  createFinanceInvestment,
  createFinanceReceivable,
  createFinanceRecurringItem,
  createFinanceTransaction,
  deleteFinanceAccount,
  deleteFinanceDebt,
  deleteFinanceInvestment,
  deleteFinanceReceivable,
  deleteFinanceRecurringItem,
  deleteFinanceTransaction,
  getFinanceAccountById,
  getFinanceInvestmentById,
  listFinanceAccounts,
  markRecurringItemPaid,
  reconcileFinanceAccountBalance,
  recordCreditCardCyclePayment,
  recordFinanceDebtPayment,
  recordFinanceReceivableCollection,
  updateFinanceAccount,
  updateFinanceDebt,
  updateFinanceInvestment,
  updateFinanceReceivable,
  updateFinanceRecurringItem,
  updateFinanceTransaction,
} from "@/features/finance/services/finance-repository";
import {
  FINANCE_TX_TYPE_LABELS,
  formatAccountDisplayName,
  formatMoney,
  getFinanceCategoryLabel,
  isProductiveAssetType,
  type FinanceReceivableCategory,
  type FinanceTxType,
} from "@/features/finance/types";
import { INCOME_AUTOPILOT_MIN_THRESHOLD_BASE } from "@/features/finance/engine/income-autopilot";
import {
  computeCreditCardCycle,
  convertToBaseCurrency,
} from "@/features/finance/engine/billing-cycle";
import type { CardPaymentFollowUpAction } from "../utils/card-payment-reconciliation";

function inferReceivableCategory(
  clientName: string,
  projectTitle: string,
  notes: string
): FinanceReceivableCategory {
  const text = `${clientName} ${projectTitle} ${notes}`
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (/\b(membres|mensualidad|soporte|mantenimiento|retainer|suscripci|iguala|plan mensual)\b/.test(text)) {
    return "retainer";
  }
  if (/\b(reembolso|devolucion|viatico|reintegro)\b/.test(text)) {
    return "reimbursement";
  }
  if (/\b(prestamo|preste|prestado|familiar|amigo|personal)\b/.test(text)) {
    return "personal_loan";
  }
  if (/\b(venta|producto|pedido|mercaderia|equipo vendido)\b/.test(text)) {
    return "sale";
  }
  return "project";
}

function formatCalendarReceiptTime(iso: string, offsetMin: number): string {
  const local = formatIsoWithClientOffset(iso, offsetMin);
  if (!local) return iso;
  const [y, m, d] = local.date.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!, 12, 0, 0));
  const dayPart = new Intl.DateTimeFormat("es-MX", {
    timeZone: "UTC",
    weekday: "short",
    day: "2-digit",
    month: "short",
  }).format(dt);
  return `${dayPart}, ${local.time}`;
}

function formatCalendarReceiptDate(ymd: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (!m) return ymd;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0));
  return new Intl.DateTimeFormat("es-MX", {
    timeZone: "UTC",
    weekday: "short",
    day: "2-digit",
    month: "short",
  }).format(dt);
}

export interface ExecutionReceiptResult {
  ok: true;
  receiptTitle: string;
  receiptDetail: string;
  detailLines: string[];
  undoTarget: ReceiptUndoTarget;
  domainRefresh: "trading" | "activities" | "calendar" | "finance" | "responsibilities";
  domainHref: string;
  advisorUsage?: AiRequestUsageMeta;
  followUpNote?: string | null;
  followUpActions?: CardPaymentFollowUpAction[];
}

function weekStartForIso(dateIso: string): string {
  const [y, m, d] = dateIso.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  const day = dt.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  dt.setUTCDate(dt.getUTCDate() + diff);
  return dt.toISOString().slice(0, 10);
}

/**
 * Authoritative server-side executor for a single confirmed BosqueOperation.
 * Always validates via `buildBosqueActionDraft` against live hydrated catalogs
 * and returns a structured `ReceiptUndoTarget` for 1-click Undo.
 */
export async function executeBosqueOperation(params: {
  userId: string;
  operation: BosqueOperation;
  catalogs: AgentContextCatalogs;
  clientTimezoneOffsetMin?: number;
  isSaasCustomer?: boolean;
}): Promise<ExecutionReceiptResult> {
  const { userId, operation, catalogs } = params;
  const tzOffset = params.clientTimezoneOffsetMin ?? 360;
  const buildCalendarEventHref = (dateYmd: string, eventId: string) =>
    params.isSaasCustomer
      ? `/finanzas?tab=calendario&date=${dateYmd}&event=${eventId}`
      : `/calendario?date=${dateYmd}&event=${eventId}`;
  const mapped = buildBosqueActionDraft(operation, catalogs, catalogs.today);
  if (!mapped.isReadyToConfirm) {
    throw new DisciplineGateError(
      mapped.followUpQuestion ||
        `Faltan datos obligatorios: ${mapped.missingFields.join(", ")}.`
    );
  }

  const admin = createAdminClient();

  switch (operation.operation_type) {
    case "TRADE_CREATE": {
      const d = operation.trade_create_data!;
      const created = await createDirectOpenTradeFromAgent({
        userId,
        symbol: d.symbol!,
        optionType: d.option_type!,
        strategyType: d.strategy_type ?? null,
        strike: d.strike!,
        shortStrike: d.short_strike ?? null,
        expirationDate: d.expiration_date ?? null,
        contracts: d.contracts!,
        entryFillPrice: d.entry_fill_price!,
        limitPrice: d.limit_price ?? null,
        targetExitPrice: d.target_exit_price ?? null,
        currentOptionPrice: d.current_option_price ?? null,
        underlyingPrice: d.underlying_price ?? null,
        invalidationUnderlyingPrice: d.invalidation_underlying_price!,
        commissionUsd: d.commission_usd ?? null,
        horizon: d.horizon ?? null,
        isPaperTrade: Boolean(d.is_paper_trade),
        thesisNotes: d.thesis_notes ?? null,
        customReminderIso: d.custom_reminder_iso ?? null,
        customReminderTitle: d.custom_reminder_title ?? null,
      });

      const t = created.trade;
      const sideSuffix = t.direction === "BEARISH" ? "P" : "C";
      const strikeLabel = t.short_strike
        ? `${t.long_strike}/${t.short_strike}${sideSuffix}`
        : `$${t.long_strike}${sideSuffix}`;
      const isSpread =
        t.strategy_type === "BEAR_PUT_SPREAD" || t.strategy_type === "BULL_CALL_SPREAD";

      // Mirror into legacy trading_entries so DailyScore, Tablero and Archivo credit today's session
      await admin
        .from("trading_entries")
        .insert({
          user_id: userId,
          date: operation.date || catalogs.today,
          thesis: `${t.symbol} ${strikeLabel}${isSpread ? ` (${t.strategy_type})` : ""} (${t.contracts_opened} cts @ $${(t.entry_fill_price ?? t.entry_limit_mid).toFixed(2)})`,
          emotion: 3,
          result: "Abierto via Colibrí",
          lesson: d.thesis_notes ?? "",
          skipped_reason: "",
        })
        .then(() => undefined, () => undefined);
      const fmt = new Intl.DateTimeFormat("es-MX", {
        month: "short",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      });

      const alertSummaryLines = created.scheduledAlerts.map(
        (a) => `${a.title} · ${fmt.format(new Date(a.scheduled_for))}`
      );

      return {
        ok: true,
        receiptTitle: `Trade abierto · ${t.symbol} ${strikeLabel}`,
        receiptDetail: `${t.contracts_opened} ct${t.contracts_opened > 1 ? "s" : ""} @ $${(t.entry_fill_price ?? t.entry_limit_mid).toFixed(2)} · Stop $${t.invalidation_underlying_price?.toFixed(2)} · ${created.scheduledAlerts.length} alertas activas`,
        detailLines: [
          `Toma parcial objetivo: $${t.partial_target_price_40?.toFixed(2) ?? "—"} / $${t.partial_target_price_50?.toFixed(2) ?? "—"} (${t.horizon}, ${t.dte_at_decision} DTE)`,
          ...alertSummaryLines,
        ],
        undoTarget: {
          kind: "TRADE_CREATED",
          tradeId: t.id,
          analysisId: created.analysisId,
        },
        domainRefresh: "trading",
        domainHref: "/trading",
      };
    }

    case "TRADE_HEALTH_CHECK": {
      const d = operation.trade_health_data!;
      const trade = mapped.resolvedTrade!;
      const prevLastCheckinAt = trade.lastCheckinAt;
      const prevLastCheckedPrice = trade.lastCheckedOptionPrice;

      const res = await runTradeProfitabilityCheckin({
        userId,
        tradeId: trade.id,
        currentOptionPrice: d.current_option_price!,
        currentUnderlyingPrice: d.current_underlying_price ?? null,
        userNote: d.user_note ?? undefined,
        source: "AGENT",
      });

      const m = res.health.metrics;
      const detailLines = [
        `${res.health.headline} (${res.health.isStillProfitableForward ? "Sigue rentable hacia adelante" : "No compensa mantener"})`,
        `PnL abierto: ${m.unrealizedPnlUsd >= 0 ? "+" : ""}$${m.unrealizedPnlUsd.toFixed(2)} (${m.unrealizedPnlPct >= 0 ? "+" : ""}${m.unrealizedPnlPct.toFixed(1)}%) · R/R futuro: ${m.forwardRewardToRisk !== null ? `${m.forwardRewardToRisk.toFixed(2)}x` : "—"} · ${m.remainingDte} DTE`,
        ...(res.aiAdvice?.verdictSummary ? [res.aiAdvice.verdictSummary] : [res.health.deterministicSummary]),
        ...(res.aiAdvice?.twsNextSteps?.slice(0, 2) ?? res.health.twsRuleChecklist.slice(0, 2)),
      ];

      return {
        ok: true,
        receiptTitle: `Revisión guardada · ${trade.symbol} ${trade.strikeLabel}`,
        receiptDetail: `Precio evaluado $${d.current_option_price!.toFixed(2)} → ${res.health.action}`,
        detailLines,
        undoTarget: {
          kind: "TRADE_CHECKIN",
          checkinId: res.checkin.id,
          tradeId: trade.id,
          prevLastCheckinAt,
          prevLastCheckedPrice,
        },
        domainRefresh: "trading",
        domainHref: "/trading",
        advisorUsage: res.advisorUsage,
      };
    }

    case "TRADE_REMINDER": {
      const d = operation.trade_reminder_data!;
      const sub = d.sub_action ?? "CREATE";

      if (sub === "CANCEL" || sub === "RESCHEDULE") {
        const targetAlert = mapped.resolvedAlert!;
        const { data: priorAlert, error: fetchErr } = await admin
          .from("options_alerts")
          .select("id, status, scheduled_for, title")
          .eq("id", targetAlert.id)
          .eq("user_id", userId)
          .single();

        if (fetchErr || !priorAlert) {
          throw new Error("No se encontró el recordatorio seleccionado.");
        }

        if (sub === "CANCEL") {
          const { error: cancelErr } = await admin
            .from("options_alerts")
            .update({ status: "CANCELLED" })
            .eq("id", targetAlert.id)
            .eq("user_id", userId);
          if (cancelErr) {
            throw new Error(`No se pudo cancelar el recordatorio: ${cancelErr.message}`);
          }

          return {
            ok: true,
            receiptTitle: `Recordatorio cancelado`,
            receiptDetail: String(priorAlert.title),
            detailLines: ["La alerta quedó cancelada y ya no enviará notificación."],
            undoTarget: {
              kind: "TRADE_REMINDER_RESTORE",
              alertId: targetAlert.id,
              previousStatus: String(priorAlert.status),
              previousScheduledFor: String(priorAlert.scheduled_for),
              previousTitle: String(priorAlert.title),
            },
            domainRefresh: "trading",
            domainHref: "/trading",
          };
        }

        // RESCHEDULE
        const nextIso = new Date(d.scheduled_for_iso!).toISOString();
        const nextTitle = d.title || String(priorAlert.title);
        const { error: updateErr } = await admin
          .from("options_alerts")
          .update({
            scheduled_for: nextIso,
            title: nextTitle,
            status: "PENDING",
          })
          .eq("id", targetAlert.id)
          .eq("user_id", userId);
        if (updateErr) {
          throw new Error(`No se pudo reprogramar el recordatorio: ${updateErr.message}`);
        }

        return {
          ok: true,
          receiptTitle: `Recordatorio reprogramado`,
          receiptDetail: nextTitle,
          detailLines: [
            `Nueva hora: ${new Intl.DateTimeFormat("es-MX", {
              month: "short",
              day: "2-digit",
              hour: "2-digit",
              minute: "2-digit",
            }).format(new Date(nextIso))}`,
          ],
          undoTarget: {
            kind: "TRADE_REMINDER_RESTORE",
            alertId: targetAlert.id,
            previousStatus: String(priorAlert.status),
            previousScheduledFor: String(priorAlert.scheduled_for),
            previousTitle: String(priorAlert.title),
          },
          domainRefresh: "trading",
          domainHref: "/trading",
        };
      }

      const trade = mapped.resolvedTrade!;
      const alert = await createCustomTradeReminder({
        userId,
        tradeId: trade.id,
        scheduledForIso: d.scheduled_for_iso!,
        title: d.title || `Revisar ${trade.symbol} ${trade.strikeLabel}`,
        body: d.body ?? undefined,
      });

      return {
        ok: true,
        receiptTitle: `Recordatorio programado · ${trade.symbol} ${trade.strikeLabel}`,
        receiptDetail: alert.title,
        detailLines: [
          `Programado para: ${new Intl.DateTimeFormat("es-MX", {
            month: "short",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
          }).format(new Date(alert.scheduled_for))}`,
          alert.body,
        ],
        undoTarget: {
          kind: "TRADE_REMINDER",
          alertId: alert.id,
        },
        domainRefresh: "trading",
        domainHref: "/trading",
      };
    }

    case "TRADE_UPDATE": {
      const d = operation.trade_update_data!;
      const trade = mapped.resolvedTrade!;

      // Snapshot prior trade, pending alerts, and risk config for atomic 1-click Undo
      const [{ data: priorTrade }, { data: priorAlerts }, priorRisk] = await Promise.all([
        admin
          .from("options_trades")
          .select("*")
          .eq("id", trade.id)
          .eq("user_id", userId)
          .single(),
        admin
          .from("options_alerts")
          .select("id, status")
          .eq("trade_id", trade.id)
          .eq("user_id", userId),
        getOrInitRiskConfig(userId),
      ]);

      const priorAlertIds = new Set((priorAlerts ?? []).map((a) => String(a.id)));
      const priorPendingAlertIds = (priorAlerts ?? [])
        .filter((a) => a.status === "PENDING")
        .map((a) => String(a.id));

      let computedPnl = d.realized_pnl_usd ?? undefined;
      if (d.sub_action === "CLOSE" && computedPnl === undefined && d.exit_price !== null && d.exit_price !== undefined) {
        const entry = trade.entryFillPrice ?? trade.entryLimitMid;
        const remaining = Math.max(1, trade.contractsOpened - trade.partialContractsClosed);
        computedPnl = Math.round((d.exit_price - entry) * 100 * remaining * 100) / 100;
      }

      const res = await updateOptionsTrade({
        userId,
        tradeId: trade.id,
        action: d.sub_action,
        entryFillPrice: d.entry_fill_price ?? undefined,
        contractsOpened:
          d.contracts_opened ?? (trade.contractsRecommended > 0 ? trade.contractsRecommended : undefined),
        commissionUsd: d.commission_usd ?? undefined,
        invalidationUnderlyingPrice:
          d.invalidation_underlying_price ?? trade.invalidationUnderlyingPrice ?? undefined,
        partialContractsClosed: d.partial_contracts_closed ?? undefined,
        partialExitPrice: d.partial_exit_price ?? undefined,
        stopMovedToBreakeven: d.stop_moved_to_breakeven !== false,
        exitPrice: d.exit_price ?? undefined,
        realizedPnlUsd: computedPnl,
        closeReason: d.close_reason ?? undefined,
        discardReason: d.discard_reason ?? undefined,
        thesisNotes: d.thesis_notes ?? undefined,
        lessonNotes: d.lesson_notes ?? undefined,
      });

      const { data: postAlerts } = await admin
        .from("options_alerts")
        .select("id, status")
        .eq("trade_id", trade.id)
        .eq("user_id", userId);

      const createdAlertIds = (postAlerts ?? [])
        .map((a) => String(a.id))
        .filter((id) => !priorAlertIds.has(id));
      const cancelledAlertIds = (postAlerts ?? [])
        .filter(
          (a) =>
            priorPendingAlertIds.includes(String(a.id)) &&
            (a.status === "CANCELLED" || a.status === "ACKNOWLEDGED")
        )
        .map((a) => String(a.id));

      const previousTradePatch: Record<string, unknown> = priorTrade
        ? {
            status: priorTrade.status,
            entry_fill_price: priorTrade.entry_fill_price,
            contracts_opened: priorTrade.contracts_opened,
            contracts_recommended: priorTrade.contracts_recommended,
            commission_usd: priorTrade.commission_usd,
            invalidation_underlying_price: priorTrade.invalidation_underlying_price,
            estimated_risk_per_contract_usd: priorTrade.estimated_risk_per_contract_usd,
            total_planned_risk_usd: priorTrade.total_planned_risk_usd,
            partial_target_price_40: priorTrade.partial_target_price_40,
            partial_target_price_50: priorTrade.partial_target_price_50,
            partial_taken_at: priorTrade.partial_taken_at,
            partial_contracts_closed: priorTrade.partial_contracts_closed,
            partial_exit_price: priorTrade.partial_exit_price,
            stop_moved_to_breakeven: priorTrade.stop_moved_to_breakeven,
            opened_at: priorTrade.opened_at,
            closed_at: priorTrade.closed_at,
            exit_price: priorTrade.exit_price,
            realized_pnl_usd: priorTrade.realized_pnl_usd,
            close_reason: priorTrade.close_reason,
            discard_reason: priorTrade.discard_reason,
            thesis_notes: priorTrade.thesis_notes,
            lesson_notes: priorTrade.lesson_notes,
            cool_off_override_warning: priorTrade.cool_off_override_warning,
          }
        : {};

      const updated = res.trade;
      if (d.sub_action === "CONFIRM_FILL" || d.sub_action === "CLOSE") {
        await admin
          .from("trading_entries")
          .insert({
            user_id: userId,
            date: operation.date || catalogs.today,
            thesis: `${updated.symbol} ${trade.strikeLabel} (${d.sub_action === "CLOSE" ? "Cierre" : "Ejecución"})`,
            emotion: 3,
            result:
              d.sub_action === "CLOSE"
                ? `PnL ${(updated.realized_pnl_usd ?? 0) >= 0 ? "+" : ""}$${(updated.realized_pnl_usd ?? 0).toFixed(2)}`
                : `${updated.contracts_opened} cts @ $${(updated.entry_fill_price ?? updated.entry_limit_mid).toFixed(2)}`,
            lesson: d.lesson_notes ?? d.close_reason ?? d.thesis_notes ?? "",
            skipped_reason: "",
          })
          .then(() => undefined, () => undefined);
      }
      const summaryLine =
        d.sub_action === "CONFIRM_FILL"
          ? `Activado en OPEN: ${updated.contracts_opened} cts @ $${(updated.entry_fill_price ?? updated.entry_limit_mid).toFixed(2)} · Stop $${updated.invalidation_underlying_price?.toFixed(2)}`
          : d.sub_action === "TAKE_PARTIAL"
            ? `Parcial tomado (${updated.partial_contracts_closed} cts) · Stop a Breakeven`
            : d.sub_action === "CLOSE"
              ? `Cerrado con PnL ${(updated.realized_pnl_usd ?? 0) >= 0 ? "+" : ""}$${(updated.realized_pnl_usd ?? 0).toFixed(2)}`
              : d.sub_action === "DISCARD_PLANNED"
                ? "Ticket guardado descartado y alertas canceladas"
                : "Ticket guardado actualizado";

      return {
        ok: true,
        receiptTitle: mapped.title,
        receiptDetail: summaryLine,
        detailLines: [
          summaryLine,
          ...(res.circuitBreakerTripped
            ? ["Circuit Breaker 24h activado tras este cierre."]
            : []),
        ],
        undoTarget: {
          kind: "TRADE_SNAPSHOT",
          tradeId: trade.id,
          previousTradePatch,
          createdAlertIds,
          cancelledAlertIds,
          previousCoolOffUntil: priorRisk.cool_off_until,
          previousCoolOffReason: priorRisk.cool_off_reason,
        },
        domainRefresh: "trading",
        domainHref: "/trading",
      };
    }

    case "ROUTINE_LOG": {
      const d = operation.routine_data!;
      if (d.sub_action === "ADD_CUSTOM_HABIT") {
        const label = d.new_habit_label!;
        const block = d.new_habit_block!;
        const itemKey = `custom_${label
          .toLowerCase()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/[^a-z0-9]+/g, "_")
          .replace(/^_|_$/g, "")
          .slice(0, 32)}_${randomUUID().slice(0, 6)}`;

        const { data: inserted, error } = await admin
          .from("routine_items")
          .insert({
            user_id: userId,
            item_key: itemKey,
            block,
            label,
            description: d.new_habit_description ?? "",
            sort_order: 100,
            is_active: true,
            is_custom: true,
          })
          .select("id, item_key")
          .single();

        if (error || !inserted) {
          throw new Error(`No se pudo crear el hábito: ${error?.message ?? "error"}`);
        }

        return {
          ok: true,
          receiptTitle: `Hábito creado · ${label}`,
          receiptDetail: `Bloque ${block}`,
          detailLines: [`Agregado a tu rutina diaria en el bloque «${block}».`],
          undoTarget: {
            kind: "CUSTOM_HABIT",
            routineItemId: String(inserted.id),
            itemKey: String(inserted.item_key),
          },
          domainRefresh: "activities",
          domainHref: "/rutina",
        };
      }

      const item = mapped.resolvedRoutineItem!;
      const targetDate = operation.date || catalogs.today;
      const newStatus = d.status ?? "done";

      const { data: existing } = await admin
        .from("daily_routines")
        .select("status, notes, block")
        .eq("user_id", userId)
        .eq("date", targetDate)
        .eq("item_key", item.key)
        .maybeSingle();

      const { error } = await admin.from("daily_routines").upsert(
        {
          user_id: userId,
          date: targetDate,
          item_key: item.key,
          block: item.block,
          status: newStatus,
          notes: d.notes ?? (existing?.notes ? String(existing.notes) : ""),
        },
        { onConflict: "user_id,date,item_key" }
      );

      if (error) {
        throw new Error(`No se pudo actualizar la rutina: ${error.message}`);
      }

      return {
        ok: true,
        receiptTitle: mapped.title,
        receiptDetail: `${targetDate} · ${item.label}`,
        detailLines: [`Estado actualizado a «${newStatus}» para el ${targetDate}.`],
        undoTarget: {
          kind: "ROUTINE_STATUS",
          date: targetDate,
          itemKey: item.key,
          existed: Boolean(existing),
          previousRow: existing
            ? {
                status: String(existing.status),
                notes: String(existing.notes ?? ""),
                block: String(existing.block),
              }
            : null,
        },
        domainRefresh: "activities",
        domainHref: "/rutina",
      };
    }

    case "EXERCISE_LOG": {
      const d = operation.exercise_data!;
      const subAction = d.sub_action ?? "LOG_SESSION";

      if (subAction === "LOG_BODY_METRIC") {
        const rawWeight = d.weight_value;
        const unit = d.weight_unit ?? "lb";
        if (!rawWeight || rawWeight <= 0) {
          throw new Error("Indica tu peso corporal para registrarlo.");
        }
        const weightKg = unit === "lb" ? lbToKg(rawWeight) : Math.round(rawWeight * 100) / 100;
        const { data: insertedMetric, error: metricErr } = await admin
          .from("body_metrics")
          .insert({
            user_id: userId,
            date: operation.date || catalogs.today,
            weight_kg: weightKg,
            notes: d.notes ?? "",
          })
          .select("id")
          .single();

        if (metricErr || !insertedMetric) {
          throw new Error(`No se pudo registrar tu peso: ${metricErr?.message ?? "error"}`);
        }

        return {
          ok: true,
          receiptTitle: `Peso registrado · ${rawWeight} ${unit}`,
          receiptDetail: `${operation.date || catalogs.today} (${weightKg.toFixed(1)} kg)`,
          detailLines: [
            `Guardado en tu tendencia corporal para calcular fuerza relativa y trabajo de escalada MTB.`,
          ],
          undoTarget: {
            kind: "BODY_METRIC",
            recordId: String(insertedMetric.id),
          },
          domainRefresh: "activities",
          domainHref: "/ejercicio",
        };
      }

      if (subAction === "SET_RACE_GOAL") {
        const raceTitle = d.race_title?.trim();
        const raceDate = d.race_date || operation.date || catalogs.today;
        if (!raceTitle) {
          throw new Error("Indica el nombre de la competencia MTB.");
        }
        const distKm = d.distance_km ?? 0;
        const elevM = Math.round(d.elevation_m ?? 0);

        const { data: insertedRace, error: raceErr } = await admin
          .from("fitness_race_goals")
          .insert({
            user_id: userId,
            title: raceTitle,
            race_date: raceDate,
            target_distance_km: distKm,
            target_elevation_m: elevM,
            location: d.race_location ?? "",
            notes: d.notes ?? "",
            status: "active",
          })
          .select("id")
          .single();

        if (raceErr || !insertedRace) {
          throw new Error(`No se pudo guardar la competencia: ${raceErr?.message ?? "error"}`);
        }

        // Sync automatically to /calendario with 24h Web Push reminder
        let calEventId: string | null = null;
        try {
          const [ry, rm, rd] = raceDate.split("-").map(Number);
          const startUtc = new Date(Date.UTC(ry!, (rm || 1) - 1, rd || 1, 12, 0, 0));
          const endUtc = new Date(startUtc.getTime() + 3 * 60 * 60_000);
          const metaLine = [
            distKm > 0 ? `${distKm} km` : null,
            elevM > 0 ? `+${elevM} m desnivel` : null,
          ]
            .filter(Boolean)
            .join(" · ");
          const calEvent = await upsertCalendarEventBySourceRef({
            userId,
            sourceRef: `fit:race:${insertedRace.id}`,
            input: {
              title: raceTitle,
              startsAtIso: startUtc.toISOString(),
              endsAtIso: endUtc.toISOString(),
              allDay: false,
              category: "salud",
              location: d.race_location ?? "",
              notes: [metaLine ? `Meta MTB: ${metaLine}` : null, d.notes ?? null]
                .filter(Boolean)
                .join("\n"),
              reminderMinutesBefore: 1440,
              source: "AGENT",
            },
          });
          calEventId = calEvent.id;
          await admin
            .from("fitness_race_goals")
            .update({ calendar_event_id: calEventId })
            .eq("id", insertedRace.id)
            .eq("user_id", userId);
        } catch {
          // Keep race goal saved even if calendar sync fails
        }

        return {
          ok: true,
          receiptTitle: `Competencia agendada · ${raceTitle}`,
          receiptDetail: `${raceDate}${distKm ? ` · ${distKm} km` : ""}${elevM ? ` · +${elevM} m` : ""}`,
          detailLines: [
            "Sincronizada con tu Calendario (aviso 24h antes) y activada en Cuerpo para periodización automática.",
          ],
          undoTarget: {
            kind: "RACE_GOAL",
            recordId: String(insertedRace.id),
            calendarEventId: calEventId,
          },
          domainRefresh: "activities",
          domainHref: "/ejercicio",
        };
      }

      const resolvedDiscipline =
        d.discipline || (d.walk_only ? "walk" : d.circuit_done ? "calisthenics" : "other");
      const inferredMtbRideType =
        (d.distance_km ?? 0) >= 35
          ? "long_ride"
          : d.avg_hr_bpm && d.avg_hr_bpm >= 162
            ? "intervals"
            : d.avg_hr_bpm && d.avg_hr_bpm <= 138
              ? "zone2"
              : (d.rpe ?? 6) >= 7
                ? "trail"
                : "zone2";

      const detailsPayload =
        resolvedDiscipline === "mtb" &&
        (d.distance_km || d.elevation_m || d.avg_hr_bpm || d.avg_speed_kmh || d.calories || d.mtb_location)
          ? {
              mtb: {
                distance_km: d.distance_km ?? 0,
                elevation_m: Math.round(d.elevation_m ?? 0),
                ride_type: inferredMtbRideType,
                terrain: "sendero",
                ...(d.avg_hr_bpm ? { avg_hr_bpm: d.avg_hr_bpm } : {}),
                ...(d.avg_speed_kmh ? { avg_speed_kmh: d.avg_speed_kmh } : {}),
                ...(d.calories ? { calories: d.calories } : {}),
                ...(d.mtb_location ? { location: d.mtb_location } : {}),
                source_app: "strava_ocr",
              },
            }
          : null;

      const baseRow = {
        user_id: userId,
        date: operation.date || catalogs.today,
        minutes: d.minutes!,
        circuit_done: resolvedDiscipline === "calisthenics" || Boolean(d.circuit_done),
        walk_only: resolvedDiscipline === "walk" || Boolean(d.walk_only),
        rpe: d.rpe ?? 6,
        notes: d.notes ?? "",
      };

      let { data: inserted, error } = await admin
        .from("exercise_logs")
        .insert({
          ...baseRow,
          discipline: resolvedDiscipline,
          session_title: d.session_title ?? "",
          details: detailsPayload,
        })
        .select("id")
        .single();

      // Graceful fallback if migration 036 has not been applied on the remote DB yet
      if (error && /column .* does not exist/i.test(error.message)) {
        const retry = await admin.from("exercise_logs").insert(baseRow).select("id").single();
        inserted = retry.data;
        error = retry.error;
      }

      if (error || !inserted) {
        throw new Error(`No se pudo registrar el ejercicio: ${error?.message ?? "error"}`);
      }

      // Mark cuerpo_am done in daily_routines automatically
      await admin.from("daily_routines").upsert(
        {
          user_id: userId,
          date: operation.date || catalogs.today,
          item_key: "cuerpo_am",
          block: "manana",
          status: "done",
          notes: "",
        },
        { onConflict: "user_id,date,item_key" }
      );

      const discLabel =
        resolvedDiscipline === "mtb"
          ? "MTB"
          : resolvedDiscipline === "calisthenics"
            ? "calistenia"
            : resolvedDiscipline === "mobility"
              ? "movilidad"
              : resolvedDiscipline === "walk"
                ? "caminata"
                : "sesión general";

      return {
        ok: true,
        receiptTitle: d.session_title
          ? `${d.session_title} · ${d.minutes} min`
          : `Ejercicio registrado · ${d.minutes} min`,
        receiptDetail: `${operation.date} · RPE ${d.rpe ?? 6}/10`,
        detailLines: [
          `${d.minutes} minutos (${discLabel}${d.distance_km ? ` · ${d.distance_km} km` : ""}${d.elevation_m ? ` · +${d.elevation_m} m` : ""}${d.avg_hr_bpm ? ` · ${d.avg_hr_bpm} ppm` : ""}${d.avg_speed_kmh ? ` · ${d.avg_speed_kmh} km/h` : ""}${d.calories ? ` · ${d.calories} kcal` : ""}).`,
        ],
        undoTarget: {
          kind: "EXERCISE_LOG",
          recordId: String(inserted.id),
        },
        domainRefresh: "activities",
        domainHref: "/ejercicio",
      };
    }

    case "WORK_SESSION": {
      const d = operation.work_session_data!;
      const targetDate = operation.date || catalogs.today;
      if (d.sub_action === "SET_WEEKLY_GOAL") {
        const weekStart = weekStartForIso(targetDate);
        const { data: existing } = await admin
          .from("software_weekly")
          .select("deliverable_text, done")
          .eq("user_id", userId)
          .eq("week_start", weekStart)
          .maybeSingle();

        const { error } = await admin.from("software_weekly").upsert(
          {
            user_id: userId,
            week_start: weekStart,
            deliverable_text: d.deliverable!,
            done: Boolean(d.weekly_done),
          },
          { onConflict: "user_id,week_start" }
        );

        if (error) {
          throw new Error(`No se pudo actualizar la meta semanal: ${error.message}`);
        }

        return {
          ok: true,
          receiptTitle: "Meta semanal actualizada",
          receiptDetail: d.deliverable!,
          detailLines: [`Semana del ${weekStart} · ${d.weekly_done ? "Completada" : "En progreso"}`],
          undoTarget: {
            kind: "SOFTWARE_WEEKLY",
            weekStart,
            existed: Boolean(existing),
            previousRow: existing
              ? {
                  deliverable_text: String(existing.deliverable_text ?? ""),
                  done: Boolean(existing.done),
                }
              : null,
          },
          domainRefresh: "activities",
          domainHref: "/software",
        };
      }

      const { data: inserted, error } = await admin
        .from("software_sessions")
        .insert({
          user_id: userId,
          date: targetDate,
          minutes: d.minutes!,
          deliverable: d.deliverable!,
          notes: d.notes ?? "",
        })
        .select("id")
        .single();

      if (error || !inserted) {
        throw new Error(`No se pudo registrar la sesión de trabajo: ${error?.message ?? "error"}`);
      }

      return {
        ok: true,
        receiptTitle: `Sesión registrada · ${d.minutes} min`,
        receiptDetail: d.deliverable!,
        detailLines: [`${targetDate} · ${d.minutes} min · ${d.deliverable}`],
        undoTarget: {
          kind: "SOFTWARE_SESSION",
          recordId: String(inserted.id),
        },
        domainRefresh: "activities",
        domainHref: "/software",
      };
    }

    case "JOURNAL_NOTE": {
      const d = operation.journal_data!;
      const targetDate = operation.date || catalogs.today;
      const { data: existing } = await admin
        .from("journal_entries")
        .select("gracias, verdad, manana_hare, weekly_notes")
        .eq("user_id", userId)
        .eq("date", targetDate)
        .maybeSingle();

      const merged = {
        user_id: userId,
        date: targetDate,
        gracias: d.gracias ?? String(existing?.gracias ?? ""),
        verdad: d.verdad ?? String(existing?.verdad ?? ""),
        manana_hare: d.manana_hare ?? String(existing?.manana_hare ?? ""),
        weekly_notes: d.weekly_notes ?? String(existing?.weekly_notes ?? ""),
      };

      const { error } = await admin
        .from("journal_entries")
        .upsert(merged, { onConflict: "user_id,date" });

      if (error) {
        throw new Error(`No se pudo guardar en el diario: ${error.message}`);
      }

      return {
        ok: true,
        receiptTitle: `Diario actualizado · ${targetDate}`,
        receiptDetail: "Entrada guardada preservando campos previos",
        detailLines: [
          ...(d.gracias ? [`Gracias: ${d.gracias}`] : []),
          ...(d.verdad ? [`Verdad: ${d.verdad}`] : []),
          ...(d.manana_hare ? [`Mañana haré: ${d.manana_hare}`] : []),
          ...(d.weekly_notes ? [`Nota semanal: ${d.weekly_notes}`] : []),
        ],
        undoTarget: {
          kind: "JOURNAL_ENTRY",
          date: targetDate,
          existed: Boolean(existing),
          previousRow: existing
            ? {
                gracias: String(existing.gracias ?? ""),
                verdad: String(existing.verdad ?? ""),
                manana_hare: String(existing.manana_hare ?? ""),
                weekly_notes: String(existing.weekly_notes ?? ""),
              }
            : null,
        },
        domainRefresh: "activities",
        domainHref: "/diario",
      };
    }

    case "PANIC_LOG": {
      const d = operation.panic_log_data!;
      const { data: inserted, error } = await admin
        .from("panic_episodes")
        .insert({
          user_id: userId,
          intensity_before: d.intensity_before!,
          intensity_after: d.intensity_after ?? null,
          trigger: d.trigger ?? "",
          helped: d.helped ?? "",
          notes: d.notes ?? "",
          protocol_completed: Boolean(d.protocol_completed),
        })
        .select("id")
        .single();

      if (error || !inserted) {
        throw new Error(`No se pudo registrar el episodio de ansiedad: ${error?.message ?? "error"}`);
      }

      return {
        ok: true,
        receiptTitle: `Episodio registrado · ${d.intensity_before}${d.intensity_after ? ` → ${d.intensity_after}` : ""}/10`,
        receiptDetail: d.trigger || "Registro en /panico",
        detailLines: [
          ...(d.helped ? [`Qué ayudó: ${d.helped}`] : []),
          ...(d.notes ? [d.notes] : []),
          "Si aún sientes tensión, puedes abrir el protocolo de respiración en /panico.",
        ],
        undoTarget: {
          kind: "PANIC_EPISODE",
          recordId: String(inserted.id),
        },
        domainRefresh: "activities",
        domainHref: "/panico",
      };
    }

    case "BOOK_NOTE": {
      const d = operation.book_note_data!;
      const sub = d.sub_action ?? "ADD_NOTE";
      const targetDate = operation.date || catalogs.today;

      if (sub === "CREATE_BOOK") {
        const newTitle = (d.book_title || d.book_ref || "").trim();
        const { data: insertedBook, error: bookErr } = await admin
          .from("books")
          .insert({
            user_id: userId,
            title: newTitle.slice(0, 140),
            author: (d.book_author ?? "").trim().slice(0, 120),
            notes: "",
            active: true,
            sort_order: (catalogs.books?.length ?? 0) + 1,
          })
          .select("id, title, author")
          .single();

        if (bookErr || !insertedBook) {
          throw new Error(`No se pudo crear el libro: ${bookErr?.message ?? "error"}`);
        }

        let createdNoteId: string | null = null;
        if (d.content?.trim()) {
          const { data: insertedNote } = await admin
            .from("book_notes")
            .insert({
              user_id: userId,
              book_id: insertedBook.id,
              content: d.content.trim(),
            })
            .select("id")
            .single();
          createdNoteId = insertedNote ? String(insertedNote.id) : null;
        }

        return {
          ok: true,
          receiptTitle: `Libro agregado · ${insertedBook.title}`,
          receiptDetail: insertedBook.author || "Agregado a tu biblioteca",
          detailLines: [
            ...(d.content?.trim() ? [`Primera nota: ${d.content.trim()}`] : []),
          ],
          undoTarget: {
            kind: "BOOK_CREATED",
            bookId: String(insertedBook.id),
            noteId: createdNoteId,
          },
          domainRefresh: "activities",
          domainHref: "/lecturas",
        };
      }

      const book = mapped.resolvedBook!;

      if (sub === "LOG_PROGRESS") {
        const { data: inserted, error } = await admin
          .from("reading_logs")
          .insert({
            user_id: userId,
            book_id: book.id,
            date: targetDate,
            progress_label: d.progress_label ?? "",
            notes: d.content ?? "",
            filter_keep: d.filter_keep ?? null,
          })
          .select("id")
          .single();

        if (error || !inserted) {
          throw new Error(`No se pudo registrar el avance de lectura: ${error?.message ?? "error"}`);
        }

        return {
          ok: true,
          receiptTitle: `Lectura registrada · ${book.title}`,
          receiptDetail: d.progress_label || targetDate,
          detailLines: [
            ...(d.progress_label ? [`Avance: ${d.progress_label}`] : []),
            ...(d.content ? [`Nota: ${d.content}`] : []),
          ],
          undoTarget: {
            kind: "READING_LOG",
            recordId: String(inserted.id),
          },
          domainRefresh: "activities",
          domainHref: "/lecturas",
        };
      }

      const { data: inserted, error } = await admin
        .from("book_notes")
        .insert({
          user_id: userId,
          book_id: book.id,
          content: d.content!,
        })
        .select("id")
        .single();

      if (error || !inserted) {
        throw new Error(`No se pudo guardar la nota del libro: ${error?.message ?? "error"}`);
      }

      return {
        ok: true,
        receiptTitle: `Nota guardada · ${book.title}`,
        receiptDetail: d.content!.slice(0, 90),
        detailLines: [d.content!],
        undoTarget: {
          kind: "BOOK_NOTE",
          recordId: String(inserted.id),
        },
        domainRefresh: "activities",
        domainHref: "/lecturas",
      };
    }

    case "CALENDAR_EVENT": {
      const d = operation.calendar_event_data!;
      const sub = d.sub_action ?? "CREATE";
      if (sub === "CREATE") {
        const allDay = Boolean(d.all_day);
        const isReminder = Boolean(d.is_reminder);
        const startMs = Date.parse(d.starts_at_iso!);
        const durationMins = d.duration_minutes ?? (allDay ? 1440 : isReminder ? 30 : 60);
        const endsAtIso =
          d.ends_at_iso && !Number.isNaN(Date.parse(d.ends_at_iso)) && Date.parse(d.ends_at_iso) >= startMs
            ? new Date(d.ends_at_iso).toISOString()
            : new Date(startMs + durationMins * 60_000).toISOString();
        const reminderMins = d.reminder_disabled
          ? null
          : d.reminder_minutes_before !== null && d.reminder_minutes_before !== undefined
            ? d.reminder_minutes_before
            : allDay
              ? null
              : isReminder
                ? 0
                : 15;

        const recurrenceFreq = d.recurrence_freq ?? "NONE";
        const cat = d.category ?? (isReminder ? "personal" : "empresa");

        if (recurrenceFreq !== "NONE") {
          const groupId = randomUUID();
          const intervals = expandRecurringIntervals({
            startsAtIso: new Date(startMs).toISOString(),
            endsAtIso,
            freq: recurrenceFreq,
            count: d.recurrence_count,
            clientTimezoneOffsetMin: tzOffset,
          });
          const createdEvents = [];
          for (const slot of intervals) {
            const ev = await createCalendarEvent({
              userId,
              input: {
                title: d.title!,
                startsAtIso: slot.startsAtIso,
                endsAtIso: slot.endsAtIso,
                allDay,
                category: cat,
                location: d.location ?? "",
                notes: d.notes ?? "",
                reminderMinutesBefore: reminderMins,
                recurrenceGroupId: groupId,
                source: "AGENT",
              },
            });
            createdEvents.push(ev);
          }
          const first = createdEvents[0]!;
          const catLabel = CALENDAR_CATEGORY_META[first.category].label;
          return {
            ok: true,
            receiptTitle: `Serie agendada (${createdEvents.length}x) · ${first.title}`,
            receiptDetail: `${catLabel} · desde ${formatCalendarReceiptTime(first.starts_at, tzOffset)}`,
            detailLines: [
              `Recordatorio: ${formatReminderLabel(first.reminder_minutes_before)} en cada ocurrencia`,
              ...(first.location ? [`Lugar / Link: ${first.location}`] : []),
            ],
            undoTarget: {
              kind: "CALENDAR_SERIES_CREATED",
              eventIds: createdEvents.map((e) => e.id),
              recurrenceGroupId: groupId,
            },
            domainRefresh: "calendar",
            domainHref: buildCalendarEventHref(
              d.local_date ||
                formatIsoWithClientOffset(first.starts_at, tzOffset)?.date ||
                first.starts_at.slice(0, 10),
              first.id
            ),
          };
        }

        const created = await createCalendarEvent({
          userId,
          input: {
            title: d.title!,
            startsAtIso: new Date(startMs).toISOString(),
            endsAtIso,
            allDay,
            category: cat,
            location: d.location ?? "",
            notes: d.notes ?? "",
            reminderMinutesBefore: reminderMins,
            source: "AGENT",
          },
        });

        const catLabel = CALENDAR_CATEGORY_META[created.category].label;
        return {
          ok: true,
          receiptTitle: isReminder
            ? `Recordatorio agendado · ${created.title}`
            : `Evento agendado · ${created.title}`,
          receiptDetail: `${catLabel} · ${created.all_day ? formatCalendarReceiptDate(d.local_date || created.starts_at.slice(0, 10)) + " (Todo el día)" : formatCalendarReceiptTime(created.starts_at, tzOffset)}`,
          detailLines: [
            `Recordatorio: ${formatReminderLabel(created.reminder_minutes_before)}`,
            ...(created.location ? [`Lugar / Link: ${created.location}`] : []),
            ...(created.notes ? [created.notes] : []),
          ],
          undoTarget: {
            kind: "CALENDAR_EVENT_CREATED",
            eventId: created.id,
          },
          domainRefresh: "calendar",
          domainHref: buildCalendarEventHref(
            d.local_date ||
              formatIsoWithClientOffset(created.starts_at, tzOffset)?.date ||
              created.starts_at.slice(0, 10),
            created.id
          ),
        };
      }

      const target = mapped.resolvedCalendarEvent!;
      const patch =
        sub === "CANCEL"
          ? { status: "CANCELLED" as const }
          : sub === "COMPLETE"
            ? { status: "COMPLETED" as const }
            : sub === "RESCHEDULE"
              ? {
                  startsAtIso: d.starts_at_iso!,
                  endsAtIso: d.ends_at_iso ?? undefined,
                  ...(d.title ? { title: d.title } : {}),
                  ...(d.location !== null && d.location !== undefined ? { location: d.location } : {}),
                  ...(d.notes !== null && d.notes !== undefined ? { notes: d.notes } : {}),
                  ...(d.reminder_disabled
                    ? { reminderMinutesBefore: null }
                    : d.reminder_minutes_before !== null && d.reminder_minutes_before !== undefined
                      ? { reminderMinutesBefore: d.reminder_minutes_before }
                      : {}),
                }
              : {
                  ...(d.title ? { title: d.title } : {}),
                  ...(d.category ? { category: d.category } : {}),
                  ...(d.location !== null && d.location !== undefined ? { location: d.location } : {}),
                  ...(d.notes !== null && d.notes !== undefined ? { notes: d.notes } : {}),
                  ...(d.starts_at_iso ? { startsAtIso: d.starts_at_iso } : {}),
                  ...(d.ends_at_iso ? { endsAtIso: d.ends_at_iso } : {}),
                  ...(d.reminder_disabled
                    ? { reminderMinutesBefore: null }
                    : d.reminder_minutes_before !== null && d.reminder_minutes_before !== undefined
                      ? { reminderMinutesBefore: d.reminder_minutes_before }
                      : {}),
                };

      const { event: updated, previous } = await updateCalendarEvent({
        userId,
        eventId: target.id,
        patch,
      });

      const previousPatch: Record<string, unknown> = {
        title: previous.title,
        starts_at: previous.starts_at,
        ends_at: previous.ends_at,
        all_day: previous.all_day,
        category: previous.category,
        location: previous.location,
        notes: previous.notes,
        status: previous.status,
        reminder_minutes_before: previous.reminder_minutes_before,
        remind_at: previous.remind_at,
        reminder_status: previous.reminder_status,
        reminded_at: previous.reminded_at,
      };

      const titleBySub = {
        RESCHEDULE: `Evento reprogramado · ${updated.title}`,
        UPDATE: `Evento actualizado · ${updated.title}`,
        CANCEL: `Evento cancelado · ${updated.title}`,
        COMPLETE: `Evento completado · ${updated.title}`,
      } as const;

      return {
        ok: true,
        receiptTitle: titleBySub[sub],
        receiptDetail:
          sub === "CANCEL"
            ? "Cancelado y recordatorio desactivado"
            : sub === "COMPLETE"
              ? "Marcado como completado en tu agenda"
              : `${CALENDAR_CATEGORY_META[updated.category].label} · ${updated.all_day ? formatCalendarReceiptDate(d.local_date || updated.starts_at.slice(0, 10)) : formatCalendarReceiptTime(updated.starts_at, tzOffset)}`,
        detailLines: [
          ...(sub === "RESCHEDULE"
            ? [`Nuevo horario: ${formatCalendarReceiptTime(updated.starts_at, tzOffset)} · Recordatorio: ${formatReminderLabel(updated.reminder_minutes_before)}`]
            : []),
          ...(updated.location ? [`Lugar / Link: ${updated.location}`] : []),
        ],
        undoTarget: {
          kind: "CALENDAR_EVENT_RESTORE",
          eventId: updated.id,
          previousPatch,
        },
        domainRefresh: "calendar",
        domainHref: buildCalendarEventHref(
          d.local_date ||
            formatIsoWithClientOffset(updated.starts_at, tzOffset)?.date ||
            updated.starts_at.slice(0, 10),
          updated.id
        ),
      };
    }

    case "WORD_CAPTURE": {
      const d = operation.word_capture_data!;
      const sub = d.sub_action ?? "CREATE_SERMON_IDEA";
      const targetDate = operation.date || catalogs.today;

      if (sub === "LOG_SCRIPTURE") {
        const passageKey = (d.passage_ref || (d.book_key ? `${d.book_key}:${d.chapter ?? 1}` : "estudio")).trim();
        const { data: existing } = await admin
          .from("scripture_logs")
          .select("passage_key, done, highlight_phrase")
          .eq("user_id", userId)
          .eq("date", targetDate)
          .maybeSingle();

        const { error } = await admin.from("scripture_logs").upsert(
          {
            user_id: userId,
            date: targetDate,
            passage_key: passageKey,
            done: true,
            highlight_phrase: d.content ?? String(existing?.highlight_phrase ?? ""),
          },
          { onConflict: "user_id,date" }
        );
        if (error) {
          throw new Error(`No se pudo registrar la lectura bíblica: ${error.message}`);
        }

        return {
          ok: true,
          receiptTitle: `Palabra registrada · ${passageKey}`,
          receiptDetail: targetDate,
          detailLines: d.content ? [`Frase clave: ${d.content}`] : ["Lectura del día marcada como completada."],
          undoTarget: {
            kind: "SCRIPTURE_LOG",
            date: targetDate,
            existed: Boolean(existing),
            previousRow: existing
              ? {
                  passage_key: String(existing.passage_key ?? ""),
                  done: Boolean(existing.done),
                  highlight_phrase: String(existing.highlight_phrase ?? ""),
                }
              : null,
          },
          domainRefresh: "activities",
          domainHref: "/palabra",
        };
      }

      const { data: inserted, error } = await admin
        .from("sermon_ideas")
        .insert({
          user_id: userId,
          title: d.title!.trim().slice(0, 180),
          book_key: (d.book_key ?? "").trim().toLowerCase(),
          chapter: Math.max(1, d.chapter ?? 1),
          verse_start: d.verse_start ?? null,
          verse_end: d.verse_end ?? null,
          content: d.content ?? "",
          status: "seed",
        })
        .select("id, title")
        .single();

      if (error || !inserted) {
        throw new Error(`No se pudo guardar la idea de prédica: ${error?.message ?? "error"}`);
      }

      return {
        ok: true,
        receiptTitle: `Idea guardada · ${inserted.title}`,
        receiptDetail: d.passage_ref || (d.book_key ? `${d.book_key} ${d.chapter ?? 1}` : "Semilla en /palabra"),
        detailLines: d.content ? [d.content.slice(0, 180)] : [],
        undoTarget: {
          kind: "SERMON_IDEA",
          recordId: String(inserted.id),
        },
        domainRefresh: "activities",
        domainHref: "/palabra?tab=ideas",
      };
    }

    case "RESPONSIBILITY_ITEM": {
      const d = operation.responsibility_data!;
      const sub = d.sub_action ?? "CREATE";

      if (sub === "CREATE") {
        const created = await createResponsibility({
          userId,
          todayYmd: catalogs.today,
          input: {
            title: d.title!,
            notes: d.notes ?? "",
            horizon: d.horizon ?? (d.due_date ? "today" : "season"),
            dueDate: d.due_date ?? null,
            category: d.category ?? "personal",
            source: "AGENT",
          },
        });
        const hMeta = RESPONSIBILITY_HORIZON_META[created.horizon];
        return {
          ok: true,
          receiptTitle: `Por hacer · ${created.title}`,
          receiptDetail: created.due_date
            ? `${hMeta.label} (${created.due_date})`
            : `${hMeta.label} · visible en Diario y Calendario`,
          detailLines: [
            `Horizonte: ${hMeta.label}`,
            ...(created.due_date ? [`Fecha calendario: ${created.due_date}`] : []),
            ...(created.notes ? [created.notes] : []),
          ],
          undoTarget: {
            kind: "RESPONSIBILITY_CREATED",
            recordId: created.id,
          },
          domainRefresh: "responsibilities",
          domainHref: "/diario?tab=hacer",
        };
      }

      const target = mapped.resolvedResponsibility!;
      if (sub === "COMPLETE") {
        const { item, previous } = await updateResponsibility({
          userId,
          id: target.id,
          todayYmd: catalogs.today,
          patch: { status: "done" },
        });
        return {
          ok: true,
          receiptTitle: `Completada · ${item.title}`,
          receiptDetail: "Marcada como hecha en Por hacer y Calendario",
          detailLines: [
            `Horizonte: ${RESPONSIBILITY_HORIZON_META[item.horizon].label}`,
          ],
          undoTarget: {
            kind: "RESPONSIBILITY_RESTORE",
            recordId: item.id,
            previousPatch: {
              status: previous.status,
              completed_at: previous.completed_at,
            },
          },
          domainRefresh: "responsibilities",
          domainHref: "/diario?tab=hacer",
        };
      }

      if (sub === "DELETE") {
        await deleteResponsibility({ userId, id: target.id });
        return {
          ok: true,
          receiptTitle: `Eliminada · ${target.title}`,
          receiptDetail: "Quitada de Por hacer",
          detailLines: [],
          undoTarget: {
            kind: "RESPONSIBILITY_RESTORE",
            recordId: target.id,
            previousPatch: {
              title: target.title,
              notes: target.notes,
              horizon: target.horizon,
              due_date: target.dueDate,
              target_week_start: target.targetWeekStart,
              target_month: target.targetMonth,
              category: target.category,
              status: target.status,
              completed_at: null,
            },
          },
          domainRefresh: "responsibilities",
          domainHref: "/diario?tab=hacer",
        };
      }

      // UPDATE
      const { item, previous } = await updateResponsibility({
        userId,
        id: target.id,
        todayYmd: catalogs.today,
        patch: {
          ...(d.title ? { title: d.title } : {}),
          ...(d.notes !== null && d.notes !== undefined ? { notes: d.notes } : {}),
          ...(d.horizon ? { horizon: d.horizon } : {}),
          ...(d.due_date !== null && d.due_date !== undefined
            ? { dueDate: d.due_date }
            : {}),
          ...(d.category ? { category: d.category } : {}),
        },
      });
      const hMeta = RESPONSIBILITY_HORIZON_META[item.horizon];
      return {
        ok: true,
        receiptTitle: `Actualizada · ${item.title}`,
        receiptDetail: item.due_date
          ? `${hMeta.label} (${item.due_date})`
          : hMeta.label,
        detailLines: [
          `Horizonte: ${hMeta.label}`,
          ...(item.due_date ? [`Fecha: ${item.due_date}`] : []),
        ],
        undoTarget: {
          kind: "RESPONSIBILITY_RESTORE",
          recordId: item.id,
          previousPatch: {
            title: previous.title,
            notes: previous.notes,
            horizon: previous.horizon,
            due_date: previous.due_date,
            target_week_start: previous.target_week_start,
            target_month: previous.target_month,
            category: previous.category,
            status: previous.status,
            completed_at: previous.completed_at,
          },
        },
        domainRefresh: "responsibilities",
        domainHref: "/diario?tab=hacer",
      };
    }

    case "TRUTH_LOG": {
      const d = operation.truth_log_data!;
      const sub = d.sub_action ?? "LOG_SESSION";
      const targetDate = operation.date || catalogs.today;

      if (sub === "ADD_TRUTH") {
        const { data: inserted, error } = await admin
          .from("truths")
          .insert({
            user_id: userId,
            text: d.truth_text!.trim(),
            block: d.block ?? "A",
            is_active: true,
            sort_order: 100,
            is_custom: true,
          })
          .select("id, text, block")
          .single();

        if (error || !inserted) {
          throw new Error(`No se pudo guardar la verdad: ${error?.message ?? "error"}`);
        }

        return {
          ok: true,
          receiptTitle: `Verdad agregada · Bloque ${inserted.block}`,
          receiptDetail: String(inserted.text).slice(0, 90),
          detailLines: [String(inserted.text)],
          undoTarget: {
            kind: "CUSTOM_TRUTH",
            recordId: String(inserted.id),
          },
          domainRefresh: "activities",
          domainHref: "/verdades",
        };
      }

      const slot = d.slot ?? "morning";
      const { data: inserted, error } = await admin
        .from("truth_sessions")
        .insert({
          user_id: userId,
          date: targetDate,
          slot,
          completed: true,
          reps_total: 1,
          truth_ids: [],
        })
        .select("id")
        .single();

      if (error || !inserted) {
        throw new Error(`No se pudo registrar la sesión de verdades: ${error?.message ?? "error"}`);
      }

      const slotLabel = slot === "morning" ? "Mañana" : slot === "mid" ? "Mediodía" : "Noche";
      return {
        ok: true,
        receiptTitle: `Verdades completadas · ${slotLabel}`,
        receiptDetail: targetDate,
        detailLines: ["Sesión registrada y sumada al puntaje del día."],
        undoTarget: {
          kind: "TRUTH_SESSION",
          recordId: String(inserted.id),
        },
        domainRefresh: "activities",
        domainHref: "/verdades",
      };
    }

    case "PARTNER_ACTION": {
      const d = operation.partner_action_data!;
      const partner = mapped.resolvedPartner!;
      const sub = d.sub_action ?? "SEND_CHEER";
      const targetDate = operation.date || catalogs.today;
      const kind =
        sub === "SEND_NUDGE" ? "nudge" : sub === "VERIFY_PILLAR" ? "verify" : "cheer";
      const emoji = d.emoji || (kind === "cheer" ? "👏" : kind === "nudge" ? "💪" : "✅");
      const bodyText =
        d.body ||
        (kind === "cheer"
          ? "¡Excelente avance en tu rutina hoy!"
          : kind === "nudge"
            ? "¡Ánimo para completar tus pilares de hoy!"
            : "Visto bueno en tu rutina de hoy");

      const { data: inserted, error } = await admin
        .from("routine_interactions")
        .insert({
          partnership_id: partner.partnershipId,
          author_id: userId,
          target_user_id: partner.partnerUserId,
          date: targetDate,
          item_key: d.item_key ?? null,
          kind,
          body: bodyText,
          emoji,
        })
        .select("id")
        .single();

      if (error || !inserted) {
        throw new Error(`No se pudo enviar la interacción: ${error?.message ?? "error"}`);
      }

      const pushTitle =
        kind === "verify"
          ? "✅ Te dieron OK en tu rutina"
          : kind === "nudge"
            ? "💪 Te enviaron un ánimo hoy"
            : `${emoji} Ánimo en tu rutina`;
      const pushUrl =
        partner.role === "owner" ? `/acompanar/${partner.token}` : "/rutina?tab=acompanamiento";

      await sendPushToUser(partner.partnerUserId, {
        title: pushTitle,
        body: bodyText,
        url: pushUrl,
        tag: `partner-${kind}-${partner.partnershipId}`,
        urgency: "high",
        actionLabel: "Ver acompañamiento",
      }).catch(() => undefined);

      return {
        ok: true,
        receiptTitle: `Enviado a ${partner.partnerName}`,
        receiptDetail: bodyText,
        detailLines: ["Notificado en vivo en acompañamiento y vía push."],
        undoTarget: {
          kind: "PARTNER_INTERACTION",
          interactionId: String(inserted.id),
        },
        domainRefresh: "activities",
        domainHref: "/rutina?tab=acompanamiento",
      };
    }

    case "PUSH_PREFS_UPDATE": {
      const d = operation.push_prefs_data!;
      const { data: existing } = await admin
        .from("push_preferences")
        .select(
          "timezone, morning_enabled, morning_time, night_enabled, night_time, partner_rescue_enabled, partner_rescue_time"
        )
        .eq("user_id", userId)
        .maybeSingle();

      const merged = {
        user_id: userId,
        timezone: String(existing?.timezone ?? "America/Guatemala"),
        morning_enabled: d.morning_enabled ?? Boolean(existing?.morning_enabled ?? true),
        morning_time: d.morning_time ?? String(existing?.morning_time ?? "06:30"),
        night_enabled: d.night_enabled ?? Boolean(existing?.night_enabled ?? true),
        night_time: d.night_time ?? String(existing?.night_time ?? "21:30"),
        partner_rescue_enabled:
          d.partner_rescue_enabled ?? Boolean(existing?.partner_rescue_enabled ?? true),
        partner_rescue_time:
          d.partner_rescue_time ?? String(existing?.partner_rescue_time ?? "11:30"),
        updated_at: new Date().toISOString(),
      };

      const { error } = await admin
        .from("push_preferences")
        .upsert(merged, { onConflict: "user_id" });
      if (error) {
        throw new Error(`No se pudieron actualizar los horarios push: ${error.message}`);
      }

      return {
        ok: true,
        receiptTitle: "Horarios de notificación actualizados",
        receiptDetail: `Mañana ${merged.morning_enabled ? merged.morning_time : "off"} · Noche ${merged.night_enabled ? merged.night_time : "off"}`,
        detailLines: [
          `Zona horaria: ${merged.timezone}`,
          `Rescate acompañante: ${merged.partner_rescue_enabled ? merged.partner_rescue_time : "off"}`,
        ],
        undoTarget: {
          kind: "PUSH_PREFS_RESTORE",
          existed: Boolean(existing),
          previousRow: existing
            ? {
                timezone: String(existing.timezone),
                morning_enabled: Boolean(existing.morning_enabled),
                morning_time: String(existing.morning_time),
                night_enabled: Boolean(existing.night_enabled),
                night_time: String(existing.night_time),
                partner_rescue_enabled: Boolean(existing.partner_rescue_enabled),
                partner_rescue_time: String(existing.partner_rescue_time),
              }
            : null,
        },
        domainRefresh: "activities",
        domainHref: "/ajustes#notificaciones",
      };
    }

    case "MEMORY_SAVE": {
      const d = operation.memory_save_data!;
      const sub = d.sub_action ?? "SAVE";
      const derivedKey =
        d.fact_key ||
        (d.content || "dato")
          .toLowerCase()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/[^a-z0-9]+/g, "_")
          .replace(/^_|_$/g, "")
          .slice(0, 48) ||
        `fact_${randomUUID().slice(0, 6)}`;

      const { data: existing } = await admin
        .from("agent_memory_facts")
        .select("id, category, fact_key, content")
        .eq("user_id", userId)
        .eq("fact_key", derivedKey)
        .maybeSingle();

      if (sub === "DELETE") {
        const targetId =
          existing?.id ??
          (catalogs.memoryFacts ?? []).find(
            (m) =>
              m.factKey === derivedKey ||
              (d.content && m.content.toLowerCase().includes(d.content.toLowerCase()))
          )?.id;
        if (!targetId) {
          throw new Error("No encontré ese dato en tu memoria guardada.");
        }
        const matchedFact =
          existing ??
          (catalogs.memoryFacts ?? []).find((m) => m.id === targetId);
        await admin
          .from("agent_memory_facts")
          .delete()
          .eq("id", targetId)
          .eq("user_id", userId);

        return {
          ok: true,
          receiptTitle: "Dato olvidado de memoria",
          receiptDetail: String(matchedFact?.content ?? derivedKey),
          detailLines: ["Ya no se incluirá en tus futuras conversaciones con Colibrí."],
          undoTarget: {
            kind: "MEMORY_FACT_RESTORE",
            factId: String(targetId),
            factKey: String(matchedFact && "fact_key" in matchedFact ? matchedFact.fact_key : matchedFact?.factKey ?? derivedKey),
            existed: true,
            previousRow: matchedFact
              ? {
                  category: String(matchedFact.category),
                  content: String(matchedFact.content),
                }
              : null,
          },
          domainRefresh: "activities",
          domainHref: "/ajustes#memoria",
        };
      }

      const { data: saved, error } = await admin
        .from("agent_memory_facts")
        .upsert(
          {
            user_id: userId,
            category: d.category ?? "general",
            fact_key: derivedKey,
            content: d.content!.trim(),
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id,fact_key" }
        )
        .select("id, fact_key, content")
        .single();

      if (error || !saved) {
        throw new Error(`No se pudo guardar en memoria: ${error?.message ?? "error"}`);
      }

      return {
        ok: true,
        receiptTitle: "Guardado en memoria de Colibrí",
        receiptDetail: String(saved.content),
        detailLines: ["Puedes ver o borrar tus datos guardados en Ajustes."],
        undoTarget: {
          kind: "MEMORY_FACT_RESTORE",
          factId: String(saved.id),
          factKey: String(saved.fact_key),
          existed: Boolean(existing),
          previousRow: existing
            ? {
                category: String(existing.category),
                content: String(existing.content),
              }
            : null,
        },
        domainRefresh: "activities",
        domainHref: "/ajustes#memoria",
      };
    }

    case "FINANCE_TX": {
      const d = operation.finance_tx_data!;
      const sub = d.sub_action ?? "CREATE";
      const baseCur = catalogs.finance?.baseCurrency ?? "GTQ";

      if (sub === "DELETE") {
        const target = mapped.resolvedFinanceTx!;
        const deleted = await deleteFinanceTransaction(userId, target.id);
        return {
          ok: true,
          receiptTitle: `Movimiento eliminado · ${formatMoney(target.amount, target.currency)}`,
          receiptDetail: target.merchant || getFinanceCategoryLabel(target.categorySlug),
          detailLines: ["Saldo de la cuenta ajustado automáticamente."],
          undoTarget: {
            kind: "FINANCE_TX_RESTORE",
            txId: target.id,
            existed: false,
            previousTx: deleted
              ? {
                  tx_type: deleted.tx_type,
                  amount: deleted.amount,
                  currency: deleted.currency,
                  tx_date: deleted.tx_date,
                  account_id: deleted.account_id,
                  counterparty_account_id: deleted.counterparty_account_id,
                  investment_id: deleted.investment_id,
                  category_slug: deleted.category_slug,
                  merchant: deleted.merchant,
                  description: deleted.description,
                  tags: deleted.tags,
                  source: deleted.source,
                }
              : null,
          },
          domainRefresh: "finance",
          domainHref: "/finanzas?tab=movimientos",
        };
      }

      if (sub === "UPDATE") {
        const target = mapped.resolvedFinanceTx!;
        const { transaction, previous } = await updateFinanceTransaction(userId, target.id, {
          ...(d.amount ? { amount: d.amount } : {}),
          ...(d.currency ? { currency: d.currency } : {}),
          ...(d.tx_type ? { tx_type: d.tx_type } : {}),
          ...(d.category_slug ? { category_slug: d.category_slug } : {}),
          ...(d.merchant ? { merchant: d.merchant } : {}),
          ...(d.description ? { description: d.description } : {}),
          ...(mapped.resolvedFinanceAccount ? { account_id: mapped.resolvedFinanceAccount.id } : {}),
        });
        return {
          ok: true,
          receiptTitle: `Movimiento actualizado · ${formatMoney(transaction.amount, transaction.currency)}`,
          receiptDetail: transaction.merchant || getFinanceCategoryLabel(transaction.category_slug),
          detailLines: [`Fecha ${transaction.tx_date} · Saldos recalculados.`],
          undoTarget: {
            kind: "FINANCE_TX_RESTORE",
            txId: transaction.id,
            existed: true,
            previousTx: {
              tx_type: previous.tx_type,
              amount: previous.amount,
              currency: previous.currency,
              tx_date: previous.tx_date,
              account_id: previous.account_id,
              counterparty_account_id: previous.counterparty_account_id,
              investment_id: previous.investment_id,
              category_slug: previous.category_slug,
              merchant: previous.merchant,
              description: previous.description,
              tags: previous.tags,
            },
          },
          domainRefresh: "finance",
          domainHref: "/finanzas?tab=movimientos",
        };
      }

      // CREATE
      const txType = (d.tx_type ?? "expense") as FinanceTxType;
      const effectiveCur =
        d.currency ||
        mapped.resolvedFinanceCounterpartyAccount?.currency ||
        mapped.resolvedFinanceAccount?.currency ||
        baseCur;
      const resolvedInvoiced =
        txType === "income" && Boolean(d.is_invoiced || d.invoice_source);
      const res = await createFinanceTransaction(userId, {
        tx_type: txType,
        amount: d.amount!,
        currency: effectiveCur,
        tx_date: operation.date || catalogs.today,
        account_id: mapped.resolvedFinanceAccount?.id ?? null,
        counterparty_account_id: mapped.resolvedFinanceCounterpartyAccount?.id ?? null,
        investment_id: mapped.resolvedFinanceInvestment?.id ?? null,
        category_slug: d.category_slug ?? undefined,
        merchant: d.merchant ?? "",
        description: d.description ?? "",
        is_invoiced: resolvedInvoiced,
        invoice_source: resolvedInvoiced
          ? (d.invoice_source ?? "development")
          : "",
        invoice_reference: resolvedInvoiced ? (d.invoice_reference ?? "") : "",
        source: "AGENT",
      });

      const tx = res.transaction;
      const catLabel = getFinanceCategoryLabel(tx.category_slug);
      const detailLines: string[] = [
        `${catLabel} · ${tx.tx_date}${tx.currency !== baseCur ? ` (≈ ${formatMoney(tx.amount_in_base, baseCur)})` : ""}${tx.is_invoiced ? " · Facturado SAT" : ""}`,
      ];

      if (mapped.resolvedFinanceAccount) {
        const updatedAcc = await getFinanceAccountById(
          userId,
          mapped.resolvedFinanceAccount.id
        );
        if (updatedAcc) {
          detailLines.push(
            `${formatAccountDisplayName(updatedAcc)}: ${updatedAcc.account_type === "credit_card" || updatedAcc.account_type === "loan" ? "deuda actual" : "saldo"} ${formatMoney(updatedAcc.current_balance, updatedAcc.currency)}`
          );
        }
      }
      if (
        mapped.resolvedFinanceCounterpartyAccount &&
        mapped.resolvedFinanceCounterpartyAccount.id !== mapped.resolvedFinanceAccount?.id
      ) {
        const updatedCp = await getFinanceAccountById(
          userId,
          mapped.resolvedFinanceCounterpartyAccount.id
        );
        if (updatedCp) {
          detailLines.push(
            `${formatAccountDisplayName(updatedCp)}: ${updatedCp.account_type === "credit_card" || updatedCp.account_type === "loan" ? "deuda actual" : "saldo"} ${formatMoney(updatedCp.current_balance, updatedCp.currency)}`
          );
        }
      }

      const signPrefix =
        tx.tx_type === "expense" ? "-" : tx.tx_type === "income" || tx.tx_type === "investment_yield" ? "+" : "";

      const eligibleForAutopilot =
        (tx.tx_type === "income" || tx.tx_type === "investment_yield") &&
        tx.amount_in_base >= INCOME_AUTOPILOT_MIN_THRESHOLD_BASE;

      if (eligibleForAutopilot) {
        detailLines.push(
          "Plan de reparto sugerido listo — toca «Plan reparto» para distribuir este ingreso en 1 toque."
        );
      }

      const domainHref = eligibleForAutopilot
        ? `/finanzas?autopilotAmount=${tx.amount_in_base.toFixed(2)}${tx.account_id ? `&autopilotAccount=${encodeURIComponent(tx.account_id)}` : ""}`
        : "/finanzas";

      return {
        ok: true,
        receiptTitle: `${FINANCE_TX_TYPE_LABELS[tx.tx_type]} · ${signPrefix}${formatMoney(tx.amount, tx.currency)}`,
        receiptDetail: tx.merchant || tx.description || catLabel,
        detailLines,
        undoTarget: {
          kind: "FINANCE_TX_CREATED",
          txId: tx.id,
        },
        domainRefresh: "finance",
        domainHref,
      };
    }

    case "FINANCE_ACCOUNT": {
      const d = operation.finance_account_data!;
      const sub = d.sub_action ?? "CREATE";
      const baseCur = catalogs.finance?.baseCurrency ?? "GTQ";
      const hasStatementSnapshot =
        d.statement_balance !== null ||
        d.minimum_payment !== null ||
        d.available_credit !== null ||
        d.secondary_statement_balance !== null ||
        d.secondary_minimum_payment !== null ||
        d.secondary_available_credit !== null;

      if (sub === "RECONCILE_BALANCE") {
        const target = mapped.resolvedFinanceAccount!;
        const { account, previous, delta, transaction } =
          await reconcileFinanceAccountBalance(userId, target.id, {
            counted_balance: d.current_balance!,
            tx_date: operation.date || catalogs.today,
            notes: d.notes ?? undefined,
            source: "AGENT",
          });

        const deltaDesc =
          Math.abs(delta) < 0.01
            ? "Sin diferencia (ya estaba cuadrado)."
            : `Diferencia registrada: ${formatMoney(delta, account.currency, { signed: true })} (${delta < 0 ? "faltante" : "sobrante"}).`;

        return {
          ok: true,
          receiptTitle: `Saldo ajustado · ${formatAccountDisplayName(account)}`,
          receiptDetail: `Saldo real ${formatMoney(account.current_balance, account.currency)}`,
          detailLines: [
            `Antes: ${formatMoney(previous.current_balance, account.currency)} → Ahora: ${formatMoney(account.current_balance, account.currency)}`,
            deltaDesc,
          ],
          undoTarget: transaction
            ? {
                kind: "FINANCE_TX_CREATED",
                txId: transaction.id,
              }
            : {
                kind: "FINANCE_ACCOUNT_RESTORE",
                accountId: account.id,
                previousPatch: {
                  current_balance: previous.current_balance,
                },
              },
          domainRefresh: "finance",
          domainHref: "/finanzas?tab=movimientos",
        };
      }

      if (sub === "MARK_CARD_PAID") {
        const card = mapped.resolvedFinanceAccount!;
        const effectiveTier =
          d.payment_tier ?? (d.paid_amount || d.secondary_paid_amount ? "custom" : "full");
        const payRes = await recordCreditCardCyclePayment(userId, card.id, {
          payment_tier: effectiveTier,
          paid_amount: d.paid_amount ?? undefined,
          secondary_paid_amount: d.secondary_paid_amount ?? undefined,
          currency: d.currency ?? undefined,
          fx_rate_override: d.fx_rate ?? null,
          secondary_source_amount: d.secondary_source_amount ?? null,
          from_account_id: mapped.resolvedFinanceCounterpartyAccount?.id ?? null,
          today: operation.date || catalogs.today,
          source: "AGENT",
        });
        const { account, previous, createdTxIds } = payRes;

        const paidParts: string[] = [];
        if (payRes.primaryPaid > 0) {
          paidParts.push(formatMoney(payRes.primaryPaid, account.currency));
        }
        if (payRes.secondaryPaid > 0 && account.secondary_currency) {
          paidParts.push(formatMoney(payRes.secondaryPaid, account.secondary_currency));
        }

        const prevDebtText = account.secondary_currency
          ? `${formatMoney(previous.current_balance, previous.currency)} + ${formatMoney(previous.secondary_balance ?? 0, account.secondary_currency)}`
          : formatMoney(previous.current_balance, previous.currency);
        const nextDebtText = account.secondary_currency
          ? `${formatMoney(account.current_balance, account.currency)} + ${formatMoney(account.secondary_balance ?? 0, account.secondary_currency)}`
          : formatMoney(account.current_balance, account.currency);

        const detailLines: string[] = [];
        detailLines.push(`Tarjeta: deuda ${prevDebtText} → ${nextDebtText}`);

        if (
          payRes.secondaryPaid > 0 &&
          account.secondary_currency &&
          payRes.secondaryFxRate &&
          payRes.secondaryAmountInBase &&
          payRes.sourceCurrency !== account.secondary_currency
        ) {
          detailLines.push(
            `Conversión ${account.secondary_currency}: ${formatMoney(payRes.secondaryPaid, account.secondary_currency)} × ${payRes.secondaryFxRate.toFixed(2)} = ${formatMoney(payRes.secondaryAmountInBase, payRes.sourceCurrency ?? baseCur)}`
          );
        }

        if (
          payRes.sourceAccountName &&
          payRes.sourceCurrency &&
          payRes.sourceBalanceBefore !== null &&
          payRes.sourceBalanceAfter !== null
        ) {
          const debitedText =
            payRes.totalDebitedFromSource !== null
              ? ` (-${formatMoney(payRes.totalDebitedFromSource, payRes.sourceCurrency)})`
              : "";
          detailLines.push(
            `${payRes.sourceAccountName}: saldo ${formatMoney(payRes.sourceBalanceBefore, payRes.sourceCurrency)} → ${formatMoney(payRes.sourceBalanceAfter, payRes.sourceCurrency)}${debitedText}`
          );
        }

        if (account.available_credit !== null && account.available_credit !== undefined) {
          detailLines.push(
            `Disponible tarjeta: ${formatMoney(account.available_credit, account.currency)}${account.secondary_currency && account.secondary_available_credit !== null && account.secondary_available_credit !== undefined ? ` · ${formatMoney(account.secondary_available_credit, account.secondary_currency)}` : ""}`
          );
        }

        detailLines.push("Se registró como pago de tarjeta (sin duplicar gasto del mes).");
        if (effectiveTier === "minimum") {
          if (payRes.minimumCycleMarked) {
            detailLines.push("Estado del ciclo: Pago mínimo cubierto.");
          } else if (payRes.unpaidMinimumPocket) {
            const pendingCur =
              payRes.unpaidMinimumPocket === "secondary"
                ? account.secondary_currency ?? "USD"
                : account.currency;
            detailLines.push(
              `Queda pendiente cubrir el pago mínimo en ${pendingCur} de este ciclo.`
            );
          }
        } else if (effectiveTier === "full") {
          detailLines.push("Los avisos de vencimiento de este ciclo quedaron silenciados.");
        }

        const tierReceiptTitle =
          effectiveTier === "minimum"
            ? "Mínimo pagado"
            : effectiveTier === "custom"
              ? "Abono a tarjeta"
              : "Tarjeta marcada pagada";
        const receiptDetail =
          paidParts.length > 0
            ? `Pagado ${paidParts.join(" + ")}${payRes.totalDebitedFromSource !== null && payRes.sourceCurrency ? ` · Total descontado ${formatMoney(payRes.totalDebitedFromSource, payRes.sourceCurrency)}` : ""}`
            : `Deuda ahora ${nextDebtText}`;

        const discrepancy = mapped.cardPaymentDiscrepancy;

        return {
          ok: true,
          receiptTitle: `${tierReceiptTitle} · ${formatAccountDisplayName(account)}`,
          receiptDetail,
          detailLines,
          undoTarget: {
            kind: "FINANCE_ACCOUNT_RESTORE",
            accountId: account.id,
            previousPatch: {
              current_balance: previous.current_balance,
              statement_balance: previous.statement_balance,
              available_credit: previous.available_credit ?? null,
              secondary_balance: previous.secondary_balance ?? 0,
              secondary_statement_balance: previous.secondary_statement_balance ?? null,
              secondary_available_credit: previous.secondary_available_credit ?? null,
              last_paid_cycle_key: previous.last_paid_cycle_key,
              last_paid_min_cycle_key: previous.last_paid_min_cycle_key ?? "",
            },
            createdTxId: createdTxIds[0] ?? null,
            createdTxIds,
          },
          domainRefresh: "finance",
          domainHref: "/finanzas?tab=tarjetas",
          ...(discrepancy?.postExecutionPrompt
            ? {
                followUpNote: discrepancy.postExecutionPrompt,
                followUpActions: discrepancy.recommendedActions,
              }
            : {}),
        };
      }

      const buildUpdatePatch = () => ({
        ...(d.name ? { name: d.name } : {}),
        ...(d.institution ? { institution: d.institution } : {}),
        ...(d.last4 ? { last4: d.last4 } : {}),
        ...(d.currency ? { currency: d.currency } : {}),
        ...(d.current_balance !== null && d.current_balance !== undefined
          ? { current_balance: d.current_balance }
          : {}),
        ...(d.credit_limit !== null && d.credit_limit !== undefined
          ? { credit_limit: d.credit_limit }
          : {}),
        ...(d.available_credit !== null && d.available_credit !== undefined
          ? { available_credit: d.available_credit }
          : {}),
        ...(d.statement_balance !== null && d.statement_balance !== undefined
          ? { statement_balance: d.statement_balance }
          : {}),
        ...(d.minimum_payment !== null && d.minimum_payment !== undefined
          ? { minimum_payment: d.minimum_payment }
          : {}),
        ...(d.secondary_currency
          ? {
              secondary_currency: d.secondary_currency,
              ...(d.secondary_balance !== null && d.secondary_balance !== undefined
                ? { secondary_balance: d.secondary_balance }
                : {}),
              ...(d.secondary_available_credit !== null &&
              d.secondary_available_credit !== undefined
                ? { secondary_available_credit: d.secondary_available_credit }
                : {}),
              ...(d.secondary_statement_balance !== null &&
              d.secondary_statement_balance !== undefined
                ? { secondary_statement_balance: d.secondary_statement_balance }
                : {}),
              ...(d.secondary_minimum_payment !== null &&
              d.secondary_minimum_payment !== undefined
                ? { secondary_minimum_payment: d.secondary_minimum_payment }
                : {}),
            }
          : {}),
        ...(d.cut_off_day ? { cut_off_day: d.cut_off_day } : {}),
        ...(d.payment_due_day ? { payment_due_day: d.payment_due_day } : {}),
        ...(d.reminder_days_before ? { reminder_days_before: d.reminder_days_before } : {}),
        ...(d.cut_off_reminder_enabled !== null && d.cut_off_reminder_enabled !== undefined
          ? { cut_off_reminder_enabled: d.cut_off_reminder_enabled }
          : {}),
        ...(hasStatementSnapshot
          ? { last_statement_captured_at: new Date().toISOString() }
          : {}),
        ...(d.notes ? { notes: d.notes } : {}),
      });

      const normalizeCardKey = (raw: string) =>
        raw
          .toLowerCase()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/[^a-z0-9\s]/g, " ")
          .replace(/\s+/g, " ")
          .trim();

      const inferExecAccountType = () => {
        if (d.account_type) return d.account_type;
        const probe = normalizeCardKey(`${d.name ?? ""} ${d.institution ?? ""}`);
        if (
          d.last4 ||
          d.cut_off_day ||
          d.payment_due_day ||
          d.credit_limit ||
          /\b(tarjeta|visa|mastercard|amex|credito)\b/.test(probe)
        ) {
          return "credit_card" as const;
        }
        if (/\b(ahorro|ahorros)\b/.test(probe)) return "savings" as const;
        if (/\b(efectivo|cash|billetera)\b/.test(probe)) return "cash" as const;
        return "checking" as const;
      };

      let autoMatchedExistingForCreate = null;
      if (sub === "CREATE") {
        const accTypeTarget = inferExecAccountType();
        const allAccs = await listFinanceAccounts(userId, false);
        if (accTypeTarget === "credit_card") {
          const allCards = allAccs.filter((a) => a.account_type === "credit_card");
          if (d.last4) {
            autoMatchedExistingForCreate =
              allCards.find((a) => a.last4 === d.last4) ?? null;
          }
          if (!autoMatchedExistingForCreate && (d.name || d.institution)) {
            const targetKey = normalizeCardKey(`${d.institution ?? ""} ${d.name ?? ""}`);
            const nameKey = normalizeCardKey(d.name ?? "");
            const instKey = normalizeCardKey(d.institution ?? "");
            const candidates = allCards.filter((a) => {
              if (d.last4 && a.last4 && a.last4 !== d.last4) return false;
              const accFull = normalizeCardKey(`${a.institution} ${a.name}`);
              const accName = normalizeCardKey(a.name);
              const accInst = normalizeCardKey(a.institution);
              if (nameKey.length >= 4 && (accName === nameKey || accFull.includes(nameKey) || nameKey.includes(accName))) {
                return true;
              }
              if (targetKey.length >= 4 && (accFull === targetKey || accFull.includes(targetKey))) {
                return true;
              }
              if (!d.last4 && !a.last4 && instKey.length >= 4 && accInst === instKey) {
                return true;
              }
              return false;
            });
            if (candidates.length === 1) {
              autoMatchedExistingForCreate = candidates[0]!;
            }
          }
        } else if (
          accTypeTarget === "cash" ||
          accTypeTarget === "checking" ||
          accTypeTarget === "savings"
        ) {
          const sameTypeLiquid = allAccs.filter(
            (a) =>
              a.account_type === "cash" ||
              a.account_type === "checking" ||
              a.account_type === "savings"
          );
          const nameKey = normalizeCardKey(d.name ?? "");
          if (nameKey.length >= 3) {
            const exact = sameTypeLiquid.find(
              (a) => normalizeCardKey(a.name) === nameKey
            );
            if (exact) autoMatchedExistingForCreate = exact;
          }
        }
      }

      if (sub === "UPDATE" || sub === "SET_BALANCE" || autoMatchedExistingForCreate) {
        const targetId = autoMatchedExistingForCreate?.id ?? mapped.resolvedFinanceAccount!.id;
        const { account, previous } = await updateFinanceAccount(
          userId,
          targetId,
          buildUpdatePatch(),
          catalogs.today
        );

        const secDebtText = account.secondary_currency
          ? ` + ${formatMoney(account.secondary_balance ?? 0, account.secondary_currency)}`
          : "";

        return {
          ok: true,
          receiptTitle: `Cuenta actualizada · ${formatAccountDisplayName(account)}`,
          receiptDetail: `${account.account_type === "credit_card" || account.account_type === "loan" ? "Deuda" : "Saldo"} ${formatMoney(account.current_balance, account.currency)}${secDebtText}`,
          detailLines: [
            ...(account.available_credit !== null && account.available_credit !== undefined
              ? [
                  `${account.available_credit <= 0 ? "Sin disponible (sobregirada)" : "Disponible"}: ${formatMoney(account.available_credit, account.currency)}${account.secondary_currency && account.secondary_available_credit !== null && account.secondary_available_credit !== undefined ? ` · ${formatMoney(account.secondary_available_credit, account.secondary_currency)}` : ""}`,
                ]
              : []),
            ...(account.statement_balance !== null
              ? [
                  `Pago Contado: ${formatMoney(account.statement_balance, account.currency)}${account.secondary_currency && account.secondary_statement_balance !== null ? ` + ${formatMoney(account.secondary_statement_balance ?? 0, account.secondary_currency)}` : ""}`,
                ]
              : []),
            ...(account.cut_off_day || account.payment_due_day
              ? [`Corte día ${account.cut_off_day ?? "—"} · Pago día ${account.payment_due_day ?? "—"}`]
              : []),
          ],
          undoTarget: {
            kind: "FINANCE_ACCOUNT_RESTORE",
            accountId: account.id,
            previousPatch: {
              name: previous.name,
              institution: previous.institution,
              last4: previous.last4,
              currency: previous.currency,
              current_balance: previous.current_balance,
              available_credit: previous.available_credit ?? null,
              secondary_currency: previous.secondary_currency ?? null,
              secondary_balance: previous.secondary_balance ?? 0,
              secondary_available_credit: previous.secondary_available_credit ?? null,
              secondary_statement_balance: previous.secondary_statement_balance ?? null,
              secondary_minimum_payment: previous.secondary_minimum_payment ?? null,
              credit_limit: previous.credit_limit,
              statement_balance: previous.statement_balance,
              minimum_payment: previous.minimum_payment,
              cut_off_day: previous.cut_off_day,
              payment_due_day: previous.payment_due_day,
              reminder_days_before: previous.reminder_days_before,
              cut_off_reminder_enabled: previous.cut_off_reminder_enabled,
              last_statement_captured_at: previous.last_statement_captured_at ?? null,
              notes: previous.notes,
            },
          },
          domainRefresh: "finance",
          domainHref:
            account.account_type === "credit_card" ? "/finanzas?tab=tarjetas" : "/finanzas",
        };
      }

      // CREATE account / credit card (never default bank accounts to credit_card)
      const accType = inferExecAccountType();
      const isCardCreate = accType === "credit_card" || accType === "loan";
      const derivedName =
        d.name?.trim() ||
        (d.institution && d.last4
          ? `${d.institution} ••••${d.last4}`
          : d.last4
            ? `Tarjeta ••••${d.last4}`
            : "Cuenta");

      const created = await createFinanceAccount(
        userId,
        {
          name: derivedName,
          account_type: accType,
          institution: d.institution ?? "",
          last4: isCardCreate ? (d.last4 ?? "") : "",
          currency: d.currency || baseCur,
          current_balance: d.current_balance ?? 0,
          available_credit: isCardCreate ? (d.available_credit ?? null) : null,
          secondary_currency: isCardCreate ? (d.secondary_currency ?? null) : null,
          secondary_balance:
            isCardCreate && d.secondary_currency ? d.secondary_balance ?? 0 : 0,
          secondary_available_credit: d.secondary_currency
            ? d.secondary_available_credit ?? null
            : null,
          secondary_statement_balance: d.secondary_currency
            ? d.secondary_statement_balance ?? null
            : null,
          secondary_minimum_payment: d.secondary_currency
            ? d.secondary_minimum_payment ?? null
            : null,
          credit_limit: d.credit_limit ?? null,
          statement_balance: d.statement_balance ?? null,
          minimum_payment: d.minimum_payment ?? null,
          cut_off_day: d.cut_off_day ?? null,
          payment_due_day: d.payment_due_day ?? null,
          reminder_days_before: d.reminder_days_before ?? undefined,
          cut_off_reminder_enabled: d.cut_off_reminder_enabled ?? true,
          last_statement_captured_at: hasStatementSnapshot
            ? new Date().toISOString()
            : null,
          notes: d.notes ?? "",
        },
        catalogs.today
      );

      const cycle = computeCreditCardCycle(created, catalogs.today);
      const detailLines: string[] = [];
      if (created.available_credit !== null && created.available_credit !== undefined) {
        detailLines.push(
          `${created.available_credit <= 0 ? "Sin disponible (sobregirada)" : "Disponible"}: ${formatMoney(created.available_credit, created.currency)}${created.secondary_currency && created.secondary_available_credit !== null && created.secondary_available_credit !== undefined ? ` · ${formatMoney(created.secondary_available_credit, created.secondary_currency)}` : ""}`
        );
      }
      if (created.statement_balance !== null) {
        detailLines.push(
          `Pago Contado: ${formatMoney(created.statement_balance, created.currency)}${created.secondary_currency && created.secondary_statement_balance !== null ? ` + ${formatMoney(created.secondary_statement_balance ?? 0, created.secondary_currency)}` : ""}`
        );
      }
      if (created.cut_off_day || created.payment_due_day) {
        detailLines.push(
          `Corte día ${created.cut_off_day ?? "—"} · Pago día ${created.payment_due_day ?? "—"}${cycle?.nextDueDate ? ` (próx. ${cycle.nextDueDate})` : ""}`
        );
        detailLines.push(
          `Avisos automáticos activados (${created.reminder_days_before.map((n) => (n === 0 ? "el día" : `${n}d antes`)).join(", ")}).`
        );
      }

      const secDebtText = created.secondary_currency
        ? ` + ${formatMoney(created.secondary_balance ?? 0, created.secondary_currency)}`
        : "";

      return {
        ok: true,
        receiptTitle: `${accType === "credit_card" ? "Tarjeta guardada" : "Cuenta guardada"} · ${formatAccountDisplayName(created)}`,
        receiptDetail: `${accType === "credit_card" || accType === "loan" ? "Deuda" : "Saldo"} ${formatMoney(created.current_balance, created.currency)}${secDebtText}`,
        detailLines,
        undoTarget: {
          kind: "FINANCE_ACCOUNT_CREATED",
          accountId: created.id,
        },
        domainRefresh: "finance",
        domainHref: accType === "credit_card" ? "/finanzas?tab=tarjetas" : "/finanzas",
      };
    }

    case "FINANCE_RECURRING": {
      const d = operation.finance_recurring_data!;
      const sub = d.sub_action ?? "CREATE";
      const baseCur = catalogs.finance?.baseCurrency ?? "GTQ";

      if (sub === "MARK_PAID") {
        const target = mapped.resolvedFinanceRecurring!;
        const res = await markRecurringItemPaid({
          userId,
          recurringId: target.id,
          paidDateYmd: operation.date || catalogs.today,
          paidAmount: d.amount ?? undefined,
          accountId: mapped.resolvedFinanceAccount ? mapped.resolvedFinanceAccount.id : undefined,
          skipAccountBalance: Boolean(d.skip_account_balance),
          currency: d.currency ?? undefined,
          notes: d.notes ?? undefined,
          logTransaction: true,
          source: "AGENT",
        });
        const isIncomeRec = res.item.kind === "income";
        const txInBase = res.createdTx?.transaction.amount_in_base ?? 0;
        const autopilotPrompt =
          isIncomeRec && txInBase >= INCOME_AUTOPILOT_MIN_THRESHOLD_BASE
            ? {
                amountInBase: txInBase,
                accountId: mapped.resolvedFinanceAccount?.id ?? res.item.account_id ?? null,
                label: res.item.name,
              }
            : undefined;
        return {
          ok: true,
          receiptTitle: isIncomeRec
            ? `Cobro recurrente registrado · ${res.item.name}`
            : `Pago recurrente registrado · ${res.item.name}`,
          receiptDetail: `${formatMoney(res.paidAmount, res.paidCurrency)} · Próx. ${res.item.next_due_date}`,
          detailLines: [
            res.item.total_installments
              ? `Cuota ${res.item.paid_installments}/${res.item.total_installments} completada.`
              : `Próximo recordatorio movido al ${res.item.next_due_date}.`,
          ],
          undoTarget: {
            kind: "FINANCE_RECURRING_RESTORE",
            recurringId: res.item.id,
            previousPatch: {
              next_due_date: res.previous.next_due_date,
              paid_installments: res.previous.paid_installments,
              last_paid_date: res.previous.last_paid_date,
              last_paid_amount: res.previous.last_paid_amount,
              status: res.previous.status,
            },
            createdTxId: res.createdTx?.transaction.id ?? null,
          },
          domainRefresh: "finance",
          domainHref: isIncomeRec ? "/finanzas?tab=cobrar" : "/finanzas?tab=suscripciones",
          ...(autopilotPrompt ? { autopilotPrompt } : {}),
        };
      }

      if (sub === "UPDATE" || sub === "PAUSE" || sub === "CANCEL") {
        const target = mapped.resolvedFinanceRecurring!;
        const nextStatus =
          sub === "PAUSE" ? "paused" : sub === "CANCEL" ? "cancelled" : undefined;
        const { item, previous } = await updateFinanceRecurringItem(userId, target.id, {
          ...(d.name ? { name: d.name } : {}),
          ...(d.amount_mode ? { amount_mode: d.amount_mode } : {}),
          ...(d.amount ? { amount: d.amount } : {}),
          ...(d.currency ? { currency: d.currency } : {}),
          ...(d.frequency ? { frequency: d.frequency } : {}),
          ...(d.billing_day ? { billing_day: d.billing_day } : {}),
          ...(d.next_due_date ? { next_due_date: d.next_due_date } : {}),
          ...(mapped.resolvedFinanceAccount ? { account_id: mapped.resolvedFinanceAccount.id } : {}),
          ...(nextStatus ? { status: nextStatus } : {}),
        });
        const amountDesc =
          item.amount_mode === "variable"
            ? item.amount
              ? `Variable (~${formatMoney(item.amount, item.currency)})`
              : "Variable (recordatorio)"
            : formatMoney(item.amount ?? 0, item.currency);
        return {
          ok: true,
          receiptTitle: `${sub === "PAUSE" ? "Recurrente pausado" : sub === "CANCEL" ? "Recurrente cancelado" : "Recurrente actualizado"} · ${item.name}`,
          receiptDetail: `${amountDesc} · ${item.status}`,
          detailLines: [`Próximo vencimiento: ${item.next_due_date}`],
          undoTarget: {
            kind: "FINANCE_RECURRING_RESTORE",
            recurringId: item.id,
            previousPatch: {
              name: previous.name,
              amount_mode: previous.amount_mode,
              amount: previous.amount,
              currency: previous.currency,
              frequency: previous.frequency,
              billing_day: previous.billing_day,
              next_due_date: previous.next_due_date,
              account_id: previous.account_id,
              auto_log: previous.auto_log,
              status: previous.status,
            },
          },
          domainRefresh: "finance",
          domainHref: "/finanzas?tab=suscripciones",
        };
      }

      // CREATE
      const amountMode = d.amount_mode === "variable" ? "variable" : "fixed";
      const created = await createFinanceRecurringItem(
        userId,
        {
          kind: d.kind ?? "subscription",
          amount_mode: amountMode,
          name: d.name!,
          amount: d.amount ?? null,
          currency: d.currency || baseCur,
          category_slug: d.category_slug ?? undefined,
          account_id: mapped.resolvedFinanceAccount?.id ?? null,
          frequency: d.frequency ?? "monthly",
          billing_day: d.billing_day ?? null,
          next_due_date: d.next_due_date ?? null,
          total_installments: d.total_installments ?? null,
          paid_installments: d.paid_installments ?? 0,
          auto_log: amountMode === "variable" ? false : Boolean(d.auto_log),
          notes: d.notes ?? "",
        },
        catalogs.today
      );

      const isVar = created.amount_mode === "variable";
      const isIncomeRec = created.kind === "income";
      const createdAmountLabel = isVar
        ? created.amount
          ? `Variable (est. ~${formatMoney(created.amount, created.currency)})`
          : "Variable · Solo recordatorio"
        : formatMoney(created.amount ?? 0, created.currency);

      return {
        ok: true,
        receiptTitle: isIncomeRec
          ? `Cobro recurrente guardado · ${created.name}`
          : `${isVar ? "Recordatorio recurrente guardado" : "Gasto recurrente guardado"} · ${created.name}`,
        receiptDetail: `${createdAmountLabel} · Próx. ${created.next_due_date}`,
        detailLines: [
          isIncomeRec
            ? "Avisos automáticos activados 1 día antes y el mismo día para cobrarlo."
            : isVar
              ? "Te avisaremos al inicio de semana, 1 día antes y el mismo día para que ingreses el monto real del mes."
              : "Avisos automáticos activados al inicio de semana, 1 día antes y el mismo día del cobro.",
          ...(created.total_installments
            ? [`Plan de ${created.total_installments} cuotas (${created.paid_installments} pagadas).`]
            : []),
        ],
        undoTarget: {
          kind: "FINANCE_RECURRING_CREATED",
          recurringId: created.id,
        },
        domainRefresh: "finance",
        domainHref: isIncomeRec ? "/finanzas?tab=cobrar" : "/finanzas?tab=suscripciones",
      };
    }

    case "FINANCE_INVESTMENT": {
      const d = operation.finance_investment_data!;
      const sub = d.sub_action ?? "CREATE";
      const baseCur = catalogs.finance?.baseCurrency ?? "GTQ";
      const fxRates = catalogs.finance?.fxRates ?? {};

      const fmtWithBase = (amt: number, invCur: string, signed = false) => {
        const primary = formatMoney(amt, invCur, { signed });
        if (invCur.toUpperCase() === baseCur.toUpperCase()) return primary;
        const eq = convertToBaseCurrency(Math.abs(amt), invCur, baseCur, fxRates).amountInBase;
        const signedEq = amt < 0 ? -eq : eq;
        return `${primary} (≈ ${formatMoney(signedEq, baseCur, { signed })})`;
      };

      if (sub === "UPDATE_VALUE") {
        const target = mapped.resolvedFinanceInvestment!;
        const { investment, previous } = await updateFinanceInvestment(userId, target.id, {
          current_value: d.amount!,
          ...(d.quantity !== null && d.quantity !== undefined ? { quantity: d.quantity } : {}),
        });
        return {
          ok: true,
          receiptTitle: `Valoración actualizada · ${investment.name}`,
          receiptDetail: `Nuevo valor: ${fmtWithBase(investment.current_value, investment.currency)}`,
          detailLines: [
            `Antes: ${formatMoney(previous.current_value, previous.currency)} · Capital invertido: ${fmtWithBase(investment.invested_capital, investment.currency)}`,
          ],
          undoTarget: {
            kind: "FINANCE_INVESTMENT_RESTORE",
            investmentId: investment.id,
            previousPatch: {
              current_value: previous.current_value,
              quantity: previous.quantity,
              last_valued_at: previous.last_valued_at,
            },
          },
          domainRefresh: "finance",
          domainHref: "/finanzas?tab=inversiones",
        };
      }

      if (
        sub === "CONTRIBUTE" ||
        sub === "WITHDRAW" ||
        sub === "RECORD_YIELD" ||
        sub === "RECORD_LOSS" ||
        sub === "RECORD_EXPENSE"
      ) {
        const target = mapped.resolvedFinanceInvestment ?? null;
        const txType: FinanceTxType =
          sub === "CONTRIBUTE"
            ? "investment_buy"
            : sub === "WITHDRAW"
              ? "investment_sell"
              : sub === "RECORD_LOSS"
                ? "investment_loss"
                : sub === "RECORD_EXPENSE"
                  ? "investment_expense"
                  : "investment_yield";
        const cur =
          d.currency ||
          target?.currency ||
          (isProductiveAssetType(d.asset_type) ? baseCur : "USD");
        const txRes = await createFinanceTransaction(userId, {
          tx_type: txType,
          amount: d.amount!,
          currency: cur,
          tx_date: operation.date || catalogs.today,
          account_id:
            sub === "RECORD_LOSS" ? null : (mapped.resolvedFinanceAccount?.id ?? null),
          investment_id: target?.id ?? null,
          category_slug:
            sub === "CONTRIBUTE"
              ? "aporte_inversion"
              : sub === "WITHDRAW"
                ? "retiro_inversion"
                : sub === "RECORD_LOSS"
                  ? "perdida_inversion"
                  : sub === "RECORD_EXPENSE"
                    ? "gasto_inversion"
                    : d.is_dividend
                      ? "dividendos_intereses"
                      : "ganancia_inversion",
          merchant: target?.name ?? d.name ?? "Inversión",
          description:
            d.notes ??
            `${FINANCE_TX_TYPE_LABELS[txType]} · ${target?.name ?? d.name ?? ""}`.trim(),
          source: "AGENT",
        });

        const detailLines: string[] = [];
        if (target) {
          const refreshedInv = await getFinanceInvestmentById(userId, target.id);
          if (refreshedInv) {
            const cashflowNet =
              refreshedInv.realized_gains +
              refreshedInv.dividends_received -
              refreshedInv.operating_expenses;
            const netRet =
              refreshedInv.current_value -
              refreshedInv.invested_capital +
              cashflowNet;
            if (isProductiveAssetType(refreshedInv.asset_type)) {
              const paybackPct =
                refreshedInv.invested_capital > 0
                  ? Math.round((cashflowNet / refreshedInv.invested_capital) * 1000) / 10
                  : null;
              detailLines.push(
                `Utilidad neta: ${fmtWithBase(cashflowNet, refreshedInv.currency, true)} (Ingresos ${formatMoney(refreshedInv.realized_gains + refreshedInv.dividends_received, refreshedInv.currency)} − Gastos ${formatMoney(refreshedInv.operating_expenses, refreshedInv.currency)})${paybackPct !== null ? ` · Recuperado ${paybackPct}%` : ""}`
              );
            } else {
              detailLines.push(
                `Valor ahora: ${fmtWithBase(refreshedInv.current_value, refreshedInv.currency)} · Retorno: ${fmtWithBase(netRet, refreshedInv.currency, true)}`
              );
            }
          }
        }
        if (mapped.resolvedFinanceAccount && sub !== "RECORD_LOSS") {
          const refreshedAcc = await getFinanceAccountById(
            userId,
            mapped.resolvedFinanceAccount.id
          );
          if (refreshedAcc) {
            detailLines.push(
              `${formatAccountDisplayName(refreshedAcc)}: saldo ahora ${formatMoney(refreshedAcc.current_balance, refreshedAcc.currency)}`
            );
          }
        }
        if (detailLines.length === 0) {
          detailLines.push(
            `Registrado el ${txRes.transaction.tx_date} · Portafolio actualizado.`
          );
        }

        const isNegativeVisual = sub === "RECORD_LOSS" || sub === "RECORD_EXPENSE";
        const signedAmount = isNegativeVisual
          ? -txRes.transaction.amount
          : txRes.transaction.amount;
        return {
          ok: true,
          receiptTitle: `${FINANCE_TX_TYPE_LABELS[txType]} · ${fmtWithBase(signedAmount, txRes.transaction.currency, sub === "RECORD_YIELD" || isNegativeVisual)}`,
          receiptDetail: target?.name ?? d.name ?? "Portafolio de inversiones",
          detailLines,
          undoTarget: {
            kind: "FINANCE_TX_CREATED",
            txId: txRes.transaction.id,
          },
          domainRefresh: "finance",
          domainHref: "/finanzas?tab=inversiones",
        };
      }

      // CREATE investment holding (if initial amount > 0, record investment_buy tx so cashflow & funding account stay reconciled)
      const invName = d.name?.trim() || d.ticker?.trim() || "Portafolio de Inversiones";
      const assetType = d.asset_type ?? "other";
      const invCur = d.currency || (isProductiveAssetType(assetType) ? baseCur : "USD");
      const initialAmt = d.amount && d.amount > 0 ? d.amount : 0;
      const created = await createFinanceInvestment(userId, {
        name: invName,
        ticker: d.ticker ?? "",
        asset_type: assetType,
        platform: d.platform ?? "",
        currency: invCur,
        account_id: mapped.resolvedFinanceAccount?.id ?? null,
        quantity: d.quantity ?? 0,
        avg_cost_unit: d.unit_price ?? 0,
        invested_capital: 0,
        current_value: 0,
        notes: d.notes ?? "",
      });

      const detailLines: string[] = [];
      let finalValue = created.current_value;
      let createdTxId: string | null = null;
      if (initialAmt > 0) {
        const buyTx = await createFinanceTransaction(userId, {
          tx_type: "investment_buy",
          amount: initialAmt,
          currency: invCur,
          tx_date: operation.date || catalogs.today,
          account_id: mapped.resolvedFinanceAccount?.id ?? null,
          investment_id: created.id,
          category_slug: "aporte_inversion",
          merchant: created.name,
          description: `Capital inicial en ${created.name}`,
          source: "AGENT",
        });
        createdTxId = buyTx.transaction.id;
        finalValue = initialAmt;
        if (mapped.resolvedFinanceAccount) {
          const refreshedAcc = await getFinanceAccountById(
            userId,
            mapped.resolvedFinanceAccount.id
          );
          if (refreshedAcc) {
            detailLines.push(
              `${formatAccountDisplayName(refreshedAcc)}: saldo ahora ${formatMoney(refreshedAcc.current_balance, refreshedAcc.currency)}`
            );
          }
        }
      }
      detailLines.push(
        `Capital invertido: ${fmtWithBase(finalValue, created.currency)}${created.platform ? ` · ${created.platform}` : ""}`
      );

      return {
        ok: true,
        receiptTitle: `${isProductiveAssetType(assetType) ? "Activo productivo agregado" : "Inversión agregada"} · ${created.name}`,
        receiptDetail: fmtWithBase(finalValue, created.currency),
        detailLines,
        undoTarget: {
          kind: "FINANCE_INVESTMENT_CREATED",
          investmentId: created.id,
          createdTxId,
        },
        domainRefresh: "finance",
        domainHref: "/finanzas?tab=inversiones",
      };
    }

    case "FINANCE_DEBT": {
      const d = operation.finance_debt_data!;
      const sub = d.sub_action ?? "CREATE";
      const baseCur = catalogs.finance?.baseCurrency ?? "GTQ";

      if (sub === "DELETE") {
        const target = mapped.resolvedFinanceDebt!;
        const deleted = await deleteFinanceDebt(userId, target.id);
        return {
          ok: true,
          receiptTitle: `Deuda eliminada · ${target.creditor}`,
          receiptDetail: `${target.title} (${formatMoney(target.remainingBalance, target.currency)})`,
          detailLines: ["Registro eliminado de Deudas generales."],
          undoTarget: {
            kind: "FINANCE_DEBT_RESTORE",
            debtId: target.id,
            previousPatch: deleted
              ? {
                  creditor: deleted.creditor,
                  title: deleted.title,
                  category: deleted.category,
                  currency: deleted.currency,
                  original_amount: deleted.original_amount,
                  remaining_balance: deleted.remaining_balance,
                  due_date: deleted.due_date,
                  status: deleted.status,
                  notes: deleted.notes,
                }
              : {},
          },
          domainRefresh: "finance",
          domainHref: "/finanzas?tab=deudas",
        };
      }

      if (sub === "PAY" || sub === "MARK_PAID") {
        const target = mapped.resolvedFinanceDebt!;
        const res = await recordFinanceDebtPayment(userId, target.id, {
          amount: sub === "MARK_PAID" ? undefined : d.amount ?? undefined,
          currency: d.currency || target.currency,
          tx_date: operation.date || catalogs.today,
          from_account_id: mapped.resolvedFinanceAccount?.id ?? null,
          notes: d.notes ?? undefined,
          source: "AGENT",
        });

        const detailLines: string[] = [
          res.debt.status === "paid"
            ? "¡Deuda liquidada al 100%!"
            : `Saldo restante: ${formatMoney(res.debt.remaining_balance, res.debt.currency)}`,
          "Registrado como abono a deuda (sin duplicar gastos operativos del mes).",
        ];
        if (mapped.resolvedFinanceAccount) {
          const updatedAcc = await getFinanceAccountById(
            userId,
            mapped.resolvedFinanceAccount.id
          );
          if (updatedAcc) {
            detailLines.push(
              `${formatAccountDisplayName(updatedAcc)}: saldo ${formatMoney(updatedAcc.current_balance, updatedAcc.currency)}`
            );
          }
        }

        return {
          ok: true,
          receiptTitle:
            res.debt.status === "paid"
              ? `Deuda liquidada · ${res.debt.creditor}`
              : `Abono registrado · ${res.debt.creditor}`,
          receiptDetail: `${formatMoney(res.transaction.amount, res.transaction.currency)} · ${res.debt.title}`,
          detailLines,
          undoTarget: {
            kind: "FINANCE_DEBT_RESTORE",
            debtId: res.debt.id,
            previousPatch: {
              remaining_balance: res.previous.remaining_balance,
              status: res.previous.status,
              paid_at: res.previous.paid_at,
            },
            createdTxId: res.transaction.id,
          },
          domainRefresh: "finance",
          domainHref: "/finanzas?tab=deudas",
        };
      }

      if (sub === "UPDATE") {
        const target = mapped.resolvedFinanceDebt!;
        const { debt, previous } = await updateFinanceDebt(userId, target.id, {
          ...(d.creditor ? { creditor: d.creditor } : {}),
          ...(d.title ? { title: d.title } : {}),
          ...(d.category ? { category: d.category } : {}),
          ...(d.currency ? { currency: d.currency } : {}),
          ...(d.amount !== null && d.amount !== undefined
            ? { remaining_balance: d.amount }
            : {}),
          ...(d.due_date ? { due_date: d.due_date } : {}),
          ...(d.notes ? { notes: d.notes } : {}),
        });

        return {
          ok: true,
          receiptTitle: `Deuda actualizada · ${debt.creditor}`,
          receiptDetail: `Saldo pendiente: ${formatMoney(debt.remaining_balance, debt.currency)}`,
          detailLines: [
            ...(debt.due_date ? [`Fecha límite: ${debt.due_date}`] : []),
          ],
          undoTarget: {
            kind: "FINANCE_DEBT_RESTORE",
            debtId: debt.id,
            previousPatch: {
              creditor: previous.creditor,
              title: previous.title,
              category: previous.category,
              currency: previous.currency,
              original_amount: previous.original_amount,
              remaining_balance: previous.remaining_balance,
              due_date: previous.due_date,
              status: previous.status,
              notes: previous.notes,
            },
          },
          domainRefresh: "finance",
          domainHref: "/finanzas?tab=deudas",
        };
      }

      // CREATE general debt
      const created = await createFinanceDebt(userId, {
        creditor: d.creditor!.trim(),
        title: d.title ?? `Deuda con ${d.creditor!.trim()}`,
        category: d.category ?? "person",
        currency: d.currency || baseCur,
        original_amount: d.amount!,
        remaining_balance: d.amount!,
        due_date: d.due_date ?? null,
        notes: d.notes ?? "",
      });

      return {
        ok: true,
        receiptTitle: `Deuda registrada · ${created.creditor}`,
        receiptDetail: `${formatMoney(created.remaining_balance, created.currency)} · ${created.title}`,
        detailLines: [
          ...(created.due_date
            ? [`Fecha límite: ${created.due_date} (avisos automáticos activados).`]
            : ["Puedes abonar en cualquier momento diciendo «Le aboné Q... a " + created.creditor + "»."]),
        ],
        undoTarget: {
          kind: "FINANCE_DEBT_CREATED",
          debtId: created.id,
        },
        domainRefresh: "finance",
        domainHref: "/finanzas?tab=deudas",
      };
    }

    case "FINANCE_RECEIVABLE": {
      const d = operation.finance_receivable_data!;
      const sub = d.sub_action ?? "CREATE";
      const baseCur = catalogs.finance?.baseCurrency ?? "GTQ";

      if (sub === "DELETE") {
        const target = mapped.resolvedFinanceReceivable!;
        const deleted = await deleteFinanceReceivable(userId, target.id);
        return {
          ok: true,
          receiptTitle: `Por cobrar eliminada · ${target.clientName}`,
          receiptDetail: `${target.projectTitle} (${formatMoney(target.remainingAmount, target.currency)})`,
          detailLines: ["Registro eliminado de Cuentas por cobrar."],
          undoTarget: {
            kind: "FINANCE_RECEIVABLE_RESTORE",
            receivableId: target.id,
            previousPatch: {
              client_name: deleted.client_name,
              project_title: deleted.project_title,
              category: deleted.category,
              currency: deleted.currency,
              original_amount: deleted.original_amount,
              received_amount: deleted.received_amount,
              remaining_amount: deleted.remaining_amount,
              expected_date: deleted.expected_date,
              status: deleted.status,
              notes: deleted.notes,
              collected_at: deleted.collected_at,
            },
          },
          domainRefresh: "finance",
          domainHref: "/finanzas?tab=cobrar",
        };
      }

      if (sub === "COLLECT") {
        const target = mapped.resolvedFinanceReceivable!;
        const res = await recordFinanceReceivableCollection(userId, target.id, {
          amount: d.amount && d.amount > 0 ? d.amount : undefined,
          currency: d.currency || target.currency,
          tx_date: operation.date || catalogs.today,
          to_account_id: mapped.resolvedFinanceAccount?.id ?? null,
          notes: d.notes ?? undefined,
          is_invoiced: d.is_invoiced ?? undefined,
          invoice_source: d.invoice_source ?? undefined,
          source: "AGENT",
        });

        const detailLines: string[] = [
          res.receivable.status === "collected"
            ? "¡Cobro liquidado al 100%!"
            : `Saldo restante por cobrar: ${formatMoney(res.receivable.remaining_amount, res.receivable.currency)}`,
        ];
        if (mapped.resolvedFinanceAccount) {
          const updatedAcc = await getFinanceAccountById(
            userId,
            mapped.resolvedFinanceAccount.id
          );
          if (updatedAcc) {
            detailLines.push(
              `${formatAccountDisplayName(updatedAcc)}: saldo ${formatMoney(updatedAcc.current_balance, updatedAcc.currency)}`
            );
          }
        }

        const autopilotPrompt =
          res.transaction.amount_in_base >= INCOME_AUTOPILOT_MIN_THRESHOLD_BASE
            ? {
                amountInBase: res.transaction.amount_in_base,
                accountId: mapped.resolvedFinanceAccount?.id ?? null,
                label: `Cobro ${res.receivable.client_name}`,
              }
            : undefined;

        return {
          ok: true,
          receiptTitle:
            res.receivable.status === "collected"
              ? `Cobro completado · ${res.receivable.client_name}`
              : `Abono cobrado · ${res.receivable.client_name}`,
          receiptDetail: `${formatMoney(res.transaction.amount, res.transaction.currency)} · ${res.receivable.project_title}`,
          detailLines,
          undoTarget: {
            kind: "FINANCE_RECEIVABLE_RESTORE",
            receivableId: res.receivable.id,
            previousPatch: {
              received_amount: res.previous.received_amount,
              remaining_amount: res.previous.remaining_amount,
              status: res.previous.status,
              collected_at: res.previous.collected_at,
            },
            createdTxId: res.transaction.id,
          },
          domainRefresh: "finance",
          domainHref: "/finanzas?tab=cobrar",
          ...(autopilotPrompt ? { autopilotPrompt } : {}),
        };
      }

      if (sub === "UPDATE") {
        const target = mapped.resolvedFinanceReceivable!;
        const { receivable, previous } = await updateFinanceReceivable(userId, target.id, {
          ...(d.client_name ? { client_name: d.client_name } : {}),
          ...(d.project_title ? { project_title: d.project_title } : {}),
          ...(d.currency ? { currency: d.currency } : {}),
          ...(d.amount !== null && d.amount !== undefined
            ? { remaining_amount: d.amount }
            : {}),
          ...(d.expected_date ? { expected_date: d.expected_date } : {}),
          ...(d.notes ? { notes: d.notes } : {}),
        });

        return {
          ok: true,
          receiptTitle: `Por cobrar actualizada · ${receivable.client_name}`,
          receiptDetail: `Pendiente: ${formatMoney(receivable.remaining_amount, receivable.currency)}`,
          detailLines: [
            ...(receivable.expected_date
              ? [`Fecha esperada: ${receivable.expected_date}`]
              : []),
          ],
          undoTarget: {
            kind: "FINANCE_RECEIVABLE_RESTORE",
            receivableId: receivable.id,
            previousPatch: {
              client_name: previous.client_name,
              project_title: previous.project_title,
              category: previous.category,
              currency: previous.currency,
              original_amount: previous.original_amount,
              received_amount: previous.received_amount,
              remaining_amount: previous.remaining_amount,
              expected_date: previous.expected_date,
              status: previous.status,
              notes: previous.notes,
              collected_at: previous.collected_at,
            },
          },
          domainRefresh: "finance",
          domainHref: "/finanzas?tab=cobrar",
        };
      }

      // CREATE receivable
      const cleanClient = d.client_name!.trim();
      const cleanTitle = d.project_title?.trim() || `Cobro ${cleanClient}`;
      const cleanNotes = d.notes ?? "";
      const created = await createFinanceReceivable(userId, {
        client_name: cleanClient,
        project_title: cleanTitle,
        category: inferReceivableCategory(cleanClient, cleanTitle, cleanNotes),
        currency: d.currency || baseCur,
        original_amount: d.amount!,
        expected_date: d.expected_date ?? null,
        notes: cleanNotes,
      });

      return {
        ok: true,
        receiptTitle: `Por cobrar registrada · ${created.client_name}`,
        receiptDetail: `${formatMoney(created.remaining_amount, created.currency)} · ${created.project_title}`,
        detailLines: [
          ...(created.expected_date
            ? [`Fecha esperada: ${created.expected_date} (avisos automáticos 2d antes, ese día y +3d si se atrasa).`]
            : ["Cuando te paguen, dime «" + created.client_name + " ya me pagó a ...» para sumarlo a tu cuenta y abrir tu plan de reparto."]),
        ],
        undoTarget: {
          kind: "FINANCE_RECEIVABLE_CREATED",
          receivableId: created.id,
        },
        domainRefresh: "finance",
        domainHref: "/finanzas?tab=cobrar",
      };
    }
  }
}

/**
 * Compensating 1-click Undo executor strictly scoped to `userId`.
 */
export async function undoBosqueOperation(params: {
  userId: string;
  undoTarget: ReceiptUndoTarget;
}): Promise<{ ok: true; domainRefresh: "trading" | "activities" | "calendar" | "finance" | "responsibilities" }> {
  const { userId, undoTarget } = params;
  const admin = createAdminClient();

  switch (undoTarget.kind) {
    case "TRADE_CHECKIN": {
      await admin
        .from("options_trade_checkins")
        .delete()
        .eq("id", undoTarget.checkinId)
        .eq("user_id", userId);
      await admin
        .from("options_trades")
        .update({
          last_checkin_at: undoTarget.prevLastCheckinAt,
          last_checked_option_price: undoTarget.prevLastCheckedPrice,
        })
        .eq("id", undoTarget.tradeId)
        .eq("user_id", userId);
      return { ok: true, domainRefresh: "trading" };
    }

    case "TRADE_REMINDER": {
      await deleteUserAlert({ userId, alertId: undoTarget.alertId });
      return { ok: true, domainRefresh: "trading" };
    }

    case "TRADE_REMINDER_RESTORE": {
      await admin
        .from("options_alerts")
        .update({
          status: undoTarget.previousStatus,
          scheduled_for: undoTarget.previousScheduledFor,
          ...(undoTarget.previousTitle ? { title: undoTarget.previousTitle } : {}),
        })
        .eq("id", undoTarget.alertId)
        .eq("user_id", userId);
      return { ok: true, domainRefresh: "trading" };
    }

    case "TRADE_CREATED": {
      // Deleting the trade cascades all its scheduled options_alerts; then clean up synthetic analysis
      await admin
        .from("options_trades")
        .delete()
        .eq("id", undoTarget.tradeId)
        .eq("user_id", userId);
      await admin
        .from("options_chain_analyses")
        .delete()
        .eq("id", undoTarget.analysisId)
        .eq("user_id", userId);
      return { ok: true, domainRefresh: "trading" };
    }

    case "TRADE_SNAPSHOT": {
      const safeTradePatch = sanitizeUndoPatch(
        "options_trades",
        undoTarget.previousTradePatch
      );
      if (Object.keys(safeTradePatch).length > 0) {
        await admin
          .from("options_trades")
          .update(safeTradePatch)
          .eq("id", undoTarget.tradeId)
          .eq("user_id", userId);
      }
      if (undoTarget.createdAlertIds.length > 0) {
        await admin
          .from("options_alerts")
          .delete()
          .in("id", undoTarget.createdAlertIds)
          .eq("user_id", userId);
      }
      if (undoTarget.cancelledAlertIds.length > 0) {
        await admin
          .from("options_alerts")
          .update({ status: "PENDING", acknowledged_at: null })
          .in("id", undoTarget.cancelledAlertIds)
          .eq("user_id", userId);
      }
      if (undoTarget.previousCoolOffUntil !== undefined) {
        await admin
          .from("options_risk_config")
          .update({
            cool_off_until: undoTarget.previousCoolOffUntil,
            cool_off_reason: undoTarget.previousCoolOffReason ?? "",
          })
          .eq("user_id", userId);
      }
      return { ok: true, domainRefresh: "trading" };
    }

    case "ROUTINE_STATUS": {
      if (undoTarget.existed && undoTarget.previousRow) {
        await admin
          .from("daily_routines")
          .update({
            status: undoTarget.previousRow.status,
            notes: undoTarget.previousRow.notes,
          })
          .eq("user_id", userId)
          .eq("date", undoTarget.date)
          .eq("item_key", undoTarget.itemKey);
      } else {
        await admin
          .from("daily_routines")
          .delete()
          .eq("user_id", userId)
          .eq("date", undoTarget.date)
          .eq("item_key", undoTarget.itemKey);
      }
      return { ok: true, domainRefresh: "activities" };
    }

    case "CUSTOM_HABIT": {
      await admin
        .from("routine_items")
        .delete()
        .eq("id", undoTarget.routineItemId)
        .eq("user_id", userId);
      return { ok: true, domainRefresh: "activities" };
    }

    case "EXERCISE_LOG": {
      await admin
        .from("exercise_logs")
        .delete()
        .eq("id", undoTarget.recordId)
        .eq("user_id", userId);
      return { ok: true, domainRefresh: "activities" };
    }

    case "BODY_METRIC": {
      await admin
        .from("body_metrics")
        .delete()
        .eq("id", undoTarget.recordId)
        .eq("user_id", userId);
      return { ok: true, domainRefresh: "activities" };
    }

    case "RACE_GOAL": {
      await admin
        .from("fitness_race_goals")
        .delete()
        .eq("id", undoTarget.recordId)
        .eq("user_id", userId);
      if (undoTarget.calendarEventId) {
        await deleteCalendarEvent({
          userId,
          eventId: undoTarget.calendarEventId,
        }).catch(() => {});
      }
      return { ok: true, domainRefresh: "activities" };
    }

    case "SOFTWARE_SESSION": {
      await admin
        .from("software_sessions")
        .delete()
        .eq("id", undoTarget.recordId)
        .eq("user_id", userId);
      return { ok: true, domainRefresh: "activities" };
    }

    case "SOFTWARE_WEEKLY": {
      if (undoTarget.existed && undoTarget.previousRow) {
        await admin
          .from("software_weekly")
          .update({
            deliverable_text: undoTarget.previousRow.deliverable_text,
            done: undoTarget.previousRow.done,
          })
          .eq("user_id", userId)
          .eq("week_start", undoTarget.weekStart);
      } else {
        await admin
          .from("software_weekly")
          .delete()
          .eq("user_id", userId)
          .eq("week_start", undoTarget.weekStart);
      }
      return { ok: true, domainRefresh: "activities" };
    }

    case "JOURNAL_ENTRY": {
      if (undoTarget.existed && undoTarget.previousRow) {
        await admin
          .from("journal_entries")
          .update(undoTarget.previousRow)
          .eq("user_id", userId)
          .eq("date", undoTarget.date);
      } else {
        await admin
          .from("journal_entries")
          .delete()
          .eq("user_id", userId)
          .eq("date", undoTarget.date);
      }
      return { ok: true, domainRefresh: "activities" };
    }

    case "PANIC_EPISODE": {
      await admin
        .from("panic_episodes")
        .delete()
        .eq("id", undoTarget.recordId)
        .eq("user_id", userId);
      return { ok: true, domainRefresh: "activities" };
    }

    case "BOOK_NOTE": {
      await admin
        .from("book_notes")
        .delete()
        .eq("id", undoTarget.recordId)
        .eq("user_id", userId);
      return { ok: true, domainRefresh: "activities" };
    }

    case "READING_LOG": {
      await admin
        .from("reading_logs")
        .delete()
        .eq("id", undoTarget.recordId)
        .eq("user_id", userId);
      return { ok: true, domainRefresh: "activities" };
    }

    case "CALENDAR_EVENT_CREATED": {
      await deleteCalendarEvent({ userId, eventId: undoTarget.eventId });
      return { ok: true, domainRefresh: "calendar" };
    }

    case "CALENDAR_SERIES_CREATED": {
      if (undoTarget.eventIds.length > 0) {
        await admin
          .from("calendar_events")
          .delete()
          .in("id", undoTarget.eventIds)
          .eq("user_id", userId);
      }
      return { ok: true, domainRefresh: "calendar" };
    }

    case "CALENDAR_EVENT_RESTORE": {
      const safeCalendarPatch = sanitizeUndoPatch(
        "calendar_events",
        undoTarget.previousPatch
      );
      if (Object.keys(safeCalendarPatch).length > 0) {
        await admin
          .from("calendar_events")
          .update(safeCalendarPatch)
          .eq("id", undoTarget.eventId)
          .eq("user_id", userId);
      }
      return { ok: true, domainRefresh: "calendar" };
    }

    case "BOOK_CREATED": {
      if (undoTarget.noteId) {
        await admin.from("book_notes").delete().eq("id", undoTarget.noteId).eq("user_id", userId);
      }
      await admin.from("books").delete().eq("id", undoTarget.bookId).eq("user_id", userId);
      return { ok: true, domainRefresh: "activities" };
    }

    case "SERMON_IDEA": {
      await admin.from("sermon_ideas").delete().eq("id", undoTarget.recordId).eq("user_id", userId);
      return { ok: true, domainRefresh: "activities" };
    }

    case "SCRIPTURE_LOG": {
      if (undoTarget.existed && undoTarget.previousRow) {
        await admin
          .from("scripture_logs")
          .update(undoTarget.previousRow)
          .eq("user_id", userId)
          .eq("date", undoTarget.date);
      } else {
        await admin
          .from("scripture_logs")
          .delete()
          .eq("user_id", userId)
          .eq("date", undoTarget.date);
      }
      return { ok: true, domainRefresh: "activities" };
    }

    case "TRUTH_SESSION": {
      await admin.from("truth_sessions").delete().eq("id", undoTarget.recordId).eq("user_id", userId);
      return { ok: true, domainRefresh: "activities" };
    }

    case "CUSTOM_TRUTH": {
      await admin.from("truths").delete().eq("id", undoTarget.recordId).eq("user_id", userId);
      return { ok: true, domainRefresh: "activities" };
    }

    case "PARTNER_INTERACTION": {
      await admin
        .from("routine_interactions")
        .delete()
        .eq("id", undoTarget.interactionId)
        .eq("author_id", userId);
      return { ok: true, domainRefresh: "activities" };
    }

    case "PUSH_PREFS_RESTORE": {
      if (undoTarget.existed && undoTarget.previousRow) {
        await admin
          .from("push_preferences")
          .update(undoTarget.previousRow)
          .eq("user_id", userId);
      } else {
        await admin.from("push_preferences").delete().eq("user_id", userId);
      }
      return { ok: true, domainRefresh: "activities" };
    }

    case "MEMORY_FACT_RESTORE": {
      if (undoTarget.existed && undoTarget.previousRow) {
        await admin.from("agent_memory_facts").upsert(
          {
            user_id: userId,
            fact_key: undoTarget.factKey,
            category: undoTarget.previousRow.category,
            content: undoTarget.previousRow.content,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id,fact_key" }
        );
      } else {
        await admin
          .from("agent_memory_facts")
          .delete()
          .eq("id", undoTarget.factId)
          .eq("user_id", userId);
      }
      return { ok: true, domainRefresh: "activities" };
    }

    case "FINANCE_TX_CREATED": {
      await deleteFinanceTransaction(userId, undoTarget.txId);
      return { ok: true, domainRefresh: "finance" };
    }

    case "FINANCE_TX_RESTORE": {
      if (undoTarget.existed && undoTarget.previousTx) {
        const prev = undoTarget.previousTx;
        await updateFinanceTransaction(userId, undoTarget.txId, {
          tx_type: prev.tx_type as FinanceTxType,
          amount: Number(prev.amount),
          currency: String(prev.currency ?? "GTQ"),
          tx_date: String(prev.tx_date),
          account_id: (prev.account_id as string | null) ?? null,
          counterparty_account_id: (prev.counterparty_account_id as string | null) ?? null,
          investment_id: (prev.investment_id as string | null) ?? null,
          category_slug: String(prev.category_slug ?? "otros_gastos"),
          merchant: String(prev.merchant ?? ""),
          description: String(prev.description ?? ""),
        });
      } else if (undoTarget.previousTx) {
        const prev = undoTarget.previousTx;
        await createFinanceTransaction(userId, {
          tx_type: prev.tx_type as FinanceTxType,
          amount: Number(prev.amount),
          currency: String(prev.currency ?? "GTQ"),
          tx_date: String(prev.tx_date),
          account_id: (prev.account_id as string | null) ?? null,
          counterparty_account_id: (prev.counterparty_account_id as string | null) ?? null,
          investment_id: (prev.investment_id as string | null) ?? null,
          category_slug: String(prev.category_slug ?? "otros_gastos"),
          merchant: String(prev.merchant ?? ""),
          description: String(prev.description ?? ""),
          source: "AGENT",
        });
      }
      return { ok: true, domainRefresh: "finance" };
    }

    case "FINANCE_ACCOUNT_CREATED": {
      await deleteFinanceAccount(userId, undoTarget.accountId);
      return { ok: true, domainRefresh: "finance" };
    }

    case "FINANCE_ACCOUNT_RESTORE": {
      const txIdsToDelete = [
        ...(undoTarget.createdTxIds ?? []),
        ...(undoTarget.createdTxId ? [undoTarget.createdTxId] : []),
      ];
      for (const txId of [...new Set(txIdsToDelete)]) {
        await deleteFinanceTransaction(userId, txId);
      }
      const safeAccountPatch = sanitizeUndoPatch(
        "finance_accounts",
        undoTarget.previousPatch
      );
      if (Object.keys(safeAccountPatch).length > 0) {
        await admin
          .from("finance_accounts")
          .update(safeAccountPatch)
          .eq("id", undoTarget.accountId)
          .eq("user_id", userId);
      }
      return { ok: true, domainRefresh: "finance" };
    }

    case "FINANCE_RECURRING_CREATED": {
      await deleteFinanceRecurringItem(userId, undoTarget.recurringId);
      return { ok: true, domainRefresh: "finance" };
    }

    case "FINANCE_RECURRING_RESTORE": {
      if (undoTarget.createdTxId) {
        await deleteFinanceTransaction(userId, undoTarget.createdTxId);
      }
      const safeRecurringPatch = sanitizeUndoPatch(
        "finance_recurring_items",
        undoTarget.previousPatch
      );
      if (Object.keys(safeRecurringPatch).length > 0) {
        await admin
          .from("finance_recurring_items")
          .update(safeRecurringPatch)
          .eq("id", undoTarget.recurringId)
          .eq("user_id", userId);
      }
      return { ok: true, domainRefresh: "finance" };
    }

    case "FINANCE_INVESTMENT_CREATED": {
      if (undoTarget.createdTxId) {
        await deleteFinanceTransaction(userId, undoTarget.createdTxId);
      }
      await deleteFinanceInvestment(userId, undoTarget.investmentId);
      return { ok: true, domainRefresh: "finance" };
    }

    case "FINANCE_INVESTMENT_RESTORE": {
      if (undoTarget.createdTxId) {
        await deleteFinanceTransaction(userId, undoTarget.createdTxId);
      }
      const safeInvestmentPatch = sanitizeUndoPatch(
        "finance_investments",
        undoTarget.previousPatch
      );
      if (Object.keys(safeInvestmentPatch).length > 0) {
        await admin
          .from("finance_investments")
          .update(safeInvestmentPatch)
          .eq("id", undoTarget.investmentId)
          .eq("user_id", userId);
      }
      return { ok: true, domainRefresh: "finance" };
    }

    case "FINANCE_DEBT_CREATED": {
      await deleteFinanceDebt(userId, undoTarget.debtId);
      return { ok: true, domainRefresh: "finance" };
    }

    case "FINANCE_DEBT_RESTORE": {
      if (undoTarget.createdTxId) {
        await deleteFinanceTransaction(userId, undoTarget.createdTxId);
      }
      const safeDebtPatch = sanitizeUndoPatch(
        "finance_debts",
        undoTarget.previousPatch
      );
      if (Object.keys(safeDebtPatch).length > 0) {
        const { data: existingDebt } = await admin
          .from("finance_debts")
          .select("id")
          .eq("id", undoTarget.debtId)
          .eq("user_id", userId)
          .maybeSingle();
        if (existingDebt) {
          await admin
            .from("finance_debts")
            .update(safeDebtPatch)
            .eq("id", undoTarget.debtId)
            .eq("user_id", userId);
        } else {
          await admin.from("finance_debts").insert({
            ...safeDebtPatch,
            id: undoTarget.debtId,
            user_id: userId,
          });
        }
      }
      return { ok: true, domainRefresh: "finance" };
    }

    case "FINANCE_RECEIVABLE_CREATED": {
      await deleteFinanceReceivable(userId, undoTarget.receivableId);
      return { ok: true, domainRefresh: "finance" };
    }

    case "FINANCE_RECEIVABLE_RESTORE": {
      if (undoTarget.createdTxId) {
        await deleteFinanceTransaction(userId, undoTarget.createdTxId);
      }
      const safeReceivablePatch = sanitizeUndoPatch(
        "finance_receivables",
        undoTarget.previousPatch
      );
      if (Object.keys(safeReceivablePatch).length > 0) {
        const { data: existingRec } = await admin
          .from("finance_receivables")
          .select("id")
          .eq("id", undoTarget.receivableId)
          .eq("user_id", userId)
          .maybeSingle();
        if (existingRec) {
          await admin
            .from("finance_receivables")
            .update(safeReceivablePatch)
            .eq("id", undoTarget.receivableId)
            .eq("user_id", userId);
        } else {
          await admin.from("finance_receivables").insert({
            ...safeReceivablePatch,
            id: undoTarget.receivableId,
            user_id: userId,
          });
        }
      }
      return { ok: true, domainRefresh: "finance" };
    }

    case "RESPONSIBILITY_CREATED": {
      await deleteResponsibility({ userId, id: undoTarget.recordId });
      return { ok: true, domainRefresh: "responsibilities" };
    }

    case "RESPONSIBILITY_RESTORE": {
      const safeRespPatch = sanitizeUndoPatch(
        "journal_responsibilities",
        undoTarget.previousPatch
      );
      if (Object.keys(safeRespPatch).length > 0) {
        const { data: existingResp } = await admin
          .from("journal_responsibilities")
          .select("id")
          .eq("id", undoTarget.recordId)
          .eq("user_id", userId)
          .maybeSingle();
        if (existingResp) {
          await admin
            .from("journal_responsibilities")
            .update(safeRespPatch)
            .eq("id", undoTarget.recordId)
            .eq("user_id", userId);
        } else {
          await admin.from("journal_responsibilities").insert({
            ...safeRespPatch,
            id: undoTarget.recordId,
            user_id: userId,
          });
        }
      }
      return { ok: true, domainRefresh: "responsibilities" };
    }
  }
}
