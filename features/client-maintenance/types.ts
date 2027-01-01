export const CLIENT_MAINTENANCE_STATUSES = [
  "trialing",
  "pending_activation",
  "active",
  "past_due",
  "cancelled",
] as const;
export type ClientMaintenanceStatus = (typeof CLIENT_MAINTENANCE_STATUSES)[number];

export const CLIENT_MAINTENANCE_STATUS_LABELS: Record<
  ClientMaintenanceStatus,
  string
> = {
  trialing: "En prueba",
  pending_activation: "Pendiente de activar",
  active: "Activo",
  past_due: "Atrasado",
  cancelled: "Cancelado",
};

export const CLIENT_MAINTENANCE_CURRENCIES = ["GTQ", "USD"] as const;
export type ClientMaintenanceCurrency =
  (typeof CLIENT_MAINTENANCE_CURRENCIES)[number];

export const CLIENT_MAINTENANCE_EVENT_KINDS = [
  "payment_succeeded",
  "payment_failed",
  "subscription_created",
  "subscription_cancelled",
  "ignored",
] as const;
export type ClientMaintenanceEventKind =
  (typeof CLIENT_MAINTENANCE_EVENT_KINDS)[number];

export const CLIENT_MAINTENANCE_EVENT_KIND_LABELS: Record<
  ClientMaintenanceEventKind,
  string
> = {
  payment_succeeded: "Pago confirmado",
  payment_failed: "Cobro fallido",
  subscription_created: "Suscripción creada",
  subscription_cancelled: "Suscripción cancelada",
  ignored: "Ignorado",
};

export const CLIENT_MAINTENANCE_EVENT_STATUSES = [
  "received",
  "processed",
  "ignored",
  "failed",
] as const;
export type ClientMaintenanceEventStatus =
  (typeof CLIENT_MAINTENANCE_EVENT_STATUSES)[number];

export const DEFAULT_MAINTENANCE_AMOUNT = 250;
export const DEFAULT_MAINTENANCE_INTERVAL_DAYS = 30;
export const DEFAULT_MAINTENANCE_CURRENCY: ClientMaintenanceCurrency = "GTQ";
export const DEFAULT_SAAS_TRIAL_DAYS = 14;

/**
 * Connected external multi-tenant SaaS application (never exposes `api_key_hash`).
 */
export interface ExternalBillingApp {
  id: string;
  owner_user_id: string;
  slug: string;
  display_name: string;
  default_amount: number;
  default_interval_days: number;
  default_currency: ClientMaintenanceCurrency;
  trial_days: number;
  is_invoiced: boolean;
  allowed_return_origin: string;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ExternalBillingAppRow extends ExternalBillingApp {
  api_key_hash: string;
}

export interface MaintenanceLatestPaymentSummary {
  event_id: string;
  paid_at: string;
  gross_amount: number;
  currency: string;
  gateway_fee: number | null;
  fel_fee: number | null;
  total_fees: number | null;
  net_amount: number | null;
  invoice_url: string;
  receipt_number: string;
  card_label: string;
  transaction_id: string | null;
  receivable_id: string | null;
  fee_recorded: boolean;
}

export interface MaintenanceRecurrenteAccountSnapshot {
  id: string;
  name: string;
  current_balance: number;
  currency: string;
}

/**
 * Public-safe DTO for a maintenance contract (never exposes `public_token_hash`).
 */
export interface ClientMaintenanceContract {
  id: string;
  owner_user_id: string;
  app_id: string | null;
  external_tenant_id: string;
  client_name: string;
  project_name: string;
  client_email: string;
  client_phone: string;
  client_nit: string;
  amount: number;
  billing_interval_days: number;
  currency: ClientMaintenanceCurrency;
  status: ClientMaintenanceStatus;
  is_invoiced: boolean;
  next_due_date: string;
  trial_ends_at: string | null;
  current_receivable_id: string | null;
  provider_subscription_id: string;
  provider_customer_id: string;
  allowed_return_origin: string;
  last_payment_at: string | null;
  last_payment_amount: number | null;
  consecutive_failures: number;
  notes: string;
  cancelled_at: string | null;
  created_at: string;
  updated_at: string;
  latest_payment?: MaintenanceLatestPaymentSummary | null;
  current_receivable_status?: string | null;
}

/**
 * Internal row representation including `public_token_hash` for constant-time token verification.
 */
export interface ClientMaintenanceContractRow extends ClientMaintenanceContract {
  public_token_hash: string;
}

export interface ClientMaintenanceEvent {
  id: string;
  contract_id: string | null;
  provider_event_id: string;
  provider_intent_id: string;
  event_type: string;
  kind: ClientMaintenanceEventKind;
  status: ClientMaintenanceEventStatus;
  amount: number | null;
  currency: string;
  transaction_id: string | null;
  receivable_id: string | null;
  invoice_url: string;
  error_message: string;
  created_at: string;
  processed_at: string | null;
  gateway_fee?: number | null;
  fel_fee?: number | null;
  total_fees?: number | null;
  net_amount?: number | null;
  receipt_number?: string;
  card_label?: string;
  fee_recorded?: boolean;
}

export interface ClientMaintenanceSummary {
  totalContracts: number;
  activeCount: number;
  trialingCount: number;
  expiredTrialCount?: number;
  pendingCount: number;
  pastDueCount: number;
  cancelledCount: number;
  recurring30dGtq: number;
  recurring30dUsd: number;
  nextDueDate: string | null;
  nextDueClient: string | null;
}

export interface ClientMaintenancePublicStatus {
  client_name: string;
  project_name: string;
  status: ClientMaintenanceStatus;
  amount: number;
  billing_interval_days: number;
  currency: ClientMaintenanceCurrency;
  next_due_date: string;
  last_payment_at: string | null;
}

export interface BillingHubTenantStatus extends ClientMaintenancePublicStatus {
  external_tenant_id: string;
  trial_ends_at: string | null;
  access_allowed: boolean;
}
