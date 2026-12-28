-- 049_unified_sat_invoices_and_contacts.sql
-- Unified SAT FEL invoice vault, private PDF/image storage bucket, client WhatsApp/NIT fields
-- across both Colibrí Finanzas SaaS and Client Maintenance / Billing Hub, and pending-FEL reminder support.

-- 1) Private Supabase Storage bucket for SAT FEL PDFs & images (10 MB max, service-role only)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'sat-fel-invoices',
  'sat-fel-invoices',
  false,
  10485760,
  array['application/pdf', 'image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do nothing;

-- 2) Client WhatsApp phone & NIT fields on both maintenance contracts and Colibrí SaaS subscriptions
alter table public.client_maintenance_contracts
  add column if not exists client_phone text not null default ''
    check (char_length(client_phone) <= 32),
  add column if not exists client_nit text not null default 'CF'
    check (char_length(client_nit) <= 32);

alter table public.finance_subscriptions
  add column if not exists customer_phone text not null default ''
    check (char_length(customer_phone) <= 32),
  add column if not exists customer_nit text not null default 'CF'
    check (char_length(customer_nit) <= 32);

-- 3) Unified SAT FEL invoices ledger across Colibrí SaaS, connected SaaS apps, maintenance, and manual invoices
create table if not exists public.sat_invoices (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  source_kind text not null
    check (source_kind in ('colibri_card', 'colibri_transfer', 'maintenance_event', 'manual')),
  source_record_id uuid,
  contract_id uuid references public.client_maintenance_contracts(id) on delete set null,
  saas_user_id uuid references auth.users(id) on delete set null,
  transaction_id uuid references public.finance_transactions(id) on delete set null,
  invoice_source text not null default 'subscription'
    check (invoice_source in ('subscription', 'development', 'other')),
  client_name text not null check (char_length(trim(client_name)) between 1 and 140),
  client_email text not null default '' check (char_length(client_email) <= 254),
  client_phone text not null default '' check (char_length(client_phone) <= 32),
  client_nit text not null default 'CF' check (char_length(client_nit) <= 32),
  project_label text not null default '' check (char_length(project_label) <= 160),
  period_month text not null check (period_month ~ '^\d{4}-\d{2}$'),
  issue_date date not null,
  amount numeric(12,2) not null check (amount > 0),
  currency text not null default 'GTQ' check (currency in ('GTQ', 'USD')),
  dte_number text not null default '' check (char_length(dte_number) <= 120),
  external_url text not null default '' check (char_length(external_url) <= 1000),
  storage_path text not null default '' check (char_length(storage_path) <= 400),
  file_name text not null default '' check (char_length(file_name) <= 200),
  mime_type text not null default '' check (char_length(mime_type) <= 80),
  share_token text not null unique check (char_length(share_token) between 24 and 128),
  delivered_via_whatsapp_at timestamptz,
  delivered_via_email_at timestamptz,
  notes text not null default '' check (char_length(notes) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.sat_invoices is
  'Unified archive of SAT FEL invoices (uploaded PDFs/images or external FEL links) across Colibrí Finanzas SaaS, connected external SaaS apps, direct maintenance, and manual services. Service-role only.';

create unique index if not exists uq_sat_invoices_source_record
  on public.sat_invoices (source_kind, source_record_id)
  where source_record_id is not null;

create index if not exists idx_sat_invoices_owner_period
  on public.sat_invoices (owner_user_id, period_month desc, issue_date desc);

create index if not exists idx_sat_invoices_contract
  on public.sat_invoices (contract_id, issue_date desc)
  where contract_id is not null;

create index if not exists idx_sat_invoices_saas_user
  on public.sat_invoices (saas_user_id, issue_date desc)
  where saas_user_id is not null;

create index if not exists idx_sat_invoices_tx
  on public.sat_invoices (transaction_id)
  where transaction_id is not null;

create trigger trg_sat_invoices_updated_at
  before update on public.sat_invoices
  for each row execute function public.set_finance_saas_updated_at();

alter table public.sat_invoices enable row level security;
revoke all on table public.sat_invoices from anon;
revoke all on table public.sat_invoices from authenticated;

-- 4) Extend finance_reminder_log.target_kind with sat_pending_fel
do $$
declare
  v_con text;
begin
  for v_con in
    select conname
    from pg_constraint
    where conrelid = 'public.finance_reminder_log'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%target_kind%'
  loop
    execute format('alter table public.finance_reminder_log drop constraint %I', v_con);
  end loop;
end
$$;

alter table public.finance_reminder_log
  add constraint finance_reminder_log_target_kind_check
  check (
    target_kind in (
      'card_payment',
      'card_cutoff',
      'card_overlimit_pre_cutoff',
      'recurring_due',
      'debt_due',
      'weekly_recurring_digest',
      'receivable_due',
      'saas_renewal_reminder',
      'saas_pending_proof_sla',
      'saas_auto_renew_notice',
      'sat_tax_declaration',
      'sat_pending_fel'
    )
  );
