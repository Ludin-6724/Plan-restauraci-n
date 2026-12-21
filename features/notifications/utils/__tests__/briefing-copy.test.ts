import { describe, expect, it } from "vitest";
import {
  buildMorningBriefNotification,
  buildNightClosureNotification,
} from "../briefing-copy";

describe("briefing-copy", () => {
  it("builds dynamic Morning Brief with events, weekly goal, and IBKR alerts", () => {
    const copy = buildMorningBriefNotification({
      pillarsDone: 2,
      todayEvents: [
        { title: "Reunión con equipo", localTimeLabel: "09:30", allDay: false },
        { title: "Dentista", localTimeLabel: "16:00", allDay: false },
      ],
      weeklyDeliverable: "Lanzar versión v2 del portal",
      pendingAlertsCount: 1,
      isInviteeOnly: false,
    });

    expect(copy.title).toBe("☀️ Arranque: 2 eventos · 3 pilares");
    expect(copy.body).toContain("Próximo: 09:30 Reunión con equipo");
    expect(copy.body).toContain("Meta: Lanzar versión v2 del portal");
    expect(copy.body).toContain("1 alerta IBKR hoy");
    expect(copy.url).toBe("/");
    expect(copy.actionLabel).toBe("Ver mi día");
  });

  it("falls back cleanly on Morning Brief when user has no events or goal yet", () => {
    const copy = buildMorningBriefNotification({
      pillarsDone: 0,
      todayEvents: [],
      weeklyDeliverable: null,
      pendingAlertsCount: 0,
      isInviteeOnly: false,
    });

    expect(copy.title).toBe("☀️ Tus 5 pilares te esperan");
    expect(copy.body).toContain("Modo mínimo");
    expect(copy.url).toBe("/rutina");
  });

  it("routes invitee-only Morning Brief to /acompanar", () => {
    const copy = buildMorningBriefNotification({
      pillarsDone: 1,
      todayEvents: [{ title: "Llamada", localTimeLabel: "10:00", allDay: false }],
      weeklyDeliverable: null,
      pendingAlertsCount: 0,
      isInviteeOnly: true,
    });
    expect(copy.url).toBe("/acompanar");
    expect(copy.actionLabel).toBe("Abrir rutina");
  });

  it("builds Evening Closure routing to /diario when pending and /rutina?tab=entorno when done", () => {
    const pendingJournal = buildNightClosureNotification({
      pillarsDone: 4,
      journalDoneToday: false,
      tomorrowFirstEvent: { title: "Revisión trimestral", localTimeLabel: "08:30", allDay: false },
    });
    expect(pendingJournal.title).toBe("🌙 Cierre del día (4/5 pilares)");
    expect(pendingJournal.body).toContain("Aún falta tu diario de 3 líneas");
    expect(pendingJournal.body).toContain("Mañana: 08:30 Revisión trimestral");
    expect(pendingJournal.url).toBe("/diario");

    const doneJournal = buildNightClosureNotification({
      pillarsDone: 5,
      journalDoneToday: true,
      tomorrowFirstEvent: null,
    });
    expect(doneJournal.title).toBe("🌙 Cierre del día (5/5 pilares)");
    expect(doneJournal.body).toContain("Diario completado");
    expect(doneJournal.url).toBe("/rutina?tab=entorno");
  });
});
