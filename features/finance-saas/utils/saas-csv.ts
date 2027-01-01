import {
  SAAS_CANCEL_REASON_LABELS,
  type FinancePaymentProofWithCustomer,
  type SaasBillingEventAdminView,
  type SaasCancellationFeedbackAdminView,
  type SaasSubscriberAdminView,
} from "../types";
import type {
  UnifiedPaymentItem,
  UnifiedSubscriptionItem,
} from "./saas-hub-metrics";
import { toGuatemalaDateYmd } from "./saas-hub-metrics";

/**
 * Deterministic human-readable receipt number for internal Colibrí Finanzas receipts.
 * Example: `COL-202612-A4F9`
 */
export function buildSaasReceiptNumber(date: Date, seedId: string): string {
  const yyyy = date.getUTCFullYear();
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  const clean = seedId.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  const suffix = (clean.slice(-6) || "000001").padStart(6, "0");
  return `COL-${yyyy}${mm}-${suffix}`;
}

/**
 * Validates that a user-provided invoice URL is a safe http(s) URL (blocks javascript:/data:).
 */
export function normalizeSafeInvoiceUrl(raw: string | null | undefined): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return "";
    }
    return parsed.toString().slice(0, 500);
  } catch {
    return "";
  }
}

/**
 * RFC-4180 CSV cell escaping with spreadsheet formula-injection neutralization.
 */
export function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildCsvDocument(headers: string[], rows: unknown[][]): string {
  const lines = [
    headers.map(escapeCsvCell).join(","),
    ...rows.map((row) => row.map(escapeCsvCell).join(",")),
  ];
  return `\uFEFF${lines.join("\r\n")}`;
}

export function buildSubscribersCsv(subscribers: SaasSubscriberAdminView[]): string {
  const headers = [
    "Nombre",
    "Correo",
    "Estado efectivo",
    "Plan",
    "Tarifa mensual (GTQ)",
    "Método",
    "Renovación automática",
    "Vence",
    "Días restantes",
    "Chats IA mes",
    "Límite Chat",
    "OCR mes",
    "Límite OCR",
    "Pagos confirmados",
    "Notas internas",
    "Fecha registro",
  ];

  const rows = subscribers.map((s) => [
    s.customer_name || "",
    s.customer_email || "",
    s.plan_code === "suspended" ? "suspendido" : s.effective_tier,
    s.plan_code,
    Number(s.price_gtq ?? 0).toFixed(2),
    s.billing_provider || "bank_transfer",
    s.auto_renew ? "Sí" : "No",
    s.access_until ? s.access_until.slice(0, 10) : "",
    s.days_remaining,
    s.monthly_usage.chatUsed,
    s.monthly_chat_limit,
    s.monthly_usage.ocrUsed,
    s.monthly_ocr_limit,
    s.approved_proofs_count,
    s.admin_notes || "",
    s.created_at.slice(0, 10),
  ]);

  return buildCsvDocument(headers, rows);
}

export function buildPaymentsLedgerCsv(params: {
  proofs: FinancePaymentProofWithCustomer[];
  billingEvents: SaasBillingEventAdminView[];
}): string {
  const headers = [
    "Fecha (GT)",
    "Sistema SaaS",
    "Canal",
    "Recibo",
    "Referencia",
    "Cliente",
    "Correo",
    "Bruto (GTQ)",
    "Comisiones (GTQ)",
    "Neto (GTQ)",
    "Estado",
    "Factura FEL URL",
    "Notas",
  ];

  const cardRows = params.billingEvents
    .filter(
      (e) =>
        e.status === "processed" ||
        e.status === "claimed" ||
        e.status === "unclaimed" ||
        e.status === "failed"
    )
    .map((e) => {
      const gross = e.amount_gtq !== null ? Number(e.amount_gtq) : null;
      const fees =
        e.total_fees_gtq !== null && e.total_fees_gtq !== undefined
          ? Number(e.total_fees_gtq)
          : 0;
      const net =
        e.net_amount_gtq !== null && e.net_amount_gtq !== undefined
          ? Number(e.net_amount_gtq)
          : gross !== null
            ? Math.max(0, gross - fees)
            : null;
      return [
        toGuatemalaDateYmd(e.created_at) || e.created_at.slice(0, 10),
        e.source_app_label || "Colibrí Finanzas",
        e.card_label ? `Tarjeta Recurrente (${e.card_label})` : "Tarjeta Recurrente",
        e.receipt_number || "",
        e.provider_event_id,
        e.customer_name || "",
        e.customer_email || "",
        gross !== null ? gross.toFixed(2) : "",
        fees > 0 ? fees.toFixed(2) : "0.00",
        net !== null ? net.toFixed(2) : "",
        e.status,
        e.tax_invoice_url || "",
        e.error_message || e.event_type,
      ];
    });

  const transferRows = params.proofs.map((p) => [
    toGuatemalaDateYmd(p.reviewed_at || p.created_at) || p.created_at.slice(0, 10),
    "Colibrí Finanzas",
    p.reference_number.toUpperCase().startsWith("MANUAL-")
      ? `Pago manual (${p.bank_name || "Directo"})`
      : `Transferencia (${p.bank_name || "Banco"})`,
    p.receipt_number || "",
    p.reference_number,
    p.customer_name || "",
    p.customer_email || "",
    Number(p.amount_gtq ?? 0).toFixed(2),
    "0.00",
    Number(p.amount_gtq ?? 0).toFixed(2),
    p.status,
    p.tax_invoice_url || "",
    p.notes || "",
  ]);

  const combined = [...cardRows, ...transferRows].sort((a, b) =>
    String(b[0]).localeCompare(String(a[0]))
  );

  return buildCsvDocument(headers, combined);
}

export function buildUnifiedSubscriptionsCsv(
  items: ReadonlyArray<UnifiedSubscriptionItem>
): string {
  const headers = [
    "Sistema SaaS",
    "Cliente",
    "Correo",
    "Estado",
    "Tarifa",
    "Moneda",
    "MRR eq. 30d (GTQ)",
    "Ciclo (días)",
    "Tarjeta auto",
    "Próxima fecha",
    "Último pago",
    "Notas",
    "Fecha alta",
  ];

  const rows = items.map((item) => [
    item.systemLabel,
    item.clientName,
    item.clientEmail,
    item.statusLabel,
    item.amount.toFixed(2),
    item.currency,
    item.amountGtqNormalized30d.toFixed(2),
    item.billingIntervalDays,
    item.autoRenew ? "Sí" : "No",
    item.nextDateIsoOrYmd ? toGuatemalaDateYmd(item.nextDateIsoOrYmd) : "",
    item.lastPaymentAt ? toGuatemalaDateYmd(item.lastPaymentAt) : "",
    item.notes,
    toGuatemalaDateYmd(item.createdAt),
  ]);

  return buildCsvDocument(headers, rows);
}

export function buildUnifiedPaymentsCsv(
  items: ReadonlyArray<UnifiedPaymentItem>
): string {
  const headers = [
    "Fecha (GT)",
    "Mes (GT)",
    "Sistema SaaS",
    "Canal",
    "Recibo",
    "Referencia",
    "Cliente",
    "Correo",
    "Bruto (GTQ)",
    "Pasarela (GTQ)",
    "FEL INFILE (GTQ)",
    "Comisiones (GTQ)",
    "Neto (GTQ)",
    "Estado",
    "Factura FEL URL",
    "Notas",
  ];

  const rows = items
    .filter((i) => i.isMonetary)
    .map((item) => [
      item.dateGtYmd,
      item.monthKeyGt,
      item.systemLabel,
      item.channelLabel,
      item.receiptNumber,
      item.reference,
      item.customerName,
      item.customerEmail,
      item.grossGtq.toFixed(2),
      item.gatewayFeeGtq.toFixed(2),
      item.felFeeGtq.toFixed(2),
      item.totalFeesGtq.toFixed(2),
      item.netGtq.toFixed(2),
      item.status,
      item.invoiceUrl,
      item.errorMessage || item.notes,
    ]);

  return buildCsvDocument(headers, rows);
}

export function buildCancellationFeedbackCsv(
  entries: SaasCancellationFeedbackAdminView[]
): string {
  const headers = [
    "Fecha",
    "Tipo de salida",
    "Cliente",
    "Correo",
    "Motivo",
    "Comentario",
    "Volvería",
    "Plan",
    "Método de cobro",
    "Tarifa (GTQ)",
    "Antigüedad (días)",
    "Cuentas",
    "Movimientos",
    "Chats IA mes",
    "OCR mes",
    "Coach mes",
    "Seguimiento",
    "Nota del fundador",
  ];

  const rows = entries.map((e) => [
    e.created_at.slice(0, 10),
    e.event_kind,
    e.customer_name || "",
    e.customer_email || "",
    SAAS_CANCEL_REASON_LABELS[e.reason_code] ?? e.reason_code,
    e.reason_detail || "",
    e.would_return === "yes"
      ? "Sí"
      : e.would_return === "maybe"
        ? "Tal vez"
        : e.would_return === "no"
          ? "No"
          : "",
    e.plan_code,
    e.billing_method,
    Number(e.price_gtq ?? 0).toFixed(2),
    e.tenure_days,
    e.accounts_count,
    e.transactions_count,
    e.monthly_chat_used,
    e.monthly_ocr_used,
    e.monthly_coach_used,
    e.owner_followup_status,
    e.owner_followup_note || "",
  ]);

  return buildCsvDocument(headers, rows);
}
