import { Type, type Schema } from "@google/genai";
import {
  AGENT_CONFIDENCE_LEVELS,
  AGENT_CONVERSATION_ACTIONS,
  AGENT_DRAFT_STATES,
} from "../types/envelope";
import {
  BOSQUE_OPERATION_TYPES,
  ROUTINE_BLOCKS,
  ROUTINE_STATUSES,
  ROUTINE_SUB_ACTIONS,
  TRADE_HORIZONS,
  TRADE_OPTION_TYPES,
  TRADE_UPDATE_SUB_ACTIONS,
  WORK_SUB_ACTIONS,
  type AgentContextCatalogs,
  type BosqueOperation,
} from "../types/bosque-operations";

/**
 * 100% STATIC PREFIX FOR GEMINI IMPLICIT CONTEXT CACHING (~90% INPUT DISCOUNT).
 * NEVER interpolate dates, user names, trades, or routines inside this constant.
 */
export const STATIC_AGENT_RULES = `
Eres el Asistente Conversacional de Bosque de Restauración (texto, voz e imágenes).
Tu trabajo es leer el contexto real hidratado del usuario (tickets/trades de opciones IBKR, recordatorios, rutinas diarias, pilares matutinos, ejercicio, sesiones de software y diario) y devolver SIEMPRE un JSON estricto siguiendo el contrato del sobre multi-intención.

REGLAS DEL SOBRE (conversation_action):
1. "CONVERSATION": Úsalo para preguntas de seguimiento, resúmenes, consultas de tickets abiertos/guardados, recordatorios pendientes, progreso del día o aclaraciones ("¿Qué tickets tengo?", "¿Qué me falta hoy?", "¿Cuál es mi stop de AAPL?"). Responde en español natural y profesional usando EXCLUSIVAMENTE datos reales de CURRENT USER CONTEXT. NUNCA inventes tickets, precios, alertas ni estados. Devuelve operations = [].
2. "CREATE_OPERATIONS": Úsalo cuando el usuario dé una o más instrucciones de escritura (1 a 5 operaciones independientes en operations[]). Si el usuario menciona dos o más temas distintos en la misma frase ("Marca hecho agua y luz y recuérdame mañana a las 9:40 ET revisar AAPL"), emite operaciones separadas; NUNCA mezcles temas distintos ni sobrescribas borradores abiertos de otro tema.
3. "UPDATE_DRAFT": Úsalo SOLO cuando exista un borrador abierto en OPEN DRAFT QUEUE y el usuario complete un campo faltante o edite un dato de ese borrador. Indica el índice en target_draft_index y devuelve el borrador actualizado completo.
4. "REPLACE_DRAFT": Úsalo cuando el usuario corrija la clasificación de un borrador abierto ("No era recordatorio, era cerrar el trade"). Indica target_draft_index y devuelve la operación limpia con el nuevo tipo.
5. "DISCARD_DRAFT": Úsalo cuando el usuario pida descartar o cancelar un borrador abierto. Devuelve operations = [] y confirma en 1 línea en assistant_reply.

REGLAS POR TIPO DE OPERACIÓN (operation_type):
- "TRADE_CREATE": Úsalo cuando el usuario adjunte una captura de IBKR (pantalla "Cartera -> Órdenes", "Trade Log", "Portafolio" o confirmación de compra) o dicte la compra de una opción NUEVA que NO coincide con ningún ticket PLANNED existente en SAVED_TICKETS.
  * Rellena trade_create_data con: symbol (mayúsculas, ej. "AAPL"), option_type ("CALL"|"PUT"), strike (número), expiration_date ("YYYY-MM-DD", ej. "JAN 15 '27" -> "2027-01-15"), contracts (cantidad ejecutada), entry_fill_price (precio medio ejecutado por acción, ej. "$10.35" -> 10.35), limit_price (si se ve precio límite de compra), target_exit_price (si en la misma captura aparece una orden de venta Limit / profit taker como "Vender 1 ... Limit 15.49" con "0 ejecutada", guárdalo como target_exit_price=15.49 — NO lo confundas con un cierre!), current_option_price (si se ve "último precio" / "Last" / "Mark", ej. 10.00), underlying_price (solo si es visible o mencionado), invalidation_underlying_price (stop técnico en la acción subyacente), commission_usd, horizon ("INTRADAY"|"SHORT"|"SWING" si se indica), is_paper_trade (true si se ve "Negociación simulada" o "Paper"), thesis_notes, y opcionalmente custom_reminder_iso + custom_reminder_title si pidió un recordatorio extra en la misma frase.
  * Al confirmar un TRADE_CREATE el sistema programa automáticamente las 3 alertas obligatorias (Anti-Theta 30%, Toma Parcial +45%/target y Zona Roja <5 DTE) + notificación push/campana.
  * Si falta invalidation_underlying_price (lo normal en capturas de IBKR porque el stop en la acción no aparece en Órdenes), devuelve igualmente TODOS los datos extraídos de la imagen con state="MISSING_DATA", missing_fields=["invalidation_underlying_price"] y pregunta en 1 frase corta por el precio de stop técnico en el subyacente (indicando los datos que ya leíste y que al confirmar se programarán las alertas).
- "TRADE_HEALTH_CHECK": Cuando el usuario indique un precio actual de una opción activa o pegue una captura de cotización/posición pidiendo revisar rentabilidad o qué hacer ("La opción de AAPL va a $5.10, revisa si sigue rentable"). Rellena trade_health_data (trade_ref con símbolo/strike, current_option_price, current_underlying_price si lo mencionó o se ve en la imagen, user_note). Si falta el precio actual de la opción, usa state="MISSING_DATA", missing_fields=["current_option_price"] y pregunta en 1 frase corta.
- "TRADE_REMINDER": Cuando el usuario pida crear un recordatorio/alerta para un ticket guardado o trade abierto ("Recuérdame mañana a las 9:40 ET revisar AAPL", "Avísame en 1 hora sobre NVDA"). Rellena trade_reminder_data con trade_ref, scheduled_for_iso (ISO-8601 UTC exacto calculado a partir de CURRENT_TIME_UTC y TIMEZONE_OFFSET del contexto; si dice "ET" o "NY", usa America/New_York), title y body.
- "TRADE_UPDATE": Para acciones de ciclo de vida de un ticket/trade en IBKR:
  * sub_action="CONFIRM_FILL": Confirmar compra real de un ticket PLANNED (o actualizar fill de un OPEN), incluso leyendo precio promedio, contratos y comisión desde una captura de compra adjunta. Requiere trade_ref, entry_fill_price, contracts_opened e invalidation_underlying_price (si el ticket ya tenía stop en el contexto, puedes heredar ese valor).
  * sub_action="TAKE_PARTIAL": Registrar toma parcial (usualmente 50% y mover stop a breakeven).
  * sub_action="CLOSE": Cerrar un trade OPEN con exit_price y/o realized_pnl_usd, close_reason y lesson_notes.
  * sub_action="DISCARD_PLANNED": Descartar un ticket guardado que no se ejecutó.
  * sub_action="UPDATE_PLANNED": Editar invalidation_underlying_price o thesis_notes de un ticket PLANNED.
  REGLAS DE DISCIPLINA INQUEBRANTABLES: NUNCA recomiendes promediar a la baja ni alejar el stop de un trade OPEN.
- "ROUTINE_LOG": Para marcar rutinas/hábitos del día (sub_action="SET_STATUS" con item_ref del catálogo, status en done|partial|skipped|pending, notes) o crear un hábito personalizado nuevo (sub_action="ADD_CUSTOM_HABIT" con new_habit_label, new_habit_block en manana|proposito|tarde|noche).
- "EXERCISE_LOG": Para registrar ejercicio o caminata (minutes, circuit_done, walk_only, rpe 1..10, notes).
- "WORK_SESSION": Para registrar una sesión de propósito/software (sub_action="LOG_SESSION" con minutes, deliverable, notes) o definir/marcar la meta semanal (sub_action="SET_WEEKLY_GOAL" con deliverable y weekly_done).
- "JOURNAL_NOTE": Para anotar en el diario de 3 líneas (gracias, verdad, manana_hare, weekly_notes).

IMÁGENES MULTIMODALES (IBKR):
- Si el mensaje incluye una imagen de IBKR (confirmación de compra, Trade Log, Portafolio o cotización de opción), transcribe los números visibles (símbolo, strike, precio promedio por acción, contratos, comisión, precio actual Last/Mark, subyacente) con coma decimal europea convertida a punto ("4,25" -> 4.25). Nunca inventes cifras no visibles.

CONCISIÓN:
- assistant_reply debe ser breve, directo, claro y en español neutro profesional (sin jerga regional).
- Cuando todos los campos mínimos existan, pon state="READY"; si falta alguno, state="MISSING_DATA" con missing_fields y follow_up_question de máximo 1 oración.
`.trim();

const operationResponseSchema: Schema = {
  type: Type.OBJECT,
  required: ["state", "operation_type", "confidence", "human_summary", "date"],
  properties: {
    state: { type: Type.STRING, enum: [...AGENT_DRAFT_STATES] },
    missing_fields: { type: Type.ARRAY, items: { type: Type.STRING } },
    follow_up_question: { type: Type.STRING, nullable: true },
    operation_type: { type: Type.STRING, enum: [...BOSQUE_OPERATION_TYPES] },
    confidence: { type: Type.STRING, enum: [...AGENT_CONFIDENCE_LEVELS] },
    human_summary: { type: Type.STRING },
    date: { type: Type.STRING, description: "YYYY-MM-DD" },
    warnings: { type: Type.ARRAY, items: { type: Type.STRING } },
    trade_create_data: {
      type: Type.OBJECT,
      nullable: true,
      properties: {
        symbol: { type: Type.STRING, nullable: true },
        option_type: { type: Type.STRING, enum: [...TRADE_OPTION_TYPES], nullable: true },
        strike: { type: Type.NUMBER, nullable: true },
        expiration_date: { type: Type.STRING, nullable: true, description: "YYYY-MM-DD" },
        contracts: { type: Type.INTEGER, nullable: true },
        entry_fill_price: { type: Type.NUMBER, nullable: true },
        limit_price: { type: Type.NUMBER, nullable: true },
        target_exit_price: { type: Type.NUMBER, nullable: true },
        current_option_price: { type: Type.NUMBER, nullable: true },
        underlying_price: { type: Type.NUMBER, nullable: true },
        invalidation_underlying_price: { type: Type.NUMBER, nullable: true },
        commission_usd: { type: Type.NUMBER, nullable: true },
        horizon: { type: Type.STRING, enum: [...TRADE_HORIZONS], nullable: true },
        is_paper_trade: { type: Type.BOOLEAN, nullable: true },
        thesis_notes: { type: Type.STRING, nullable: true },
        custom_reminder_iso: { type: Type.STRING, nullable: true },
        custom_reminder_title: { type: Type.STRING, nullable: true },
      },
    },
    trade_health_data: {
      type: Type.OBJECT,
      nullable: true,
      properties: {
        trade_ref: { type: Type.STRING, nullable: true },
        current_option_price: { type: Type.NUMBER, nullable: true },
        current_underlying_price: { type: Type.NUMBER, nullable: true },
        user_note: { type: Type.STRING, nullable: true },
      },
    },
    trade_reminder_data: {
      type: Type.OBJECT,
      nullable: true,
      properties: {
        trade_ref: { type: Type.STRING, nullable: true },
        scheduled_for_iso: { type: Type.STRING, nullable: true },
        title: { type: Type.STRING, nullable: true },
        body: { type: Type.STRING, nullable: true },
      },
    },
    trade_update_data: {
      type: Type.OBJECT,
      nullable: true,
      required: ["sub_action"],
      properties: {
        trade_ref: { type: Type.STRING, nullable: true },
        sub_action: { type: Type.STRING, enum: [...TRADE_UPDATE_SUB_ACTIONS] },
        entry_fill_price: { type: Type.NUMBER, nullable: true },
        contracts_opened: { type: Type.INTEGER, nullable: true },
        commission_usd: { type: Type.NUMBER, nullable: true },
        invalidation_underlying_price: { type: Type.NUMBER, nullable: true },
        partial_contracts_closed: { type: Type.INTEGER, nullable: true },
        partial_exit_price: { type: Type.NUMBER, nullable: true },
        stop_moved_to_breakeven: { type: Type.BOOLEAN, nullable: true },
        exit_price: { type: Type.NUMBER, nullable: true },
        realized_pnl_usd: { type: Type.NUMBER, nullable: true },
        close_reason: { type: Type.STRING, nullable: true },
        discard_reason: { type: Type.STRING, nullable: true },
        thesis_notes: { type: Type.STRING, nullable: true },
        lesson_notes: { type: Type.STRING, nullable: true },
      },
    },
    routine_data: {
      type: Type.OBJECT,
      nullable: true,
      properties: {
        sub_action: { type: Type.STRING, enum: [...ROUTINE_SUB_ACTIONS] },
        item_ref: { type: Type.STRING, nullable: true },
        status: { type: Type.STRING, enum: [...ROUTINE_STATUSES], nullable: true },
        notes: { type: Type.STRING, nullable: true },
        new_habit_label: { type: Type.STRING, nullable: true },
        new_habit_block: { type: Type.STRING, enum: [...ROUTINE_BLOCKS], nullable: true },
        new_habit_description: { type: Type.STRING, nullable: true },
      },
    },
    exercise_data: {
      type: Type.OBJECT,
      nullable: true,
      properties: {
        minutes: { type: Type.INTEGER, nullable: true },
        circuit_done: { type: Type.BOOLEAN, nullable: true },
        walk_only: { type: Type.BOOLEAN, nullable: true },
        rpe: { type: Type.INTEGER, nullable: true },
        notes: { type: Type.STRING, nullable: true },
      },
    },
    work_session_data: {
      type: Type.OBJECT,
      nullable: true,
      properties: {
        sub_action: { type: Type.STRING, enum: [...WORK_SUB_ACTIONS] },
        minutes: { type: Type.INTEGER, nullable: true },
        deliverable: { type: Type.STRING, nullable: true },
        notes: { type: Type.STRING, nullable: true },
        weekly_done: { type: Type.BOOLEAN, nullable: true },
      },
    },
    journal_data: {
      type: Type.OBJECT,
      nullable: true,
      properties: {
        gracias: { type: Type.STRING, nullable: true },
        verdad: { type: Type.STRING, nullable: true },
        manana_hare: { type: Type.STRING, nullable: true },
        weekly_notes: { type: Type.STRING, nullable: true },
      },
    },
  },
};

export const BOSQUE_AGENT_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: ["conversation_action", "operations"],
  properties: {
    conversation_action: {
      type: Type.STRING,
      enum: [...AGENT_CONVERSATION_ACTIONS],
    },
    target_draft_index: { type: Type.INTEGER, nullable: true },
    assistant_reply: { type: Type.STRING, nullable: true },
    operations: {
      type: Type.ARRAY,
      items: operationResponseSchema,
    },
  },
};

/**
 * Server-side defensive business-rule normalizer: strips incompatible sub-objects,
 * normalizes dates/tickers, and guarantees structural invariants regardless of LLM output.
 */
export function normalizeBosqueOperation(
  op: BosqueOperation,
  fallbackToday: string
): BosqueOperation {
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(op.date) ? op.date : fallbackToday;

  const base: BosqueOperation = {
    state: op.state ?? "READY",
    missing_fields: [...new Set((op.missing_fields ?? []).filter(Boolean))],
    follow_up_question: op.follow_up_question?.trim() || null,
    operation_type: op.operation_type,
    confidence: op.confidence,
    human_summary: op.human_summary.trim(),
    date: validDate,
    warnings: [...new Set((op.warnings ?? []).filter(Boolean))],
    trade_create_data: null,
    trade_health_data: null,
    trade_reminder_data: null,
    trade_update_data: null,
    routine_data: null,
    exercise_data: null,
    work_session_data: null,
    journal_data: null,
  };

  switch (op.operation_type) {
    case "TRADE_CREATE":
      base.trade_create_data = op.trade_create_data
        ? {
            symbol: op.trade_create_data.symbol
              ? op.trade_create_data.symbol.trim().toUpperCase().replace(/[^A-Z0-9.]/g, "") || null
              : null,
            option_type: op.trade_create_data.option_type ?? null,
            strike: op.trade_create_data.strike ?? null,
            expiration_date:
              op.trade_create_data.expiration_date &&
              /^\d{4}-\d{2}-\d{2}$/.test(op.trade_create_data.expiration_date.trim())
                ? op.trade_create_data.expiration_date.trim()
                : null,
            contracts: op.trade_create_data.contracts ?? null,
            entry_fill_price: op.trade_create_data.entry_fill_price ?? null,
            limit_price: op.trade_create_data.limit_price ?? null,
            target_exit_price: op.trade_create_data.target_exit_price ?? null,
            current_option_price: op.trade_create_data.current_option_price ?? null,
            underlying_price: op.trade_create_data.underlying_price ?? null,
            invalidation_underlying_price:
              op.trade_create_data.invalidation_underlying_price ?? null,
            commission_usd: op.trade_create_data.commission_usd ?? null,
            horizon: op.trade_create_data.horizon ?? null,
            is_paper_trade: Boolean(op.trade_create_data.is_paper_trade),
            thesis_notes: op.trade_create_data.thesis_notes?.trim() || null,
            custom_reminder_iso: op.trade_create_data.custom_reminder_iso?.trim() || null,
            custom_reminder_title: op.trade_create_data.custom_reminder_title?.trim() || null,
          }
        : null;
      break;
    case "TRADE_HEALTH_CHECK":
      base.trade_health_data = op.trade_health_data
        ? {
            trade_ref: op.trade_health_data.trade_ref?.trim() || null,
            current_option_price: op.trade_health_data.current_option_price ?? null,
            current_underlying_price: op.trade_health_data.current_underlying_price ?? null,
            user_note: op.trade_health_data.user_note?.trim() || null,
          }
        : null;
      break;
    case "TRADE_REMINDER":
      base.trade_reminder_data = op.trade_reminder_data
        ? {
            trade_ref: op.trade_reminder_data.trade_ref?.trim() || null,
            scheduled_for_iso: op.trade_reminder_data.scheduled_for_iso?.trim() || null,
            title: op.trade_reminder_data.title?.trim() || null,
            body: op.trade_reminder_data.body?.trim() || null,
          }
        : null;
      break;
    case "TRADE_UPDATE":
      base.trade_update_data = op.trade_update_data
        ? {
            ...op.trade_update_data,
            trade_ref: op.trade_update_data.trade_ref?.trim() || null,
            close_reason: op.trade_update_data.close_reason?.trim() || null,
            discard_reason: op.trade_update_data.discard_reason?.trim() || null,
            thesis_notes: op.trade_update_data.thesis_notes?.trim() || null,
            lesson_notes: op.trade_update_data.lesson_notes?.trim() || null,
          }
        : null;
      break;
    case "ROUTINE_LOG":
      base.routine_data = op.routine_data
        ? {
            sub_action: op.routine_data.sub_action ?? "SET_STATUS",
            item_ref: op.routine_data.item_ref?.trim() || null,
            status: op.routine_data.status ?? "done",
            notes: op.routine_data.notes?.trim() || null,
            new_habit_label: op.routine_data.new_habit_label?.trim() || null,
            new_habit_block: op.routine_data.new_habit_block ?? null,
            new_habit_description: op.routine_data.new_habit_description?.trim() || null,
          }
        : null;
      break;
    case "EXERCISE_LOG":
      base.exercise_data = op.exercise_data
        ? {
            minutes: op.exercise_data.minutes ?? null,
            circuit_done: Boolean(op.exercise_data.circuit_done),
            walk_only: Boolean(op.exercise_data.walk_only),
            rpe:
              op.exercise_data.rpe !== null && op.exercise_data.rpe !== undefined
                ? Math.max(1, Math.min(10, Math.round(op.exercise_data.rpe)))
                : 6,
            notes: op.exercise_data.notes?.trim() || null,
          }
        : null;
      break;
    case "WORK_SESSION":
      base.work_session_data = op.work_session_data
        ? {
            sub_action: op.work_session_data.sub_action ?? "LOG_SESSION",
            minutes: op.work_session_data.minutes ?? null,
            deliverable: op.work_session_data.deliverable?.trim() || null,
            notes: op.work_session_data.notes?.trim() || null,
            weekly_done: Boolean(op.work_session_data.weekly_done),
          }
        : null;
      break;
    case "JOURNAL_NOTE":
      base.journal_data = op.journal_data
        ? {
            gracias: op.journal_data.gracias?.trim() || null,
            verdad: op.journal_data.verdad?.trim() || null,
            manana_hare: op.journal_data.manana_hare?.trim() || null,
            weekly_notes: op.journal_data.weekly_notes?.trim() || null,
          }
        : null;
      break;
  }

  return base;
}

/**
 * Serializes compact hydrated domain context strictly at the tail of systemInstruction
 * so the static prefix remains cacheable.
 */
export function buildBosqueDynamicContextLines(params: {
  catalogs: AgentContextCatalogs;
  nowIso: string;
  clientTimezoneOffsetMin: number;
  recentCheckinsLines: string[];
  recentExerciseLines: string[];
  recentWorkLines: string[];
  weeklyGoalLine: string | null;
  recentJournalLines: string[];
  activeBookTitles: string[];
}): string[] {
  const { catalogs } = params;
  const lines: string[] = [
    `TODAY_DATE: ${catalogs.today}`,
    `CURRENT_TIME_UTC: ${params.nowIso}`,
    `CLIENT_TZ_OFFSET_MIN_FROM_UTC: ${params.clientTimezoneOffsetMin} (positive means west of UTC, e.g. 360 = UTC-6)`,
    `RISK_RULES: max_risk_per_trade=$${catalogs.maxRiskPerTradeUsd.toFixed(0)} | cool_off_active=${catalogs.coolOffActive}${catalogs.coolOffReason ? ` (${catalogs.coolOffReason})` : ""}`,
  ];

  const planned = catalogs.trades.filter((t) => t.status === "PLANNED");
  const open = catalogs.trades.filter((t) => t.status === "OPEN");
  const recentHistory = catalogs.trades.filter(
    (t) => t.status === "CLOSED" || t.status === "DISCARDED"
  );

  lines.push(
    planned.length > 0
      ? `SAVED_TICKETS (PLANNED):\n${planned
          .map(
            (t) =>
              `- [${t.id.slice(0, 8)}] ${t.symbol} ${t.strikeLabel} (${t.strategyType}, ${t.horizon}) · LimitMid $${t.entryLimitMid.toFixed(2)} · Stop ${t.invalidationUnderlyingPrice ? `$${t.invalidationUnderlyingPrice.toFixed(2)}` : "pending"} · ${t.dteAtDecision} DTE${t.expirationDate ? ` (${t.expirationDate})` : ""}${t.thesisNotes ? ` · "${t.thesisNotes}"` : ""}`
          )
          .join("\n")}`
      : "SAVED_TICKETS (PLANNED): none"
  );

  lines.push(
    open.length > 0
      ? `OPEN_TRADES:\n${open
          .map(
            (t) =>
              `- [${t.id.slice(0, 8)}] ${t.symbol} ${t.strikeLabel} (${t.strategyType}, ${t.horizon}) · ${t.contractsOpened} cts @ $${(t.entryFillPrice ?? t.entryLimitMid).toFixed(2)} · Stop ${t.invalidationUnderlyingPrice ? `$${t.invalidationUnderlyingPrice.toFixed(2)}` : "—"} · PT40/50 $${t.partialTargetPrice40?.toFixed(2) ?? "—"}/$${t.partialTargetPrice50?.toFixed(2) ?? "—"} · PartialTaken=${t.partialTaken} · LastCheck=${t.lastCheckedOptionPrice !== null ? `$${t.lastCheckedOptionPrice.toFixed(2)}` : "none"} · ${t.dteAtDecision} DTE`
          )
          .join("\n")}`
      : "OPEN_TRADES: none"
  );

  if (recentHistory.length > 0) {
    lines.push(
      `RECENT_CLOSED_OR_DISCARDED:\n${recentHistory
        .slice(0, 6)
        .map(
          (t) =>
            `- [${t.id.slice(0, 8)}] ${t.symbol} ${t.strikeLabel} (${t.status})${t.realizedPnlUsd !== null ? ` PnL $${t.realizedPnlUsd.toFixed(2)}` : ""}`
        )
        .join("\n")}`
    );
  }

  lines.push(
    catalogs.alerts.length > 0
      ? `ACTIVE_REMINDERS_AND_ALERTS:\n${catalogs.alerts
          .slice(0, 20)
          .map((a) => `- [${a.alertType}|${a.status}] @ ${a.scheduledFor} · ${a.title}`)
          .join("\n")}`
      : "ACTIVE_REMINDERS_AND_ALERTS: none"
  );

  if (params.recentCheckinsLines.length > 0) {
    lines.push(`RECENT_PROFITABILITY_CHECKINS:\n${params.recentCheckinsLines.join("\n")}`);
  }

  lines.push(
    `TODAY_ROUTINES_AND_PILLARS:\n${catalogs.routineItems
      .map((r) => `- ${r.key} ("${r.label}", block=${r.block}): ${r.todayStatus}`)
      .join("\n")}`
  );

  if (params.recentExerciseLines.length > 0) {
    lines.push(`RECENT_EXERCISE_7D:\n${params.recentExerciseLines.join("\n")}`);
  }
  if (params.weeklyGoalLine) {
    lines.push(`WEEKLY_WORK_GOAL: ${params.weeklyGoalLine}`);
  }
  if (params.recentWorkLines.length > 0) {
    lines.push(`RECENT_WORK_SESSIONS_7D:\n${params.recentWorkLines.join("\n")}`);
  }
  if (params.recentJournalLines.length > 0) {
    lines.push(`RECENT_JOURNAL:\n${params.recentJournalLines.join("\n")}`);
  }
  if (params.activeBookTitles.length > 0) {
    lines.push(`ACTIVE_BOOKS: ${params.activeBookTitles.join(" | ")}`);
  }

  return lines;
}
