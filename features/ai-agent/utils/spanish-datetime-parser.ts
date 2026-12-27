const SPANISH_WEEKDAYS_SHORT = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"] as const;
const SPANISH_WEEKDAYS_FULL = [
  "domingo",
  "lunes",
  "martes",
  "miércoles",
  "jueves",
  "viernes",
  "sábado",
] as const;

const WEEKDAY_NAME_TO_INDEX: Record<string, number> = {
  domingo: 0,
  lunes: 1,
  martes: 2,
  miercoles: 3,
  jueves: 4,
  viernes: 5,
  sabado: 6,
};

const SPANISH_MONTHS: Record<string, number> = {
  enero: 1,
  ene: 1,
  febrero: 2,
  feb: 2,
  marzo: 3,
  mar: 3,
  abril: 4,
  abr: 4,
  mayo: 5,
  may: 5,
  junio: 6,
  jun: 6,
  julio: 7,
  jul: 7,
  agosto: 8,
  ago: 8,
  septiembre: 9,
  setiembre: 9,
  sep: 9,
  sept: 9,
  octubre: 10,
  oct: 10,
  noviembre: 11,
  nov: 11,
  diciembre: 12,
  dic: 12,
};

const REMINDER_INTENT_RE =
  /\b(recuerdame|recordarme|recordame|avisame|recordatorio|hazme acuerdo|acuerdame)\b/;

const TRADING_SIGNAL_RE =
  /\b(ticket|tickets|trade|trades|trading|opcion|opciones|ibkr|tws|call|calls|put|puts|strike|stop|invalidation|invalidacion|parcial|dte|prima|pnl|breakeven|theta|delta|gamma|subyacente|cartera|ordenes|aapl|appl|apple|nvda|tsla|spy|qqq|msft|meta|amzn|amd|googl|nflx|paper)\b/;

const TIMED_MEETING_HINT_RE =
  /\b(reunion|reuniones|junta|juntas|llamada|llamadas|cita|citas|entrevista|consulta|sesion|clase|meet|zoom|teams|almuerzo|cena|desayuno|cafe|doctor|dentista|medico)\b/;

const ALL_DAY_MILESTONE_HINT_RE =
  /\b(todo el dia|sin hora|cumpleanos|aniversario|feriado|festivo|pago de|pagar|impuestos|nomina|renta|alquiler|vencimiento|vence|fecha limite|deadline|entrega de|entregar|renovar|renovacion)\b/;

function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function addDaysYmd(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d! + deltaDays));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

/**
 * Derives the client's local `YYYY-MM-DD` date from a UTC ISO timestamp and JS
 * `getTimezoneOffset()` minutes (e.g. 360 for UTC-6) so server fallbacks never
 * roll over to tomorrow when UTC crosses midnight.
 */
export function localDateIsoFromUtc(
  nowIso: string,
  clientTimezoneOffsetMin: number
): string {
  const nowMs = Date.parse(nowIso) || Date.now();
  const localNow = new Date(nowMs - clientTimezoneOffsetMin * 60_000);
  return `${localNow.getUTCFullYear()}-${pad2(localNow.getUTCMonth() + 1)}-${pad2(localNow.getUTCDate())}`;
}

function weekdayOfYmd(ymd: string): number {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay();
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

/**
 * Deterministically converts a client's local wall-clock date + time (`YYYY-MM-DD`, `HH:MM`)
 * and `Date.prototype.getTimezoneOffset()` (minutes west of UTC; e.g. 360 = UTC-6) into
 * an exact UTC ISO8601 string.
 */
export function localDateTimeToUtcIso(
  localDateYmd: string,
  localTimeHHMM: string,
  clientTimezoneOffsetMin: number
): string | null {
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(localDateYmd.trim());
  const tm = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(localTimeHHMM.trim());
  if (!dm || !tm) return null;
  const year = Number(dm[1]);
  const month = Number(dm[2]);
  const day = Number(dm[3]);
  const hour = Number(tm[1]);
  const minute = Number(tm[2]);
  if (!isValidCalendarDate(year, month, day)) return null;

  const utcMs =
    Date.UTC(year, month - 1, day, hour, minute, 0, 0) +
    clientTimezoneOffsetMin * 60_000;
  return new Date(utcMs).toISOString();
}

/**
 * Formats a compact 14-day local weekday lookup table for Gemini's dynamic context tail
 * so the LLM NEVER has to calculate weekdays or UTC offsets mentally.
 */
export function buildLocalCalendarReferenceLine(params: {
  todayIso: string;
  nowIso: string;
  clientTimezoneOffsetMin: number;
}): string {
  const { todayIso, nowIso, clientTimezoneOffsetMin } = params;
  const nowMs = Date.parse(nowIso) || Date.now();
  const localNow = new Date(nowMs - clientTimezoneOffsetMin * 60_000);
  const localTime = `${pad2(localNow.getUTCHours())}:${pad2(localNow.getUTCMinutes())}`;
  const todayDow = SPANISH_WEEKDAYS_FULL[weekdayOfYmd(todayIso)] ?? "";
  const tomorrowYmd = addDaysYmd(todayIso, 1);
  const tomorrowDow = SPANISH_WEEKDAYS_FULL[weekdayOfYmd(tomorrowYmd)] ?? "";
  const dayAfterYmd = addDaysYmd(todayIso, 2);
  const dayAfterDow = SPANISH_WEEKDAYS_FULL[weekdayOfYmd(dayAfterYmd)] ?? "";

  const entries: string[] = [];
  for (let i = 1; i <= 14; i += 1) {
    const ymd = addDaysYmd(todayIso, i);
    const shortDow = SPANISH_WEEKDAYS_SHORT[weekdayOfYmd(ymd)];
    entries.push(`${shortDow} ${ymd.slice(8)}=${ymd}`);
  }

  return `LOCAL_CALENDAR_REF: hoy=${todayIso} (${todayDow}) ${localTime} | mañana=${tomorrowYmd} (${tomorrowDow}) | pasado_mañana=${dayAfterYmd} (${dayAfterDow}) | TZ_OFFSET_MIN=${clientTimezoneOffsetMin} | NEXT_14D: ${entries.join(", ")}`;
}

/**
 * Extracts a 24-hour `HH:MM` time from natural Spanish phrasing:
 * - "a las 2 pm", "2:30 p.m.", "14:00", "9am", "a la 1 de la tarde",
 *   "8 de la noche", "7 de la mañana", "mediodía", "medianoche".
 */
export function extractSpanishLocalTime(rawText: string): string | null {
  const norm = normalizeText(rawText);

  if (/\b(al\s+mediodia|a\s+mediodia|mediodia)\b/.test(norm)) {
    return "12:00";
  }
  if (/\b(a\s+la\s+medianoche|a\s+medianoche|medianoche)\b/.test(norm)) {
    return "00:00";
  }

  // 1) Explicit AM/PM: "2 pm", "2:30 p.m.", "10am", "a las 2 pm"
  const ampm = /\b(?:a\s+las?\s+|las?\s+)?(\d{1,2})(?::([0-5]\d))?\s*(a\.?\s*m\.?|p\.?\s*m\.?)\b/.exec(
    norm
  );
  if (ampm) {
    let hour = Number(ampm[1]);
    const min = ampm[2] ? Number(ampm[2]) : 0;
    const isPm = ampm[3]!.startsWith("p");
    if (hour >= 1 && hour <= 12) {
      if (isPm && hour < 12) hour += 12;
      if (!isPm && hour === 12) hour = 0;
      return `${pad2(hour)}:${pad2(min)}`;
    }
  }

  // 2) Spanish period phrase: "a las 2 de la tarde", "8 de la noche", "9:30 de la mañana"
  const period =
    /\b(?:a\s+las?\s+|las?\s+)?(\d{1,2})(?::([0-5]\d))?\s*(?:de\s+la\s+|por\s+la\s+|en\s+la\s+)(manana|tarde|noche|madrugada)\b/.exec(
      norm
    );
  if (period) {
    let hour = Number(period[1]);
    const min = period[2] ? Number(period[2]) : 0;
    const part = period[3]!;
    if (hour >= 1 && hour <= 12) {
      if ((part === "tarde" || part === "noche") && hour < 12) hour += 12;
      if ((part === "manana" || part === "madrugada") && hour === 12) hour = 0;
      return `${pad2(hour)}:${pad2(min)}`;
    }
  }

  // 3) Explicit 24h HH:MM ("14:30", "09:00", "a las 16:00")
  const hhmm = /\b(?:a\s+las?\s+|las?\s+)?([01]?\d|2[0-3]):([0-5]\d)\b/.exec(norm);
  if (hhmm) {
    const hour = Number(hhmm[1]);
    const min = Number(hhmm[2]);
    return `${pad2(hour)}:${pad2(min)}`;
  }

  // 4) Bare "a las N" / "a la N" without am/pm ("a las 15", "a las 10", "a las 3")
  const bareAt = /\ba\s+las?\s+(\d{1,2})\b(?!\s*(?:de\s+(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)|minutos?|mins?|horas?|dias?|contratos?|dolares?))/.exec(
    norm
  );
  if (bareAt) {
    let hour = Number(bareAt[1]);
    if (hour >= 0 && hour <= 23) {
      // Natural daytime heuristic for bare 1..6 ("a las 3" -> 15:00 unless specified)
      if (hour >= 1 && hour <= 6) hour += 12;
      return `${pad2(hour)}:00`;
    }
  }

  return null;
}

export interface SpanishDateTimeFallbackResult {
  localDate: string | null;
  localTime: string | null;
  dateSource: "explicit" | "time_inferred" | null;
  timeSource: "explicit" | null;
  allDayHint: boolean;
  isReminderIntent: boolean;
  hasTradingSignal: boolean;
}

/**
 * Deterministic Spanish natural-language date/time safety-net parser.
 * Recovers local_date and local_time directly from the user's message whenever
 * a fast LLM drops or miscalculates relative Spanish dates/times.
 */
export function extractSpanishDateTimeFallback(params: {
  rawText: string;
  todayIso: string;
  nowIso: string;
  clientTimezoneOffsetMin: number;
}): SpanishDateTimeFallbackResult {
  const { rawText, todayIso, nowIso, clientTimezoneOffsetMin } = params;
  const norm = normalizeText(rawText);
  const [todayYear, todayMonth] = todayIso.split("-").map(Number);

  const isReminderIntent = REMINDER_INTENT_RE.test(norm);
  const hasTradingSignal = TRADING_SIGNAL_RE.test(norm);

  // 1) Relative offset: spoken idioms ("en media hora", "en hora y media", "en una hora") & numeric ("en 30 minutos", "en 2 horas")
  let relAddMinutes: number | null = null;
  if (/\b(?:en|dentro\s+de)\s+(?:una\s+)?hora\s+y\s+media\b/.test(norm)) {
    relAddMinutes = 90;
  } else if (/\b(?:en|dentro\s+de)\s+media\s+hora\b/.test(norm)) {
    relAddMinutes = 30;
  } else if (/\b(?:en|dentro\s+de)\s+tres\s+cuartos\s+de\s+hora\b/.test(norm)) {
    relAddMinutes = 45;
  } else if (/\b(?:en|dentro\s+de)\s+un\s+cuarto\s+de\s+hora\b/.test(norm)) {
    relAddMinutes = 15;
  } else if (/\b(?:en|dentro\s+de)\s+una\s+hora\b/.test(norm)) {
    relAddMinutes = 60;
  } else {
    const relOffset =
      /\b(?:en|dentro\s+de)\s+(\d{1,3})\s*(min|mins|minuto|minutos|h|hr|hrs|hora|horas)\b/.exec(
        norm
      );
    if (relOffset) {
      const qty = Number(relOffset[1]);
      const isHours = relOffset[2]!.startsWith("h");
      relAddMinutes = qty * (isHours ? 60 : 1);
    }
  }

  if (relAddMinutes !== null && relAddMinutes > 0) {
    const addMs = relAddMinutes * 60_000;
    const baseMs = Date.parse(nowIso) || Date.now();
    const targetLocal = new Date(baseMs + addMs - clientTimezoneOffsetMin * 60_000);
    return {
      localDate: `${targetLocal.getUTCFullYear()}-${pad2(targetLocal.getUTCMonth() + 1)}-${pad2(targetLocal.getUTCDate())}`,
      localTime: `${pad2(targetLocal.getUTCHours())}:${pad2(targetLocal.getUTCMinutes())}`,
      dateSource: "explicit",
      timeSource: "explicit",
      allDayHint: false,
      isReminderIntent,
      hasTradingSignal,
    };
  }

  const localTime = extractSpanishLocalTime(rawText);
  let localDate: string | null = null;
  let dateSource: "explicit" | "time_inferred" | null = null;

  // 2) Explicit Spanish date: "22 de diciembre", "22 dic", "22 de diciembre de 2026", "22 de diciembre de este año"
  const monthNamesPattern = Object.keys(SPANISH_MONTHS).join("|");
  const namedDateRe = new RegExp(
    `\\b(\\d{1,2})\\s*(?:de\\s+)?(${monthNamesPattern})\\b(?:\\s*(?:de|del)\\s*(\\d{4}|este\\s+ano|proximo\\s+ano|siguiente\\s+ano))?`
  );
  const namedMatch = namedDateRe.exec(norm);
  if (namedMatch) {
    const day = Number(namedMatch[1]);
    const month = SPANISH_MONTHS[namedMatch[2]!]!;
    const yearHint = namedMatch[3];
    let year = todayYear!;
    if (yearHint && /^\d{4}$/.test(yearHint)) {
      year = Number(yearHint);
    } else if (yearHint && /proximo|siguiente/.test(yearHint)) {
      year = todayYear! + 1;
    } else if (!yearHint && month < todayMonth!) {
      // E.g. in December saying "el 5 de enero" -> next year
      year = todayYear! + 1;
    }
    if (isValidCalendarDate(year, month, day)) {
      localDate = `${year}-${pad2(month)}-${pad2(day)}`;
    }
  }

  // 3) Explicit numeric DD/MM(/YYYY) or YYYY-MM-DD
  if (!localDate) {
    const isoMatch = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(norm);
    if (isoMatch) {
      const y = Number(isoMatch[1]);
      const m = Number(isoMatch[2]);
      const d = Number(isoMatch[3]);
      if (isValidCalendarDate(y, m, d)) {
        localDate = `${y}-${pad2(m)}-${pad2(d)}`;
      }
    }
  }
  if (!localDate) {
    const slashMatch = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/.exec(norm);
    if (slashMatch) {
      const d = Number(slashMatch[1]);
      const m = Number(slashMatch[2]);
      const rawY = slashMatch[3];
      let y = todayYear!;
      if (rawY) {
        y = rawY.length === 2 ? 2000 + Number(rawY) : Number(rawY);
      } else if (m < todayMonth!) {
        y = todayYear! + 1;
      }
      if (isValidCalendarDate(y, m, d)) {
        localDate = `${y}-${pad2(m)}-${pad2(d)}`;
      }
    }
  }

  // 4) Relative day words ("hoy", "pasado mañana", "mañana" excluding "de/en/por la mañana")
  if (!localDate) {
    if (/\bpasado\s+manana\b/.test(norm)) {
      localDate = addDaysYmd(todayIso, 2);
    } else if (/\bhoy\b/.test(norm)) {
      localDate = todayIso;
    } else {
      // Strip "de/por/en la manana" before checking if a standalone "manana" (tomorrow) remains
      const withoutMorningPhrase = norm.replace(/\b(?:de|por|en)\s+la\s+manana\b/g, "");
      if (/\bmanana\b/.test(withoutMorningPhrase)) {
        localDate = addDaysYmd(todayIso, 1);
      }
    }
  }

  // 5) Spanish weekday names ("este domingo", "el lunes", "próximo jueves", "domingo a las 2 pm")
  if (!localDate) {
    const weekdayRe =
      /\b(?:(este|esta|el|proximo|siguiente)\s+)?(domingo|lunes|martes|miercoles|jueves|viernes|sabado)\b/;
    const wdMatch = weekdayRe.exec(norm);
    if (wdMatch) {
      const qualifier = wdMatch[1] ?? "";
      const targetDow = WEEKDAY_NAME_TO_INDEX[wdMatch[2]!]!;
      const todayDow = weekdayOfYmd(todayIso);
      let delta = (targetDow - todayDow + 7) % 7;
      if (delta === 0) {
        // "próximo/siguiente sábado" on a Saturday means +7; "este sábado" means today
        delta = qualifier === "proximo" || qualifier === "siguiente" ? 7 : 0;
      } else if (qualifier === "proximo" || qualifier === "siguiente") {
        // If user says "próximo lunes" on Sunday (delta=1), keep next Monday; if >0 it's already upcoming
      }
      localDate = addDaysYmd(todayIso, delta);
    }
  }

  // 6) If user gave a time (e.g. "recuérdame a las 5 pm llamar a Juan") with NO date, default to today (or tomorrow if already passed)
  if (localDate) {
    dateSource = "explicit";
  } else if (localTime) {
    const nowMs = Date.parse(nowIso) || Date.now();
    const candidateUtc = localDateTimeToUtcIso(todayIso, localTime, clientTimezoneOffsetMin);
    if (candidateUtc && Date.parse(candidateUtc) < nowMs - 5 * 60_000) {
      localDate = addDaysYmd(todayIso, 1);
    } else {
      localDate = todayIso;
    }
    dateSource = "time_inferred";
  }

  // 7) Hybrid all-day detection:
  // Explicitly "todo el día" OR milestone-like item (birthday/payment/deadline) WITHOUT a time and WITHOUT a meeting keyword
  const explicitAllDay = /\b(todo el dia|sin hora)\b/.test(norm);
  const milestoneWithoutTime =
    !localTime &&
    Boolean(localDate) &&
    ALL_DAY_MILESTONE_HINT_RE.test(norm) &&
    !TIMED_MEETING_HINT_RE.test(norm);

  return {
    localDate,
    localTime,
    dateSource,
    timeSource: localTime ? "explicit" : null,
    allDayHint: explicitAllDay || milestoneWithoutTime,
    isReminderIntent,
    hasTradingSignal,
  };
}

/**
 * Parses a short direct time reply to an open `CALENDAR_EVENT` draft missing only the hour,
 * e.g. "a las 3pm", "14:30", "9 de la mañana", "mediodía", or "todo el día".
 */
export function parseDirectTimeReply(rawText: string): {
  localTime?: string;
  allDay?: boolean;
  label: string;
} | null {
  const norm = normalizeText(rawText);
  if (!norm || norm.split(" ").length > 7) return null;

  if (/^(?:todo el dia|sin hora|marcalo todo el dia|ponlo todo el dia)$/.test(norm)) {
    return { allDay: true, label: "todo el día" };
  }

  // Reject messages that introduce a new day/topic so they route to the LLM instead
  if (
    /\b(lunes|martes|miercoles|jueves|viernes|sabado|domingo|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre|reunion|cita|trade|ticket|cancela|cambia|no|pero)\b/.test(
      norm
    )
  ) {
    return null;
  }

  const time = extractSpanishLocalTime(rawText);
  if (!time) return null;
  return { localTime: time, label: time };
}
