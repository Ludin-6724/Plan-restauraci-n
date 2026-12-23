-- 022_personal_finance.sql
-- Personal Finance module for Bosque de Restauracion & Colibri AI Agent:
-- Multi-currency (default GTQ) accounts & credit cards (cut-off/payment due cycles),
-- double-count-safe transaction ledger, subscriptions/installments, investment holdings,
-- and idempotent Web Push + Realtime payment reminders.

create or replace function public.set_finance_updated_at()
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

-- 1) Per-user financial accounts (checking, savings, cash, credit cards, investment accounts, loans)
create table if not exists public.finance_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 120),
  account_type text not null
    check (account_type in ('checking', 'savings', 'cash', 'credit_card', 'investment', 'loan')),
  institution text not null default '',
  last4 text not null default '' check (last4 = '' or last4 ~ '^[0-9]{4}$'),
  currency text not null default 'GTQ' check (char_length(trim(currency)) = 3),
  current_balance numeric(14,2) not null default 0.00,
  credit_limit numeric(14,2) check (credit_limit is null or credit_limit >= 0),
  statement_balance numeric(14,2) check (statement_balance is null or statement_balance >= 0),
  minimum_payment numeric(14,2) check (minimum_payment is null or minimum_payment >= 0),
  cut_off_day smallint check (cut_off_day is null or cut_off_day between 1 and 31),
  payment_due_day smallint check (payment_due_day is null or payment_due_day between 1 and 31),
  reminder_days_before smallint[] not null default '{5,2,0}'::smallint[],
  cut_off_reminder_enabled boolean not null default true,
  last_paid_cycle_key text not null default '',
  notes text not null default '',
  is_default boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.finance_accounts is
  'User financial accounts including credit cards (with cut-off/payment due days and last4), bank accounts, cash, investments, and loans.';

create index if not exists idx_finance_accounts_user_active
  on public.finance_accounts (user_id, is_active, account_type);

create index if not exists idx_finance_accounts_user_last4
  on public.finance_accounts (user_id, last4)
  where last4 <> '' and is_active = true;

create index if not exists idx_finance_accounts_active_credit_cards
  on public.finance_accounts (user_id, payment_due_day)
  where account_type in ('credit_card', 'loan') and is_active = true and payment_due_day is not null;

drop trigger if exists trg_finance_accounts_updated_at on public.finance_accounts;
create trigger trg_finance_accounts_updated_at
  before update on public.finance_accounts
  for each row execute function public.set_finance_updated_at();

alter table public.finance_accounts enable row level security;
revoke all on table public.finance_accounts from anon;
grant select, insert, update, delete on table public.finance_accounts to authenticated;

drop policy if exists "finance_accounts_select_own" on public.finance_accounts;
create policy "finance_accounts_select_own"
  on public.finance_accounts
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "finance_accounts_insert_own" on public.finance_accounts;
create policy "finance_accounts_insert_own"
  on public.finance_accounts
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "finance_accounts_update_own" on public.finance_accounts;
create policy "finance_accounts_update_own"
  on public.finance_accounts
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "finance_accounts_delete_own" on public.finance_accounts;
create policy "finance_accounts_delete_own"
  on public.finance_accounts
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- 2) Per-user personal finance preferences (default GTQ base currency + FX rates)
create table if not exists public.finance_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  base_currency text not null default 'GTQ' check (char_length(trim(base_currency)) = 3),
  fx_rates jsonb not null default '{"USD": 7.75}'::jsonb,
  default_expense_account_id uuid references public.finance_accounts(id) on delete set null,
  reminder_hour_local text not null default '08:30'
    check (reminder_hour_local ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  default_card_reminder_days smallint[] not null default '{5,2,0}'::smallint[],
  default_sub_reminder_days smallint[] not null default '{2,0}'::smallint[],
  sync_due_dates_to_calendar boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_finance_preferences_default_account
  on public.finance_preferences (default_expense_account_id)
  where default_expense_account_id is not null;

drop trigger if exists trg_finance_preferences_updated_at on public.finance_preferences;
create trigger trg_finance_preferences_updated_at
  before update on public.finance_preferences
  for each row execute function public.set_finance_updated_at();

alter table public.finance_preferences enable row level security;
revoke all on table public.finance_preferences from anon;
grant select, insert, update, delete on table public.finance_preferences to authenticated;

drop policy if exists "finance_preferences_select_own" on public.finance_preferences;
create policy "finance_preferences_select_own"
  on public.finance_preferences
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "finance_preferences_insert_own" on public.finance_preferences;
create policy "finance_preferences_insert_own"
  on public.finance_preferences
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "finance_preferences_update_own" on public.finance_preferences;
create policy "finance_preferences_update_own"
  on public.finance_preferences
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "finance_preferences_delete_own" on public.finance_preferences;
create policy "finance_preferences_delete_own"
  on public.finance_preferences
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- 3) Optional custom categories & monthly budget caps per category
create table if not exists public.finance_categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  slug text not null check (char_length(trim(slug)) between 1 and 60),
  name text not null check (char_length(trim(name)) between 1 and 80),
  kind text not null check (kind in ('expense', 'income', 'investment')),
  monthly_budget numeric(14,2) check (monthly_budget is null or monthly_budget >= 0),
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, slug)
);

create index if not exists idx_finance_categories_user_kind
  on public.finance_categories (user_id, kind)
  where is_archived = false;

drop trigger if exists trg_finance_categories_updated_at on public.finance_categories;
create trigger trg_finance_categories_updated_at
  before update on public.finance_categories
  for each row execute function public.set_finance_updated_at();

alter table public.finance_categories enable row level security;
revoke all on table public.finance_categories from anon;
grant select, insert, update, delete on table public.finance_categories to authenticated;

drop policy if exists "finance_categories_select_own" on public.finance_categories;
create policy "finance_categories_select_own"
  on public.finance_categories
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "finance_categories_insert_own" on public.finance_categories;
create policy "finance_categories_insert_own"
  on public.finance_categories
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "finance_categories_update_own" on public.finance_categories;
create policy "finance_categories_update_own"
  on public.finance_categories
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "finance_categories_delete_own" on public.finance_categories;
create policy "finance_categories_delete_own"
  on public.finance_categories
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- 4) Investment holdings & portfolio positions
create table if not exists public.finance_investments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  account_id uuid references public.finance_accounts(id) on delete set null,
  name text not null check (char_length(trim(name)) between 1 and 140),
  ticker text not null default '',
  asset_type text not null default 'other'
    check (asset_type in ('stock', 'etf', 'crypto', 'fixed_income', 'real_estate', 'business', 'fund', 'other')),
  platform text not null default '',
  currency text not null default 'USD' check (char_length(trim(currency)) = 3),
  quantity numeric(18,8) not null default 0 check (quantity >= 0),
  avg_cost_unit numeric(14,4) not null default 0 check (avg_cost_unit >= 0),
  invested_capital numeric(14,2) not null default 0.00 check (invested_capital >= 0),
  current_value numeric(14,2) not null default 0.00 check (current_value >= 0),
  realized_gains numeric(14,2) not null default 0.00,
  dividends_received numeric(14,2) not null default 0.00 check (dividends_received >= 0),
  target_allocation_pct numeric(5,2) check (target_allocation_pct is null or target_allocation_pct between 0 and 100),
  last_valued_at timestamptz not null default now(),
  notes text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_finance_investments_user_active
  on public.finance_investments (user_id, is_active, asset_type);

create index if not exists idx_finance_investments_account
  on public.finance_investments (account_id)
  where account_id is not null;

drop trigger if exists trg_finance_investments_updated_at on public.finance_investments;
create trigger trg_finance_investments_updated_at
  before update on public.finance_investments
  for each row execute function public.set_finance_updated_at();

alter table public.finance_investments enable row level security;
revoke all on table public.finance_investments from anon;
grant select, insert, update, delete on table public.finance_investments to authenticated;

drop policy if exists "finance_investments_select_own" on public.finance_investments;
create policy "finance_investments_select_own"
  on public.finance_investments
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "finance_investments_insert_own" on public.finance_investments;
create policy "finance_investments_insert_own"
  on public.finance_investments
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "finance_investments_update_own" on public.finance_investments;
create policy "finance_investments_update_own"
  on public.finance_investments
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "finance_investments_delete_own" on public.finance_investments;
create policy "finance_investments_delete_own"
  on public.finance_investments
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- 5) Subscriptions, fixed bills, installments (visacuotas/MSI), and recurring income
create table if not exists public.finance_recurring_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  account_id uuid references public.finance_accounts(id) on delete set null,
  kind text not null default 'subscription'
    check (kind in ('subscription', 'bill', 'installment', 'income')),
  name text not null check (char_length(trim(name)) between 1 and 140),
  amount numeric(14,2) not null check (amount > 0),
  currency text not null default 'GTQ' check (char_length(trim(currency)) = 3),
  category_slug text not null default 'suscripciones',
  frequency text not null default 'monthly'
    check (frequency in ('weekly', 'biweekly', 'monthly', 'quarterly', 'yearly')),
  billing_day smallint check (billing_day is null or billing_day between 1 and 31),
  next_due_date date not null,
  reminder_days_before smallint[] not null default '{2,0}'::smallint[],
  auto_log boolean not null default false,
  total_installments smallint check (total_installments is null or total_installments >= 1),
  paid_installments smallint not null default 0 check (paid_installments >= 0),
  last_paid_date date,
  notes text not null default '',
  status text not null default 'active'
    check (status in ('active', 'paused', 'completed', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_finance_recurring_user_status_due
  on public.finance_recurring_items (user_id, status, next_due_date asc);

create index if not exists idx_finance_recurring_active_due
  on public.finance_recurring_items (next_due_date asc)
  where status = 'active';

create index if not exists idx_finance_recurring_account
  on public.finance_recurring_items (account_id)
  where account_id is not null;

drop trigger if exists trg_finance_recurring_updated_at on public.finance_recurring_items;
create trigger trg_finance_recurring_updated_at
  before update on public.finance_recurring_items
  for each row execute function public.set_finance_updated_at();

alter table public.finance_recurring_items enable row level security;
revoke all on table public.finance_recurring_items from anon;
grant select, insert, update, delete on table public.finance_recurring_items to authenticated;

drop policy if exists "finance_recurring_select_own" on public.finance_recurring_items;
create policy "finance_recurring_select_own"
  on public.finance_recurring_items
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "finance_recurring_insert_own" on public.finance_recurring_items;
create policy "finance_recurring_insert_own"
  on public.finance_recurring_items
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "finance_recurring_update_own" on public.finance_recurring_items;
create policy "finance_recurring_update_own"
  on public.finance_recurring_items
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "finance_recurring_delete_own" on public.finance_recurring_items;
create policy "finance_recurring_delete_own"
  on public.finance_recurring_items
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- 6) Central transaction ledger (double-count-safe across expenses, income, transfers, card payments, investments)
create table if not exists public.finance_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  tx_type text not null
    check (tx_type in ('expense', 'income', 'transfer', 'card_payment', 'investment_buy', 'investment_sell', 'investment_yield')),
  amount numeric(14,2) not null check (amount > 0),
  currency text not null default 'GTQ' check (char_length(trim(currency)) = 3),
  fx_rate_to_base numeric(12,6) not null default 1.000000 check (fx_rate_to_base > 0),
  amount_in_base numeric(14,2) not null check (amount_in_base > 0),
  tx_date date not null,
  account_id uuid references public.finance_accounts(id) on delete set null,
  counterparty_account_id uuid references public.finance_accounts(id) on delete set null,
  investment_id uuid references public.finance_investments(id) on delete set null,
  recurring_item_id uuid references public.finance_recurring_items(id) on delete set null,
  category_slug text not null default 'otros_gastos',
  merchant text not null default '',
  description text not null default '',
  tags text[] not null default '{}'::text[],
  source text not null default 'MANUAL'
    check (source in ('MANUAL', 'AGENT', 'AGENT_OCR', 'RECURRING')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_finance_tx_user_date
  on public.finance_transactions (user_id, tx_date desc, created_at desc);

create index if not exists idx_finance_tx_user_category_date
  on public.finance_transactions (user_id, category_slug, tx_date desc);

create index if not exists idx_finance_tx_account
  on public.finance_transactions (account_id, tx_date desc)
  where account_id is not null;

create index if not exists idx_finance_tx_counterparty_account
  on public.finance_transactions (counterparty_account_id)
  where counterparty_account_id is not null;

create index if not exists idx_finance_tx_investment
  on public.finance_transactions (investment_id)
  where investment_id is not null;

create index if not exists idx_finance_tx_recurring
  on public.finance_transactions (recurring_item_id)
  where recurring_item_id is not null;

drop trigger if exists trg_finance_transactions_updated_at on public.finance_transactions;
create trigger trg_finance_transactions_updated_at
  before update on public.finance_transactions
  for each row execute function public.set_finance_updated_at();

alter table public.finance_transactions enable row level security;
revoke all on table public.finance_transactions from anon;
grant select, insert, update, delete on table public.finance_transactions to authenticated;

drop policy if exists "finance_tx_select_own" on public.finance_transactions;
create policy "finance_tx_select_own"
  on public.finance_transactions
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "finance_tx_insert_own" on public.finance_transactions;
create policy "finance_tx_insert_own"
  on public.finance_transactions
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "finance_tx_update_own" on public.finance_transactions;
create policy "finance_tx_update_own"
  on public.finance_transactions
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "finance_tx_delete_own" on public.finance_transactions;
create policy "finance_tx_delete_own"
  on public.finance_transactions
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- 7) Idempotent finance reminder delivery log (powers Web Push dedupe & Realtime NotificationBell)
create table if not exists public.finance_reminder_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  target_kind text not null
    check (target_kind in ('card_payment', 'card_cutoff', 'recurring_due')),
  target_id uuid not null,
  cycle_key text not null,
  days_before smallint not null default 0,
  title text not null,
  body text not null default '',
  action_url text not null default '/finanzas',
  status text not null default 'SENT' check (status in ('SENT', 'SKIPPED')),
  execution_id text not null default '',
  sent_at timestamptz not null default now(),
  unique (user_id, target_kind, target_id, cycle_key, days_before)
);

create index if not exists idx_finance_reminder_log_user_sent
  on public.finance_reminder_log (user_id, sent_at desc);

alter table public.finance_reminder_log enable row level security;
revoke all on table public.finance_reminder_log from anon;
grant select on table public.finance_reminder_log to authenticated;

drop policy if exists "finance_reminder_log_select_own" on public.finance_reminder_log;
create policy "finance_reminder_log_select_own"
  on public.finance_reminder_log
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

-- Enable Realtime on finance_reminder_log for live NotificationBell alerts
do $$
begin
  if exists (
    select 1 from pg_publication where pubname = 'supabase_realtime'
  ) and not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'finance_reminder_log'
  ) then
    alter publication supabase_realtime add table public.finance_reminder_log;
  end if;
end
$$;
