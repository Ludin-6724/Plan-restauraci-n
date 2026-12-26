import "server-only";
import nodemailer from "nodemailer";

export interface MailPayload {
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
}

export interface MailResult {
  sent: boolean;
  reason?: string;
}

interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
}

function readSmtpConfig(): SmtpConfig | null {
  const host = (process.env.SMTP_HOST || "").trim();
  const user = (process.env.SMTP_USER || "").trim();
  const pass = (process.env.SMTP_PASS || "").trim();
  if (!host || !user || !pass) return null;

  const port = Number(process.env.SMTP_PORT || "465") || 465;
  const secure = process.env.SMTP_SECURE
    ? process.env.SMTP_SECURE === "true"
    : port === 465;
  const from = (process.env.SMTP_FROM || "").trim() || `Bosque de Restauración <${user}>`;

  return { host, port, secure, user, pass, from };
}

export function isSmtpConfigured(): boolean {
  return readSmtpConfig() !== null;
}

/**
 * Sends a transactional email via configured SMTP provider (e.g. Gmail App Password).
 * Swappable behind this interface if migrating to Resend or another API later.
 */
export async function sendEmail(payload: MailPayload): Promise<MailResult> {
  const cfg = readSmtpConfig();
  if (!cfg) {
    return {
      sent: false,
      reason: "smtp_not_configured",
    };
  }

  try {
    const transporter = nodemailer.createTransport({
      host: cfg.host,
      port: cfg.port,
      secure: cfg.secure,
      auth: {
        user: cfg.user,
        pass: cfg.pass,
      },
    });

    await transporter.sendMail({
      from: cfg.from,
      to: payload.to,
      replyTo: payload.replyTo,
      subject: payload.subject,
      html: payload.html,
      text: payload.text,
    });

    return { sent: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Error desconocido al enviar correo";
    console.error("[mailer] sendEmail failed:", message);
    return {
      sent: false,
      reason: "delivery_failed",
    };
  }
}
