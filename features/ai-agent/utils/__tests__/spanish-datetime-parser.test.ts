import { describe, expect, it } from "vitest";
import {
  buildLocalCalendarReferenceLine,
  extractSpanishDateTimeFallback,
  localDateTimeToUtcIso,
  parseDirectTimeReply,
} from "../spanish-datetime-parser";

describe("spanish-datetime-parser", () => {
  // Saturday 2026-12-19, 22:20 local time in UTC-6 (offset = 360 min)
  const TODAY = "2026-12-19";
  const NOW_ISO = "2026-12-20T04:20:00.000Z";
  const TZ_UTC_MINUS_6 = 360;

  it("builds a 14-day local weekday lookup table with explicit mañana/pasado_mañana", () => {
    const ref = buildLocalCalendarReferenceLine({
      todayIso: TODAY,
      nowIso: NOW_ISO,
      clientTimezoneOffsetMin: TZ_UTC_MINUS_6,
    });
    expect(ref).toContain("hoy=2026-12-19 (sábado) 22:20");
    expect(ref).toContain("mañana=2026-12-20 (domingo)");
    expect(ref).toContain("pasado_mañana=2026-12-21 (lunes)");
    expect(ref).toContain("dom 20=2026-12-20");
    expect(ref).toContain("lun 21=2026-12-21");
    expect(ref).toContain("mar 22=2026-12-22");
  });

  it("parses 'agéndame mañana ir a ipal a las 3 p.m' after UTC midnight as local tomorrow (domingo 27)", () => {
    // Saturday 2026-12-26 at 21:58 UTC-6 -> already Sunday 2026-12-27T03:58:00Z in UTC
    const res = extractSpanishDateTimeFallback({
      rawText: "agéndame mañana ir a ipal a las 3 p.m",
      todayIso: "2026-12-26",
      nowIso: "2026-12-27T03:58:22.000Z",
      clientTimezoneOffsetMin: TZ_UTC_MINUS_6,
    });
    expect(res.localDate).toBe("2026-12-27");
    expect(res.localTime).toBe("15:00");
    expect(res.dateSource).toBe("explicit");
    expect(res.timeSource).toBe("explicit");
  });

  it("converts local wall-clock date+time to exact UTC ISO including midnight rollover", () => {
    // 14:00 UTC-6 -> 20:00Z same day
    expect(localDateTimeToUtcIso("2026-12-20", "14:00", TZ_UTC_MINUS_6)).toBe(
      "2026-12-20T20:00:00.000Z"
    );
    // 22:00 UTC-6 -> 04:00Z next day
    expect(localDateTimeToUtcIso("2026-12-20", "22:00", TZ_UTC_MINUS_6)).toBe(
      "2026-12-21T04:00:00.000Z"
    );
  });

  it("parses 'recuérdame este domingo a las 2 pm pagar la luz' cleanly", () => {
    const res = extractSpanishDateTimeFallback({
      rawText: "Recuérdame este domingo a las 2 pm pagar la luz",
      todayIso: TODAY,
      nowIso: NOW_ISO,
      clientTimezoneOffsetMin: TZ_UTC_MINUS_6,
    });
    expect(res.localDate).toBe("2026-12-20");
    expect(res.localTime).toBe("14:00");
    expect(res.allDayHint).toBe(false);
    expect(res.isReminderIntent).toBe(true);
    expect(res.hasTradingSignal).toBe(false);
  });

  it("preserves explicit calendar date when only time is missing ('lunes 22 de diciembre de este año')", () => {
    const res = extractSpanishDateTimeFallback({
      rawText: "agenda un evento llamado reunión con Danilo lunes 22 de diciembre de este año",
      todayIso: TODAY,
      nowIso: NOW_ISO,
      clientTimezoneOffsetMin: TZ_UTC_MINUS_6,
    });
    expect(res.localDate).toBe("2026-12-22");
    expect(res.localTime).toBeNull();
    expect(res.allDayHint).toBe(false);
  });

  it("auto-marks milestone without hour as all-day ('pago de impuestos el 30 de diciembre')", () => {
    const res = extractSpanishDateTimeFallback({
      rawText: "agrega pago de impuestos el 30 de diciembre",
      todayIso: TODAY,
      nowIso: NOW_ISO,
      clientTimezoneOffsetMin: TZ_UTC_MINUS_6,
    });
    expect(res.localDate).toBe("2026-12-30");
    expect(res.localTime).toBeNull();
    expect(res.allDayHint).toBe(true);
  });

  it("distinguishes 'el lunes a las 9 de la mañana' from 'mañana a las 9 de la mañana'", () => {
    const mondayMorning = extractSpanishDateTimeFallback({
      rawText: "reunión el lunes a las 9 de la mañana",
      todayIso: TODAY,
      nowIso: NOW_ISO,
      clientTimezoneOffsetMin: TZ_UTC_MINUS_6,
    });
    expect(mondayMorning.localDate).toBe("2026-12-21");
    expect(mondayMorning.localTime).toBe("09:00");

    const tomorrowMorning = extractSpanishDateTimeFallback({
      rawText: "reunión mañana a las 9 de la mañana",
      todayIso: TODAY,
      nowIso: NOW_ISO,
      clientTimezoneOffsetMin: TZ_UTC_MINUS_6,
    });
    expect(tomorrowMorning.localDate).toBe("2026-12-20");
    expect(tomorrowMorning.localTime).toBe("09:00");
  });

  it("handles relative offsets ('en 2 horas') and next-year rollover ('el 5 de enero a las 10 am')", () => {
    const inTwoHours = extractSpanishDateTimeFallback({
      rawText: "recuérdame en 2 horas revisar el correo",
      todayIso: TODAY,
      nowIso: NOW_ISO,
      clientTimezoneOffsetMin: TZ_UTC_MINUS_6,
    });
    expect(inTwoHours.localDate).toBe("2026-12-20");
    expect(inTwoHours.localTime).toBe("00:20");

    const nextJan = extractSpanishDateTimeFallback({
      rawText: "cita dentista el 5 de enero a las 10 am",
      todayIso: TODAY,
      nowIso: NOW_ISO,
      clientTimezoneOffsetMin: TZ_UTC_MINUS_6,
    });
    expect(nextJan.localDate).toBe("2027-01-05");
    expect(nextJan.localTime).toBe("10:00");
  });

  it("handles spoken Spanish relative idioms ('en media hora', 'en una hora', 'en hora y media', 'en un cuarto de hora')", () => {
    // NOW_ISO = 2026-12-20T04:20:00Z -> local 2026-12-19 22:20 (UTC-6)
    const halfHour = extractSpanishDateTimeFallback({
      rawText: "recuérdame en media hora llamar a Henry",
      todayIso: TODAY,
      nowIso: NOW_ISO,
      clientTimezoneOffsetMin: TZ_UTC_MINUS_6,
    });
    expect(halfHour.localDate).toBe("2026-12-19");
    expect(halfHour.localTime).toBe("22:50");
    expect(halfHour.isReminderIntent).toBe(true);

    const quarterHour = extractSpanishDateTimeFallback({
      rawText: "avísame dentro de un cuarto de hora sacar la ropa",
      todayIso: TODAY,
      nowIso: NOW_ISO,
      clientTimezoneOffsetMin: TZ_UTC_MINUS_6,
    });
    expect(quarterHour.localDate).toBe("2026-12-19");
    expect(quarterHour.localTime).toBe("22:35");

    const oneHour = extractSpanishDateTimeFallback({
      rawText: "recuérdame en una hora tomar agua",
      todayIso: TODAY,
      nowIso: NOW_ISO,
      clientTimezoneOffsetMin: TZ_UTC_MINUS_6,
    });
    expect(oneHour.localDate).toBe("2026-12-19");
    expect(oneHour.localTime).toBe("23:20");

    const hourAndHalf = extractSpanishDateTimeFallback({
      rawText: "recuérdame en una hora y media cerrar sesión",
      todayIso: TODAY,
      nowIso: NOW_ISO,
      clientTimezoneOffsetMin: TZ_UTC_MINUS_6,
    });
    expect(hourAndHalf.localDate).toBe("2026-12-19");
    expect(hourAndHalf.localTime).toBe("23:50");
  });

  it("parses direct short time replies for <5ms local fast-path", () => {
    expect(parseDirectTimeReply("a las 3pm")?.localTime).toBe("15:00");
    expect(parseDirectTimeReply("14:30")?.localTime).toBe("14:30");
    expect(parseDirectTimeReply("mediodía")?.localTime).toBe("12:00");
    expect(parseDirectTimeReply("todo el día")?.allDay).toBe(true);
    expect(parseDirectTimeReply("cambia al jueves a las 4pm")).toBeNull();
  });
});
