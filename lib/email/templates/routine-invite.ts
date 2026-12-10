import type { MailPayload } from "../mailer";

function escapeHtml(input: string): string {
  return input
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export interface RoutineInviteEmailInput {
  to: string;
  ownerName: string;
  inviteUrl: string;
  personalMessage?: string;
  replyTo?: string;
}

export function buildRoutineInviteEmail(input: RoutineInviteEmailInput): MailPayload {
  const safeOwner = input.ownerName.trim() || "Un amigo";
  const ownerHtml = escapeHtml(safeOwner);
  const urlHtml = escapeHtml(input.inviteUrl);
  const msgClean = (input.personalMessage || "").trim();
  const msgHtml = msgClean ? escapeHtml(msgClean).replaceAll("\n", "<br />") : "";

  const subject = `${safeOwner} te invitó a acompañar su rutina diaria`;

  const textLines = [
    `Hola,`,
    ``,
    `${safeOwner} te invitó a compartir el seguimiento de su rutina diaria en Bosque de Restauración.`,
    msgClean ? `\nMensaje de ${safeOwner}:\n"${msgClean}"\n` : "",
    `Desde esta invitación podrás:`,
    `- Ver el avance diario de la rutina de ${safeOwner} y enviarle ánimo o comentarios.`,
    `- Crear y llevar tu propia rutina diaria personalizada para acompañarse mutuamente.`,
    ``,
    `Privacidad: solo tendrás acceso a la rutina diaria compartida, no al resto de su cuenta.`,
    ``,
    `Abre tu invitación aquí:`,
    input.inviteUrl,
    ``,
    `El enlace es personal para ${input.to} y vence en 7 días.`,
  ].filter((line) => line !== undefined);

  const html = `<!DOCTYPE html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(subject)}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#071a12;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#eaf5ee;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#071a12;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background-color:#0d261c;border:1px solid #1e4736;border-radius:20px;overflow:hidden;">
            <tr>
              <td style="padding:28px 28px 16px 28px;">
                <p style="margin:0 0 8px 0;font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#6ee7b7;font-weight:600;">
                  Bosque de Restauración · Acompañamiento
                </p>
                <h1 style="margin:0;font-size:22px;line-height:1.3;color:#f3faf6;font-weight:600;">
                  ${ownerHtml} te invitó a acompañar su rutina diaria
                </h1>
              </td>
            </tr>
            <tr>
              <td style="padding:0 28px 20px 28px;font-size:15px;line-height:1.6;color:#cce3d6;">
                <p style="margin:0 0 14px 0;">
                  Esta invitación abre un espacio interactivo y privado para rendirse cuentas un día a la vez:
                </p>
                <ul style="margin:0 0 18px 0;padding-left:20px;color:#d9eee2;">
                  <li style="margin-bottom:6px;">Sigue el progreso diario de la rutina de <strong>${ownerHtml}</strong> y envíale ánimo o recordatorios.</li>
                  <li style="margin-bottom:6px;">Crea y lleva <strong>tu propia rutina diaria</strong> para acompañarse mutuamente.</li>
                  <li>Acceso exclusivo a rutinas compartidas (el resto de la cuenta permanece privado).</li>
                </ul>
                ${
                  msgHtml
                    ? `<div style="margin:0 0 20px 0;padding:14px 16px;background-color:#091d15;border-left:3px solid #34d399;border-radius:10px;color:#e6f5ec;font-size:14px;">
                         <p style="margin:0 0 4px 0;font-size:11px;text-transform:uppercase;letter-spacing:0.06em;color:#86efac;">Mensaje de ${ownerHtml}</p>
                         <p style="margin:0;">${msgHtml}</p>
                       </div>`
                    : ""
                }
                <table role="presentation" cellspacing="0" cellpadding="0" style="margin:6px 0 20px 0;">
                  <tr>
                    <td align="center" bgcolor="#10b981" style="border-radius:12px;">
                      <a href="${urlHtml}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:13px 24px;font-size:15px;font-weight:600;color:#052016;text-decoration:none;border-radius:12px;">
                        Abrir rutina compartida
                      </a>
                    </td>
                  </tr>
                </table>
                <p style="margin:0;font-size:12px;line-height:1.5;color:#8db5a0;">
                  Si el botón no abre, copia y pega este enlace en tu navegador:<br />
                  <a href="${urlHtml}" style="color:#6ee7b7;word-break:break-all;">${urlHtml}</a>
                </p>
              </td>
            </tr>
            <tr>
              <td style="padding:16px 28px;border-top:1px solid #1b3d2f;font-size:11px;line-height:1.5;color:#7ca48f;">
                Invitación personal para ${escapeHtml(input.to)} · Válida por 7 días.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return {
    to: input.to,
    subject,
    html,
    text: textLines.join("\n"),
    replyTo: input.replyTo,
  };
}
