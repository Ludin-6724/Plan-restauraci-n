import type { AlertType, ScheduledAlertDraft, TradeHorizon } from "../types";
import { roundToTick } from "./number-normalizer";

export const NY_TIMEZONE = "America/New_York";
const MARKET_OPEN_MIN = 9 * 60 + 30; // 09:30 ET
const MARKET_CLOSE_MIN = 16 * 60; // 16:00 ET
const SWEEP_END_MIN = 16 * 60 + 25; // 16:15 ET + 10 min jitter buffer for Hobby plan
const EXTENDED_REMINDER_START_MIN = 9 * 60; // 09:00 ET (pre-market ticket/custom check)
const EXTENDED_REMINDER_END_MIN = 16 * 60 + 45; // 16:45 ET (post-close buffer)

export interface NyClockParts {
  year: number;
  month: number;
  day: number;
  weekday: number; // 0=Sun .. 6=Sat
  hour: number;
  minute: number;
  minutesOfDay: number;
  dateISO: string; // YYYY-MM-DD
}

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

export function getNyClock(date: Date): NyClockParts {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: NY_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "0";
  const year = Number(get("year"));
  const month = Number(get("month"));
  const day = Number(get("day"));
  const hour = Number(get("hour")) % 24;
  const minute = Number(get("minute"));
  const weekday = WEEKDAY_MAP[get("weekday")] ?? 0;

  return {
    year,
    month,
    day,
    weekday,
    hour,
    minute,
    minutesOfDay: hour * 60 + minute,
    dateISO: `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
  };
}

/**
 * Returns true strictly during Mon-Fri NY market sweep hours (09:30-16:25 ET,
 * covering 09:30-16:15 ET plus safe jitter buffer for the recurring Vercel Schedule sweep).
 */
export function isWithinNyMarketSweepWindow(now: Date): boolean {
  const c = getNyClock(now);
  if (c.weekday === 0 || c.weekday === 6) return false;
  return c.minutesOfDay >= MARKET_OPEN_MIN && c.minutesOfDay <= SWEEP_END_MIN;
}

/**
 * Allows pre-market / post-close delivery (09:00-16:45 ET Mon-Fri) for saved-ticket
 * fill checks and user custom reminders, while keeping RTH trade alerts in 09:30-16:25 ET.
 */
export function isWithinReminderSweepWindow(now: Date, alertType?: AlertType): boolean {
  const c = getNyClock(now);
  if (c.weekday === 0 || c.weekday === 6) return false;
  if (!alertType || alertType === "TICKET_FILL_CHECK" || alertType === "CUSTOM_REMINDER") {
    return c.minutesOfDay >= EXTENDED_REMINDER_START_MIN && c.minutesOfDay <= EXTENDED_REMINDER_END_MIN;
  }
  return c.minutesOfDay >= MARKET_OPEN_MIN && c.minutesOfDay <= SWEEP_END_MIN;
}

/**
 * Counts exact regular-session NY market minutes (Mon-Fri 09:30-16:00 ET) elapsed
 * between `startUtc` and `endUtc`. Returns 0 if `endUtc <= startUtc`.
 */
export function computeElapsedNyMarketMinutes(startUtc: Date, endUtc: Date): number {
  if (endUtc.getTime() <= startUtc.getTime()) return 0;

  const startClock = getNyClock(startUtc);
  const endClock = getNyClock(endUtc);

  let curDay = { year: startClock.year, month: startClock.month, day: startClock.day };
  let curMin = startClock.minutesOfDay;

  if (startClock.weekday === 0 || startClock.weekday === 6 || curMin >= MARKET_CLOSE_MIN) {
    curDay = nextBusinessDayNy(curDay.year, curDay.month, curDay.day);
    curMin = MARKET_OPEN_MIN;
  } else if (curMin < MARKET_OPEN_MIN) {
    curMin = MARKET_OPEN_MIN;
  }

  const endDateKey = `${String(endClock.year).padStart(4, "0")}-${String(endClock.month).padStart(2, "0")}-${String(endClock.day).padStart(2, "0")}`;
  const endEffectiveMin =
    endClock.weekday === 0 || endClock.weekday === 6
      ? MARKET_OPEN_MIN
      : Math.max(MARKET_OPEN_MIN, Math.min(MARKET_CLOSE_MIN, endClock.minutesOfDay));

  let total = 0;
  let guard = 0;
  while (guard < 400) {
    guard += 1;
    const curKey = `${String(curDay.year).padStart(4, "0")}-${String(curDay.month).padStart(2, "0")}-${String(curDay.day).padStart(2, "0")}`;
    if (curKey > endDateKey) break;
    if (curKey === endDateKey) {
      total += Math.max(0, endEffectiveMin - curMin);
      break;
    }
    total += Math.max(0, MARKET_CLOSE_MIN - curMin);
    curDay = nextBusinessDayNy(curDay.year, curDay.month, curDay.day);
    curMin = MARKET_OPEN_MIN;
  }

  return total;
}

/**
 * Converts a wall-clock time in America/New_York (YYYY-MM-DD, HH, MM) into an exact UTC Date,
 * automatically respecting US Daylight Saving Time (EST/EDT).
 */
export function nyWallTimeToUtc(year: number, month: number, day: number, hour: number, minute: number): Date {
  // Initial UTC guess assuming EST (-05:00), then refine using actual NY clock offset
  let guess = new Date(Date.UTC(year, month - 1, day, hour + 5, minute, 0, 0));
  for (let i = 0; i < 2; i++) {
    const actual = getNyClock(guess);
    const desiredTotalMin = Date.UTC(year, month - 1, day, hour, minute) / 60000;
    const actualTotalMin = Date.UTC(actual.year, actual.month - 1, actual.day, actual.hour, actual.minute) / 60000;
    const diffMin = desiredTotalMin - actualTotalMin;
    if (diffMin === 0) break;
    guess = new Date(guess.getTime() + diffMin * 60000);
  }
  return guess;
}

function addCalendarDays(year: number, month: number, day: number, delta: number): {
  year: number;
  month: number;
  day: number;
} {
  const d = new Date(Date.UTC(year, month - 1, day + delta));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

function nextBusinessDayNy(year: number, month: number, day: number): {
  year: number;
  month: number;
  day: number;
} {
  let cur = addCalendarDays(year, month, day, 1);
  while (true) {
    const wd = new Date(Date.UTC(cur.year, cur.month - 1, cur.day)).getUTCDay();
    if (wd !== 0 && wd !== 6) return cur;
    cur = addCalendarDays(cur.year, cur.month, cur.day, 1);
  }
}

function prevOrSameBusinessDayNy(year: number, month: number, day: number): {
  year: number;
  month: number;
  day: number;
} {
  let cur = { year, month, day };
  while (true) {
    const wd = new Date(Date.UTC(cur.year, cur.month - 1, cur.day)).getUTCDay();
    if (wd !== 0 && wd !== 6) return cur;
    cur = addCalendarDays(cur.year, cur.month, cur.day, -1);
  }
}

/**
 * Advances `marketMinutes` strictly through Mon-Fri 09:30-16:00 ET regular trading sessions.
 */
export function addNyMarketMinutes(startUtc: Date, marketMinutes: number): Date {
  let remaining = Math.max(1, Math.round(marketMinutes));
  const c = getNyClock(startUtc);

  let curDay = { year: c.year, month: c.month, day: c.day };
  let curMin = c.minutesOfDay;

  // Snap starting cursor onto a valid market minute
  if (c.weekday === 0 || c.weekday === 6 || curMin >= MARKET_CLOSE_MIN) {
    curDay = nextBusinessDayNy(curDay.year, curDay.month, curDay.day);
    curMin = MARKET_OPEN_MIN;
  } else if (curMin < MARKET_OPEN_MIN) {
    curMin = MARKET_OPEN_MIN;
  }

  while (remaining > 0) {
    const availToday = MARKET_CLOSE_MIN - curMin;
    if (remaining <= availToday) {
      curMin += remaining;
      remaining = 0;
    } else {
      remaining -= availToday;
      curDay = nextBusinessDayNy(curDay.year, curDay.month, curDay.day);
      curMin = MARKET_OPEN_MIN;
    }
  }

  const h = Math.floor(curMin / 60);
  const m = curMin % 60;
  return nyWallTimeToUtc(curDay.year, curDay.month, curDay.day, h, m);
}

/**
 * Computes the exact scheduled timestamps for the 3 mandatory alerts of an OPEN trade:
 * 1) ANTI_THETA_30PCT (30% of planned market-time window)
 * 2) PARTIAL_TAKE_PROFIT (mechanical +40% to +50% scale-out & stop-to-entry reminder)
 * 3) GAMMA_THETA_RED_ZONE (< 5 DTE warning, or 15:00 ET same day if DTE <= 2)
 */
export function getAntiThetaMarketMinutes(horizon: TradeHorizon): number {
  return horizon === "INTRADAY" ? 54 : horizon === "SHORT" ? 234 : 819;
}

export function computeAntiThetaDeadline(openedAt: Date, horizon: TradeHorizon): Date {
  return addNyMarketMinutes(openedAt, getAntiThetaMarketMinutes(horizon));
}

export function buildOpenTradeAlerts(params: {
  tradeId: string;
  symbol: string;
  strikeLabel: string;
  horizon: TradeHorizon;
  dteAtOpen: number;
  expirationDate: string | null; // YYYY-MM-DD
  entryPrice?: number;
  invalidationUnderlyingPrice?: number;
  partialTargetPrice40: number;
  partialTargetPrice50: number;
  openedAt: Date;
}): ScheduledAlertDraft[] {
  const {
    tradeId,
    symbol,
    strikeLabel,
    horizon,
    dteAtOpen,
    expirationDate,
    entryPrice,
    invalidationUnderlyingPrice,
    partialTargetPrice40,
    partialTargetPrice50,
    openedAt,
  } = params;

  const actionUrl = `/trading?trade=${tradeId}`;
  const partialTargetPrice45 =
    entryPrice && entryPrice > 0
      ? roundToTick(entryPrice * 1.45, 0.01)
      : roundToTick((partialTargetPrice40 + partialTargetPrice50) / 2, 0.01);
  const stopLabel =
    invalidationUnderlyingPrice && invalidationUnderlyingPrice > 0
      ? `${symbol} $${invalidationUnderlyingPrice.toFixed(2)}`
      : `tu stop técnico en ${symbol}`;

  // 1) Anti-Theta (30% of planned regular-session market window)
  const antiThetaMarketMinutes = getAntiThetaMarketMinutes(horizon);
  const antiThetaAt = addNyMarketMinutes(openedAt, antiThetaMarketMinutes);

  // 2) Partial Take Profit check-in (+40% to +50% mechanical scale-out)
  const partialCheckMinutes = horizon === "INTRADAY" ? 90 : 390; // +1.5h intraday or +1 market session
  const partialAt = addNyMarketMinutes(openedAt, partialCheckMinutes);

  // 3) Gamma/Theta Red Zone (< 5 DTE, or 15:00 ET prior to close if DTE <= 2)
  let redZoneAt: Date;
  const openNy = getNyClock(openedAt);
  if (dteAtOpen <= 2) {
    const targetDay =
      openNy.weekday === 0 || openNy.weekday === 6 || openNy.minutesOfDay >= 15 * 60
        ? nextBusinessDayNy(openNy.year, openNy.month, openNy.day)
        : { year: openNy.year, month: openNy.month, day: openNy.day };
    redZoneAt = nyWallTimeToUtc(targetDay.year, targetDay.month, targetDay.day, 15, 0);
  } else if (expirationDate && /^\d{4}-\d{2}-\d{2}$/.test(expirationDate)) {
    const [ey, em, ed] = expirationDate.split("-").map(Number);
    const daysBefore = dteAtOpen > 5 ? 5 : 2;
    const rawTarget = addCalendarDays(ey, em, ed, -daysBefore);
    const bizTarget = prevOrSameBusinessDayNy(rawTarget.year, rawTarget.month, rawTarget.day);
    redZoneAt = nyWallTimeToUtc(bizTarget.year, bizTarget.month, bizTarget.day, 9, 35);
    if (redZoneAt.getTime() <= openedAt.getTime()) {
      const nextDay = nextBusinessDayNy(openNy.year, openNy.month, openNy.day);
      redZoneAt = nyWallTimeToUtc(nextDay.year, nextDay.month, nextDay.day, 9, 35);
    }
  } else {
    const daysUntilRedZone = Math.max(1, dteAtOpen - 5);
    const rawTarget = addCalendarDays(openNy.year, openNy.month, openNy.day, daysUntilRedZone);
    const bizTarget = prevOrSameBusinessDayNy(rawTarget.year, rawTarget.month, rawTarget.day);
    redZoneAt = nyWallTimeToUtc(bizTarget.year, bizTarget.month, bizTarget.day, 9, 35);
  }

  return [
    {
      alertType: "ANTI_THETA_30PCT",
      scheduledFor: antiThetaAt.toISOString(),
      title: `⏱ Límite Anti-Theta (30%) · ${symbol} ${strikeLabel}`,
      body: `30% del tiempo consumido: si ${symbol} sigue lateral, sal ya. Stop fijo en ${stopLabel}. PROHIBIDO promediar a la baja, bajar el stop o volver un Intradía en Swing.`,
      actionUrl,
      metadata: {
        horizon,
        antiThetaMarketMinutes,
        partialTargetPrice45,
        invalidationUnderlyingPrice: invalidationUnderlyingPrice ?? null,
      },
    },
    {
      alertType: "PARTIAL_TAKE_PROFIT",
      scheduledFor: partialAt.toISOString(),
      title: `🎯 Toma Parcial +45% ($${partialTargetPrice45.toFixed(2)}) · ${symbol} ${strikeLabel}`,
      body: `Deja puesta en TWS orden Límite de venta del 50% en $${partialTargetPrice45.toFixed(2)} (+45%, rango $${partialTargetPrice40.toFixed(2)}–$${partialTargetPrice50.toFixed(2)}) y sube stop a entrada. Stop activo: ${stopLabel}. PROHIBIDO promediar a la baja.`,
      actionUrl,
      metadata: {
        partialTargetPrice40,
        partialTargetPrice45,
        partialTargetPrice50,
        invalidationUnderlyingPrice: invalidationUnderlyingPrice ?? null,
      },
    },
    {
      alertType: "GAMMA_THETA_RED_ZONE",
      scheduledFor: redZoneAt.toISOString(),
      title: `🔴 Zona Roja Gamma/Theta · ${symbol} ${strikeLabel}`,
      body:
        dteAtOpen <= 2
          ? `<= 2 DTE cerca del cierre (stop ${stopLabel}). Cierra o rola hoy — PROHIBIDO convertir un Intradía perdedor en Swing.`
          : `Entrando a < 5 DTE (stop ${stopLabel}). Cierra o rola hoy — PROHIBIDO promediar a la baja ni mover la invalidación.`,
      actionUrl,
      metadata: {
        dteAtOpen,
        expirationDate,
        invalidationUnderlyingPrice: invalidationUnderlyingPrice ?? null,
      },
    },
  ];
}

/**
 * Schedules the 16:05 America/New_York EOD audit alert for a DISCARDED setup.
 */
export function buildDiscardedAuditAlert(params: {
  tradeId: string;
  symbol: string;
  strikeLabel: string;
  discardedAt: Date;
}): ScheduledAlertDraft {
  const c = getNyClock(params.discardedAt);
  const isAfterAudit = c.minutesOfDay >= 16 * 60 + 5;
  const targetDay =
    c.weekday === 0 || c.weekday === 6 || isAfterAudit
      ? nextBusinessDayNy(c.year, c.month, c.day)
      : { year: c.year, month: c.month, day: c.day };

  const scheduled = nyWallTimeToUtc(targetDay.year, targetDay.month, targetDay.day, 16, 5);

  return {
    alertType: "DISCARDED_EOD_AUDIT",
    scheduledFor: scheduled.toISOString(),
    title: `📊 Auditoría 16:05 ET · ${params.symbol} ${params.strikeLabel}`,
    body: "Revisa cómo cerró el contrato descartado por filtro y registra cuánto dinero salvó tu disciplina.",
    actionUrl: `/trading?audit=${params.tradeId}`,
    metadata: { auditTimeEt: "16:05" },
  };
}

/**
 * Schedules a fill-verification reminder for a saved PLANNED IBKR ticket.
 * Defaults to +60 NY market minutes during regular hours, or next trading day 09:40 ET
 * if saved outside regular hours, unless `customScheduledFor` is provided.
 */
export function buildTicketFillCheckAlert(params: {
  tradeId: string;
  symbol: string;
  strikeLabel: string;
  limitPrice: number;
  savedAt: Date;
  customScheduledFor?: Date | null;
}): ScheduledAlertDraft {
  let scheduled: Date;
  if (params.customScheduledFor && params.customScheduledFor.getTime() > params.savedAt.getTime()) {
    scheduled = params.customScheduledFor;
  } else {
    const c = getNyClock(params.savedAt);
    const inRth =
      c.weekday >= 1 &&
      c.weekday <= 5 &&
      c.minutesOfDay >= MARKET_OPEN_MIN &&
      c.minutesOfDay < MARKET_CLOSE_MIN - 20;
    if (inRth) {
      scheduled = addNyMarketMinutes(params.savedAt, 60);
    } else if (c.weekday >= 1 && c.weekday <= 5 && c.minutesOfDay < MARKET_OPEN_MIN) {
      scheduled = nyWallTimeToUtc(c.year, c.month, c.day, 9, 40);
    } else {
      const nextDay = nextBusinessDayNy(c.year, c.month, c.day);
      scheduled = nyWallTimeToUtc(nextDay.year, nextDay.month, nextDay.day, 9, 40);
    }
  }

  return {
    alertType: "TICKET_FILL_CHECK",
    scheduledFor: scheduled.toISOString(),
    title: `🧾 Revisar Ticket · ${params.symbol} ${params.strikeLabel}`,
    body: `¿Se llenó tu orden Límite en $${params.limitPrice.toFixed(2)}? Si compraste, sube la captura de compra en Bosque para activar stop y alertas.`,
    actionUrl: `/trading?trade=${params.tradeId}`,
    metadata: {
      plannedLimitPrice: params.limitPrice,
    },
  };
}
