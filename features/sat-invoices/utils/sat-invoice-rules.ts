import { formatMoney } from "@/features/finance/types";
import { formatPeriodMonthLabelEs } from "@/features/finance/engine/sat-tax-summary";

export const MAX_SAT_INVOICE_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

export const ALLOWED_SAT_INVOICE_MIME_TYPES = [
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
] as const;

export type AllowedSatInvoiceMime =
  (typeof ALLOWED_SAT_INVOICE_MIME_TYPES)[number];

/**
 * Normalizes a Guatemalan or international phone number into digits suitable for `wa.me/<digits>`.
 * - 8-digit local Guatemala numbers automatically receive the `502` country code.
 * - Returns empty string when fewer than 8 digits remain.
 */
export function normalizeGuatemalaPhone(raw: string | null | undefined): string {
  const digits = (raw ?? "").replace(/\D+/g, "");
  if (digits.length < 8 || digits.length > 15) return "";
  if (digits.length === 8) return `502${digits}`;
  return digits;
}

/**
 * Normalizes a Guatemala SAT NIT (defaults to "CF" for Consumidor Final).
 */
export function normalizeNit(raw: string | null | undefined): string {
  const cleaned = (raw ?? "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "");
  if (!cleaned || cleaned === "C/F" || cleaned === "C.F.") return "CF";
  return cleaned.slice(0, 32);
}

/**
 * Validates MIME type and size of an uploaded SAT FEL file before touching Storage.
 */
export function validateInvoiceUploadFile(params: {
  mimeType: string;
  sizeBytes: number;
}): { ok: true; mimeType: AllowedSatInvoiceMime } | { ok: false; error: string } {
  const mime = params.mimeType.trim().toLowerCase();
  if (
    !(ALLOWED_SAT_INVOICE_MIME_TYPES as readonly string[]).includes(mime)
  ) {
    return {
      ok: false,
      error: "Formato no permitido. Sube un PDF o imagen (PNG, JPG o WEBP).",
    };
  }
  if (!Number.isFinite(params.sizeBytes) || params.sizeBytes <= 0) {
    return { ok: false, error: "El archivo está vacío." };
  }
  if (params.sizeBytes > MAX_SAT_INVOICE_FILE_BYTES) {
    return {
      ok: false,
      error: "El archivo supera el límite de 10 MB.",
    };
  }
  return { ok: true, mimeType: mime as AllowedSatInvoiceMime };
}

export function extensionForInvoiceMime(mimeType: AllowedSatInvoiceMime): string {
  switch (mimeType) {
    case "application/pdf":
      return "pdf";
    case "image/png":
      return "png";
    case "image/webp":
      return "webp";
    case "image/jpeg":
    default:
      return "jpg";
  }
}

export function normalizeSafeExternalFelUrl(
  raw: string | null | undefined
): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed || trimmed.length > 1000) return "";
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return "";
    if (parsed.username || parsed.password) return "";
    return parsed.toString();
  } catch {
    return "";
  }
}

export function buildInvoiceDownloadUrl(
  origin: string,
  shareToken: string
): string {
  const base = origin.replace(/\/+$/, "");
  return `${base}/api/invoices/download/${encodeURIComponent(shareToken)}`;
}

/**
 * Builds a pre-filled WhatsApp URL (`wa.me`) to send the client their SAT FEL invoice
 * with a permanent private download link.
 */
export function buildWhatsAppInvoiceUrl(params: {
  clientName: string;
  clientPhone?: string | null;
  projectLabel: string;
  amount: number;
  currency: string;
  periodMonth: string;
  dteNumber?: string | null;
  downloadUrl: string;
}): string {
  const firstName =
    (params.clientName || "").trim().split(/\s+/)[0] || "hola";
  const money = formatMoney(params.amount, params.currency || "GTQ");
  const periodLabel = formatPeriodMonthLabelEs(params.periodMonth);
  const dtePart = params.dteNumber?.trim()
    ? ` (DTE: ${params.dteNumber.trim()})`
    : "";
  const serviceLabel = params.projectLabel.trim() || "tu suscripción";

  const message =
    `Hola ${firstName}, te comparto tu factura SAT (FEL)${dtePart} de ${serviceLabel} correspondiente a ${periodLabel} por ${money}.\n\n` +
    `Puedes verla y descargarla en PDF aquí:\n${params.downloadUrl}\n\n` +
    `¡Muchas gracias!`;

  const phoneDigits = normalizeGuatemalaPhone(params.clientPhone);
  const base = phoneDigits ? `https://wa.me/${phoneDigits}` : "https://wa.me/";
  return `${base}?text=${encodeURIComponent(message)}`;
}
