import "server-only";
import { sendEmail, isSmtpConfigured } from "@/lib/email/mailer";
import { renderColibriTransactionalEmail } from "@/lib/email/saas-email-template";
import { isWebPushConfigured, sendPushToUser } from "@/lib/push/web-push";
import { formatMoney } from "@/features/finance/types";
import { resolveFinanceOrigin } from "@/lib/pwa/app-surface";
import {
  SAAS_CANCEL_REASON_LABELS,
  type SaasCancelEventKind,
  type SaasCancelReasonCode,
  type SaasWouldReturn,
} from "../types";

function getAppBaseUrl(): string {
  return resolveFinanceOrigin();
}

async function sendEmailSafe(params: {
  to: string | null | undefined;
  subject: string;
  headline: string;
  bodyLines: string[];
  ctaLabel?: string;
  ctaPath?: string;
  ctaUrl?: string;
}): Promise<void> {
  const to = (params.to ?? "").trim();
  if (!to || !to.includes("@") || !isSmtpConfigured()) return;

  const baseUrl = getAppBaseUrl();
  const fullUrl = params.ctaUrl
    ? params.ctaUrl
    : params.ctaPath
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
      "[saas-notifications] email skipped:",
      err instanceof Error ? err.message : "unknown"
    );
  }
}

export async function notifyOwnerNewSignup(params: {
  ownerId: string | null;
  ownerEmail: string | null;
  customerId: string;
  customerName: string;
  customerEmail: string;
  priceGtq: number;
  expectedDate: string;
}): Promise<void> {
  const title = "Nuevo registro en Colibrí Finanzas";
  const body = `${params.customerName} (${params.customerEmail || "sin correo"}) inició prueba 14d · Por cobrar ${formatMoney(params.priceGtq, "GTQ")} el ${params.expectedDate}.`;

  await Promise.all([
    params.ownerId && isWebPushConfigured()
      ? sendPushToUser(params.ownerId, {
          title,
          body,
          url: "/suscriptores",
          tag: `saas-signup-${params.customerId}`,
          urgency: "normal",
          actionLabel: "Ver clientes",
        }).catch(() => undefined)
      : Promise.resolve(),
    sendEmailSafe({
      to: params.ownerEmail,
      subject: `[Colibrí] Nuevo registro: ${params.customerName}`,
      headline: title,
      bodyLines: [
        `Cliente: ${params.customerName} (${params.customerEmail || "sin correo"})`,
        `Plan asignado: Prueba gratuita de 14 días (vence ${params.expectedDate}).`,
        `Precio fundador configurado: ${formatMoney(params.priceGtq, "GTQ")}/mes.`,
      ],
      ctaLabel: "Abrir Panel de Suscriptores",
      ctaPath: "/suscriptores",
    }),
  ]);
}

export async function notifyOwnerNewProof(params: {
  ownerId: string | null;
  ownerEmail: string | null;
  proofId: string;
  customerName: string;
  customerEmail: string;
  bankName: string;
  amountGtq: number;
  referenceNumber: string;
  amountMismatch: boolean;
}): Promise<void> {
  const mismatchNote = params.amountMismatch
    ? " · ATENCIÓN: monto menor al precio del plan."
    : "";
  const title = "Boleta SaaS por confirmar";
  const body = `${params.customerName} envió comprobante ${params.bankName} por ${formatMoney(params.amountGtq, "GTQ")} (Boleta #${params.referenceNumber})${mismatchNote}`;

  await Promise.all([
    params.ownerId && isWebPushConfigured()
      ? sendPushToUser(params.ownerId, {
          title,
          body,
          url: "/suscriptores",
          tag: `saas-proof-${params.proofId}`,
          urgency: "high",
          actionLabel: "Revisar boleta",
        }).catch(() => undefined)
      : Promise.resolve(),
    sendEmailSafe({
      to: params.ownerEmail,
      subject: `[Colibrí] Boleta pendiente: ${params.customerName} (${formatMoney(params.amountGtq, "GTQ")})`,
      headline: title,
      bodyLines: [
        `Cliente: ${params.customerName} (${params.customerEmail || "sin correo"})`,
        `Banco: ${params.bankName} · Boleta #${params.referenceNumber}`,
        `Monto leído: ${formatMoney(params.amountGtq, "GTQ")}${mismatchNote}`,
        "El cliente tiene un pase provisional de 48 horas. Abre tu panel para ver la foto del comprobante y confirmar el pago en 1 clic.",
      ],
      ctaLabel: "Ver foto y confirmar pago",
      ctaPath: "/suscriptores",
    }),
  ]);
}

export async function notifyOwnerCardPayment(params: {
  ownerId: string | null;
  ownerEmail: string | null;
  customerName: string;
  customerEmail: string;
  amountGtq: number;
  nextDueYmd: string;
  eventId: string;
}): Promise<void> {
  const title = "Cobro automático con tarjeta confirmado";
  const body = `${params.customerName} pagó ${formatMoney(params.amountGtq, "GTQ")} con tarjeta (Recurrente). Vigente hasta ${params.nextDueYmd}.`;

  await Promise.all([
    params.ownerId && isWebPushConfigured()
      ? sendPushToUser(params.ownerId, {
          title,
          body,
          url: "/suscriptores",
          tag: `saas-card-paid-${params.eventId}`,
          urgency: "normal",
          actionLabel: "Ver clientes",
        }).catch(() => undefined)
      : Promise.resolve(),
    sendEmailSafe({
      to: params.ownerEmail,
      subject: `[Colibrí] Cobro tarjeta automático: ${params.customerName} (${formatMoney(params.amountGtq, "GTQ")})`,
      headline: title,
      bodyLines: [
        `Cliente: ${params.customerName} (${params.customerEmail || "sin correo"})`,
        `Monto acreditado: ${formatMoney(params.amountGtq, "GTQ")} vía tarjeta automática (Recurrente).`,
        `Suscripción activa automáticamente hasta ${params.nextDueYmd} e ingreso registrado en tus finanzas.`,
      ],
      ctaLabel: "Abrir Panel de Suscriptores",
      ctaPath: "/suscriptores",
    }),
  ]);
}

export async function notifyCustomerPaymentApproved(params: {
  userId: string;
  customerEmail: string;
  customerName: string;
  nextDueYmd: string;
  methodLabel: string;
  tagKey: string;
  amountGtq?: number;
  receiptNumber?: string;
  taxInvoiceUrl?: string | null;
}): Promise<void> {
  const title = "Pago confirmado · Colibrí Finanzas";
  const body = `Tu plan está activo hasta el ${params.nextDueYmd} (${params.methodLabel}) con cuota completa de Colibrí IA.`;
  const emailLines = [
    `Método: ${params.methodLabel}.`,
    ...(params.amountGtq && params.amountGtq > 0
      ? [`Monto registrado: ${formatMoney(params.amountGtq, "GTQ")}.`]
      : []),
    ...(params.receiptNumber ? [`Comprobante: #${params.receiptNumber}.`] : []),
    `Tu Plan Fundador de Colibrí Finanzas está activo hasta el ${params.nextDueYmd}, incluyendo registro por voz, escaneo OCR bancario y Coach IA.`,
    ...(params.taxInvoiceUrl
      ? [`Tu factura electrónica FEL está disponible aquí: ${params.taxInvoiceUrl}`]
      : ["Puedes consultar y descargar tu comprobante en cualquier momento desde «Mi Plan → Facturación y comprobantes»."]),
  ];

  await Promise.all([
    isWebPushConfigured()
      ? sendPushToUser(params.userId, {
          title,
          body,
          url: "/finanzas",
          tag: `saas-approved-${params.tagKey}`,
          urgency: "normal",
          actionLabel: "Abrir Finanzas",
        }).catch(() => undefined)
      : Promise.resolve(),
    sendEmailSafe({
      to: params.customerEmail,
      subject: "Pago confirmado · Comprobante de tu Plan Fundador",
      headline: `Hola ${params.customerName || ""}, tu pago fue confirmado`,
      bodyLines: emailLines,
      ctaLabel: "Abrir Colibrí Finanzas",
      ctaPath: "/finanzas",
    }),
  ]);
}

export async function notifyCustomerPaymentRejected(params: {
  userId: string;
  customerEmail: string;
  customerName: string;
  referenceNumber: string;
  reason: string;
  proofId: string;
}): Promise<void> {
  const title = "Revisa tu comprobante de pago";
  const body =
    params.reason ||
    `No pudimos confirmar la boleta #${params.referenceNumber}. Sube una captura más clara o verifica el depósito.`;

  await Promise.all([
    isWebPushConfigured()
      ? sendPushToUser(params.userId, {
          title,
          body,
          url: "/finanzas",
          tag: `saas-proof-reject-${params.proofId}`,
          urgency: "normal",
          actionLabel: "Ver estado",
        }).catch(() => undefined)
      : Promise.resolve(),
    sendEmailSafe({
      to: params.customerEmail,
      subject: "Acción requerida · No pudimos confirmar tu comprobante",
      headline: `Hola ${params.customerName || ""}, revisa tu comprobante`,
      bodyLines: [
        `Comprobante: Boleta #${params.referenceNumber}.`,
        body,
        "Tus registros manuales siguen intactos y disponibles. Puedes subir una nueva captura desde «Mi Plan».",
      ],
      ctaLabel: "Subir comprobante nuevamente",
      ctaPath: "/finanzas",
    }),
  ]);
}

export async function notifyCustomerCardPaymentFailed(params: {
  userId: string;
  customerEmail: string;
  customerName: string;
  amountGtq: number;
  eventId: string;
}): Promise<void> {
  const title = "No se pudo procesar tu renovación con tarjeta";
  const body = `El cobro automático de ${formatMoney(params.amountGtq, "GTQ")} fue rechazado. Actualiza tu tarjeta o paga por transferencia para no interrumpir Colibrí IA.`;

  await Promise.all([
    isWebPushConfigured()
      ? sendPushToUser(params.userId, {
          title,
          body,
          url: "/finanzas",
          tag: `saas-card-failed-${params.eventId}`,
          urgency: "high",
          actionLabel: "Actualizar pago",
        }).catch(() => undefined)
      : Promise.resolve(),
    sendEmailSafe({
      to: params.customerEmail,
      subject: "Aviso de pago · No pudimos renovar tu tarjeta en Colibrí",
      headline: title,
      bodyLines: [
        `Intentamos renovar tu Plan Fundador por ${formatMoney(params.amountGtq, "GTQ")}, pero el banco rechazó el cargo.`,
        "Recurrente reintentará automáticamente, o puedes ingresar a «Mi Plan» para pagar con otra tarjeta o por transferencia local (0% comisión).",
      ],
      ctaLabel: "Ir a Mi Plan",
      ctaPath: "/finanzas",
    }),
  ]);
}

export async function notifyCustomerRenewalReminder(params: {
  userId: string;
  customerEmail: string;
  customerName: string;
  effectiveTier: "trial" | "paid";
  daysRemaining: number;
  accessUntilYmd: string;
  priceGtq: number;
  tagKey: string;
}): Promise<void> {
  const isTrial = params.effectiveTier === "trial";
  const title =
    params.daysRemaining <= 0
      ? isTrial
        ? "Hoy termina tu prueba gratis de Colibrí"
        : "Hoy vence tu mensualidad de Colibrí"
      : isTrial
        ? `Tu prueba gratis vence en ${params.daysRemaining} días`
        : `Tu Plan Fundador vence en ${params.daysRemaining} días`;

  const body = isTrial
    ? `Activa Plan Fundador (${formatMoney(params.priceGtq, "GTQ")}/mes) por transferencia local o tarjeta automática para seguir usando voz y OCR bancario.`
    : `Renueva antes del ${params.accessUntilYmd} (${formatMoney(params.priceGtq, "GTQ")}/mes) por transferencia o tarjeta automática para no perder voz y OCR.`;

  await Promise.all([
    isWebPushConfigured()
      ? sendPushToUser(params.userId, {
          title,
          body,
          url: "/finanzas",
          tag: `saas-renewal-${params.tagKey}`,
          urgency: params.daysRemaining <= 0 ? "high" : "normal",
          actionLabel: "Abrir Mi Plan",
        }).catch(() => undefined)
      : Promise.resolve(),
    sendEmailSafe({
      to: params.customerEmail,
      subject: `[Colibrí] ${title}`,
      headline: title,
      bodyLines: [
        `Hola ${params.customerName || ""},`,
        body,
        "Recuerda que tus datos y el registro manual siempre siguen siendo tuyos.",
      ],
      ctaLabel: "Activar o renovar ahora",
      ctaPath: "/finanzas",
    }),
  ]);
}

export async function notifyOwnerUnclaimedCardPayment(params: {
  ownerId: string | null;
  ownerEmail: string | null;
  customerEmail: string;
  amountGtq: number;
  eventId: string;
}): Promise<void> {
  const title = "Pago tarjeta sin cuenta vinculada aún";
  const body = `Recurrente reportó ${formatMoney(params.amountGtq, "GTQ")} de ${params.customerEmail || "correo no especificado"} (link directo). Se activará automáticamente cuando entre con ese correo.`;

  await Promise.all([
    params.ownerId && isWebPushConfigured()
      ? sendPushToUser(params.ownerId, {
          title,
          body,
          url: "/suscriptores",
          tag: `saas-unclaimed-${params.eventId}`,
          urgency: "high",
          actionLabel: "Vincular pago",
        }).catch(() => undefined)
      : Promise.resolve(),
    sendEmailSafe({
      to: params.ownerEmail,
      subject: `[Colibrí] Pago tarjeta por vincular (${params.customerEmail || "sin correo"})`,
      headline: title,
      bodyLines: [
        body,
        `Evento Recurrente: ${params.eventId}.`,
        "Si el cliente usa otro correo dentro de Colibrí, puedes asignarle el pago y activarle sus 30 días en 1 clic desde tu Panel de Suscriptores.",
      ],
      ctaLabel: "Abrir Panel de Suscriptores",
      ctaPath: "/suscriptores",
    }),
  ]);
}

export async function notifyCustomerAutoRenewUpcoming(params: {
  userId: string;
  customerEmail: string;
  customerName: string;
  renewDateYmd: string;
  priceGtq: number;
  tagKey: string;
}): Promise<void> {
  const title = `Tu Plan Fundador se renueva en 3 días (${params.renewDateYmd})`;
  const body = `Se realizará el cobro automático de ${formatMoney(params.priceGtq, "GTQ")} a tu tarjeta registrada. Puedes actualizar tu tarjeta o cancelar cuando quieras desde Mi Plan.`;

  await Promise.all([
    isWebPushConfigured()
      ? sendPushToUser(params.userId, {
          title,
          body,
          url: "/finanzas",
          tag: `saas-autorenew-${params.tagKey}`,
          urgency: "normal",
          actionLabel: "Ver Mi Plan",
        }).catch(() => undefined)
      : Promise.resolve(),
    sendEmailSafe({
      to: params.customerEmail,
      subject: `[Colibrí] Aviso previo: renovación automática el ${params.renewDateYmd}`,
      headline: title,
      bodyLines: [
        `Hola ${params.customerName || ""},`,
        body,
      ],
      ctaLabel: "Gestionar mi plan",
      ctaPath: "/finanzas",
    }),
  ]);
}

export async function notifyCustomerAutoRenewCancelled(params: {
  userId: string;
  customerEmail: string;
  customerName: string;
  accessUntilYmd: string | null;
}): Promise<void> {
  const untilText = params.accessUntilYmd
    ? `Conservas acceso completo hasta el ${params.accessUntilYmd}.`
    : "No se realizarán nuevos cobros automáticos.";
  const title = "Renovación automática cancelada";

  await Promise.all([
    isWebPushConfigured()
      ? sendPushToUser(params.userId, {
          title,
          body: `${untilText} Tus datos y el registro manual siguen siempre disponibles.`,
          url: "/finanzas",
          tag: `saas-cancel-${params.userId}`,
          urgency: "normal",
          actionLabel: "Ver Mi Plan",
        }).catch(() => undefined)
      : Promise.resolve(),
    sendEmailSafe({
      to: params.customerEmail,
      subject: "[Colibrí] Confirmación: renovación automática cancelada",
      headline: title,
      bodyLines: [
        `Hola ${params.customerName || ""},`,
        `Confirmamos que detuvimos los cobros automáticos en tu tarjeta. ${untilText}`,
        "Cuando termine tu período actual, tus cuentas y el registro manual seguirán intactos y podrás reactivar cuando gustes.",
        "Si en algún momento quieres compartirnos alguna sugerencia adicional, puedes responder directamente a este correo.",
      ],
      ctaLabel: "Abrir Colibrí Finanzas",
      ctaPath: "/finanzas",
    }),
  ]);
}

const EVENT_KIND_OWNER_LABELS: Record<SaasCancelEventKind, string> = {
  card_cancel: "Canceló renovación automática (tarjeta)",
  transfer_non_renewal: "Feedback de salida (transferencia / manual)",
  trial_exit: "Feedback de salida (prueba gratuita)",
  webhook_cancel: "Suscripción cancelada vía Recurrente (externo)",
  admin_cancel: "Renovación cancelada desde panel admin",
};

export async function notifyOwnerSubscriptionCancelled(params: {
  ownerId: string | null;
  ownerEmail: string | null;
  feedbackId: string;
  eventKind: SaasCancelEventKind;
  customerName: string;
  customerEmail: string;
  reasonCode: SaasCancelReasonCode;
  reasonDetail: string;
  wouldReturn: SaasWouldReturn;
  priceGtq: number;
  tenureDays: number;
  accountsCount: number;
  transactionsCount: number;
  monthlyChatUsed: number;
  monthlyOcrUsed: number;
  accessUntilYmd: string | null;
}): Promise<void> {
  const reasonLabel = SAAS_CANCEL_REASON_LABELS[params.reasonCode] ?? params.reasonCode;
  const eventLabel = EVENT_KIND_OWNER_LABELS[params.eventKind] ?? params.eventKind;
  const displayName = params.customerName || params.customerEmail || "Cliente";
  const isExitFeedbackOnly =
    params.eventKind === "trial_exit" || params.eventKind === "transfer_non_renewal";

  const title = isExitFeedbackOnly
    ? `Feedback de salida: ${displayName}`
    : `Cancelación de suscripción: ${displayName}`;
  const detailSnippet = params.reasonDetail.trim()
    ? ` — "${params.reasonDetail.trim().slice(0, 140)}"`
    : "";
  const body = `Motivo: ${reasonLabel}${detailSnippet} · ${params.tenureDays}d · ${params.transactionsCount} movs`;

  const returnLabel =
    params.wouldReturn === "yes"
      ? "Sí volvería"
      : params.wouldReturn === "maybe"
        ? "Tal vez volvería"
        : params.wouldReturn === "no"
          ? "No planea volver"
          : "Sin respuesta";

  const bodyLines = [
    `Evento: ${eventLabel}`,
    `Cliente: ${displayName} (${params.customerEmail || "sin correo"})`,
    `Motivo elegido: ${reasonLabel} · ¿Volvería?: ${returnLabel}`,
    ...(params.reasonDetail.trim()
      ? [`Comentario del cliente: "${params.reasonDetail.trim()}"`]
      : ["Comentario del cliente: (no dejó comentario adicional)"]),
    `Contexto de uso: ${params.tenureDays} días de antigüedad · ${params.accountsCount} cuentas · ${params.transactionsCount} movimientos · ${params.monthlyChatUsed} chats IA / ${params.monthlyOcrUsed} OCR este mes · Tarifa ${formatMoney(params.priceGtq, "GTQ")}/mes.`,
    ...(params.accessUntilYmd
      ? [`Conserva acceso completo hasta el ${params.accessUntilYmd}.`]
      : []),
  ];

  await Promise.all([
    params.ownerId && isWebPushConfigured()
      ? sendPushToUser(params.ownerId, {
          title,
          body,
          url: "/suscriptores",
          tag: `saas-owner-cancel-${params.feedbackId}`,
          urgency: "high",
          actionLabel: "Ver feedback",
        }).catch(() => undefined)
      : Promise.resolve(),
    sendEmailSafe({
      to: params.ownerEmail,
      subject: `[Colibrí] ${title} (${reasonLabel})`,
      headline: title,
      bodyLines,
      ctaLabel: "Ver feedback en Suscriptores",
      ctaPath: "/suscriptores",
    }),
  ]);
}

export async function notifyOwnerAiQuota80Pct(params: {
  ownerId: string | null;
  ownerEmail: string | null;
  customerId: string;
  monthKey: string;
  title: string;
  body: string;
  emailLines: string[];
}): Promise<void> {
  await Promise.all([
    params.ownerId && isWebPushConfigured()
      ? sendPushToUser(params.ownerId, {
          title: params.title,
          body: params.body,
          url: "/suscriptores",
          tag: `saas-ai-80-${params.customerId}-${params.monthKey}`,
          urgency: "normal",
          actionLabel: "Revisar consumo",
        }).catch(() => undefined)
      : Promise.resolve(),
    sendEmailSafe({
      to: params.ownerEmail,
      subject: `[Colibrí IA] ${params.title}`,
      headline: params.title,
      bodyLines: params.emailLines,
      ctaLabel: "Ver suscriptores y costos IA",
      ctaPath: "/suscriptores",
    }),
  ]);
}

export async function notifyOwnerAiStudioLowBalance(params: {
  ownerId: string | null;
  ownerEmail: string | null;
  level: "warning" | "critical";
  remainingUsd: number;
  remainingGtq: number;
  budgetUsd: number;
  remainingPct: number;
  projectedDaysRemaining: number | null;
  tagKey: string;
}): Promise<void> {
  const isCritical = params.level === "critical";
  const title = isCritical
    ? `Saldo crítico Google AI Studio (${params.remainingPct}% · $${params.remainingUsd.toFixed(2)})`
    : `Saldo bajo Google AI Studio (${params.remainingPct}% · $${params.remainingUsd.toFixed(2)})`;
  const daysHint =
    params.projectedDaysRemaining !== null
      ? ` · ~${params.projectedDaysRemaining} días estimados al ritmo actual`
      : "";
  const body = `Quedan $${params.remainingUsd.toFixed(2)} (Q${params.remainingGtq.toFixed(2)}) de $${params.budgetUsd.toFixed(2)}${daysHint}. Abona saldo para que Colibrí y Bosque nunca se detengan.`;

  await Promise.all([
    params.ownerId && isWebPushConfigured()
      ? sendPushToUser(params.ownerId, {
          title,
          body,
          url: "/suscriptores",
          tag: `ai-studio-low-${params.tagKey}`,
          urgency: isCritical ? "high" : "normal",
          actionLabel: "Ver saldo AI Studio",
        }).catch(() => undefined)
      : Promise.resolve(),
    sendEmailSafe({
      to: params.ownerEmail,
      subject: `[Bosque · AI Studio] ${title}`,
      headline: title,
      bodyLines: [
        body,
        "Puedes abonar créditos directamente en Google AI Studio / Cloud Billing y luego registrar el abono en 1 clic desde /suscriptores o /ajustes.",
      ],
      ctaLabel: "Abrir Facturación Google AI Studio",
      ctaUrl: "https://aistudio.google.com/spend",
    }),
  ]);
}

export async function notifyOwnerAiStudioApiError(params: {
  ownerId: string | null;
  ownerEmail: string | null;
  featureSource: string;
  model: string;
  errorSummary: string;
  bucketKey: string;
}): Promise<void> {
  const title = "Alerta Google AI Studio · Posible saldo o cuota agotada";
  const body = `Gemini devolvió error en ${params.featureSource} (${params.model}): ${params.errorSummary.slice(0, 140)}. Revisa tu facturación en AI Studio.`;

  await Promise.all([
    params.ownerId && isWebPushConfigured()
      ? sendPushToUser(params.ownerId, {
          title,
          body,
          url: "/suscriptores",
          tag: `ai-studio-err-${params.bucketKey}`,
          urgency: "high",
          actionLabel: "Revisar AI Studio",
        }).catch(() => undefined)
      : Promise.resolve(),
    sendEmailSafe({
      to: params.ownerEmail,
      subject: "[URGENTE · AI Studio] Gemini devolvió error de cuota o facturación",
      headline: title,
      bodyLines: [
        body,
        "Verifica inmediatamente tu saldo y tarjeta en Google Cloud Billing / AI Studio para evitar interrupciones a los clientes de Colibrí Finanzas.",
      ],
      ctaLabel: "Revisar Google AI Studio",
      ctaUrl: "https://aistudio.google.com/spend",
    }),
  ]);
}
