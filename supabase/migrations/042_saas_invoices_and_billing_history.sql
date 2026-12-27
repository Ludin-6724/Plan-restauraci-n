-- 042_saas_invoices_and_billing_history.sql
-- Adds SAT FEL invoice URL tracking, deterministic internal receipt numbers,
-- Recurrente intent ID storage (for async FEL URL lookup), and query indexes
-- for both Owner Admin Console and Customer Billing History.

-- 1) Billing events (Recurrente / external card charges)
alter table public.finance_billing_events
  add column if not exists provider_intent_id text not null default '',
  add column if not exists tax_invoice_url text not null default '',
  add column if not exists receipt_number text not null default '';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'finance_billing_events_provider_intent_id_check'
  ) then
    alter table public.finance_billing_events
      add constraint finance_billing_events_provider_intent_id_check
      check (char_length(provider_intent_id) <= 160);
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'finance_billing_events_tax_invoice_url_check'
  ) then
    alter table public.finance_billing_events
      add constraint finance_billing_events_tax_invoice_url_check
      check (char_length(tax_invoice_url) <= 500);
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'finance_billing_events_receipt_number_check'
  ) then
    alter table public.finance_billing_events
      add constraint finance_billing_events_receipt_number_check
      check (char_length(receipt_number) <= 80);
  end if;
end $$;

create index if not exists idx_finance_billing_events_created_desc
  on public.finance_billing_events (created_at desc);

create index if not exists idx_finance_billing_events_user_status_created
  on public.finance_billing_events (user_id, status, created_at desc)
  where user_id is not null;

-- 2) Bank transfer payment proofs (internal receipt numbers + optional SAT FEL URL)
alter table public.finance_payment_proofs
  add column if not exists tax_invoice_url text not null default '',
  add column if not exists receipt_number text not null default '';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'finance_payment_proofs_tax_invoice_url_check'
  ) then
    alter table public.finance_payment_proofs
      add constraint finance_payment_proofs_tax_invoice_url_check
      check (char_length(tax_invoice_url) <= 500);
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'finance_payment_proofs_receipt_number_check'
  ) then
    alter table public.finance_payment_proofs
      add constraint finance_payment_proofs_receipt_number_check
      check (char_length(receipt_number) <= 80);
  end if;
end $$;
