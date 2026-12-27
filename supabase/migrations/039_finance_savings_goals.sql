-- 039_finance_savings_goals.sql
-- Personal Finance Savings Goals ("Metas de ahorro / Apartados"):
-- Visual goal tracking with target amount, current saved amount, target date, and optional linked liquid account.

create table if not exists public.finance_savings_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 120),
  target_amount numeric(14,2) not null check (target_amount > 0),
  current_amount numeric(14,2) not null default 0 check (current_amount >= 0),
  currency text not null default 'GTQ' check (char_length(trim(currency)) between 3 and 6),
  target_date date,
  linked_account_id uuid references public.finance_accounts(id) on delete set null,
  status text not null default 'active'
    check (status in ('active', 'completed', 'paused')),
  notes text not null default '' check (char_length(notes) <= 500),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.finance_savings_goals is
  'User-defined savings goals and earmarked buckets for daily personal finance motivation.';

create index if not exists idx_finance_savings_goals_user_status
  on public.finance_savings_goals (user_id, status, created_at desc);

create index if not exists idx_finance_savings_goals_linked_account
  on public.finance_savings_goals (linked_account_id)
  where linked_account_id is not null;

drop trigger if exists trg_finance_savings_goals_updated_at on public.finance_savings_goals;
create trigger trg_finance_savings_goals_updated_at
  before update on public.finance_savings_goals
  for each row execute function public.set_finance_updated_at();

alter table public.finance_savings_goals enable row level security;
revoke all on table public.finance_savings_goals from anon;
grant select, insert, update, delete on table public.finance_savings_goals to authenticated;

drop policy if exists "finance_savings_goals_select_own" on public.finance_savings_goals;
create policy "finance_savings_goals_select_own"
  on public.finance_savings_goals
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "finance_savings_goals_insert_own" on public.finance_savings_goals;
create policy "finance_savings_goals_insert_own"
  on public.finance_savings_goals
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "finance_savings_goals_update_own" on public.finance_savings_goals;
create policy "finance_savings_goals_update_own"
  on public.finance_savings_goals
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "finance_savings_goals_delete_own" on public.finance_savings_goals;
create policy "finance_savings_goals_delete_own"
  on public.finance_savings_goals
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);
