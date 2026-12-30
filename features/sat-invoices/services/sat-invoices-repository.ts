import "server-only";
import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import type {
  PendingFelPaymentItem,
  SatInvoice,
  SatInvoiceCategory,
  SatInvoiceSourceKind,
} from "../types";
import {
  extensionForInvoiceMime,
  type AllowedSatInvoiceMime,
} from "../utils/sat-invoice-rules";

export const SAT_FEL_BUCKET = "sat-fel-invoices";

export function generateInvoiceShareToken(): string {
  return `fel_${randomBytes(28).toString("base64url")}`;
}

function mapSatInvoice(row: Record<string, unknown>): SatInvoice {
  const rawKind = String(row.source_kind ?? "manual");
  const source_kind: SatInvoiceSourceKind =
    rawKind === "colibri_card" ||
    rawKind === "colibri_transfer" ||
    rawKind === "maintenance_event"
      ? rawKind
      : "manual";

  const rawCat = String(row.invoice_source ?? "subscription");
  const invoice_source: SatInvoiceCategory =
    rawCat === "development" || rawCat === "other" ? rawCat : "subscription";

  const rawCur = String(row.currency ?? "GTQ").toUpperCase();

  return {
    id: String(row.id),
    owner_user_id: String(row.owner_user_id),
    source_kind,
    source_record_id:
      typeof row.source_record_id === "string" ? row.source_record_id : null,
    contract_id: typeof row.contract_id === "string" ? row.contract_id : null,
    saas_user_id:
      typeof row.saas_user_id === "string" ? row.saas_user_id : null,
    transaction_id:
      typeof row.transaction_id === "string" ? row.transaction_id : null,
    invoice_source,
    client_name: String(row.client_name ?? ""),
    client_email: String(row.client_email ?? ""),
    client_phone: String(row.client_phone ?? ""),
    client_nit: String(row.client_nit ?? "CF") || "CF",
    project_label: String(row.project_label ?? ""),
    period_month: String(row.period_month ?? ""),
    issue_date: String(row.issue_date ?? ""),
    amount: Number(row.amount ?? 0),
    currency: rawCur === "USD" ? "USD" : "GTQ",
    dte_number: String(row.dte_number ?? ""),
    external_url: String(row.external_url ?? ""),
    storage_path: String(row.storage_path ?? ""),
    file_name: String(row.file_name ?? ""),
    mime_type: String(row.mime_type ?? ""),
    share_token: String(row.share_token ?? ""),
    delivered_via_whatsapp_at:
      typeof row.delivered_via_whatsapp_at === "string"
        ? row.delivered_via_whatsapp_at
        : null,
    delivered_via_email_at:
      typeof row.delivered_via_email_at === "string"
        ? row.delivered_via_email_at
        : null,
    notes: String(row.notes ?? ""),
    created_at: String(row.created_at ?? ""),
    updated_at: String(row.updated_at ?? ""),
  };
}

export async function uploadInvoiceFileToStorage(params: {
  ownerUserId: string;
  periodMonth: string;
  bytes: Uint8Array;
  mimeType: AllowedSatInvoiceMime;
}): Promise<string> {
  const ext = extensionForInvoiceMime(params.mimeType);
  const path = `${params.ownerUserId}/${params.periodMonth}/${randomUUID()}.${ext}`;
  const admin = createAdminClient();
  const { error } = await admin.storage
    .from(SAT_FEL_BUCKET)
    .upload(path, params.bytes, {
      contentType: params.mimeType,
      upsert: false,
    });

  if (error) {
    throw new Error(`No se pudo subir el archivo FEL a Storage: ${error.message}`);
  }
  return path;
}

export async function removeInvoiceFileFromStorage(
  storagePath: string
): Promise<void> {
  const clean = storagePath.trim();
  if (!clean) return;
  const admin = createAdminClient();
  await admin.storage.from(SAT_FEL_BUCKET).remove([clean]).catch(() => undefined);
}

export async function createSignedInvoiceDownloadUrl(
  storagePath: string,
  expiresSeconds = 60
): Promise<string | null> {
  const clean = storagePath.trim();
  if (!clean) return null;
  const admin = createAdminClient();
  const { data, error } = await admin.storage
    .from(SAT_FEL_BUCKET)
    .createSignedUrl(clean, expiresSeconds);

  if (error || !data?.signedUrl) return null;
  return data.signedUrl;
}

export async function insertSatInvoice(input: {
  owner_user_id: string;
  source_kind: SatInvoiceSourceKind;
  source_record_id: string | null;
  contract_id: string | null;
  saas_user_id: string | null;
  transaction_id: string | null;
  invoice_source: SatInvoiceCategory;
  client_name: string;
  client_email: string;
  client_phone: string;
  client_nit: string;
  project_label: string;
  period_month: string;
  issue_date: string;
  amount: number;
  currency: "GTQ" | "USD";
  dte_number: string;
  external_url: string;
  storage_path: string;
  file_name: string;
  mime_type: string;
  share_token: string;
  notes: string;
}): Promise<SatInvoice> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("sat_invoices")
    .insert(input)
    .select("*")
    .single();

  if (error || !data) {
    if (error?.code === "23505") {
      throw new Error("Este pago ya tiene una factura SAT registrada.");
    }
    throw new Error(
      `No se pudo guardar la factura SAT: ${error?.message ?? "error"}`
    );
  }
  return mapSatInvoice(data as Record<string, unknown>);
}

export async function updateSatInvoiceRow(
  invoiceId: string,
  patch: Partial<{
    client_phone: string;
    client_nit: string;
    client_email: string;
    dte_number: string;
    external_url: string;
    notes: string;
    delivered_via_whatsapp_at: string;
    delivered_via_email_at: string;
  }>
): Promise<SatInvoice> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("sat_invoices")
    .update(patch)
    .eq("id", invoiceId)
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(
      `No se pudo actualizar la factura SAT: ${error?.message ?? "error"}`
    );
  }
  return mapSatInvoice(data as Record<string, unknown>);
}

export async function deleteSatInvoiceRow(invoiceId: string): Promise<void> {
  const admin = createAdminClient();
  const { error } = await admin.from("sat_invoices").delete().eq("id", invoiceId);
  if (error) {
    throw new Error(`No se pudo eliminar la factura SAT: ${error.message}`);
  }
}

export async function findSatInvoiceById(
  invoiceId: string
): Promise<SatInvoice | null> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("sat_invoices")
    .select("*")
    .eq("id", invoiceId)
    .maybeSingle();

  if (error || !data) return null;
  return mapSatInvoice(data as Record<string, unknown>);
}

export async function findSatInvoiceByShareToken(
  rawToken: string
): Promise<SatInvoice | null> {
  const trimmed = rawToken.trim();
  if (trimmed.length < 24 || trimmed.length > 128) return null;
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("sat_invoices")
    .select("*")
    .eq("share_token", trimmed)
    .maybeSingle();

  if (error || !data) return null;
  const invoice = mapSatInvoice(data as Record<string, unknown>);
  const expectedBuf = Buffer.from(invoice.share_token, "utf8");
  const candidateBuf = Buffer.from(trimmed, "utf8");
  if (
    expectedBuf.length !== candidateBuf.length ||
    !timingSafeEqual(expectedBuf, candidateBuf)
  ) {
    return null;
  }
  return invoice;
}

export async function listSatInvoicesByOwner(
  ownerUserId: string,
  periodMonth?: string
): Promise<SatInvoice[]> {
  const admin = createAdminClient();
  let query = admin
    .from("sat_invoices")
    .select("*")
    .eq("owner_user_id", ownerUserId)
    .order("issue_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(120);

  if (periodMonth && /^\d{4}-\d{2}$/.test(periodMonth)) {
    query = query.eq("period_month", periodMonth);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(`No se pudieron cargar las facturas SAT: ${error.message}`);
  }
  return (data ?? []).map((r) => mapSatInvoice(r as Record<string, unknown>));
}

export async function listSatInvoicesByContract(
  contractId: string
): Promise<SatInvoice[]> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("sat_invoices")
    .select("*")
    .eq("contract_id", contractId)
    .order("issue_date", { ascending: false })
    .limit(60);

  if (error) {
    throw new Error(`Could not load contract invoices: ${error.message}`);
  }
  return (data ?? []).map((r) => mapSatInvoice(r as Record<string, unknown>));
}

export async function listSatInvoicesBySaasUser(
  saasUserId: string
): Promise<SatInvoice[]> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("sat_invoices")
    .select("*")
    .eq("saas_user_id", saasUserId)
    .order("issue_date", { ascending: false })
    .limit(60);

  if (error) return [];
  return (data ?? []).map((r) => mapSatInvoice(r as Record<string, unknown>));
}

/**
 * Lists confirmed payments across Colibrí Finanzas SaaS (card + approved transfers)
 * and external SaaS / maintenance contracts that do NOT yet have an archived `sat_invoices` row.
 */
export async function listPendingFelPaymentsForOwner(
  ownerUserId: string,
  periodMonth?: string
): Promise<PendingFelPaymentItem[]> {
  const admin = createAdminClient();

  const [existingInvRes, maintEventsRes, contractsRes, colibriCardRes, colibriProofsRes, subsRes] =
    await Promise.all([
      admin
        .from("sat_invoices")
        .select("source_kind, source_record_id")
        .eq("owner_user_id", ownerUserId)
        .not("source_record_id", "is", null),
      admin
        .from("client_maintenance_events")
        .select(
          "id, contract_id, provider_intent_id, event_type, amount, currency, transaction_id, invoice_url, created_at"
        )
        .eq("kind", "payment_succeeded")
        .eq("status", "processed")
        .order("created_at", { ascending: false })
        .limit(80),
      admin
        .from("client_maintenance_contracts")
        .select(
          "id, owner_user_id, client_name, project_name, client_email, client_phone, client_nit, amount, currency"
        )
        .eq("owner_user_id", ownerUserId),
      admin
        .from("finance_billing_events")
        .select(
          "id, user_id, customer_email, provider_intent_id, event_type, amount_gtq, currency, tax_invoice_url, receipt_number, created_at"
        )
        .in("status", ["processed", "claimed"])
        .order("created_at", { ascending: false })
        .limit(80),
      admin
        .from("finance_payment_proofs")
        .select(
          "id, user_id, amount_gtq, reference_number, bank_name, tax_invoice_url, receipt_number, reviewed_at, created_at"
        )
        .eq("status", "approved")
        .order("created_at", { ascending: false })
        .limit(80),
      admin
        .from("finance_subscriptions")
        .select("user_id, customer_name, customer_email, customer_phone, customer_nit"),
    ]);

  const linkedSet = new Set<string>();
  for (const row of (existingInvRes.data ?? []) as Array<Record<string, unknown>>) {
    linkedSet.add(`${row.source_kind}:${row.source_record_id}`);
  }

  const contractMap = new Map<string, Record<string, unknown>>();
  for (const c of (contractsRes.data ?? []) as Array<Record<string, unknown>>) {
    contractMap.set(String(c.id), c);
  }

  const subMap = new Map<string, Record<string, unknown>>();
  for (const s of (subsRes.data ?? []) as Array<Record<string, unknown>>) {
    subMap.set(String(s.user_id), s);
  }

  const items: PendingFelPaymentItem[] = [];

  // 1) Maintenance & external SaaS card payments (oldest-first so canonical event wins if duplicates ever existed)
  const seenMaintIntents = new Set<string>();
  const seenMaintInvoiceUrls = new Set<string>();
  const maintEventsAsc = [
    ...((maintEventsRes.data ?? []) as Array<Record<string, unknown>>),
  ].reverse();
  for (const ev of maintEventsAsc) {
    const id = String(ev.id);
    const contractId = typeof ev.contract_id === "string" ? ev.contract_id : null;
    const contract = contractId ? contractMap.get(contractId) : undefined;
    if (!contract) continue; // belongs to another owner or deleted without contract

    const intentKey = String(ev.provider_intent_id ?? "").trim();
    const invoiceUrlKey = String(ev.invoice_url ?? "").trim();
    if (intentKey && seenMaintIntents.has(`${contractId}:${intentKey}`)) continue;
    if (invoiceUrlKey && seenMaintInvoiceUrls.has(`${contractId}:${invoiceUrlKey}`)) {
      continue;
    }
    if (intentKey) seenMaintIntents.add(`${contractId}:${intentKey}`);
    if (invoiceUrlKey) seenMaintInvoiceUrls.add(`${contractId}:${invoiceUrlKey}`);

    if (linkedSet.has(`maintenance_event:${id}`)) continue;

    const issueDate = String(ev.created_at ?? "").slice(0, 10);
    const pMonth = issueDate.slice(0, 7);
    if (periodMonth && /^\d{4}-\d{2}$/.test(periodMonth) && pMonth !== periodMonth) {
      continue;
    }

    const amount = Number(ev.amount ?? contract.amount ?? 0);
    if (amount <= 0) continue;

    items.push({
      key: `maintenance_event:${id}`,
      source_kind: "maintenance_event",
      source_record_id: id,
      contract_id: contractId,
      saas_user_id: null,
      transaction_id:
        typeof ev.transaction_id === "string" ? ev.transaction_id : null,
      invoice_source: "development",
      client_name: String(contract.client_name ?? "Cliente"),
      client_email: String(contract.client_email ?? ""),
      client_phone: String(contract.client_phone ?? ""),
      client_nit: String(contract.client_nit ?? "CF") || "CF",
      project_label: String(contract.project_name ?? "Mantenimiento"),
      issue_date: issueDate,
      period_month: pMonth,
      amount,
      currency:
        String(ev.currency ?? contract.currency ?? "GTQ").toUpperCase() === "USD"
          ? "USD"
          : "GTQ",
      existing_external_url: invoiceUrlKey,
      reference: String(ev.event_type ?? "Recurrente"),
    });
  }

  // 2) Colibrí Finanzas card payments
  const successEventTypes = new Set([
    "payment_intent.succeeded",
    "intent.succeeded",
    "subscription.payment_succeeded",
    "checkout.completed",
  ]);
  const seenCardIntents = new Set<string>();
  const seenCardInvoiceUrls = new Set<string>();
  const colibriCardAsc = [
    ...((colibriCardRes.data ?? []) as Array<Record<string, unknown>>),
  ].reverse();
  for (const ev of colibriCardAsc) {
    const eventType = String(ev.event_type ?? "").toLowerCase();
    if (!successEventTypes.has(eventType)) continue;
    const id = String(ev.id);

    const intentKey = String(ev.provider_intent_id ?? "").trim();
    const invoiceUrlKey = String(ev.tax_invoice_url ?? "").trim();
    if (intentKey && seenCardIntents.has(intentKey)) continue;
    if (invoiceUrlKey && seenCardInvoiceUrls.has(invoiceUrlKey)) continue;
    if (intentKey) seenCardIntents.add(intentKey);
    if (invoiceUrlKey) seenCardInvoiceUrls.add(invoiceUrlKey);

    if (linkedSet.has(`colibri_card:${id}`)) continue;

    const issueDate = String(ev.created_at ?? "").slice(0, 10);
    const pMonth = issueDate.slice(0, 7);
    if (periodMonth && /^\d{4}-\d{2}$/.test(periodMonth) && pMonth !== periodMonth) {
      continue;
    }

    const amount = Number(ev.amount_gtq ?? 0);
    if (amount <= 0) continue;

    const uid = typeof ev.user_id === "string" ? ev.user_id : null;
    const sub = uid ? subMap.get(uid) : undefined;
    const email = String(sub?.customer_email ?? ev.customer_email ?? "");

    items.push({
      key: `colibri_card:${id}`,
      source_kind: "colibri_card",
      source_record_id: id,
      contract_id: null,
      saas_user_id: uid,
      transaction_id: null,
      invoice_source: "subscription",
      client_name: String(sub?.customer_name ?? (email || "Suscriptor Colibrí")),
      client_email: email,
      client_phone: String(sub?.customer_phone ?? ""),
      client_nit: String(sub?.customer_nit ?? "CF") || "CF",
      project_label: "Colibrí Finanzas (Tarjeta)",
      issue_date: issueDate,
      period_month: pMonth,
      amount,
      currency: "GTQ",
      existing_external_url: String(ev.tax_invoice_url ?? ""),
      reference: String(ev.receipt_number || eventType),
    });
  }

  // 3) Colibrí Finanzas approved bank transfer proofs
  for (const pr of (colibriProofsRes.data ?? []) as Array<Record<string, unknown>>) {
    const id = String(pr.id);
    if (linkedSet.has(`colibri_transfer:${id}`)) continue;

    const dateIso = String(pr.reviewed_at ?? pr.created_at ?? "");
    const issueDate = dateIso.slice(0, 10);
    const pMonth = issueDate.slice(0, 7);
    if (periodMonth && /^\d{4}-\d{2}$/.test(periodMonth) && pMonth !== periodMonth) {
      continue;
    }

    const amount = Number(pr.amount_gtq ?? 0);
    if (amount <= 0) continue;

    const uid = typeof pr.user_id === "string" ? pr.user_id : null;
    const sub = uid ? subMap.get(uid) : undefined;
    const email = String(sub?.customer_email ?? "");

    items.push({
      key: `colibri_transfer:${id}`,
      source_kind: "colibri_transfer",
      source_record_id: id,
      contract_id: null,
      saas_user_id: uid,
      transaction_id: null,
      invoice_source: "subscription",
      client_name: String(sub?.customer_name ?? (email || "Suscriptor Colibrí")),
      client_email: email,
      client_phone: String(sub?.customer_phone ?? ""),
      client_nit: String(sub?.customer_nit ?? "CF") || "CF",
      project_label: `Colibrí Finanzas (${String(pr.bank_name || "Transferencia")})`,
      issue_date: issueDate,
      period_month: pMonth,
      amount,
      currency: "GTQ",
      existing_external_url: String(pr.tax_invoice_url ?? ""),
      reference: String(pr.receipt_number || pr.reference_number || "Transferencia"),
    });
  }

  items.sort((a, b) => b.issue_date.localeCompare(a.issue_date));
  return items;
}
