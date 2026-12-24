-- 023_finance_general_debts.sql
-- Adds general non-card debts (owed to people, personal/bank loans, overdue service bills,
-- taxes, business obligations) linked directly to the central transaction ledger (`debt_payment`)
-- and scheduled reminder system (`debt_due`) for accurate net worth and cashflow tracking.

create table if not exists public.finance_debts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  creditor text not null check (char_length(trim(creditor)) between 1 and 120),
  title text not null check (char_length(trim(title)) between 1 and 140),
  category text not null default 'person'
    check (category in ('person', 'loan', 'service_bill', 'tax', 'business', 'other')),
  currency text not null default 'GTQ' check (char_length(trim(currency)) = 3),
  original_amount numeric(14,2) not null check (original_amount > 0),
  remaining_balance numeric(14,2) not null check (remaining_balance >= 0),
  due_date date,
  monthly_payment numeric(14,2) check (monthly_payment is null or monthly_payment > 0),
  reminder_days_before smallint[] not null default '{3,0}'::smallint[],
  status text not null default 'active'
    check (status in ('active', 'paid', 'forgiven')),
  notes text not null default '',
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.finance_debts is
  'General liabilities owed to people, informal/personal loans, taxes, suppliers, or overdue bills with payoff progress and optional due dates.';

create index if not exists idx_finance_debts_user_status_due
  on public.finance_debts (user_id, status, due_date asc nulls last);

create index if not exists idx_finance_debts_active_due
  on public.finance_debts (due_date asc)
  where status = 'active' and due_date is not null;

drop trigger if exists trg_finance_debts_updated_at on public.finance_debts;
create trigger trg_finance_debts_updated_at
  before update on public.finance_debts
  for each row execute function public.set_finance_updated_at();

alter table public.finance_debts enable row level security;
revoke all on table public.finance_debts from anon;
grant select, insert, update, delete on table public.finance_debts to authenticated;

drop policy if exists "finance_debts_select_own" on public.finance_debts;
create policy "finance_debts_select_own"
  on public.finance_debts
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "finance_debts_insert_own" on public.finance_debts;
create policy "finance_debts_insert_own"
  on public.finance_debts
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "finance_debts_update_own" on public.finance_debts;
create policy "finance_debts_update_own"
  on public.finance_debts
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "finance_debts_delete_own" on public.finance_debts;
create policy "finance_debts_delete_own"
  on public.finance_debts
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- Link debt payments cleanly to central finance_transactions ledger (double-count-safe)
alter table public.finance_transactions
  add column if not exists debt_id uuid references public.finance_debts(id) on delete set null;

create index if not exists idx_finance_tx_debt
  on public.finance_transactions (debt_id)
  where debt_id is not null;

do $$
declare
  v_con text;
begin
  for v_con in
    select conname
    from pg_constraint
    where conrelid = 'public.finance_transactions'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%tx_type%'
  loop
    execute format('alter table public.finance_transactions drop constraint %I', v_con);
  end loop;
end
$$;

alter table public.finance_transactions
  add constraint finance_transactions_tx_type_check
  check (
    tx_type in (
      'expense',
      'income',
      'transfer',
      'card_payment',
      'debt_payment',
      'investment_buy',
      'investment_sell',
      'investment_yield'
    )
  );

-- Extend reminder delivery log to support general debt due-date notifications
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
  check (target_kind in ('card_payment', 'card_cutoff', 'recurring_due', 'debt_due'));
