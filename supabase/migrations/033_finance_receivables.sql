-- 033_finance_receivables.sql
-- Accounts receivable & project invoicing radar (money clients or people owe to the user).
-- Links collections to `finance_transactions` (as `income` with `receivable_id`) and
-- extends `finance_reminder_log` with `receivable_due` for proactive follow-up alerts.

create table if not exists public.finance_receivables (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  client_name text not null check (char_length(trim(client_name)) between 1 and 120),
  project_title text not null check (char_length(trim(project_title)) between 1 and 160),
  category text not null default 'project'
    check (category in ('project', 'retainer', 'sale', 'personal_loan', 'reimbursement', 'other')),
  currency text not null default 'GTQ' check (char_length(trim(currency)) = 3),
  original_amount numeric(14,2) not null check (original_amount > 0),
  received_amount numeric(14,2) not null default 0 check (received_amount >= 0),
  remaining_amount numeric(14,2) not null check (remaining_amount >= 0),
  expected_date date,
  status text not null default 'pending'
    check (status in ('pending', 'partial', 'collected', 'cancelled')),
  reminder_days_before smallint[] not null default '{2,0}'::smallint[],
  notes text not null default '',
  collected_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.finance_receivables is
  'Accounts receivable and client project invoices owed to the user, with partial/full collection tracking and automated follow-up reminders.';

create index if not exists idx_finance_receivables_user_status_expected
  on public.finance_receivables (user_id, status, expected_date asc nulls last);

create index if not exists idx_finance_receivables_active_due
  on public.finance_receivables (expected_date asc)
  where status in ('pending', 'partial') and expected_date is not null;

drop trigger if exists trg_finance_receivables_updated_at on public.finance_receivables;
create trigger trg_finance_receivables_updated_at
  before update on public.finance_receivables
  for each row execute function public.set_finance_updated_at();

alter table public.finance_receivables enable row level security;
revoke all on table public.finance_receivables from anon;
grant select, insert, update, delete on table public.finance_receivables to authenticated;

drop policy if exists "finance_receivables_select_own" on public.finance_receivables;
create policy "finance_receivables_select_own"
  on public.finance_receivables
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "finance_receivables_insert_own" on public.finance_receivables;
create policy "finance_receivables_insert_own"
  on public.finance_receivables
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "finance_receivables_update_own" on public.finance_receivables;
create policy "finance_receivables_update_own"
  on public.finance_receivables
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "finance_receivables_delete_own" on public.finance_receivables;
create policy "finance_receivables_delete_own"
  on public.finance_receivables
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- Link collected income transactions cleanly back to their receivable
alter table public.finance_transactions
  add column if not exists receivable_id uuid references public.finance_receivables(id) on delete set null;

create index if not exists idx_finance_tx_receivable
  on public.finance_transactions (receivable_id)
  where receivable_id is not null;

-- Extend reminder log target_kind check to include receivable_due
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
      'receivable_due'
    )
  );
