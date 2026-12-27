-- 044_finance_sat_tax_and_invoicing.sql
-- Adds Guatemala SAT monthly tax declaration workflow, invoiced-only revenue tracking,
-- and dedicated Recurrente gateway holding account routing:
-- 1) Extends `public.finance_transactions` with `is_invoiced`, `invoice_source`, `invoice_reference`.
-- 2) Extends `public.finance_receivables` with `is_invoiced`, `invoice_source`.
-- 3) Extends `public.finance_preferences` with SAT tax settings (`pequeno_contribuyente` 5% default,
--    `recurrente_invoice_mode` = `all_card_charges` default, `recurrente_holding_account_id`).
-- 4) Creates `public.finance_sat_declarations` (monthly declaration ledger with owner RLS).
-- 5) Extends `public.finance_reminder_log.target_kind` with `sat_tax_declaration`.

-- 1) Invoiced income metadata on finance_transactions
alter table public.finance_transactions
  add column if not exists is_invoiced boolean not null default false,
  add column if not exists invoice_source text not null default '',
  add column if not exists invoice_reference text not null default '';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'finance_transactions_invoice_source_check'
  ) then
    alter table public.finance_transactions
      add constraint finance_transactions_invoice_source_check
      check (invoice_source in ('', 'subscription', 'development', 'other'));
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'finance_transactions_invoice_reference_len_check'
  ) then
    alter table public.finance_transactions
      add constraint finance_transactions_invoice_reference_len_check
      check (char_length(invoice_reference) <= 240);
  end if;
end $$;

create index if not exists idx_finance_tx_user_invoiced_date
  on public.finance_transactions (user_id, tx_date desc)
  where is_invoiced = true and tx_type = 'income';

-- 2) Invoiced defaults on finance_receivables
alter table public.finance_receivables
  add column if not exists is_invoiced boolean not null default false,
  add column if not exists invoice_source text not null default '';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'finance_receivables_invoice_source_check'
  ) then
    alter table public.finance_receivables
      add constraint finance_receivables_invoice_source_check
      check (invoice_source in ('', 'subscription', 'development', 'other'));
  end if;
end $$;

-- 3) SAT tax & Recurrente holding account settings on finance_preferences
alter table public.finance_preferences
  add column if not exists sat_tax_enabled boolean not null default false,
  add column if not exists sat_tax_regime text not null default 'pequeno_contribuyente',
  add column if not exists sat_tax_rate_pct numeric(5,2) not null default 5.00,
  add column if not exists sat_reminder_days integer[] not null default '{25,28,31}',
  add column if not exists recurrente_holding_account_id uuid references public.finance_accounts(id) on delete set null,
  add column if not exists recurrente_invoice_mode text not null default 'all_card_charges';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'finance_preferences_sat_tax_regime_check'
  ) then
    alter table public.finance_preferences
      add constraint finance_preferences_sat_tax_regime_check
      check (sat_tax_regime in ('pequeno_contribuyente', 'regimen_general', 'opcional_simplificado', 'custom'));
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'finance_preferences_sat_tax_rate_pct_check'
  ) then
    alter table public.finance_preferences
      add constraint finance_preferences_sat_tax_rate_pct_check
      check (sat_tax_rate_pct >= 0 and sat_tax_rate_pct <= 50);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'finance_preferences_recurrente_invoice_mode_check'
  ) then
    alter table public.finance_preferences
      add constraint finance_preferences_recurrente_invoice_mode_check
      check (recurrente_invoice_mode in ('only_with_fel', 'all_card_charges'));
  end if;
end $$;

create index if not exists idx_finance_preferences_sat_enabled
  on public.finance_preferences (user_id)
  where sat_tax_enabled = true;

-- 4) Monthly SAT declarations ledger
create table if not exists public.finance_sat_declarations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  period_month text not null check (period_month ~ '^\d{4}-\d{2}$'),
  invoiced_subscriptions_gtq numeric(14,2) not null default 0 check (invoiced_subscriptions_gtq >= 0),
  invoiced_developments_gtq numeric(14,2) not null default 0 check (invoiced_developments_gtq >= 0),
  invoiced_other_gtq numeric(14,2) not null default 0 check (invoiced_other_gtq >= 0),
  total_invoiced_gtq numeric(14,2) not null default 0 check (total_invoiced_gtq >= 0),
  tax_rate_pct numeric(5,2) not null default 5.00 check (tax_rate_pct >= 0 and tax_rate_pct <= 50),
  estimated_tax_gtq numeric(14,2) not null default 0 check (estimated_tax_gtq >= 0),
  paid_tax_gtq numeric(14,2) check (paid_tax_gtq is null or paid_tax_gtq >= 0),
  status text not null default 'pending'
    check (status in ('pending', 'declared', 'paid')),
  sat_form_reference text not null default '' check (char_length(sat_form_reference) <= 120),
  declared_at timestamptz,
  tax_tx_id uuid references public.finance_transactions(id) on delete set null,
  notes text not null default '' check (char_length(notes) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, period_month)
);

comment on table public.finance_sat_declarations is
  'Monthly Guatemala SAT tax declaration ledger per user (tracks invoiced subscriptions + developments, estimated tax, declaration status, and optional linked payment tx).';

create index if not exists idx_finance_sat_declarations_user_period
  on public.finance_sat_declarations (user_id, period_month desc);

drop trigger if exists trg_finance_sat_declarations_updated_at on public.finance_sat_declarations;
create trigger trg_finance_sat_declarations_updated_at
  before update on public.finance_sat_declarations
  for each row execute function public.set_finance_saas_updated_at();

alter table public.finance_sat_declarations enable row level security;
revoke all on table public.finance_sat_declarations from anon;
grant select, insert, update, delete on table public.finance_sat_declarations to authenticated;

drop policy if exists "finance_sat_declarations_select_own" on public.finance_sat_declarations;
create policy "finance_sat_declarations_select_own"
  on public.finance_sat_declarations
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "finance_sat_declarations_insert_own" on public.finance_sat_declarations;
create policy "finance_sat_declarations_insert_own"
  on public.finance_sat_declarations
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "finance_sat_declarations_update_own" on public.finance_sat_declarations;
create policy "finance_sat_declarations_update_own"
  on public.finance_sat_declarations
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "finance_sat_declarations_delete_own" on public.finance_sat_declarations;
create policy "finance_sat_declarations_delete_own"
  on public.finance_sat_declarations
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- 5) Extend finance_reminder_log.target_kind with sat_tax_declaration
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
      'sat_tax_declaration'
    )
  );
