-- 036_finance_saas_subscriptions_and_proofs.sql
-- Multi-tenant Colibrí Finanzas SaaS tables:
-- 1) public.finance_subscriptions: server-managed trial/provisional/paid access and monthly AI quotas (SELECT-only RLS for authenticated).
-- 2) public.finance_payment_proofs: bank transfer receipts validated via OCR with unique normalized_reference_hash anti-replay protection.
-- 3) Owner bank transfer instructions columns on public.finance_preferences.

create or replace function public.set_finance_saas_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- 1) Per-customer SaaS subscription & AI quota configuration
create table if not exists public.finance_subscriptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  plan_code text not null default 'trial'
    check (plan_code in ('trial', 'founder', 'standard', 'suspended')),
  status text not null default 'trialing'
    check (status in ('trialing', 'pending_verification', 'active', 'past_due', 'cancelled')),
  price_gtq numeric(10,2) not null default 49.00 check (price_gtq >= 0),
  trial_ends_at timestamptz not null,
  current_period_end timestamptz,
  provisional_until timestamptz,
  monthly_chat_limit integer not null default 30 check (monthly_chat_limit >= 0),
  monthly_ocr_limit integer not null default 5 check (monthly_ocr_limit >= 0),
  monthly_coach_limit integer not null default 4 check (monthly_coach_limit >= 0),
  customer_email text not null default '' check (char_length(customer_email) <= 320),
  customer_name text not null default '' check (char_length(customer_name) <= 160),
  owner_receivable_id uuid references public.finance_receivables(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.finance_subscriptions is
  'Server-managed Colibri Finanzas SaaS subscriptions and monthly AI quota caps. End users have SELECT-only RLS access to their own row.';

create index if not exists idx_finance_subscriptions_status_period
  on public.finance_subscriptions (status, current_period_end);

create index if not exists idx_finance_subscriptions_owner_receivable
  on public.finance_subscriptions (owner_receivable_id)
  where owner_receivable_id is not null;

drop trigger if exists trg_finance_subscriptions_updated_at on public.finance_subscriptions;
create trigger trg_finance_subscriptions_updated_at
  before update on public.finance_subscriptions
  for each row execute function public.set_finance_saas_updated_at();

alter table public.finance_subscriptions enable row level security;
revoke all on table public.finance_subscriptions from anon;
revoke all on table public.finance_subscriptions from authenticated;
grant select on table public.finance_subscriptions to authenticated;

drop policy if exists "finance_subscriptions_select_own" on public.finance_subscriptions;
create policy "finance_subscriptions_select_own"
  on public.finance_subscriptions
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

-- 2) Bank transfer payment proofs with anti-replay unique reference hash
create table if not exists public.finance_payment_proofs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  bank_name text not null default '' check (char_length(bank_name) <= 120),
  amount_gtq numeric(12,2) not null check (amount_gtq > 0),
  transfer_date date,
  reference_number text not null check (char_length(trim(reference_number)) between 2 and 120),
  normalized_reference_hash text not null unique,
  ocr_confidence text not null default 'medium'
    check (ocr_confidence in ('high', 'medium', 'low', 'manual')),
  ocr_summary text not null default '' check (char_length(ocr_summary) <= 500),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected')),
  reviewed_at timestamptz,
  notes text not null default '' check (char_length(notes) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.finance_payment_proofs is
  'Bank transfer receipts submitted by SaaS customers and verified by OCR + owner review. Unique normalized_reference_hash blocks replay.';

create index if not exists idx_finance_payment_proofs_user_created
  on public.finance_payment_proofs (user_id, created_at desc);

create index if not exists idx_finance_payment_proofs_status_created
  on public.finance_payment_proofs (status, created_at desc);

drop trigger if exists trg_finance_payment_proofs_updated_at on public.finance_payment_proofs;
create trigger trg_finance_payment_proofs_updated_at
  before update on public.finance_payment_proofs
  for each row execute function public.set_finance_saas_updated_at();

alter table public.finance_payment_proofs enable row level security;
revoke all on table public.finance_payment_proofs from anon;
revoke all on table public.finance_payment_proofs from authenticated;
grant select on table public.finance_payment_proofs to authenticated;

drop policy if exists "finance_payment_proofs_select_own" on public.finance_payment_proofs;
create policy "finance_payment_proofs_select_own"
  on public.finance_payment_proofs
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

-- 3) Owner bank transfer configuration columns on finance_preferences
alter table public.finance_preferences
  add column if not exists saas_bank_name text not null default '',
  add column if not exists saas_bank_account_type text not null default 'Monetaria',
  add column if not exists saas_bank_account_number text not null default '',
  add column if not exists saas_bank_account_holder text not null default '',
  add column if not exists saas_founder_price_gtq numeric(10,2) not null default 49.00;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'finance_preferences_saas_founder_price_gtq_check'
  ) then
    alter table public.finance_preferences
      add constraint finance_preferences_saas_founder_price_gtq_check
      check (saas_founder_price_gtq >= 0);
  end if;
end $$;
