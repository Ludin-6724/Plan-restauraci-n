import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendEmail, isSmtpConfigured } from "@/lib/email/mailer";
import { renderColibriTransactionalEmail } from "@/lib/email/saas-email-template";
import { formatMoney } from "@/features/finance/types";
import { formatPeriodMonthLabelEs } from "@/features/finance/engine/sat-tax-summary";
import { getOrInitFinancePreferences } from "@/features/finance/services/finance-repository";
import type { ExternalBillingApp } from "@/features/client-maintenance/types";
import { findContractByAppAndTenant } from "@/features/client-maintenance/services/billing-hub-repository";
import { listMaintenanceEventsByContract } from "@/features/client-maintenance/services/maintenance-repository";
import { todayInGuatemala } from "@/features/client-maintenance/utils/maintenance-rules";
import type {
  PublicTenantInvoice,
  PublicTenantPayment,
  SatInvoice,
  SatInvoiceAdminView,
  SatInvoiceCategory,
  SatInvoicesDashboard,
  SatInvoiceSourceKind,
} from "../types";
import {
  buildInvoiceDownloadUrl,
  normalizeNit,
  normalizeSafeExternalFelUrl,
  validateInvoiceUploadFile,
} from "../utils/sat-invoice-rules";
import {
  deleteSatInvoiceRow,
  findSatInvoiceById,
  generateInvoiceShareToken,
  insertSatInvoice,
  listPendingFelPaymentsForOwner,
  listSatInvoicesByContract,
  listSatInvoicesByOwner,
  removeInvoiceFileFromStorage,
  updateSatInvoiceRow,
  uploadInvoiceFileToStorage,
} from "./sat-invoices-repository";

export interface UploadSatInvoiceInput {
  source_kind: SatInvoiceSourceKind;
  source_record_id?: string | null;
  contract_id?: string | null;
  saas_user_id?: string | null;
  transaction_id?: string | null;
  invoice_source: SatInvoiceCategory;
  client_name: string;
  client_email?: string;
  client_phone?: string;
  client_nit?: string;
  project_label?: string;
  issue_date?: string;
  amount: number;
  currency?: "GTQ" | "USD";
  dte_number?: string;
  external_url?: string;
  notes?: string;
  file?: {
    bytes: Uint8Array;
    fileName: string;
    mimeType: string;
  } | null;
}

export interface SatInvoiceServiceDeps {
  uploadFile: typeof uploadInvoiceFileToStorage;
  removeFile: typeof removeInvoiceFileFromStorage;
  insertInvoice: typeof insertSatInvoice;
  syncBacklinks: (params: {
    ownerUserId: string;
    invoice: SatInvoice;
    downloadUrl: string;
  }) => Promise<void>;
}

async function defaultSyncBacklinks(params: {
  ownerUserId: string;
  invoice: SatInvoice;
  downloadUrl: string;
}): Promise<void> {
  const admin = createAdminClient();
  const { invoice, downloadUrl } = params;
  const linkUrl = invoice.storage_path ? downloadUrl : invoice.external_url;
  const invoiceRef = invoice.dte_number || linkUrl;

  // 1) Sync back to payment source record so existing portals/consoles show the FEL link immediately
  if (invoice.source_record_id && linkUrl) {
    if (invoice.source_kind === "colibri_card") {
      await admin
        .from("finance_billing_events")
        .update({ tax_invoice_url: linkUrl.slice(0, 500) })
        .eq("id", invoice.source_record_id);
    } else if (invoice.source_kind === "colibri_transfer") {
      await admin
        .from("finance_payment_proofs")
        .update({ tax_invoice_url: linkUrl.slice(0, 500) })
        .eq("id", invoice.source_record_id);
    } else if (invoice.source_kind === "maintenance_event") {
      await admin
        .from("client_maintenance_events")
        .update({ invoice_url: linkUrl.slice(0, 1000) })
        .eq("id", invoice.source_record_id);
    }
  }

  // 2) Sync linked finance_transactions row so SatTaxCard + automatic SAT reminders count it
  if (invoice.transaction_id) {
    await admin
      .from("finance_transactions")
      .update({
        is_invoiced: true,
        invoice_source: invoice.invoice_source,
        invoice_reference: invoiceRef.slice(0, 240),
      })
      .eq("id", invoice.transaction_id)
      .eq("user_id", params.ownerUserId);
  }

  // 3) Persist WhatsApp phone & NIT back to client profile/contract when supplied
  const hasPhone = Boolean(invoice.client_phone.trim());
  const hasNonCfNit = Boolean(invoice.client_nit && invoice.client_nit !== "CF");
  if ((hasPhone || hasNonCfNit) && invoice.contract_id) {
    await admin
      .from("client_maintenance_contracts")
      .update({
        ...(hasPhone ? { client_phone: invoice.client_phone } : {}),
        ...(hasNonCfNit ? { client_nit: invoice.client_nit } : {}),
      })
      .eq("id", invoice.contract_id)
      .eq("owner_user_id", params.ownerUserId);
  }
  if ((hasPhone || hasNonCfNit) && invoice.saas_user_id) {
    await admin
      .from("finance_subscriptions")
      .update({
        ...(hasPhone ? { customer_phone: invoice.client_phone } : {}),
        ...(hasNonCfNit ? { customer_nit: invoice.client_nit } : {}),
      })
      .eq("user_id", invoice.saas_user_id);
  }
}

const defaultDeps: SatInvoiceServiceDeps = {
  uploadFile: uploadInvoiceFileToStorage,
  removeFile: removeInvoiceFileFromStorage,
  insertInvoice: insertSatInvoice,
  syncBacklinks: defaultSyncBacklinks,
};

export function toSatInvoiceAdminView(
  invoice: SatInvoice,
  origin: string
): SatInvoiceAdminView {
  const download_url =
    invoice.storage_path || invoice.external_url
      ? buildInvoiceDownloadUrl(origin, invoice.share_token)
      : "";
  return { ...invoice, download_url };
}

export async function uploadAndLinkSatInvoice(
  ownerUserId: string,
  input: UploadSatInvoiceInput,
  origin: string,
  overrides?: Partial<SatInvoiceServiceDeps>
): Promise<SatInvoiceAdminView> {
  const deps: SatInvoiceServiceDeps = { ...defaultDeps, ...overrides };

  const cleanExternalUrl = normalizeSafeExternalFelUrl(input.external_url);
  if (input.external_url?.trim() && !cleanExternalUrl) {
    throw new Error("El enlace externo de factura FEL debe ser una URL HTTPS válida.");
  }

  if (!input.file && !cleanExternalUrl && !(input.dte_number ?? "").trim()) {
    throw new Error(
      "Adjunta un archivo PDF/imagen de la SAT, un enlace FEL o el número DTE."
    );
  }

  const issueDate =
    input.issue_date && /^\d{4}-\d{2}-\d{2}$/.test(input.issue_date)
      ? input.issue_date
      : todayInGuatemala();
  const periodMonth = issueDate.slice(0, 7);

  let storagePath = "";
  let fileName = "";
  let mimeType = "";

  if (input.file) {
    const check = validateInvoiceUploadFile({
      mimeType: input.file.mimeType,
      sizeBytes: input.file.bytes.byteLength,
    });
    if (!check.ok) {
      throw new Error(check.error);
    }
    storagePath = await deps.uploadFile({
      ownerUserId,
      periodMonth,
      bytes: input.file.bytes,
      mimeType: check.mimeType,
    });
    fileName = input.file.fileName.trim().slice(0, 200) || "factura-fel.pdf";
    mimeType = check.mimeType;
  }

  const shareToken = generateInvoiceShareToken();
  let invoice: SatInvoice;
  try {
    invoice = await deps.insertInvoice({
      owner_user_id: ownerUserId,
      source_kind: input.source_kind,
      source_record_id: input.source_record_id ?? null,
      contract_id: input.contract_id ?? null,
      saas_user_id: input.saas_user_id ?? null,
      transaction_id: input.transaction_id ?? null,
      invoice_source: input.invoice_source,
      client_name: input.client_name.trim().slice(0, 140),
      client_email: (input.client_email ?? "").trim().toLowerCase(),
      client_phone: (input.client_phone ?? "").trim().slice(0, 32),
      client_nit: normalizeNit(input.client_nit),
      project_label: (input.project_label ?? "").trim().slice(0, 160),
      period_month: periodMonth,
      issue_date: issueDate,
      amount: Math.round(input.amount * 100) / 100,
      currency: input.currency === "USD" ? "USD" : "GTQ",
      dte_number: (input.dte_number ?? "").trim().slice(0, 120),
      external_url: cleanExternalUrl,
      storage_path: storagePath,
      file_name: fileName,
      mime_type: mimeType,
      share_token: shareToken,
      notes: (input.notes ?? "").trim().slice(0, 500),
    });
  } catch (err) {
    if (storagePath) {
      await deps.removeFile(storagePath).catch(() => undefined);
    }
    throw err;
  }

  const downloadUrl = buildInvoiceDownloadUrl(origin, invoice.share_token);
  await deps
    .syncBacklinks({ ownerUserId, invoice, downloadUrl })
    .catch((err) => {
      console.warn(
        "[sat-invoices] backlink sync warning:",
        err instanceof Error ? err.message : "unknown"
      );
    });

  return toSatInvoiceAdminView(invoice, origin);
}

export async function getSatInvoicesDashboardForOwner(
  ownerUserId: string,
  periodMonth: string,
  origin: string
): Promise<SatInvoicesDashboard> {
  const effectiveMonth = /^\d{4}-\d{2}$/.test(periodMonth)
    ? periodMonth
    : todayInGuatemala().slice(0, 7);

  const [invoices, pendingPayments, prefs] = await Promise.all([
    listSatInvoicesByOwner(ownerUserId, effectiveMonth),
    listPendingFelPaymentsForOwner(ownerUserId, effectiveMonth),
    getOrInitFinancePreferences(ownerUserId),
  ]);

  const taxRatePct = Number(prefs.sat_tax_rate_pct ?? 5);
  let totalInvoicedGtq = 0;
  let totalInvoicedUsd = 0;
  let deliveredCount = 0;

  const views = invoices.map((inv) => {
    if (inv.currency === "USD") {
      totalInvoicedUsd = Math.round((totalInvoicedUsd + inv.amount) * 100) / 100;
    } else {
      totalInvoicedGtq = Math.round((totalInvoicedGtq + inv.amount) * 100) / 100;
    }
    if (inv.delivered_via_whatsapp_at || inv.delivered_via_email_at) {
      deliveredCount += 1;
    }
    return toSatInvoiceAdminView(inv, origin);
  });

  const fxUsd = Number(prefs.fx_rates?.USD ?? 7.75);
  const combinedGtq =
    Math.round((totalInvoicedGtq + totalInvoicedUsd * fxUsd) * 100) / 100;
  const estimatedTaxGtq =
    Math.round(combinedGtq * (taxRatePct / 100) * 100) / 100;

  return {
    periodMonth: effectiveMonth,
    invoices: views,
    pendingPayments,
    summary: {
      invoiceCount: views.length,
      totalInvoicedGtq,
      totalInvoicedUsd,
      estimatedTaxGtq,
      taxRatePct,
      pendingFelCount: pendingPayments.length,
      deliveredCount,
      satTaxEnabled: Boolean(prefs.sat_tax_enabled),
    },
  };
}

export async function sendSatInvoiceByEmailForOwner(
  ownerUserId: string,
  invoiceId: string,
  origin: string
): Promise<SatInvoiceAdminView> {
  const invoice = await findSatInvoiceById(invoiceId);
  if (!invoice || invoice.owner_user_id !== ownerUserId) {
    throw new Error("No se encontró la factura SAT.");
  }
  const to = invoice.client_email.trim();
  if (!to || !to.includes("@")) {
    throw new Error("Esta factura no tiene un correo de cliente configurado.");
  }
  if (!isSmtpConfigured()) {
    throw new Error("El envío de correo SMTP no está configurado en el servidor.");
  }

  const downloadUrl = buildInvoiceDownloadUrl(origin, invoice.share_token);
  const money = formatMoney(invoice.amount, invoice.currency);
  const periodLabel = formatPeriodMonthLabelEs(invoice.period_month);
  const serviceLabel = invoice.project_label || "Suscripción";

  const { html, text } = renderColibriTransactionalEmail({
    headline: `Tu factura SAT (FEL) · ${periodLabel}`,
    bodyLines: [
      `Hola ${invoice.client_name}, adjuntamos el enlace oficial para descargar tu factura SAT (FEL).`,
      `Servicio: ${serviceLabel}`,
      `Monto: ${money} · NIT: ${invoice.client_nit}`,
      ...(invoice.dte_number ? [`DTE: ${invoice.dte_number}`] : []),
      `Fecha de emisión: ${invoice.issue_date}`,
    ],
    ctaLabel: "Descargar Factura FEL (PDF)",
    ctaUrl: downloadUrl,
  });

  await sendEmail({
    to,
    subject: `Factura SAT (FEL) · ${serviceLabel} (${periodLabel})`,
    text,
    html,
  });

  const updated = await updateSatInvoiceRow(invoice.id, {
    delivered_via_email_at: new Date().toISOString(),
  });
  return toSatInvoiceAdminView(updated, origin);
}

export async function markSatInvoiceWhatsAppDeliveredForOwner(
  ownerUserId: string,
  invoiceId: string,
  origin: string
): Promise<SatInvoiceAdminView> {
  const invoice = await findSatInvoiceById(invoiceId);
  if (!invoice || invoice.owner_user_id !== ownerUserId) {
    throw new Error("No se encontró la factura SAT.");
  }
  const updated = await updateSatInvoiceRow(invoice.id, {
    delivered_via_whatsapp_at: new Date().toISOString(),
  });
  return toSatInvoiceAdminView(updated, origin);
}

export async function deleteSatInvoiceForOwner(
  ownerUserId: string,
  invoiceId: string
): Promise<{ deletedInvoiceId: string }> {
  const invoice = await findSatInvoiceById(invoiceId);
  if (!invoice || invoice.owner_user_id !== ownerUserId) {
    throw new Error("No se encontró la factura SAT.");
  }
  if (invoice.storage_path) {
    await removeInvoiceFileFromStorage(invoice.storage_path);
  }
  await deleteSatInvoiceRow(invoice.id);
  return { deletedInvoiceId: invoice.id };
}

export async function listPublicTenantInvoicesForApp(
  app: ExternalBillingApp,
  externalTenantId: string,
  origin: string
): Promise<PublicTenantInvoice[]> {
  const contract = await findContractByAppAndTenant(
    app.id,
    externalTenantId.trim()
  );
  if (!contract) return [];
  const invoices = await listSatInvoicesByContract(contract.id);
  return invoices.map((inv) => ({
    id: inv.id,
    issue_date: inv.issue_date,
    period_month: inv.period_month,
    amount: inv.amount,
    currency: inv.currency,
    dte_number: inv.dte_number,
    project_label: inv.project_label || app.display_name,
    file_name: inv.file_name,
    download_url:
      inv.storage_path || inv.external_url
        ? buildInvoiceDownloadUrl(origin, inv.share_token)
        : "",
  }));
}

export interface ListTenantPaymentsDeps {
  findContract: typeof findContractByAppAndTenant;
  listEvents: typeof listMaintenanceEventsByContract;
  listInvoices: typeof listSatInvoicesByContract;
}

const defaultTenantPaymentsDeps: ListTenantPaymentsDeps = {
  findContract: findContractByAppAndTenant,
  listEvents: listMaintenanceEventsByContract,
  listInvoices: listSatInvoicesByContract,
};

/**
 * Returns the complete confirmed payment history for a SaaS tenant joined with
 * its Bosque SAT FEL invoices (Single Source of Truth for both payments and PDFs).
 */
export async function listPublicTenantPaymentsForApp(
  app: ExternalBillingApp,
  externalTenantId: string,
  origin: string,
  overrides?: Partial<ListTenantPaymentsDeps>
): Promise<PublicTenantPayment[]> {
  const deps: ListTenantPaymentsDeps = {
    ...defaultTenantPaymentsDeps,
    ...overrides,
  };
  const contract = await deps.findContract(app.id, externalTenantId.trim());
  if (!contract) return [];

  const [events, invoices] = await Promise.all([
    deps.listEvents(contract.id, 60),
    deps.listInvoices(contract.id),
  ]);

  const invoiceByEventId = new Map<string, SatInvoice>();
  const standaloneInvoices: SatInvoice[] = [];

  for (const inv of invoices) {
    if (inv.source_kind === "maintenance_event" && inv.source_record_id) {
      invoiceByEventId.set(inv.source_record_id, inv);
    } else {
      standaloneInvoices.push(inv);
    }
  }

  const payments: PublicTenantPayment[] = [];
  const confirmedEvents = events
    .filter((ev) => ev.kind === "payment_succeeded" && ev.status === "processed")
    .sort((a, b) => {
      const aHasInv = invoiceByEventId.has(a.id) ? 1 : 0;
      const bHasInv = invoiceByEventId.has(b.id) ? 1 : 0;
      if (aHasInv !== bHasInv) return bHasInv - aHasInv;
      return (
        Date.parse(a.processed_at || a.created_at) -
        Date.parse(b.processed_at || b.created_at)
      );
    });

  const seenIntentIds = new Set<string>();
  const seenInvoiceUrls = new Set<string>();

  for (const ev of confirmedEvents) {
    const cleanIntent = (ev.provider_intent_id || "").trim();
    const cleanRawUrl = (ev.invoice_url || "").trim();
    if (cleanIntent && seenIntentIds.has(cleanIntent)) continue;
    if (cleanRawUrl && seenInvoiceUrls.has(cleanRawUrl)) continue;
    if (cleanIntent) seenIntentIds.add(cleanIntent);
    if (cleanRawUrl) seenInvoiceUrls.add(cleanRawUrl);

    const inv = invoiceByEventId.get(ev.id);
    const invUrl = inv
      ? inv.storage_path || inv.external_url
        ? buildInvoiceDownloadUrl(origin, inv.share_token)
        : null
      : ev.invoice_url || null;

    payments.push({
      payment_id: ev.id,
      paid_at: ev.processed_at || ev.created_at,
      amount: ev.amount ?? contract.amount,
      currency:
        (ev.currency || contract.currency).toUpperCase() === "USD"
          ? "USD"
          : "GTQ",
      payment_method: "card",
      status: "paid",
      dte_number: inv?.dte_number || null,
      invoice_file_name: inv?.file_name || null,
      invoice_download_url: invUrl,
    });
  }

  for (const inv of standaloneInvoices) {
    const invUrl =
      inv.storage_path || inv.external_url
        ? buildInvoiceDownloadUrl(origin, inv.share_token)
        : null;
    payments.push({
      payment_id: `inv_${inv.id}`,
      paid_at: `${inv.issue_date}T12:00:00.000Z`,
      amount: inv.amount,
      currency: inv.currency,
      payment_method: "manual",
      status: "paid",
      dte_number: inv.dte_number || null,
      invoice_file_name: inv.file_name || null,
      invoice_download_url: invUrl,
    });
  }

  payments.sort((a, b) => Date.parse(b.paid_at) - Date.parse(a.paid_at));
  return payments;
}
