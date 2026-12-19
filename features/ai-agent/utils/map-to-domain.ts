import type {
  AgentContextCatalogs,
  BosqueOperation,
  HydratedRoutineItem,
  HydratedTradeItem,
} from "../types/bosque-operations";
import { normalizeVoiceText } from "./local-fast-path";

export interface MappedBosqueDraft {
  operation: BosqueOperation;
  title: string;
  subtitle: string;
  badgeLabel: string;
  resolvedTrade: HydratedTradeItem | null;
  resolvedRoutineItem: HydratedRoutineItem | null;
  ambiguousCandidates: string[];
  detailRows: Array<{ label: string; value: string }>;
  isReadyToConfirm: boolean;
  missingFields: string[];
  warnings: string[];
  followUpQuestion: string | null;
  manualHref: string;
}

function resolveTradeReference(
  rawRef: string | null | undefined,
  trades: HydratedTradeItem[],
  allowedStatuses: Array<HydratedTradeItem["status"]>
): {
  trade: HydratedTradeItem | null;
  ambiguous: HydratedTradeItem[];
} {
  const pool = trades.filter((t) => allowedStatuses.includes(t.status));
  if (pool.length === 0) return { trade: null, ambiguous: [] };

  const ref = (rawRef ?? "").trim();
  if (!ref) {
    if (pool.length === 1) return { trade: pool[0]!, ambiguous: [] };
    return { trade: null, ambiguous: pool };
  }

  const refLower = ref.toLowerCase();
  const refUpper = ref.toUpperCase();

  // 1) Exact UUID or 8-char prefix match
  const byId = pool.find(
    (t) => t.id.toLowerCase() === refLower || t.id.toLowerCase().startsWith(refLower)
  );
  if (byId) return { trade: byId, ambiguous: [] };

  // 2) Match symbol tokens (handles "AAPL", "AAPL 260C", "apple 260 call")
  const tokens = refUpper.replace(/[^A-Z0-9./\s]/g, " ").split(/\s+/).filter(Boolean);
  const symbolAlias = (tok: string) => {
    if (tok === "APPL" || tok === "APPLE") return "AAPL";
    return tok;
  };
  const normalizedTokens = tokens.map(symbolAlias);

  const bySymbol = pool.filter((t) =>
    normalizedTokens.some((tok) => tok === t.symbol || refUpper.includes(t.symbol))
  );

  if (bySymbol.length === 1) {
    return { trade: bySymbol[0]!, ambiguous: [] };
  }

  if (bySymbol.length > 1) {
    // Disambiguate by strike if user included a number
    const strikeMatch = bySymbol.filter((t) =>
      normalizedTokens.some(
        (tok) => tok === String(t.longStrike) || tok.startsWith(String(t.longStrike))
      )
    );
    if (strikeMatch.length === 1) {
      return { trade: strikeMatch[0]!, ambiguous: [] };
    }
    return { trade: null, ambiguous: bySymbol };
  }

  return { trade: null, ambiguous: [] };
}

function resolveRoutineReference(
  rawRef: string | null | undefined,
  items: HydratedRoutineItem[]
): {
  item: HydratedRoutineItem | null;
  ambiguous: HydratedRoutineItem[];
} {
  const ref = normalizeVoiceText(rawRef ?? "");
  if (!ref) return { item: null, ambiguous: [] };

  // 1) Exact key or exact normalized label
  const exact = items.find(
    (i) => normalizeVoiceText(i.key) === ref || normalizeVoiceText(i.label) === ref
  );
  if (exact) return { item: exact, ambiguous: [] };

  // 2) Substring match on key or label
  const matches = items.filter((i) => {
    const nKey = normalizeVoiceText(i.key).replace(/_/g, " ");
    const nLabel = normalizeVoiceText(i.label);
    return nLabel.includes(ref) || nKey.includes(ref) || ref.includes(nKey);
  });

  if (matches.length === 1) return { item: matches[0]!, ambiguous: [] };
  if (matches.length > 1) return { item: null, ambiguous: matches.slice(0, 4) };
  return { item: null, ambiguous: [] };
}

/**
 * Pure deterministic domain mapper (100% unit-testable without network/DB).
 * Resolves natural-language references against real hydrated IDs, flags missing fields
 * and ambiguities, enforces discipline guardrails, and builds card preview metadata.
 */
export function buildBosqueActionDraft(
  op: BosqueOperation,
  catalogs: AgentContextCatalogs,
  today = catalogs.today
): MappedBosqueDraft {
  const missingFields = new Set<string>(op.missing_fields ?? []);
  const warnings = [...(op.warnings ?? [])];
  const detailRows: Array<{ label: string; value: string }> = [];
  let resolvedTrade: HydratedTradeItem | null = null;
  let resolvedRoutineItem: HydratedRoutineItem | null = null;
  let ambiguousCandidates: string[] = [];
  let title = op.human_summary;
  let subtitle = op.date || today;
  let badgeLabel: string = op.operation_type;
  let manualHref = "/trading";
  let fallbackQuestion: string | null = op.follow_up_question ?? null;

  switch (op.operation_type) {
    case "TRADE_CREATE": {
      badgeLabel = "Registrar Trade IBKR";
      const d = op.trade_create_data;
      const symbol = d?.symbol?.trim().toUpperCase() || null;
      const optType = d?.option_type ?? null;
      const strike = d?.strike ?? null;
      const exp = d?.expiration_date ?? null;
      const contracts = d?.contracts ?? null;
      const fill = d?.entry_fill_price ?? null;
      const stop = d?.invalidation_underlying_price ?? null;

      if (!symbol) missingFields.add("symbol");
      else missingFields.delete("symbol");
      if (!optType) missingFields.add("option_type");
      else missingFields.delete("option_type");
      if (!strike || strike <= 0) missingFields.add("strike");
      else missingFields.delete("strike");
      if (!contracts || contracts < 1) missingFields.add("contracts");
      else missingFields.delete("contracts");
      if (!fill || fill <= 0) missingFields.add("entry_fill_price");
      else missingFields.delete("entry_fill_price");
      if (!stop || stop <= 0) {
        missingFields.add("invalidation_underlying_price");
        fallbackQuestion =
          fallbackQuestion ||
          `¿Cuál es tu stop técnico (precio de invalidación) en ${symbol || "la acción"} para activar el trade y sus 3 alertas automáticas?`;
      } else {
        missingFields.delete("invalidation_underlying_price");
      }

      // Compute DTE and inferred horizon cleanly
      let computedDte: number | null = null;
      if (exp && /^\d{4}-\d{2}-\d{2}$/.test(exp)) {
        const todayMs = Date.parse(`${today}T00:00:00Z`);
        const expMs = Date.parse(`${exp}T00:00:00Z`);
        if (!Number.isNaN(todayMs) && !Number.isNaN(expMs)) {
          computedDte = Math.max(0, Math.round((expMs - todayMs) / 86_400_000));
        }
      }
      const inferredHorizon =
        d?.horizon ??
        (computedDte === null
          ? "SWING"
          : computedDte <= 2
            ? "INTRADAY"
            : computedDte <= 21
              ? "SHORT"
              : "SWING");

      const strikeStr = strike ? `$${strike}${optType === "PUT" ? "P" : "C"}` : optType ?? "Opción";
      title = symbol ? `Abrir ${symbol} ${strikeStr}` : "Registrar trade desde captura IBKR";
      subtitle = [
        exp ? `Vence ${exp}` : null,
        computedDte !== null ? `${computedDte} DTE (${inferredHorizon})` : inferredHorizon,
        d?.is_paper_trade ? "Paper Trading" : null,
      ]
        .filter(Boolean)
        .join(" · ");

      if (symbol && strike && optType) {
        detailRows.push({
          label: "Contrato",
          value: `${symbol} ${strikeStr}${exp ? ` (${exp})` : ""}`,
        });
      }
      if (contracts && fill) {
        detailRows.push({
          label: "Ejecución",
          value: `${contracts} ct${contracts > 1 ? "s" : ""} @ $${fill.toFixed(2)} ($${(fill * 100 * contracts).toFixed(0)} prima)`,
        });
      }
      if (d?.target_exit_price) {
        const gainPct = fill && fill > 0 ? ((d.target_exit_price - fill) / fill) * 100 : null;
        detailRows.push({
          label: "Target venta",
          value: `$${d.target_exit_price.toFixed(2)}${gainPct !== null ? ` (+${gainPct.toFixed(0)}%)` : ""}`,
        });
      } else if (fill && fill > 0) {
        detailRows.push({
          label: "Toma parcial +40%/+50%",
          value: `$${(fill * 1.4).toFixed(2)} / $${(fill * 1.5).toFixed(2)}`,
        });
      }
      if (d?.current_option_price !== null && d?.current_option_price !== undefined) {
        detailRows.push({
          label: "Último precio",
          value: `$${d.current_option_price.toFixed(2)}`,
        });
      }
      if (stop) {
        detailRows.push({
          label: `Stop técnico ${symbol || ""}`.trim(),
          value: `$${stop.toFixed(2)}`,
        });
      }
      if (d?.underlying_price) {
        detailRows.push({
          label: `Precio ${symbol || "acción"}`,
          value: `$${d.underlying_price.toFixed(2)}`,
        });
      }
      detailRows.push({
        label: "Alertas automáticas",
        value: d?.custom_reminder_iso
          ? "Anti-Theta 30% · Parcial · Zona Roja + Recordatorio"
          : "Anti-Theta 30% · Toma Parcial · Zona Roja (<5 DTE)",
      });

      if (d?.is_paper_trade) {
        warnings.push("Cuenta simulada (Paper Trading): se registrará con etiqueta [Paper Trading].");
      }
      if (catalogs.coolOffActive) {
        warnings.push(
          `Cool-Off 24h activo (${catalogs.coolOffReason || "límite de disciplina"}). Se registrará con advertencia.`
        );
      }
      if (d?.underlying_price && stop && optType) {
        if (optType === "CALL" && stop >= d.underlying_price) {
          warnings.push("Para un CALL alcista, el stop técnico debe estar debajo del precio actual de la acción.");
        }
        if (optType === "PUT" && stop <= d.underlying_price) {
          warnings.push("Para un PUT bajista, el stop técnico debe estar arriba del precio actual de la acción.");
        }
      }
      break;
    }

    case "TRADE_HEALTH_CHECK": {
      badgeLabel = "Revisión Rentabilidad";
      const d = op.trade_health_data;
      const resolved = resolveTradeReference(d?.trade_ref, catalogs.trades, ["OPEN"]);
      resolvedTrade = resolved.trade;
      if (!resolvedTrade) {
        missingFields.add("trade_ref");
        if (resolved.ambiguous.length > 0) {
          ambiguousCandidates = resolved.ambiguous.map((t) => `${t.symbol} ${t.strikeLabel}`);
          fallbackQuestion = `Tienes varios trades abiertos (${ambiguousCandidates.join(", ")}). ¿Cuál deseas revisar?`;
        } else {
          fallbackQuestion =
            fallbackQuestion || "No encontré un trade OPEN con ese símbolo. ¿Cuál posición deseas revisar?";
        }
      }

      if (d?.current_option_price === null || d?.current_option_price === undefined) {
        missingFields.add("current_option_price");
        fallbackQuestion =
          fallbackQuestion ||
          `¿A qué precio actual está cotizando la opción${resolvedTrade ? ` ${resolvedTrade.symbol} ${resolvedTrade.strikeLabel}` : ""}?`;
      } else {
        missingFields.delete("current_option_price");
      }

      if (resolvedTrade) {
        title = `Revisar ${resolvedTrade.symbol} ${resolvedTrade.strikeLabel}`;
        const entry = resolvedTrade.entryFillPrice ?? resolvedTrade.entryLimitMid;
        subtitle = `Entrada $${entry.toFixed(2)} · Stop ${resolvedTrade.invalidationUnderlyingPrice ? `$${resolvedTrade.invalidationUnderlyingPrice.toFixed(2)}` : "—"}`;
        detailRows.push({
          label: "Posición",
          value: `${resolvedTrade.symbol} ${resolvedTrade.strikeLabel} (${resolvedTrade.contractsOpened} cts)`,
        });
      }
      if (d?.current_option_price !== null && d?.current_option_price !== undefined) {
        detailRows.push({
          label: "Precio actual opción",
          value: `$${d.current_option_price.toFixed(2)}`,
        });
      }
      if (d?.current_underlying_price) {
        detailRows.push({
          label: `Precio ${resolvedTrade?.symbol ?? "subyacente"}`,
          value: `$${d.current_underlying_price.toFixed(2)}`,
        });
      }
      if (d?.user_note) {
        detailRows.push({ label: "Consulta", value: d.user_note });
      }
      break;
    }

    case "TRADE_REMINDER": {
      badgeLabel = "Recordatorio Trading";
      const d = op.trade_reminder_data;
      const resolved = resolveTradeReference(d?.trade_ref, catalogs.trades, ["PLANNED", "OPEN"]);
      resolvedTrade = resolved.trade;
      if (!resolvedTrade) {
        missingFields.add("trade_ref");
        if (resolved.ambiguous.length > 0) {
          ambiguousCandidates = resolved.ambiguous.map(
            (t) => `${t.symbol} ${t.strikeLabel} (${t.status})`
          );
          fallbackQuestion = `¿Para cuál de estos tickets/trades quieres el recordatorio: ${ambiguousCandidates.join(", ")}?`;
        } else {
          fallbackQuestion =
            fallbackQuestion || "No encontré un ticket guardado o trade abierto que coincida. ¿Cuál eliges?";
        }
      }

      const validIso =
        d?.scheduled_for_iso && !Number.isNaN(new Date(d.scheduled_for_iso).getTime());
      if (!validIso) {
        missingFields.add("scheduled_for_iso");
        fallbackQuestion =
          fallbackQuestion || "¿Para qué día y hora deseas programar este recordatorio?";
      }

      if (resolvedTrade) {
        title = d?.title || `Recordatorio · ${resolvedTrade.symbol} ${resolvedTrade.strikeLabel}`;
        subtitle = `Ticket/Trade ${resolvedTrade.status}`;
        detailRows.push({
          label: "Contrato",
          value: `${resolvedTrade.symbol} ${resolvedTrade.strikeLabel}`,
        });
      }
      if (validIso && d?.scheduled_for_iso) {
        detailRows.push({
          label: "Programado",
          value: new Intl.DateTimeFormat("es-MX", {
            month: "short",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
          }).format(new Date(d.scheduled_for_iso)),
        });
      }
      if (d?.body) {
        detailRows.push({ label: "Detalle", value: d.body });
      }
      break;
    }

    case "TRADE_UPDATE": {
      const d = op.trade_update_data;
      const sub = d?.sub_action ?? "CONFIRM_FILL";
      const allowedStatuses: Array<HydratedTradeItem["status"]> =
        sub === "DISCARD_PLANNED" || sub === "UPDATE_PLANNED"
          ? ["PLANNED"]
          : sub === "CONFIRM_FILL"
            ? ["PLANNED", "OPEN"]
            : ["OPEN"];

      const resolved = resolveTradeReference(d?.trade_ref, catalogs.trades, allowedStatuses);
      resolvedTrade = resolved.trade;

      const labelMap = {
        CONFIRM_FILL: "Confirmar Compra",
        TAKE_PARTIAL: "Toma Parcial 50%",
        CLOSE: "Cerrar Trade",
        DISCARD_PLANNED: "Descartar Ticket",
        UPDATE_PLANNED: "Editar Ticket",
      } as const;
      badgeLabel = labelMap[sub];

      if (!resolvedTrade) {
        missingFields.add("trade_ref");
        if (resolved.ambiguous.length > 0) {
          ambiguousCandidates = resolved.ambiguous.map((t) => `${t.symbol} ${t.strikeLabel}`);
          fallbackQuestion = `Encontré varios contratos (${ambiguousCandidates.join(", ")}). ¿Sobre cuál aplico esta acción?`;
        } else {
          fallbackQuestion =
            fallbackQuestion ||
            `No encontré un ${allowedStatuses.join("/")} que coincida. ¿Cuál símbolo/strike es?`;
        }
      }

      if (sub === "CONFIRM_FILL") {
        const fill = d?.entry_fill_price ?? null;
        const cts = d?.contracts_opened ?? resolvedTrade?.contractsRecommended ?? null;
        const inv =
          d?.invalidation_underlying_price ?? resolvedTrade?.invalidationUnderlyingPrice ?? null;

        if (!fill || fill <= 0) {
          missingFields.add("entry_fill_price");
          fallbackQuestion = fallbackQuestion || "¿A qué precio real por acción se ejecutó la compra?";
        }
        if (!cts || cts < 1) {
          missingFields.add("contracts_opened");
          fallbackQuestion = fallbackQuestion || "¿Cuántos contratos compraste?";
        }
        if (!inv || inv <= 0) {
          missingFields.add("invalidation_underlying_price");
          fallbackQuestion =
            fallbackQuestion ||
            `¿Cuál es tu precio técnico de invalidación en ${resolvedTrade?.symbol ?? "la acción"}?`;
        } else if (resolvedTrade) {
          if (
            resolvedTrade.direction === "BULLISH" &&
            inv >= resolvedTrade.underlyingPriceAtEntry
          ) {
            missingFields.add("invalidation_underlying_price");
            warnings.push(
              `Stop alcista ($${inv.toFixed(2)}) debe estar debajo de $${resolvedTrade.underlyingPriceAtEntry.toFixed(2)}.`
            );
          } else if (
            resolvedTrade.direction === "BEARISH" &&
            inv <= resolvedTrade.underlyingPriceAtEntry
          ) {
            missingFields.add("invalidation_underlying_price");
            warnings.push(
              `Stop bajista ($${inv.toFixed(2)}) debe estar encima de $${resolvedTrade.underlyingPriceAtEntry.toFixed(2)}.`
            );
          }
        }
        if (catalogs.coolOffActive && resolvedTrade?.status === "PLANNED") {
          warnings.push(
            "COOL-OFF 24h activo: se registrará la compra real con alerta de disciplina para mantener tus stops activos."
          );
        }
        if (fill) detailRows.push({ label: "Precio compra", value: `$${fill.toFixed(2)}` });
        if (cts) detailRows.push({ label: "Contratos", value: `${cts} cts` });
        if (inv) detailRows.push({ label: "Stop subyacente", value: `$${inv.toFixed(2)}` });
        if (d?.commission_usd) {
          detailRows.push({ label: "Comisión", value: `$${d.commission_usd.toFixed(2)}` });
        }
      } else if (sub === "TAKE_PARTIAL") {
        if (resolvedTrade?.partialTaken) {
          warnings.push("Este trade ya tiene marcada una toma parcial previa.");
        }
        const exitP = d?.partial_exit_price ?? resolvedTrade?.partialTargetPrice40 ?? null;
        if (exitP) detailRows.push({ label: "Precio parcial", value: `$${exitP.toFixed(2)}` });
        detailRows.push({
          label: "Stop a Breakeven",
          value: d?.stop_moved_to_breakeven !== false ? "Sí" : "No",
        });
      } else if (sub === "CLOSE") {
        let computedPnl = d?.realized_pnl_usd ?? null;
        if (computedPnl === null && d?.exit_price !== null && d?.exit_price !== undefined && resolvedTrade) {
          const entry = resolvedTrade.entryFillPrice ?? resolvedTrade.entryLimitMid;
          const remaining = Math.max(
            1,
            resolvedTrade.contractsOpened - resolvedTrade.partialContractsClosed
          );
          computedPnl = Math.round((d.exit_price - entry) * 100 * remaining * 100) / 100;
        }
        if (computedPnl === null) {
          missingFields.add("realized_pnl_usd");
          fallbackQuestion =
            fallbackQuestion || "¿Cuál fue el precio de salida o el PnL realizado en USD?";
        } else {
          detailRows.push({
            label: "PnL Realizado",
            value: `${computedPnl >= 0 ? "+" : ""}$${computedPnl.toFixed(2)}`,
          });
        }
        if (d?.exit_price !== null && d?.exit_price !== undefined) {
          detailRows.push({ label: "Precio salida", value: `$${d.exit_price.toFixed(2)}` });
        }
        if (d?.close_reason) detailRows.push({ label: "Motivo", value: d.close_reason });
      } else if (sub === "DISCARD_PLANNED") {
        detailRows.push({
          label: "Motivo",
          value: d?.discard_reason || "Ticket guardado descartado",
        });
      } else if (sub === "UPDATE_PLANNED") {
        if (!d?.invalidation_underlying_price && !d?.thesis_notes) {
          missingFields.add("invalidation_underlying_price");
          fallbackQuestion =
            fallbackQuestion || "¿Qué campo del ticket guardado deseas actualizar (stop o nota)?";
        }
        if (d?.invalidation_underlying_price) {
          detailRows.push({
            label: "Nuevo Stop",
            value: `$${d.invalidation_underlying_price.toFixed(2)}`,
          });
        }
        if (d?.thesis_notes) detailRows.push({ label: "Nota", value: d.thesis_notes });
      }

      if (resolvedTrade) {
        title = `${badgeLabel} · ${resolvedTrade.symbol} ${resolvedTrade.strikeLabel}`;
        subtitle = `${resolvedTrade.strategyType} · ${resolvedTrade.status}`;
      }
      break;
    }

    case "ROUTINE_LOG": {
      manualHref = "/rutina";
      const d = op.routine_data;
      if (d?.sub_action === "ADD_CUSTOM_HABIT") {
        badgeLabel = "Nuevo Hábito";
        if (!d.new_habit_label) {
          missingFields.add("new_habit_label");
          fallbackQuestion = fallbackQuestion || "¿Cómo se llamará el nuevo hábito?";
        }
        if (!d.new_habit_block) {
          missingFields.add("new_habit_block");
          fallbackQuestion =
            fallbackQuestion || "¿En qué bloque va el hábito (mañana, propósito, tarde o noche)?";
        }
        title = d.new_habit_label ? `Crear hábito: ${d.new_habit_label}` : "Crear hábito personalizado";
        subtitle = d.new_habit_block ? `Bloque: ${d.new_habit_block}` : "Bloque pendiente";
        if (d.new_habit_label) detailRows.push({ label: "Hábito", value: d.new_habit_label });
        if (d.new_habit_block) detailRows.push({ label: "Bloque", value: d.new_habit_block });
      } else {
        badgeLabel = "Rutina Diaria";
        const resolved = resolveRoutineReference(d?.item_ref, catalogs.routineItems);
        resolvedRoutineItem = resolved.item;
        if (!resolvedRoutineItem) {
          missingFields.add("item_ref");
          if (resolved.ambiguous.length > 0) {
            ambiguousCandidates = resolved.ambiguous.map((i) => i.label);
            fallbackQuestion = `¿A cuál ítem de rutina te refieres: ${ambiguousCandidates.join(", ")}?`;
          } else {
            fallbackQuestion =
              fallbackQuestion || "No identifiqué ese ítem en tu rutina. ¿Cuál actividad deseas marcar?";
          }
        }
        const statusText =
          d?.status === "done"
            ? "Completada"
            : d?.status === "partial"
              ? "Parcial"
              : d?.status === "skipped"
                ? "Omitida"
                : "Pendiente";
        if (resolvedRoutineItem) {
          title = `${resolvedRoutineItem.label} → ${statusText}`;
          subtitle = `${op.date} · Bloque ${resolvedRoutineItem.block}`;
          detailRows.push({ label: "Actividad", value: resolvedRoutineItem.label });
        }
        detailRows.push({ label: "Estado", value: statusText });
        if (d?.notes) detailRows.push({ label: "Nota", value: d.notes });
      }
      break;
    }

    case "EXERCISE_LOG": {
      manualHref = "/ejercicio";
      badgeLabel = "Ejercicio";
      const d = op.exercise_data;
      if (!d?.minutes || d.minutes <= 0) {
        missingFields.add("minutes");
        fallbackQuestion = fallbackQuestion || "¿Cuántos minutos entrenaste o caminaste?";
      } else {
        detailRows.push({ label: "Duración", value: `${d.minutes} min` });
      }
      detailRows.push({
        label: "Tipo",
        value: d?.walk_only ? "Caminata" : d?.circuit_done ? "Circuito completo" : "Sesión general",
      });
      detailRows.push({ label: "Esfuerzo (RPE)", value: `${d?.rpe ?? 6}/10` });
      if (d?.notes) detailRows.push({ label: "Notas", value: d.notes });
      title = d?.minutes ? `Ejercicio · ${d.minutes} min` : "Registrar ejercicio";
      subtitle = op.date;
      break;
    }

    case "WORK_SESSION": {
      manualHref = "/software";
      const d = op.work_session_data;
      if (d?.sub_action === "SET_WEEKLY_GOAL") {
        badgeLabel = "Meta Semanal";
        if (!d.deliverable) {
          missingFields.add("deliverable");
          fallbackQuestion = fallbackQuestion || "¿Cuál es el entregable de tu meta semanal?";
        } else {
          detailRows.push({ label: "Entregable", value: d.deliverable });
        }
        detailRows.push({ label: "Completada", value: d.weekly_done ? "Sí" : "En progreso" });
        title = d.deliverable ? `Meta semanal: ${d.deliverable}` : "Actualizar meta semanal";
        subtitle = `Semana de ${op.date}`;
      } else {
        badgeLabel = "Sesión de Propósito";
        if (!d?.minutes || d.minutes <= 0) {
          missingFields.add("minutes");
          fallbackQuestion = fallbackQuestion || "¿Cuántos minutos duró tu sesión de trabajo?";
        } else {
          detailRows.push({ label: "Duración", value: `${d.minutes} min` });
        }
        if (!d?.deliverable) {
          missingFields.add("deliverable");
          fallbackQuestion = fallbackQuestion || "¿Qué entregable avanzaste en esta sesión?";
        } else {
          detailRows.push({ label: "Entregable", value: d.deliverable });
        }
        if (d?.notes) detailRows.push({ label: "Notas", value: d.notes });
        title = d?.deliverable ? `Sesión: ${d.deliverable}` : "Registrar sesión de trabajo";
        subtitle = op.date;
      }
      break;
    }

    case "JOURNAL_NOTE": {
      manualHref = "/diario";
      badgeLabel = "Diario";
      const d = op.journal_data;
      const hasAny = Boolean(d?.gracias || d?.verdad || d?.manana_hare || d?.weekly_notes);
      if (!hasAny) {
        missingFields.add("gracias");
        fallbackQuestion = fallbackQuestion || "¿Qué nota quieres guardar en tu diario?";
      }
      if (d?.gracias) detailRows.push({ label: "Gracias", value: d.gracias });
      if (d?.verdad) detailRows.push({ label: "Verdad", value: d.verdad });
      if (d?.manana_hare) detailRows.push({ label: "Mañana haré", value: d.manana_hare });
      if (d?.weekly_notes) detailRows.push({ label: "Nota semanal", value: d.weekly_notes });
      title = `Diario del ${op.date}`;
      subtitle = "Fusión segura (no borra campos previos)";
      break;
    }
  }

  const missingList = [...missingFields];
  const isReadyToConfirm = missingList.length === 0;

  return {
    operation: {
      ...op,
      state: isReadyToConfirm ? "READY" : "MISSING_DATA",
      missing_fields: missingList,
      warnings,
    },
    title,
    subtitle,
    badgeLabel,
    resolvedTrade,
    resolvedRoutineItem,
    ambiguousCandidates,
    detailRows,
    isReadyToConfirm,
    missingFields: missingList,
    warnings,
    followUpQuestion: isReadyToConfirm ? null : fallbackQuestion,
    manualHref,
  };
}
