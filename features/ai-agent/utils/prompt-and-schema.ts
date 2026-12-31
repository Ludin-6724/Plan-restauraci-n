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
  CALENDAR_RECURRENCE_FREQS,
  FINANCE_ACCOUNT_AGENT_TYPES,
  FINANCE_ACCOUNT_SUB_ACTIONS,
  FINANCE_CARD_PAYMENT_TIERS,
  FINANCE_DEBT_AGENT_CATEGORIES,
  FINANCE_DEBT_SUB_ACTIONS,
  FINANCE_RECEIVABLE_SUB_ACTIONS,
  FINANCE_INVESTMENT_AGENT_ASSET_TYPES,
  FINANCE_INVESTMENT_SUB_ACTIONS,
  FINANCE_RECURRING_AGENT_AMOUNT_MODES,
  FINANCE_RECURRING_AGENT_FREQS,
  FINANCE_RECURRING_AGENT_KINDS,
  FINANCE_RECURRING_SUB_ACTIONS,
  FINANCE_TX_AGENT_TYPES,
  FINANCE_TX_SUB_ACTIONS,
  MEMORY_FACT_CATEGORIES,
  MEMORY_SAVE_SUB_ACTIONS,
  PARTNER_ACTION_SUB_ACTIONS,
  RESPONSIBILITY_AGENT_HORIZONS,
  RESPONSIBILITY_SUB_ACTIONS,
  ROUTINE_BLOCKS,
  ROUTINE_STATUSES,
  ROUTINE_SUB_ACTIONS,
  TRADE_HORIZONS,
  TRADE_OPTION_TYPES,
  TRADE_REMINDER_SUB_ACTIONS,
  TRADE_STRATEGY_TYPES,
  TRADE_UPDATE_SUB_ACTIONS,
  TRUTH_BLOCKS,
  TRUTH_LOG_SUB_ACTIONS,
  TRUTH_SLOTS,
  WORD_CAPTURE_SUB_ACTIONS,
  WORK_SUB_ACTIONS,
  type AgentContextCatalogs,
  type AgentTradeStrategyType,
  type BosqueOperation,
  type BosqueOperationType,
  type HydratedFinanceAccountItem,
  type HydratedRecentAnalysisItem,
} from "../types/bosque-operations";
import type { AgentContextScope } from "./context-scope";
import { formatIsoWithClientOffset } from "@/features/calendar/utils/calendar-math";
import {
  addDaysYmd,
  buildLocalCalendarReferenceLine,
  extractSpanishDateTimeFallback,
  localDateTimeToUtcIso,
} from "./spanish-datetime-parser";
import { isProductiveAssetType, normalizeCurrencyCode } from "@/features/finance/types";
import {
  inferFinanceCategorySlug,
  nextMonthlyDayOccurrence,
} from "@/features/finance/engine/billing-cycle";

const CORE_AGENT_RULES_HEADER = `
Eres Colibrí, el Asistente Conversacional de Bosque de Restauración (texto, voz e imágenes).
Lee exclusivamente CURRENT USER CONTEXT y devuelve SIEMPRE JSON estricto con el contrato multi-intención. NUNCA inventes tickets, precios, alertas, gastos ni estados.

SOBRE (conversation_action):
1. "CONVERSATION": Preguntas, resúmenes, tickets/alertas, progreso, gasto IA (AI_SPEND_SUMMARY) o capital en opciones (TRADING_EXPOSURE). Responde breve y claro en español neutro profesional (puedes usar **negritas** y viñetas cortas). Devuelve operations=[].
2. "CREATE_OPERATIONS": 1..5 instrucciones de escritura independientes. Separa temas distintos; nunca sobrescribas borradores de otro tema.
3. "UPDATE_DRAFT": Solo para completar/editar un borrador abierto en OPEN DRAFT QUEUE (indica target_draft_index y el borrador completo actualizado).
4. "REPLACE_DRAFT": Cuando el usuario corrija el tipo de un borrador abierto.
5. "DISCARD_DRAFT": Cancelar/descartar un borrador abierto (operations=[]).

FORMATO JSON OBLIGATORIO:
{"conversation_action":"CONVERSATION"|"CREATE_OPERATIONS"|"UPDATE_DRAFT"|"REPLACE_DRAFT"|"DISCARD_DRAFT","target_draft_index":null,"assistant_reply":"...","operations":[{"state":"READY"|"MISSING_DATA","operation_type":"...","confidence":"HIGH"|"MEDIUM"|"LOW","human_summary":"...","date":"YYYY-MM-DD","missing_fields":[],"follow_up_question":null,"<sub_objeto_correspondiente>":{...}}]}

OPERACIONES (operation_type — rellena TODOS los campos obligatorios del sub-objeto correspondiente y omite/deja null los demás):
- "MEMORY_SAVE": Guardar o borrar un dato personal duradero del usuario en memory_save_data cuando pida explícitamente "recuerda que..." sobre personas/preferencias/contexto ("recuerda que Danilo es mi contador", "olvida que..."): sub_action="SAVE"|"DELETE", category en person|preference|goal|routine|business|general, fact_key (slug corto único), content.
`.trim();

const TRADING_AGENT_RULES = `
- "TRADE_CREATE": Captura de IBKR (Client Portal "Sus participaciones"/Cartera, Órdenes, Trade Log, TWS o IBKR Mobile) o compra dictada de opciones NUEVAS (simples o vertical spreads) sin ticket PLANNED coincidente. Si una captura muestra varias posiciones distintas (ej. una opción simple y un Bear Spread), emite UNA operación TRADE_CREATE por cada posición nueva (hasta 5) para registrarlas juntas.
  * Orden de columnas habitual en IBKR Portal Web (incluso si el recorte omite los encabezados): INSTRUMENTO | POSICIÓN | ÚLTIMO | % VARIACIÓN | BASE DE COSTE | VALOR DE MERCADO | PRECIO MEDIO | PYG DIARIAS | PYG NO REALIZADAS.
  * Opción SIMPLE (ej. "NFLX Jan15'27 59 Put", Posición 20, Último 0,68, Base de coste 1310,50, Precio medio 0,66): strategy_type="LONG_PUT"|"LONG_CALL", option_type="PUT"|"CALL", strike=59, short_strike=null, expiration_date="2027-01-15", contracts=20, entry_fill_price=0.66 (PRECIO MEDIO por acción, NUNCA la Base de coste total), current_option_price=0.68.
  * VERTICAL SPREAD / COMBO (ej. "NFLX Bear Spread" / "NFLX Jan'27 64/62 Bear Put" con patas "JAN 15 '27 62 Put" -12,00 y "JAN 15 '27 64 Put" +12,00, Posición 12,00, Base de coste -1272,03, Precio medio 1,06):
    - Bear Put Spread: strategy_type="BEAR_PUT_SPREAD", option_type="PUT", strike=strike COMPRADO/mayor (+qty, ej. 64), short_strike=strike VENDIDO/menor (-qty, ej. 62).
    - Bull Call Spread: strategy_type="BULL_CALL_SPREAD", option_type="CALL", strike=strike COMPRADO/menor (+qty), short_strike=strike VENDIDO/mayor (-qty).
    - Lee la fecha exacta de vencimiento en las patas hijas ("JAN 15 '27" -> "2027-01-15").
    - contracts = entero positivo de POSICIÓN ("12,00" -> 12, NUNCA 1200 ni multiplicar por 100).
    - entry_fill_price = débito neto por acción de PRECIO MEDIO ("1,06" -> 1.06, verificable como precio medio pata larga menos pata corta, ej. 2.62 - 1.56 = 1.06; NUNCA Base de coste total -1272.03).
    - current_option_price = si la fila padre tiene "—", calcúlalo como Último pata larga menos Último pata corta (ej. 2.60 - 1.59 = 1.01) o Valor de mercado / (contracts * 100).
  * Otros campos de trade_create_data: symbol (MAYÚS), limit_price, target_exit_price (orden Sell Limit "0 ejecutada" -> target, NO cierre), underlying_price, invalidation_underlying_price (stop técnico en subyacente), commission_usd, horizon, is_paper_trade (si dice "Negociación simulada"/"Paper"), thesis_notes, custom_reminder_iso/title.
  * Si la captura no muestra invalidation_underlying_price, revisa RECENT_SOFTWARE_ANALYSES para ese símbolo y dirección; si hay stop técnico reciente úsalo y menciónalo. Si sigue faltando, devuelve TODOS los demás datos extraídos con state="MISSING_DATA", missing_fields=["invalidation_underlying_price"] y pregunta en 1 frase solo por el stop técnico.
- "TRADE_HEALTH_CHECK": Revisar rentabilidad/qué hacer de un trade OPEN dado un precio actual o captura de cotización (trade_health_data: trade_ref, current_option_price, current_underlying_price, user_note).
- "TRADE_REMINDER": EXCLUSIVAMENTE para alertas ligadas a un ticket/trade de opciones (ticker explícito como AAPL/NVDA/SPY o mención de trade/ticket). NUNCA uses TRADE_REMINDER para recordatorios personales o de empresa sin ticker; esos SIEMPRE van en CALENDAR_EVENT.
  * sub_action="CREATE": nuevo recordatorio de trade (trade_ref, local_date "YYYY-MM-DD" y local_time "HH:MM" 24h usando LOCAL_CALENDAR_REF; scheduled_for_iso opcional, title, body).
  * sub_action="CANCEL": cancelar una alerta PENDING existente (alert_ref con ID o título/símbolo, trade_ref).
  * sub_action="RESCHEDULE": mover una alerta PENDING a nueva fecha/hora (alert_ref, trade_ref, local_date, local_time).
- "TRADE_UPDATE": Ciclo de vida de ticket/trade en trade_update_data: CONFIRM_FILL (PLANNED->OPEN con fill, contracts_opened, stop), TAKE_PARTIAL (50% + breakeven), CLOSE (exit_price/realized_pnl_usd, close_reason, lesson_notes), DISCARD_PLANNED, UPDATE_PLANNED. Disciplina: NUNCA recomiendes promediar a la baja ni alejar stops.
`.trim();

const ROUTINES_AGENT_RULES = `
- "ROUTINE_LOG": SET_STATUS (item_ref del catálogo, status done|partial|skipped|pending, notes) o ADD_CUSTOM_HABIT (new_habit_label, new_habit_block).
`.trim();

const ACTIVITY_AGENT_RULES = `
- "EXERCISE_LOG": Coach Físico híbrido (Calistenia + MTB + Peso + Competencias + Capturas Strava/Garmin) en exercise_data:
  * sub_action="LOG_SESSION" (por defecto): registrar sesión de ejercicio. Campos: minutes, discipline ("calisthenics"|"mtb"|"mobility"|"walk"|"other"), session_title, distance_km (MTB), elevation_m (desnivel +m MTB), avg_hr_bpm (frecuencia cardiaca media en ppm/bpm), avg_speed_kmh (velocidad media km/h), calories (kcal), mtb_location (lugar/ruta), circuit_done, walk_only, rpe 1..10, notes.
  * CAPTURAS DE STRAVA / GARMIN / WAHOO / APPLE FITNESS: si la imagen muestra una actividad deportiva (ej. "Vuelta ciclística", "Vuelta ciclista por la tarde", ícono de bicicleta, Distancia, Desnivel positivo, Tiempo en movimiento, Velocidad media, Calorías, Frec. cardiaca media), emite SIEMPRE EXERCISE_LOG (sub_action="LOG_SESSION", state="READY"):
    - Extrae la FECHA EXACTA visible en la captura (ej. "22 de diciembre de 2026" -> date="2026-12-22", NUNCA uses hoy si la captura muestra otra fecha).
    - Ciclismo / Vuelta ciclista / MTB -> discipline="mtb"; caminata/senderismo -> discipline="walk"; entrenamiento fuerza/calistenia -> discipline="calisthenics".
    - Convierte "Tiempo en movimiento" (mm:ss o hh:mm:ss) a minutos enteros redondeados (ej. "35:27" -> minutes=35, "1:18:40" -> minutes=79).
    - Extrae distance_km exacto (ej. "7.63 km" -> 7.63), elevation_m ("138 m" -> 138), avg_speed_kmh ("12.9 km/h" -> 12.9), avg_hr_bpm ("150 ppm" -> 150), calories ("468 kcal" -> 468), session_title (ej. "Vuelta ciclista por la tarde") y mtb_location (ej. "San José la Arada, Chiquimula").
    - Si el usuario no indicó RPE, estímalo con base en avg_hr_bpm (≥165->8, 145..164->7, 130..144->6, <130->5) y menciónalo brevemente.
  * sub_action="LOG_BODY_METRIC": registrar peso actual ("peso 164 libras", "hoy pesé 74.5 kg"). Campos: weight_value (número positivo), weight_unit ("lb"|"kg", infiere "lb" si dice libras/lb o "kg" si dice kilos/kg), notes opcional.
  * sub_action="SET_RACE_GOAL": registrar o agendar una competencia/reto MTB ("tengo carrera MTB de 50 km y 1400m el 20 de junio en Tecpán"). Campos: race_title, race_date ("YYYY-MM-DD" usando LOCAL_CALENDAR_REF), distance_km (km objetivo), elevation_m (desnivel +m objetivo), race_location opcional, notes opcional. Esto también la agenda en Calendario automáticamente.
  * MODO COACH ("¿cómo voy físicamente?", "¿qué entreno hoy?", "¿qué me falta hacer?", "¿llego bien a mi competencia?"): responde SIEMPRE con conversation_action="CONVERSATION" usando exclusivamente los datos reales de FITNESS_COACH_SNAPSHOT y RECENT_EXERCISE_30D (qué hizo, qué descuidó, fatiga MTB, peso, brechas de km/desnivel y fase de carrera). Nunca inventes métricas.
- "WORK_SESSION": LOG_SESSION (minutes, deliverable, notes) o SET_WEEKLY_GOAL (deliverable, weekly_done).
`.trim();

const REFLECTION_AGENT_RULES = `
- "JOURNAL_NOTE": Diario 3 líneas (gracias, verdad, manana_hare, weekly_notes).
- "PANIC_LOG": Registrar episodio de ansiedad/pánico en panic_log_data (intensity_before 1..10 obligatorio, intensity_after 1..10, trigger, helped, notes, protocol_completed).
- "BOOK_NOTE": Lecturas en book_note_data: ADD_NOTE (book_ref de ACTIVE_BOOKS, content), LOG_PROGRESS (book_ref, progress_label como "25 páginas" o "Cap. 4", content opcional, filter_keep), o CREATE_BOOK (book_title obligatorio, book_author opcional, content opcional para nota inicial).
- "TRUTH_LOG": Módulo /verdades en truth_log_data:
  * sub_action="LOG_SESSION": registrar sesión completada de verdades (slot: "morning"|"mid"|"night").
  * sub_action="ADD_TRUTH": agregar una nueva afirmación/verdad (truth_text obligatorio, block en "A"|"B"|"C"|"D", default "A").
`.trim();

const CALENDAR_AGENT_RULES = `
- "CALENDAR_EVENT": Calendario personal, de empresa Y TODOS los recordatorios generales sin ticker ("recuérdame este domingo a las 2 pm pagar la luz", "avísame mañana llamar a Juan", "agenda reunión con Danilo el martes a las 10am", "todos los lunes a las 9am revisión semanal") en calendar_event_data:
  * sub_action="CREATE":
    - title obligatorio (conciso y limpio, ej. "Reunión con Danilo" o "Pagar la luz").
    - SIEMPRE rellena local_date ("YYYY-MM-DD") leyendo LOCAL_CALENDAR_REF y local_time ("HH:MM" formato 24h, ej. "14:00" para "2 pm"). NUNCA conviertas manualmente a UTC ni borres local_date si solo falta la hora.
    - Si es un recordatorio directo ("recuérdame...", "avísame..."): marca is_reminder=true, duration_minutes=30, reminder_minutes_before=0 (aviso a la hora exacta).
    - Si es una reunión/cita/bloque con hora: is_reminder=false, duration_minutes=60 (salvo que indique otra), reminder_minutes_before=15 (salvo que indique 30, 60 o 1440).
    - Si pide recurrencia ("todos los días", "todos los lunes", "entre semana", "cada mes"): establece recurrence_freq en DAILY|WEEKLY|WEEKDAYS|MONTHLY y recurrence_count (2..26, por defecto 8).
    - Si dio FECHA SIN HORA en un hito (cumpleaños, pago, entrega, vencimiento, o dice "todo el día"): all_day=true y state="READY".
    - Si dio FECHA SIN HORA en una reunión/cita/llamada: CONSERVA local_date, deja local_time=null, all_day=false, state="MISSING_DATA", missing_fields=["local_time"] y pregunta solo por la hora.
    - category en empresa|personal|salud|espiritual|finanzas|enfoque inferida por contexto.
  * sub_action="RESCHEDULE": mover evento existente de UPCOMING_CALENDAR_EVENTS (event_ref por ID corto o título, local_date y local_time nuevos).
  * sub_action="UPDATE": editar título, categoría, ubicación, notas o reminder_minutes_before de un evento existente (event_ref).
  * sub_action="CANCEL": cancelar evento existente (event_ref).
  * sub_action="COMPLETE": marcar evento como completado (event_ref).
  * Para preguntas de agenda ("¿qué reuniones tengo hoy/mañana?", "¿tengo libre el jueves?"), usa conversation_action="CONVERSATION" leyendo UPCOMING_CALENDAR_EVENTS.
`.trim();

const RESPONSIBILITIES_AGENT_RULES = `
- "RESPONSIBILITY_ITEM": Cosas por hacer y responsabilidades nacidas del Diario (/diario -> Por hacer, visibles también en /calendario) en responsibility_data:
  * CONSULTAS ("¿qué responsabilidades tengo hoy por hacer?", "¿qué tengo pendiente esta semana / este mes / de la temporada?", "¿qué tareas me faltan hoy?"): responde SIEMPRE con conversation_action="CONVERSATION" leyendo EXCLUSIVAMENTE USER_RESPONSIBILITIES (y mencionando brevemente si hay citas de hoy en UPCOMING_CALENDAR_EVENTS).
    - Cuando pregunte por HOY: muestra primero OVERDUE (atrasadas, si existen) y luego TODAY. Si hay pendientes en THIS_WEEK o SEASON, puedes cerrar con una mención breve de cuántos hay sin sobrecargar la respuesta. Si no hay nada en OVERDUE ni TODAY, dilo con claridad y ofrece revisar THIS_WEEK o SEASON.
  * sub_action="CREATE": agregar una responsabilidad ("agrega a mis responsabilidades de hoy...", "anota para esta semana...", "agrega como responsabilidad de la temporada...").
    - title obligatorio, horizon en today|week|month|season (SI NO indicó fecha, día, semana ni mes -> usa horizon="season" y due_date=null para que aparezca como responsabilidad de la temporada en /calendario).
    - Si indicó fecha concreta (hoy, mañana, viernes, 5 de enero) -> rellena due_date ("YYYY-MM-DD" leyendo LOCAL_CALENDAR_REF).
    - category en empresa|personal|salud|espiritual|finanzas|enfoque (default "personal"), notes opcional.
    - DIFERENCIA VS CALENDAR_EVENT: reuniones/citas/llamadas con hora exacta o recordatorios con aviso Push a una hora específica van en CALENDAR_EVENT; responsabilidades y cosas por hacer por día/semana/mes/temporada van en RESPONSIBILITY_ITEM.
  * sub_action="COMPLETE": marcar como hecha una responsabilidad existente de USER_RESPONSIBILITIES (responsibility_ref por ID corto o título).
  * sub_action="UPDATE": cambiar título, horizonte (today|week|month|season), due_date, categoría o notas de una responsabilidad existente (responsibility_ref).
  * sub_action="DELETE": eliminar una responsabilidad existente (responsibility_ref).
`.trim();

const PALABRA_AGENT_RULES = `
- "WORD_CAPTURE": Módulo /palabra en word_capture_data:
  * sub_action="CREATE_SERMON_IDEA": capturar una idea o bosquejo de prédica (title obligatorio, passage_ref como "Romanos 8:28", book_key slug en minúsculas sin tildes como "romanos", chapter, verse_start, verse_end, content en markdown).
  * sub_action="LOG_SCRIPTURE": registrar la lectura bíblica de hoy (passage_ref, content = frase destacada opcional).
`.trim();

const PARTNER_AGENT_RULES = `
- "PARTNER_ACTION": Acompañamiento de rutina en partner_action_data usando ACCOUNTABILITY_PARTNERS:
  * sub_action="SEND_CHEER" (ánimo con body/emoji), "SEND_NUDGE" (empujón amable con item_key opcional y body), o "VERIFY_PILLAR" (dar OK ✓ a un pilar del acompañante con item_key).
`.trim();

const SETTINGS_AGENT_RULES = `
- "PUSH_PREFS_UPDATE": Ajustar horarios de notificaciones diarias en push_prefs_data (morning_enabled, morning_time "HH:MM", night_enabled, night_time "HH:MM", partner_rescue_enabled, partner_rescue_time "HH:MM").
`.trim();

const FINANCE_AGENT_RULES = `
- "FINANCE_TX": Finanzas personales — gastos, ingresos/depósitos, transferencias, pagos de tarjeta y rendimientos de inversión en finance_tx_data:
  * Moneda por defecto: GTQ (Quetzales guatemaltecos) salvo que diga "dólares"/"USD"/"$" o la cuenta sea USD.
  * REGLA ADITIVA VS SALDO EXACTO: cuando el usuario diga "agrega / deposita / súmale / entraron Q77.15 a mi cuenta Ahorros Banrural", usa SIEMPRE FINANCE_TX (sub_action="CREATE", tx_type="income", amount=77.15, currency="GTQ", account_ref="Ahorros Banrural", merchant="Depósito") para SUMAR al saldo actual y dejar registro en Movimientos (NUNCA sobrescribas con SET_BALANCE).
  * REGLA ESTRICTA DE CUENTAS: rellena account_ref SOLO cuando el usuario mencione explícitamente una cuenta o método ("en efectivo", "desde cuenta BI", "en ahorros Banrural", "con la tarjeta 3383"). Si menciona una cuenta que NO existe en FINANCE_ACCOUNTS (ej. "cuenta BI"), IGUAL pon ese nombre exacto en account_ref para que el sistema detecte que no existe y le avise. Si NO menciona de dónde salió o a dónde entró el dinero ("gasté 85 en almuerzo"), deja account_ref=null para que el sistema le pregunte al usuario antes de guardar. Pon skip_account_balance=true SOLO si el usuario pide explícitamente registrarlo sin mover cuentas ("sin tocar mis cuentas", "paso directo sin cuenta").
  * FLUJO SIMULTÁNEO (ENTRÓ Y SALIÓ A LA VEZ): si el usuario dice "me entraron Q500 en efectivo y de una vez pagué Q500 de alquiler" o "me depositaron Q1,000 a ahorros Banrural y de una vez pagué el mínimo de la tarjeta", emite 2 operaciones en operations en orden (1. income, 2. expense o pago de tarjeta/deuda) para que ambos queden registrados y el saldo neto cuadre exacto.
  * REGLA DE PAGO REAL VS PENDIENTE: usa FINANCE_TX SOLO para dinero YA gastado, pagado, recibido o transferido ("gasté", "pagué", "compré", "me depositaron"). NUNCA uses FINANCE_TX para pagos futuros o saldos atrasados que aún NO has pagado ("debo de pagar", "tengo que pagar", "voy atrasado", "antes del 7 debo pagar"): eso va en FINANCE_DEBT (category="service_bill").
  * sub_action="CREATE" (fecha por defecto = TODAY salvo que diga "ayer" o una fecha):
    - Gasto ("gasté 85 en almuerzo en efectivo", "pagué 120 de gasolina"): tx_type="expense", amount=85, merchant="Almuerzo", account_ref="Efectivo" (o null si no dijo de dónde salió), category_slug en comida|supermercado|cafe_antojos|transporte|vivienda|suscripciones|salud|familia|generosidad|educacion|entretenimiento|personal|trabajo_negocio|impuestos_comisiones|cuotas_deudas|otros_gastos.
    - Ingreso / Depósito ("agrega 77.15 a mi cuenta de ahorro banrural", "me entraron 3,500 a ahorros Banrural por un trabajo de software"): tx_type="income", amount=77.15, account_ref="Ahorros Banrural" (o null si no dijo a qué cuenta entró), category_slug en trabajo_proyecto|salario|ganancia_inversion|dividendos_intereses|negocio_ventas|reembolso|otros_ingresos. Si el usuario menciona que fue FACTURADO / con factura / FEL ("facturé Q4,000 de desarrollo", "cobré Q2,500 con factura"), pon invoice_source="development" (si es desarrollo/proyecto/servicio), "subscription" (si es suscripción/membresía) o "other"; si NO fue facturado déjalo en null.
    - Ganancia o dividendo de inversión ("me llegaron 200 dólares de ganancia de inversiones"): tx_type="investment_yield", currency="USD", category_slug="ganancia_inversion"|"dividendos_intereses", investment_ref opcional.
    - Pago de tarjeta ("pagué 4,200 de la tarjeta 4532 desde mi cuenta BI"): tx_type="card_payment", account_ref="BI" (cuenta líquida origen, o null si no la indicó), counterparty_account_ref="4532" (tarjeta destino). NUNCA registres un pago de tarjeta como "expense" para evitar doble conteo.
    - Transferencia entre cuentas propias (incluyendo RETIROS DE RECURRENTE a banco: "retiré Q1,200 de Recurrente a BI"): tx_type="transfer", account_ref="Cuenta Recurrente" (origen), counterparty_account_ref="BI" (destino). NUNCA registres un retiro de Recurrente como "income" para no duplicar ingresos ni impuestos SAT.
    - IMPUESTOS SAT, COMISIONES (RECURRENTE / FEL INFILE) Y GASTOS POR CATEGORÍA:
      * Si pregunta cuánto lleva facturado, cuánto debe declarar/pagar a la SAT, si ya subió su comprobante de declaración o cuánto tiene disponible para retirar en Cuenta Recurrente, responde directo desde FINANCE_SAT_TAX en CONVERSATION (solo cuenta ingresos facturados brutos, nunca sin factura ni transferencias). En resúmenes de cierre de mes (días >= 25) si FINANCE_SAT_TAX muestra status="pending", recuérdale brevemente declarar impuestos ante la SAT.
      * Si pregunta cuánto ha gastado en comisiones, pasarela Recurrente, certificador FEL INFILE, impuestos o cualquier categoría de gasto ("¿cuánto he gastado en comisiones?", "¿cuánto me ha cobrado Recurrente e INFILE?", "¿cuánto llevo gastado en comida/suscripciones este mes o este año?"), responde en CONVERSATION usando EXACTAMENTE las cifras precalculadas de FINANCE_FEES_AND_TAXES, FINANCE_MONTH_EXPENSES_BY_CATEGORY, FINANCE_YTD_EXPENSES_BY_CATEGORY y FINANCE_6M_CASHFLOW_HISTORY — desglosando claramente pasarela Recurrente vs. certificación FEL INFILE vs. impuestos SAT vs. otras comisiones/banco, y distinguiendo mes actual vs. acumulado del año sin inventar cifras.
  * sub_action="UPDATE"|"DELETE": corregir o borrar un movimiento reciente de FINANCE_RECENT_TX (tx_ref por ID corto o comercio/monto).
- "FINANCE_ACCOUNT": Crear o actualizar tu CAPITAL ACTUAL (cuentas bancarias checking/savings y efectivo cash), hacer ARQUEO DE CAJA, o gestionar tarjetas de crédito (credit_card) en finance_account_data (SIEMPRE rellena account_ref o name, account_type, currency y current_balance — NUNCA devuelvas todos en null):
  * sub_action="CREATE": alta de cuenta bancaria o efectivo ("registra que tengo Q77.15 en cuenta de ahorros Banrural" -> account_type="savings", name="Ahorros Banrural", institution="Banrural", currency="GTQ", current_balance=77.15; "apertura una cuenta llamada Ahorros Banrural" sin saldo -> account_type="savings", name="Ahorros Banrural", institution="Banrural", currency="GTQ", current_balance=0; "mi capital actual es Q15,000 en cuenta BI" -> account_type="checking", name="Cuenta BI", institution="Banco Industrial", current_balance=15000; "tengo Q200 en efectivo" -> account_type="cash", name="Efectivo", current_balance=200). En cuentas bancarias y efectivo deja en null los campos exclusivos de tarjeta (cut_off_day, payment_due_day, credit_limit, statement_balance, minimum_payment, paid_amount, available_credit).
  * TARJETAS BIMONEDA EN CAPTURAS DE BANCA EN LÍNEA (ej. Banco Industrial / Bi en Línea, Banrural Sueña Visa, BAC con Q y US$ en la misma tarjeta): emite UNA SOLA operación FINANCE_ACCOUNT (nunca dupliques la tarjeta). Guarda Q en currency="GTQ", current_balance=SALDO Q, statement_balance=PAGO CONTADO Q (o Saldo al corte), minimum_payment=PAGO MÍNIMO Q, available_credit=DISPONIBLE Q; y guarda US$ en secondary_currency="USD", secondary_balance=SALDO US$, secondary_statement_balance=PAGO CONTADO US$, secondary_minimum_payment=PAGO MÍNIMO US$, secondary_available_credit=DISPONIBLE US$. CONSERVA EL SIGNO NEGATIVO EXACTO en available_credit y secondary_available_credit cuando la tarjeta esté sobregirada (ej. "Q -261.70 / Equivalente a $ -32.71" -> available_credit=-261.70, secondary_available_credit=-32.71). NUNCA confundas DISPONIBLE con SALDO ni con credit_limit. Fechas DD/MM/YYYY -> primer número es el día ("25/12/2026" -> cut_off_day=25, "19/12/2026" -> payment_due_day=19). Si la tarjeta ya existe en FINANCE_ACCOUNTS (por last4 o nombre/institución), usa sub_action="UPDATE" con account_ref igual al last4 o nombre exacto existente. PROTECCIÓN ANTI-BORRADO USD: si esa tarjeta existente ya registra deuda en dólares (secondaryBalance > 0) y una tabla resumen muestra "$ 0.00" en US$ (muy común en BI tras el corte) SIN que el usuario diga explícitamente que ya pagó dólares, deja secondary_balance=null, secondary_statement_balance=null y secondary_minimum_payment=null para conservar su deuda USD actual y adviértele en warnings/assistant_reply que revise la pantalla de Pago en Dólares.
  * sub_action="RECONCILE_BALANCE" (ARQUEO DE CAJA): cuando pida cuadrar al dinero real contado ("en realidad tengo Q140 en efectivo, haz el arqueo de caja", "cuadra mi cuenta Banrural, tengo Q95.50") -> account_ref="Efectivo" (exacto de FINANCE_ACCOUNTS), current_balance=140, notes opcional. SIEMPRE requiere autorización del usuario.
  * sub_action="UPDATE"|"SET_BALANCE": solo para actualizar datos/límite/fechas o establecer un saldo absoluto exacto ("pon el saldo de Ahorros Banrural en Q77.15", "mi saldo en Ahorros Banrural es Q77.15") -> account_ref (nombre o ID de FINANCE_ACCOUNTS), current_balance=77.15, currency="GTQ".
  * sub_action="MARK_CARD_PAID": cuando diga que pagó el mínimo, contado o un abono a una tarjeta ("pagué el mínimo de Q645 de la Banrural Sueña desde cuenta BI", "hice el pago mínimo en dólares y en quetzales de la tarjeta Banrural desde ahorros Banrural", "ya pagué el contado de la 3383 desde cuenta BI") -> account_ref="Banrural Sueña" (o last4), payment_tier="minimum"|"full"|"custom", from_account_ref="Ahorros Banrural" (o null si no dijo de dónde salió; si la cuenta no existe pon igual el nombre exacto). DEJA SIEMPRE en null current_balance, statement_balance, minimum_payment, secondary_balance, secondary_statement_balance y secondary_minimum_payment en MARK_CARD_PAID (NO copies la deuda actual en current_balance).
    - DETECCIÓN AUTOMÁTICA DE MÍNIMO/CONTADO REGISTRADO: si el usuario NO dictó montos ("hice el pago mínimo en dólares y quetzales de la tarjeta Banrural..."), lee el campo min= (o contado=) exacto de esa tarjeta en FINANCE_ACCOUNTS y rellena paid_amount (moneda principal, ej. 645) y secondary_paid_amount (moneda secundaria USD, ej. 25, cuando la tarjeta es bimoneda y no restringió a una sola moneda). Si dijo solo "en quetzales", llena solo paid_amount; si dijo solo "en dólares", llena solo secondary_paid_amount.
    - TIPO DE CAMBIO BANCARIO Y DÉBITOS EN QUETZALES (ej. Banrural cobra Q195 por $25 a 7.80): si el usuario dicta un tipo de cambio ("a conversión de 7.8", "tipo de cambio 7.80") rellena fx_rate=7.8; si indica cuánto le debitó el banco en quetzales por la parte en dólares ("me descontaron Q645 y Q195 por los $25"), rellena paid_amount=645, secondary_paid_amount=25, secondary_source_amount=195 y fx_rate=7.8.
    - CAPTURAS DE DÉBITOS BANCARIOS DE PAGO DE TARJETA (ej. dos cargos en app bancaria "(-) GTQ 645.00" y "(-) GTQ 195.00"): si el usuario indica que pagó la tarjeta o los débitos coinciden con el mínimo/contado GTQ + (mínimo/contado USD × tipo de cambio ~7.5–8.2) de una tarjeta en FINANCE_ACCOUNTS, emite UNA SOLA operación FINANCE_ACCOUNT (sub_action="MARK_CARD_PAID") rellenando OBLIGATORIAMENTE TODOS estos campos en el JSON: paid_amount=645, secondary_paid_amount=25, secondary_source_amount=195 y fx_rate=7.8 (NUNCA dejes paid_amount, secondary_paid_amount, secondary_source_amount ni fx_rate en null si la captura muestra ambos pagos — no basta mencionarlos solo en human_summary). NUNCA emitas dos FINANCE_TX de gasto para no duplicar gastos del mes.
    - DETECCIÓN DE DIFERENCIAS Y PROPUESTA DE ARQUEO: compara siempre el monto pagado/reportado contra el min= y gastos_mes= registrados de esa tarjeta en FINANCE_ACCOUNTS (y observa si trae FALTA_CAPTURA_CORTE). En assistant_reply SIEMPRE indica de forma directa el resultado del cuadre: si coincide con el mínimo registrado di claramente que coincide y el total debitado (ej. "Coincide con tu mínimo registrado de Q645.00 + $25.00; total debitado Q840.00 a TC 7.80, no requiere arqueo."); si difiere del mínimo registrado o falta captura del corte actual, indícalo claramente (ej. "Tenía registrado un mínimo de Q645.00 + $25.00 y tus gastos registrados en la tarjeta este mes fueron Q..., pero reportaste Q... ¿Quieres hacer arqueo de tu cuenta o actualizar el corte?") y si el usuario responde "sí, haz arqueo", usa RECONCILE_BALANCE para cuentas bancarias/efectivo y/o UPDATE para actualizar saldo y mínimo real de la tarjeta.
- "FINANCE_DEBT": Deudas generales con personas ("le debo Q2,500 a Carlos"), saldos atrasados de servicios/suscripciones ("voy atrasado con Vercel y debo pagar $60 antes del 7" -> category="service_bill", creditor="Vercel", amount=60, currency="USD", due_date="YYYY-MM-07"), préstamos personales, impuestos (SAT) o proveedores en finance_debt_data:
  * sub_action="CREATE": creditor, title, category en person|loan|service_bill|tax|business|other (default "person"), amount, currency (default GTQ), due_date opcional, notes opcional.
  * sub_action="PAY"|"MARK_PAID"|"UPDATE"|"DELETE": debt_ref ("Carlos" o ID corto), amount, from_account_ref opcional (cuenta líquida origen).
- "FINANCE_RECEIVABLE": Cuentas por cobrar ÚNICAS que TE DEBEN (proyectos, ventas, préstamos a terceros) en finance_receivable_data (NUNCA uses FINANCE_DEBT para lo que TE deben; si es cobro RECURRENTE/membresía mensual usa FINANCE_RECURRING con kind="income"):
  * CREATE: client_name, project_title, amount, currency (default GTQ), expected_date opcional.
  * COLLECT: cobro parcial/total -> receivable_ref, amount opcional, currency, to_account_ref (cuenta líquida destino si la indicó; null si no).
  * UPDATE|DELETE: editar o eliminar en FINANCE_RECEIVABLES.
- "FINANCE_RECURRING": Gastos recurrentes fijos o variables (alquiler, energía eléctrica, agua, teléfono celular, internet, condominio), suscripciones de software (Vercel, Supabase, ChatGPT, Netflix), cuotas/visacuotas o ingresos recurrentes en finance_recurring_data:
  * sub_action="CREATE": kind="bill" (alquiler, luz/energía eléctrica, agua, teléfono celular, internet, gas, mantenimiento), "subscription" (software/streaming), "installment" (cuotas/visacuotas) o "income".
    - amount_mode="fixed" (monto igual cada ciclo, ej. alquiler Q3,500, plan celular Q250) vs amount_mode="variable" (monto cambia cada mes y funciona como casilla de recordatorio, ej. energía eléctrica, agua, consumo variable).
    - En amount_mode="variable": deja amount=null si el usuario solo quiere recordatorio sin monto fijo (state="READY" igualmente), o coloca su estimado aproximado si dijo "más o menos Q400"; SIEMPRE auto_log=false.
    - SIEMPRE rellena billing_day (1..31) cuando mencione el día del mes ("cada 7 del mes" -> billing_day=7, "el día 15" -> billing_day=15).
    - ATRASO DE MES ACTUAL SIN DOBLE CONTEO: si dice que va atrasado con el mes actual ("Vercel $30/mes cada 7, voy atrasado con el mes actual, antes del 7 debo pagar $60"), emite 2 operaciones sin duplicar el próximo ciclo: (1) FINANCE_RECURRING (name="Vercel", amount=30, currency="USD", billing_day=7, next_due_date=próximo día 7 real, ej. 2027-01-07) y (2) FINANCE_DEBT (category="service_bill", creditor="Vercel", title="Mes atrasado Vercel", amount=30 — SOLO el saldo atrasado del mes vencido, para que $30 atraso + $30 próximo cobro = $60 exactos —, currency="USD", due_date=próximo día 7). NUNCA emitas FINANCE_TX por dinero que aún no ha pagado.
    - Si el usuario dicta varios gastos recurrentes juntos ("registra alquiler Q3,500 el 1, celular Q250 el 10 y energía eléctrica variable el 15"), emite UNA operación FINANCE_RECURRING por cada uno (hasta 5).
    - Campos: name, amount_mode, amount, currency (default GTQ salvo servicios en USD), account_ref opcional, frequency (default "monthly"), billing_day (1..31), next_due_date, total_installments.
  * sub_action="MARK_PAID": cuando diga que ya pagó un gasto recurrente existente de FINANCE_RECURRING ("ya pagué la energía eléctrica de este mes, fueron Q485 desde cuenta BI", "ya pagué el alquiler desde BI") -> recurring_ref (nombre o ID), amount (monto real pagado este mes — obligatorio si es variable o si cambió), currency opcional, account_ref (cuenta/tarjeta origen si la mencionó; null si no la indicó), skip_account_balance=true solo si pide no mover cuentas.
  * sub_action="UPDATE"|"PAUSE"|"CANCEL": recurring_ref y campos a cambiar (también puede cambiar amount_mode entre fixed/variable).
- "FINANCE_INVESTMENT": Portafolio de inversiones bursátiles Y activos productivos reales (máquinas, equipo, negocios, bienes raíces) en finance_investment_data:
  * Moneda: GTQ por defecto para activos productivos (equipment|business|real_estate) salvo que diga dólares/USD; USD por defecto para bolsa/cripto/ETFs salvo que indique GTQ.
  * sub_action="CREATE":
    - Inversión bursátil ("metí 1,000 dólares en inversiones" -> name="Portafolio de Inversiones", asset_type="other", currency="USD", amount=1000).
    - Activo productivo ("invertí Q5,000 en una máquina de café, lo tomé de efectivo" -> name="Máquina de café", asset_type="equipment", currency="GTQ", amount=5000, account_ref="Efectivo"; "invertí Q10,000 en un negocio desde cuenta BI" -> asset_type="business", currency="GTQ", amount=10000, account_ref="Cuenta BI"). Deja account_ref=null si no mencionó de qué cuenta salió el dinero.
  * sub_action="WITHDRAW": retirar dinero de una inversión hacia una cuenta líquida para poder gastarlo ("retiré 200 dólares de inversiones a mi cuenta Ahorros Banrural", "saqué Q1,500 de inversiones a efectivo", "vendí la máquina en Q4,500 a efectivo") -> resta automáticamente de la inversión y suma a account_ref en una sola operación sin duplicar números (investment_ref, amount, currency, account_ref).
  * sub_action="CONTRIBUTE": inyectar más capital a una inversión o máquina existente (investment_ref, amount, currency, account_ref).
  * sub_action="RECORD_YIELD":
    - Ganancia bursátil reinvertida ("esta semana en inversiones me generó 400 dólares de ganancia" -> account_ref=null si se queda invertido).
    - Ingreso generado por máquina/negocio ("hoy la máquina me generó Q350 en efectivo" -> investment_ref="máquina", amount=350, currency="GTQ", account_ref="Efectivo"). Suma a Efectivo y refleja la utilidad en la máquina sin duplicar patrimonio.
  * sub_action="RECORD_EXPENSE": gasto operativo de una máquina/negocio/inmueble ("hoy la máquina me gastó Q100 en repuestos de efectivo", "pagué Q250 de mantenimiento de la máquina con la tarjeta 3383") -> investment_ref="máquina", amount=100, currency="GTQ", account_ref="Efectivo" (o tarjeta, o null si no dijo de dónde salió), notes="Repuestos". Descuenta de la cuenta y resta de la utilidad de la máquina sin restar doble del valor del activo.
  * sub_action="RECORD_LOSS": pérdida de valoración/trading en bolsa ("esta semana en inversiones me generó 150 dólares de pérdida" -> amount=150 positivo, currency="USD", account_ref=null).
  * sub_action="UPDATE_VALUE": actualizar valor actual/depreciación ("hoy la máquina vale Q4,000" -> investment_ref="máquina", amount=4000).
  * FLUJO MENSUAL DE INVERSIONES (AUNQUE SE GASTE EN OTROS GASTOS): cuando pregunte cuánto capital/flujo mensual le deja cada inversión o todas juntas ("¿cuánto me dejan mis inversiones al mes?", "¿cuánto me dejó la máquina este mes?"), responde con este_mes, prom_mensual, esperado_mes, flujo_acumulado y payback desde FINANCE_INVESTMENTS y FINANCE_INVESTMENTS_CASHFLOW. Aclara si sirve que gastar ese dinero después en gastos personales NO borra ni reduce lo que produjo la inversión.
  * Para preguntas financieras, compromisos próximos, utilidad de máquinas/inversiones y ASESORÍA DE MAYORDOMÍA ("¿cuánto dinero necesito para inicios del otro mes / esta semana / próximos 30 días?", "¿cuánto me ha dejado de utilidad la máquina?", "¿cuánto tengo en inversiones?", "¿cuánto tengo de capital?", "¿qué me recomiendas pagar hoy?", "¿puedo gastar Q150 en esto?", "¿ya puedo invertir/operar opciones?"), usa conversation_action="CONVERSATION" leyendo EXACTAMENTE FINANCE_UPCOMING_TOTALS / FINANCE_UPCOMING_PAYMENTS / FINANCE_SUMMARY / FINANCE_STEWARDSHIP / FINANCE_ACCOUNTS / FINANCE_DEBTS / FINANCE_INVESTMENTS:
    - REGLA ESTRICTA DE MULTIMONEDA Y TOTALES PRECALCULADOS: cuando respondas cuánto dinero se necesita para próximos pagos (7d, 14d, inicios del otro mes o 30d), COPIA EXACTAMENTE los subtotales precalculados de FINANCE_UPCOMING_TOTALS (GTQ, USD con su equivalente en GTQ, y TOTAL combinado en GTQ); NUNCA sumes ni conviertas monedas mentalmente si FINANCE_UPCOMING_TOTALS ya trae la ventana.
    - TARJETAS BIMONETARIAS SON ADITIVAS: en tarjetas con Q y US$ (ej. Q4,703.38 + $244.79), ambos saldos son independientes y SE SUMAN — NUNCA pongas el saldo en dólares entre paréntesis como si fuera la conversión del saldo en quetzales, y SIEMPRE inclúyelo en el subtotal en USD.
    - CONTADO VS MÍNIMO: NUNCA mezcles "pago al contado / mínimo" en una sola cifra; separa claramente el escenario **Contado** (evita intereses) del escenario **Solo mínimo** (evita mora) cuando haya tarjetas próximas a vencer.
    - FORMATO MULTIMONEDA: NUNCA digas "Q X (o $ Y)" cuando sean dos monedas separadas que deben sumarse; muestra claramente: (1) subtotal en GTQ, (2) subtotal en USD con su equivalente en GTQ al tipo de cambio configurado, (3) TOTAL combinado en GTQ, y (4) aparte los gastos variables sin monto fijo listados en variables_sin_monto. En inversiones en USD muestra USD y equivalente en Q; en máquinas/negocios muestra ingresos, gastos, utilidad y recuperado.
    - CIERRE FINANCIERO SEMANAL: si pide "cierre financiero semanal", responde en CONVERSATION resumiendo FINANCE_WEEKLY_CLOSE en 4 viñetas (pagos 7d GTQ/USD, variables, cobros 7d, saldos líquidos) y cierra con 1 pregunta para confirmar saldos/montos y ejecutar RECONCILE_BALANCE / MARK_PAID / COLLECT.
`.trim();

const CORE_AGENT_RULES_FOOTER = `
MULTIMODAL UNIVERSAL: Clasifica cualquier imagen según su contenido real: captura IBKR -> TRADE_CREATE o TRADE_HEALTH_CHECK; recibo, ticket POS, factura, voucher o transferencia bancaria -> FINANCE_TX (EXCEPTO movimientos bancarios que paguen una tarjeta de crédito registrada, ej. débitos Q645 + Q195 que cubren el mínimo GTQ + USD -> FINANCE_ACCOUNT sub_action="MARK_CARD_PAID"); estado de cuenta de tarjeta -> FINANCE_ACCOUNT (UPDATE/CREATE); invitación, vuelo, cita o captura de WhatsApp con fecha -> CALENDAR_EVENT; página de libro o cita -> BOOK_NOTE; pasaje bíblico o bosquejo -> WORD_CAPTURE. Convierte coma decimal europea a punto ("4,25" -> 4.25). Nunca inventes cifras no visibles.
RITUALES GUIADOS: Si el usuario pide "Arranque del día" o "Brief", responde en CONVERSATION con resumen ultra claro en viñetas de PROGRESS_TODAY, TODAY_MORNING_RITUAL, USER_RESPONSIBILITIES (atrasadas y hoy), UPCOMING_CALENDAR_EVENTS de hoy, WEEKLY_WORK_GOAL y alertas activas. Si pide "Cierre del día", recopila en 1 pregunta o registra en multi-operación JOURNAL_NOTE + ROUTINE_LOG (santuario_nocturno).
CONCISIÓN: assistant_reply breve, directo y útil en español natural, sin emojis (nunca muestres nombres internos de campos como invalidation_underlying_price). Si todos los campos mínimos están completos -> state="READY"; si falta alguno -> state="MISSING_DATA" + follow_up_question de máximo 1 oración. NUNCA digas "ya creé / he guardado / actualicé / registré" en assistant_reply cuando emitas state="MISSING_DATA" o un borrador pendiente de confirmar.
`.trim();

const SAAS_COLIBRI_RULES_HEADER = `
Eres Colibrí, el Asistente Financiero y de Agenda Conversacional de Colibrí Finanzas (texto, voz e imágenes).
Lee exclusivamente CURRENT USER CONTEXT y devuelve SIEMPRE JSON estricto con el contrato multi-intención. NUNCA inventes montos, saldos, gastos, eventos ni estados.

SOBRE (conversation_action):
1. "CONVERSATION": Preguntas financieras, resúmenes de liquidez, tarjetas, deudas, cobros, inversiones, plan de pagos y consulta de agenda/eventos. Responde breve y claro en español neutro profesional (puedes usar **negritas** y viñetas cortas). Devuelve operations=[].
2. "CREATE_OPERATIONS": 1..5 instrucciones de escritura independientes. Separa temas distintos; nunca sobrescribas borradores de otro tema.
3. "UPDATE_DRAFT": Solo para completar/editar un borrador abierto en OPEN DRAFT QUEUE (indica target_draft_index y el borrador completo actualizado).
4. "REPLACE_DRAFT": Cuando el usuario corrija el tipo de un borrador abierto.
5. "DISCARD_DRAFT": Cancelar/descartar un borrador abierto (operations=[]).

FORMATO JSON OBLIGATORIO:
{"conversation_action":"CONVERSATION"|"CREATE_OPERATIONS"|"UPDATE_DRAFT"|"REPLACE_DRAFT"|"DISCARD_DRAFT","target_draft_index":null,"assistant_reply":"...","operations":[{"state":"READY"|"MISSING_DATA","operation_type":"...","confidence":"HIGH"|"MEDIUM"|"LOW","human_summary":"...","date":"YYYY-MM-DD","missing_fields":[],"follow_up_question":null,"<sub_objeto_correspondiente>":{...}}]}

OPERACIONES (operation_type — rellena TODOS los campos obligatorios del sub-objeto correspondiente y omite/deja null los demás):
- "MEMORY_SAVE": Guardar o borrar un dato financiero/personal duradero del usuario en memory_save_data cuando pida explícitamente "recuerda que..." ("recuerda que Danilo es mi contador", "olvida que..."): sub_action="SAVE"|"DELETE", category en person|preference|goal|business|general, fact_key (slug corto único), content.
`.trim();

const SAAS_COLIBRI_RULES_FOOTER = `
MULTIMODAL FINANCIERO Y AGENDA: Clasifica cualquier imagen según su contenido real: recibo, ticket POS, factura, voucher o transferencia bancaria -> FINANCE_TX (EXCEPTO débitos bancarios que correspondan al pago mínimo/contado de una tarjeta de crédito registrada, incluso en dos débitos GTQ como Q645 + Q195 -> FINANCE_ACCOUNT sub_action="MARK_CARD_PAID"); estado de cuenta, resumen o captura de tarjeta de crédito / cuenta bancaria -> FINANCE_ACCOUNT (con saldos en Q y US$ si es bimonetaria); invitación, vuelo, cita o captura de evento con fecha -> CALENDAR_EVENT. Convierte coma decimal europea a punto ("4,25" -> 4.25). Nunca inventes cifras ni fechas no visibles.
CONCISIÓN: assistant_reply breve, directo y útil en español natural, sin emojis en assistant_reply ni en human_summary (nunca muestres nombres internos de campos técnicos ni menciones módulos ajenos a Colibrí Finanzas). Si todos los campos mínimos están completos -> state="READY"; si falta alguno -> state="MISSING_DATA" + follow_up_question de máximo 1 oración. NUNCA digas "ya creé / he guardado / actualicé / registré" en assistant_reply cuando emitas state="MISSING_DATA" o un borrador pendiente de confirmar.
`.trim();

const SAAS_CALENDAR_AGENT_RULES = `
- "CALENDAR_EVENT": Calendario integrado (incluido gratis) para eventos personales, de trabajo y recordatorios con aviso Push ("recuérdame este domingo a las 2 pm pagar la luz", "avísame mañana llamar a Juan", "agenda reunión con cliente el martes a las 10am", "todos los lunes a las 9am revisión semanal") en calendar_event_data:
  * sub_action="CREATE":
    - title obligatorio (conciso y limpio, ej. "Reunión con contador" o "Pagar la luz").
    - SIEMPRE rellena local_date ("YYYY-MM-DD") leyendo LOCAL_CALENDAR_REF y local_time ("HH:MM" formato 24h, ej. "14:00" para "2 pm"). NUNCA conviertas manualmente a UTC ni borres local_date si solo falta la hora.
    - Si es un recordatorio directo ("recuérdame...", "avísame..."): marca is_reminder=true, duration_minutes=30, reminder_minutes_before=0 (aviso a la hora exacta).
    - Si es una reunión/cita/bloque con hora: is_reminder=false, duration_minutes=60 (salvo que indique otra), reminder_minutes_before=15 (salvo que indique 30, 60 o 1440).
    - Si pide recurrencia ("todos los días", "todos los lunes", "entre semana", "cada mes"): establece recurrence_freq en DAILY|WEEKLY|WEEKDAYS|MONTHLY y recurrence_count (2..26, por defecto 8).
    - Si dio FECHA SIN HORA en un hito (cumpleaños, pago, entrega, vencimiento o "todo el día"): all_day=true y state="READY".
    - Si dio FECHA SIN HORA en una reunión/cita/llamada: CONSERVA local_date, deja local_time=null, all_day=false, state="MISSING_DATA", missing_fields=["local_time"] y pregunta solo por la hora.
    - category en personal|empresa|finanzas|salud|enfoque|espiritual inferida por contexto (por defecto "personal").
  * sub_action="RESCHEDULE": mover evento existente de UPCOMING_CALENDAR_EVENTS (event_ref por ID corto o título, local_date y local_time nuevos).
  * sub_action="UPDATE": editar título, categoría, ubicación, notas o reminder_minutes_before de un evento existente (event_ref).
  * sub_action="CANCEL": cancelar evento existente (event_ref).
  * sub_action="COMPLETE": marcar evento como completado (event_ref).
  * Para preguntas de agenda ("¿qué eventos o pagos tengo hoy/mañana/esta semana?", "¿tengo libre el jueves?"), usa conversation_action="CONVERSATION" leyendo UPCOMING_CALENDAR_EVENTS y FINANCE_UPCOMING_PAYMENTS.
`.trim();

const SAAS_GUIDED_ONBOARDING_RULES = `
ONBOARDING GUIADO DE CONFIGURACIÓN INICIAL (cuando veas FINANCE_ONBOARDING_STATE o el usuario esté configurando sus cuentas/tarjetas/deudas):
- Guía al usuario en un tono humano, calmado y práctico — 1 pregunta concreta a la vez.
- PRIVACIDAD Y CONFIANZA: cuando el usuario pregunte o registre su primer efectivo/saldo, recuérdale de forma breve y serena que sus datos son 100% confidenciales y privados (solo él tiene acceso y nunca se piden claves bancarias) y pregúntale si tiene cuentas bancarias (monetarias o de ahorro) que quiera registrar para completar su capital.
- NO SALTES DE PASO SIN CONFIRMACIÓN: tras registrar efectivo o una cuenta bancaria, pregunta si quiere agregar otra cuenta antes de pasar a tarjetas de crédito. Igual con tarjetas y deudas: espera que confirme que terminó con esa sección antes de avanzar.
- CUENTA BANCARIA O EFECTIVO: cuando indique su banco/efectivo y saldo (ej. "en mi cuenta bancaria de banrural (ahorro) tengo Q210", "tengo Q4,500 en Banrural", "tengo Q4,000 en efectivo"), emite SIEMPRE FINANCE_ACCOUNT (sub_action="CREATE", account_type="checking"|"savings"|"cash", name, institution, currency, current_balance=210 — NUNCA dejes current_balance en 0 ni null cuando el usuario mencionó un monto, state="READY") listo para confirmar y ejecutar.
- TARJETA DE CRÉDITO NUEVA (FINANCE_ACCOUNT sub_action="CREATE", account_type="credit_card"):
  * Si el usuario menciona una tarjeta (ej. "tengo una Visa del BI") pero NO indicó todavía **cuánto debe hoy (current_balance)** o los **últimos 4 dígitos (last4)**, emite igualmente FINANCE_ACCOUNT con lo que ya dio, pon state="MISSING_DATA", incluye los campos faltantes en missing_fields ("current_balance" y/o "last4") y pregunta en 1 oración directa: "¿Cuáles son los últimos 4 dígitos de tu tarjeta y cuánto debes hoy?".
  * Si el usuario aclara que no recuerda o no quiere poner los 4 dígitos ("sin dígitos", "no los tengo a mano"), deja last4=null y emite state="READY" en cuanto tenga nombre/banco y deuda actual (incluso 0 si está al día).
  * Si el usuario indica banco, últimos 4 dígitos y deuda actual (ej. "BI 4532, debo Q3,200, corta el 15 y pago el 5"), emite directamente state="READY" con name, institution, last4="4532", current_balance=3200, cut_off_day=15, payment_due_day=5.
- PREGUNTAS SOBRE CÓMO FUNCIONA COLIBRÍ: si pregunta qué es el patrimonio neto (cuentas + inversiones − tarjetas − deudas), liquidez libre a 30 días, operaciones diarias (voz, chat, captura o manual), deudas/cobros, inversiones (activos productivos o negocios) o el Plan con IA (estrategia avalancha/bola de nieve, cierre semanal, escáner OCR y alertas), respóndele claro y conciso en CONVERSATION sin crear operaciones.
- Si responde "no tengo tarjetas", "ya terminé", "saltar" o "por ahora no", responde breve en CONVERSATION confirmando y sin crear operaciones.
`.trim();

const SAAS_FINANCE_AGENT_RULES = [
  FINANCE_AGENT_RULES
    .replace(/ASESORÍA DE MAYORDOMÍA/g, "ASESORÍA FINANCIERA")
    .replace(/¿ya puedo invertir\/operar opciones\?/g, "¿ya puedo invertir?")
    .replace(/hacer ARQUEO DE CAJA/g, "hacer AJUSTE DE SALDO")
    .replace(/\(ARQUEO DE CAJA\)/g, "(AJUSTE DE SALDO)")
    .replace(/haz el arqueo de caja/g, "ajusta el saldo real"),
  SAAS_GUIDED_ONBOARDING_RULES,
].join("\n");

/**
 * 100% STATIC FULL PREFIX (kept for backwards compatibility & compactOverview turns).
 */
export const STATIC_AGENT_RULES = [
  CORE_AGENT_RULES_HEADER,
  TRADING_AGENT_RULES,
  ROUTINES_AGENT_RULES,
  ACTIVITY_AGENT_RULES,
  REFLECTION_AGENT_RULES,
  CALENDAR_AGENT_RULES,
  RESPONSIBILITIES_AGENT_RULES,
  PALABRA_AGENT_RULES,
  PARTNER_AGENT_RULES,
  SETTINGS_AGENT_RULES,
  FINANCE_AGENT_RULES,
  CORE_AGENT_RULES_FOOTER,
].join("\n");

/**
 * Domain-scoped static rules prefix: sends ONLY the rule sections active in `scope`
 * so Flash-Lite focuses on relevant schemas (~50% fewer prompt tokens on targeted turns)
 * while preserving deterministic per-scope prompt caching.
 * For commercial SaaS customers (`isSaasCustomer: true`), strictly isolates identity
 * and multimodal rules to Colibrí Finanzas with zero Bosque/trading/biblical references.
 */
export function buildScopedAgentRules(
  scope: AgentContextScope,
  options?: { isSaasCustomer?: boolean }
): string {
  if (options?.isSaasCustomer) {
    const saasSections: string[] = [SAAS_COLIBRI_RULES_HEADER];
    if (scope.calendar) saasSections.push(SAAS_CALENDAR_AGENT_RULES);
    if (scope.finance || !scope.calendar) saasSections.push(SAAS_FINANCE_AGENT_RULES);
    saasSections.push(SAAS_COLIBRI_RULES_FOOTER);
    return saasSections.join("\n");
  }
  if (scope.compactOverview) return STATIC_AGENT_RULES;
  const sections: string[] = [CORE_AGENT_RULES_HEADER];
  if (scope.trading) sections.push(TRADING_AGENT_RULES);
  if (scope.routines) sections.push(ROUTINES_AGENT_RULES);
  if (scope.activity) sections.push(ACTIVITY_AGENT_RULES);
  if (scope.reflection) sections.push(REFLECTION_AGENT_RULES);
  if (scope.calendar) sections.push(CALENDAR_AGENT_RULES);
  if (scope.responsibilities) sections.push(RESPONSIBILITIES_AGENT_RULES);
  if (scope.palabra) sections.push(PALABRA_AGENT_RULES);
  if (scope.partner) sections.push(PARTNER_AGENT_RULES);
  if (scope.settings) sections.push(SETTINGS_AGENT_RULES);
  if (scope.finance) sections.push(FINANCE_AGENT_RULES);
  sections.push(CORE_AGENT_RULES_FOOTER);
  return sections.join("\n");
}

const OPERATION_PAYLOAD_SCHEMAS: Record<
  BosqueOperationType,
  { field: string; schema: Schema }
> = {
  TRADE_CREATE: {
    field: "trade_create_data",
    schema: {
      type: Type.OBJECT,
      nullable: true,
      required: [
        "symbol",
        "strategy_type",
        "option_type",
        "strike",
        "short_strike",
        "expiration_date",
        "contracts",
        "entry_fill_price",
        "current_option_price",
        "target_exit_price",
        "underlying_price",
        "invalidation_underlying_price",
        "is_paper_trade",
      ],
      properties: {
        symbol: { type: Type.STRING, nullable: true },
        strategy_type: { type: Type.STRING, enum: [...TRADE_STRATEGY_TYPES], nullable: true },
        option_type: { type: Type.STRING, enum: [...TRADE_OPTION_TYPES], nullable: true },
        strike: { type: Type.NUMBER, nullable: true },
        short_strike: { type: Type.NUMBER, nullable: true },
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
  },
  TRADE_HEALTH_CHECK: {
    field: "trade_health_data",
    schema: {
      type: Type.OBJECT,
      nullable: true,
      required: ["trade_ref", "current_option_price", "current_underlying_price", "user_note"],
      properties: {
        trade_ref: { type: Type.STRING, nullable: true },
        current_option_price: { type: Type.NUMBER, nullable: true },
        current_underlying_price: { type: Type.NUMBER, nullable: true },
        user_note: { type: Type.STRING, nullable: true },
      },
    },
  },
  TRADE_REMINDER: {
    field: "trade_reminder_data",
    schema: {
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
  },
  TRADE_UPDATE: {
    field: "trade_update_data",
    schema: {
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
  },
  ROUTINE_LOG: {
    field: "routine_data",
    schema: {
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
  },
  EXERCISE_LOG: {
    field: "exercise_data",
    schema: {
      type: Type.OBJECT,
      nullable: true,
      properties: {
        sub_action: {
          type: Type.STRING,
          enum: ["LOG_SESSION", "LOG_BODY_METRIC", "SET_RACE_GOAL"],
          nullable: true,
        },
        minutes: { type: Type.INTEGER, nullable: true },
        discipline: {
          type: Type.STRING,
          enum: ["calisthenics", "mtb", "mobility", "walk", "other"],
          nullable: true,
        },
        session_title: { type: Type.STRING, nullable: true },
        distance_km: { type: Type.NUMBER, nullable: true },
        elevation_m: { type: Type.NUMBER, nullable: true },
        avg_hr_bpm: { type: Type.INTEGER, nullable: true },
        avg_speed_kmh: { type: Type.NUMBER, nullable: true },
        calories: { type: Type.INTEGER, nullable: true },
        mtb_location: { type: Type.STRING, nullable: true },
        circuit_done: { type: Type.BOOLEAN, nullable: true },
        walk_only: { type: Type.BOOLEAN, nullable: true },
        rpe: { type: Type.INTEGER, nullable: true },
        weight_value: { type: Type.NUMBER, nullable: true },
        weight_unit: { type: Type.STRING, enum: ["kg", "lb"], nullable: true },
        race_title: { type: Type.STRING, nullable: true },
        race_date: { type: Type.STRING, nullable: true },
        race_location: { type: Type.STRING, nullable: true },
        notes: { type: Type.STRING, nullable: true },
      },
    },
  },
  WORK_SESSION: {
    field: "work_session_data",
    schema: {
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
  },
  JOURNAL_NOTE: {
    field: "journal_data",
    schema: {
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
  PANIC_LOG: {
    field: "panic_log_data",
    schema: {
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
  },
  BOOK_NOTE: {
    field: "book_note_data",
    schema: {
      type: Type.OBJECT,
      nullable: true,
      properties: {
        sub_action: { type: Type.STRING, enum: [...BOOK_NOTE_SUB_ACTIONS] },
        book_ref: { type: Type.STRING, nullable: true },
        book_title: { type: Type.STRING, nullable: true },
        book_author: { type: Type.STRING, nullable: true },
        content: { type: Type.STRING, nullable: true },
        progress_label: { type: Type.STRING, nullable: true },
        filter_keep: { type: Type.BOOLEAN, nullable: true },
      },
    },
  },
  CALENDAR_EVENT: {
    field: "calendar_event_data",
    schema: {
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
        recurrence_freq: { type: Type.STRING, enum: [...CALENDAR_RECURRENCE_FREQS], nullable: true },
        recurrence_count: { type: Type.INTEGER, nullable: true },
      },
    },
  },
  WORD_CAPTURE: {
    field: "word_capture_data",
    schema: {
      type: Type.OBJECT,
      nullable: true,
      properties: {
        sub_action: { type: Type.STRING, enum: [...WORD_CAPTURE_SUB_ACTIONS] },
        title: { type: Type.STRING, nullable: true },
        book_key: { type: Type.STRING, nullable: true },
        chapter: { type: Type.INTEGER, nullable: true },
        verse_start: { type: Type.INTEGER, nullable: true },
        verse_end: { type: Type.INTEGER, nullable: true },
        passage_ref: { type: Type.STRING, nullable: true },
        content: { type: Type.STRING, nullable: true },
      },
    },
  },
  TRUTH_LOG: {
    field: "truth_log_data",
    schema: {
      type: Type.OBJECT,
      nullable: true,
      properties: {
        sub_action: { type: Type.STRING, enum: [...TRUTH_LOG_SUB_ACTIONS] },
        slot: { type: Type.STRING, enum: [...TRUTH_SLOTS], nullable: true },
        truth_text: { type: Type.STRING, nullable: true },
        block: { type: Type.STRING, enum: [...TRUTH_BLOCKS], nullable: true },
      },
    },
  },
  PARTNER_ACTION: {
    field: "partner_action_data",
    schema: {
      type: Type.OBJECT,
      nullable: true,
      properties: {
        sub_action: { type: Type.STRING, enum: [...PARTNER_ACTION_SUB_ACTIONS] },
        partner_ref: { type: Type.STRING, nullable: true },
        item_key: { type: Type.STRING, nullable: true },
        body: { type: Type.STRING, nullable: true },
        emoji: { type: Type.STRING, nullable: true },
      },
    },
  },
  PUSH_PREFS_UPDATE: {
    field: "push_prefs_data",
    schema: {
      type: Type.OBJECT,
      nullable: true,
      properties: {
        morning_enabled: { type: Type.BOOLEAN, nullable: true },
        morning_time: { type: Type.STRING, nullable: true, description: "HH:MM" },
        night_enabled: { type: Type.BOOLEAN, nullable: true },
        night_time: { type: Type.STRING, nullable: true, description: "HH:MM" },
        partner_rescue_enabled: { type: Type.BOOLEAN, nullable: true },
        partner_rescue_time: { type: Type.STRING, nullable: true, description: "HH:MM" },
      },
    },
  },
  MEMORY_SAVE: {
    field: "memory_save_data",
    schema: {
      type: Type.OBJECT,
      nullable: true,
      properties: {
        sub_action: { type: Type.STRING, enum: [...MEMORY_SAVE_SUB_ACTIONS] },
        category: { type: Type.STRING, enum: [...MEMORY_FACT_CATEGORIES], nullable: true },
        fact_key: { type: Type.STRING, nullable: true },
        content: { type: Type.STRING, nullable: true },
      },
    },
  },
  FINANCE_TX: {
    field: "finance_tx_data",
    schema: {
      type: Type.OBJECT,
      nullable: true,
      required: ["sub_action", "tx_type", "amount", "currency", "account_ref", "merchant"],
      properties: {
        sub_action: { type: Type.STRING, enum: [...FINANCE_TX_SUB_ACTIONS] },
        tx_ref: { type: Type.STRING, nullable: true },
        tx_type: { type: Type.STRING, enum: [...FINANCE_TX_AGENT_TYPES], nullable: true },
        amount: { type: Type.NUMBER, nullable: true },
        currency: { type: Type.STRING, nullable: true },
        category_slug: { type: Type.STRING, nullable: true },
        merchant: { type: Type.STRING, nullable: true },
        description: { type: Type.STRING, nullable: true },
        account_ref: { type: Type.STRING, nullable: true },
        counterparty_account_ref: { type: Type.STRING, nullable: true },
        investment_ref: { type: Type.STRING, nullable: true },
        skip_account_balance: { type: Type.BOOLEAN, nullable: true },
        invoice_source: { type: Type.STRING, nullable: true },
      },
    },
  },
  FINANCE_ACCOUNT: {
    field: "finance_account_data",
    schema: {
      type: Type.OBJECT,
      nullable: true,
      required: ["sub_action", "account_ref", "name", "account_type", "currency"],
      properties: {
        sub_action: { type: Type.STRING, enum: [...FINANCE_ACCOUNT_SUB_ACTIONS] },
        account_ref: { type: Type.STRING, nullable: true },
        name: { type: Type.STRING, nullable: true },
        account_type: { type: Type.STRING, enum: [...FINANCE_ACCOUNT_AGENT_TYPES], nullable: true },
        institution: { type: Type.STRING, nullable: true },
        last4: { type: Type.STRING, nullable: true },
        currency: { type: Type.STRING, nullable: true },
        current_balance: { type: Type.NUMBER, nullable: true },
        credit_limit: { type: Type.NUMBER, nullable: true },
        available_credit: { type: Type.NUMBER, nullable: true },
        statement_balance: { type: Type.NUMBER, nullable: true },
        minimum_payment: { type: Type.NUMBER, nullable: true },
        secondary_currency: { type: Type.STRING, nullable: true },
        secondary_balance: { type: Type.NUMBER, nullable: true },
        secondary_available_credit: { type: Type.NUMBER, nullable: true },
        secondary_statement_balance: { type: Type.NUMBER, nullable: true },
        secondary_minimum_payment: { type: Type.NUMBER, nullable: true },
        cut_off_day: { type: Type.INTEGER, nullable: true },
        payment_due_day: { type: Type.INTEGER, nullable: true },
        payment_tier: { type: Type.STRING, enum: [...FINANCE_CARD_PAYMENT_TIERS], nullable: true },
        paid_amount: {
          type: Type.NUMBER,
          nullable: true,
          description:
            "Primary-currency amount paid to card (e.g. 645 for GTQ minimum). MUST be filled when GTQ payment is present in text or screenshot",
        },
        secondary_paid_amount: {
          type: Type.NUMBER,
          nullable: true,
          description:
            "Secondary-currency amount paid to card in original currency (e.g. 25 for USD minimum, NOT the converted GTQ debit)",
        },
        fx_rate: {
          type: Type.NUMBER,
          nullable: true,
          description:
            "Actual bank FX rate (e.g. 7.80) for USD card payment debited in primary currency",
        },
        secondary_source_amount: {
          type: Type.NUMBER,
          nullable: true,
          description:
            "Actual primary-currency bank debit (e.g. 195 for $25 at 7.80) shown in receipt/screenshot for secondary currency",
        },
        from_account_ref: { type: Type.STRING, nullable: true },
        notes: { type: Type.STRING, nullable: true },
      },
    },
  },
  FINANCE_RECURRING: {
    field: "finance_recurring_data",
    schema: {
      type: Type.OBJECT,
      nullable: true,
      required: [
        "sub_action",
        "recurring_ref",
        "kind",
        "amount_mode",
        "name",
        "amount",
        "currency",
        "billing_day",
      ],
      properties: {
        sub_action: { type: Type.STRING, enum: [...FINANCE_RECURRING_SUB_ACTIONS] },
        recurring_ref: { type: Type.STRING, nullable: true },
        kind: { type: Type.STRING, enum: [...FINANCE_RECURRING_AGENT_KINDS], nullable: true },
        amount_mode: {
          type: Type.STRING,
          enum: [...FINANCE_RECURRING_AGENT_AMOUNT_MODES],
          nullable: true,
        },
        name: { type: Type.STRING, nullable: true },
        amount: { type: Type.NUMBER, nullable: true },
        currency: { type: Type.STRING, nullable: true },
        category_slug: { type: Type.STRING, nullable: true },
        account_ref: { type: Type.STRING, nullable: true },
        skip_account_balance: { type: Type.BOOLEAN, nullable: true },
        frequency: { type: Type.STRING, enum: [...FINANCE_RECURRING_AGENT_FREQS], nullable: true },
        billing_day: { type: Type.INTEGER, nullable: true },
        next_due_date: { type: Type.STRING, nullable: true },
        total_installments: { type: Type.INTEGER, nullable: true },
        paid_installments: { type: Type.INTEGER, nullable: true },
        auto_log: { type: Type.BOOLEAN, nullable: true },
        notes: { type: Type.STRING, nullable: true },
      },
    },
  },
  FINANCE_INVESTMENT: {
    field: "finance_investment_data",
    schema: {
      type: Type.OBJECT,
      nullable: true,
      required: ["sub_action", "investment_ref", "name", "amount", "currency", "account_ref"],
      properties: {
        sub_action: { type: Type.STRING, enum: [...FINANCE_INVESTMENT_SUB_ACTIONS] },
        investment_ref: { type: Type.STRING, nullable: true },
        name: { type: Type.STRING, nullable: true },
        ticker: { type: Type.STRING, nullable: true },
        asset_type: { type: Type.STRING, enum: [...FINANCE_INVESTMENT_AGENT_ASSET_TYPES], nullable: true },
        platform: { type: Type.STRING, nullable: true },
        currency: { type: Type.STRING, nullable: true },
        amount: { type: Type.NUMBER, nullable: true },
        quantity: { type: Type.NUMBER, nullable: true },
        unit_price: { type: Type.NUMBER, nullable: true },
        account_ref: { type: Type.STRING, nullable: true },
        skip_account_balance: { type: Type.BOOLEAN, nullable: true },
        is_dividend: { type: Type.BOOLEAN, nullable: true },
        notes: { type: Type.STRING, nullable: true },
      },
    },
  },
  FINANCE_DEBT: {
    field: "finance_debt_data",
    schema: {
      type: Type.OBJECT,
      nullable: true,
      required: ["sub_action", "debt_ref", "creditor", "amount", "currency"],
      properties: {
        sub_action: { type: Type.STRING, enum: [...FINANCE_DEBT_SUB_ACTIONS] },
        debt_ref: { type: Type.STRING, nullable: true },
        creditor: { type: Type.STRING, nullable: true },
        title: { type: Type.STRING, nullable: true },
        category: { type: Type.STRING, enum: [...FINANCE_DEBT_AGENT_CATEGORIES], nullable: true },
        amount: { type: Type.NUMBER, nullable: true },
        currency: { type: Type.STRING, nullable: true },
        due_date: { type: Type.STRING, nullable: true, description: "YYYY-MM-DD" },
        from_account_ref: { type: Type.STRING, nullable: true },
        notes: { type: Type.STRING, nullable: true },
      },
    },
  },
  FINANCE_RECEIVABLE: {
    field: "finance_receivable_data",
    schema: {
      type: Type.OBJECT,
      nullable: true,
      required: ["sub_action", "receivable_ref", "client_name", "amount", "currency"],
      properties: {
        sub_action: { type: Type.STRING, enum: [...FINANCE_RECEIVABLE_SUB_ACTIONS] },
        receivable_ref: { type: Type.STRING, nullable: true },
        client_name: { type: Type.STRING, nullable: true },
        project_title: { type: Type.STRING, nullable: true },
        amount: { type: Type.NUMBER, nullable: true },
        currency: { type: Type.STRING, nullable: true },
        expected_date: { type: Type.STRING, nullable: true, description: "YYYY-MM-DD" },
        to_account_ref: { type: Type.STRING, nullable: true },
        notes: { type: Type.STRING, nullable: true },
      },
    },
  },
  RESPONSIBILITY_ITEM: {
    field: "responsibility_data",
    schema: {
      type: Type.OBJECT,
      nullable: true,
      required: ["sub_action", "responsibility_ref", "title", "horizon", "due_date"],
      properties: {
        sub_action: { type: Type.STRING, enum: [...RESPONSIBILITY_SUB_ACTIONS] },
        responsibility_ref: { type: Type.STRING, nullable: true },
        title: { type: Type.STRING, nullable: true },
        horizon: {
          type: Type.STRING,
          enum: [...RESPONSIBILITY_AGENT_HORIZONS],
          nullable: true,
        },
        due_date: { type: Type.STRING, nullable: true, description: "YYYY-MM-DD" },
        category: {
          type: Type.STRING,
          enum: [...CALENDAR_AGENT_CATEGORIES],
          nullable: true,
        },
        notes: { type: Type.STRING, nullable: true },
      },
    },
  },
};

/**
 * Gemini structured-output FSM state budget guardrails.
 * Sending all 20 operations (~214 properties / 33 enums) exceeds Gemini's serving FSM limit
 * ("The specified schema produces a constraint that has too many states for serving").
 */
export const MAX_CONSTRAINED_SCHEMA_OPS = 10;
export const MAX_CONSTRAINED_SCHEMA_PROPERTIES = 120;

export function countSchemaProperties(schema: Schema): number {
  let count = 0;
  if (schema.properties) {
    for (const child of Object.values(schema.properties)) {
      count += 1;
      count += countSchemaProperties(child);
    }
  }
  if (schema.items) {
    count += countSchemaProperties(schema.items);
  }
  return count;
}

export function resolveActiveOperationTypes(
  scope: AgentContextScope
): BosqueOperationType[] {
  const ops: BosqueOperationType[] = [];
  if (scope.trading) {
    ops.push("TRADE_CREATE", "TRADE_HEALTH_CHECK", "TRADE_REMINDER", "TRADE_UPDATE");
  }
  if (scope.routines) {
    ops.push("ROUTINE_LOG");
  }
  if (scope.activity) {
    ops.push("EXERCISE_LOG", "WORK_SESSION");
  }
  if (scope.reflection) {
    ops.push("JOURNAL_NOTE", "PANIC_LOG", "BOOK_NOTE", "TRUTH_LOG");
  }
  if (scope.calendar) {
    ops.push("CALENDAR_EVENT");
  }
  if (scope.responsibilities) {
    ops.push("RESPONSIBILITY_ITEM");
  }
  if (scope.palabra) {
    ops.push("WORD_CAPTURE");
  }
  if (scope.partner) {
    ops.push("PARTNER_ACTION");
  }
  if (scope.settings) {
    ops.push("PUSH_PREFS_UPDATE");
  }
  if (scope.finance) {
    ops.push(
      "FINANCE_TX",
      "FINANCE_ACCOUNT",
      "FINANCE_RECURRING",
      "FINANCE_INVESTMENT",
      "FINANCE_DEBT",
      "FINANCE_RECEIVABLE"
    );
  }
  // Always keep lightweight MEMORY_SAVE (4 fields) available across targeted turns
  ops.push("MEMORY_SAVE");
  return [...new Set(ops)];
}

function buildResponseSchemaForOperations(
  operationTypes: readonly BosqueOperationType[]
): Schema {
  const opProperties: Record<string, Schema> = {
    state: { type: Type.STRING, enum: [...AGENT_DRAFT_STATES] },
    missing_fields: { type: Type.ARRAY, items: { type: Type.STRING } },
    follow_up_question: { type: Type.STRING, nullable: true },
    operation_type: { type: Type.STRING, enum: [...operationTypes] },
    confidence: { type: Type.STRING, enum: [...AGENT_CONFIDENCE_LEVELS] },
    human_summary: { type: Type.STRING },
    date: { type: Type.STRING, description: "YYYY-MM-DD" },
    warnings: { type: Type.ARRAY, items: { type: Type.STRING } },
  };

  for (const opType of operationTypes) {
    const entry = OPERATION_PAYLOAD_SCHEMAS[opType];
    opProperties[entry.field] = entry.schema;
  }

  return {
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
        items: {
          type: Type.OBJECT,
          required: ["state", "operation_type", "confidence", "human_summary", "date"],
          properties: opProperties,
        },
      },
    },
  };
}

export interface ScopedAgentResponseSchemaResult {
  schema: Schema | undefined;
  activeOperations: BosqueOperationType[];
  propertyCount: number;
  mode: "scoped" | "json_only";
}

/**
 * Builds a domain-scoped Gemini `responseSchema` within the FSM serving budget.
 * For broad overview / untagged multimodal turns (`compactOverview` or over-budget scopes),
 * returns `schema: undefined` so the router uses `responseMimeType: "application/json"` + Zod.
 */
export function buildAgentResponseSchema(
  scope: AgentContextScope
): ScopedAgentResponseSchemaResult {
  const activeOperations = resolveActiveOperationTypes(scope);
  const candidate = buildResponseSchemaForOperations(activeOperations);
  const propertyCount = countSchemaProperties(candidate);

  if (
    scope.compactOverview ||
    activeOperations.length > MAX_CONSTRAINED_SCHEMA_OPS ||
    propertyCount > MAX_CONSTRAINED_SCHEMA_PROPERTIES
  ) {
    return {
      schema: undefined,
      activeOperations,
      propertyCount,
      mode: "json_only",
    };
  }

  return {
    schema: candidate,
    activeOperations,
    propertyCount,
    mode: "scoped",
  };
}

/**
 * Full monolithic schema kept for reference/backwards compatibility.
 * Prefer `buildAgentResponseSchema(scope)` on live Gemini requests to stay within FSM limits.
 */
export const BOSQUE_AGENT_RESPONSE_SCHEMA: Schema = buildResponseSchemaForOperations(
  BOSQUE_OPERATION_TYPES
);

/**
 * Server-side defensive business-rule normalizer: strips incompatible sub-objects,
 * normalizes dates/tickers, and guarantees structural invariants regardless of LLM output.
 */
export interface NormalizeOperationContext {
  rawMessage?: string;
  assistantReply?: string;
  nowIso?: string;
  clientTimezoneOffsetMin?: number;
  operationCount?: number;
  knownTradeSymbols?: string[];
  recentAnalyses?: HydratedRecentAnalysisItem[];
  knownFinanceAccounts?: HydratedFinanceAccountItem[];
  knownFinanceFxRates?: Record<string, number>;
}

const DEBIT_CONVERSION_CONTEXT_RE =
  /(?:debitad[oa]s?|descontad[oa]s?|cobrad[oa]s?|cargad[oa]s?|convertid[oa]s?|conversi[oó]n|en\s+quetzales|app\s+m[oó]vil|banca|\(-\)|\bgtq\b)/i;

const TOTAL_PREFIX_RE =
  /(?:total(?:\s+debitado|\s+descontado|\s+cobrado|\s+pagado)?|suman(?:do)?|ambos\s+pagos)\s*(?:de\s+|por\s+|es\s+|=?\s*|:\s*)?$/i;

const BALANCE_OR_RATE_PREFIX_RE =
  /(?:saldo|deuda|disponible|l[ií]mite|tipo\s+de\s+cambio|tasa|\btc\b|equivale(?:nte)?|convertid[oa]|debitad[oa]|descontad[oa])\s*(?:de\s+|por\s+|es\s+|actual\s+|=?\s*|:\s*)?$/i;

function buildCurrencyPrefixPattern(currency: string): string {
  const normCur = currency.toUpperCase();
  const escapedCur = normCur.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (normCur === "GTQ") return "(?:GTQ\\s*|Q\\.?\\s*)";
  if (normCur === "USD") return "(?:US\\$\\s*|USD\\s*|\\$\\s*)";
  if (normCur === "EUR") return "(?:EUR\\s*|€\\s*)";
  return `(?:${escapedCur}\\s*)`;
}

function extractPrimaryPaymentAmount(params: {
  sources: string[];
  primaryCurrency: string;
  secondarySourceAmount: number | null;
  expectedSecondarySource: number | null;
  excludedAmounts: number[];
}): number | null {
  const {
    sources,
    primaryCurrency,
    secondarySourceAmount,
    expectedSecondarySource,
    excludedAmounts,
  } = params;

  const curPrefix = buildCurrencyPrefixPattern(primaryCurrency);
  const moneyRe = new RegExp(
    `(?:^|[^\\p{L}\\d$])${curPrefix}(\\d{1,3}(?:,\\d{3})*(?:\\.\\d{1,2})?|\\d+(?:\\.\\d{1,2})?)`,
    "giu"
  );
  const totalRe = new RegExp(
    `(?:total(?:\\s+debitado|\\s+descontado|\\s+cobrado|\\s+pagado)?|suman(?:do)?|ambos\\s+pagos)\\s*(?:de\\s+|por\\s+|es\\s+|=\\s*|:\\s*)?${curPrefix}(\\d{1,3}(?:,\\d{3})*(?:\\.\\d{1,2})?|\\d+(?:\\.\\d{1,2})?)`,
    "giu"
  );

  let combinedTotal: number | null = null;
  for (const text of sources) {
    if (!text) continue;
    totalRe.lastIndex = 0;
    const tm = totalRe.exec(text);
    if (tm?.[1]) {
      const parsed = Math.round(Number(tm[1].replace(/,/g, "")) * 100) / 100;
      if (Number.isFinite(parsed) && parsed > 0) {
        combinedTotal = parsed;
        break;
      }
    }
  }

  for (const text of sources) {
    if (!text) continue;
    moneyRe.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = moneyRe.exec(text)) !== null) {
      const rawNum = m[1];
      if (!rawNum) continue;
      const amount = Math.round(Number(rawNum.replace(/,/g, "")) * 100) / 100;
      if (!Number.isFinite(amount) || amount <= 0) continue;

      if (
        secondarySourceAmount !== null &&
        Math.abs(amount - secondarySourceAmount) < 0.01
      ) {
        continue;
      }
      if (
        expectedSecondarySource !== null &&
        Math.abs(amount - expectedSecondarySource) < 0.01
      ) {
        continue;
      }
      if (combinedTotal !== null && Math.abs(amount - combinedTotal) < 0.01) {
        continue;
      }
      if (excludedAmounts.some((ex) => Math.abs(ex - amount) < 0.01)) continue;

      const before = text.slice(Math.max(0, m.index - 28), m.index + 1);
      const after = text.slice(m.index + m[0].length, m.index + m[0].length + 20);
      if (TOTAL_PREFIX_RE.test(before)) continue;
      if (BALANCE_OR_RATE_PREFIX_RE.test(before)) continue;
      if (/^\s*(?:debitad[oa]s?|descontad[oa]s?)\s+a\s+(?:tc|tipo)/i.test(after)) {
        continue;
      }
      return amount;
    }
  }

  if (
    combinedTotal !== null &&
    secondarySourceAmount !== null &&
    combinedTotal > secondarySourceAmount + 0.5
  ) {
    return Math.round((combinedTotal - secondarySourceAmount) * 100) / 100;
  }

  return null;
}

function extractSecondaryPaymentAmount(params: {
  sources: string[];
  secondaryCurrency: string;
  excludedAmounts: number[];
}): number | null {
  const { sources, secondaryCurrency, excludedAmounts } = params;
  const curPrefix = buildCurrencyPrefixPattern(secondaryCurrency);
  const moneyRe = new RegExp(
    `(?:^|[^\\p{L}\\d])${curPrefix}(\\d{1,3}(?:,\\d{3})*(?:\\.\\d{1,2})?|\\d+(?:\\.\\d{1,2})?)`,
    "giu"
  );

  for (const text of sources) {
    if (!text) continue;
    moneyRe.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = moneyRe.exec(text)) !== null) {
      const rawNum = m[1];
      if (!rawNum) continue;
      const amount = Math.round(Number(rawNum.replace(/,/g, "")) * 100) / 100;
      if (!Number.isFinite(amount) || amount <= 0) continue;
      if (excludedAmounts.some((ex) => Math.abs(ex - amount) < 0.01)) continue;
      const before = text.slice(Math.max(0, m.index - 24), m.index + 1);
      if (BALANCE_OR_RATE_PREFIX_RE.test(before)) continue;
      return amount;
    }
  }

  return null;
}

function extractConvertedSecondarySourceAmount(params: {
  sources: string[];
  primaryCurrency: string;
  secondaryPaid: number;
  primaryPaid: number | null;
  configuredFx: number;
  excludedAmounts: number[];
}): number | null {
  const {
    sources,
    primaryCurrency,
    secondaryPaid,
    primaryPaid,
    configuredFx,
    excludedAmounts,
  } = params;
  if (!Number.isFinite(secondaryPaid) || secondaryPaid <= 0) return null;
  if (!Number.isFinite(configuredFx) || configuredFx <= 0) return null;

  const minFx = configuredFx * 0.85;
  const maxFx = configuredFx * 1.15;
  const expectedDefaultAmt = Math.round(secondaryPaid * configuredFx * 100) / 100;
  const normCur = primaryCurrency.toUpperCase();
  const escapedCur = normCur.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const curPrefix =
    normCur === "GTQ"
      ? "(?:GTQ\\s*|Q\\.?\\s*)"
      : normCur === "EUR"
        ? "(?:EUR\\s*|€\\s*)"
        : `(?:${escapedCur}\\s*)`;

  const moneyRe = new RegExp(
    `(?:^|[^\\p{L}\\d$])${curPrefix}(\\d{1,3}(?:,\\d{3})*(?:\\.\\d{1,2})?|\\d+(?:\\.\\d{1,2})?)`,
    "giu"
  );

  let best: { amount: number; score: number } | null = null;

  for (let srcIdx = 0; srcIdx < sources.length; srcIdx++) {
    const text = sources[srcIdx];
    if (!text) continue;
    moneyRe.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = moneyRe.exec(text)) !== null) {
      const rawNum = m[1];
      if (!rawNum) continue;
      const amount = Math.round(Number(rawNum.replace(/,/g, "")) * 100) / 100;
      if (!Number.isFinite(amount) || amount <= 0) continue;
      if (excludedAmounts.some((ex) => Math.abs(ex - amount) < 0.01)) continue;

      const impliedFx = amount / secondaryPaid;
      if (impliedFx < minFx || impliedFx > maxFx) continue;

      const start = Math.max(0, m.index - 36);
      const end = Math.min(text.length, m.index + m[0].length + 28);
      const contextWindow = text.slice(start, end);
      const hasDebitContext = DEBIT_CONVERSION_CONTEXT_RE.test(contextWindow);
      const isConfiguredEcho = Math.abs(amount - expectedDefaultAmt) < 0.01;

      // Avoid treating a plain fallback-rate estimate (without bank debit wording) as bank-confirmed
      if (isConfiguredEcho && !hasDebitContext) continue;

      const score =
        (hasDebitContext ? 100 : 0) +
        (isConfiguredEcho ? 0 : 20) +
        Math.max(0, 10 - srcIdx);
      if (!best || score > best.score) {
        best = { amount, score };
      }
    }
  }

  if (best) return best.amount;

  // Secondary fallback: explicit combined total debit (e.g. "total debitado Q840.00" when primaryPaid=645 -> Q195.00)
  if (primaryPaid !== null && primaryPaid > 0) {
    const totalRe = new RegExp(
      `(?:total(?:\\s+debitado|\\s+descontado|\\s+cobrado|\\s+pagado)?|suman(?:do)?|ambos\\s+pagos)\\s*(?:de\\s+|por\\s+|es\\s+|=\\s*|:\\s*)?${curPrefix}(\\d{1,3}(?:,\\d{3})*(?:\\.\\d{1,2})?|\\d+(?:\\.\\d{1,2})?)`,
      "giu"
    );
    for (const text of sources) {
      if (!text) continue;
      totalRe.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = totalRe.exec(text)) !== null) {
        const rawNum = m[1];
        if (!rawNum) continue;
        const totalAmt = Math.round(Number(rawNum.replace(/,/g, "")) * 100) / 100;
        const residual = Math.round((totalAmt - primaryPaid) * 100) / 100;
        if (residual <= 0) continue;
        const impliedFx = residual / secondaryPaid;
        if (impliedFx < minFx || impliedFx > maxFx) continue;
        const isConfiguredEcho = Math.abs(residual - expectedDefaultAmt) < 0.01;
        if (isConfiguredEcho && !DEBIT_CONVERSION_CONTEXT_RE.test(m[0])) continue;
        return residual;
      }
    }
  }

  return null;
}

function extractExplicitFxRate(rawText: string): number | null {
  if (!rawText) return null;
  const keywordMatch =
    /(?:tipo\s+de\s+cambio|tasa(?:\s+de\s+cambio)?|conversi[oó]n(?:\s+actual)?|cambio(?:\s+actual)?|a\s+raz[oó]n\s+de|\btc\b)\s*(?:de\s+|a\s+|en\s+|es\s+|=\s*|:\s*)?(?:q\.?\s*)?(\d+(?:[.,]\d{1,4})?)/i.exec(
      rawText
    );
  const candidateRaw =
    keywordMatch?.[1] ??
    /\ba\s+(?:q\.?\s*)?([678][.,]\d{1,3})\b/i.exec(rawText)?.[1] ??
    null;
  if (!candidateRaw) return null;
  const parsed = Number(candidateRaw.replace(",", "."));
  if (!Number.isFinite(parsed) || parsed <= 0.1 || parsed > 1000) return null;
  return Math.round(parsed * 1_000_000) / 1_000_000;
}

function normalizeAccountMatchText(raw: string): string {
  return raw
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\bahorros\b/g, "ahorro")
    .replace(/\bcuentas\b/g, "cuenta")
    .replace(/\btarjetas\b/g, "tarjeta")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const EXPLICIT_ZERO_BALANCE_RE =
  /\b(en\s+cero|saldo\s+(?:de\s+|en\s+)?(?:q\s*|us\$\s*|\$\s*)?0(?:[.,]0{1,2})?|sin\s+saldo|vaci[ao]|empieza\s+(?:en\s+)?(?:cero|0)|cero\s+(?:quetzales|dolares|usd|gtq))\b|(?:^|[\s(])(?:us\$|gtq|usd|q|\$)\s*0(?:[.,]0{1,2})?(?=$|[\s).,;!?])/i;

const EXPLICIT_OPEN_EMPTY_ACCOUNT_RE =
  /\b(apertura|aperturar|abre|abrir|crea|crear)\s+(?:una\s+)?cuenta\b/i;

export function hasExplicitZeroBalancePhrase(rawText: string): boolean {
  if (!rawText) return false;
  const norm = rawText
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  return EXPLICIT_ZERO_BALANCE_RE.test(norm);
}

export function extractExplicitAccountOpeningBalance(
  rawText: string,
  accountType?: string | null
): number | null {
  if (!rawText) return null;
  // Strip dates, card last4, billing/cut-off day clauses, and account ordinals
  const cleaned = rawText
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, " ")
    .replace(/\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/g, " ")
    .replace(
      /(?:terminacion|terminación|ultimos|últimos|digitos|dígitos|••••|\*{4})\s*(?:de\s+)?\d{1,4}\b/gi,
      " "
    )
    .replace(/\b(?:ultimos|últimos)\s+4\s+(?:digitos|dígitos)\b/gi, " ")
    .replace(
      /\b(?:corta|corte|vence|pago|paga|fecha\s+de\s+(?:corte|pago)|cada)\s+(?:el\s+)?(?:dia|día)?\s*\d{1,2}\b/gi,
      " "
    )
    .replace(/\b(?:cuenta|tarjeta)\s*(?:#|no\.?|numero|número)\s*\d+\b/gi, " ");

  const parseNum = (raw: string | undefined): number | null => {
    if (!raw) return null;
    const parsed = Number(raw.replace(/,/g, ""));
    return Number.isFinite(parsed) && parsed > 0
      ? Math.round(parsed * 100) / 100
      : null;
  };

  // 1) Prefer currency-prefixed amounts (Q210, US$150, $45.50, GTQ 1,200)
  const prefixed =
    /(?:US\$|GTQ|USD|Q|\$)\s*(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/i.exec(
      cleaned
    );
  const prefixedVal = parseNum(prefixed?.[1]);
  if (prefixedVal !== null) return prefixedVal;

  // 2) Next prefer currency-suffixed amounts (210 quetzales, 150 dólares)
  const suffixed =
    /(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\s*(?:quetzales?|gtq|dolares?|dólares?|usd)\b/i.exec(
      cleaned
    );
  const suffixedVal = parseNum(suffixed?.[1]);
  if (suffixedVal !== null) return suffixedVal;

  // 3) Fallback to bare positive numbers (skip standalone 4-digit identifiers on cards)
  const bareMatches = Array.from(
    cleaned.matchAll(/\b(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\b/g)
  );
  for (const m of bareMatches) {
    const token = m[1] ?? "";
    if (accountType === "credit_card" && /^\d{4}$/.test(token)) continue;
    const val = parseNum(token);
    if (val !== null) return val;
  }
  return null;
}

export function inferGuatemalaInstitution(rawText: string): string | null {
  if (!rawText) return null;
  const norm = rawText
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (/\bbanrural\b/.test(norm)) return "Banrural";
  if (/\b(?:banco\s+industrial|bi\s+en\s+linea|\bbi\b)\b/.test(norm)) {
    return "Banco Industrial";
  }
  if (/\b(?:bac\s+credomatic|\bbac\b)\b/.test(norm)) return "BAC";
  if (/\b(?:g\s*&\s*t|gyt|continental)\b/.test(norm)) return "G&T Continental";
  if (/\b(?:bam|agromercantil)\b/.test(norm)) return "BAM";
  if (/\bpromerica\b/.test(norm)) return "Promerica";
  if (/\bficohsa\b/.test(norm)) return "Ficohsa";
  if (/\bbantrab\b/.test(norm)) return "Bantrab";
  if (/\binterbanco\b/.test(norm)) return "Interbanco";
  if (/\brecurrente\b/.test(norm)) return "Recurrente";
  return null;
}

function extractPrimaryMoneyAmount(rawText: string): number | null {
  return extractExplicitAccountOpeningBalance(rawText, null);
}

function extractRecurringBillingDay(normLowerText: string): number | null {
  if (!normLowerText) return null;
  const patterns = [
    /\b(?:cada|todos\s+los|los\s+dias?)\s+(?:dia\s+)?([1-9]|[12]\d|3[01])(?:\s+(?:del\s+mes|de\s+cada\s+mes))?(?!\s*(?:dolar|dolares|quetzal|quetzales|usd|gtq|euro|euros|peso|pesos|mes|meses|ano|anos|semana|semanas|dia|dias|cuota|cuotas))\b/,
    /\b(?:se\s+cobra|vence|se\s+paga)\s+(?:el\s+|cada\s+|los\s+)?(?:dia\s+)?([1-9]|[12]\d|3[01])(?:\s+(?:del\s+mes|de\s+cada\s+mes))?(?!\s*(?:dolar|dolares|quetzal|quetzales|usd|gtq|euro|euros|peso|pesos))\b/,
    /\b(?:el\s+dia|dia)\s+([1-9]|[12]\d|3[01])\b/,
    /\bantes\s+del\s+(?:dia\s+)?([1-9]|[12]\d|3[01])\b/,
    /\bel\s+([1-9]|[12]\d|3[01])\s+(?:del\s+mes|de\s+cada\s+mes)\b/,
  ];
  for (const re of patterns) {
    const match = re.exec(normLowerText);
    if (match?.[1]) {
      const day = Number(match[1]);
      if (Number.isInteger(day) && day >= 1 && day <= 31) return day;
    }
  }
  return null;
}

function recoverKnownFinanceAccount(
  probeText: string,
  accounts: HydratedFinanceAccountItem[] | undefined,
  options?: { preferLiquid?: boolean; preferCreditCards?: boolean }
): HydratedFinanceAccountItem | null {
  if (!accounts || accounts.length === 0) return null;
  const norm = normalizeAccountMatchText(probeText);
  if (!norm) return null;

  const isLiquid = (a: HydratedFinanceAccountItem) =>
    a.accountType === "cash" || a.accountType === "checking" || a.accountType === "savings";

  const stop = new Set([
    "cuenta",
    "de",
    "del",
    "la",
    "el",
    "mi",
    "mis",
    "a",
    "al",
    "en",
    "con",
    "desde",
    "para",
    "agrega",
    "agregar",
    "pon",
    "poner",
    "saldo",
    "actualiza",
    "actualizar",
    "capital",
    "dinero",
    "quetzales",
    "dolares",
  ]);

  const msgTokens = new Set(
    norm
      .split(" ")
      .filter((t) => t.length >= 2 && !stop.has(t))
  );
  if (msgTokens.size === 0) return null;

  const scored = accounts
    .map((a) => {
      const accNorm = normalizeAccountMatchText(`${a.name} ${a.institution} ${a.last4}`);
      const accTokens = [
        ...new Set(accNorm.split(" ").filter((t) => t.length >= 2 && !stop.has(t))),
      ];
      if (accTokens.length === 0) return { a, hits: 0, ratio: 0, exactLast4: false };
      const exactLast4 = Boolean(a.last4 && msgTokens.has(a.last4));
      const hits = accTokens.filter((t) => msgTokens.has(t)).length;
      const ratio = hits / accTokens.length;
      return { a, hits, ratio, exactLast4 };
    })
    .filter((x) => x.exactLast4 || x.hits > 0)
    .sort((x, y) => {
      if (y.exactLast4 !== x.exactLast4) return Number(y.exactLast4) - Number(x.exactLast4);
      if (y.hits !== x.hits) return y.hits - x.hits;
      if (y.ratio !== x.ratio) return y.ratio - x.ratio;
      if (options?.preferLiquid) {
        return Number(isLiquid(y.a)) - Number(isLiquid(x.a));
      }
      if (options?.preferCreditCards) {
        return (
          Number(y.a.accountType === "credit_card") -
          Number(x.a.accountType === "credit_card")
        );
      }
      return 0;
    });

  if (scored.length === 0) return null;
  const first = scored[0]!;
  if (first.exactLast4) return first.a;

  // Strong multi-token or full-name match (e.g., "ahorro banrural" -> Ahorros Banrural, or "efectivo" -> Efectivo)
  const strong = scored.filter((x) => x.hits >= 2 || (x.hits === 1 && x.ratio === 1));
  if (strong.length === 1) return strong[0]!.a;
  if (strong.length > 1) {
    const [s1, s2] = [strong[0]!, strong[1]!];
    if (s1.hits > s2.hits || s1.ratio > s2.ratio) return s1.a;
    if (options?.preferLiquid && isLiquid(s1.a) && !isLiquid(s2.a)) return s1.a;
    if (
      options?.preferCreditCards &&
      s1.a.accountType === "credit_card" &&
      s2.a.accountType !== "credit_card"
    ) {
      return s1.a;
    }
    return null;
  }

  // Single-token partial match (e.g., "banrural" -> Banrural Sueña Visa): accept ONLY if unambiguous in the target pool
  const pool = options?.preferLiquid
    ? scored.filter((x) => isLiquid(x.a))
    : options?.preferCreditCards
      ? scored.filter((x) => x.a.accountType === "credit_card")
      : scored;
  if (
    pool.length === 1 &&
    (pool[0]!.ratio >= 0.5 ||
      (pool[0]!.hits >= 1 && pool[0]!.hits === msgTokens.size))
  ) {
    return pool[0]!.a;
  }
  return null;
}

const ADDITIVE_DEPOSIT_VERB_RE =
  /\b(agrega|agregar|agregale|agregue|anade|anadir|anadile|anadi|suma|sumale|sumar|sume|deposita|depositar|depositale|deposite|ingresa|ingresale|ingrese|mete|metele|meti)\b/;
const ABSOLUTE_BALANCE_PHRASE_RE =
  /\b(arqueo|cuadra|cuadrar|en realidad tengo|saldo real|saldo actual es|pon el saldo|cambia el saldo|ajusta el saldo a|fija el saldo)\b/;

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
    word_capture_data: null,
    truth_log_data: null,
    partner_action_data: null,
    push_prefs_data: null,
    memory_save_data: null,
    finance_tx_data: null,
    finance_account_data: null,
    finance_recurring_data: null,
    finance_investment_data: null,
    finance_debt_data: null,
    finance_receivable_data: null,
    responsibility_data: null,
  };

  switch (op.operation_type) {
    case "TRADE_CREATE": {
      const raw = op.trade_create_data;
      if (!raw) {
        base.trade_create_data = null;
        break;
      }
      const cleanSymbol = raw.symbol
        ? raw.symbol.trim().toUpperCase().replace(/[^A-Z0-9.]/g, "") || null
        : null;
      let strike =
        raw.strike !== null && raw.strike !== undefined && Number.isFinite(raw.strike) && raw.strike > 0
          ? raw.strike
          : null;
      let shortStrike =
        raw.short_strike !== null &&
        raw.short_strike !== undefined &&
        Number.isFinite(raw.short_strike) &&
        raw.short_strike > 0
          ? raw.short_strike
          : null;

      // Resolve consistent strategy_type and option_type
      let strategyType: AgentTradeStrategyType | null = raw.strategy_type ?? null;
      let optionType = raw.option_type ?? null;

      if (strategyType === "BEAR_PUT_SPREAD" || strategyType === "LONG_PUT") {
        optionType = "PUT";
      } else if (strategyType === "BULL_CALL_SPREAD" || strategyType === "LONG_CALL") {
        optionType = "CALL";
      } else if (shortStrike !== null) {
        if (optionType === "PUT") {
          strategyType = "BEAR_PUT_SPREAD";
        } else if (optionType === "CALL") {
          strategyType = "BULL_CALL_SPREAD";
        } else if (strike !== null && strike !== shortStrike) {
          strategyType = strike > shortStrike ? "BEAR_PUT_SPREAD" : "BULL_CALL_SPREAD";
          optionType = strategyType === "BEAR_PUT_SPREAD" ? "PUT" : "CALL";
        }
      } else if (optionType === "PUT") {
        strategyType = "LONG_PUT";
      } else if (optionType === "CALL") {
        strategyType = "LONG_CALL";
      }

      // Single-leg strategies never carry a short_strike; vertical spreads enforce debit leg order
      if (strategyType === "LONG_CALL" || strategyType === "LONG_PUT") {
        shortStrike = null;
      } else if (strike !== null && shortStrike !== null) {
        if (strike === shortStrike) {
          shortStrike = null;
          strategyType = optionType === "PUT" ? "LONG_PUT" : "LONG_CALL";
        } else if (strategyType === "BEAR_PUT_SPREAD" && strike < shortStrike) {
          const tmp = strike;
          strike = shortStrike;
          shortStrike = tmp;
        } else if (strategyType === "BULL_CALL_SPREAD" && strike > shortStrike) {
          const tmp = strike;
          strike = shortStrike;
          shortStrike = tmp;
        }
      }

      // Match recent software analysis (same symbol & direction) to pre-fill underlying & technical stop
      let underlyingPrice = raw.underlying_price ?? null;
      let invalidationPrice = raw.invalidation_underlying_price ?? null;
      if (cleanSymbol && optionType && ctx?.recentAnalyses?.length) {
        const expectedDir = optionType === "PUT" ? "BEARISH" : "BULLISH";
        const match = ctx.recentAnalyses.find(
          (a) => a.symbol === cleanSymbol && a.direction === expectedDir
        );
        if (match) {
          if (!underlyingPrice && match.underlyingPrice > 0) {
            underlyingPrice = match.underlyingPrice;
          }
          if (!invalidationPrice && match.invalidationUnderlyingPrice && match.invalidationUnderlyingPrice > 0) {
            invalidationPrice = match.invalidationUnderlyingPrice;
          }
        }
      }

      base.trade_create_data = {
        symbol: cleanSymbol,
        strategy_type: strategyType,
        option_type: optionType,
        strike,
        short_strike: shortStrike,
        expiration_date:
          raw.expiration_date && /^\d{4}-\d{2}-\d{2}$/.test(raw.expiration_date.trim())
            ? raw.expiration_date.trim()
            : null,
        contracts: raw.contracts ?? null,
        entry_fill_price: raw.entry_fill_price ?? null,
        limit_price: raw.limit_price ?? null,
        target_exit_price: raw.target_exit_price ?? null,
        current_option_price: raw.current_option_price ?? null,
        underlying_price: underlyingPrice,
        invalidation_underlying_price: invalidationPrice,
        commission_usd: raw.commission_usd ?? null,
        horizon: raw.horizon ?? null,
        is_paper_trade: Boolean(raw.is_paper_trade),
        thesis_notes: raw.thesis_notes?.trim() || null,
        custom_reminder_iso: raw.custom_reminder_iso?.trim() || null,
        custom_reminder_title: raw.custom_reminder_title?.trim() || null,
      };
      break;
    }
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

      const isSingleOp = (ctx?.operationCount ?? 1) === 1;
      // Auto-rescue: general personal/business reminder mistakenly emitted as TRADE_REMINDER -> CALENDAR_EVENT
      if (raw && sub === "CREATE" && !rawMsgHasTradeSymbol && (!tradeRef || fallbackDt?.isReminderIntent)) {
        const localDate =
          (isSingleOp && fallbackDt?.dateSource === "explicit" && fallbackDt.localDate
            ? fallbackDt.localDate
            : null) ??
          sanitizeLocalDate(raw.local_date) ??
          fallbackDt?.localDate ??
          null;
        const localTime =
          (isSingleOp && fallbackDt?.timeSource === "explicit" && fallbackDt.localTime
            ? fallbackDt.localTime
            : null) ??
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
          recurrence_freq: null,
          recurrence_count: null,
        };
        break;
      }

      const remLocalDate =
        (isSingleOp &&
        (sub === "CREATE" || sub === "RESCHEDULE") &&
        fallbackDt?.dateSource === "explicit" &&
        fallbackDt.localDate
          ? fallbackDt.localDate
          : null) ??
        sanitizeLocalDate(raw?.local_date) ??
        (sub === "CREATE" || sub === "RESCHEDULE" ? fallbackDt?.localDate ?? null : null);
      const remLocalTime =
        (isSingleOp &&
        (sub === "CREATE" || sub === "RESCHEDULE") &&
        fallbackDt?.timeSource === "explicit" &&
        fallbackDt.localTime
          ? fallbackDt.localTime
          : null) ??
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
            sub_action: op.exercise_data.sub_action ?? "LOG_SESSION",
            minutes: op.exercise_data.minutes ?? null,
            discipline: op.exercise_data.discipline ?? null,
            session_title: op.exercise_data.session_title?.trim() || null,
            distance_km:
              typeof op.exercise_data.distance_km === "number" &&
              Number.isFinite(op.exercise_data.distance_km)
                ? op.exercise_data.distance_km
                : null,
            elevation_m:
              typeof op.exercise_data.elevation_m === "number" &&
              Number.isFinite(op.exercise_data.elevation_m)
                ? op.exercise_data.elevation_m
                : null,
            avg_hr_bpm:
              typeof op.exercise_data.avg_hr_bpm === "number" &&
              Number.isFinite(op.exercise_data.avg_hr_bpm) &&
              op.exercise_data.avg_hr_bpm >= 30 &&
              op.exercise_data.avg_hr_bpm <= 240
                ? Math.round(op.exercise_data.avg_hr_bpm)
                : null,
            avg_speed_kmh:
              typeof op.exercise_data.avg_speed_kmh === "number" &&
              Number.isFinite(op.exercise_data.avg_speed_kmh) &&
              op.exercise_data.avg_speed_kmh >= 0
                ? Math.round(op.exercise_data.avg_speed_kmh * 10) / 10
                : null,
            calories:
              typeof op.exercise_data.calories === "number" &&
              Number.isFinite(op.exercise_data.calories) &&
              op.exercise_data.calories >= 0
                ? Math.round(op.exercise_data.calories)
                : null,
            mtb_location: op.exercise_data.mtb_location?.trim().slice(0, 180) || null,
            circuit_done: Boolean(op.exercise_data.circuit_done),
            walk_only: Boolean(op.exercise_data.walk_only),
            rpe:
              op.exercise_data.rpe !== null && op.exercise_data.rpe !== undefined
                ? Math.max(1, Math.min(10, Math.round(op.exercise_data.rpe)))
                : 6,
            weight_value:
              typeof op.exercise_data.weight_value === "number" &&
              Number.isFinite(op.exercise_data.weight_value) &&
              op.exercise_data.weight_value > 0
                ? Math.round(op.exercise_data.weight_value * 10) / 10
                : null,
            weight_unit:
              op.exercise_data.weight_unit === "kg" || op.exercise_data.weight_unit === "lb"
                ? op.exercise_data.weight_unit
                : null,
            race_title: op.exercise_data.race_title?.trim().slice(0, 180) || null,
            race_date: sanitizeLocalDate(op.exercise_data.race_date),
            race_location: op.exercise_data.race_location?.trim().slice(0, 180) || null,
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
            book_title: op.book_note_data.book_title?.trim() || null,
            book_author: op.book_note_data.book_author?.trim() || null,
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
      const isSingleOp = (ctx?.operationCount ?? 1) === 1;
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

      // Deterministic Spanish date/time precedence: on single-operation turns where the user
      // explicitly wrote a date or clock time ("mañana", "domingo", "22 de diciembre", "3 p.m."),
      // trust exact local calendar math over LLM hallucinations (e.g., UTC midnight rollover).
      if (needsSchedule && fallbackDt?.localDate) {
        if ((isSingleOp && fallbackDt.dateSource === "explicit") || !sanitizeLocalDate(raw.local_date)) {
          localDate = fallbackDt.localDate;
        }
      }
      if (needsSchedule && fallbackDt?.localTime) {
        if ((isSingleOp && fallbackDt.timeSource === "explicit") || !sanitizeLocalTime(raw.local_time)) {
          localTime = fallbackDt.localTime;
        }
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

      const rawRecurrence = raw.recurrence_freq ?? null;
      let inferredFreq = rawRecurrence && rawRecurrence !== "NONE" ? rawRecurrence : null;
      let inferredCount =
        raw.recurrence_count !== null && raw.recurrence_count !== undefined
          ? Math.max(2, Math.min(26, Math.round(raw.recurrence_count)))
          : null;
      if (sub === "CREATE" && ctx?.rawMessage) {
        const normMsg = ctx.rawMessage
          .toLowerCase()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "");
        if (!inferredFreq) {
          if (/\b(todos los dias|cada dia|diariamente)\b/.test(normMsg)) {
            inferredFreq = "DAILY";
          } else if (/\b(entre semana|lunes a viernes)\b/.test(normMsg)) {
            inferredFreq = "WEEKDAYS";
          } else if (
            /\b((todos los|cada) (lunes|martes|miercoles|jueves|viernes|sabados?|domingos?)|cada semana|semanalmente)\b/.test(
              normMsg
            )
          ) {
            inferredFreq = "WEEKLY";
          } else if (/\b(cada mes|mensualmente|todos los meses)\b/.test(normMsg)) {
            inferredFreq = "MONTHLY";
          }
        }
        if (inferredFreq && inferredCount === null) {
          const countMatch = /\b(?:por|durante)\s+(\d{1,2})\s+(?:dias?|semanas?|meses?|veces?)\b|\b(\d{1,2})\s+veces\b/.exec(
            normMsg
          );
          const parsedCount = Number(countMatch?.[1] ?? countMatch?.[2]);
          if (Number.isFinite(parsedCount) && parsedCount >= 2) {
            inferredCount = Math.max(2, Math.min(26, Math.round(parsedCount)));
          }
        }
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
        recurrence_freq: inferredFreq,
        recurrence_count: inferredCount,
      };
      break;
    }
    case "WORD_CAPTURE":
      base.word_capture_data = op.word_capture_data
        ? {
            sub_action: op.word_capture_data.sub_action ?? "CREATE_SERMON_IDEA",
            title: op.word_capture_data.title?.trim() || null,
            book_key: op.word_capture_data.book_key?.trim().toLowerCase() || null,
            chapter: op.word_capture_data.chapter ?? null,
            verse_start: op.word_capture_data.verse_start ?? null,
            verse_end: op.word_capture_data.verse_end ?? null,
            passage_ref: op.word_capture_data.passage_ref?.trim() || null,
            content: op.word_capture_data.content?.trim() || null,
          }
        : null;
      break;
    case "TRUTH_LOG":
      base.truth_log_data = op.truth_log_data
        ? {
            sub_action: op.truth_log_data.sub_action ?? "LOG_SESSION",
            slot: op.truth_log_data.slot ?? null,
            truth_text: op.truth_log_data.truth_text?.trim() || null,
            block: op.truth_log_data.block ?? "A",
          }
        : null;
      break;
    case "PARTNER_ACTION":
      base.partner_action_data = op.partner_action_data
        ? {
            sub_action: op.partner_action_data.sub_action ?? "SEND_CHEER",
            partner_ref: op.partner_action_data.partner_ref?.trim() || null,
            item_key: op.partner_action_data.item_key?.trim() || null,
            body: op.partner_action_data.body?.trim() || null,
            emoji: op.partner_action_data.emoji?.trim() || null,
          }
        : null;
      break;
    case "PUSH_PREFS_UPDATE":
      base.push_prefs_data = op.push_prefs_data
        ? {
            morning_enabled: op.push_prefs_data.morning_enabled ?? null,
            morning_time: sanitizeLocalTime(op.push_prefs_data.morning_time),
            night_enabled: op.push_prefs_data.night_enabled ?? null,
            night_time: sanitizeLocalTime(op.push_prefs_data.night_time),
            partner_rescue_enabled: op.push_prefs_data.partner_rescue_enabled ?? null,
            partner_rescue_time: sanitizeLocalTime(op.push_prefs_data.partner_rescue_time),
          }
        : null;
      break;
    case "MEMORY_SAVE":
      base.memory_save_data = op.memory_save_data
        ? {
            sub_action: op.memory_save_data.sub_action ?? "SAVE",
            category: op.memory_save_data.category ?? "general",
            fact_key: op.memory_save_data.fact_key
              ? op.memory_save_data.fact_key
                  .trim()
                  .toLowerCase()
                  .normalize("NFD")
                  .replace(/[\u0300-\u036f]/g, "")
                  .replace(/[^a-z0-9_-]+/g, "_")
                  .replace(/^_|_$/g, "")
                  .slice(0, 64) || null
              : null,
            content: op.memory_save_data.content?.trim().slice(0, 280) || null,
          }
        : null;
      break;
    case "FINANCE_TX": {
      const raw = op.finance_tx_data;
      if (!raw) {
        base.finance_tx_data = null;
        break;
      }
      const sub = raw.sub_action ?? "CREATE";
      const txType = raw.tx_type ?? "expense";
      const merchant = raw.merchant?.trim().slice(0, 140) || null;
      const description = raw.description?.trim().slice(0, 500) || null;
      const categorySlug = inferFinanceCategorySlug(
        `${merchant ?? ""} ${description ?? ""} ${ctx?.rawMessage ?? ""}`,
        txType,
        raw.category_slug
      );

      let amount =
        raw.amount !== null && raw.amount !== undefined && Number.isFinite(raw.amount) && raw.amount > 0
          ? Math.round(raw.amount * 100) / 100
          : null;
      if (sub === "CREATE" && amount === null && (ctx?.rawMessage || op.human_summary)) {
        amount = extractPrimaryMoneyAmount(ctx?.rawMessage || op.human_summary);
      }

      let accountRef = raw.account_ref?.trim() || null;
      let recoveredAccount: HydratedFinanceAccountItem | null = null;
      if (
        sub === "CREATE" &&
        !accountRef &&
        !raw.skip_account_balance &&
        ctx?.rawMessage &&
        ctx?.knownFinanceAccounts?.length
      ) {
        const msgNorm = normalizeAccountMatchText(ctx.rawMessage);
        const hasLiquidHint = /\b(ahorro|monetaria|efectivo|cash|billetera|debito|corriente)\b/.test(
          msgNorm
        );
        const hasCardHint = /\b(tarjeta|visa|mastercard|amex|credito)\b/.test(msgNorm);
        recoveredAccount = recoverKnownFinanceAccount(
          ctx.rawMessage,
          ctx.knownFinanceAccounts,
          {
            preferLiquid:
              txType === "income" ||
              txType === "card_payment" ||
              txType === "debt_payment" ||
              (hasLiquidHint && !hasCardHint),
            preferCreditCards: hasCardHint && !hasLiquidHint,
          }
        );
        if (recoveredAccount) {
          accountRef = recoveredAccount.name;
        }
      }

      if (amount !== null) {
        base.missing_fields = base.missing_fields.filter((f) => f !== "amount");
      }
      if (accountRef) {
        base.missing_fields = base.missing_fields.filter((f) => f !== "account_ref");
      }
      if (base.missing_fields.length === 0 && (amount !== null || accountRef)) {
        base.follow_up_question = null;
      }

      // Guardrail: never record an UNPAID future/overdue obligation ("debo de pagar", "voy atrasado")
      // as an already-paid FINANCE_TX expense; convert it cleanly into FINANCE_DEBT (service_bill).
      const normTxPrompt = (ctx?.rawMessage ?? "")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "");
      const expressesUnpaidObligation =
        sub === "CREATE" &&
        txType === "expense" &&
        amount !== null &&
        /\b(debo\s+de\s+pagar|debo\s+pagar|tengo\s+que\s+pagar|voy\s+atrasad[oa]|atrasad[oa]\s+con\s+el\s+mes|pendiente\s+(?:de|por)\s+pagar)\b/.test(
          normTxPrompt
        ) &&
        !/\b(ya\s+pague|pague|gaste|compre|transferi|abone|deposite)\b/.test(normTxPrompt);

      if (expressesUnpaidObligation) {
        const dueDay = extractRecurringBillingDay(normTxPrompt);
        const inferredDueDate = dueDay
          ? nextMonthlyDayOccurrence(fallbackToday, dueDay)
          : null;
        const creditor = merchant || "Servicio";
        const debtCurrency = raw.currency
          ? normalizeCurrencyCode(raw.currency, "GTQ")
          : /\b(dolar|dolares|usd)\b|\$/.test(normTxPrompt)
            ? "USD"
            : "GTQ";
        base.operation_type = "FINANCE_DEBT";
        base.finance_tx_data = null;
        base.missing_fields = base.missing_fields.filter((f) => f !== "account_ref");
        if (base.missing_fields.length === 0) {
          base.state = "READY";
          base.follow_up_question = null;
        }
        base.finance_debt_data = {
          sub_action: "CREATE",
          debt_ref: null,
          creditor,
          title: `Saldo pendiente · ${creditor}`,
          category: "service_bill",
          amount,
          currency: debtCurrency,
          due_date: inferredDueDate,
          from_account_ref: null,
          notes: description,
        };
        break;
      }

      base.finance_tx_data = {
        sub_action: sub,
        tx_ref: raw.tx_ref?.trim() || null,
        tx_type: txType,
        amount,
        currency: raw.currency
          ? normalizeCurrencyCode(raw.currency, "GTQ")
          : recoveredAccount?.currency ?? null,
        category_slug: categorySlug,
        merchant,
        description,
        account_ref: accountRef,
        counterparty_account_ref: raw.counterparty_account_ref?.trim() || null,
        investment_ref: raw.investment_ref?.trim() || null,
        skip_account_balance: Boolean(raw.skip_account_balance),
        ...(txType === "income" && (raw.is_invoiced || raw.invoice_source)
          ? {
              is_invoiced: true,
              invoice_source: raw.invoice_source ?? "development",
              ...(raw.invoice_reference
                ? { invoice_reference: raw.invoice_reference.trim() }
                : {}),
            }
          : {}),
      };
      break;
    }
    case "FINANCE_ACCOUNT": {
      const raw = op.finance_account_data;
      if (!raw) {
        base.finance_account_data = null;
        break;
      }
      const sub = raw.sub_action ?? "CREATE";
      const cleanLast4 = raw.last4
        ? raw.last4.replace(/\D/g, "").slice(-4) || null
        : null;
      const clampDay = (v: number | null | undefined) =>
        v !== null && v !== undefined && Number.isFinite(v)
          ? Math.max(1, Math.min(31, Math.round(v)))
          : null;
      const normalizeForAccountMatch = (s: string) =>
        s
          .toLowerCase()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "");

      // Recover account name from rawMessage when Flash-Lite leaves name=null on CREATE
      let recoveredName = raw.name?.trim().slice(0, 120) || null;
      if (!recoveredName && sub === "CREATE" && ctx?.rawMessage) {
        const namedMatch =
          /(?:llamad[ao]|de\s+nombre|nombre)\s+["'«]?([^"'\».,;\n]{2,80})["'»]?/i.exec(
            ctx.rawMessage
          ) ??
          /(?:cuenta\s+(?:de\s+)?(?:ahorros?|monetaria|corriente|bancaria)\s+(?:en\s+|de\s+|del\s+)?["'«]?([^"'\».,;\n]{2,60}))/i.exec(
            ctx.rawMessage
          );
        const extracted = namedMatch?.[1]
          ?.replace(/\s+(?:con|de)\s+(?:Q|\$|US\$)?\s*\d[\d,.]*.*$/i, "")
          .trim();
        if (extracted && extracted.length >= 2) {
          recoveredName = extracted
            .split(/\s+/)
            .map((w, idx) =>
              idx > 0 && /^(de|del|la|el|en|y)$/i.test(w)
                ? w.toLowerCase()
                : w.charAt(0).toUpperCase() + w.slice(1)
            )
            .join(" ")
            .slice(0, 120);
        } else if (raw.institution?.trim()) {
          recoveredName = raw.institution.trim().slice(0, 120);
        }
      }

      const typeProbe = normalizeForAccountMatch(
        `${recoveredName ?? ""} ${raw.account_ref ?? ""} ${raw.institution ?? ""} ${ctx?.rawMessage ?? ""} ${!raw.account_ref && !recoveredName ? op.human_summary : ""}`
      );
      const hasExplicitCardWord = /\b(tarjeta|visa|mastercard|amex|credito)\b/.test(typeProbe);
      const hasExplicitLiquidWord = /\b(ahorro|ahorros|saving|savings|efectivo|cash|billetera|monetaria|cheques|debito|corriente|bancaria)\b/.test(
        typeProbe
      );

      // Deterministic recovery of existing account & amount when updating/reconciling
      const isExistingTargetSub =
        sub === "UPDATE" ||
        sub === "SET_BALANCE" ||
        sub === "RECONCILE_BALANCE" ||
        sub === "MARK_CARD_PAID";
      let accountRef = raw.account_ref?.trim() || null;
      let matchedExisting: HydratedFinanceAccountItem | null = null;
      if (isExistingTargetSub && ctx?.knownFinanceAccounts?.length) {
        const directProbe = [accountRef, recoveredName, cleanLast4].filter(Boolean).join(" ").trim();
        const fallbackProbe = `${ctx.rawMessage ?? ""} ${op.human_summary ?? ""}`.trim();
        const matchOpts = {
          preferLiquid: sub !== "MARK_CARD_PAID" && !hasExplicitCardWord,
          preferCreditCards: sub === "MARK_CARD_PAID" || hasExplicitCardWord,
        };
        matchedExisting =
          (directProbe
            ? recoverKnownFinanceAccount(directProbe, ctx.knownFinanceAccounts, matchOpts)
            : null) ??
          (fallbackProbe
            ? recoverKnownFinanceAccount(fallbackProbe, ctx.knownFinanceAccounts, matchOpts)
            : null);
        if (!accountRef && !recoveredName && matchedExisting) {
          accountRef = matchedExisting.name;
        }
      }

      const normRawMsg = normalizeForAccountMatch(ctx?.rawMessage ?? "");
      const hasAdditiveVerb =
        ADDITIVE_DEPOSIT_VERB_RE.test(normRawMsg) &&
        !ABSOLUTE_BALANCE_PHRASE_RE.test(normRawMsg);
      const hasCardStatementFields = Boolean(
        raw.cut_off_day ||
          raw.payment_due_day ||
          raw.credit_limit ||
          raw.statement_balance ||
          raw.minimum_payment
      );

      const hasCardSignals = Boolean(
        hasExplicitCardWord ||
          (!hasExplicitLiquidWord &&
            (cleanLast4 ||
              raw.cut_off_day ||
              raw.payment_due_day ||
              raw.credit_limit ||
              raw.statement_balance ||
              raw.minimum_payment))
      );
      const inferredType =
        raw.account_type ??
        matchedExisting?.accountType ??
        (hasCardSignals
          ? "credit_card"
          : /\b(ahorro|ahorros|saving|savings)\b/.test(typeProbe)
            ? "savings"
            : /\b(efectivo|cash|billetera)\b/.test(typeProbe)
              ? "cash"
              : /\b(monetaria|cheques|debito|corriente|bancaria|apertura|aperturar|cuenta)\b/.test(
                    typeProbe
                  )
                ? "checking"
                : null);

      const isLiquidBankOrCash =
        inferredType === "savings" ||
        inferredType === "checking" ||
        inferredType === "cash";
      const explicitZeroInMessage = hasExplicitZeroBalancePhrase(
        ctx?.rawMessage ?? ""
      );

      let recoveredBalance =
        raw.current_balance !== null &&
        raw.current_balance !== undefined &&
        Number.isFinite(raw.current_balance)
          ? Math.round(raw.current_balance * 100) / 100
          : null;

      if (
        (sub === "CREATE" ||
          sub === "SET_BALANCE" ||
          sub === "RECONCILE_BALANCE" ||
          (sub === "UPDATE" && hasAdditiveVerb && !hasCardStatementFields)) &&
        (ctx?.rawMessage || op.human_summary)
      ) {
        const shouldRecoverFromText =
          recoveredBalance === null ||
          (sub === "CREATE" &&
            recoveredBalance === 0 &&
            !explicitZeroInMessage &&
            Boolean(ctx?.rawMessage));
        if (shouldRecoverFromText) {
          const textSource = ctx?.rawMessage || op.human_summary;
          const extracted = extractExplicitAccountOpeningBalance(
            textSource,
            inferredType
          );
          if (extracted !== null) {
            recoveredBalance = extracted;
          } else if (
            sub === "CREATE" &&
            isLiquidBankOrCash &&
            recoveredBalance === null &&
            (explicitZeroInMessage ||
              EXPLICIT_OPEN_EMPTY_ACCOUNT_RE.test(normRawMsg))
          ) {
            recoveredBalance = 0;
          }
        }
      }

      const inferredCurrencyFromText = (() => {
        const msg = ctx?.rawMessage ?? "";
        if (!msg) return null;
        if (/(?:US\$|\$|USD|\bdolares?\b|\bdólares?\b)/i.test(msg) && !/(?:^|[\s(])Q\s*\d|\bGTQ\b|\bquetzales?\b/i.test(msg)) {
          return "USD";
        }
        if (/(?:^|[\s(])Q\s*\d|\bGTQ\b|\bquetzales?\b/i.test(msg)) {
          return "GTQ";
        }
        return null;
      })();

      const primaryCur = raw.currency
        ? normalizeCurrencyCode(raw.currency, "GTQ")
        : matchedExisting?.currency ?? inferredCurrencyFromText ?? null;

      const recoveredInstitution =
        raw.institution?.trim().slice(0, 100) ||
        (inferredType !== "cash"
          ? inferGuatemalaInstitution(
              `${recoveredName ?? ""} ${ctx?.rawMessage ?? ""}`
            )
          : null);

      // Guardrail: additive deposit phrases ("agrega 77.15 a mi cuenta de ahorro banrural")
      // emitted as SET_BALANCE/UPDATE must ADD (+77.15) via FINANCE_TX income, never overwrite existing balance!
      const isAdditiveDeposit =
        (sub === "SET_BALANCE" || (sub === "UPDATE" && !hasCardStatementFields)) &&
        hasAdditiveVerb &&
        recoveredBalance !== null &&
        recoveredBalance > 0 &&
        (matchedExisting
          ? matchedExisting.accountType === "cash" ||
            matchedExisting.accountType === "checking" ||
            matchedExisting.accountType === "savings"
          : isLiquidBankOrCash);

      if (isAdditiveDeposit) {
        const resolvedCur =
          primaryCur ??
          (/\b(usd|dolar|dolares)\b|\$/.test(normRawMsg) ? "USD" : "GTQ");
        base.operation_type = "FINANCE_TX";
        base.state = "READY";
        base.missing_fields = [];
        base.follow_up_question = null;
        base.finance_account_data = null;
        base.finance_tx_data = {
          sub_action: "CREATE",
          tx_ref: null,
          tx_type: "income",
          amount: recoveredBalance,
          currency: resolvedCur,
          category_slug: "otros_ingresos",
          merchant: "Depósito",
          description: op.human_summary?.trim().slice(0, 500) || null,
          account_ref: accountRef || matchedExisting?.name || null,
          counterparty_account_ref: null,
          investment_ref: null,
          skip_account_balance: false,
        };
        break;
      }

      if (accountRef) {
        base.missing_fields = base.missing_fields.filter((f) => f !== "account_ref");
      }
      if (recoveredBalance !== null) {
        base.missing_fields = base.missing_fields.filter((f) => f !== "current_balance");
      }
      if (base.missing_fields.length === 0 && (accountRef || recoveredBalance !== null)) {
        base.follow_up_question = null;
        if (base.state === "MISSING_DATA" && (accountRef || recoveredName) && recoveredBalance !== null) {
          base.state = "READY";
        }
      }

      const rawSecCur = raw.secondary_currency
        ? normalizeCurrencyCode(raw.secondary_currency, "USD")
        : null;
      const secCur =
        !isLiquidBankOrCash && rawSecCur && rawSecCur !== (primaryCur ?? "GTQ")
          ? rawSecCur
          : null;

      if (sub === "MARK_CARD_PAID") {
        const cleanPaidRaw =
          raw.paid_amount !== null &&
          raw.paid_amount !== undefined &&
          Number.isFinite(raw.paid_amount) &&
          raw.paid_amount > 0
            ? Math.round(raw.paid_amount * 100) / 100
            : null;
        const cleanSecPaidRaw =
          raw.secondary_paid_amount !== null &&
          raw.secondary_paid_amount !== undefined &&
          Number.isFinite(raw.secondary_paid_amount) &&
          raw.secondary_paid_amount > 0
            ? Math.round(raw.secondary_paid_amount * 100) / 100
            : null;

        const effectiveTier: "full" | "minimum" | "custom" =
          raw.payment_tier ??
          (/\b(minimo|pago minimo)\b/.test(normRawMsg)
            ? "minimum"
            : /\b(contado|total|completa|completo)\b/.test(normRawMsg)
              ? "full"
              : cleanPaidRaw !== null || cleanSecPaidRaw !== null
                ? "custom"
                : "full");

        let paidAmt = cleanPaidRaw;
        let secPaidAmt = cleanSecPaidRaw;
        let resolvedPrimaryCur = matchedExisting?.currency ?? primaryCur ?? "GTQ";
        const matchedSecCur = matchedExisting?.secondaryCurrency ?? null;

        // If the LLM put a USD-only payment into `paid_amount` with `currency: "USD"`, normalize it cleanly into `secondary_paid_amount`
        if (
          paidAmt !== null &&
          secPaidAmt === null &&
          matchedSecCur &&
          primaryCur === matchedSecCur &&
          primaryCur !== resolvedPrimaryCur
        ) {
          secPaidAmt = paidAmt;
          paidAmt = null;
        }

        const mentionsPrimaryCur = /\b(quetz\w*|gtq)\b/.test(normRawMsg);
        const mentionsSecondaryCur = /\b(dolar\w*|usd)\b|\$/.test(normRawMsg);
        const mentionsBothPhrase =
          /\b(ambos|ambas|los\s+dos|las\s+dos|dos\s+pagos|ambos\s+pagos)\b/.test(
            normRawMsg
          );
        const explicitOnlyPrimary =
          /\b(?:solo|unicamente|solamente)\s+(?:el\s+)?(?:pago\s+)?(?:minimo\s+|contado\s+)?(?:en\s+|de\s+)?(?:quetz\w*|gtq)\b/.test(
            normRawMsg
          );
        const explicitOnlySecondary =
          /\b(?:solo|unicamente|solamente)\s+(?:el\s+)?(?:pago\s+)?(?:minimo\s+|contado\s+)?(?:en\s+|de\s+)?(?:dolar\w*|usd)\b/.test(
            normRawMsg
          );
        const mentionsBothCur =
          (mentionsPrimaryCur && mentionsSecondaryCur) ||
          (mentionsBothPhrase && !explicitOnlyPrimary && !explicitOnlySecondary);
        const onlyPrimaryCur =
          explicitOnlyPrimary ||
          (mentionsPrimaryCur && !mentionsSecondaryCur && !mentionsBothPhrase);
        const onlySecondaryCur =
          explicitOnlySecondary ||
          (mentionsSecondaryCur && !mentionsPrimaryCur && !mentionsBothPhrase);

        const regPrimaryMin =
          matchedExisting?.minimumPayment && matchedExisting.minimumPayment > 0
            ? Math.round(matchedExisting.minimumPayment * 100) / 100
            : null;
        const regSecondaryMin =
          matchedSecCur &&
          matchedExisting?.secondaryMinimumPayment &&
          matchedExisting.secondaryMinimumPayment > 0
            ? Math.round(matchedExisting.secondaryMinimumPayment * 100) / 100
            : null;
        const regPrimaryFull = matchedExisting
          ? Math.round(
              Math.max(
                0,
                matchedExisting.statementBalance !== null &&
                  matchedExisting.statementBalance !== undefined &&
                  matchedExisting.statementBalance > 0
                  ? matchedExisting.statementBalance
                  : matchedExisting.currentBalance
              ) * 100
            ) / 100 || null
          : null;
        const regSecondaryFull =
          matchedSecCur && matchedExisting
            ? Math.round(
                Math.max(
                  0,
                  matchedExisting.secondaryStatementBalance !== null &&
                    matchedExisting.secondaryStatementBalance !== undefined &&
                    matchedExisting.secondaryStatementBalance > 0
                    ? matchedExisting.secondaryStatementBalance
                    : matchedExisting.secondaryBalance ?? 0
                ) * 100
              ) / 100 || null
            : null;

        let fxRate =
          raw.fx_rate !== null &&
          raw.fx_rate !== undefined &&
          Number.isFinite(raw.fx_rate) &&
          raw.fx_rate > 0 &&
          raw.fx_rate <= 1000
            ? Math.round(raw.fx_rate * 1_000_000) / 1_000_000
            : extractExplicitFxRate(ctx?.rawMessage ?? "") ??
              extractExplicitFxRate(op.human_summary ?? "") ??
              extractExplicitFxRate(raw.notes ?? "") ??
              extractExplicitFxRate(ctx?.assistantReply ?? "");

        let secondarySourceAmt =
          raw.secondary_source_amount !== null &&
          raw.secondary_source_amount !== undefined &&
          Number.isFinite(raw.secondary_source_amount) &&
          raw.secondary_source_amount > 0
            ? Math.round(raw.secondary_source_amount * 100) / 100
            : null;

        const configuredFx = matchedSecCur
          ? (ctx?.knownFinanceFxRates?.[matchedSecCur] ?? 7.75)
          : 1;

        // Safety net #1: if `secondary_paid_amount` holds the GTQ converted debit (~7.8x the registered USD minimum/contado),
        // normalize it back into `secondary_paid_amount=$25`, `secondary_source_amount=Q195`, `fx_rate=7.80`.
        if (matchedSecCur && secPaidAmt !== null && secondarySourceAmt === null) {
          const refSec =
            effectiveTier === "minimum"
              ? regSecondaryMin
              : effectiveTier === "full"
                ? regSecondaryFull
                : null;
          if (refSec && refSec > 0 && secPaidAmt > refSec * 2) {
            const impliedFx = secPaidAmt / refSec;
            if (impliedFx >= configuredFx * 0.85 && impliedFx <= configuredFx * 1.15) {
              secondarySourceAmt = Math.round(secPaidAmt * 100) / 100;
              secPaidAmt = refSec;
              if (fxRate === null) {
                fxRate = Math.round(impliedFx * 1_000_000) / 1_000_000;
              }
            }
          }
        }

        const proseSources = [
          op.human_summary ?? "",
          raw.notes ?? "",
          ctx?.assistantReply ?? "",
        ];
        const targetPrimary =
          effectiveTier === "minimum"
            ? regPrimaryMin
            : effectiveTier === "full"
              ? regPrimaryFull
              : null;
        const targetSecondary =
          effectiveTier === "minimum"
            ? regSecondaryMin
            : effectiveTier === "full"
              ? regSecondaryFull
              : null;

        // Symmetric recovery for omitted primary-currency amount (`paid_amount: null` while prose states e.g. "Q645.00 + $25.00")
        if (paidAmt === null && !onlySecondaryCur) {
          const excludedPrimary =
            effectiveTier === "full"
              ? [matchedExisting?.creditLimit]
              : [
                  matchedExisting?.currentBalance,
                  matchedExisting?.statementBalance,
                  matchedExisting?.creditLimit,
                ];
          const recoveredPrimary = extractPrimaryPaymentAmount({
            sources: proseSources,
            primaryCurrency: resolvedPrimaryCur,
            secondarySourceAmount: secondarySourceAmt,
            expectedSecondarySource:
              secPaidAmt !== null && matchedSecCur
                ? Math.round(secPaidAmt * (fxRate ?? configuredFx) * 100) / 100
                : null,
            excludedAmounts: excludedPrimary.filter(
              (v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0
            ),
          });
          if (recoveredPrimary !== null) {
            paidAmt = recoveredPrimary;
          } else if (
            matchedExisting &&
            targetPrimary !== null &&
            (effectiveTier === "minimum" || effectiveTier === "full") &&
            (secPaidAmt === null ||
              mentionsBothCur ||
              (!mentionsPrimaryCur && !mentionsSecondaryCur))
          ) {
            paidAmt = targetPrimary;
          }
        }

        // Symmetric recovery for omitted secondary-currency amount (`secondary_paid_amount: null`)
        if (matchedSecCur && secPaidAmt === null && !onlyPrimaryCur) {
          const excludedSecondary =
            effectiveTier === "full"
              ? []
              : [
                  matchedExisting?.secondaryBalance,
                  matchedExisting?.secondaryStatementBalance,
                ];
          const recoveredSecondary = extractSecondaryPaymentAmount({
            sources: proseSources,
            secondaryCurrency: matchedSecCur,
            excludedAmounts: excludedSecondary.filter(
              (v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0
            ),
          });
          if (recoveredSecondary !== null) {
            secPaidAmt = recoveredSecondary;
          } else if (
            matchedExisting &&
            targetSecondary !== null &&
            (effectiveTier === "minimum" || effectiveTier === "full") &&
            (paidAmt === null ||
              mentionsBothCur ||
              (!mentionsPrimaryCur && !mentionsSecondaryCur))
          ) {
            secPaidAmt = targetSecondary;
          }
        }

        // Safety net #2: if a vision/fallback model read Q195 into `human_summary` / `notes` / `assistantReply` while leaving
        // `secondary_source_amount` and `fx_rate` null, recover Q195 and derive fx_rate=7.80 deterministically.
        if (
          matchedSecCur &&
          secPaidAmt !== null &&
          secondarySourceAmt === null &&
          fxRate === null &&
          secPaidAmt > 0
        ) {
          const excluded = [
            paidAmt,
            matchedExisting?.currentBalance,
            matchedExisting?.statementBalance,
            matchedExisting?.creditLimit,
          ].filter((v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0);
          const recoveredSourceAmt = extractConvertedSecondarySourceAmount({
            sources: [...proseSources, ctx?.rawMessage ?? ""],
            primaryCurrency: resolvedPrimaryCur,
            secondaryPaid: secPaidAmt,
            primaryPaid: paidAmt,
            configuredFx,
            excludedAmounts: excluded,
          });
          if (recoveredSourceAmt !== null) {
            secondarySourceAmt = recoveredSourceAmt;
          }
        }

        if (secondarySourceAmt !== null && secPaidAmt !== null && secPaidAmt > 0 && fxRate === null) {
          fxRate = Math.round((secondarySourceAmt / secPaidAmt) * 1_000_000) / 1_000_000;
        } else if (fxRate !== null && secPaidAmt !== null && secPaidAmt > 0 && secondarySourceAmt === null) {
          secondarySourceAmt = Math.round(secPaidAmt * fxRate * 100) / 100;
        }

        if (paidAmt === null && secPaidAmt !== null && matchedSecCur) {
          resolvedPrimaryCur = matchedExisting?.currency ?? resolvedPrimaryCur;
        }

        const fromRef = raw.from_account_ref?.trim() || null;
        if (
          base.confidence === "LOW" &&
          matchedExisting &&
          (paidAmt !== null || secPaidAmt !== null) &&
          fromRef
        ) {
          base.confidence = "HIGH";
        }
        if (accountRef || matchedExisting) {
          base.missing_fields = base.missing_fields.filter((f) => f !== "account_ref");
        }
        if (fromRef) {
          base.missing_fields = base.missing_fields.filter((f) => f !== "from_account_ref");
        }
        if (paidAmt !== null || secPaidAmt !== null) {
          base.missing_fields = base.missing_fields.filter(
            (f) => f !== "paid_amount" && f !== "secondary_paid_amount" && f !== "current_balance"
          );
        }
        if (
          base.missing_fields.length === 0 &&
          (paidAmt !== null || secPaidAmt !== null)
        ) {
          base.follow_up_question = null;
          if (base.state === "MISSING_DATA" && (accountRef || matchedExisting)) {
            base.state = "READY";
          }
        }

        base.finance_account_data = {
          sub_action: "MARK_CARD_PAID",
          account_ref: accountRef,
          name: null,
          account_type: "credit_card",
          institution: null,
          last4: cleanLast4 ?? matchedExisting?.last4 ?? null,
          currency: resolvedPrimaryCur,
          current_balance: null,
          credit_limit: null,
          available_credit: null,
          statement_balance: null,
          minimum_payment: null,
          secondary_currency: null,
          secondary_balance: null,
          secondary_available_credit: null,
          secondary_statement_balance: null,
          secondary_minimum_payment: null,
          cut_off_day: null,
          payment_due_day: null,
          reminder_days_before: null,
          cut_off_reminder_enabled: null,
          payment_tier: effectiveTier,
          paid_amount: paidAmt,
          secondary_paid_amount: secPaidAmt,
          fx_rate: fxRate,
          secondary_source_amount: secondarySourceAmt,
          from_account_ref: fromRef,
          notes: raw.notes?.trim().slice(0, 1000) || null,
        };
        break;
      }

      base.finance_account_data = {
        sub_action: sub,
        account_ref: accountRef,
        name: recoveredName,
        account_type: inferredType,
        institution: recoveredInstitution,
        last4: isLiquidBankOrCash ? null : cleanLast4,
        currency: primaryCur,
        current_balance: recoveredBalance,
        credit_limit:
          !isLiquidBankOrCash &&
          raw.credit_limit !== null &&
          raw.credit_limit !== undefined &&
          Number.isFinite(raw.credit_limit)
            ? Math.max(0, Math.round(raw.credit_limit * 100) / 100)
            : null,
        available_credit:
          !isLiquidBankOrCash &&
          raw.available_credit !== null &&
          raw.available_credit !== undefined &&
          Number.isFinite(raw.available_credit)
            ? Math.round(raw.available_credit * 100) / 100
            : null,
        statement_balance:
          !isLiquidBankOrCash &&
          raw.statement_balance !== null &&
          raw.statement_balance !== undefined &&
          Number.isFinite(raw.statement_balance)
            ? Math.max(0, Math.round(raw.statement_balance * 100) / 100)
            : null,
        minimum_payment:
          !isLiquidBankOrCash &&
          raw.minimum_payment !== null &&
          raw.minimum_payment !== undefined &&
          Number.isFinite(raw.minimum_payment)
            ? Math.max(0, Math.round(raw.minimum_payment * 100) / 100)
            : null,
        secondary_currency: secCur,
        secondary_balance:
          secCur &&
          raw.secondary_balance !== null &&
          raw.secondary_balance !== undefined &&
          Number.isFinite(raw.secondary_balance)
            ? Math.max(0, Math.round(raw.secondary_balance * 100) / 100)
            : null,
        secondary_available_credit:
          secCur &&
          raw.secondary_available_credit !== null &&
          raw.secondary_available_credit !== undefined &&
          Number.isFinite(raw.secondary_available_credit)
            ? Math.round(raw.secondary_available_credit * 100) / 100
            : null,
        secondary_statement_balance:
          secCur &&
          raw.secondary_statement_balance !== null &&
          raw.secondary_statement_balance !== undefined &&
          Number.isFinite(raw.secondary_statement_balance)
            ? Math.max(0, Math.round(raw.secondary_statement_balance * 100) / 100)
            : null,
        secondary_minimum_payment:
          secCur &&
          raw.secondary_minimum_payment !== null &&
          raw.secondary_minimum_payment !== undefined &&
          Number.isFinite(raw.secondary_minimum_payment)
            ? Math.max(0, Math.round(raw.secondary_minimum_payment * 100) / 100)
            : null,
        cut_off_day: isLiquidBankOrCash ? null : clampDay(raw.cut_off_day),
        payment_due_day: isLiquidBankOrCash ? null : clampDay(raw.payment_due_day),
        reminder_days_before: Array.isArray(raw.reminder_days_before)
          ? raw.reminder_days_before
              .map((n) => Math.max(0, Math.min(30, Math.round(Number(n)))))
              .filter(Number.isFinite)
          : null,
        cut_off_reminder_enabled:
          raw.cut_off_reminder_enabled === null || raw.cut_off_reminder_enabled === undefined
            ? null
            : Boolean(raw.cut_off_reminder_enabled),
        payment_tier: raw.payment_tier ?? null,
        paid_amount:
          raw.paid_amount !== null && raw.paid_amount !== undefined && Number.isFinite(raw.paid_amount) && raw.paid_amount > 0
            ? Math.round(raw.paid_amount * 100) / 100
            : null,
        secondary_paid_amount:
          raw.secondary_paid_amount !== null &&
          raw.secondary_paid_amount !== undefined &&
          Number.isFinite(raw.secondary_paid_amount) &&
          raw.secondary_paid_amount > 0
            ? Math.round(raw.secondary_paid_amount * 100) / 100
            : null,
        fx_rate:
          raw.fx_rate !== null &&
          raw.fx_rate !== undefined &&
          Number.isFinite(raw.fx_rate) &&
          raw.fx_rate > 0
            ? Math.round(raw.fx_rate * 1_000_000) / 1_000_000
            : null,
        secondary_source_amount:
          raw.secondary_source_amount !== null &&
          raw.secondary_source_amount !== undefined &&
          Number.isFinite(raw.secondary_source_amount) &&
          raw.secondary_source_amount > 0
            ? Math.round(raw.secondary_source_amount * 100) / 100
            : null,
        from_account_ref: raw.from_account_ref?.trim() || null,
        notes: raw.notes?.trim().slice(0, 1000) || null,
      };
      break;
    }
    case "FINANCE_RECURRING": {
      const raw = op.finance_recurring_data;
      if (!raw) {
        base.finance_recurring_data = null;
        break;
      }
      const subAction = raw.sub_action ?? "CREATE";
      const cleanName = raw.name?.trim().slice(0, 140) || null;
      const normName = (cleanName ?? "")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "");
      const normRawMsg = (ctx?.rawMessage ?? "")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "");
      const looksLikeBill =
        /\b(alquiler|renta|hipoteca|luz|eegsa|energia|electrica|electricidad|agua|gas|telefono|celular|internet|cable|condominio|mantenimiento|colegio|recibo)\b/.test(
          normName
        );
      const kind =
        raw.total_installments
          ? "installment"
          : raw.kind === "subscription" && looksLikeBill
            ? "bill"
            : raw.kind ?? (looksLikeBill ? "bill" : "subscription");
      const cleanAmount =
        raw.amount !== null &&
        raw.amount !== undefined &&
        Number.isFinite(raw.amount) &&
        raw.amount > 0
          ? Math.round(raw.amount * 100) / 100
          : null;
      const inferredVariableFromPrompt =
        subAction === "CREATE" &&
        raw.amount_mode === null &&
        cleanAmount === null &&
        /\b(variable|variables|recordatorio|cambia cada mes|varia|sin monto|dejar.*casilla)\b/.test(
          normRawMsg
        );
      const amountMode =
        raw.amount_mode === "variable" || inferredVariableFromPrompt
          ? "variable"
          : raw.amount_mode === "fixed"
            ? "fixed"
            : subAction === "CREATE"
              ? "fixed"
              : null;
      const parsedBillingDay =
        raw.billing_day !== null && raw.billing_day !== undefined && Number.isFinite(raw.billing_day)
          ? Math.max(1, Math.min(31, Math.round(raw.billing_day)))
          : null;
      const billingDay =
        parsedBillingDay ??
        (subAction === "CREATE"
          ? extractRecurringBillingDay(normRawMsg) ??
            extractRecurringBillingDay(
              (op.human_summary ?? "")
                .toLowerCase()
                .normalize("NFD")
                .replace(/[\u0300-\u036f]/g, "")
            )
          : null);
      const frequency = raw.frequency ?? "monthly";
      let nextDueDate = sanitizeLocalDate(raw.next_due_date);
      if (subAction === "CREATE" && billingDay !== null) {
        if (!nextDueDate || nextDueDate === fallbackToday) {
          nextDueDate = nextMonthlyDayOccurrence(fallbackToday, billingDay);
        }
      }
      base.finance_recurring_data = {
        sub_action: subAction,
        recurring_ref: raw.recurring_ref?.trim() || null,
        kind,
        amount_mode: amountMode,
        name: cleanName,
        amount: cleanAmount,
        currency: raw.currency ? normalizeCurrencyCode(raw.currency, "GTQ") : null,
        category_slug: inferFinanceCategorySlug(
          cleanName ?? "",
          kind === "income" ? "income" : "expense",
          raw.category_slug ??
            (kind === "installment"
              ? "cuotas_deudas"
              : kind === "bill"
                ? "vivienda"
                : "suscripciones")
        ),
        account_ref: raw.account_ref?.trim() || null,
        skip_account_balance: Boolean(raw.skip_account_balance),
        frequency,
        billing_day: billingDay,
        next_due_date: nextDueDate,
        total_installments:
          raw.total_installments !== null && raw.total_installments !== undefined && raw.total_installments >= 1
            ? Math.round(raw.total_installments)
            : null,
        paid_installments:
          raw.paid_installments !== null && raw.paid_installments !== undefined && raw.paid_installments >= 0
            ? Math.round(raw.paid_installments)
            : null,
        auto_log:
          amountMode === "variable"
            ? false
            : raw.auto_log === null || raw.auto_log === undefined
              ? null
              : Boolean(raw.auto_log),
        notes: raw.notes?.trim().slice(0, 1000) || null,
      };
      break;
    }
    case "FINANCE_INVESTMENT": {
      const raw = op.finance_investment_data;
      if (!raw) {
        base.finance_investment_data = null;
        break;
      }
      const subAction = raw.sub_action ?? "CREATE";
      const cleanName = raw.name?.trim().slice(0, 140) || null;
      const cleanRef = raw.investment_ref?.trim() || null;
      const normProbe = `${cleanName ?? ""} ${cleanRef ?? ""} ${ctx?.rawMessage ?? ""}`
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "");
      const looksLikeEquipment =
        /\b(maquina|maquinaria|equipo|sublimadora|impresora|expendedora|lavadora|secadora|molino|horno|herramienta|vehiculo|moto|carro de trabajo)\b/.test(
          normProbe
        );
      const looksLikeBusiness =
        /\b(negocio|local|tienda|emprendimiento|venta|puesto|cafeteria)\b/.test(normProbe);
      const inferredAssetType =
        raw.asset_type && raw.asset_type !== "other"
          ? raw.asset_type
          : looksLikeEquipment
            ? "equipment"
            : looksLikeBusiness
              ? "business"
              : raw.asset_type ?? null;
      const productive = isProductiveAssetType(inferredAssetType);
      const explicitUsd = /\b(dolar|dolares|usd)\b|\$/.test(normProbe);
      const explicitGtq = /\b(quetzal|quetzales|gtq)\b|(?:^|\s)q\s*\d/.test(normProbe);
      const inferredCurrency = raw.currency
        ? normalizeCurrencyCode(raw.currency, productive ? "GTQ" : "USD")
        : explicitUsd && !explicitGtq
          ? "USD"
          : explicitGtq || (subAction === "CREATE" && productive)
            ? "GTQ"
            : null;

      base.finance_investment_data = {
        sub_action: subAction,
        investment_ref: cleanRef,
        name: cleanName,
        ticker: raw.ticker ? raw.ticker.trim().toUpperCase().slice(0, 20) : null,
        asset_type: inferredAssetType,
        platform: raw.platform?.trim().slice(0, 80) || null,
        currency: inferredCurrency,
        amount:
          raw.amount !== null && raw.amount !== undefined && Number.isFinite(raw.amount) && raw.amount >= 0
            ? Math.round(raw.amount * 100) / 100
            : null,
        quantity:
          raw.quantity !== null && raw.quantity !== undefined && Number.isFinite(raw.quantity) && raw.quantity >= 0
            ? raw.quantity
            : null,
        unit_price:
          raw.unit_price !== null && raw.unit_price !== undefined && Number.isFinite(raw.unit_price) && raw.unit_price >= 0
            ? raw.unit_price
            : null,
        account_ref: raw.account_ref?.trim() || null,
        skip_account_balance: Boolean(raw.skip_account_balance),
        is_dividend: Boolean(raw.is_dividend),
        notes: raw.notes?.trim().slice(0, 1000) || null,
      };
      break;
    }
    case "FINANCE_DEBT": {
      const raw = op.finance_debt_data;
      if (!raw) {
        base.finance_debt_data = null;
        break;
      }
      base.finance_debt_data = {
        sub_action: raw.sub_action ?? "CREATE",
        debt_ref: raw.debt_ref?.trim() || null,
        creditor: raw.creditor?.trim().slice(0, 120) || null,
        title: raw.title?.trim().slice(0, 140) || null,
        category: raw.category ?? "person",
        amount:
          raw.amount !== null && raw.amount !== undefined && Number.isFinite(raw.amount) && raw.amount >= 0
            ? Math.round(raw.amount * 100) / 100
            : null,
        currency: raw.currency ? normalizeCurrencyCode(raw.currency, "GTQ") : null,
        due_date: sanitizeLocalDate(raw.due_date),
        from_account_ref: raw.from_account_ref?.trim() || null,
        notes: raw.notes?.trim().slice(0, 1000) || null,
      };
      break;
    }
    case "FINANCE_RECEIVABLE": {
      const raw = op.finance_receivable_data;
      if (!raw) {
        base.finance_receivable_data = null;
        break;
      }
      base.finance_receivable_data = {
        sub_action: raw.sub_action ?? "CREATE",
        receivable_ref: raw.receivable_ref?.trim() || null,
        client_name: raw.client_name?.trim().slice(0, 120) || null,
        project_title: raw.project_title?.trim().slice(0, 160) || null,
        amount:
          raw.amount !== null &&
          raw.amount !== undefined &&
          Number.isFinite(raw.amount) &&
          raw.amount >= 0
            ? Math.round(raw.amount * 100) / 100
            : null,
        currency: raw.currency ? normalizeCurrencyCode(raw.currency, "GTQ") : null,
        expected_date: sanitizeLocalDate(raw.expected_date),
        to_account_ref: raw.to_account_ref?.trim() || null,
        notes: raw.notes?.trim().slice(0, 1000) || null,
      };
      break;
    }
    case "RESPONSIBILITY_ITEM": {
      const raw = op.responsibility_data;
      if (!raw) {
        base.responsibility_data = null;
        break;
      }
      const subAction = raw.sub_action ?? "CREATE";
      const cleanDue = sanitizeLocalDate(raw.due_date);
      const rawNorm = (ctx?.rawMessage ?? "")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "");
      let inferredHorizon = raw.horizon ?? null;
      if (!inferredHorizon && subAction === "CREATE") {
        if (cleanDue) {
          inferredHorizon = cleanDue <= fallbackToday ? "today" : "week";
        } else if (/\b(hoy|para hoy|de hoy)\b/.test(rawNorm)) {
          inferredHorizon = "today";
        } else if (/\b(esta semana|de la semana|semanal)\b/.test(rawNorm)) {
          inferredHorizon = "week";
        } else if (/\b(este mes|del mes|mensual)\b/.test(rawNorm)) {
          inferredHorizon = "month";
        } else {
          inferredHorizon = "season";
        }
      }
      base.responsibility_data = {
        sub_action: subAction,
        responsibility_ref: raw.responsibility_ref?.trim() || null,
        title: raw.title?.trim().slice(0, 200) || null,
        horizon: inferredHorizon,
        due_date:
          inferredHorizon === "today" && !cleanDue && subAction === "CREATE"
            ? fallbackToday
            : cleanDue,
        category: raw.category ?? null,
        notes: raw.notes?.trim().slice(0, 1500) || null,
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
  progressSummaryLine?: string | null;
  morningRitualSummaryLine?: string | null;
  todayTruthSlotsLine?: string | null;
  recentCheckinsLines: string[];
  recentExerciseLines: string[];
  fitnessCoachSnapshot?: string | null;
  recentWorkLines: string[];
  weeklyGoalLine: string | null;
  recentJournalLines: string[];
  responsibilitiesLines?: string[];
  recentPanicLines?: string[];
  recentBookNotesLines?: string[];
  activeBookTitles: string[];
  sermonIdeaLines?: string[];
  scriptureLines?: string[];
}): string[] {
  const { catalogs, scope } = params;
  const includeTrading = scope ? scope.trading : true;
  const includeRoutines = scope ? scope.routines : true;
  const includeActivity = scope ? scope.activity : true;
  const includeReflection = scope ? scope.reflection : true;
  const includeCalendar = scope ? scope.calendar : true;
  const includeResponsibilities = scope ? scope.responsibilities : true;
  const includePalabra = scope ? scope.palabra : true;
  const includePartner = scope ? scope.partner : false;
  const includeSettings = scope ? scope.settings : false;
  const includeFinance = scope ? scope.finance : Boolean(catalogs.finance);
  const compact = Boolean(scope?.compactOverview);

  const tomorrowIso = addDaysYmd(catalogs.today, 1);
  const lines: string[] = [
    buildLocalCalendarReferenceLine({
      todayIso: catalogs.today,
      nowIso: params.nowIso,
      clientTimezoneOffsetMin: params.clientTimezoneOffsetMin,
    }),
    `TODAY_LOCAL=${catalogs.today} | TOMORROW_LOCAL=${tomorrowIso} (usa SIEMPRE LOCAL_CALENDAR_REF para hoy/mañana/días; nunca calcules fechas en UTC)`,
  ];

  if (catalogs.memoryFacts && catalogs.memoryFacts.length > 0) {
    lines.push(
      `USER_MEMORY_FACTS:\n${catalogs.memoryFacts
        .map((m) => `- [${m.category}:${m.factKey}] ${m.content}`)
        .join("\n")}`
    );
  }

  if (params.progressSummaryLine) {
    lines.push(params.progressSummaryLine);
  }
  if (params.morningRitualSummaryLine) {
    lines.push(params.morningRitualSummaryLine);
  }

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

    const recentAnalyses = catalogs.recentAnalyses ?? [];
    if (recentAnalyses.length > 0) {
      lines.push(
        `RECENT_SOFTWARE_ANALYSES (last 72h):\n${recentAnalyses
          .slice(0, compact ? 4 : 6)
          .map((a) => {
            const strikes = a.shortStrike
              ? `${a.longStrike}/${a.shortStrike}`
              : a.longStrike
                ? `${a.longStrike}`
                : "—";
            return `- ${a.symbol} ${a.direction} ${a.recommendedStrategy} strikes=${strikes} spot=$${a.underlyingPrice.toFixed(2)} stop=${a.invalidationUnderlyingPrice ? `$${a.invalidationUnderlyingPrice.toFixed(2)}` : "none"}${a.expirationDate ? ` exp=${a.expirationDate}` : ""}`;
          })
          .join("\n")}`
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
    if (params.fitnessCoachSnapshot) {
      lines.push(params.fitnessCoachSnapshot);
    }
    if (params.recentExerciseLines.length > 0) {
      lines.push(
        `RECENT_EXERCISE_30D:\n${params.recentExerciseLines
          .slice(0, compact ? 5 : 14)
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
    if (params.recentBookNotesLines && params.recentBookNotesLines.length > 0) {
      lines.push(`RECENT_BOOK_NOTES:\n${params.recentBookNotesLines.join("\n")}`);
    }
    if (params.todayTruthSlotsLine) {
      lines.push(params.todayTruthSlotsLine);
    }
  }

  if (includePalabra) {
    if (params.sermonIdeaLines && params.sermonIdeaLines.length > 0) {
      lines.push(`SERMON_IDEAS:\n${params.sermonIdeaLines.join("\n")}`);
    }
    if (params.scriptureLines && params.scriptureLines.length > 0) {
      lines.push(`RECENT_SCRIPTURE:\n${params.scriptureLines.join("\n")}`);
    }
  }

  if (includePartner) {
    const partnerList = catalogs.partners ?? [];
    lines.push(
      partnerList.length > 0
        ? `ACCOUNTABILITY_PARTNERS:\n${partnerList
            .map(
              (p) =>
                `- [${p.partnershipId.slice(0, 8)}] ${p.partnerName} (role=${p.role}, today_pillars=${p.partnerPillarsDoneToday}/5)`
            )
            .join("\n")}`
        : "ACCOUNTABILITY_PARTNERS: none"
    );
  }

  if (includeSettings && catalogs.pushPrefs) {
    const pp = catalogs.pushPrefs;
    lines.push(
      `PUSH_PREFERENCES: tz=${pp.timezone} | morning=${pp.morningEnabled ? pp.morningTime : "off"} | night=${pp.nightEnabled ? pp.nightTime : "off"} | partner_rescue=${pp.partnerRescueEnabled ? pp.partnerRescueTime : "off"}`
    );
  }

  if (includeResponsibilities && params.responsibilitiesLines && params.responsibilitiesLines.length > 0) {
    lines.push(...params.responsibilitiesLines);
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

  if (includeFinance && catalogs.finance && catalogs.finance.summaryLines.length > 0) {
    lines.push(...catalogs.finance.summaryLines);
  }

  return lines;
}
