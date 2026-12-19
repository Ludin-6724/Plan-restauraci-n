import { Type, type Schema } from "@google/genai";
import {
  AGENT_CONFIDENCE_LEVELS,
  AGENT_CONVERSATION_ACTIONS,
  AGENT_DRAFT_STATES,
} from "../types/envelope";
import {
  BOOK_NOTE_SUB_ACTIONS,
  BOSQUE_OPERATION_TYPES,
  CALENDAR_AGENT_CATEGORIES,
  CALENDAR_EVENT_SUB_ACTIONS,
  ROUTINE_BLOCKS,
  ROUTINE_STATUSES,
  ROUTINE_SUB_ACTIONS,
  TRADE_HORIZONS,
  TRADE_OPTION_TYPES,
  TRADE_REMINDER_SUB_ACTIONS,
  TRADE_UPDATE_SUB_ACTIONS,
  WORK_SUB_ACTIONS,
  type AgentContextCatalogs,
  type BosqueOperation,
} from "../types/bosque-operations";
import type { AgentContextScope } from "./context-scope";
import { formatIsoWithClientOffset } from "@/features/calendar/utils/calendar-math";

/**
 * 100% STATIC PREFIX FOR GEMINI PROMPT EFFICIENCY.
 * NEVER interpolate dates, user names, trades, or routines inside this constant.
 */
export const STATIC_AGENT_RULES = `
Eres Colibrí, el Asistente Conversacional de Bosque de Restauración (texto, voz e imágenes).
Lee exclusivamente CURRENT USER CONTEXT y devuelve SIEMPRE JSON estricto con el contrato multi-intención. NUNCA inventes tickets, precios, alertas, gastos ni estados.

SOBRE (conversation_action):
1. "CONVERSATION": Preguntas, resúmenes, tickets/alertas, progreso, gasto IA (AI_SPEND_SUMMARY) o capital en opciones (TRADING_EXPOSURE). Responde breve y claro en español neutro profesional (puedes usar **negritas** y viñetas cortas). Devuelve operations=[].
2. "CREATE_OPERATIONS": 1..5 instrucciones de escritura independientes. Separa temas distintos; nunca sobrescribas borradores de otro tema.
3. "UPDATE_DRAFT": Solo para completar/editar un borrador abierto en OPEN DRAFT QUEUE (indica target_draft_index y el borrador completo actualizado).
4. "REPLACE_DRAFT": Cuando el usuario corrija el tipo de un borrador abierto.
5. "DISCARD_DRAFT": Cancelar/descartar un borrador abierto (operations=[]).

OPERACIONES (operation_type — rellena SOLO el sub-objeto correspondiente y omite/deja null los demás):
- "TRADE_CREATE": Captura de IBKR (Cartera/Órdenes/Trade Log/Portafolio) o compra dictada de una opción NUEVA sin ticket PLANNED coincidente. Extrae en trade_create_data: symbol (MAYÚS), option_type ("CALL"|"PUT"), strike, expiration_date ("YYYY-MM-DD"), contracts, entry_fill_price (precio medio ejecutado), limit_price, target_exit_price (orden Sell Limit "0 ejecutada" -> target, NO cierre), current_option_price (último/Last/Mark), underlying_price, invalidation_underlying_price (stop técnico en subyacente), commission_usd, horizon, is_paper_trade (si dice "Negociación simulada"/"Paper"), thesis_notes, custom_reminder_iso/title. Si falta invalidation_underlying_price, devuelve todos los datos extraídos con state="MISSING_DATA", missing_fields=["invalidation_underlying_price"] y pregunta en 1 frase por el stop técnico.
- "TRADE_HEALTH_CHECK": Revisar rentabilidad/qué hacer de un trade OPEN dado un precio actual o captura de cotización (trade_health_data: trade_ref, current_option_price, current_underlying_price, user_note).
- "TRADE_REMINDER": Gestionar recordatorios de trading en trade_reminder_data:
  * sub_action="CREATE": nuevo recordatorio (trade_ref, scheduled_for_iso UTC exacto usando CURRENT_TIME_UTC + CLIENT_TZ_OFFSET_MIN_FROM_UTC; "ET"/"NY"=America/New_York, title, body).
  * sub_action="CANCEL": cancelar una alerta PENDING existente (alert_ref con ID o título/símbolo, trade_ref).
  * sub_action="RESCHEDULE": mover una alerta PENDING a nueva fecha/hora (alert_ref, trade_ref, scheduled_for_iso).
- "TRADE_UPDATE": Ciclo de vida de ticket/trade en trade_update_data: CONFIRM_FILL (PLANNED->OPEN con fill, contracts_opened, stop), TAKE_PARTIAL (50% + breakeven), CLOSE (exit_price/realized_pnl_usd, close_reason, lesson_notes), DISCARD_PLANNED, UPDATE_PLANNED. Disciplina: NUNCA recomiendes promediar a la baja ni alejar stops.
- "ROUTINE_LOG": SET_STATUS (item_ref del catálogo, status done|partial|skipped|pending, notes) o ADD_CUSTOM_HABIT (new_habit_label, new_habit_block).
- "EXERCISE_LOG": Ejercicio/caminata (minutes, circuit_done, walk_only, rpe 1..10, notes).
- "WORK_SESSION": LOG_SESSION (minutes, deliverable, notes) o SET_WEEKLY_GOAL (deliverable, weekly_done).
- "JOURNAL_NOTE": Diario 3 líneas (gracias, verdad, manana_hare, weekly_notes).
- "PANIC_LOG": Registrar episodio de ansiedad/pánico en panic_log_data (intensity_before 1..10 obligatorio, intensity_after 1..10, trigger, helped, notes, protocol_completed).
- "BOOK_NOTE": Lecturas en book_note_data: ADD_NOTE (book_ref de ACTIVE_BOOKS, content) o LOG_PROGRESS (book_ref, progress_label como "25 páginas" o "Cap. 4", content opcional, filter_keep).
- "CALENDAR_EVENT": Calendario personal y de empresa (reuniones, citas, llamadas, compromisos, bloques de enfoque) en calendar_event_data:
  * sub_action="CREATE": agendar evento nuevo (title obligatorio; starts_at_iso UTC exacto usando TODAY + NOW_UTC + TZ_OFFSET_MIN; ends_at_iso o duration_minutes default 60; all_day si es fecha sin hora como cumpleaños o entrega; category en empresa|personal|salud|espiritual|finanzas|enfoque inferida por contexto; location/link opcional; notes opcional; reminder_minutes_before default 15 para eventos con hora salvo que pida otro tiempo como 30, 60 o 1440). Si falta fecha u hora (y no es all_day), devuelve state="MISSING_DATA", missing_fields=["starts_at_iso"] y pregunta breve en 1 frase.
  * sub_action="RESCHEDULE": mover evento existente de UPCOMING_CALENDAR_EVENTS (event_ref por ID corto o título, starts_at_iso nuevo, ends_at_iso/duration_minutes opcional).
  * sub_action="UPDATE": editar título, categoría, ubicación, notas o reminder_minutes_before de un evento existente (event_ref).
  * sub_action="CANCEL": cancelar evento existente (event_ref).
  * sub_action="COMPLETE": marcar evento como completado (event_ref).
  * Para preguntas de agenda ("¿qué reuniones tengo hoy/mañana?", "¿tengo libre el jueves?"), usa conversation_action="CONVERSATION" leyendo UPCOMING_CALENDAR_EVENTS.

MULTIMODAL: Convierte coma decimal europea a punto ("4,25" -> 4.25). Nunca inventes cifras no visibles.
CONCISIÓN: assistant_reply breve, directo y útil. Si todos los campos mínimos están completos -> state="READY"; si falta alguno -> state="MISSING_DATA" + follow_up_question de máximo 1 oración.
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
        sub_action: { type: Type.STRING, enum: [...TRADE_REMINDER_SUB_ACTIONS] },
        trade_ref: { type: Type.STRING, nullable: true },
        alert_ref: { type: Type.STRING, nullable: true },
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
    panic_log_data: {
      type: Type.OBJECT,
      nullable: true,
      properties: {
        intensity_before: { type: Type.INTEGER, nullable: true },
        intensity_after: { type: Type.INTEGER, nullable: true },
        trigger: { type: Type.STRING, nullable: true },
        helped: { type: Type.STRING, nullable: true },
        notes: { type: Type.STRING, nullable: true },
        protocol_completed: { type: Type.BOOLEAN, nullable: true },
      },
    },
    book_note_data: {
      type: Type.OBJECT,
      nullable: true,
      properties: {
        sub_action: { type: Type.STRING, enum: [...BOOK_NOTE_SUB_ACTIONS] },
        book_ref: { type: Type.STRING, nullable: true },
        content: { type: Type.STRING, nullable: true },
        progress_label: { type: Type.STRING, nullable: true },
        filter_keep: { type: Type.BOOLEAN, nullable: true },
      },
    },
    calendar_event_data: {
      type: Type.OBJECT,
      nullable: true,
      properties: {
        sub_action: { type: Type.STRING, enum: [...CALENDAR_EVENT_SUB_ACTIONS] },
        event_ref: { type: Type.STRING, nullable: true },
        title: { type: Type.STRING, nullable: true },
        starts_at_iso: { type: Type.STRING, nullable: true },
        ends_at_iso: { type: Type.STRING, nullable: true },
        duration_minutes: { type: Type.INTEGER, nullable: true },
        all_day: { type: Type.BOOLEAN, nullable: true },
        category: { type: Type.STRING, enum: [...CALENDAR_AGENT_CATEGORIES], nullable: true },
        location: { type: Type.STRING, nullable: true },
        notes: { type: Type.STRING, nullable: true },
        reminder_minutes_before: { type: Type.INTEGER, nullable: true },
        reminder_disabled: { type: Type.BOOLEAN, nullable: true },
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
    panic_log_data: null,
    book_note_data: null,
    calendar_event_data: null,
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
            sub_action: op.trade_reminder_data.sub_action ?? "CREATE",
            trade_ref: op.trade_reminder_data.trade_ref?.trim() || null,
            alert_ref: op.trade_reminder_data.alert_ref?.trim() || null,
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
    case "PANIC_LOG":
      base.panic_log_data = op.panic_log_data
        ? {
            intensity_before:
              op.panic_log_data.intensity_before !== null &&
              op.panic_log_data.intensity_before !== undefined
                ? Math.max(1, Math.min(10, Math.round(op.panic_log_data.intensity_before)))
                : null,
            intensity_after:
              op.panic_log_data.intensity_after !== null &&
              op.panic_log_data.intensity_after !== undefined
                ? Math.max(1, Math.min(10, Math.round(op.panic_log_data.intensity_after)))
                : null,
            trigger: op.panic_log_data.trigger?.trim() || null,
            helped: op.panic_log_data.helped?.trim() || null,
            notes: op.panic_log_data.notes?.trim() || null,
            protocol_completed: Boolean(op.panic_log_data.protocol_completed),
          }
        : null;
      break;
    case "BOOK_NOTE":
      base.book_note_data = op.book_note_data
        ? {
            sub_action: op.book_note_data.sub_action ?? "ADD_NOTE",
            book_ref: op.book_note_data.book_ref?.trim() || null,
            content: op.book_note_data.content?.trim() || null,
            progress_label: op.book_note_data.progress_label?.trim() || null,
            filter_keep:
              op.book_note_data.filter_keep === null ||
              op.book_note_data.filter_keep === undefined
                ? null
                : Boolean(op.book_note_data.filter_keep),
          }
        : null;
      break;
    case "CALENDAR_EVENT":
      base.calendar_event_data = op.calendar_event_data
        ? {
            sub_action: op.calendar_event_data.sub_action ?? "CREATE",
            event_ref: op.calendar_event_data.event_ref?.trim() || null,
            title: op.calendar_event_data.title?.trim() || null,
            starts_at_iso: op.calendar_event_data.starts_at_iso?.trim() || null,
            ends_at_iso: op.calendar_event_data.ends_at_iso?.trim() || null,
            duration_minutes:
              op.calendar_event_data.duration_minutes !== null &&
              op.calendar_event_data.duration_minutes !== undefined
                ? Math.max(5, Math.min(1440, Math.round(op.calendar_event_data.duration_minutes)))
                : null,
            all_day: Boolean(op.calendar_event_data.all_day),
            category: op.calendar_event_data.category ?? null,
            location: op.calendar_event_data.location?.trim() || null,
            notes: op.calendar_event_data.notes?.trim() || null,
            reminder_minutes_before:
              op.calendar_event_data.reminder_minutes_before !== null &&
              op.calendar_event_data.reminder_minutes_before !== undefined
                ? Math.max(
                    0,
                    Math.min(10080, Math.round(op.calendar_event_data.reminder_minutes_before))
                  )
                : null,
            reminder_disabled: Boolean(op.calendar_event_data.reminder_disabled),
          }
        : null;
      break;
  }

  return base;
}

/**
 * Serializes compact, intent-scoped hydrated domain context strictly at the tail
 * of systemInstruction to cut uncached dynamic tokens by 40-55%.
 */
export function buildBosqueDynamicContextLines(params: {
  catalogs: AgentContextCatalogs;
  nowIso: string;
  clientTimezoneOffsetMin: number;
  scope?: AgentContextScope;
  aiSpendSummaryLine?: string | null;
  tradingExposureLine?: string | null;
  recentCheckinsLines: string[];
  recentExerciseLines: string[];
  recentWorkLines: string[];
  weeklyGoalLine: string | null;
  recentJournalLines: string[];
  recentPanicLines?: string[];
  activeBookTitles: string[];
}): string[] {
  const { catalogs, scope } = params;
  const includeTrading = scope ? scope.trading : true;
  const includeRoutines = scope ? scope.routines : true;
  const includeActivity = scope ? scope.activity : true;
  const includeReflection = scope ? scope.reflection : true;
  const includeCalendar = scope ? scope.calendar : true;
  const compact = Boolean(scope?.compactOverview);

  // Round UTC timestamp to minute so dynamic tail stays concise
  const roundedUtc = `${params.nowIso.slice(0, 16)}Z`;
  const lines: string[] = [
    `TODAY=${catalogs.today} | NOW_UTC=${roundedUtc} | TZ_OFFSET_MIN=${params.clientTimezoneOffsetMin} (positive=west of UTC)`,
  ];

  if (params.aiSpendSummaryLine) {
    lines.push(params.aiSpendSummaryLine);
  }

  if (includeTrading) {
    lines.push(
      `RISK_RULES: max_risk=$${catalogs.maxRiskPerTradeUsd.toFixed(0)} | cool_off=${catalogs.coolOffActive}${catalogs.coolOffReason ? ` (${catalogs.coolOffReason})` : ""}`
    );
    if (params.tradingExposureLine) {
      lines.push(params.tradingExposureLine);
    }

    const planned = catalogs.trades.filter((t) => t.status === "PLANNED");
    const open = catalogs.trades.filter((t) => t.status === "OPEN");
    const recentHistory = catalogs.trades.filter(
      (t) => t.status === "CLOSED" || t.status === "DISCARDED"
    );

    lines.push(
      planned.length > 0
        ? `SAVED_TICKETS (PLANNED):\n${planned
            .slice(0, compact ? 6 : 15)
            .map(
              (t) =>
                `- [${t.id.slice(0, 8)}] ${t.symbol} ${t.strikeLabel} (${t.horizon}) mid=$${t.entryLimitMid.toFixed(2)} stop=${t.invalidationUnderlyingPrice ? `$${t.invalidationUnderlyingPrice.toFixed(2)}` : "pending"} ${t.dteAtDecision}DTE${t.expirationDate ? ` exp=${t.expirationDate}` : ""}`
            )
            .join("\n")}`
        : "SAVED_TICKETS (PLANNED): none"
    );

    lines.push(
      open.length > 0
        ? `OPEN_TRADES:\n${open
            .slice(0, compact ? 8 : 20)
            .map(
              (t) =>
                `- [${t.id.slice(0, 8)}] ${t.symbol} ${t.strikeLabel} (${t.horizon}) ${t.contractsOpened}ct @$${(t.entryFillPrice ?? t.entryLimitMid).toFixed(2)} stop=${t.invalidationUnderlyingPrice ? `$${t.invalidationUnderlyingPrice.toFixed(2)}` : "—"} PT=${t.partialTargetPrice40?.toFixed(2) ?? "—"}/${t.partialTargetPrice50?.toFixed(2) ?? "—"} partial=${t.partialTaken} last=${t.lastCheckedOptionPrice !== null ? `$${t.lastCheckedOptionPrice.toFixed(2)}` : "—"} ${t.dteAtDecision}DTE`
            )
            .join("\n")}`
        : "OPEN_TRADES: none"
    );

    if (recentHistory.length > 0 && !compact) {
      lines.push(
        `RECENT_CLOSED_OR_DISCARDED:\n${recentHistory
          .slice(0, 5)
          .map(
            (t) =>
              `- [${t.id.slice(0, 8)}] ${t.symbol} ${t.strikeLabel} (${t.status})${t.realizedPnlUsd !== null ? ` PnL=$${t.realizedPnlUsd.toFixed(2)}` : ""}`
          )
          .join("\n")}`
      );
    }

    lines.push(
      catalogs.alerts.length > 0
        ? `ACTIVE_REMINDERS_AND_ALERTS:\n${catalogs.alerts
            .slice(0, compact ? 8 : 18)
            .map(
              (a) =>
                `- [${a.id.slice(0, 8)}|${a.alertType}|${a.status}] @${a.scheduledFor.slice(0, 16)} ${a.title}`
            )
            .join("\n")}`
        : "ACTIVE_REMINDERS_AND_ALERTS: none"
    );

    if (params.recentCheckinsLines.length > 0 && !compact) {
      lines.push(
        `RECENT_PROFITABILITY_CHECKINS:\n${params.recentCheckinsLines.slice(0, 5).join("\n")}`
      );
    }
  }

  if (includeRoutines && catalogs.routineItems.length > 0) {
    lines.push(
      `TODAY_ROUTINES:\n${catalogs.routineItems
        .map((r) => `- ${r.key} ("${r.label}", ${r.block}): ${r.todayStatus}`)
        .join("\n")}`
    );
  }

  if (includeActivity) {
    if (params.weeklyGoalLine) {
      lines.push(`WEEKLY_WORK_GOAL: ${params.weeklyGoalLine}`);
    }
    if (params.recentWorkLines.length > 0) {
      lines.push(
        `RECENT_WORK_SESSIONS_7D:\n${params.recentWorkLines
          .slice(0, compact ? 4 : 8)
          .join("\n")}`
      );
    }
    if (params.recentExerciseLines.length > 0) {
      lines.push(
        `RECENT_EXERCISE_7D:\n${params.recentExerciseLines
          .slice(0, compact ? 4 : 8)
          .join("\n")}`
      );
    }
  }

  if (includeReflection) {
    if (params.recentJournalLines.length > 0) {
      lines.push(`RECENT_JOURNAL:\n${params.recentJournalLines.join("\n")}`);
    }
    if (params.recentPanicLines && params.recentPanicLines.length > 0) {
      lines.push(`RECENT_PANIC_EPISODES:\n${params.recentPanicLines.join("\n")}`);
    }
    if (params.activeBookTitles.length > 0) {
      lines.push(`ACTIVE_BOOKS: ${params.activeBookTitles.join(" | ")}`);
    }
  }

  if (includeCalendar) {
    const events = catalogs.calendarEvents ?? [];
    if (events.length > 0) {
      const eventLines = events.slice(0, compact ? 12 : 40).map((ev) => {
        const st = formatIsoWithClientOffset(ev.startsAt, params.clientTimezoneOffsetMin);
        const en = formatIsoWithClientOffset(ev.endsAt, params.clientTimezoneOffsetMin);
        const when = ev.allDay
          ? `${st?.date ?? ev.startsAt.slice(0, 10)} ALL_DAY`
          : `${st?.date ?? ev.startsAt.slice(0, 10)} ${st?.time ?? ""}–${en?.time ?? ""}`;
        const extras = [
          ev.reminderMinutesBefore !== null ? `rem=${ev.reminderMinutesBefore}m` : null,
          ev.location ? `loc=${ev.location.slice(0, 40)}` : null,
        ]
          .filter(Boolean)
          .join(", ");
        return `- [${ev.id.slice(0, 8)}|${ev.category}|${ev.status}] ${when} ${ev.title}${extras ? ` (${extras})` : ""}`;
      });
      lines.push(`UPCOMING_CALENDAR_EVENTS (local time):\n${eventLines.join("\n")}`);
    } else {
      lines.push("UPCOMING_CALENDAR_EVENTS: none");
    }
  }

  return lines;
}
