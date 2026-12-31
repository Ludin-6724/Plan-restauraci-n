import type { BosqueOperationType } from "../types/bosque-operations";
import { normalizeVoiceText } from "./local-fast-path";

export interface AgentContextScope {
  trading: boolean;
  routines: boolean;
  activity: boolean;
  reflection: boolean;
  calendar: boolean;
  responsibilities: boolean;
  palabra: boolean;
  partner: boolean;
  settings: boolean;
  progress: boolean;
  spend: boolean;
  finance: boolean;
  compactOverview: boolean;
}

const TRADING_RE =
  /\b(ticket|tickets|trade|trades|trading|opcion|opciones|ibkr|tws|call|calls|put|puts|strike|stop|invalidation|invalidacion|parcial|alerta|alertas|rentable|rentabilidad|vencimiento|vence|dte|prima|capital de riesgo|capital trading|riesgo|pnl|compra|compre|comprar|vendi|vender|cerre|cerrar|descartar|aapl|appl|apple|nvda|tsla|spy|qqq|msft|meta|amzn|amd|googl|nflx|paper|breakeven|theta|delta|gamma|subyacente|cartera|ordenes)\b/;

const ROUTINES_RE =
  /\b(rutina|rutinas|habito|habitos|pilar|pilares|manana|tarde|noche|agua|luz|oracion|sueno|dormir|marca|marcar|marcame|hecho|completado|completada|parcial|omitido|pendiente|bloque|bloques|santuario|ritual|cierre del dia|arranque)\b/;

const ACTIVITY_RE =
  /\b(ejercicio|entrene|entrenar|entrenamiento|camine|caminar|caminata|circuito|rpe|gimnasio|calistenia|mtb|bici|bicicleta|ciclismo|ciclista|ciclistica|rodada|rodadas|sendero|trail|desnivel|km|kilometros|strava|garmin|wahoo|komoot|polar|suunto|ppm|bpm|kcal|calorias|velocidad media|tiempo en movimiento|peso|kilos|kg|libras|lb|pesaje|cuerpo|fisico|fisicamente|dominadas|flexiones|fondos|plancha|movilidad|estiramiento|competencia|carrera|maraton|gran fondo|tapering|progresion|progresiones|software|codigo|programar|programacion|proyecto|sesion|sesiones|meta semanal|entregable|trabajo|proposito|minutos|hora|horas)\b/;

const REFLECTION_RE =
  /\b(diario|gracias|verdad|verdades|afirmacion|afirmaciones|manana hare|semanal|panico|ansiedad|crisis|ataque|respirar|respiracion|calma|pulso|libro|libros|lectura|lecturas|pagina|paginas|capitulo|lei|leer|anota|anotar|nota|notas|cita de libro|cierre)\b/;

const CALENDAR_RE =
  /\b(calendario|agenda|agendar|agendame|reunion|reuniones|cita|citas|junta|juntas|evento|eventos|llamadas|(?:una|mi|la|tengo|agendar|programar|hacer)\s+llamada|llamada\s+(?:con|telef|a\s+las|de\s+trabajo)|meet|zoom|teams|compromiso|compromisos|posponer|pospon|reprogramar|reprograma|cancelar|cancela|horario|horarios|libre|disponible|ocupado|empresa|cliente|clientes|equipo|socio|contador|doctor|dentista|medico|cumpleanos|vuelo|para manana|manana a las|pasado manana|proxima semana|esta semana|lunes|martes|miercoles|jueves|viernes|sabado|domingo|recuerdame|recordarme|recordatorio|recordatorios|recordar|aviso|avisame|pagar|impuestos|nomina|todos los|cada semana|diario|recurrente)\b/;

const RESPONSIBILITIES_RE =
  /\b(responsabilidad|responsabilidades|cosas por hacer|por hacer|tarea|tareas|mis pendientes|pendientes de hoy|pendientes de la semana|pendientes del mes|de la temporada|que tengo que hacer|que debo hacer|que me toca hacer|tengo por hacer)\b/;

const RESPONSIBILITIES_EXPLICIT_RE =
  /\b(responsabilidad|responsabilidades|cosas por hacer|por hacer|tarea|tareas|de la temporada|que tengo que hacer|que debo hacer|que me toca hacer|tengo por hacer)\b/;

const PALABRA_RE =
  /\b(palabra|biblia|biblico|predica|predicas|sermon|sermones|bosquejo|versiculo|versiculos|pasaje|pasajes|escritura|devocional|mateo|marcos|lucas|juan|hechos|romanos|corintios|galatas|efesios|filipenses|colosenses|tesalonicenses|timoteo|tito|filemon|hebreos|santiago|pedro|judas|apocalipsis|salmo|salmos|proverbios)\b/;

const PARTNER_RE =
  /\b(acompanante|acompanamiento|pareja|companero|companera|animo|animale|animar|nudge|empujon|visto bueno|ok a|verificar rutina|como va mi acompanante)\b/;

const SETTINGS_RE =
  /\b(notificacion|notificaciones|push|recordatorio matutino|santuario nocturno|horario de aviso|hora del recordatorio|cambiar hora de|desactivar recordatorio|activar recordatorio)\b/;

const PROGRESS_RE =
  /\b(puntaje|puntos|score|racha|fase|hitos|progreso|avance|tablero|estadisticas|como voy|resumen|resumeme|que tengo|que me falta|que falta|todo|estado general|pendientes|arranque del dia|cierre del dia|brief)\b/;

const SPEND_RE =
  /\b(token|tokens|credito|creditos|cache|gemini|api|ia)\b/;

const OPTIONS_TRADING_SPECIFIC_RE =
  /\b(ticket|tickets|trade|trades|trading|opcion|opciones|ibkr|tws|call|calls|put|puts|strike|invalidation|invalidacion|dte|prima|pnl|breakeven|theta|delta|gamma|subyacente)\b/;

const CALENDAR_EXPLICIT_RE =
  /\b(calendario|agenda|agendar|agendame|reunion|reuniones|cita|citas|junta|juntas|evento|eventos|llamadas|(?:una|mi|la|tengo|agendar|programar|hacer)\s+llamada|llamada\s+(?:con|telef|a\s+las|de\s+trabajo)|meet|zoom|teams|posponer|pospon|reprogramar|reprograma|horario|horarios|libre|disponible|ocupado|doctor|dentista|medico|cumpleanos|vuelo|recuerdame|recordarme|recordatorio|recordatorios|recordar|aviso|avisame)\b/;

const ACTIVITY_EXPLICIT_RE =
  /\b(ejercicio|entrene|entrenar|entrenamiento|camine|caminar|caminata|circuito|rpe|gimnasio|calistenia|mtb|bici|bicicleta|ciclismo|ciclista|ciclistica|rodada|rodadas|sendero|trail|desnivel|km|kilometros|strava|garmin|wahoo|komoot|polar|suunto|ppm|bpm|kcal|calorias|velocidad media|tiempo en movimiento|peso|kilos|kg|libras|lb|pesaje|cuerpo|fisico|fisicamente|dominadas|flexiones|fondos|plancha|movilidad|estiramiento|competencia|carrera|maraton|gran fondo|tapering|progresion|progresiones|programar|programacion|sesion|sesiones|meta semanal|entregable|minutos|hora|horas)\b/;

const FITNESS_RACE_CALENDAR_RE =
  /\b(competencia|carrera|maraton|gran fondo|reto mtb|carrera mtb)\b/;

const REFLECTION_EXPLICIT_RE =
  /\b(diario|gracias|verdad|verdades|afirmacion|afirmaciones|manana hare|panico|ansiedad|crisis|ataque|respirar|respiracion|calma|pulso|libro|libros|lectura|lecturas|pagina|paginas|capitulo|lei|leer|nota|notas|cita de libro)\b/;

const FINANCE_NON_TRADING_RE =
  /\b(finanza|finanzas|gaste|gasto|gastos|gastado|gastar|pague|pagar|pago|pagos|ingreso|ingresos|ingrese|entro|entraron|egreso|egresos|salio|cobre|cobro|cobrar|cobrando|por cobrar|cuentas por cobrar|me debe|me deben|anticipo|abonaron|sueldo|salario|quincena|honorarios|tarjeta|tarjetas|terminacion|visa|mastercard|amex|credito|debito|corte|fecha de corte|fecha de pago|deuda|deudas|debo|le debo|abono|abone|abonar|liquide|liquidar|capital|liquidez|saldo|limite|efectivo|billetera|bolsillo|banco|cuenta|cuentas|apertura|aperturar|abrir cuenta|monetaria|cheques|ahorro|ahorros|ahorrar|deposito|depositaron|retiro|retire|retirar|descuenta|descuentalo|descontar|transferencia|transferi|arqueo|cuadrar|cuadre|descuadre|sobrante|faltante|suscripcion|suscripciones|mensualidad|recurrente|recurrentes|servicio|servicios|fijo|fijos|variable|variables|netflix|spotify|youtube|icloud|chatgpt|openai|claude|cursor|vercel|supabase|github|hosting|dominio|gimnasio|gym|alquiler|renta|internet|cable|telefono|celular|luz|energia|electrica|electricidad|agua|condominio|mantenimiento|comida|almuerzo|cena|desayuno|cafe|super|supermercado|gasolina|uber|farmacia|diezmo|ofrenda|cuota|cuotas|visacuota|visacuotas|prestamo|prestado|me presto|inversion|inversiones|inverti|invertir|meti|meter|portafolio|dividendo|dividendos|rendimiento|rendimientos|perdida|perdidas|perdi|genero|generaron|produjo|vendio|maquina|maquinaria|equipo|negocio|utilidad|utilidades|insumo|insumos|repuesto|repuestos|patrimonio|presupuesto|quetzal|quetzales|dolar|dolares|gtq|usd|bac|banrural|promerica|gyt|bi|recibo|factura|facturas|repartir|reparto|emergencia|mayordomia|dinero|sobregiro|minimo|contado|comision|comisiones|impuesto|impuestos|sat|fel|infile|pasarela|certificador|iva|isr|retencion|retenciones|declaracion|declaraciones|declaraguate)\b/;

const FINANCE_SPECIFIC_RE =
  /\b(finanza|finanzas|gastar|pague|pagar|pago|pagos|compre|compra|compras|ingreso|ingresos|ingrese|entro|entraron|egreso|egresos|salio|cobre|cobro|cobrar|cobrando|por cobrar|cuentas por cobrar|me debe|me deben|anticipo|abonaron|sueldo|salario|quincena|honorarios|tarjeta|tarjetas|terminacion|visa|mastercard|amex|credito|debito|corte|fecha de corte|fecha de pago|vencimiento|deuda|deudas|debo|le debo|abono|abone|abonar|liquide|liquidar|capital|liquidez|saldo|limite|efectivo|billetera|bolsillo|banco|cuenta|cuentas|apertura|aperturar|abrir cuenta|monetaria|cheques|ahorro|ahorros|ahorrar|deposito|depositaron|retiro|retire|retirar|descuenta|descuentalo|descontar|transferencia|transferi|arqueo|cuadrar|cuadre|descuadre|sobrante|faltante|suscripcion|suscripciones|mensualidad|recurrente|recurrentes|servicio|servicios|fijo|fijos|variable|variables|netflix|spotify|youtube|icloud|chatgpt|openai|claude|cursor|vercel|supabase|github|hosting|dominio|gimnasio|gym|alquiler|renta|internet|cable|telefono|celular|luz|energia|electrica|electricidad|agua|condominio|mantenimiento|comida|almuerzo|cena|desayuno|cafe|super|supermercado|gasolina|uber|farmacia|diezmo|ofrenda|cuota|cuotas|visacuota|visacuotas|prestamo|prestado|me presto|inversion|inversiones|inverti|invertir|meti|meter|portafolio|dividendo|dividendos|ganancia|ganancias|rendimiento|rendimientos|perdida|perdidas|perdi|genero|generaron|produjo|vendio|maquina|maquinaria|equipo|negocio|utilidad|utilidades|insumo|insumos|repuesto|repuestos|patrimonio|presupuesto|quetzal|quetzales|dolar|dolares|gtq|usd|bac|banrural|promerica|gyt|bi|recibo|factura|facturas|repartir|reparto|emergencia|mayordomia|dinero|sobregiro|minimo|contado|comision|comisiones|impuesto|impuestos|sat|fel|infile|pasarela|certificador|iva|isr|retencion|retenciones|declaracion|declaraciones|declaraguate)\b/;

const FINANCE_RE =
  /\b(finanza|finanzas|gaste|gasto|gastos|gastado|gastar|pague|pagar|pago|pagos|compre|compra|compras|ingreso|ingresos|ingrese|entro|entraron|egreso|egresos|salio|cobre|cobro|cobrar|cobrando|por cobrar|cuentas por cobrar|me debe|me deben|anticipo|abonaron|sueldo|salario|quincena|honorarios|tarjeta|tarjetas|terminacion|visa|mastercard|amex|credito|debito|corte|fecha de corte|fecha de pago|vencimiento|deuda|deudas|debo|le debo|abono|abone|abonar|liquide|liquidar|capital|liquidez|saldo|limite|efectivo|billetera|bolsillo|banco|cuenta|cuentas|apertura|aperturar|abrir cuenta|monetaria|cheques|ahorro|ahorros|ahorrar|deposito|depositaron|retiro|retire|retirar|descuenta|descuentalo|descontar|transferencia|transferi|arqueo|cuadrar|cuadre|descuadre|sobrante|faltante|suscripcion|suscripciones|mensualidad|recurrente|recurrentes|servicio|servicios|fijo|fijos|variable|variables|netflix|spotify|youtube|icloud|chatgpt|openai|claude|cursor|vercel|supabase|github|hosting|dominio|gimnasio|gym|alquiler|renta|internet|cable|telefono|celular|luz|energia|electrica|electricidad|agua|condominio|mantenimiento|comida|almuerzo|cena|desayuno|cafe|super|supermercado|gasolina|uber|farmacia|diezmo|ofrenda|cuota|cuotas|visacuota|visacuotas|prestamo|prestado|me presto|inversion|inversiones|inverti|invertir|meti|meter|portafolio|dividendo|dividendos|ganancia|ganancias|rendimiento|rendimientos|perdida|perdidas|perdi|genero|generaron|produjo|vendio|maquina|maquinaria|equipo|negocio|utilidad|utilidades|insumo|insumos|repuesto|repuestos|patrimonio|presupuesto|quetzal|quetzales|dolar|dolares|gtq|usd|bac|banrural|promerica|gyt|bi|recibo|factura|facturas|repartir|reparto|emergencia|mayordomia|dinero|sobregiro|minimo|contado|comision|comisiones|impuesto|impuestos|sat|fel|infile|pasarela|certificador|iva|isr|retencion|retenciones|declaracion|declaraciones|declaraguate)\b/;

const OVERVIEW_RE =
  /\b(como voy|resumen|resumeme|que tengo|que me falta|que falta|todo|estado general|pendientes|hoy|esta semana|arranque|brief|cierre)\b/;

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
    case "TRUTH_LOG":
      return { reflection: true };
    case "CALENDAR_EVENT":
      return { calendar: true };
    case "RESPONSIBILITY_ITEM":
      return { responsibilities: true };
    case "WORD_CAPTURE":
      return { palabra: true };
    case "PARTNER_ACTION":
      return { partner: true, routines: true };
    case "PUSH_PREFS_UPDATE":
      return { settings: true };
    case "MEMORY_SAVE":
      return {};
    case "FINANCE_TX":
    case "FINANCE_ACCOUNT":
    case "FINANCE_RECURRING":
    case "FINANCE_INVESTMENT":
    case "FINANCE_DEBT":
    case "FINANCE_RECEIVABLE":
      return { finance: true };
  }
}

/**
 * Deterministic <1ms intent scope classifier used to hydrate ONLY the Supabase
 * tables and dynamic prompt lines relevant to the current turn.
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
    responsibilities: false,
    palabra: false,
    partner: false,
    settings: false,
    progress: false,
    spend: false,
    finance: false,
    compactOverview: false,
  };

  let hasFinanceDraft = false;
  let hasCalendarDraft = false;
  let hasResponsibilityDraft = false;
  let hasActivityDraft = false;
  let hasReflectionDraft = false;
  for (const opType of input.draftQueueTypes ?? []) {
    const patch = scopeFromOperationType(opType);
    if (patch.trading) scope.trading = true;
    if (patch.routines) scope.routines = true;
    if (patch.activity) {
      scope.activity = true;
      hasActivityDraft = true;
    }
    if (patch.reflection) {
      scope.reflection = true;
      hasReflectionDraft = true;
    }
    if (patch.calendar) {
      scope.calendar = true;
      hasCalendarDraft = true;
    }
    if (patch.responsibilities) {
      scope.responsibilities = true;
      hasResponsibilityDraft = true;
    }
    if (patch.palabra) scope.palabra = true;
    if (patch.partner) scope.partner = true;
    if (patch.settings) scope.settings = true;
    if (patch.finance) {
      scope.finance = true;
      hasFinanceDraft = true;
    }
  }

  const combined = normalizeVoiceText(
    `${input.message} ${input.recentHistoryText ?? ""}`
  );
  const normMsg = normalizeVoiceText(input.message);

  if (TRADING_RE.test(combined)) scope.trading = true;
  if (ROUTINES_RE.test(combined)) scope.routines = true;
  if (ACTIVITY_RE.test(combined)) scope.activity = true;
  if (scope.activity && FITNESS_RACE_CALENDAR_RE.test(combined)) {
    scope.calendar = true;
  }
  if (REFLECTION_RE.test(combined)) scope.reflection = true;
  if (CALENDAR_RE.test(combined)) scope.calendar = true;
  if (RESPONSIBILITIES_RE.test(combined)) {
    scope.responsibilities = true;
    if (!scope.finance && !scope.trading) {
      scope.calendar = true;
    }
  }
  if (PALABRA_RE.test(combined)) scope.palabra = true;
  if (PARTNER_RE.test(combined)) scope.partner = true;
  if (SETTINGS_RE.test(combined)) scope.settings = true;
  if (PROGRESS_RE.test(combined)) scope.progress = true;
  if (SPEND_RE.test(combined)) scope.spend = true;
  if (FINANCE_RE.test(combined)) scope.finance = true;
  if (scope.spend && !FINANCE_SPECIFIC_RE.test(combined) && !hasFinanceDraft) {
    scope.finance = false;
  }
  if (
    scope.trading &&
    scope.finance &&
    !hasFinanceDraft &&
    OPTIONS_TRADING_SPECIFIC_RE.test(combined) &&
    !FINANCE_NON_TRADING_RE.test(combined)
  ) {
    scope.finance = false;
  }
  if (
    scope.finance &&
    scope.calendar &&
    !hasCalendarDraft &&
    !CALENDAR_EXPLICIT_RE.test(combined)
  ) {
    scope.calendar = false;
  }
  if (
    scope.finance &&
    scope.activity &&
    !hasActivityDraft &&
    !ACTIVITY_EXPLICIT_RE.test(combined)
  ) {
    scope.activity = false;
  }
  if (
    scope.finance &&
    scope.reflection &&
    !hasReflectionDraft &&
    !REFLECTION_EXPLICIT_RE.test(combined)
  ) {
    scope.reflection = false;
  }
  if (
    scope.finance &&
    scope.responsibilities &&
    !hasResponsibilityDraft &&
    !RESPONSIBILITIES_EXPLICIT_RE.test(combined)
  ) {
    scope.responsibilities = false;
  }

  // Universal multimodal capture: when an image is shared without explicit domain keywords,
  // hydrate compact trading + finance + activity (Strava/Garmin/fitness OCR) + calendar + reflection + palabra
  if (input.hasImage) {
    const explicitDomain =
      scope.trading ||
      scope.finance ||
      scope.activity ||
      scope.calendar ||
      scope.reflection ||
      scope.palabra;
    if (!explicitDomain) {
      scope.trading = true;
      scope.finance = true;
      scope.activity = true;
      scope.calendar = true;
      scope.reflection = true;
      scope.palabra = true;
      scope.compactOverview = true;
    }
  }

  const matchedAnyDomain =
    scope.trading ||
    scope.routines ||
    scope.activity ||
    scope.reflection ||
    scope.calendar ||
    scope.responsibilities ||
    scope.palabra ||
    scope.partner ||
    scope.settings ||
    scope.finance;

  if (
    /\b(como voy hoy|resumen del dia|resumen de hoy|que tengo pendiente|que me falta hoy|arranque del dia|cierre del dia|brief de hoy|brief del dia)\b/.test(
      normMsg
    )
  ) {
    scope.trading = true;
    scope.routines = true;
    scope.activity = true;
    scope.reflection = true;
    scope.calendar = true;
    scope.responsibilities = true;
    scope.palabra = true;
    scope.finance = true;
    scope.progress = true;
    scope.compactOverview = true;
    return scope;
  }

  if (OVERVIEW_RE.test(normMsg) && !matchedAnyDomain) {
    scope.trading = true;
    scope.routines = true;
    scope.activity = true;
    scope.reflection = true;
    scope.calendar = true;
    scope.responsibilities = true;
    scope.palabra = true;
    scope.finance = true;
    scope.progress = true;
    scope.compactOverview = true;
    return scope;
  }

  // Pure AI spend question does not need all unrelated tables
  if (scope.spend && !matchedAnyDomain && !scope.progress) {
    return scope;
  }

  // Fallback for open-ended/ambiguous messages -> compact multi-domain overview
  if (!matchedAnyDomain && !scope.progress) {
    scope.trading = true;
    scope.routines = true;
    scope.activity = true;
    scope.reflection = true;
    scope.calendar = true;
    scope.responsibilities = true;
    scope.palabra = true;
    scope.finance = true;
    scope.progress = true;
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
    responsibilities: Boolean(patch.responsibilities),
    palabra: Boolean(patch.palabra),
    partner: Boolean(patch.partner),
    settings: Boolean(patch.settings),
    finance: Boolean(patch.finance),
    progress: false,
    spend: false,
    compactOverview: false,
  };
}

/**
 * Strictly isolated agent scope for Colibrí Finanzas SaaS customers:
 * - Never enables any Bosque personal modules (trading, routines, activity, reflection, palabra, partner, settings, progress, spend).
 * - Enables `calendar` on demand whenever the turn mentions events, reminders, meetings, or schedule, keeping pure finance turns under the constrained schema FSM budget.
 */
export function resolveFinanceSaasAgentScope(
  input: Parameters<typeof resolveContextScope>[0]
): AgentContextScope {
  const detected = resolveContextScope(input);
  const calendarOnlyTurn =
    detected.calendar && !detected.finance && !input.hasImage;
  return {
    trading: false,
    routines: false,
    activity: false,
    reflection: false,
    calendar: detected.calendar,
    responsibilities: false,
    palabra: false,
    partner: false,
    settings: false,
    progress: false,
    spend: false,
    finance: !calendarOnlyTurn,
    compactOverview: false,
  };
}
