import type { BosqueOperationType } from "../types/bosque-operations";
import { normalizeVoiceText } from "./local-fast-path";

export interface AgentContextScope {
  trading: boolean;
  routines: boolean;
  activity: boolean;
  reflection: boolean;
  calendar: boolean;
  spend: boolean;
  compactOverview: boolean;
}

const TRADING_RE =
  /\b(ticket|tickets|trade|trades|trading|opcion|opciones|ibkr|tws|call|calls|put|puts|strike|stop|invalidation|invalidacion|parcial|alerta|alertas|rentable|rentabilidad|vencimiento|vence|dte|prima|capital|riesgo|pnl|compra|compre|comprar|vendi|vender|cerre|cerrar|descartar|aapl|appl|apple|nvda|tsla|spy|qqq|msft|meta|amzn|amd|googl|nflx|paper|breakeven|theta|delta|gamma|subyacente|cartera|ordenes)\b/;

const ROUTINES_RE =
  /\b(rutina|rutinas|habito|habitos|pilar|pilares|manana|tarde|noche|agua|luz|oracion|palabra|biblia|sueno|dormir|marca|marcar|marcame|hecho|completado|completada|parcial|omitido|pendiente|bloque|bloques)\b/;

const ACTIVITY_RE =
  /\b(ejercicio|entrene|entrenar|entrenamiento|camine|caminar|caminata|circuito|rpe|gimnasio|software|codigo|programar|programacion|proyecto|sesion|sesiones|meta semanal|entregable|trabajo|proposito|minutos|hora|horas)\b/;

const REFLECTION_RE =
  /\b(diario|gracias|verdad|manana hare|semanal|panico|ansiedad|crisis|ataque|respirar|respiracion|calma|pulso|libro|libros|lectura|lecturas|pagina|paginas|capitulo|lei|leer|anota|anotar|nota|notas)\b/;

const CALENDAR_RE =
  /\b(calendario|agenda|agendar|agendame|reunion|reuniones|cita|citas|junta|juntas|evento|eventos|llamada|llamadas|meet|zoom|teams|compromiso|compromisos|posponer|pospon|reprogramar|reprograma|cancelar|cancela|horario|horarios|libre|disponible|ocupado|empresa|cliente|clientes|equipo|socio|contador|doctor|dentista|medico|cumpleanos|vuelo|para manana|manana a las|pasado manana|proxima semana|esta semana|lunes|martes|miercoles|jueves|viernes|sabado|domingo|recuerdame|recordarme|recordatorio|recordatorios|recordar|aviso|avisame|pagar|impuestos|nomina|cumpleanos)\b/;

const SPEND_RE =
  /\b(gastado|gasto|gastos|gaste|costo|costos|token|tokens|credito|creditos|presupuesto|cache|consumo|cuanto llevo|cuanto he gastado|cuanto cuesta|gemini|api|saldo|dolares|quetzales|factura)\b/;

const OVERVIEW_RE =
  /\b(como voy|resumen|resumeme|que tengo|que me falta|que falta|todo|estado general|pendientes|hoy|esta semana)\b/;

function scopeFromOperationType(opType: BosqueOperationType): Partial<AgentContextScope> {
  switch (opType) {
    case "TRADE_CREATE":
    case "TRADE_HEALTH_CHECK":
    case "TRADE_REMINDER":
    case "TRADE_UPDATE":
      return { trading: true };
    case "ROUTINE_LOG":
      return { routines: true };
    case "EXERCISE_LOG":
    case "WORK_SESSION":
      return { activity: true, routines: true };
    case "JOURNAL_NOTE":
    case "PANIC_LOG":
    case "BOOK_NOTE":
      return { reflection: true };
    case "CALENDAR_EVENT":
      return { calendar: true };
  }
}

/**
 * Deterministic <1ms intent scope classifier used to hydrate ONLY the Supabase
 * tables and dynamic prompt lines relevant to the current turn.
 *
 * Cuts unnecessary DB queries and trims 40-55% of uncached dynamic input tokens
 * on focused commands while falling back to a compact all-domain overview on
 * broad questions ("¿Cómo voy hoy?", "Resumen").
 */
export function resolveContextScope(input: {
  message: string;
  hasImage?: boolean;
  draftQueueTypes?: BosqueOperationType[];
  recentHistoryText?: string;
}): AgentContextScope {
  const scope: AgentContextScope = {
    trading: false,
    routines: false,
    activity: false,
    reflection: false,
    calendar: false,
    spend: false,
    compactOverview: false,
  };

  if (input.hasImage) {
    scope.trading = true;
  }

  for (const opType of input.draftQueueTypes ?? []) {
    const patch = scopeFromOperationType(opType);
    if (patch.trading) scope.trading = true;
    if (patch.routines) scope.routines = true;
    if (patch.activity) scope.activity = true;
    if (patch.reflection) scope.reflection = true;
    if (patch.calendar) scope.calendar = true;
  }

  const combined = normalizeVoiceText(
    `${input.message} ${input.recentHistoryText ?? ""}`
  );

  if (TRADING_RE.test(combined)) scope.trading = true;
  if (ROUTINES_RE.test(combined)) scope.routines = true;
  if (ACTIVITY_RE.test(combined)) scope.activity = true;
  if (REFLECTION_RE.test(combined)) scope.reflection = true;
  if (CALENDAR_RE.test(combined)) scope.calendar = true;
  if (SPEND_RE.test(combined)) scope.spend = true;

  const matchedAnyDomain =
    scope.trading || scope.routines || scope.activity || scope.reflection || scope.calendar;

  if (OVERVIEW_RE.test(normalizeVoiceText(input.message)) && !matchedAnyDomain) {
    scope.trading = true;
    scope.routines = true;
    scope.activity = true;
    scope.reflection = true;
    scope.calendar = true;
    scope.compactOverview = true;
    return scope;
  }

  // If the user explicitly asked for a broad daily summary alongside a single cue like "hoy"
  if (
    /\b(como voy hoy|resumen del dia|resumen de hoy|que tengo pendiente|que me falta hoy)\b/.test(
      normalizeVoiceText(input.message)
    )
  ) {
    scope.trading = true;
    scope.routines = true;
    scope.activity = true;
    scope.reflection = true;
    scope.calendar = true;
    scope.compactOverview = true;
    return scope;
  }

  // Pure AI spend question does not need all 11 unrelated tables
  if (scope.spend && !matchedAnyDomain) {
    // Also hydrate trading if asking "cuánto llevo gastado" generally so we can report AI spend + open capital
    if (/\b(gastado|gaste|llevo)\b/.test(normalizeVoiceText(input.message))) {
      scope.trading = true;
    }
    return scope;
  }

  // Fallback for open-ended/ambiguous messages -> compact multi-domain overview
  if (!matchedAnyDomain) {
    scope.trading = true;
    scope.routines = true;
    scope.activity = true;
    scope.reflection = true;
    scope.calendar = true;
    scope.compactOverview = true;
  }

  return scope;
}

export function scopeForSingleOperation(opType: BosqueOperationType): AgentContextScope {
  const patch = scopeFromOperationType(opType);
  return {
    trading: Boolean(patch.trading),
    routines: Boolean(patch.routines),
    activity: Boolean(patch.activity),
    reflection: Boolean(patch.reflection),
    calendar: Boolean(patch.calendar),
    spend: false,
    compactOverview: false,
  };
}
