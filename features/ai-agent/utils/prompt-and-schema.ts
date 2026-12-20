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
import {
  buildLocalCalendarReferenceLine,
  extractSpanishDateTimeFallback,
  localDateTimeToUtcIso,
} from "./spanish-datetime-parser";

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
- "TRADE_REMINDER": EXCLUSIVAMENTE para alertas ligadas a un ticket/trade de opciones (ticker explícito como AAPL/NVDA/SPY o mención de trade/ticket). NUNCA uses TRADE_REMINDER para recordatorios personales o de empresa sin ticker; esos SIEMPRE van en CALENDAR_EVENT.
  * sub_action="CREATE": nuevo recordatorio de trade (trade_ref, local_date "YYYY-MM-DD" y local_time "HH:MM" 24h usando LOCAL_CALENDAR_REF; scheduled_for_iso opcional, title, body).
  * sub_action="CANCEL": cancelar una alerta PENDING existente (alert_ref con ID o título/símbolo, trade_ref).
  * sub_action="RESCHEDULE": mover una alerta PENDING a nueva fecha/hora (alert_ref, trade_ref, local_date, local_time).
- "TRADE_UPDATE": Ciclo de vida de ticket/trade en trade_update_data: CONFIRM_FILL (PLANNED->OPEN con fill, contracts_opened, stop), TAKE_PARTIAL (50% + breakeven), CLOSE (exit_price/realized_pnl_usd, close_reason, lesson_notes), DISCARD_PLANNED, UPDATE_PLANNED. Disciplina: NUNCA recomiendes promediar a la baja ni alejar stops.
- "ROUTINE_LOG": SET_STATUS (item_ref del catálogo, status done|partial|skipped|pending, notes) o ADD_CUSTOM_HABIT (new_habit_label, new_habit_block).
- "EXERCISE_LOG": Ejercicio/caminata (minutes, circuit_done, walk_only, rpe 1..10, notes).
- "WORK_SESSION": LOG_SESSION (minutes, deliverable, notes) o SET_WEEKLY_GOAL (deliverable, weekly_done).
- "JOURNAL_NOTE": Diario 3 líneas (gracias, verdad, manana_hare, weekly_notes).
- "PANIC_LOG": Registrar episodio de ansiedad/pánico en panic_log_data (intensity_before 1..10 obligatorio, intensity_after 1..10, trigger, helped, notes, protocol_completed).
- "BOOK_NOTE": Lecturas en book_note_data: ADD_NOTE (book_ref de ACTIVE_BOOKS, content) o LOG_PROGRESS (book_ref, progress_label como "25 páginas" o "Cap. 4", content opcional, filter_keep).
- "CALENDAR_EVENT": Calendario personal, de empresa Y TODOS los recordatorios generales sin ticker ("recuérdame este domingo a las 2 pm pagar la luz", "avísame mañana llamar a Juan", "agenda reunión con Danilo el martes a las 10am") en calendar_event_data:
  * sub_action="CREATE":
    - title obligatorio (conciso y limpio, ej. "Reunión con Danilo" o "Pagar la luz").
    - SIEMPRE rellena local_date ("YYYY-MM-DD") leyendo LOCAL_CALENDAR_REF y local_time ("HH:MM" formato 24h, ej. "14:00" para "2 pm"). NUNCA conviertas manualmente a UTC ni borres local_date si solo falta la hora.
    - Si es un recordatorio directo ("recuérdame...", "avísame..."): marca is_reminder=true, duration_minutes=30, reminder_minutes_before=0 (aviso a la hora exacta).
    - Si es una reunión/cita/bloque con hora: is_reminder=false, duration_minutes=60 (salvo que indique otra), reminder_minutes_before=15 (salvo que indique 30, 60 o 1440).
    - Si dio FECHA SIN HORA en un hito (cumpleaños, pago, entrega, vencimiento, o dice "todo el día"): all_day=true y state="READY".
    - Si dio FECHA SIN HORA en una reunión/cita/llamada: CONSERVA local_date, deja local_time=null, all_day=false, state="MISSING_DATA", missing_fields=["local_time"] y pregunta solo por la hora.
    - category en empresa|personal|salud|espiritual|finanzas|enfoque inferida por contexto.
  * sub_action="RESCHEDULE": mover evento existente de UPCOMING_CALENDAR_EVENTS (event_ref por ID corto o título, local_date y local_time nuevos).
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
      required: ["sub_action", "trade_ref", "alert_ref", "local_date", "local_time", "title"],
      properties: {
        sub_action: { type: Type.STRING, enum: [...TRADE_REMINDER_SUB_ACTIONS] },
        trade_ref: { type: Type.STRING, nullable: true },
        alert_ref: { type: Type.STRING, nullable: true },
        local_date: { type: Type.STRING, nullable: true, description: "YYYY-MM-DD" },
        local_time: { type: Type.STRING, nullable: true, description: "HH:MM 24h" },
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
      required: [
        "sub_action",
        "event_ref",
        "title",
        "local_date",
        "local_time",
        "duration_minutes",
        "all_day",
        "is_reminder",
        "category",
        "reminder_minutes_before",
      ],
      properties: {
        sub_action: { type: Type.STRING, enum: [...CALENDAR_EVENT_SUB_ACTIONS] },
        event_ref: { type: Type.STRING, nullable: true },
        title: { type: Type.STRING, nullable: true },
        local_date: { type: Type.STRING, nullable: true, description: "YYYY-MM-DD" },
        local_time: { type: Type.STRING, nullable: true, description: "HH:MM 24h" },
        duration_minutes: { type: Type.INTEGER, nullable: true },
        all_day: { type: Type.BOOLEAN, nullable: true },
        is_reminder: { type: Type.BOOLEAN, nullable: true },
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
export interface NormalizeOperationContext {
  rawMessage?: string;
  nowIso?: string;
  clientTimezoneOffsetMin?: number;
  knownTradeSymbols?: string[];
}

function sanitizeLocalDate(v: string | null | undefined): string | null {
  if (!v) return null;
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(v.trim());
  return m ? m[1]! : null;
}

function sanitizeLocalTime(v: string | null | undefined): string | null {
  if (!v) return null;
  const m = /^([01]?\d|2[0-3]):([0-5]\d)/.exec(v.trim());
  if (!m) return null;
  return `${String(Number(m[1])).padStart(2, "0")}:${m[2]}`;
}

export function normalizeBosqueOperation(
  op: BosqueOperation,
  fallbackToday: string,
  ctx?: NormalizeOperationContext
): BosqueOperation {
  const tzOffset = ctx?.clientTimezoneOffsetMin ?? 360;
  const nowIso = ctx?.nowIso ?? new Date().toISOString();
  const fallbackDt = ctx?.rawMessage
    ? extractSpanishDateTimeFallback({
        rawText: ctx.rawMessage,
        todayIso: fallbackToday,
        nowIso,
        clientTimezoneOffsetMin: tzOffset,
      })
    : null;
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
    case "TRADE_REMINDER": {
      const raw = op.trade_reminder_data;
      const sub = raw?.sub_action ?? "CREATE";
      const tradeRef = raw?.trade_ref?.trim() || null;
      const rawMsgHasTradeSymbol = Boolean(
        fallbackDt?.hasTradingSignal ||
          (tradeRef &&
            (ctx?.knownTradeSymbols ?? []).some((sym) =>
              tradeRef.toUpperCase().includes(sym.toUpperCase())
            ))
      );

      // Auto-rescue: general personal/business reminder mistakenly emitted as TRADE_REMINDER -> CALENDAR_EVENT
      if (raw && sub === "CREATE" && !rawMsgHasTradeSymbol && (!tradeRef || fallbackDt?.isReminderIntent)) {
        const localDate =
          sanitizeLocalDate(raw.local_date) ??
          fallbackDt?.localDate ??
          null;
        const localTime =
          sanitizeLocalTime(raw.local_time) ??
          fallbackDt?.localTime ??
          null;
        const computedStart =
          localDate && localTime
            ? localDateTimeToUtcIso(localDate, localTime, tzOffset)
            : raw.scheduled_for_iso?.trim() || null;
        const computedEnd = computedStart
          ? new Date(Date.parse(computedStart) + 30 * 60_000).toISOString()
          : null;

        base.operation_type = "CALENDAR_EVENT";
        base.date = localDate ?? validDate;
        base.calendar_event_data = {
          sub_action: "CREATE",
          event_ref: null,
          title: raw.title?.trim() || raw.body?.trim() || op.human_summary.trim(),
          local_date: localDate,
          local_time: localTime,
          starts_at_iso: computedStart,
          ends_at_iso: computedEnd,
          duration_minutes: 30,
          all_day: false,
          is_reminder: true,
          category: "personal",
          location: null,
          notes: raw.body?.trim() || null,
          reminder_minutes_before: 0,
          reminder_disabled: false,
        };
        break;
      }

      const remLocalDate =
        sanitizeLocalDate(raw?.local_date) ??
        (sub === "CREATE" || sub === "RESCHEDULE" ? fallbackDt?.localDate ?? null : null);
      const remLocalTime =
        sanitizeLocalTime(raw?.local_time) ??
        (sub === "CREATE" || sub === "RESCHEDULE" ? fallbackDt?.localTime ?? null : null);
      const remIso =
        remLocalDate && remLocalTime
          ? localDateTimeToUtcIso(remLocalDate, remLocalTime, tzOffset)
          : raw?.scheduled_for_iso?.trim() || null;

      base.trade_reminder_data = raw
        ? {
            sub_action: sub,
            trade_ref: tradeRef,
            alert_ref: raw.alert_ref?.trim() || null,
            local_date: remLocalDate,
            local_time: remLocalTime,
            scheduled_for_iso: remIso,
            title: raw.title?.trim() || null,
            body: raw.body?.trim() || null,
          }
        : null;
      break;
    }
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
    case "CALENDAR_EVENT": {
      const raw = op.calendar_event_data;
      if (!raw) {
        base.calendar_event_data = null;
        break;
      }
      const sub = raw.sub_action ?? "CREATE";
      const needsSchedule = sub === "CREATE" || sub === "RESCHEDULE";
      const isReminder = Boolean(raw.is_reminder || (sub === "CREATE" && fallbackDt?.isReminderIntent));

      // Extract local_date / local_time from LLM fields, existing ISO, or deterministic Spanish fallback
      const isoLocal = raw.starts_at_iso
        ? formatIsoWithClientOffset(raw.starts_at_iso, tzOffset)
        : null;
      let localDate =
        sanitizeLocalDate(raw.local_date) ??
        (needsSchedule ? fallbackDt?.localDate ?? null : null) ??
        isoLocal?.date ??
        null;
      let localTime =
        sanitizeLocalTime(raw.local_time) ??
        (needsSchedule ? fallbackDt?.localTime ?? null : null) ??
        (!raw.all_day && isoLocal?.time ? isoLocal.time : null);

      // If the user explicitly wrote a calendar date/time in rawMessage, prefer fallback when LLM omitted it
      if (needsSchedule && fallbackDt?.localDate && !sanitizeLocalDate(raw.local_date)) {
        localDate = fallbackDt.localDate;
      }
      if (needsSchedule && fallbackDt?.localTime && !sanitizeLocalTime(raw.local_time)) {
        localTime = fallbackDt.localTime;
      }

      const allDay = Boolean(raw.all_day || (sub === "CREATE" && !localTime && fallbackDt?.allDayHint));
      const durationMinutes =
        raw.duration_minutes !== null && raw.duration_minutes !== undefined
          ? Math.max(5, Math.min(1440, Math.round(raw.duration_minutes)))
          : isReminder
            ? 30
            : allDay
              ? 1440
              : 60;

      // Deterministic server-side Local -> UTC synthesis (never trust LLM UTC math when local_date + local_time exist)
      let startsAtIso: string | null = raw.starts_at_iso?.trim() || null;
      let endsAtIso: string | null = raw.ends_at_iso?.trim() || null;
      if (localDate && allDay) {
        startsAtIso = localDateTimeToUtcIso(localDate, "00:00", tzOffset);
        endsAtIso = localDateTimeToUtcIso(localDate, "23:59", tzOffset);
      } else if (localDate && localTime) {
        startsAtIso = localDateTimeToUtcIso(localDate, localTime, tzOffset);
        if (startsAtIso) {
          const startMs = Date.parse(startsAtIso);
          const explicitEndMs = endsAtIso ? Date.parse(endsAtIso) : Number.NaN;
          if (Number.isNaN(explicitEndMs) || explicitEndMs <= startMs) {
            endsAtIso = new Date(startMs + durationMinutes * 60_000).toISOString();
          }
        }
      } else if (needsSchedule) {
        // Never leave a half-baked or hallucinated ISO when time is genuinely missing
        startsAtIso = null;
        endsAtIso = null;
      }

      const reminderMinutes =
        raw.reminder_disabled
          ? null
          : raw.reminder_minutes_before !== null && raw.reminder_minutes_before !== undefined
            ? Math.max(0, Math.min(10080, Math.round(raw.reminder_minutes_before)))
            : isReminder
              ? 0
              : null;

      if (localDate) {
        base.date = localDate;
      }

      base.calendar_event_data = {
        sub_action: sub,
        event_ref: raw.event_ref?.trim() || null,
        title: raw.title?.trim() || null,
        local_date: localDate,
        local_time: allDay ? null : localTime,
        starts_at_iso: startsAtIso,
        ends_at_iso: endsAtIso,
        duration_minutes: durationMinutes,
        all_day: allDay,
        is_reminder: isReminder,
        category: raw.category ?? (isReminder ? "personal" : null),
        location: raw.location?.trim() || null,
        notes: raw.notes?.trim() || null,
        reminder_minutes_before: reminderMinutes,
        reminder_disabled: Boolean(raw.reminder_disabled),
      };
      break;
    }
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

  // Precomputed 14-day local weekday lookup table so Gemini never computes weekdays or UTC math mentally
  const roundedUtc = `${params.nowIso.slice(0, 16)}Z`;
  const lines: string[] = [
    buildLocalCalendarReferenceLine({
      todayIso: catalogs.today,
      nowIso: params.nowIso,
      clientTimezoneOffsetMin: params.clientTimezoneOffsetMin,
    }),
    `TODAY=${catalogs.today} | NOW_UTC=${roundedUtc}`,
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
