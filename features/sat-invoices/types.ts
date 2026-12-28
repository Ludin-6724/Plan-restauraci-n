export const SAT_INVOICE_SOURCE_KINDS = [
  "colibri_card",
  "colibri_transfer",
  "maintenance_event",
  "manual",
] as const;
export type SatInvoiceSourceKind = (typeof SAT_INVOICE_SOURCE_KINDS)[number];

export const SAT_INVOICE_SOURCE_KIND_LABELS: Record<
  SatInvoiceSourceKind,
  string
> = {
  colibri_card: "Colibrí (Tarjeta)",
  colibri_transfer: "Colibrí (Transferencia)",
  maintenance_event: "SaaS / Mantenimiento",
  manual: "Factura manual",
};

export const SAT_INVOICE_CATEGORIES = [
  "subscription",
  "development",
  "other",
] as const;
export type SatInvoiceCategory = (typeof SAT_INVOICE_CATEGORIES)[number];

export interface SatInvoice {
  id: string;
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
  delivered_via_whatsapp_at: string | null;
  delivered_via_email_at: string | null;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface SatInvoiceAdminView extends SatInvoice {
  download_url: string;
}

export interface PendingFelPaymentItem {
  key: string;
  source_kind: Exclude<SatInvoiceSourceKind, "manual">;
  source_record_id: string;
  contract_id: string | null;
  saas_user_id: string | null;
  transaction_id: string | null;
  invoice_source: SatInvoiceCategory;
  client_name: string;
  client_email: string;
  client_phone: string;
  client_nit: string;
  project_label: string;
  issue_date: string;
  period_month: string;
  amount: number;
  currency: "GTQ" | "USD";
  existing_external_url: string;
  reference: string;
}

export interface SatInvoicesDashboard {
  periodMonth: string;
  invoices: SatInvoiceAdminView[];
  pendingPayments: PendingFelPaymentItem[];
  summary: {
    invoiceCount: number;
    totalInvoicedGtq: number;
    totalInvoicedUsd: number;
    estimatedTaxGtq: number;
    taxRatePct: number;
    pendingFelCount: number;
    deliveredCount: number;
    satTaxEnabled: boolean;
  };
}

export interface PublicTenantInvoice {
  id: string;
  issue_date: string;
  period_month: string;
  amount: number;
  currency: "GTQ" | "USD";
  dte_number: string;
  project_label: string;
  file_name: string;
  download_url: string;
}

export interface PublicTenantPayment {
  payment_id: string;
  paid_at: string;
  amount: number;
  currency: "GTQ" | "USD";
  payment_method: "card" | "manual";
  status: "paid";
  dte_number: string | null;
  invoice_file_name: string | null;
  invoice_download_url: string | null;
}
