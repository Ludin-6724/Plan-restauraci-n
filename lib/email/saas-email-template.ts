import "server-only";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Renders a clean editorial HTML + plain-text transactional email for Colibrí Finanzas.
 * Lives under `lib/email/` so inline email hex colors remain isolated from UI theme tokens.
 */
export function renderColibriTransactionalEmail(params: {
  headline: string;
  bodyLines: string[];
  ctaLabel?: string;
  ctaUrl?: string;
}): { html: string; text: string } {
  const text = [
    params.headline,
    "",
    ...params.bodyLines,
    "",
    params.ctaLabel && params.ctaUrl
      ? `${params.ctaLabel}: ${params.ctaUrl}`
      : params.ctaUrl || "",
    "",
    "Colibrí Finanzas",
  ]
    .filter((line, idx, arr) => !(line === "" && arr[idx - 1] === ""))
    .join("\n");

  const htmlParagraphs = params.bodyLines
    .map(
      (line) =>
        `<p style="margin:0 0 12px;color:#334155;font-size:14px;line-height:1.55;">${escapeHtml(line)}</p>`
    )
    .join("");

  const html = `
    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:540px;margin:0 auto;padding:24px;color:#0f172a;">
      <p style="margin:0 0 8px;font-size:12px;font-weight:600;letter-spacing:0.06em;text-transform:uppercase;color:#64748b;">Colibrí Finanzas</p>
      <h2 style="margin:0 0 16px;font-size:20px;line-height:1.3;color:#0f172a;">${escapeHtml(params.headline)}</h2>
      ${htmlParagraphs}
      ${
        params.ctaLabel && params.ctaUrl
          ? `<p style="margin:20px 0 0;"><a href="${escapeHtml(params.ctaUrl)}" style="display:inline-block;padding:10px 18px;border-radius:10px;background:#18181b;color:#ffffff;text-decoration:none;font-size:13px;font-weight:600;">${escapeHtml(params.ctaLabel)}</a></p>`
          : ""
      }
      <p style="margin:24px 0 0;font-size:11px;color:#94a3b8;">Mensaje automático de Colibrí Finanzas.</p>
    </div>
  `.trim();

  return { html, text };
}
