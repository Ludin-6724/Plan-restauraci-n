import "server-only";
import { sendEmail, isSmtpConfigured } from "@/lib/email/mailer";
import { renderColibriTransactionalEmail } from "@/lib/email/saas-email-template";
import { isWebPushConfigured, sendPushToUser } from "@/lib/push/web-push";
import { formatMoney } from "@/features/finance/types";
import { resolveFinanceOrigin } from "@/lib/pwa/app-surface";

async function sendOwnerMaintenanceEmail(params: {
  to: string | null | undefined;
  subject: string;
  headline: string;
  bodyLines: string[];
  ctaLabel?: string;
  ctaPath?: string;
}): Promise<void> {
  const to = (params.to ?? "").trim();
  if (!to || !to.includes("@") || !isSmtpConfigured()) return;

  const baseUrl = resolveFinanceOrigin();
  const fullUrl = params.ctaPath
    ? `${baseUrl}${params.ctaPath.startsWith("/") ? params.ctaPath : `/${params.ctaPath}`}`
    : baseUrl;

  const { html, text } = renderColibriTransactionalEmail({
    headline: params.headline,
    bodyLines: params.bodyLines,
    ctaLabel: params.ctaLabel,
    ctaUrl: fullUrl,
  });

  try {
    await sendEmail({
      to,
      subject: params.subject,
      text,
      html,
    });
  } catch (err) {
    console.warn(
      "[maintenance-notifications] email skipped:",
      err instanceof Error ? err.message : "unknown"
    );
  }
}

export async function notifyOwnerMaintenancePayment(params: {
  ownerId: string | null;
  ownerEmail: string | null;
  clientName: string;
  projectName: string;
  amount: number;
  currency: string;
  nextDueDate: string;
  eventId: string;
  underpaidWarning?: boolean;
}): Promise<void> {
  const money = formatMoney(params.amount, params.currency);
  const title = params.underpaidWarning
    ? `Pago de mantenimiento menor al contrato: ${params.clientName}`
    : `Pago de mantenimiento recibido: ${money}`;
  const body = `${params.clientName} · ${params.projectName} pagó ${money} con tarjeta. Próximo cobro programado: ${params.nextDueDate}.`;

  await Promise.all([
    params.ownerId && isWebPushConfigured()
      ? sendPushToUser(params.ownerId, {
          title,
          body,
          url: "/suscriptores",
          tag: `maint-paid-${params.eventId}`,
          urgency: params.underpaidWarning ? "high" : "normal",
          actionLabel: "Ver mantenimientos",
        }).catch(() => undefined)
      : Promise.resolve(),
    sendOwnerMaintenanceEmail({
      to: params.ownerEmail,
      subject: `${title} · ${params.projectName}`,
      headline: title,
      bodyLines: [
        `Cliente: ${params.clientName}`,
        `Proyecto: ${params.projectName}`,
        `Monto acreditado en Cuenta Recurrente: ${money}`,
        `Próxima cuenta por cobrar generada para: ${params.nextDueDate}`,
        ...(params.underpaidWarning
          ? [
              "Aviso: el monto recibido fue menor al configurado en el contrato. Revisa el detalle del evento en tu panel.",
            ]
          : []),
      ],
      ctaLabel: "Abrir panel de Mantenimientos",
      ctaPath: "/suscriptores",
    }),
  ]);
}

export async function notifyOwnerMaintenanceFailed(params: {
  ownerId: string | null;
  ownerEmail: string | null;
  clientName: string;
  projectName: string;
  amount: number;
  currency: string;
  consecutiveFailures: number;
  eventId: string;
}): Promise<void> {
  const money = formatMoney(params.amount, params.currency);
  const title = `Cobro de mantenimiento fallido: ${params.clientName}`;
  const body = `No se pudo cobrar ${money} (${params.projectName}). Fallos consecutivos: ${params.consecutiveFailures}.`;

  await Promise.all([
    params.ownerId && isWebPushConfigured()
      ? sendPushToUser(params.ownerId, {
          title,
          body,
          url: "/suscriptores",
          tag: `maint-failed-${params.eventId}`,
          urgency: "high",
          actionLabel: "Revisar atraso",
        }).catch(() => undefined)
      : Promise.resolve(),
    sendOwnerMaintenanceEmail({
      to: params.ownerEmail,
      subject: `${title} · ${params.projectName}`,
      headline: title,
      bodyLines: [
        `Cliente: ${params.clientName}`,
        `Proyecto: ${params.projectName}`,
        `Monto esperado: ${money}`,
        `Intentos fallidos consecutivos: ${params.consecutiveFailures}`,
        "El contrato pasó a estado Atrasado y la cuenta por cobrar sigue abierta.",
      ],
      ctaLabel: "Ver contrato",
      ctaPath: "/suscriptores",
    }),
  ]);
}

export async function notifyOwnerMaintenanceCancelled(params: {
  ownerId: string | null;
  ownerEmail: string | null;
  clientName: string;
  projectName: string;
  eventId: string;
}): Promise<void> {
  const title = `Mantenimiento cancelado: ${params.clientName}`;
  const body = `La suscripción de mantenimiento de ${params.projectName} fue cancelada en Recurrente.`;

  await Promise.all([
    params.ownerId && isWebPushConfigured()
      ? sendPushToUser(params.ownerId, {
          title,
          body,
          url: "/suscriptores",
          tag: `maint-cancel-${params.eventId}`,
          urgency: "normal",
          actionLabel: "Ver mantenimientos",
        }).catch(() => undefined)
      : Promise.resolve(),
    sendOwnerMaintenanceEmail({
      to: params.ownerEmail,
      subject: `${title} · ${params.projectName}`,
      headline: title,
      bodyLines: [
        `Cliente: ${params.clientName}`,
        `Proyecto: ${params.projectName}`,
        "La suscripción se marcó como cancelada. La cuenta por cobrar abierta se conservó para que decidas si mantenerla o cancelarla.",
      ],
      ctaLabel: "Abrir panel de Mantenimientos",
      ctaPath: "/suscriptores",
    }),
  ]);
}
