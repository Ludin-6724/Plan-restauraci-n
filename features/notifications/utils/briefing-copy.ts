export interface BriefingEventPreview {
  title: string;
  localTimeLabel: string | null;
  allDay: boolean;
}

export interface MorningBriefInput {
  pillarsDone: number;
  todayEvents: BriefingEventPreview[];
  weeklyDeliverable: string | null;
  pendingAlertsCount: number;
  urgentFinancePaymentsCount?: number;
  isInviteeOnly: boolean;
}

export interface NightClosureInput {
  pillarsDone: number;
  journalDoneToday: boolean;
  tomorrowFirstEvent: BriefingEventPreview | null;
}

export interface BriefingNotificationCopy {
  title: string;
  body: string;
  url: string;
  actionLabel: string;
}

function truncateText(value: string, maxLen: number): string {
  const clean = value.trim().replace(/\s+/g, " ");
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, Math.max(1, maxLen - 1)).trimEnd()}…`;
}

function formatEventSnippet(event: BriefingEventPreview, maxTitleLen: number): string {
  const title = truncateText(event.title, maxTitleLen);
  if (event.allDay || !event.localTimeLabel) return title;
  return `${event.localTimeLabel} ${title}`;
}

/**
 * Builds deterministic, zero-LLM Morning Brief Web Push copy from live user data.
 */
export function buildMorningBriefNotification(
  input: MorningBriefInput
): BriefingNotificationCopy {
  const remainingPillars = Math.max(0, 5 - Math.min(5, Math.max(0, input.pillarsDone)));
  const eventCount = input.todayEvents.length;

  let title: string;
  if (eventCount > 0) {
    title = `☀️ Arranque: ${eventCount} ${eventCount === 1 ? "evento" : "eventos"} · ${remainingPillars} ${remainingPillars === 1 ? "pilar" : "pilares"}`;
  } else if (input.pillarsDone > 0) {
    title = `☀️ Te faltan ${remainingPillars} ${remainingPillars === 1 ? "pilar" : "pilares"} hoy`;
  } else {
    title = "☀️ Tus 5 pilares te esperan";
  }

  const parts: string[] = [];
  if (eventCount > 0) {
    parts.push(`Próximo: ${formatEventSnippet(input.todayEvents[0]!, 34)}`);
  }
  const cleanGoal = input.weeklyDeliverable?.trim() ?? "";
  if (cleanGoal) {
    parts.push(`Meta: ${truncateText(cleanGoal, 38)}`);
  }
  if (input.pendingAlertsCount > 0) {
    parts.push(
      `${input.pendingAlertsCount} ${input.pendingAlertsCount === 1 ? "alerta IBKR" : "alertas IBKR"} hoy`
    );
  }
  if ((input.urgentFinancePaymentsCount ?? 0) > 0) {
    const c = input.urgentFinancePaymentsCount!;
    parts.push(`${c} ${c === 1 ? "pago financiero" : "pagos financieros"} próximo${c === 1 ? "" : "s"}`);
  }

  const body =
    parts.length > 0
      ? parts.join(" · ")
      : "Toma 25 min completos o 5–10 min en Modo mínimo. ¡Un día a la vez!";

  const url = input.isInviteeOnly
    ? "/acompanar"
    : eventCount > 0
      ? "/"
      : "/rutina";

  const actionLabel =
    !input.isInviteeOnly && eventCount > 0 ? "Ver mi día" : "Abrir rutina";

  return { title, body, url, actionLabel };
}

/**
 * Builds deterministic, zero-LLM Evening Closure Web Push copy from live user data.
 */
export function buildNightClosureNotification(
  input: NightClosureInput
): BriefingNotificationCopy {
  const pillarsDone = Math.min(5, Math.max(0, input.pillarsDone));
  const title = `🌙 Cierre del día (${pillarsDone}/5 pilares)`;

  const parts: string[] = [];
  if (!input.journalDoneToday) {
    parts.push("Aún falta tu diario de 3 líneas");
  } else {
    parts.push("Diario completado");
  }
  parts.push("prepara tu santuario (2 min)");

  if (input.tomorrowFirstEvent) {
    parts.push(`Mañana: ${formatEventSnippet(input.tomorrowFirstEvent, 30)}`);
  }

  return {
    title,
    body: parts.join(" · "),
    url: !input.journalDoneToday ? "/diario" : "/rutina?tab=entorno",
    actionLabel: !input.journalDoneToday ? "Escribir diario" : "Abrir santuario",
  };
}
